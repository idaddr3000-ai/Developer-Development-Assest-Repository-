import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, extractErrorMessage, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampStr, generateSafeId, LIMITS } from '../lib/validation';
import type { VoicePeer, VoiceSignal } from '../types';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

// Keep voice presence accurate so swipe-up/refresh/crash ghosts disappear quickly
// while keeping Firestore write quota lean during active calls only.
const HEARTBEAT_INTERVAL_MS = 18_000;
const STALE_PEER_MS = 48_000;
const STALE_SWEEP_MS = 8_000;
const HIDDEN_AUTO_LEAVE_MS = 35_000;
const DISCONNECT_RECOVERY_MS = 4_000;

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

export interface UseVoiceChatResult {
  joined: boolean;
  joining: boolean;
  reconnecting: boolean;
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
  localLevel: number;
  peers: VoicePeer[];
  peerLevels: Record<string, number>;
  peerStatuses: Record<string, string>;
  audioInputs: AudioDeviceOption[];
  selectedInputId: string;
  voiceError: string | null;
  joinVoice: () => Promise<void>;
  leaveVoice: () => Promise<void>;
  reconnectAudio: () => Promise<void>;
  toggleMute: () => Promise<void>;
  toggleDeafen: () => void;
  selectAudioInput: (deviceId: string) => Promise<void>;
  refreshDevices: () => Promise<void>;
}

function getPeerTimestampMs(peer: VoicePeer): number {
  const updated = peer.updatedAt?.toMillis?.();
  if (typeof updated === 'number' && updated > 0) return updated;
  const joined = peer.joinedAt?.toMillis?.();
  if (typeof joined === 'number' && joined > 0) return joined;
  // Optimistic local timestamp before serverTimestamp resolves
  return Date.now();
}

async function acquireMicrophoneStream(preferredDeviceId?: string): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone access is not supported in this browser.');
  }

  const audioOptions: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };

  if (preferredDeviceId && preferredDeviceId !== 'default') {
    audioOptions.deviceId = { ideal: preferredDeviceId };
  }

  try {
    return await navigator.mediaDevices.getUserMedia({ audio: audioOptions, video: false });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === 'OverconstrainedError' || err.name === 'NotFoundError') &&
      preferredDeviceId
    ) {
      return await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    }
    if (err instanceof Error && err.name === 'OverconstrainedError') {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }
    throw err;
  }
}

async function purgeIncomingSignals(projId: string, uid: string): Promise<void> {
  try {
    const q = query(
      collection(db, 'projects', projId, 'voiceSignals'),
      where('toUid', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    await Promise.all(
      snap.docs.map((d) =>
        deleteDoc(doc(db, 'projects', projId, 'voiceSignals', d.id)).catch(() => {})
      )
    );
  } catch {
    // Best-effort cleanup
  }
}

function attachAudioTrackToPc(pc: RTCPeerConnection, track: MediaStreamTrack | null, stream: MediaStream) {
  const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
  if (sender) {
    void sender.replaceTrack(track).catch(() => {});
    return;
  }
  const audioTransceiver = pc
    .getTransceivers()
    .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
  if (audioTransceiver?.sender) {
    void audioTransceiver.sender.replaceTrack(track).catch(() => {});
    return;
  }
  if (track) {
    try {
      pc.addTrack(track, stream);
    } catch {
      // Ignore if peer connection is closing
    }
  }
}

export function useVoiceChat(projectId: string | null, user: User | null): UseVoiceChatResult {
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [localLevel, setLocalLevel] = useState(0);
  const [rawPeers, setRawPeers] = useState<VoicePeer[]>([]);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [peerLevels, setPeerLevels] = useState<Record<string, number>>({});
  const [peerStatuses, setPeerStatuses] = useState<Record<string, string>>({});
  const [audioInputs, setAudioInputs] = useState<AudioDeviceOption[]>([]);
  const [selectedInputId, setSelectedInputId] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const disconnectTimersRef = useRef<Map<string, number>>(new Map());
  const audioContextRef = useRef<AudioContext | null>(null);
  const localSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const remoteAnalysersRef = useRef<Map<string, AnalyserNode>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const processedSignalsRef = useRef<Set<string>>(new Set());
  const activeProjectRef = useRef<string | null>(null);
  const uidRef = useRef<string | null>(user?.uid ?? null);
  const userRef = useRef<User | null>(user);
  const sessionGenRef = useRef(0);
  const joinedRef = useRef(false);
  const mutedRef = useRef(false);
  const deafenedRef = useRef(false);
  const speakingRef = useRef(false);
  const lastSpeakingWriteRef = useRef(0);
  const lastHeartbeatWriteRef = useRef(0);
  const hiddenAtRef = useRef<number | null>(null);
  const selectedInputRef = useRef(selectedInputId);
  const joinedAtLocalRef = useRef(0);
  const sawSelfInPeersRef = useRef(false);

  useEffect(() => {
    uidRef.current = user?.uid ?? null;
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    selectedInputRef.current = selectedInputId;
  }, [selectedInputId]);

  useEffect(() => {
    joinedRef.current = joined;
  }, [joined]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    deafenedRef.current = deafened;
    remoteAudiosRef.current.forEach((audioEl) => {
      audioEl.muted = deafened;
      if (!deafened && audioEl.paused) {
        void audioEl.play().catch(() => {});
      }
    });
  }, [deafened]);

  // Periodically sweep stale ghost peers (e.g. from swipe-up, refresh, or crash)
  useEffect(() => {
    if (rawPeers.length === 0) return;
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
    }, STALE_SWEEP_MS);
    return () => window.clearInterval(timer);
  }, [rawPeers.length]);

  const peers = useMemo(() => {
    const myUid = user?.uid;
    const filtered = rawPeers.filter((peer) => {
      // Keep own peer visible immediately while actively joined
      if (joined && peer.uid === myUid) return true;
      return nowTick - getPeerTimestampMs(peer) < STALE_PEER_MS;
    });

    // Never show "0 connected" while actively joined waiting for Firestore snapshot
    if (joined && user && !filtered.some((p) => p.uid === user.uid)) {
      const displayName = clampStr(
        user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
        LIMITS.DISPLAY_NAME_MAX
      );
      return [
        {
          uid: user.uid,
          displayName,
          photoURL: clampStr(user.photoURL || '', 500),
          muted,
          speaking,
          joinedAt: null,
          updatedAt: null,
        },
        ...filtered,
      ];
    }

    return filtered;
  }, [rawPeers, nowTick, joined, user, muted, speaking]);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${i + 1}`,
        }));
      setAudioInputs(inputs);
      setSelectedInputId((prev) => {
        if (prev && inputs.some((d) => d.deviceId === prev)) return prev;
        return inputs[0]?.deviceId || '';
      });
    } catch {
      // Ignore enumerate failure before permission
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
    if (!navigator.mediaDevices?.addEventListener) return;
    const onDeviceChange = () => void refreshDevices();
    navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);
    };
  }, [refreshDevices]);

  const sendSignal = useCallback(
    async (
      projId: string,
      fromUid: string,
      toUid: string,
      type: 'offer' | 'answer' | 'ice',
      payloadObj: unknown
    ) => {
      const signalId = generateSafeId('sig');
      const path = `projects/${projId}/voiceSignals/${signalId}`;
      try {
        await setDoc(doc(db, 'projects', projId, 'voiceSignals', signalId), {
          fromUid,
          toUid,
          type,
          payload: JSON.stringify(payloadObj).slice(0, 19500),
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.CREATE, path);
        } catch (wrapped) {
          setVoiceError(extractErrorMessage(wrapped));
        }
      }
    },
    []
  );

  const clearDisconnectTimer = useCallback((remoteUid: string) => {
    const timerId = disconnectTimersRef.current.get(remoteUid);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      disconnectTimersRef.current.delete(remoteUid);
    }
  }, []);

  const cleanupPeerConnection = useCallback(
    (remoteUid: string) => {
      clearDisconnectTimer(remoteUid);
      const pc = peerConnectionsRef.current.get(remoteUid);
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        try {
          pc.close();
        } catch {
          // Ignore already closed
        }
        peerConnectionsRef.current.delete(remoteUid);
      }
      const audio = remoteAudiosRef.current.get(remoteUid);
      if (audio) {
        audio.pause();
        audio.srcObject = null;
        audio.remove();
        remoteAudiosRef.current.delete(remoteUid);
      }
      remoteAnalysersRef.current.delete(remoteUid);
      pendingIceRef.current.delete(remoteUid);
      setPeerStatuses((prev) => {
        if (!(remoteUid in prev)) return prev;
        const next = { ...prev };
        delete next[remoteUid];
        return next;
      });
      setPeerLevels((prev) => {
        if (!(remoteUid in prev)) return prev;
        const next = { ...prev };
        delete next[remoteUid];
        return next;
      });
    },
    [clearDisconnectTimer]
  );

  const ensureAudioContext = useCallback(async (): Promise<AudioContext | null> => {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
        audioContextRef.current = new Ctx();
      }
      if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume().catch(() => {});
      }
      return audioContextRef.current;
    } catch {
      return null;
    }
  }, []);

  const stopLocalAudio = useCallback(() => {
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (localSourceRef.current) {
      try {
        localSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      localSourceRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        track.onended = null;
        track.onmute = null;
        track.onunmute = null;
        track.stop();
      });
      localStreamRef.current = null;
    }
    Array.from(peerConnectionsRef.current.keys()).forEach((uid) => cleanupPeerConnection(uid));
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      void audioContextRef.current.close().catch(() => {});
    }
    audioContextRef.current = null;
    remoteAnalysersRef.current.clear();
    pendingIceRef.current.clear();
    processedSignalsRef.current.clear();
    setPeerLevels({});
    setPeerStatuses({});
    setLocalLevel(0);
    setSpeaking(false);
    speakingRef.current = false;
  }, [cleanupPeerConnection]);

  const forceLeaveLocalAndCloud = useCallback(
    async (reason?: string) => {
      sessionGenRef.current += 1;
      const projId = activeProjectRef.current || projectId;
      const myUid = uidRef.current;
      joinedRef.current = false;
      activeProjectRef.current = null;
      sawSelfInPeersRef.current = false;
      hiddenAtRef.current = null;
      setJoined(false);
      setJoining(false);
      setReconnecting(false);
      setMuted(false);
      mutedRef.current = false;
      setDeafened(false);
      deafenedRef.current = false;
      if (reason) {
        setVoiceError(reason);
      }
      stopLocalAudio();

      if (projId && myUid) {
        await Promise.all([
          deleteDoc(doc(db, 'projects', projId, 'voicePeers', myUid)).catch(() => {}),
          purgeIncomingSignals(projId, myUid),
        ]);
      }
    },
    [projectId, stopLocalAudio]
  );

  const leaveVoice = useCallback(async () => {
    setVoiceError(null);
    await forceLeaveLocalAndCloud();
  }, [forceLeaveLocalAndCloud]);

  const writeSelfPresence = useCallback(
    async (projId: string, myUser: User, nextMuted: boolean, nextSpeaking: boolean) => {
      const peerRef = doc(db, 'projects', projId, 'voicePeers', myUser.uid);
      const displayName = clampStr(
        myUser.displayName?.trim() || myUser.email?.split('@')[0] || 'Unity Developer',
        LIMITS.DISPLAY_NAME_MAX
      );
      lastHeartbeatWriteRef.current = Date.now();
      // Try lightweight update first if doc already exists (respects immutable joinedAt rule).
      try {
        await updateDoc(peerRef, {
          displayName,
          photoURL: clampStr(myUser.photoURL || '', 500),
          muted: nextMuted,
          speaking: nextSpeaking,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Doc doesn't exist yet (or was removed) — create cleanly
        await setDoc(peerRef, {
          uid: myUser.uid,
          displayName,
          photoURL: clampStr(myUser.photoURL || '', 500),
          muted: nextMuted,
          speaking: nextSpeaking,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    },
    []
  );

  const sendOfferToPeer = useCallback(
    async (projId: string, myUid: string, remoteUid: string, pc: RTCPeerConnection, iceRestart = false) => {
      const currentGen = sessionGenRef.current;
      try {
        if (pc.signalingState !== 'stable') return;
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          iceRestart,
        });
        if (currentGen !== sessionGenRef.current || !joinedRef.current) return;
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        await sendSignal(projId, myUid, remoteUid, 'offer', offer);
      } catch (err) {
        console.error('Failed creating WebRTC offer:', err);
      }
    },
    [sendSignal]
  );

  const ensurePeerConnection = useCallback(
    (projId: string, myUid: string, remoteUid: string): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(remoteUid);
      if (
        existing &&
        existing.connectionState !== 'closed' &&
        existing.connectionState !== 'failed' &&
        existing.signalingState !== 'closed'
      ) {
        return existing;
      }
      if (existing) {
        cleanupPeerConnection(remoteUid);
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionsRef.current.set(remoteUid, pc);

      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((track) => {
          track.enabled = !mutedRef.current;
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && joinedRef.current) {
          void sendSignal(projId, myUid, remoteUid, 'ice', event.candidate.toJSON());
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        setPeerStatuses((prev) => ({ ...prev, [remoteUid]: state }));
        if (state === 'connected') {
          clearDisconnectTimer(remoteUid);
          const audio = remoteAudiosRef.current.get(remoteUid);
          if (audio && !deafenedRef.current && audio.paused) {
            void audio.play().catch(() => {});
          }
        } else if (state === 'disconnected') {
          clearDisconnectTimer(remoteUid);
          const timerId = window.setTimeout(() => {
            if (!joinedRef.current) return;
            if (pc.connectionState !== 'disconnected') return;
            if (myUid > remoteUid) {
              void sendOfferToPeer(projId, myUid, remoteUid, pc, true);
            } else {
              cleanupPeerConnection(remoteUid);
            }
          }, DISCONNECT_RECOVERY_MS);
          disconnectTimersRef.current.set(remoteUid, timerId);
        } else if (state === 'failed' || state === 'closed') {
          cleanupPeerConnection(remoteUid);
        }
      };

      pc.ontrack = (event) => {
        const remoteStream = event.streams[0] || new MediaStream([event.track]);
        let audio = remoteAudiosRef.current.get(remoteUid);
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          audio.muted = deafenedRef.current;
          audio.style.display = 'none';
          document.body.appendChild(audio);
          remoteAudiosRef.current.set(remoteUid, audio);
        }
        audio.srcObject = remoteStream;
        void audio.play().catch(() => {});

        void ensureAudioContext().then((ctx) => {
          if (!ctx || !joinedRef.current) return;
          try {
            const src = ctx.createMediaStreamSource(remoteStream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            src.connect(analyser);
            remoteAnalysersRef.current.set(remoteUid, analyser);
          } catch {
            // Optional remote level metering
          }
        });
      };

      setPeerStatuses((prev) => ({ ...prev, [remoteUid]: 'connecting' }));
      return pc;
    },
    [cleanupPeerConnection, clearDisconnectTimer, ensureAudioContext, sendOfferToPeer, sendSignal]
  );

  const startLocalMeter = useCallback(
    async (stream: MediaStream, projId: string, uid: string) => {
      if (analyserRafRef.current !== null) {
        cancelAnimationFrame(analyserRafRef.current);
        analyserRafRef.current = null;
      }
      if (localSourceRef.current) {
        try {
          localSourceRef.current.disconnect();
        } catch {
          // Ignore
        }
        localSourceRef.current = null;
      }

      const ctx = await ensureAudioContext();
      if (!ctx || !joinedRef.current) return;

      try {
        const source = ctx.createMediaStreamSource(stream);
        localSourceRef.current = source;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const buffer = new Uint8Array(analyser.frequencyBinCount);
        const remoteBuf = new Uint8Array(128);

        const tick = () => {
          if (!joinedRef.current) return;
          analyser.getByteFrequencyData(buffer);
          let sum = 0;
          for (let i = 0; i < buffer.length; i++) sum += buffer[i];
          const avg = mutedRef.current ? 0 : sum / buffer.length;
          const norm = Math.min(1, avg / 55);
          setLocalLevel(norm);

          const nowSpeaking = norm > 0.22 && !mutedRef.current;
          const now = Date.now();
          if (nowSpeaking !== speakingRef.current && now - lastSpeakingWriteRef.current > 1800) {
            speakingRef.current = nowSpeaking;
            lastSpeakingWriteRef.current = now;
            lastHeartbeatWriteRef.current = now;
            setSpeaking(nowSpeaking);
            void updateDoc(doc(db, 'projects', projId, 'voicePeers', uid), {
              speaking: nowSpeaking,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }

          if (remoteAnalysersRef.current.size > 0) {
            const levels: Record<string, number> = {};
            remoteAnalysersRef.current.forEach((node, rUid) => {
              node.getByteFrequencyData(remoteBuf);
              let rSum = 0;
              for (let i = 0; i < remoteBuf.length; i++) rSum += remoteBuf[i];
              levels[rUid] = Math.min(1, rSum / remoteBuf.length / 55);
            });
            setPeerLevels(levels);
          }

          analyserRafRef.current = requestAnimationFrame(tick);
        };
        analyserRafRef.current = requestAnimationFrame(tick);
      } catch {
        // Fallback if Web Audio API unavailable
      }
    },
    [ensureAudioContext]
  );

  const reacquireMicrophone = useCallback(
    async (projId: string, myUser: User): Promise<MediaStream> => {
      const freshStream = await acquireMicrophoneStream(selectedInputRef.current);
      const tracks = freshStream.getAudioTracks();
      tracks.forEach((track) => {
        track.enabled = !mutedRef.current;
        track.onended = () => {
          if (joinedRef.current && localStreamRef.current === freshStream) {
            void forceLeaveLocalAndCloud(
              'Your microphone was disconnected or used by another app. You were removed from voice—tap Join to reconnect.'
            );
          }
        };
      });

      const oldStream = localStreamRef.current;
      localStreamRef.current = freshStream;
      const primaryTrack = tracks[0] || null;
      peerConnectionsRef.current.forEach((pc) => {
        attachAudioTrackToPc(pc, primaryTrack, freshStream);
      });
      if (oldStream && oldStream !== freshStream) {
        oldStream.getTracks().forEach((t) => {
          t.onended = null;
          t.stop();
        });
      }
      await startLocalMeter(freshStream, projId, myUser.uid);
      return freshStream;
    },
    [forceLeaveLocalAndCloud, startLocalMeter]
  );

  const reconnectAudio = useCallback(async () => {
    if (!joinedRef.current || !projectId || !user) return;
    setReconnecting(true);
    setVoiceError(null);
    try {
      await reacquireMicrophone(projectId, user);
      await ensureAudioContext();
      remoteAudiosRef.current.forEach((audioEl) => {
        audioEl.muted = deafenedRef.current;
        if (!deafenedRef.current) {
          void audioEl.play().catch(() => {});
        }
      });
      // Refresh our presence doc and renegotiate any stalled peer connections
      await writeSelfPresence(projectId, user, mutedRef.current, false);
      peerConnectionsRef.current.forEach((pc, remoteUid) => {
        if (
          pc.connectionState === 'disconnected' ||
          pc.connectionState === 'failed' ||
          pc.connectionState === 'new'
        ) {
          if (user.uid > remoteUid) {
            void sendOfferToPeer(projectId, user.uid, remoteUid, pc, true);
          } else {
            cleanupPeerConnection(remoteUid);
          }
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reconnect microphone.';
      await forceLeaveLocalAndCloud(`Audio recovery failed: ${msg}`);
    } finally {
      setReconnecting(false);
    }
  }, [
    cleanupPeerConnection,
    ensureAudioContext,
    forceLeaveLocalAndCloud,
    projectId,
    reacquireMicrophone,
    sendOfferToPeer,
    user,
    writeSelfPresence,
  ]);

  // Remove user immediately on refresh, tab close, or Android swipe-up
  useEffect(() => {
    const handleUnload = () => {
      if (!joinedRef.current) return;
      const projId = activeProjectRef.current;
      const myUid = uidRef.current;
      joinedRef.current = false;
      activeProjectRef.current = null;
      stopLocalAudio();
      if (projId && myUid) {
        void deleteDoc(doc(db, 'projects', projId, 'voicePeers', myUid)).catch(() => {});
        void purgeIncomingSignals(projId, myUid);
      }
    };

    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [stopLocalAudio]);

  // Handle switching apps / backgrounding on Android & Windows:
  // Recover seamlessly after quick switches, or cleanly remove from voice if backgrounded too long / audio died.
  useEffect(() => {
    const handleVisibility = () => {
      if (!joinedRef.current) return;
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }

      const hiddenAt = hiddenAtRef.current;
      hiddenAtRef.current = null;
      const hiddenMs = hiddenAt ? Date.now() - hiddenAt : 0;
      const projId = activeProjectRef.current;
      const myUser = userRef.current;
      if (!projId || !myUser) return;

      const tracks = localStreamRef.current?.getAudioTracks() || [];
      const micDead = tracks.length === 0 || tracks.every((t) => t.readyState !== 'live');

      if (hiddenMs > HIDDEN_AUTO_LEAVE_MS) {
        void forceLeaveLocalAndCloud(
          'You switched away from DDCSAS, so you were removed from voice to prevent audio issues. Tap Join Voice to talk again.'
        );
        return;
      }

      if (micDead) {
        void reconnectAudio();
        return;
      }

      // Quick return: resume AudioContext, replay remote audio, refresh heartbeat
      void ensureAudioContext();
      remoteAudiosRef.current.forEach((audioEl) => {
        audioEl.muted = deafenedRef.current;
        if (!deafenedRef.current && audioEl.paused) {
          void audioEl.play().catch(() => {});
        }
      });
      void updateDoc(doc(db, 'projects', projId, 'voicePeers', myUser.uid), {
        updatedAt: serverTimestamp(),
      }).catch(() => {
        void writeSelfPresence(projId, myUser, mutedRef.current, false).catch(() => {});
      });
      lastHeartbeatWriteRef.current = Date.now();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [ensureAudioContext, forceLeaveLocalAndCloud, reconnectAudio, writeSelfPresence]);

  // Lightweight heartbeat ONLY while actively joined in a voice call
  useEffect(() => {
    if (!joined || !projectId || !user) return;
    const timer = window.setInterval(() => {
      if (!joinedRef.current || document.visibilityState === 'hidden') return;
      if (Date.now() - lastHeartbeatWriteRef.current < HEARTBEAT_INTERVAL_MS - 1000) return;

      const tracks = localStreamRef.current?.getAudioTracks() || [];
      if (tracks.length === 0 || tracks.every((t) => t.readyState !== 'live')) {
        void forceLeaveLocalAndCloud(
          'Microphone stopped responding. You were removed from voice—tap Join Voice to reconnect.'
        );
        return;
      }

      lastHeartbeatWriteRef.current = Date.now();
      void updateDoc(doc(db, 'projects', projectId, 'voicePeers', user.uid), {
        muted: mutedRef.current,
        updatedAt: serverTimestamp(),
      }).catch(() => {
        // If our peer doc was removed, cleanly restore it or leave
        void writeSelfPresence(projectId, user, mutedRef.current, false).catch(() => {});
      });
    }, HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [joined, projectId, user, forceLeaveLocalAndCloud, writeSelfPresence]);

  // Only tear down voice when projectId genuinely changes
  const prevProjectIdRef = useRef<string | null>(projectId);
  useEffect(() => {
    if (prevProjectIdRef.current !== projectId) {
      const oldProjId = prevProjectIdRef.current;
      prevProjectIdRef.current = projectId;
      if (joinedRef.current && oldProjId && uidRef.current) {
        sessionGenRef.current += 1;
        joinedRef.current = false;
        activeProjectRef.current = null;
        sawSelfInPeersRef.current = false;
        setJoined(false);
        setMuted(false);
        mutedRef.current = false;
        stopLocalAudio();
        void deleteDoc(doc(db, 'projects', oldProjId, 'voicePeers', uidRef.current)).catch(() => {});
        void purgeIncomingSignals(oldProjId, uidRef.current);
      }
    }
  }, [projectId, stopLocalAudio]);

  // Clean up on full unmount
  useEffect(() => {
    return () => {
      if (joinedRef.current) {
        const projId = activeProjectRef.current;
        const myUid = uidRef.current;
        joinedRef.current = false;
        activeProjectRef.current = null;
        stopLocalAudio();
        if (projId && myUid) {
          void deleteDoc(doc(db, 'projects', projId, 'voicePeers', myUid)).catch(() => {});
          void purgeIncomingSignals(projId, myUid);
        }
      }
    };
  }, [stopLocalAudio]);

  // Listen to active voicePeers in current project
  useEffect(() => {
    if (!projectId || !user) {
      setRawPeers([]);
      return;
    }
    const path = `projects/${projectId}/voicePeers`;
    const q = query(collection(db, path), limit(20));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: VoicePeer[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            uid: data.uid,
            displayName: data.displayName || 'Teammate',
            photoURL: data.photoURL || '',
            muted: Boolean(data.muted),
            speaking: Boolean(data.speaking),
            joinedAt: data.joinedAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        });
        setRawPeers(list);
        setNowTick(Date.now());

        // If we were actively joined and our own presence doc vanished externally (or never appeared), drop out cleanly
        if (joinedRef.current) {
          const elapsed = Date.now() - joinedAtLocalRef.current;
          const hasSelf = list.some((p) => p.uid === user.uid);
          if (hasSelf) {
            sawSelfInPeersRef.current = true;
          } else if ((sawSelfInPeersRef.current && elapsed > 4000) || elapsed > 12000) {
            void forceLeaveLocalAndCloud('Disconnected from voice chat. Tap Join Voice to rejoin.');
          }
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          setVoiceError(extractErrorMessage(wrapped));
        }
      }
    );
    return unsubscribe;
  }, [projectId, user, forceLeaveLocalAndCloud]);

  // Manage outgoing WebRTC connections deterministically while joined
  useEffect(() => {
    if (!joined || !projectId || !user) return;
    const activeIds = new Set(peers.map((p) => p.uid));

    Array.from(peerConnectionsRef.current.keys()).forEach((remoteUid) => {
      if (!activeIds.has(remoteUid)) {
        cleanupPeerConnection(remoteUid);
      }
    });

    peers.forEach((peer) => {
      if (peer.uid === user.uid) return;
      const existing = peerConnectionsRef.current.get(peer.uid);
      if (
        existing &&
        existing.connectionState !== 'closed' &&
        existing.connectionState !== 'failed'
      ) {
        return;
      }

      const pc = ensurePeerConnection(projectId, user.uid, peer.uid);
      if (user.uid > peer.uid) {
        void sendOfferToPeer(projectId, user.uid, peer.uid, pc, false);
      }
    });
  }, [joined, peers, projectId, user, ensurePeerConnection, cleanupPeerConnection, sendOfferToPeer]);

  // Listen to incoming WebRTC signals addressed to me
  useEffect(() => {
    if (!joined || !projectId || !user) return;
    const path = `projects/${projectId}/voiceSignals`;
    const q = query(collection(db, path), where('toUid', '==', user.uid), limit(50));
    const currentGen = sessionGenRef.current;

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          const sigId = change.doc.id;
          if (processedSignalsRef.current.has(sigId)) return;
          processedSignalsRef.current.add(sigId);

          const data = change.doc.data() as VoiceSignal;
          const remoteUid = data.fromUid;
          if (!remoteUid || remoteUid === user.uid) return;

          void (async () => {
            try {
              if (currentGen !== sessionGenRef.current || !joinedRef.current) return;
              const payload = JSON.parse(data.payload);
              const pc = ensurePeerConnection(projectId, user.uid, remoteUid);

              if (data.type === 'offer') {
                // Proper glare handling: roll back local offer if both peers offered simultaneously
                if (pc.signalingState !== 'stable') {
                  if (pc.signalingState === 'have-local-offer') {
                    await pc.setLocalDescription({ type: 'rollback' });
                  } else {
                    return;
                  }
                }
                await pc.setRemoteDescription(new RTCSessionDescription(payload));
                const queued = pendingIceRef.current.get(remoteUid) || [];
                for (const c of queued) {
                  await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
                }
                pendingIceRef.current.delete(remoteUid);

                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                await sendSignal(projectId, user.uid, remoteUid, 'answer', answer);
              } else if (data.type === 'answer') {
                if (pc.signalingState === 'have-local-offer') {
                  await pc.setRemoteDescription(new RTCSessionDescription(payload));
                  const queued = pendingIceRef.current.get(remoteUid) || [];
                  for (const c of queued) {
                    await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
                  }
                  pendingIceRef.current.delete(remoteUid);
                }
              } else if (data.type === 'ice') {
                if (pc.remoteDescription) {
                  await pc.addIceCandidate(new RTCIceCandidate(payload)).catch(() => {});
                } else {
                  const arr = pendingIceRef.current.get(remoteUid) || [];
                  arr.push(payload);
                  pendingIceRef.current.set(remoteUid, arr);
                }
              }
            } catch (err) {
              console.error('WebRTC signal handling error:', err);
            } finally {
              void deleteDoc(doc(db, 'projects', projectId, 'voiceSignals', sigId)).catch(() => {});
            }
          })();
        });
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          setVoiceError(extractErrorMessage(wrapped));
        }
      }
    );
    return unsubscribe;
  }, [joined, projectId, user, ensurePeerConnection, sendSignal]);

  const joinVoice = useCallback(async () => {
    if (!projectId || !user || joining || joinedRef.current) return;
    setVoiceError(null);
    setJoining(true);
    const myGen = ++sessionGenRef.current;

    try {
      await purgeIncomingSignals(projectId, user.uid);
      stopLocalAudio();

      const stream = await acquireMicrophoneStream(selectedInputRef.current);
      if (myGen !== sessionGenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      stream.getAudioTracks().forEach((track) => {
        track.enabled = true;
        track.onended = () => {
          if (joinedRef.current && localStreamRef.current === stream) {
            void forceLeaveLocalAndCloud(
              'Your microphone was disconnected. You were removed from voice—tap Join Voice to reconnect.'
            );
          }
        };
      });

      localStreamRef.current = stream;
      activeProjectRef.current = projectId;
      sawSelfInPeersRef.current = false;
      joinedAtLocalRef.current = Date.now();
      hiddenAtRef.current = null;
      void refreshDevices();

      await writeSelfPresence(projectId, user, false, false);

      if (myGen !== sessionGenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      setMuted(false);
      mutedRef.current = false;
      setDeafened(false);
      deafenedRef.current = false;
      joinedRef.current = true;
      setJoined(true);
      await startLocalMeter(stream, projectId, user.uid);
    } catch (error) {
      stopLocalAudio();
      joinedRef.current = false;
      setJoined(false);
      const raw = error instanceof Error ? error.message : 'Unable to start voice chat.';
      if (raw.toLowerCase().includes('permission') || raw.toLowerCase().includes('denied')) {
        setVoiceError('Microphone permission denied. Allow microphone access in your browser to talk.');
      } else {
        setVoiceError(raw);
      }
    } finally {
      setJoining(false);
    }
  }, [projectId, user, joining, refreshDevices, startLocalMeter, stopLocalAudio, forceLeaveLocalAndCloud, writeSelfPresence]);

  const toggleMute = useCallback(async () => {
    if (!joinedRef.current || !projectId || !user) return;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    setVoiceError(null);

    await ensureAudioContext();

    // Seamlessly recover dead/missing microphone track when unmuting
    let trackList = localStreamRef.current?.getAudioTracks() || [];
    const alive = trackList.some((t) => t.readyState === 'live');
    if (!nextMuted && !alive) {
      try {
        const freshStream = await reacquireMicrophone(projectId, user);
        trackList = freshStream.getAudioTracks();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not restart microphone.';
        await forceLeaveLocalAndCloud(`Microphone stopped working (${msg}). Tap Join Voice to rejoin.`);
        return;
      }
    }

    trackList.forEach((track) => {
      track.enabled = !nextMuted;
    });
    if (nextMuted) {
      setSpeaking(false);
      speakingRef.current = false;
    }

    try {
      await updateDoc(doc(db, 'projects', projectId, 'voicePeers', user.uid), {
        muted: nextMuted,
        speaking: nextMuted ? false : speakingRef.current,
        updatedAt: serverTimestamp(),
      });
      lastHeartbeatWriteRef.current = Date.now();
    } catch {
      // Restore peer presence doc if it disappeared unexpectedly
      try {
        await writeSelfPresence(projectId, user, nextMuted, false);
      } catch {
        await forceLeaveLocalAndCloud('Lost voice room connection. Tap Join Voice to rejoin.');
      }
    }
  }, [projectId, user, ensureAudioContext, forceLeaveLocalAndCloud, reacquireMicrophone, writeSelfPresence]);

  const toggleDeafen = useCallback(() => {
    setDeafened((prev) => !prev);
  }, []);

  const selectAudioInput = useCallback(
    async (deviceId: string) => {
      setSelectedInputId(deviceId);
      selectedInputRef.current = deviceId;
      if (!joinedRef.current || !projectId || !user) return;
      try {
        await reacquireMicrophone(projectId, user);
      } catch (err) {
        setVoiceError(err instanceof Error ? err.message : 'Could not switch microphone.');
      }
    },
    [projectId, user, reacquireMicrophone]
  );

  return {
    joined,
    joining,
    reconnecting,
    muted,
    deafened,
    speaking,
    localLevel,
    peers,
    peerLevels,
    peerStatuses,
    audioInputs,
    selectedInputId,
    voiceError,
    joinVoice,
    leaveVoice,
    reconnectAudio,
    toggleMute,
    toggleDeafen,
    selectAudioInput,
    refreshDevices,
  };
}
