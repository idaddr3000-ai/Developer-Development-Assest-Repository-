import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Code2,
  Download,
  FolderCode,
  FolderPlus,
  FolderSync,
  Headphones,
  LogOut,
  Mail,
  Mic,
  MicOff,
  Pencil,
  PhoneOff,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  WifiOff,
} from 'lucide-react';
import { updateProfile } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { useVoiceChat } from './hooks/useVoiceChat';
import { db, extractErrorMessage, handleFirestoreError, OperationType } from './lib/firebase';
import {
  isDirectorySyncSupported,
  pickUnityDirectory,
  readScriptsFromDirectory,
  syncAllScriptsToDirectory,
  writeScriptToDirectory,
} from './lib/unitySync';
import {
  clampStr,
  generateInviteCode,
  generateSafeId,
  LIMITS,
  normalizeInviteCode,
} from './lib/validation';
import type {
  AppView,
  AvatarEffect,
  CommunityScript,
  PresenceStatus,
  ProjectScript,
  ScriptLanguage,
  UserProjectRef,
} from './types';
import {
  AnimatedAvatar,
  AVATAR_EFFECT_OPTIONS,
  loadLocalAvatarStyle,
  PRESENCE_STATUS_OPTIONS,
  saveLocalAvatarStyle,
} from './components/AnimatedAvatar';
import { AssistantPanel } from './components/AssistantPanel';
import { CommunityView } from './components/CommunityView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  CreateProjectModal,
  DeleteProjectModal,
  JoinProjectModal,
  PrivacyTermsModal,
  UnityFolderSyncModal,
  WhatsNewModal,
  WindowsInstallModal,
} from './components/Modals';
import { LandingWebsite } from './components/LandingWebsite';
import { ServersView } from './components/ServersView';
import { SignInScreen } from './components/SignInScreen';
import { StudioWorkspace } from './components/StudioWorkspace';
import { VoicePanel } from './components/VoicePanel';

async function deleteRefsInChunks(refs: DocumentReference[]) {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    refs.slice(i, i + CHUNK_SIZE).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

function AppShell() {
  const {
    user,
    authReady,
    signOut,
    resendVerificationEmail,
    refreshVerificationStatus,
  } = useAuth();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const isOnline = useOnlineStatus();

  const [view, setView] = useState<AppView>(() => {
    if (typeof window === 'undefined') return 'studio';
    const v = new URLSearchParams(window.location.search).get('view');
    if (v === 'studio' || v === 'servers' || v === 'assistant' || v === 'community' || v === 'voice') {
      return v;
    }
    return 'studio';
  });
  const [projects, setProjects] = useState<UserProjectRef[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [projectsRetryKey, setProjectsRetryKey] = useState(0);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [lastActiveScriptId, setLastActiveScriptId] = useState<string | null>(null);
  const [forkedScriptId, setForkedScriptId] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] = useState<{ scriptId: string; code: string } | null>(null);
  const [verifyingBusy, setVerifyingBusy] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [avatarEffect, setAvatarEffect] = useState<AvatarEffect>('aurora');
  const [presenceStatus, setPresenceStatus] = useState<PresenceStatus>('online');

  const [projectScripts, setProjectScripts] = useState<ProjectScript[]>([]);
  const [loadingScripts, setLoadingScripts] = useState(false);
  const [scriptsError, setScriptsError] = useState<string | null>(null);

  const [unityDirHandle, setUnityDirHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showUnitySyncModal, setShowUnitySyncModal] = useState(false);
  const [showWhatsNewModal, setShowWhatsNewModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showSignInView, setShowSignInView] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('mode') === 'signin';
  });
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [displayNameOverride, setDisplayNameOverride] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setProfileMenuOpen(false);
    setEditingName(false);
    setDisplayNameOverride(null);
    if (user?.uid) {
      const saved = loadLocalAvatarStyle(user.uid);
      setAvatarEffect(saved.effect);
      setPresenceStatus(saved.status);
      // Hydrate from Firestore public profile if available
      void getDoc(doc(db, 'profiles', user.uid))
        .then((snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          const remoteEffect = data.avatarEffect as AvatarEffect | undefined;
          const remoteStatus = data.presenceStatus as PresenceStatus | undefined;
          if (remoteEffect) setAvatarEffect(remoteEffect);
          if (remoteStatus) setPresenceStatus(remoteStatus);
        })
        .catch(() => {});
    }
  }, [user?.uid]);

  const updateAvatarStyle = useCallback(
    async (nextEffect: AvatarEffect, nextStatus: PresenceStatus) => {
      setAvatarEffect(nextEffect);
      setPresenceStatus(nextStatus);
      if (!user) return;
      saveLocalAvatarStyle(user.uid, { effect: nextEffect, status: nextStatus });
      if (!user.emailVerified) return;
      const displayName = clampStr(
        user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
        LIMITS.DISPLAY_NAME_MAX
      );
      try {
        await updateDoc(doc(db, 'profiles', user.uid), {
          avatarEffect: nextEffect,
          presenceStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Fallback create if profile doc doesn't exist yet
        await setDoc(doc(db, 'profiles', user.uid), {
          uid: user.uid,
          displayName,
          photoURL: clampStr(user.photoURL || '', 500),
          unityVersion: 'Unity 6 (6000.0)',
          avatarEffect: nextEffect,
          presenceStatus: nextStatus,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [user]
  );

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 3400);
  }, []);

  const effectiveDisplayName =
    displayNameOverride || user?.displayName?.trim() || user?.email?.split('@')[0] || 'Developer';

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || savingName) return;
    const cleaned = clampStr(nameDraft.trim(), LIMITS.DISPLAY_NAME_MAX);
    if (!cleaned) return;
    setSavingName(true);
    try {
      await updateProfile(user, { displayName: cleaned });
      setDisplayNameOverride(cleaned);
      setEditingName(false);
      if (user.emailVerified) {
        await updateDoc(doc(db, 'profiles', user.uid), {
          displayName: cleaned,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        await updateDoc(doc(db, 'users', user.uid), {
          displayName: cleaned,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      notify(`Display name updated to ${cleaned}.`);
    } catch (err) {
      notify(extractErrorMessage(err));
    } finally {
      setSavingName(false);
    }
  };

  const handleUpdateServer = async (
    projectId: string,
    data: { name: string; description: string; unityVersion: string }
  ) => {
    if (!user) return;
    const nextName = clampStr(data.name, LIMITS.PROJECT_NAME_MAX);
    const nextDesc = clampStr(data.description, LIMITS.PROJECT_DESC_MAX);
    const nextUnity = clampStr(data.unityVersion, LIMITS.UNITY_VERSION_MAX);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'projects', projectId), {
        name: nextName,
        description: nextDesc,
        unityVersion: nextUnity,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', user.uid, 'projectRefs', projectId), {
        projectName: nextName,
        unityVersion: nextUnity,
      });
      await batch.commit();
      notify(`Updated server "${nextName}".`);
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  };

  // Load user's joined Unity projects from owner-scoped projectRefs
  useEffect(() => {
    if (!authReady || !user) {
      setProjects([]);
      setProjectsError(null);
      setLoadingProjects(false);
      return;
    }
    setLoadingProjects(true);
    setProjectsError(null);
    const path = `users/${user.uid}/projectRefs`;
    const unsubscribe = onSnapshot(
      query(collection(db, path), limit(30)),
      (snap) => {
        const list: UserProjectRef[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            projectId: data.projectId || d.id,
            projectName: data.projectName || 'Untitled Project',
            unityVersion: data.unityVersion || 'Unity 6 (6000.0)',
            role: data.role === 'owner' ? 'owner' : 'collaborator',
            ownerId: data.ownerId || '',
            inviteCode: data.inviteCode || '',
            joinedAt: data.joinedAt ?? null,
          };
        });
        setProjects(list);
        setProjectsError(null);
        setLoadingProjects(false);
        setActiveProjectId((prev) =>
          prev && list.some((p) => p.projectId === prev)
            ? prev
            : list[0]?.projectId ?? null
        );
      },
      (error) => {
        setLoadingProjects(false);
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          setProjectsError(extractErrorMessage(wrapped));
        }
      }
    );
    return unsubscribe;
  }, [authReady, user, projectsRetryKey]);

  const activeProject = projects.find((p) => p.projectId === activeProjectId) || null;
  const selectedScriptForAssistant =
    projectScripts.find((s) => s.id === lastActiveScriptId) || projectScripts[0] || null;
  const voice = useVoiceChat(activeProject?.projectId ?? null, user);

  // Lift active project's scripts listener so Studio, Assistant, and Unity Sync stay in sync
  useEffect(() => {
    if (!user || !activeProject) {
      setProjectScripts([]);
      setLoadingScripts(false);
      setScriptsError(null);
      return;
    }
    setLoadingScripts(true);
    setScriptsError(null);
    const scriptsPath = `projects/${activeProject.projectId}/scripts`;
    const unsubscribe = onSnapshot(
      query(collection(db, scriptsPath), limit(100)),
      (snap) => {
        const list: ProjectScript[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: data.name || 'Untitled.cs',
              folder: data.folder || 'Assets/Scripts',
              language: (data.language as ScriptLanguage) || 'csharp',
              code: data.code || '',
              description: data.description || '',
              authorId: data.authorId || '',
              authorName: data.authorName || 'Developer',
              lastEditorId: data.lastEditorId || '',
              lastEditorName: data.lastEditorName || 'Developer',
              version: Number(data.version || 1),
              createdAt: data.createdAt ?? null,
              updatedAt: data.updatedAt ?? null,
            };
          })
          .sort((a, b) => `${a.folder}/${a.name}`.localeCompare(`${b.folder}/${b.name}`));
        setProjectScripts(list);
        setLoadingScripts(false);
      },
      (err) => {
        setLoadingScripts(false);
        try {
          handleFirestoreError(err, OperationType.LIST, scriptsPath);
        } catch (wrapped) {
          setScriptsError(extractErrorMessage(wrapped));
        }
      }
    );
    return unsubscribe;
  }, [user, activeProject?.projectId]);

  const handleCreateProject = async (data: {
    name: string;
    description: string;
    unityVersion: string;
  }) => {
    if (!user) return;
    const projectId = generateSafeId('proj');
    const inviteCode = generateInviteCode(8);
    const displayName = clampStr(
      user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
      LIMITS.DISPLAY_NAME_MAX
    );

    const batch = writeBatch(db);
    batch.set(doc(db, 'projects', projectId), {
      name: clampStr(data.name, LIMITS.PROJECT_NAME_MAX),
      description: clampStr(data.description, LIMITS.PROJECT_DESC_MAX),
      unityVersion: clampStr(data.unityVersion, LIMITS.UNITY_VERSION_MAX),
      ownerId: user.uid,
      inviteCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'projects', projectId, 'members', user.uid), {
      uid: user.uid,
      displayName,
      photoURL: clampStr(user.photoURL || '', 500),
      role: 'owner',
      inviteCode,
      activeFileId: '',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'projectRefs', projectId), {
      projectId,
      projectName: clampStr(data.name, LIMITS.PROJECT_NAME_MAX),
      unityVersion: clampStr(data.unityVersion, LIMITS.UNITY_VERSION_MAX),
      role: 'owner',
      ownerId: user.uid,
      inviteCode,
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'invites', inviteCode), {
      projectId,
      projectName: clampStr(data.name, LIMITS.PROJECT_NAME_MAX),
      unityVersion: clampStr(data.unityVersion, LIMITS.UNITY_VERSION_MAX),
      ownerId: user.uid,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      setActiveProjectId(projectId);
      setView('studio');
      notify(`Created "${data.name}". Invite code: ${inviteCode}`);
    } catch (error) {
      throw new Error(extractErrorMessage(error));
    }
  };

  const handleJoinProject = async (rawCode: string) => {
    if (!user) return;
    const inviteCode = normalizeInviteCode(rawCode);
    const inviteSnap = await getDoc(doc(db, 'invites', inviteCode));
    if (!inviteSnap.exists()) {
      throw new Error('No Unity project found for that invite code.');
    }
    const invite = inviteSnap.data();
    const projectId = invite.projectId as string;

    if (projects.some((p) => p.projectId === projectId)) {
      setActiveProjectId(projectId);
      setView('studio');
      notify(`Opened "${invite.projectName}".`);
      return;
    }

    const displayName = clampStr(
      user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
      LIMITS.DISPLAY_NAME_MAX
    );

    const batch = writeBatch(db);
    batch.set(doc(db, 'projects', projectId, 'members', user.uid), {
      uid: user.uid,
      displayName,
      photoURL: clampStr(user.photoURL || '', 500),
      role: 'collaborator',
      inviteCode,
      activeFileId: '',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'projectRefs', projectId), {
      projectId,
      projectName: clampStr(invite.projectName || 'Shared Project', LIMITS.PROJECT_NAME_MAX),
      unityVersion: clampStr(invite.unityVersion || 'Unity 6 (6000.0)', LIMITS.UNITY_VERSION_MAX),
      role: 'collaborator',
      ownerId: invite.ownerId,
      inviteCode,
      joinedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      setActiveProjectId(projectId);
      setView('studio');
      notify(`Joined "${invite.projectName}".`);
    } catch (error) {
      throw new Error(extractErrorMessage(error));
    }
  };

  const handleCreateScript = async (data: {
    name: string;
    folder: string;
    language: ScriptLanguage;
    description: string;
    code: string;
  }): Promise<string> => {
    if (!user || !activeProject) {
      throw new Error('Open or create a Unity project first.');
    }
    const id = generateSafeId('scr');
    const displayName = clampStr(
      user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
      LIMITS.DISPLAY_NAME_MAX
    );
    const path = `projects/${activeProject.projectId}/scripts/${id}`;
    try {
      await setDoc(doc(db, path), {
        name: clampStr(data.name, LIMITS.SCRIPT_NAME_MAX),
        folder: clampStr(data.folder, LIMITS.SCRIPT_FOLDER_MAX),
        language: data.language,
        code: clampStr(data.code, LIMITS.SCRIPT_CODE_MAX),
        description: clampStr(data.description, LIMITS.SCRIPT_DESC_MAX),
        authorId: user.uid,
        authorName: displayName,
        lastEditorId: user.uid,
        lastEditorName: displayName,
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      notify(`Created ${data.name}.`);
      return id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
      throw err;
    }
  };

  const handleDeleteOrLeaveProject = async () => {
    if (!user || !activeProject) return;
    const target = activeProject;
    const isOwner = target.ownerId === user.uid;

    // Cleanly stop active voice session before removing membership
    if (voice.joined) {
      await voice.leaveVoice();
    }

    try {
      // Remove our own voice presence best-effort while still a project member
      try {
        await deleteDoc(doc(db, 'projects', target.projectId, 'voicePeers', user.uid));
      } catch {
        // Presence doc may not exist
      }

      if (isOwner) {
        const [scriptsSnap, commentsSnap, signalsSnap, membersSnap] = await Promise.all([
          getDocs(query(collection(db, 'projects', target.projectId, 'scripts'), limit(500))),
          getDocs(query(collection(db, 'projects', target.projectId, 'comments'), limit(500))),
          getDocs(
            query(
              collection(db, 'projects', target.projectId, 'voiceSignals'),
              where('toUid', '==', user.uid),
              limit(200)
            )
          ),
          getDocs(query(collection(db, 'projects', target.projectId, 'members'), limit(100))),
        ]);

        const subRefs: DocumentReference[] = [
          ...scriptsSnap.docs.map((d) => d.ref),
          ...commentsSnap.docs.map((d) => d.ref),
          ...signalsSnap.docs.map((d) => d.ref),
          ...membersSnap.docs.filter((d) => d.id !== user.uid).map((d) => d.ref),
        ];
        if (subRefs.length > 0) {
          await deleteRefsInChunks(subRefs);
        }

        // Remove owner membership, invite, project doc, and own projectRef last
        const finalBatch = writeBatch(db);
        finalBatch.delete(doc(db, 'projects', target.projectId, 'members', user.uid));
        if (target.inviteCode) {
          finalBatch.delete(doc(db, 'invites', target.inviteCode));
        }
        finalBatch.delete(doc(db, 'projects', target.projectId));
        finalBatch.delete(doc(db, 'users', user.uid, 'projectRefs', target.projectId));
        await finalBatch.commit();

        notify(`Deleted project "${target.projectName}".`);
      } else {
        const leaveBatch = writeBatch(db);
        leaveBatch.delete(doc(db, 'projects', target.projectId, 'members', user.uid));
        leaveBatch.delete(doc(db, 'users', user.uid, 'projectRefs', target.projectId));
        await leaveBatch.commit();
        notify(`Left project "${target.projectName}".`);
      }

      setActiveProjectId((curr) =>
        curr === target.projectId
          ? projects.find((p) => p.projectId !== target.projectId)?.projectId ?? null
          : curr
      );
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  };

  const handlePickUnityFolder = async () => {
    setSyncBusy(true);
    try {
      const handle = await pickUnityDirectory();
      if (handle) {
        setUnityDirHandle(handle);
        notify(`Linked Unity folder "${handle.name}".`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not link Unity folder.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleWriteScriptToUnity = async (
    script: Pick<ProjectScript, 'name' | 'folder' | 'code'>
  ) => {
    if (!unityDirHandle) {
      setShowUnitySyncModal(true);
      return;
    }
    try {
      const writtenPath = await writeScriptToDirectory(unityDirHandle, script);
      notify(`Saved to ${writtenPath}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to write to Unity folder.');
    }
  };

  const handlePullAllToUnity = async () => {
    if (!unityDirHandle || projectScripts.length === 0) return;
    setSyncBusy(true);
    try {
      const count = await syncAllScriptsToDirectory(unityDirHandle, projectScripts);
      notify(`Wrote ${count} script${count === 1 ? '' : 's'} into "${unityDirHandle.name}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to sync scripts to Unity folder.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePushAllFromUnity = async () => {
    if (!unityDirHandle || !user || !activeProject) return;
    setSyncBusy(true);
    try {
      const localFiles = await readScriptsFromDirectory(unityDirHandle, 40);
      if (localFiles.length === 0) {
        notify('No Unity scripts (.cs, .shader, .hlsl) found in that folder.');
        return;
      }
      const displayName = clampStr(
        user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
        LIMITS.DISPLAY_NAME_MAX
      );
      let created = 0;
      let updated = 0;
      for (const file of localFiles) {
        const existing = projectScripts.find(
          (s) =>
            s.name.toLowerCase() === file.name.toLowerCase() &&
            s.folder.toLowerCase() === file.folder.toLowerCase()
        );
        if (existing) {
          if (existing.code !== file.code) {
            await updateDoc(doc(db, 'projects', activeProject.projectId, 'scripts', existing.id), {
              code: clampStr(file.code, LIMITS.SCRIPT_CODE_MAX),
              lastEditorId: user.uid,
              lastEditorName: displayName,
              version: existing.version + 1,
              updatedAt: serverTimestamp(),
            });
            updated += 1;
          }
        } else {
          await handleCreateScript({
            name: file.name,
            folder: file.folder,
            language: file.language,
            description: `Synced from local folder ${unityDirHandle.name}`,
            code: file.code,
          });
          created += 1;
        }
      }
      notify(`Synced from Unity: ${created} added, ${updated} updated.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to read Unity folder.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleForkCommunityScript = async (script: CommunityScript) => {
    if (!user || !activeProject) return;
    const id = generateSafeId('scr');
    const displayName = clampStr(
      user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
      LIMITS.DISPLAY_NAME_MAX
    );
    const path = `projects/${activeProject.projectId}/scripts/${id}`;
    try {
      await setDoc(doc(db, path), {
        name: clampStr(script.fileName, LIMITS.SCRIPT_NAME_MAX),
        folder: `Assets/Scripts/${script.category}`,
        language: 'csharp',
        code: clampStr(script.code, LIMITS.SCRIPT_CODE_MAX),
        description: clampStr(`Forked from community: ${script.title}`, LIMITS.SCRIPT_DESC_MAX),
        authorId: user.uid,
        authorName: displayName,
        lastEditorId: user.uid,
        lastEditorName: displayName,
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setForkedScriptId(id);
      setView('studio');
      notify(`Added ${script.fileName} to ${activeProject.projectName}.`);
    } catch (error) {
      notify(extractErrorMessage(error));
    }
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0D1117] text-sm text-[#9BA8B8]">
        Loading DDCSAS...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        {showSignInView ? (
          <SignInScreen
            isInstallable={isInstallable}
            onTriggerInstall={() => void install()}
            onOpenInstallGuide={() => setShowInstallModal(true)}
            onOpenPrivacy={() => setShowPrivacyModal(true)}
            onBackToWebsite={() => setShowSignInView(false)}
          />
        ) : (
          <LandingWebsite
            onOpenSignIn={() => setShowSignInView(true)}
            onOpenInstallGuide={() => setShowInstallModal(true)}
            onOpenPrivacy={() => setShowPrivacyModal(true)}
            isInstallable={isInstallable}
            onTriggerInstall={() => void install()}
          />
        )}
        {showInstallModal && (
          <WindowsInstallModal
            onClose={() => setShowInstallModal(false)}
            isInstallable={isInstallable}
            onTriggerInstall={() => void install()}
          />
        )}
        {showPrivacyModal && (
          <PrivacyTermsModal onClose={() => setShowPrivacyModal(false)} />
        )}
      </>
    );
  }

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#0D1117] text-[#E6EDF3]">
      {/* Windows & Android Top Navigation */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-[#263040] bg-[#11161F] px-3 sm:gap-8 sm:px-4">
        {/* Zone 1: Brand wordmark + mobile compact project switcher */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5 whitespace-nowrap md:flex-none">
          <img
            src="/src/assets/images/ddcsas_app_logo_1798458991224.jpg"
            alt="DDCSAS"
            referrerPolicy="no-referrer"
            className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-[#263040]"
          />
          <span
            title="Developer Development Assistant Repository"
            className="hidden font-display text-sm font-semibold tracking-tight text-[#E6EDF3] md:inline"
          >
            DDCSAS
          </span>
          {projects.length > 0 ? (
            <select
              aria-label="Active Unity project"
              value={activeProjectId || ''}
              onChange={(e) => setActiveProjectId(e.target.value)}
              className="h-9 max-w-[190px] min-w-0 flex-1 rounded-md border border-[#263040] bg-[#0D1117] px-2.5 text-xs font-medium text-[#E6EDF3] outline-none focus:border-[#4B8BF5] md:hidden"
            >
              {projects.map((p) => (
                <option key={p.projectId} value={p.projectId}>
                  {p.projectName}
                </option>
              ))}
            </select>
          ) : (
            <span className="truncate font-display text-sm font-semibold tracking-tight text-[#E6EDF3] md:hidden">
              DDCSAS
            </span>
          )}
        </div>

        {/* Zone 2: Desktop single-line nav links */}
        <nav className="hidden items-center gap-6 text-xs font-medium md:flex">
          <button
            type="button"
            onClick={() => setView('studio')}
            className={`shrink-0 whitespace-nowrap py-1 transition-colors ${
              view === 'studio'
                ? 'border-b-2 border-[#4B8BF5] text-[#E6EDF3]'
                : 'text-[#9BA8B8] hover:text-[#E6EDF3]'
            }`}
          >
            Studio
          </button>
          <button
            type="button"
            onClick={() => setView('servers')}
            className={`shrink-0 whitespace-nowrap py-1 transition-colors ${
              view === 'servers'
                ? 'border-b-2 border-[#4B8BF5] text-[#E6EDF3]'
                : 'text-[#9BA8B8] hover:text-[#E6EDF3]'
            }`}
          >
            Servers
          </button>
          <button
            type="button"
            onClick={() => setView('assistant')}
            className={`shrink-0 whitespace-nowrap py-1 transition-colors ${
              view === 'assistant'
                ? 'border-b-2 border-[#4B8BF5] text-[#E6EDF3]'
                : 'text-[#9BA8B8] hover:text-[#E6EDF3]'
            }`}
          >
            Assistant
          </button>
          <button
            type="button"
            onClick={() => setView('community')}
            className={`shrink-0 whitespace-nowrap py-1 transition-colors ${
              view === 'community'
                ? 'border-b-2 border-[#4B8BF5] text-[#E6EDF3]'
                : 'text-[#9BA8B8] hover:text-[#E6EDF3]'
            }`}
          >
            Community Code
          </button>
          <button
            type="button"
            onClick={() => setView('voice')}
            className={`shrink-0 whitespace-nowrap py-1 transition-colors ${
              view === 'voice'
                ? 'border-b-2 border-[#4B8BF5] text-[#E6EDF3]'
                : 'text-[#9BA8B8] hover:text-[#E6EDF3]'
            }`}
          >
            Voice{voice.peers.length > 0 ? ` (${voice.peers.length})` : ''}
          </button>
        </nav>

        {/* Zone 3: Single primary action + user profile avatar menu */}
        <div className="relative flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setShowInstallModal(true)}
            title={isInstalled ? 'Share App' : 'Install / Share App'}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#4B8BF5] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[#60A0FF] sm:px-3"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isInstalled ? 'Share App' : 'Install / Share'}</span>
          </button>

          <button
            type="button"
            onClick={() => setProfileMenuOpen((prev) => !prev)}
            aria-label="Account and avatar settings"
            aria-expanded={profileMenuOpen}
            title={user.displayName || user.email || 'Account'}
            className="inline-flex shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B8BF5]"
          >
            <AnimatedAvatar
              name={effectiveDisplayName}
              photoURL={user.photoURL || ''}
              size="sm"
              effect={avatarEffect}
              status={presenceStatus}
              showStatus
              speaking={voice.joined && voice.speaking && !voice.muted}
            />
          </button>

          {profileMenuOpen && (
            <>
              <button
                type="button"
                aria-label="Close account menu"
                onClick={() => setProfileMenuOpen(false)}
                className="fixed inset-0 z-40 cursor-default"
              />
              <div className="absolute right-0 top-11 z-50 max-h-[82dvh] w-[min(18rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl border border-[#263040] bg-[#141A23] p-3.5 shadow-2xl">
                {/* Identity header */}
                <div className="flex items-center gap-3">
                  <AnimatedAvatar
                    name={effectiveDisplayName}
                    photoURL={user.photoURL || ''}
                    size="lg"
                    effect={avatarEffect}
                    status={presenceStatus}
                    showStatus
                    speaking={voice.joined && voice.speaking && !voice.muted}
                  />
                  <div className="min-w-0 flex-1">
                    {editingName ? (
                      <form onSubmit={(e) => void handleSaveDisplayName(e)} className="flex items-center gap-1">
                        <input
                          type="text"
                          required
                          autoFocus
                          maxLength={LIMITS.DISPLAY_NAME_MAX}
                          value={nameDraft}
                          onChange={(e) => setNameDraft(e.target.value)}
                          placeholder="Display name"
                          className="h-7 min-w-0 flex-1 rounded border border-[#4B8BF5] bg-[#0D1117] px-2 text-xs text-[#E6EDF3] outline-none"
                        />
                        <button
                          type="submit"
                          disabled={savingName || !nameDraft.trim()}
                          aria-label="Save display name"
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#4B8BF5] text-white hover:bg-[#60A0FF] disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-[#E6EDF3]">
                          {effectiveDisplayName}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setNameDraft(effectiveDisplayName);
                            setEditingName(true);
                          }}
                          title="Edit display name"
                          aria-label="Edit display name"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#6E7D90] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                    {user.email && (
                      <p className="truncate text-[11px] text-[#9BA8B8]">{user.email}</p>
                    )}
                  </div>
                </div>

                {/* Status Picker */}
                <div className="mt-3.5 border-t border-[#263040] pt-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6E7D90]">
                    Status
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1">
                    {PRESENCE_STATUS_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void updateAvatarStyle(avatarEffect, opt.id)}
                        className={`flex min-h-[32px] items-center gap-2 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                          presenceStatus === opt.id
                            ? 'border-[#4B8BF5] bg-[#212E42] text-[#E6EDF3]'
                            : 'border-[#263040] bg-[#0D1117] text-[#9BA8B8] hover:text-[#E6EDF3]'
                        }`}
                      >
                        <span className={`h-2 w-2 shrink-0 rounded-full ${opt.colorClass}`} />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Discord-style Avatar Animation Picker */}
                <div className="mt-3 border-t border-[#263040] pt-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6E7D90]">
                    Avatar Animation
                  </p>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {AVATAR_EFFECT_OPTIONS.map((opt) => {
                      const active = avatarEffect === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.description}
                          onClick={() => void updateAvatarStyle(opt.id, presenceStatus)}
                          className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 transition-colors ${
                            active
                              ? 'border-[#4B8BF5] bg-[#212E42] text-[#E6EDF3]'
                              : 'border-[#263040] bg-[#0D1117] text-[#9BA8B8] hover:text-[#E6EDF3]'
                          }`}
                        >
                          <AnimatedAvatar
                            name={user.displayName || user.email || 'U'}
                            photoURL={user.photoURL || ''}
                            size="xs"
                            effect={opt.id}
                          />
                          <span className="text-[10px] font-medium">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Server Making Shortcuts */}
                <div className="mt-3 space-y-1 border-t border-[#263040] pt-3">
                  <p className="px-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#6E7D90]">
                    Servers
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setShowCreateModal(true);
                    }}
                    className="flex min-h-[36px] w-full items-center gap-2 rounded-lg border border-[#263040] bg-[#0D1117] px-2.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#1A222E]"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#22C55E]" />
                    Create Server
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setShowJoinModal(true);
                    }}
                    className="flex min-h-[36px] w-full items-center gap-2 rounded-lg border border-[#263040] bg-[#0D1117] px-2.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#1A222E]"
                  >
                    <UserPlus className="h-3.5 w-3.5 text-[#79B8FF]" />
                    Join Server with Code
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setView('servers');
                    }}
                    className="flex min-h-[36px] w-full items-center gap-2 rounded-lg px-2.5 text-xs font-medium text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Open Servers Hub
                  </button>
                </div>

                {/* Privacy & Sign out */}
                <div className="mt-3 space-y-1 border-t border-[#263040] pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setShowPrivacyModal(true);
                    }}
                    className="flex min-h-[36px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#9BA8B8] transition-colors hover:bg-[#1A222E] hover:text-[#E6EDF3]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Privacy &amp; Terms
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      void signOut();
                    }}
                    className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/15"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </header>

      {/* Secondary Workspace Toolbar (Project Switcher on Desktop + Quick Actions) */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[#263040] bg-[#141A23] px-3 sm:gap-4 sm:px-4">
        <div className="hidden min-w-0 items-center gap-2 md:flex">
          <span className="text-xs text-[#6E7D90]">Project:</span>
          {projects.length > 0 ? (
            <select
              aria-label="Active Unity project"
              value={activeProjectId || ''}
              onChange={(e) => setActiveProjectId(e.target.value)}
              className="h-7 max-w-[240px] rounded-md border border-[#263040] bg-[#0D1117] px-2.5 text-xs font-medium text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
            >
              {projects.map((p) => (
                <option key={p.projectId} value={p.projectId}>
                  {p.projectName}
                </option>
              ))}
            </select>
          ) : (
            <span className="truncate text-xs text-[#9BA8B8]">No project</span>
          )}
          <button
            type="button"
            onClick={() => setShowWhatsNewModal(true)}
            title="See what's new in DDCSAS 1.2"
            className="shrink-0 font-mono text-[11px] font-medium text-[#79B8FF] transition-colors hover:text-white"
          >
            v1.2
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowWhatsNewModal(true)}
          className="shrink-0 font-mono text-[11px] font-medium text-[#79B8FF] md:hidden"
        >
          v1.2
        </button>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {activeProject && (
            <>
              <button
                type="button"
                onClick={() => setShowUnitySyncModal(true)}
                title={
                  unityDirHandle
                    ? `Unity folder linked: ${unityDirHandle.name}`
                    : 'Link local Unity Assets/Scripts folder'
                }
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#263040] bg-[#0D1117] px-2 text-xs font-medium text-[#E6EDF3] hover:bg-[#1A222E] sm:h-7 sm:px-2.5"
              >
                <FolderSync
                  className={`h-3.5 w-3.5 ${unityDirHandle ? 'text-[#22C55E]' : 'text-[#4B8BF5]'}`}
                />
                <span className="hidden md:inline">
                  {unityDirHandle ? 'Unity Synced' : 'Unity Folder'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                title={
                  activeProject.ownerId === user.uid
                    ? `Delete "${activeProject.projectName}"`
                    : `Leave "${activeProject.projectName}"`
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#263040] bg-[#0D1117] text-[#9BA8B8] transition-colors hover:border-[#EF4444]/40 hover:text-[#FCA5A5] sm:h-7 sm:w-7"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowJoinModal(true)}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#263040] bg-[#0D1117] px-2.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#1A222E] sm:h-7"
          >
            <UserPlus className="h-3.5 w-3.5 text-[#9BA8B8]" />
            Join
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#263040] bg-[#1A222E] px-2.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A] sm:h-7"
          >
            <Plus className="h-3.5 w-3.5 text-[#4B8BF5]" />
            <span className="sm:hidden">New</span>
            <span className="hidden sm:inline">New Project</span>
          </button>
        </div>
      </div>

      {/* Email Verification Notice (for newly created Email/Password accounts) */}
      {!user.emailVerified && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5A00D]/40 bg-[#E5A00D]/10 px-3 py-2 text-xs text-[#FCD34D] sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Mail className="h-4 w-4 shrink-0" />
            <span>
              Verify <span className="font-medium text-white">{user.email}</span> to create projects, sync scripts, and join voice calls.
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={verifyingBusy}
              onClick={async () => {
                setVerifyingBusy(true);
                try {
                  await resendVerificationEmail();
                  notify('Verification link sent. Check your inbox (and spam folder).');
                } catch (err) {
                  notify(extractErrorMessage(err));
                } finally {
                  setVerifyingBusy(false);
                }
              }}
              className="rounded-md border border-[#E5A00D]/50 px-2.5 py-1 text-[11px] font-medium text-[#FCD34D] hover:bg-[#E5A00D]/20 disabled:opacity-60"
            >
              Resend Link
            </button>
            <button
              type="button"
              disabled={verifyingBusy}
              onClick={async () => {
                setVerifyingBusy(true);
                try {
                  const verified = await refreshVerificationStatus();
                  if (verified) {
                    setProjectsRetryKey((k) => k + 1);
                    notify('Email verified! All features are unlocked.');
                  } else {
                    notify('Not verified yet. Click the link in your email first.');
                  }
                } finally {
                  setVerifyingBusy(false);
                }
              }}
              className="inline-flex items-center gap-1 rounded-md bg-[#E5A00D] px-2.5 py-1 text-[11px] font-semibold text-[#0D1117] hover:bg-[#F5B020] disabled:opacity-60"
            >
              <RefreshCw className={`h-3 w-3 ${verifyingBusy ? 'animate-spin' : ''}`} />
              I&apos;ve Verified
            </button>
          </div>
        </div>
      )}

      {/* Projects Load Error Banner */}
      {projectsError && (
        <div className="flex items-center justify-between gap-3 border-b border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2 text-xs text-[#FCA5A5]">
          <span className="min-w-0 truncate">{projectsError}</span>
          <button
            type="button"
            onClick={() => setProjectsRetryKey((k) => k + 1)}
            className="shrink-0 rounded-md border border-[#EF4444]/40 px-2.5 py-1 font-medium text-[#FCA5A5] hover:bg-[#EF4444]/20"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {view === 'community' ? (
          <CommunityView
            user={user}
            activeProjectId={activeProject?.projectId ?? null}
            activeProjectName={activeProject?.projectName ?? null}
            onForkToProject={handleForkCommunityScript}
            onNotify={notify}
          />
        ) : view === 'servers' ? (
          <ServersView
            user={user}
            servers={projects}
            activeServer={activeProject}
            voice={voice}
            myAvatarEffect={avatarEffect}
            myStatus={presenceStatus}
            onSelectServer={setActiveProjectId}
            onOpenCreateServer={() => setShowCreateModal(true)}
            onOpenJoinServer={() => setShowJoinModal(true)}
            onOpenVoiceView={() => setView('voice')}
            onOpenStudioView={() => setView('studio')}
            onUpdateServer={handleUpdateServer}
            onNotify={notify}
          />
        ) : loadingProjects ? (
          <div className="flex h-full items-center justify-center text-sm text-[#9BA8B8]">
            Loading your Unity projects...
          </div>
        ) : !activeProject ? (
          <div className="flex h-full flex-col items-center justify-center overflow-y-auto px-5 py-8 text-center">
            <div className="max-w-md rounded-xl border border-[#263040] bg-[#141A23] p-6 sm:p-8">
              <FolderPlus className="mx-auto h-9 w-9 text-[#4B8BF5]" />
              <h1 className="mt-4 font-display text-xl font-semibold text-[#E6EDF3]">
                Start your first shared Unity project
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#9BA8B8]">
                Create a server to get an invite code for your team, or enter a code already shared with you. You can also browse Community Code right away.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#4B8BF5] px-4 py-2 text-sm font-medium text-white hover:bg-[#60A0FF]"
                >
                  <Plus className="h-4 w-4" />
                  Create Server
                </button>
                <button
                  type="button"
                  onClick={() => setShowJoinModal(true)}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#263040] bg-[#0D1117] px-4 py-2 text-sm font-medium text-[#E6EDF3] hover:bg-[#1A222E]"
                >
                  <UserPlus className="h-4 w-4" />
                  Join with Code
                </button>
              </div>
            </div>
          </div>
        ) : view === 'voice' ? (
          <div className="h-full overflow-y-auto overscroll-contain bg-[#0D1117]">
            <VoicePanel
              voice={voice}
              currentUid={user.uid}
              projectName={activeProject.projectName}
              inviteCode={activeProject.inviteCode}
              myAvatarEffect={avatarEffect}
              myStatus={presenceStatus}
              onCopyInvite={() => {
                void navigator.clipboard.writeText(activeProject.inviteCode);
                notify(`Invite code ${activeProject.inviteCode} copied.`);
              }}
            />
          </div>
        ) : view === 'assistant' ? (
          <div className="h-full overflow-hidden bg-[#0D1117]">
            <AssistantPanel
              fullPage
              user={user}
              projectId={activeProject.projectId}
              projectName={activeProject.projectName}
              unityVersion={activeProject.unityVersion}
              projectFiles={projectScripts.map((s) => `${s.folder}/${s.name}`)}
              activeScript={selectedScriptForAssistant}
              activeCode={selectedScriptForAssistant?.code ?? ''}
              hasLinkedFolder={Boolean(unityDirHandle)}
              onSaveScriptToProject={async (data) => {
                const newId = await handleCreateScript(data);
                setForkedScriptId(newId);
                setView('studio');
              }}
              onApplyCodeToActive={(code) => {
                if (!selectedScriptForAssistant) return;
                setPendingDraft({ scriptId: selectedScriptForAssistant.id, code });
                setView('studio');
              }}
              onWriteScriptToUnityFolder={handleWriteScriptToUnity}
              onNotify={notify}
            />
          </div>
        ) : (
          <StudioWorkspace
            user={user}
            project={activeProject}
            voice={voice}
            scripts={projectScripts}
            loadingScripts={loadingScripts}
            scriptsError={scriptsError}
            openScriptRequestId={forkedScriptId}
            onConsumeOpenScriptRequest={() => setForkedScriptId(null)}
            pendingDraft={pendingDraft}
            onConsumePendingDraft={() => setPendingDraft(null)}
            unityFolderName={unityDirHandle?.name ?? null}
            onOpenUnitySync={() => setShowUnitySyncModal(true)}
            onWriteScriptToUnity={handleWriteScriptToUnity}
            onCreateScript={handleCreateScript}
            onOpenVoiceView={() => setView('voice')}
            onOpenAssistantView={() => setView('assistant')}
            onActiveScriptChange={setLastActiveScriptId}
            onNotify={notify}
          />
        )}
      </div>

      {/* Floating Active Voice Call Strip (Mobile only, when joined & browsing other tabs) */}
      {voice.joined && view !== 'voice' && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[#22C55E]/35 bg-[#122019] px-3 py-2 md:hidden">
          <button
            type="button"
            onClick={() => setView('voice')}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <Headphones className="h-4 w-4 shrink-0 text-[#4ADE80]" />
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[#E6EDF3]">
                {voice.reconnecting
                  ? 'Reconnecting voice...'
                  : `In call · ${voice.peers.length} ${voice.peers.length === 1 ? 'person' : 'people'}`}
              </p>
              <p className="truncate text-[10px] text-[#86EFAC]">Tap to open Voice</p>
            </div>
          </button>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void voice.toggleMute()}
              aria-label={voice.muted ? 'Unmute microphone' : 'Mute microphone'}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-md border ${
                voice.muted
                  ? 'border-[#E5A00D]/50 bg-[#E5A00D]/15 text-[#FCD34D]'
                  : 'border-[#263040] bg-[#1A222E] text-[#E6EDF3]'
              }`}
            >
              {voice.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => void voice.leaveVoice()}
              aria-label="Leave voice call"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-[#DC2626] text-white"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Android-native Thumb-Zone Bottom Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="pb-safe grid shrink-0 grid-cols-5 border-t border-[#263040] bg-[#11161F] md:hidden"
      >
        {(
          [
            { id: 'studio' as AppView, label: 'Studio', icon: FolderCode },
            { id: 'servers' as AppView, label: 'Servers', icon: Users },
            { id: 'assistant' as AppView, label: 'AI', icon: Bot },
            { id: 'community' as AppView, label: 'Code', icon: Code2 },
            {
              id: 'voice' as AppView,
              label: voice.peers.length > 0 ? `Voice (${voice.peers.length})` : 'Voice',
              icon: Headphones,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'border-t-2 border-[#4B8BF5] text-[#E6EDF3]'
                  : 'border-t-2 border-transparent text-[#8B98A8]'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#4B8BF5]' : ''}`} />
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed bottom-20 left-3 z-50 flex items-center gap-2 rounded-lg bg-[#E5A00D] px-3.5 py-2 text-xs font-medium text-[#0D1117] shadow-lg md:bottom-4 md:left-4">
          <WifiOff className="h-4 w-4 shrink-0" />
          Offline Mode — Cached app files are active. Reconnect to sync scripts and voice.
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 right-3 z-50 max-w-[calc(100vw-1.5rem)] rounded-lg border border-[#263040] bg-[#1A222E] px-4 py-2.5 text-xs font-medium text-[#E6EDF3] shadow-xl md:bottom-4 md:right-4"
        >
          {toast}
        </div>
      )}

      {showCreateModal && (
        <CreateProjectModal
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateProject}
        />
      )}
      {showJoinModal && (
        <JoinProjectModal
          onClose={() => setShowJoinModal(false)}
          onJoin={handleJoinProject}
        />
      )}
      {showInstallModal && (
        <WindowsInstallModal
          onClose={() => setShowInstallModal(false)}
          isInstallable={isInstallable}
          onTriggerInstall={() => void install()}
          inviteCode={activeProject?.inviteCode ?? null}
          projectName={activeProject?.projectName ?? null}
        />
      )}
      {showDeleteModal && activeProject && (
        <DeleteProjectModal
          projectName={activeProject.projectName}
          isOwner={activeProject.ownerId === user.uid}
          onClose={() => setShowDeleteModal(false)}
          onConfirm={handleDeleteOrLeaveProject}
        />
      )}
      {showUnitySyncModal && (
        <UnityFolderSyncModal
          supported={isDirectorySyncSupported()}
          folderName={unityDirHandle?.name ?? null}
          scriptCount={projectScripts.length}
          busy={syncBusy}
          onClose={() => setShowUnitySyncModal(false)}
          onPickFolder={handlePickUnityFolder}
          onPullAllToUnity={handlePullAllToUnity}
          onPushAllFromUnity={handlePushAllFromUnity}
          onUnlink={() => {
            setUnityDirHandle(null);
            notify('Unlinked local Unity folder.');
          }}
        />
      )}
      {showWhatsNewModal && <WhatsNewModal onClose={() => setShowWhatsNewModal(false)} />}
      {showPrivacyModal && <PrivacyTermsModal onClose={() => setShowPrivacyModal(false)} />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
