import type { Timestamp } from 'firebase/firestore';

export type ScriptLanguage = 'csharp' | 'hlsl' | 'shader' | 'json';

export type ScriptCategory =
  | 'Movement'
  | 'Camera'
  | 'Combat'
  | 'Inventory'
  | 'Audio'
  | 'UI'
  | 'Utility'
  | 'Multiplayer';

export interface UserProjectRef {
  projectId: string;
  projectName: string;
  unityVersion: string;
  role: 'owner' | 'collaborator';
  ownerId: string;
  inviteCode: string;
  joinedAt: Timestamp | null;
}

export interface ProjectDoc {
  id: string;
  name: string;
  description: string;
  unityVersion: string;
  ownerId: string;
  inviteCode: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ProjectMember {
  uid: string;
  displayName: string;
  photoURL: string;
  role: 'owner' | 'collaborator';
  inviteCode: string;
  activeFileId: string;
  joinedAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ProjectScript {
  id: string;
  name: string;
  folder: string;
  language: ScriptLanguage;
  code: string;
  description: string;
  authorId: string;
  authorName: string;
  lastEditorId: string;
  lastEditorName: string;
  version: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ProjectComment {
  id: string;
  scriptId: string;
  scriptName: string;
  lineNumber: number;
  body: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  createdAt: Timestamp | null;
}

export interface VoicePeer {
  uid: string;
  displayName: string;
  photoURL: string;
  muted: boolean;
  speaking: boolean;
  joinedAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface VoiceSignal {
  id: string;
  fromUid: string;
  toUid: string;
  type: 'offer' | 'answer' | 'ice';
  payload: string;
  createdAt: Timestamp | null;
}

export interface CommunityScript {
  id: string;
  title: string;
  fileName: string;
  category: ScriptCategory;
  unityVersion: string;
  description: string;
  code: string;
  authorId: string;
  authorName: string;
  isPublic: boolean;
  likesCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type AvatarEffect = 'none' | 'pulse' | 'cyber' | 'aurora' | 'flame' | 'holo';

export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'invisible';

export type ServerChannelId = 'general' | 'scripts' | 'bugs' | 'showcase';

export interface PublicProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  unityVersion: string;
  avatarEffect?: AvatarEffect;
  presenceStatus?: PresenceStatus;
}

export type AppView = 'studio' | 'servers' | 'community' | 'voice' | 'assistant';
