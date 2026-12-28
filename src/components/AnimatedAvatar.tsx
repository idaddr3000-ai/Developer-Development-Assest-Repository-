import React, { useEffect, useState } from 'react';
import type { AvatarEffect, PresenceStatus } from '../types';

export interface AvatarEffectOption {
  id: AvatarEffect;
  label: string;
  description: string;
}

export const AVATAR_EFFECT_OPTIONS: AvatarEffectOption[] = [
  { id: 'none', label: 'Classic', description: 'Clean studio ring' },
  { id: 'pulse', label: 'Pulse', description: 'Electric blue radar' },
  { id: 'cyber', label: 'Cyber', description: 'Spinning neon orbit' },
  { id: 'aurora', label: 'Aurora', description: 'Flowing conic gradient' },
  { id: 'flame', label: 'Ember', description: 'Warm glowing halo' },
  { id: 'holo', label: 'Holo', description: 'Prismatic shimmer ring' },
];

export const PRESENCE_STATUS_OPTIONS: Array<{
  id: PresenceStatus;
  label: string;
  colorClass: string;
}> = [
  { id: 'online', label: 'Online', colorClass: 'bg-[#22C55E]' },
  { id: 'idle', label: 'Idle', colorClass: 'bg-[#F59E0B]' },
  { id: 'dnd', label: 'Do Not Disturb', colorClass: 'bg-[#EF4444]' },
  { id: 'invisible', label: 'Invisible', colorClass: 'bg-[#64748B]' },
];

const STATUS_DOT_COLOR: Record<PresenceStatus, string> = {
  online: 'bg-[#22C55E]',
  idle: 'bg-[#F59E0B]',
  dnd: 'bg-[#EF4444]',
  invisible: 'bg-[#64748B]',
};

const EFFECT_STORAGE_PREFIX = 'ddcsas_avatar_style_v1_';

export interface LocalAvatarStyle {
  effect: AvatarEffect;
  status: PresenceStatus;
}

export function loadLocalAvatarStyle(uid: string | null | undefined): LocalAvatarStyle {
  if (!uid || typeof window === 'undefined') {
    return { effect: 'aurora', status: 'online' };
  }
  try {
    const raw = window.localStorage.getItem(`${EFFECT_STORAGE_PREFIX}${uid}`);
    if (!raw) return { effect: 'aurora', status: 'online' };
    const parsed = JSON.parse(raw) as Partial<LocalAvatarStyle>;
    const validEffect = AVATAR_EFFECT_OPTIONS.some((o) => o.id === parsed.effect)
      ? (parsed.effect as AvatarEffect)
      : 'aurora';
    const validStatus = PRESENCE_STATUS_OPTIONS.some((o) => o.id === parsed.status)
      ? (parsed.status as PresenceStatus)
      : 'online';
    return { effect: validEffect, status: validStatus };
  } catch {
    return { effect: 'aurora', status: 'online' };
  }
}

export function saveLocalAvatarStyle(uid: string, style: LocalAvatarStyle) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${EFFECT_STORAGE_PREFIX}${uid}`, JSON.stringify(style));
  } catch {
    // Ignore storage quota errors
  }
}

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'U';
  return clean
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export interface AnimatedAvatarProps {
  name: string;
  photoURL?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  effect?: AvatarEffect;
  status?: PresenceStatus;
  showStatus?: boolean;
  speaking?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: { outer: 'h-7 w-7', pad: 'p-[2px]', text: 'text-[10px]', dot: 'h-2 w-2 border-[1.5px]' },
  sm: { outer: 'h-9 w-9', pad: 'p-[2px]', text: 'text-xs', dot: 'h-2.5 w-2.5 border-2' },
  md: { outer: 'h-10 w-10', pad: 'p-[2.5px]', text: 'text-xs', dot: 'h-2.5 w-2.5 border-2' },
  lg: { outer: 'h-12 w-12', pad: 'p-[3px]', text: 'text-sm', dot: 'h-3 w-3 border-2' },
  xl: { outer: 'h-16 w-16', pad: 'p-[3.5px]', text: 'text-lg', dot: 'h-3.5 w-3.5 border-2' },
} as const;

export const AnimatedAvatar: React.FC<AnimatedAvatarProps> = ({
  name,
  photoURL,
  size = 'sm',
  effect = 'none',
  status = 'online',
  showStatus = false,
  speaking = false,
  className = '',
}) => {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [photoURL]);

  const s = SIZE_MAP[size];
  const ringClass = speaking
    ? 'avatar-ring-speaking'
    : effect === 'pulse'
      ? 'avatar-ring-pulse'
      : effect === 'cyber'
        ? 'avatar-ring-cyber'
        : effect === 'aurora'
          ? 'avatar-ring-aurora'
          : effect === 'flame'
            ? 'avatar-ring-flame'
            : effect === 'holo'
              ? 'avatar-ring-holo'
              : 'avatar-ring-none';

  return (
    <div className={`relative inline-flex shrink-0 ${s.outer} ${className}`}>
      <div className={`relative flex h-full w-full items-center justify-center rounded-full ${ringClass} ${s.pad}`}>
        <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#1E293B] font-semibold text-[#E6EDF3]">
          {photoURL && !broken ? (
            <img
              src={photoURL}
              alt={name}
              referrerPolicy="no-referrer"
              onError={() => setBroken(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className={s.text}>{getInitials(name)}</span>
          )}
        </div>
      </div>

      {showStatus && (
        <span
          aria-label={`Status: ${status}`}
          className={`absolute -bottom-0.5 -right-0.5 rounded-full border-[#11161F] ${s.dot} ${STATUS_DOT_COLOR[status]}`}
        />
      )}
    </div>
  );
};
