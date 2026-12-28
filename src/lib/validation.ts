import type { ScriptCategory, ScriptLanguage } from '../types';

export const LIMITS = {
  DISPLAY_NAME_MAX: 80,
  PROJECT_NAME_MAX: 80,
  PROJECT_DESC_MAX: 400,
  UNITY_VERSION_MAX: 32,
  INVITE_MIN: 6,
  INVITE_MAX: 12,
  SCRIPT_NAME_MAX: 100,
  SCRIPT_FOLDER_MAX: 120,
  SCRIPT_DESC_MAX: 400,
  SCRIPT_CODE_MAX: 120000,
  COMMUNITY_TITLE_MAX: 100,
  COMMUNITY_DESC_MAX: 500,
  COMMUNITY_CODE_MAX: 80000,
  COMMENT_BODY_MAX: 1500,
} as const;

export const UNITY_VERSIONS = [
  'Unity 6 (6000.0)',
  'Unity 2022.3 LTS',
  'Unity 2021.3 LTS',
  'Unity 2023.2',
] as const;

export const SCRIPT_CATEGORIES: ScriptCategory[] = [
  'Movement',
  'Camera',
  'Combat',
  'Inventory',
  'Audio',
  'UI',
  'Utility',
  'Multiplayer',
];

const INVITE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(length = 8): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += INVITE_CHARS[bytes[i] % INVITE_CHARS.length];
  }
  return out;
}

export function generateSafeId(prefix = 'id'): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
  return `${prefix}_${token}`;
}

export function normalizeInviteCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LIMITS.INVITE_MAX);
}

export function clampStr(value: string, max: number): string {
  return value.slice(0, max);
}

export function inferLanguageFromFileName(fileName: string): ScriptLanguage {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.hlsl') || lower.endsWith('.cginc')) return 'hlsl';
  if (lower.endsWith('.shader')) return 'shader';
  if (lower.endsWith('.json') || lower.endsWith('.asmdef')) return 'json';
  return 'csharp';
}

export function sanitizeFileName(raw: string, fallback = 'NewScript.cs'): string {
  const cleaned = raw.trim().replace(/[<>:"/\\|?*]+/g, '_').slice(0, LIMITS.SCRIPT_NAME_MAX);
  if (!cleaned) return fallback;
  if (!cleaned.includes('.')) return `${cleaned}.cs`;
  return cleaned;
}

export function sanitizeFolder(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.\./g, '')
    .slice(0, LIMITS.SCRIPT_FOLDER_MAX);
  return cleaned || 'Assets/Scripts';
}

export function downloadTextFile(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
