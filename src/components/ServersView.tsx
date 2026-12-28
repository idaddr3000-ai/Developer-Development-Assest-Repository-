import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Hash,
  Headphones,
  Menu,
  Plus,
  Send,
  Settings,
  Trash2,
  UserMinus,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, extractErrorMessage, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampStr, generateSafeId, LIMITS } from '../lib/validation';
import type {
  AvatarEffect,
  PresenceStatus,
  ProjectComment,
  ProjectMember,
  ServerChannelId,
  UserProjectRef,
} from '../types';
import type { UseVoiceChatResult } from '../hooks/useVoiceChat';
import { AnimatedAvatar } from './AnimatedAvatar';
import { ServerSettingsModal } from './Modals';

interface ServersViewProps {
  user: User;
  servers: UserProjectRef[];
  activeServer: UserProjectRef | null;
  voice: UseVoiceChatResult;
  myAvatarEffect: AvatarEffect;
  myStatus: PresenceStatus;
  onSelectServer: (projectId: string) => void;
  onOpenCreateServer: () => void;
  onOpenJoinServer: () => void;
  onOpenVoiceView: () => void;
  onOpenStudioView: () => void;
  onUpdateServer: (
    projectId: string,
    data: { name: string; description: string; unityVersion: string }
  ) => Promise<void>;
  onNotify: (msg: string) => void;
}

const CHANNELS: Array<{
  id: ServerChannelId;
  name: string;
  topic: string;
}> = [
  { id: 'general', name: 'general', topic: 'Team chat, plans, and daily game dev updates.' },
  { id: 'scripts', name: 'scripts', topic: 'Discuss C# systems, architecture, and prefabs.' },
  { id: 'bugs', name: 'bugs', topic: 'Post Unity Console errors and repro steps.' },
  { id: 'showcase', name: 'showcase', topic: 'Share milestones, ideas, and build notes.' },
];

const SERVER_GRADIENTS = [
  'from-[#4B8BF5] to-[#2563EB]',
  'from-[#06B6D4] to-[#3B82F6]',
  'from-[#8B5CF6] to-[#6366F1]',
  'from-[#10B981] to-[#0D9488]',
  'from-[#F97316] to-[#EA580C]',
  'from-[#EC4899] to-[#8B5CF6]',
];

function getServerGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return SERVER_GRADIENTS[Math.abs(hash) % SERVER_GRADIENTS.length];
}

function getServerInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'S';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function formatMessageTime(ts: ProjectComment['createdAt']): string {
  if (!ts?.toDate) return 'Sending...';
  const d = ts.toDate();
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const ServersView: React.FC<ServersViewProps> = ({
  user,
  servers,
  activeServer,
  voice,
  myAvatarEffect,
  myStatus,
  onSelectServer,
  onOpenCreateServer,
  onOpenJoinServer,
  onOpenVoiceView,
  onOpenStudioView,
  onUpdateServer,
  onNotify,
}) => {
  const [channel, setChannel] = useState<ServerChannelId>('general');
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [messages, setMessages] = useState<ProjectComment[]>([]);
  const [memberStyles, setMemberStyles] = useState<
    Record<string, { effect: AvatarEffect; status: PresenceStatus }>
  >({});
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsDesc, setSettingsDesc] = useState('');
  const [confirmKickUid, setConfirmKickUid] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);

  // Reset channel & errors when switching servers
  useEffect(() => {
    setError(null);
    setChannel('general');
    setDraft('');
  }, [activeServer?.projectId]);

  // Listen to members and channel messages for the active server
  useEffect(() => {
    if (!activeServer) {
      setMembers([]);
      setMessages([]);
      return;
    }

    const membersPath = `projects/${activeServer.projectId}/members`;
    const unsubMembers = onSnapshot(
      query(collection(db, membersPath), limit(40)),
      (snap) => {
        const list = snap.docs.map((d) => {
          const data = d.data();
          return {
            uid: data.uid,
            displayName: data.displayName || 'Teammate',
            photoURL: data.photoURL || '',
            role: data.role === 'owner' ? 'owner' : 'collaborator',
            inviteCode: data.inviteCode || '',
            activeFileId: data.activeFileId || '',
            joinedAt: data.joinedAt ?? null,
            updatedAt: data.updatedAt ?? null,
          } satisfies ProjectMember;
        });
        setMembers(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, membersPath);
        } catch (wrapped) {
          setError(extractErrorMessage(wrapped));
        }
      }
    );

    const commentsPath = `projects/${activeServer.projectId}/comments`;
    const unsubMessages = onSnapshot(
      query(collection(db, commentsPath), limit(120)),
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              scriptId: data.scriptId || '',
              scriptName: data.scriptName || '',
              lineNumber: Number(data.lineNumber || 0),
              body: data.body || '',
              authorId: data.authorId || '',
              authorName: data.authorName || 'Teammate',
              authorPhoto: data.authorPhoto || '',
              createdAt: data.createdAt ?? null,
            } satisfies ProjectComment;
          })
          .sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0));
        setMessages(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, commentsPath);
        } catch (wrapped) {
          setError(extractErrorMessage(wrapped));
        }
      }
    );

    return () => {
      unsubMembers();
      unsubMessages();
    };
  }, [activeServer?.projectId]);

  // One-time fetch of public avatar styles for other members (low read cost)
  useEffect(() => {
    const missing = members.filter((m) => m.uid !== user.uid && !memberStyles[m.uid]);
    if (missing.length === 0) return;

    let cancelled = false;
    void Promise.all(
      missing.slice(0, 12).map(async (m) => {
        try {
          const snap = await getDoc(doc(db, 'profiles', m.uid));
          if (!snap.exists()) return null;
          const data = snap.data();
          return {
            uid: m.uid,
            effect: (data.avatarEffect as AvatarEffect) || 'none',
            status: (data.presenceStatus as PresenceStatus) || 'online',
          };
        } catch {
          return null;
        }
      })
    ).then((results) => {
      if (cancelled) return;
      const next: Record<string, { effect: AvatarEffect; status: PresenceStatus }> = {};
      results.forEach((r) => {
        if (r) next[r.uid] = { effect: r.effect, status: r.status };
      });
      if (Object.keys(next).length > 0) {
        setMemberStyles((prev) => ({ ...prev, ...next }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [members, user.uid, memberStyles]);

  const channelMeta = CHANNELS.find((c) => c.id === channel) || CHANNELS[0];

  const channelMessages = useMemo(() => {
    const tag = `channel:${channel}`;
    return messages.filter((m) => {
      if (channel === 'general') {
        // Show untagged room notes and general messages together in #general
        return m.scriptName === tag || (m.scriptId === '' && m.scriptName === '');
      }
      return m.scriptName === tag;
    });
  }, [messages, channel]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [channelMessages.length, channel]);

  const getAvatarStyleFor = (uid: string): { effect: AvatarEffect; status: PresenceStatus } => {
    if (uid === user.uid) {
      return { effect: myAvatarEffect, status: myStatus };
    }
    return memberStyles[uid] || { effect: 'none', status: 'online' };
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeServer || sending) return;
    const text = draft.trim();
    if (!text) return;

    setSending(true);
    setError(null);
    const id = generateSafeId('msg');
    const path = `projects/${activeServer.projectId}/comments/${id}`;
    const displayName = clampStr(
      user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
      LIMITS.DISPLAY_NAME_MAX
    );

    try {
      await setDoc(doc(db, path), {
        scriptId: 'server-channel',
        scriptName: `channel:${channel}`,
        lineNumber: 0,
        body: clampStr(text, LIMITS.COMMENT_BODY_MAX),
        authorId: user.uid,
        authorName: displayName,
        authorPhoto: clampStr(user.photoURL || '', 500),
        createdAt: serverTimestamp(),
      });
      setDraft('');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!activeServer) return;
    try {
      await deleteDoc(doc(db, 'projects', activeServer.projectId, 'comments', messageId));
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const copyInvite = async () => {
    if (!activeServer) return;
    await navigator.clipboard.writeText(activeServer.inviteCode);
    setCopiedInvite(true);
    onNotify(`Server invite code ${activeServer.inviteCode} copied!`);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const isServerOwner = Boolean(activeServer && activeServer.ownerId === user.uid);

  const openServerSettings = async () => {
    if (!activeServer) return;
    setSettingsDesc('');
    setShowSettings(true);
    try {
      const snap = await getDoc(doc(db, 'projects', activeServer.projectId));
      if (snap.exists()) {
        setSettingsDesc(String(snap.data().description || ''));
      }
    } catch {
      // Leave description blank if unavailable
    }
  };

  const handleRemoveMember = async (member: ProjectMember) => {
    if (!activeServer || !isServerOwner || member.uid === user.uid) return;
    try {
      await deleteDoc(doc(db, 'projects', activeServer.projectId, 'members', member.uid));
      setConfirmKickUid(null);
      onNotify(`Removed ${member.displayName} from ${activeServer.projectName}.`);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (servers.length === 0 || !activeServer) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#0D1117] px-5 py-8 text-center">
        <div className="max-w-md rounded-2xl border border-[#263040] bg-[#141A23] p-7">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#4B8BF5] to-[#6366F1] text-white">
            <Plus className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-xl font-semibold text-[#E6EDF3]">
            Create your first team server
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#9BA8B8]">
            Servers give your game team private text channels, live voice chat, animated member avatars, and shared Unity scripts under one invite code.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenCreateServer}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#4B8BF5] px-4 py-2 text-sm font-medium text-white hover:bg-[#60A0FF]"
            >
              <Plus className="h-4 w-4" />
              Create Server
            </button>
            <button
              type="button"
              onClick={onOpenJoinServer}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#263040] bg-[#0D1117] px-4 py-2 text-sm font-medium text-[#E6EDF3] hover:bg-[#1A222E]"
            >
              <UserPlus className="h-4 w-4" />
              Join with Code
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[#0D1117] md:flex-row">
      {/* Discord-style Server Rail (top strip on mobile, left vertical rail on desktop) */}
      <aside className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto border-b border-[#263040] bg-[#0A0E14] px-2.5 py-2 md:w-[68px] md:flex-col md:overflow-x-visible md:overflow-y-auto md:border-b-0 md:border-r md:px-0 md:py-3">
        {servers.map((srv) => {
          const active = srv.projectId === activeServer.projectId;
          return (
            <div key={srv.projectId} className="relative flex shrink-0 items-center justify-center md:w-full">
              {active && (
                <span
                  aria-hidden="true"
                  className="hidden h-8 w-1 rounded-r-full bg-white md:absolute md:left-0 md:block"
                />
              )}
              <button
                type="button"
                onClick={() => onSelectServer(srv.projectId)}
                title={`${srv.projectName} (${srv.inviteCode})`}
                className={`flex h-11 w-11 items-center justify-center bg-gradient-to-br text-xs font-bold text-white transition-all duration-150 ${getServerGradient(srv.projectId)} ${
                  active
                    ? 'rounded-2xl ring-2 ring-[#E6EDF3]/80 ring-offset-2 ring-offset-[#0A0E14]'
                    : 'rounded-[24px] opacity-80 hover:rounded-2xl hover:opacity-100'
                }`}
              >
                {getServerInitials(srv.projectName)}
              </button>
            </div>
          );
        })}

        <span className="h-7 w-px shrink-0 bg-[#263040] md:my-1 md:h-px md:w-8" />

        <button
          type="button"
          onClick={onOpenCreateServer}
          title="Create a new Server"
          aria-label="Create a new Server"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[24px] border border-[#263040] bg-[#141A23] text-[#22C55E] transition-all hover:rounded-2xl hover:bg-[#16A34A] hover:text-white"
        >
          <Plus className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onOpenJoinServer}
          title="Join a Server with Invite Code"
          aria-label="Join a Server"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[24px] border border-[#263040] bg-[#141A23] text-[#79B8FF] transition-all hover:rounded-2xl hover:bg-[#4B8BF5] hover:text-white"
        >
          <UserPlus className="h-4 w-4" />
        </button>
      </aside>

      {/* Mobile backdrop for Channels & Members drawer */}
      {mobileSidebarOpen && (
        <button
          type="button"
          aria-label="Close channels panel"
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
        />
      )}

      {/* Server Channels + Voice + Members Sidebar */}
      <aside
        className={`${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } fixed inset-y-0 left-0 z-40 flex w-[264px] shrink-0 flex-col border-r border-[#263040] bg-[#141A23] transition-transform duration-200 lg:static lg:z-auto lg:w-[244px] lg:translate-x-0`}
      >
        {/* Server Header */}
        <div className="border-b border-[#263040] px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold text-[#E6EDF3]">
                {activeServer.projectName}
              </p>
              <p className="text-[11px] text-[#6E7D90]">
                {members.length} {members.length === 1 ? 'member' : 'members'} · {activeServer.unityVersion}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {isServerOwner && (
                <button
                  type="button"
                  onClick={() => void openServerSettings()}
                  title="Server Settings"
                  aria-label="Server Settings"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#263040] bg-[#0D1117] text-[#9BA8B8] transition-colors hover:border-[#4B8BF5] hover:text-[#E6EDF3]"
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="Close channels"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#263040] text-[#9BA8B8] lg:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void copyInvite()}
            className="mt-2.5 flex h-8 w-full items-center justify-between rounded-md border border-[#263040] bg-[#0D1117] px-2.5 text-xs transition-colors hover:border-[#4B8BF5]"
          >
            <span className="text-[#9BA8B8]">Invite Code</span>
            <span className="inline-flex items-center gap-1.5 font-mono font-medium text-[#79B8FF]">
              {copiedInvite ? <Check className="h-3 w-3 text-[#22C55E]" /> : <Copy className="h-3 w-3" />}
              {activeServer.inviteCode}
            </span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-2 py-3 space-y-4">
          {/* Text Channels */}
          <div>
            <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[#6E7D90]">
              Text Channels
            </p>
            <div className="mt-1 space-y-0.5">
              {CHANNELS.map((c) => {
                const active = channel === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setChannel(c.id);
                      setMobileSidebarOpen(false);
                    }}
                    className={`flex min-h-[36px] w-full items-center gap-2 rounded-md px-2.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#212E42] text-[#E6EDF3]'
                        : 'text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]'
                    }`}
                  >
                    <Hash className="h-3.5 w-3.5 shrink-0 text-[#6E7D90]" />
                    <span className="truncate">{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice Channel */}
          <div>
            <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[#6E7D90]">
              Voice Channels
            </p>
            <button
              type="button"
              onClick={() => {
                setMobileSidebarOpen(false);
                onOpenVoiceView();
              }}
              className="mt-1 flex min-h-[36px] w-full items-center justify-between rounded-md px-2.5 text-xs font-medium text-[#9BA8B8] transition-colors hover:bg-[#1A222E] hover:text-[#E6EDF3]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Volume2 className={`h-3.5 w-3.5 shrink-0 ${voice.peers.length > 0 ? 'text-[#22C55E]' : 'text-[#6E7D90]'}`} />
                <span className="truncate">Main Voice Room</span>
              </span>
              {voice.peers.length > 0 && (
                <span className="font-mono text-[11px] text-[#4ADE80] tabular-nums">
                  {voice.peers.length}
                </span>
              )}
            </button>

            {voice.peers.length > 0 && (
              <div className="mt-1 space-y-1 pl-6 pr-2">
                {voice.peers.map((peer) => {
                  const style = getAvatarStyleFor(peer.uid);
                  return (
                    <div key={peer.uid} className="flex items-center gap-2 py-0.5 text-xs text-[#CBD5E1]">
                      <AnimatedAvatar
                        name={peer.displayName}
                        photoURL={peer.photoURL}
                        size="xs"
                        effect={style.effect}
                        status={style.status}
                        speaking={peer.speaking && !peer.muted}
                      />
                      <span className="truncate">{peer.displayName}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Members Roster */}
          <div>
            <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[#6E7D90]">
              Members — {members.length}
            </p>
            <div className="mt-1.5 space-y-1">
              {members.map((m) => {
                const style = getAvatarStyleFor(m.uid);
                const inVoice = voice.peers.some((p) => p.uid === m.uid);
                return (
                  <div
                    key={m.uid}
                    className="flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#1A222E]/60"
                  >
                    <AnimatedAvatar
                      name={m.displayName}
                      photoURL={m.photoURL}
                      size="xs"
                      effect={style.effect}
                      status={style.status}
                      showStatus
                      speaking={inVoice && voice.peers.find((p) => p.uid === m.uid)?.speaking && !voice.peers.find((p) => p.uid === m.uid)?.muted}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1 truncate text-xs font-medium text-[#E6EDF3]">
                        <span className="truncate">{m.displayName}</span>
                        {m.role === 'owner' && (
                          <Crown className="h-3 w-3 shrink-0 text-[#F59E0B]" />
                        )}
                      </p>
                      <p className="truncate text-[10px] text-[#6E7D90]">
                        {inVoice ? 'In voice call' : m.role === 'owner' ? 'Server Owner' : 'Member'}
                      </p>
                    </div>
                    {isServerOwner && m.uid !== user.uid && (
                      confirmKickUid === m.uid ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleRemoveMember(m)}
                            className="rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-[#EF4444]"
                          >
                            Kick
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmKickUid(null)}
                            className="rounded border border-[#263040] px-1.5 py-0.5 text-[10px] text-[#9BA8B8] hover:text-[#E6EDF3]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmKickUid(m.uid)}
                          title={`Remove ${m.displayName}`}
                          aria-label={`Remove ${m.displayName}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#6E7D90] transition-colors hover:bg-[#EF4444]/15 hover:text-[#FCA5A5]"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom quick link to code studio */}
        <div className="border-t border-[#263040] p-2.5">
          <button
            type="button"
            onClick={onOpenStudioView}
            className="flex h-8 w-full items-center justify-center rounded-md border border-[#263040] bg-[#0D1117] text-xs font-medium text-[#E6EDF3] hover:bg-[#1A222E]"
          >
            Open Code Studio
          </button>
        </div>
      </aside>

      {/* Main Channel Chat Pane */}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Channel Header */}
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#263040] bg-[#141A23] px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open channels and members"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#263040] text-[#E6EDF3] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Hash className="h-4 w-4 shrink-0 text-[#6E7D90]" />
            <span className="truncate text-sm font-semibold text-[#E6EDF3]">
              {channelMeta.name}
            </span>
            <span className="hidden truncate border-l border-[#263040] pl-2.5 text-xs text-[#6E7D90] sm:inline">
              {channelMeta.topic}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenVoiceView}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#263040] bg-[#0D1117] px-2.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#1A222E]"
          >
            <Headphones className={`h-3.5 w-3.5 ${voice.joined ? 'text-[#4ADE80]' : 'text-[#4B8BF5]'}`} />
            <span className="hidden sm:inline">
              {voice.joined ? 'Open Call' : 'Voice'}
            </span>
            {voice.peers.length > 0 && (
              <span className="font-mono text-[11px] text-[#4ADE80] tabular-nums">
                {voice.peers.length}
              </span>
            )}
          </button>
        </div>

        {error && (
          <div className="border-b border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2 text-xs text-[#FCA5A5]">
            {error}
          </div>
        )}

        {/* Message List */}
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
          {channelMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#263040] bg-[#141A23] text-[#79B8FF]">
                <Hash className="h-6 w-6" />
              </div>
              <h2 className="mt-3 font-display text-lg font-semibold text-[#E6EDF3]">
                Welcome to #{channelMeta.name}
              </h2>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#9BA8B8]">
                {channelMeta.topic} Share invite code{' '}
                <span className="font-mono text-[#79B8FF]">{activeServer.inviteCode}</span> to bring your teammates in.
              </p>
            </div>
          ) : (
            channelMessages.map((msg) => {
              const style = getAvatarStyleFor(msg.authorId);
              const canDelete = msg.authorId === user.uid || activeServer.ownerId === user.uid;
              return (
                <div key={msg.id} className="group flex items-start gap-3">
                  <AnimatedAvatar
                    name={msg.authorName}
                    photoURL={msg.authorPhoto}
                    size="sm"
                    effect={style.effect}
                    status={style.status}
                    showStatus
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="truncate text-sm font-semibold text-[#E6EDF3]">
                        {msg.authorName}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[#6E7D90] tabular-nums">
                        {formatMessageTime(msg.createdAt)}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteMessage(msg.id)}
                          aria-label="Delete message"
                          className="ml-auto opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 text-[#6E7D90] hover:text-[#FCA5A5]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-[#CBD5E1]">
                      {msg.body}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {/* Message Composer */}
        <form
          onSubmit={(e) => void handleSend(e)}
          className="border-t border-[#263040] bg-[#141A23] px-3 py-2.5 sm:px-4"
        >
          <div className="flex items-center gap-2 rounded-xl border border-[#263040] bg-[#0D1117] px-3 py-1.5 focus-within:border-[#4B8BF5]">
            <input
              type="text"
              value={draft}
              maxLength={LIMITS.COMMENT_BODY_MAX}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Message #${channelMeta.name}...`}
              className="h-9 min-w-0 flex-1 bg-transparent text-sm text-[#E6EDF3] outline-none placeholder:text-[#6E7D90]"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              aria-label="Send message"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#4B8BF5] text-white transition-colors hover:bg-[#60A0FF] disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </main>

      {showSettings && activeServer && (
        <ServerSettingsModal
          initialName={activeServer.projectName}
          initialDescription={settingsDesc}
          initialUnityVersion={activeServer.unityVersion}
          inviteCode={activeServer.inviteCode}
          onClose={() => setShowSettings(false)}
          onSave={(data) => onUpdateServer(activeServer.projectId, data)}
        />
      )}
    </div>
  );
};
