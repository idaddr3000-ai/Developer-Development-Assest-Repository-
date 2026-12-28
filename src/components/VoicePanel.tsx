import React from 'react';
import {
  Headphones,
  HeadphoneOff,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import type { UseVoiceChatResult } from '../hooks/useVoiceChat';
import type { AvatarEffect, PresenceStatus } from '../types';
import { AnimatedAvatar } from './AnimatedAvatar';

interface VoicePanelProps {
  voice: UseVoiceChatResult;
  currentUid: string;
  projectName: string;
  inviteCode: string;
  myAvatarEffect?: AvatarEffect;
  myStatus?: PresenceStatus;
  compact?: boolean;
  onCopyInvite?: () => void;
}

function MeterBar({ level, muted }: { level: number; muted: boolean }) {
  const pct = muted ? 0 : Math.min(100, Math.round(level * 100));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#263040]">
      <div
        className={`h-full rounded-full transition-all duration-75 ${
          pct > 18 ? 'bg-[#22C55E]' : 'bg-[#4B8BF5]'
        }`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export const VoiceDockCompact: React.FC<{
  voice: UseVoiceChatResult;
  currentUid: string;
  onOpenVoiceView: () => void;
}> = ({ voice, currentUid, onOpenVoiceView }) => {
  const peerCount = voice.peers.length;
  return (
    <div className="border-t border-[#263040] bg-[#11161F] p-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenVoiceView}
          className="flex min-w-0 items-center gap-2 text-left text-xs font-medium text-[#E6EDF3] hover:text-white"
        >
          <Volume2 className={`h-4 w-4 shrink-0 ${voice.joined ? 'text-[#22C55E]' : 'text-[#6E7D90]'}`} />
          <span className="truncate">
            {voice.joined ? 'Voice Connected' : 'Voice Channel'}
          </span>
        </button>
        <span className="shrink-0 text-[11px] text-[#6E7D90] tabular-nums">
          {peerCount} in call
        </span>
      </div>

      {voice.joined ? (
        <div className="mt-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void voice.toggleMute()}
            title={voice.muted ? 'Unmute microphone' : 'Mute microphone'}
            className={`inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md border text-xs font-medium transition-colors ${
              voice.muted
                ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]'
                : 'border-[#263040] bg-[#1A222E] text-[#E6EDF3] hover:bg-[#212B3A]'
            }`}
          >
            {voice.muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            {voice.muted ? 'Muted' : 'Mic'}
          </button>
          <button
            type="button"
            onClick={voice.toggleDeafen}
            title={voice.deafened ? 'Undeafen audio' : 'Deafen audio'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
              voice.deafened
                ? 'border-[#E5A00D]/40 bg-[#E5A00D]/15 text-[#FCD34D]'
                : 'border-[#263040] bg-[#1A222E] text-[#9BA8B8] hover:bg-[#212B3A] hover:text-[#E6EDF3]'
            }`}
          >
            {voice.deafened ? <HeadphoneOff className="h-3.5 w-3.5" /> : <Headphones className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => void voice.leaveVoice()}
            title="Leave voice call"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/25"
          >
            <PhoneOff className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void voice.joinVoice()}
          disabled={voice.joining}
          className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#4B8BF5] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#60A0FF] disabled:opacity-60"
        >
          <PhoneCall className="h-3.5 w-3.5" />
          {voice.joining ? 'Connecting mic...' : peerCount > 0 ? 'Join Friend in Voice' : 'Start Voice Call'}
        </button>
      )}

      {voice.joined && (
        <div className="mt-2">
          <MeterBar level={voice.localLevel} muted={voice.muted} />
        </div>
      )}

      {voice.voiceError && (
        <p className="mt-2 text-[11px] leading-snug text-[#FCA5A5]">
          {voice.voiceError}
        </p>
      )}

      {voice.peers.some((p) => p.uid !== currentUid) && (
        <p className="mt-2 truncate text-[11px] text-[#9BA8B8]">
          Also in call:{' '}
          {voice.peers
            .filter((p) => p.uid !== currentUid)
            .map((p) => p.displayName)
            .join(', ')}
        </p>
      )}
    </div>
  );
};

export const VoicePanel: React.FC<VoicePanelProps> = ({
  voice,
  currentUid,
  projectName,
  inviteCode,
  myAvatarEffect = 'aurora',
  myStatus = 'online',
  compact = false,
  onCopyInvite,
}) => {
  return (
    <div className={compact ? 'flex h-full flex-col' : 'mx-auto flex h-full w-full max-w-4xl flex-col px-6 py-8'}>
      <div className={compact ? 'border-b border-[#263040] p-4' : 'mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#263040] pb-5'}>
        <div>
          <h2 className="font-display text-lg font-semibold text-[#E6EDF3]">
            {compact ? 'Voice Channel' : `${projectName} Voice Room`}
          </h2>
          <p className="mt-1 text-xs text-[#9BA8B8]">
            Direct peer-to-peer audio between teammates in this project
            <span aria-hidden="true"> · </span>
            <span className="font-mono text-[#E6EDF3] tabular-nums">{voice.peers.length} connected</span>
          </p>
        </div>
        {!compact && onCopyInvite && (
          <button
            type="button"
            onClick={onCopyInvite}
            className="inline-flex items-center gap-2 rounded-lg border border-[#263040] bg-[#1A222E] px-3.5 py-2 text-xs font-medium text-[#E6EDF3] transition-colors hover:bg-[#212B3A]"
          >
            Invite code: <span className="font-mono text-[#79B8FF]">{inviteCode}</span>
          </button>
        )}
      </div>

      {/* Controls */}
      <div className={compact ? 'space-y-3 p-4' : 'grid grid-cols-1 gap-6 lg:grid-cols-3'}>
        <div className={compact ? 'space-y-3' : 'space-y-4 lg:col-span-2'}>
          {voice.voiceError && (
            <div className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3.5 text-xs leading-relaxed text-[#FCA5A5]">
              <p className="font-medium text-[#FEE2E2]">{voice.voiceError}</p>
              {voice.voiceError.toLowerCase().includes('permission') && (
                <div className="mt-2.5 space-y-1.5 border-t border-[#EF4444]/25 pt-2.5 text-[11px] text-[#E6EDF3]/90">
                  <p>
                    <strong>Android:</strong> Long-press the DDCSAS icon → App info → Site settings / Permissions → Microphone → Allow. (Or open Chrome → ⋮ → Settings → Site settings → Microphone → Allow.)
                  </p>
                  <p>
                    <strong>Windows:</strong> Click the lock/settings icon in the address bar → Microphone → Allow, then reload.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Active participants list */}
          <div className="space-y-2">
            {voice.peers.length === 0 ? (
              <div className="rounded-xl border border-[#263040] bg-[#141A23] p-5 text-center">
                <Volume2 className="mx-auto h-6 w-6 text-[#6E7D90]" />
                <p className="mt-2.5 text-sm font-medium text-[#E6EDF3]">
                  {voice.joined ? 'Connecting you to the voice room...' : 'Nobody is in the voice room yet'}
                </p>
                <p className="mt-1 text-xs text-[#9BA8B8]">
                  {voice.joined
                    ? 'Hold on a moment while your microphone slot syncs.'
                    : (
                      <>
                        Join now and share invite code <span className="font-mono text-[#E6EDF3]">{inviteCode}</span> with your friend so they can hop in.
                      </>
                    )}
                </p>
              </div>
            ) : (
              voice.peers.map((peer) => {
                const isMe = peer.uid === currentUid;
                const level = isMe ? voice.localLevel : voice.peerLevels[peer.uid] || 0;
                const status = isMe
                  ? voice.joined
                    ? 'Connected'
                    : 'Idle'
                  : voice.peerStatuses[peer.uid] || (voice.joined ? 'Connecting' : 'Waiting for you');
                const isMuted = isMe ? voice.muted : peer.muted;

                return (
                  <div
                    key={peer.uid}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      !isMuted && (level > 0.2 || peer.speaking)
                        ? 'border-[#22C55E]/60 bg-[#141F1A]'
                        : 'border-[#263040] bg-[#141A23]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <AnimatedAvatar
                        name={peer.displayName}
                        photoURL={peer.photoURL}
                        size="sm"
                        effect={isMe ? myAvatarEffect : 'cyber'}
                        status={isMe ? myStatus : 'online'}
                        showStatus
                        speaking={!isMuted && (level > 0.2 || peer.speaking)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium text-[#E6EDF3]">
                            {peer.displayName}
                            {isMe ? ' (You)' : ''}
                          </span>
                          <span className="shrink-0 text-xs text-[#9BA8B8]">
                            {isMuted ? 'Muted' : status}
                          </span>
                        </div>
                        <div className="mt-2">
                          <MeterBar level={level} muted={isMuted} />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Primary call action row */}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {!voice.joined ? (
              <button
                type="button"
                onClick={() => void voice.joinVoice()}
                disabled={voice.joining}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#4B8BF5] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#60A0FF] disabled:opacity-60"
              >
                <PhoneCall className="h-4 w-4" />
                {voice.joining ? 'Requesting microphone...' : 'Join Voice Chat'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void voice.toggleMute()}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                    voice.muted
                      ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]'
                      : 'border-[#263040] bg-[#1A222E] text-[#E6EDF3] hover:bg-[#212B3A]'
                  }`}
                >
                  {voice.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {voice.muted ? 'Unmute Mic' : 'Mute Mic'}
                </button>
                <button
                  type="button"
                  onClick={voice.toggleDeafen}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                    voice.deafened
                      ? 'border-[#E5A00D]/40 bg-[#E5A00D]/15 text-[#FCD34D]'
                      : 'border-[#263040] bg-[#1A222E] text-[#E6EDF3] hover:bg-[#212B3A]'
                  }`}
                >
                  {voice.deafened ? <HeadphoneOff className="h-4 w-4" /> : <Headphones className="h-4 w-4" />}
                  {voice.deafened ? 'Undeafen' : 'Deafen'}
                </button>
                <button
                  type="button"
                  disabled={voice.reconnecting}
                  onClick={() => void voice.reconnectAudio()}
                  title="Reconnect microphone and audio if muted/stuck after switching apps"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#263040] bg-[#1A222E] px-3.5 py-2 text-sm font-medium text-[#E6EDF3] transition-colors hover:bg-[#212B3A] disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${voice.reconnecting ? 'animate-spin' : ''}`} />
                  {voice.reconnecting ? 'Fixing...' : 'Fix Audio'}
                </button>
                <button
                  type="button"
                  onClick={() => void voice.leaveVoice()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/15 px-4 py-2 text-sm font-medium text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/25"
                >
                  <PhoneOff className="h-4 w-4" />
                  Leave Call
                </button>
              </>
            )}
          </div>
          {voice.joined && (
            <p className="text-[11px] leading-relaxed text-[#6E7D90]">
              If you refresh, close the app, or leave it in the background too long, you are automatically removed from voice so nobody gets stuck.
            </p>
          )}
        </div>

        {/* Audio device settings */}
        <div className="rounded-xl border border-[#263040] bg-[#141A23] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#E6EDF3]">
              Audio Input Device
            </h3>
            <button
              type="button"
              onClick={() => void voice.refreshDevices()}
              title="Refresh audio devices"
              className="rounded p-1 text-[#9BA8B8] hover:bg-[#212B3A] hover:text-[#E6EDF3]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
          <label className="mt-3 block text-xs text-[#9BA8B8]" htmlFor={compact ? 'mic-compact' : 'mic-full'}>
            Microphone
          </label>
          <select
            id={compact ? 'mic-compact' : 'mic-full'}
            value={voice.selectedInputId}
            onChange={(e) => void voice.selectAudioInput(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-xs text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          >
            {voice.audioInputs.length === 0 ? (
              <option value="">Default system microphone</option>
            ) : (
              voice.audioInputs.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))
            )}
          </select>
          <p className="mt-3 text-xs leading-relaxed text-[#6E7D90]">
            Echo cancellation and noise suppression stay enabled automatically for clear headset calls while coding.
          </p>
        </div>
      </div>
    </div>
  );
};
