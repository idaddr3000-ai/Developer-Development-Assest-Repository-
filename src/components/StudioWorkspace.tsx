import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Download,
  FileCode2,
  Folder,
  FolderOpen,
  FolderSync,
  Headphones,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Save,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, extractErrorMessage, handleFirestoreError, OperationType } from '../lib/firebase';
import { PROJECT_STARTER_SCRIPTS } from '../lib/starterScripts';
import {
  clampStr,
  downloadTextFile,
  generateSafeId,
  inferLanguageFromFileName,
  LIMITS,
  sanitizeFileName,
  sanitizeFolder,
} from '../lib/validation';
import type {
  ProjectComment,
  ProjectMember,
  ProjectScript,
  ScriptCategory,
  ScriptLanguage,
  UserProjectRef,
} from '../types';
import type { UseVoiceChatResult } from '../hooks/useVoiceChat';
import { AssistantPanel } from './AssistantPanel';
import { CodeEditor } from './CodeEditor';
import { NewScriptModal, PublishCommunityModal } from './Modals';
import { VoiceDockCompact, VoicePanel } from './VoicePanel';

interface StudioWorkspaceProps {
  user: User;
  project: UserProjectRef;
  voice: UseVoiceChatResult;
  scripts: ProjectScript[];
  loadingScripts: boolean;
  scriptsError: string | null;
  openScriptRequestId?: string | null;
  onConsumeOpenScriptRequest?: () => void;
  pendingDraft?: { scriptId: string; code: string } | null;
  onConsumePendingDraft?: () => void;
  unityFolderName: string | null;
  onOpenUnitySync: () => void;
  onWriteScriptToUnity: (script: Pick<ProjectScript, 'name' | 'folder' | 'code'>) => Promise<void>;
  onCreateScript: (data: {
    name: string;
    folder: string;
    language: ScriptLanguage;
    description: string;
    code: string;
  }) => Promise<string>;
  onOpenVoiceView: () => void;
  onOpenAssistantView: () => void;
  onActiveScriptChange?: (scriptId: string | null) => void;
  onNotify: (msg: string) => void;
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  user,
  project,
  voice,
  scripts,
  loadingScripts,
  scriptsError,
  openScriptRequestId,
  onConsumeOpenScriptRequest,
  pendingDraft,
  onConsumePendingDraft,
  unityFolderName,
  onOpenUnitySync,
  onWriteScriptToUnity,
  onCreateScript,
  onOpenVoiceView,
  onOpenAssistantView,
  onActiveScriptChange,
  onNotify,
}) => {
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeScriptId, setActiveScriptId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [rightOpen, setRightOpen] = useState(true);
  const [rightTab, setRightTab] = useState<'voice' | 'notes' | 'assistant'>('voice');
  const [commentBody, setCommentBody] = useState('');
  const [commentLine, setCommentLine] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showNewScript, setShowNewScript] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [mobileFilesOpen, setMobileFilesOpen] = useState(false);
  const [mobileNotesOpen, setMobileNotesOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reset editor tabs when switching projects
  useEffect(() => {
    setError(null);
    setOpenTabs([]);
    setActiveScriptId(null);
    setDrafts({});
  }, [project.projectId]);

  // Keep active tab valid as lifted project scripts update
  useEffect(() => {
    if (scripts.length > 0) {
      setActiveScriptId((prev) => (prev && scripts.some((s) => s.id === prev) ? prev : scripts[0].id));
      setOpenTabs((prev) => {
        const valid = prev.filter((id) => scripts.some((s) => s.id === id));
        return valid.length > 0 ? valid : [scripts[0].id];
      });
    } else {
      setActiveScriptId(null);
      setOpenTabs([]);
    }
  }, [scripts]);

  // Keep parent informed of the active script so full-page Assistant uses it
  useEffect(() => {
    onActiveScriptChange?.(activeScriptId);
  }, [activeScriptId, onActiveScriptChange]);

  // Apply code draft sent from the full-page Unity Assistant
  useEffect(() => {
    if (!pendingDraft) return;
    setActiveScriptId(pendingDraft.scriptId);
    setOpenTabs((prev) =>
      prev.includes(pendingDraft.scriptId) ? prev : [...prev, pendingDraft.scriptId]
    );
    setDrafts((prev) => ({ ...prev, [pendingDraft.scriptId]: pendingDraft.code }));
    onConsumePendingDraft?.();
  }, [pendingDraft, onConsumePendingDraft]);

  // Subscribe to project members and comments
  useEffect(() => {
    const membersPath = `projects/${project.projectId}/members`;
    const unsubMembers = onSnapshot(
      query(collection(db, membersPath), limit(20)),
      (snap) => {
        setMembers(
          snap.docs.map((d) => {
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
            };
          })
        );
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, membersPath);
        } catch (wrapped) {
          setError(extractErrorMessage(wrapped));
        }
      }
    );

    const commentsPath = `projects/${project.projectId}/comments`;
    const unsubComments = onSnapshot(
      query(collection(db, commentsPath), limit(80)),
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
            };
          })
          .filter((c) => !c.scriptName.startsWith('channel:'))
          .sort((a, b) => {
            const at = a.createdAt?.toMillis() ?? 0;
            const bt = b.createdAt?.toMillis() ?? 0;
            return at - bt;
          });
        setComments(list);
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
      unsubComments();
    };
  }, [project.projectId]);

  // Honor forked script open request
  useEffect(() => {
    if (!openScriptRequestId) return;
    if (scripts.some((s) => s.id === openScriptRequestId)) {
      setActiveScriptId(openScriptRequestId);
      setOpenTabs((prev) =>
        prev.includes(openScriptRequestId) ? prev : [...prev, openScriptRequestId]
      );
      onConsumeOpenScriptRequest?.();
    }
  }, [openScriptRequestId, scripts, onConsumeOpenScriptRequest]);

  const activeScript = useMemo(
    () => scripts.find((s) => s.id === activeScriptId) || null,
    [scripts, activeScriptId]
  );

  const activeCode = activeScript
    ? drafts[activeScript.id] !== undefined
      ? drafts[activeScript.id]
      : activeScript.code
    : '';

  const isDirty = Boolean(
    activeScript &&
      drafts[activeScript.id] !== undefined &&
      drafts[activeScript.id] !== activeScript.code
  );

  const groupedScripts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const map = new Map<string, ProjectScript[]>();
    scripts.forEach((s) => {
      if (
        term &&
        !s.name.toLowerCase().includes(term) &&
        !s.folder.toLowerCase().includes(term)
      ) {
        return;
      }
      const list = map.get(s.folder) || [];
      list.push(s);
      map.set(s.folder, list);
    });
    return Array.from(map.entries());
  }, [scripts, searchTerm]);

  const displayName = clampStr(
    user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
    LIMITS.DISPLAY_NAME_MAX
  );

  const selectScript = (id: string) => {
    setActiveScriptId(id);
    setOpenTabs((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setMobileFilesOpen(false);
  };

  const closeTab = (id: string) => {
    setOpenTabs((prev) => {
      const next = prev.filter((t) => t !== id);
      if (activeScriptId === id) {
        setActiveScriptId(next.length > 0 ? next[next.length - 1] : null);
      }
      return next;
    });
  };

  const handleCreateScript = async (data: {
    name: string;
    folder: string;
    language: ScriptLanguage;
    description: string;
    code: string;
  }) => {
    const id = await onCreateScript(data);
    selectScript(id);
  };

  const handleSaveActive = async () => {
    if (!activeScript || !isDirty || saving) return;
    setSaving(true);
    setError(null);
    const path = `projects/${project.projectId}/scripts/${activeScript.id}`;
    const nextCode = clampStr(drafts[activeScript.id], LIMITS.SCRIPT_CODE_MAX);
    try {
      await updateDoc(doc(db, path), {
        code: nextCode,
        lastEditorId: user.uid,
        lastEditorName: displayName,
        version: activeScript.version + 1,
        updatedAt: serverTimestamp(),
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[activeScript.id];
        return next;
      });
      onNotify(`Saved ${activeScript.name} (v${activeScript.version + 1}).`);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch (wrapped) {
        setError(extractErrorMessage(wrapped));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteActive = async () => {
    if (!activeScript) return;
    const canDelete = activeScript.authorId === user.uid || project.ownerId === user.uid;
    if (!canDelete) {
      onNotify('Only the script author or project owner can delete this file.');
      return;
    }
    const path = `projects/${project.projectId}/scripts/${activeScript.id}`;
    try {
      await deleteDoc(doc(db, path));
      closeTab(activeScript.id);
      onNotify(`Deleted ${activeScript.name}.`);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    e.target.value = '';
    for (const file of files.slice(0, 5)) {
      const content = await file.text();
      await handleCreateScript({
        name: sanitizeFileName(file.name),
        folder: sanitizeFolder('Assets/Scripts/Imported'),
        language: inferLanguageFromFileName(file.name),
        description: `Imported from ${file.name}`,
        code: clampStr(content, LIMITS.SCRIPT_CODE_MAX),
      });
    }
  };

  const handleLoadStarterScripts = async () => {
    setSeeding(true);
    setError(null);
    try {
      const batch = writeBatch(db);
      PROJECT_STARTER_SCRIPTS.forEach((item) => {
        const id = generateSafeId('scr');
        batch.set(doc(db, 'projects', project.projectId, 'scripts', id), {
          name: item.name,
          folder: item.folder,
          language: item.language,
          code: item.code,
          description: item.description,
          authorId: user.uid,
          authorName: displayName,
          lastEditorId: user.uid,
          lastEditorName: displayName,
          version: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      onNotify('Loaded 4 Unity starter scripts into your project.');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSeeding(false);
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = commentBody.trim();
    if (!body) return;
    const id = generateSafeId('msg');
    const path = `projects/${project.projectId}/comments/${id}`;
    const parsedLine = Math.max(0, Math.min(100000, parseInt(commentLine || '0', 10) || 0));
    try {
      await setDoc(doc(db, path), {
        scriptId: activeScript?.id || '',
        scriptName: activeScript?.name || '',
        lineNumber: parsedLine,
        body: clampStr(body, LIMITS.COMMENT_BODY_MAX),
        authorId: user.uid,
        authorName: displayName,
        authorPhoto: clampStr(user.photoURL || '', 500),
        createdAt: serverTimestamp(),
      });
      setCommentBody('');
      setCommentLine('');
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handlePublishToCommunity = async (payload: {
    title: string;
    fileName: string;
    category: ScriptCategory;
    unityVersion: string;
    description: string;
    code: string;
  }) => {
    const id = generateSafeId('pub');
    const path = `communityScripts/${id}`;
    await setDoc(doc(db, path), {
      title: clampStr(payload.title, LIMITS.COMMUNITY_TITLE_MAX),
      fileName: clampStr(payload.fileName, LIMITS.SCRIPT_NAME_MAX),
      category: payload.category,
      unityVersion: clampStr(payload.unityVersion, LIMITS.UNITY_VERSION_MAX),
      description: clampStr(payload.description, LIMITS.COMMUNITY_DESC_MAX),
      code: clampStr(payload.code, LIMITS.COMMUNITY_CODE_MAX),
      authorId: user.uid,
      authorName: displayName,
      isPublic: true,
      likesCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    onNotify(`Shared ${payload.fileName} to Community Code.`);
  };

  const copyInvite = async () => {
    await navigator.clipboard.writeText(project.inviteCode);
    setCopiedInvite(true);
    onNotify(`Invite code ${project.inviteCode} copied. Send it to your friend.`);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const copyActiveCode = async () => {
    if (!activeScript) return;
    await navigator.clipboard.writeText(activeCode);
    setCopiedCode(true);
    onNotify(`Copied ${activeScript.name}.`);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-[#0D1117]">
      {/* Mobile backdrop for slide-over script explorer */}
      {mobileFilesOpen && (
        <button
          type="button"
          aria-label="Close script explorer"
          onClick={() => setMobileFilesOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
        />
      )}

      {/* Left Explorer Sidebar (collapsible drawer on Android phones) */}
      <aside
        className={`${
          mobileFilesOpen ? 'translate-x-0' : '-translate-x-full'
        } fixed inset-y-0 left-0 z-40 flex w-[272px] shrink-0 flex-col border-r border-[#263040] bg-[#141A23] transition-transform duration-200 lg:static lg:z-auto lg:w-[256px] lg:translate-x-0`}
      >
        {/* Project Invite Header */}
        <div className="border-b border-[#263040] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#E6EDF3]">
                {project.projectName}
              </p>
              <p className="text-[11px] text-[#6E7D90]">
                {project.unityVersion} · {members.length} {members.length === 1 ? 'member' : 'members'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void copyInvite()}
                title="Copy invite code to send to your friend"
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#263040] bg-[#0D1117] px-2 py-1 font-mono text-[11px] text-[#79B8FF] transition-colors hover:border-[#4B8BF5]"
              >
                {copiedInvite ? <Check className="h-3 w-3 text-[#22C55E]" /> : <Copy className="h-3 w-3" />}
                {project.inviteCode}
              </button>
              <button
                type="button"
                aria-label="Close script explorer"
                onClick={() => setMobileFilesOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#263040] text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3] lg:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* File Actions */}
        <div className="space-y-1.5 border-b border-[#263040] p-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowNewScript(true)}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#1A222E] px-2 text-xs font-medium text-[#E6EDF3] transition-colors hover:bg-[#212B3A]"
            >
              <Plus className="h-3.5 w-3.5" />
              New Script
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Import .cs file from Windows PC"
              className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#263040] bg-[#0D1117] px-2.5 text-xs text-[#9BA8B8] transition-colors hover:bg-[#1A222E] hover:text-[#E6EDF3]"
            >
              <Upload className="h-3.5 w-3.5" />
              Import
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".cs,.shader,.hlsl,.cginc,.json,.txt,.asmdef"
              className="hidden"
              onChange={(e) => void handleImportFiles(e)}
            />
          </div>
          <button
            type="button"
            onClick={onOpenUnitySync}
            className="flex h-7 w-full items-center justify-between gap-2 rounded-md border border-[#263040] bg-[#0D1117] px-2.5 text-[11px] font-medium text-[#E6EDF3] transition-colors hover:border-[#4B8BF5]/60 hover:bg-[#1A222E]"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <FolderSync className={`h-3.5 w-3.5 shrink-0 ${unityFolderName ? 'text-[#22C55E]' : 'text-[#4B8BF5]'}`} />
              <span className="truncate">
                {unityFolderName ? `Unity: ${unityFolderName}` : 'Link Unity Folder'}
              </span>
            </span>
            <span className="shrink-0 text-[10px] text-[#6E7D90]">
              {unityFolderName ? 'Sync' : 'PC'}
            </span>
          </button>
        </div>

        {/* Explorer Search */}
        <div className="px-2.5 pt-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7D90]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter scripts..."
              className="h-7 w-full rounded-md border border-[#263040] bg-[#0D1117] pl-8 pr-2.5 text-xs text-[#E6EDF3] outline-none placeholder:text-[#6E7D90] focus:border-[#4B8BF5]"
            />
          </div>
        </div>

        {/* Script Tree */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-2 py-2.5">
          {loadingScripts ? (
            <div className="space-y-1.5 px-1">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-7 animate-pulse rounded bg-[#1A222E]" />
              ))}
            </div>
          ) : groupedScripts.length === 0 ? (
            <div className="px-2 py-6 text-center">
              <p className="text-xs font-medium text-[#E6EDF3]">
                {scripts.length === 0 ? 'No Unity scripts yet' : 'No matching files'}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#6E7D90]">
                {scripts.length === 0
                  ? 'Create a C# file, import from Windows, or load starter scripts.'
                  : 'Clear the filter to see all project files.'}
              </p>
              {scripts.length === 0 && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleLoadStarterScripts()}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[#263040] bg-[#1A222E] px-3 py-1.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A] disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#4B8BF5]" />
                  {seeding ? 'Loading...' : 'Load Starter Pack'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {groupedScripts.map(([folder, files]) => (
                <div key={folder}>
                  <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-[#6E7D90]">
                    <Folder className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{folder}</span>
                  </div>
                  <div className="mt-0.5 space-y-0.5">
                    {files.map((file) => {
                      const active = activeScriptId === file.id;
                      const dirty =
                        drafts[file.id] !== undefined && drafts[file.id] !== file.code;
                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => selectScript(file.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                            active
                              ? 'bg-[#212E42] text-[#E6EDF3]'
                              : 'text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#79B8FF]" />
                            <span className="truncate font-mono text-[12px]">{file.name}</span>
                          </span>
                          {dirty && (
                            <span className="shrink-0 text-[10px] font-medium text-[#E5A00D]">
                              edited
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Always-reachable Voice Dock */}
        <VoiceDockCompact
          voice={voice}
          currentUid={user.uid}
          onOpenVoiceView={onOpenVoiceView}
        />
      </aside>

      {/* Center Code Editor Pane */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Open File Tabs Bar */}
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-[#263040] bg-[#11161F]">
          <button
            type="button"
            onClick={() => setMobileFilesOpen(true)}
            className="inline-flex h-full shrink-0 items-center gap-1.5 border-r border-[#263040] px-3 text-xs font-medium text-[#E6EDF3] hover:bg-[#1A222E] lg:hidden"
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#79B8FF]" />
            Files
          </button>
          <div className="flex h-full min-w-0 flex-1 items-center overflow-x-auto">
            {openTabs.map((tabId) => {
              const tabFile = scripts.find((s) => s.id === tabId);
              if (!tabFile) return null;
              const isActive = activeScriptId === tabId;
              const dirty =
                drafts[tabId] !== undefined && drafts[tabId] !== tabFile.code;
              return (
                <div
                  key={tabId}
                  onClick={() => setActiveScriptId(tabId)}
                  className={`group flex h-full shrink-0 cursor-pointer items-center gap-2 border-r border-[#263040] px-3 text-xs transition-colors ${
                    isActive
                      ? 'bg-[#0D1117] text-[#E6EDF3]'
                      : 'bg-[#11161F] text-[#9BA8B8] hover:bg-[#161D28]'
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#79B8FF]" />
                  <span className="whitespace-nowrap font-mono text-[12px]">
                    {tabFile.name}
                  </span>
                  {dirty && <span className="text-[10px] text-[#E5A00D]">*</span>}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tabId);
                    }}
                    aria-label={`Close ${tabFile.name}`}
                    className="rounded p-0.5 text-[#6E7D90] opacity-70 hover:bg-[#263040] hover:text-[#E6EDF3] hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setRightOpen((prev) => !prev)}
            title={rightOpen ? 'Hide voice & notes panel' : 'Show voice & notes panel'}
            className="hidden h-full shrink-0 items-center gap-1.5 border-l border-[#263040] px-3 text-xs text-[#9BA8B8] transition-colors hover:bg-[#1A222E] hover:text-[#E6EDF3] xl:flex"
          >
            {rightOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
          </button>
        </div>

        {(error || scriptsError) && (
          <div className="border-b border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2 text-xs text-[#FCA5A5]">
            {error || scriptsError}
          </div>
        )}

        {activeScript ? (
          <>
            {/* Editor Action Bar */}
            <div className="flex flex-col gap-2 border-b border-[#263040] bg-[#141A23] px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4">
              <div className="flex min-w-0 items-center gap-2 text-[11px] text-[#9BA8B8] sm:text-xs">
                <span className="truncate font-mono text-[#E6EDF3]">
                  {activeScript.folder}/{activeScript.name}
                </span>
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="shrink-0 tabular-nums">v{activeScript.version}</span>
                <span aria-hidden="true" className="hidden shrink-0 sm:inline">·</span>
                <span className="hidden truncate sm:inline">Edited by {activeScript.lastEditorName}</span>
                {isDirty && (
                  <>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="shrink-0 font-medium text-[#E5A00D]">Unsaved</span>
                  </>
                )}
              </div>

              <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex-wrap">
                <button
                  type="button"
                  disabled={!isDirty || saving}
                  onClick={() => void handleSaveActive()}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#4B8BF5] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#60A0FF] disabled:opacity-45 sm:min-h-[30px]"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save'}
                </button>
                {unityFolderName && (
                  <button
                    type="button"
                    onClick={() =>
                      void onWriteScriptToUnity({
                        name: activeScript.name,
                        folder: activeScript.folder,
                        code: activeCode,
                      })
                    }
                    title={`Write directly into ${unityFolderName}`}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#22C55E]/40 bg-[#22C55E]/10 px-2.5 py-1.5 text-xs font-medium text-[#86EFAC] hover:bg-[#22C55E]/20 sm:min-h-[30px]"
                  >
                    <FolderSync className="h-3.5 w-3.5" />
                    Send to Unity
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void copyActiveCode()}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#263040] bg-[#1A222E] px-2.5 py-1.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A] sm:min-h-[30px]"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5 text-[#22C55E]" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile(activeScript.name, activeCode)}
                  title="Download .cs file into your Windows Unity Assets/Scripts folder"
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#263040] bg-[#1A222E] px-2.5 py-1.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A] sm:min-h-[30px]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export .cs
                </button>
                <button
                  type="button"
                  onClick={() => setMobileNotesOpen(true)}
                  title="Open team notes"
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#263040] bg-[#1A222E] px-2.5 py-1.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A] xl:hidden sm:min-h-[30px]"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#79B8FF]" />
                  Notes{comments.length > 0 ? ` (${comments.length})` : ''}
                </button>
                <button
                  type="button"
                  onClick={onOpenAssistantView}
                  title="Open Unity Assistant"
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#263040] bg-[#1A222E] px-2.5 py-1.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A] xl:hidden sm:min-h-[30px]"
                >
                  <Bot className="h-3.5 w-3.5 text-[#4B8BF5]" />
                  Ask AI
                </button>
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  title="Publish a copy to the Community Code Library"
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#263040] bg-[#1A222E] px-2.5 py-1.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A] sm:min-h-[30px]"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </button>
                {(activeScript.authorId === user.uid || project.ownerId === user.uid) && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteActive()}
                    title="Delete script"
                    className="inline-flex min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-md border border-[#263040] p-1.5 text-[#9BA8B8] hover:border-[#EF4444]/40 hover:text-[#FCA5A5] sm:min-h-[30px] sm:min-w-[30px]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Code Editor Surface */}
            <div className="min-h-0 flex-1">
              <CodeEditor
                code={activeCode}
                language={activeScript.language}
                onChange={(next) =>
                  setDrafts((prev) => ({ ...prev, [activeScript.id]: next }))
                }
                onSave={() => void handleSaveActive()}
              />
            </div>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <FileCode2 className="h-10 w-10 text-[#334155]" />
            <h2 className="mt-4 font-display text-lg font-semibold text-[#E6EDF3]">
              Open or create a Unity script
            </h2>
            <p className="mt-2 max-w-sm text-sm text-[#9BA8B8]">
              Import existing C# scripts from your Windows Unity folder, create a blank MonoBehaviour, or load the starter pack.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowNewScript(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4B8BF5] px-4 py-2 text-xs font-medium text-white hover:bg-[#60A0FF]"
              >
                <Plus className="h-4 w-4" />
                New Script
              </button>
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleLoadStarterScripts()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#263040] bg-[#141A23] px-4 py-2 text-xs font-medium text-[#E6EDF3] hover:bg-[#1A222E] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4 text-[#4B8BF5]" />
                {seeding ? 'Loading...' : 'Load Starter Pack'}
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Right Collaboration Panel (Voice + Notes + Assistant) */}
      {rightOpen && (
        <aside className="hidden w-[330px] shrink-0 flex-col border-l border-[#263040] bg-[#141A23] xl:flex">
          <div className="flex h-10 shrink-0 items-center gap-1 border-b border-[#263040] px-2">
            <button
              type="button"
              onClick={() => setRightTab('voice')}
              className={`inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md text-xs font-medium transition-colors ${
                rightTab === 'voice'
                  ? 'bg-[#1A222E] text-[#E6EDF3]'
                  : 'text-[#6E7D90] hover:text-[#E6EDF3]'
              }`}
            >
              <Headphones className="h-3.5 w-3.5" />
              Voice ({voice.peers.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('notes')}
              className={`inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md text-xs font-medium transition-colors ${
                rightTab === 'notes'
                  ? 'bg-[#1A222E] text-[#E6EDF3]'
                  : 'text-[#6E7D90] hover:text-[#E6EDF3]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Notes ({comments.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('assistant')}
              className={`inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md text-xs font-medium transition-colors ${
                rightTab === 'assistant'
                  ? 'bg-[#1A222E] text-[#E6EDF3]'
                  : 'text-[#6E7D90] hover:text-[#E6EDF3]'
              }`}
            >
              <Bot className="h-3.5 w-3.5 text-[#4B8BF5]" />
              Assistant
            </button>
          </div>

          {rightTab === 'voice' ? (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <VoicePanel
                voice={voice}
                currentUid={user.uid}
                projectName={project.projectName}
                inviteCode={project.inviteCode}
                compact
              />
            </div>
          ) : rightTab === 'assistant' ? (
            <div className="min-h-0 flex-1 overflow-hidden">
              <AssistantPanel
                user={user}
                projectId={project.projectId}
                projectName={project.projectName}
                unityVersion={project.unityVersion}
                projectFiles={scripts.map((s) => `${s.folder}/${s.name}`)}
                activeScript={activeScript}
                activeCode={activeCode}
                hasLinkedFolder={Boolean(unityFolderName)}
                onSaveScriptToProject={handleCreateScript}
                onApplyCodeToActive={(code) => {
                  if (activeScript) {
                    setDrafts((prev) => ({ ...prev, [activeScript.id]: code }));
                  }
                }}
                onWriteScriptToUnityFolder={onWriteScriptToUnity}
                onNotify={onNotify}
              />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-3">
                {comments.length === 0 ? (
                  <p className="py-8 text-center text-xs leading-relaxed text-[#6E7D90]">
                    Share Unity Console errors, TODOs, or line references with your team here.
                  </p>
                ) : (
                  comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-lg border border-[#263040] bg-[#0D1117] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-medium text-[#E6EDF3]">
                          {c.authorName}
                        </span>
                        {c.scriptName && (
                          <span className="shrink-0 font-mono text-[#79B8FF]">
                            {c.scriptName}
                            {c.lineNumber > 0 ? `:${c.lineNumber}` : ''}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-[#9BA8B8]">
                        {c.body}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => void handleSendComment(e)}
                className="space-y-2 border-t border-[#263040] p-3"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={99999}
                    value={commentLine}
                    onChange={(e) => setCommentLine(e.target.value)}
                    placeholder="Line #"
                    className="h-7 w-20 rounded border border-[#263040] bg-[#0D1117] px-2 font-mono text-[11px] text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
                  />
                  <span className="truncate text-[11px] text-[#6E7D90]">
                    {activeScript ? activeScript.name : 'General room note'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={commentBody}
                    maxLength={LIMITS.COMMENT_BODY_MAX}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Write a note..."
                    className="h-8 flex-1 rounded-md border border-[#263040] bg-[#0D1117] px-2.5 text-xs text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
                  />
                  <button
                    type="submit"
                    aria-label="Send note"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#4B8BF5] text-white hover:bg-[#60A0FF]"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
              </form>
            </div>
          )}
        </aside>
      )}

      {/* Mobile/Tablet Slide-Over Notes Sheet */}
      {mobileNotesOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 xl:hidden sm:items-center sm:p-4">
          <button
            type="button"
            aria-label="Close notes backdrop"
            onClick={() => setMobileNotesOpen(false)}
            className="fixed inset-0"
          />
          <div className="relative z-10 flex max-h-[82dvh] w-full flex-col rounded-t-2xl border border-[#263040] bg-[#141A23] sm:max-w-md sm:rounded-xl">
            <div className="flex items-center justify-between border-b border-[#263040] px-4 py-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#79B8FF]" />
                <h2 className="text-sm font-semibold text-[#E6EDF3]">
                  Team Notes ({comments.length})
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close team notes"
                onClick={() => setMobileNotesOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#263040] text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-3">
              {comments.length === 0 ? (
                <p className="py-8 text-center text-xs leading-relaxed text-[#6E7D90]">
                  Share Unity Console errors, TODOs, or line references with your team here.
                </p>
              ) : (
                comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-[#263040] bg-[#0D1117] p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-medium text-[#E6EDF3]">
                        {c.authorName}
                      </span>
                      {c.scriptName && (
                        <span className="shrink-0 font-mono text-[#79B8FF]">
                          {c.scriptName}
                          {c.lineNumber > 0 ? `:${c.lineNumber}` : ''}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-[#9BA8B8]">
                      {c.body}
                    </p>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={(e) => void handleSendComment(e)}
              className="pb-safe space-y-2 border-t border-[#263040] p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={99999}
                  value={commentLine}
                  onChange={(e) => setCommentLine(e.target.value)}
                  placeholder="Line #"
                  className="h-9 w-20 rounded border border-[#263040] bg-[#0D1117] px-2 font-mono text-xs text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
                />
                <span className="truncate text-xs text-[#6E7D90]">
                  {activeScript ? activeScript.name : 'General room note'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={commentBody}
                  maxLength={LIMITS.COMMENT_BODY_MAX}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write a note..."
                  className="h-10 flex-1 rounded-md border border-[#263040] bg-[#0D1117] px-3 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
                />
                <button
                  type="submit"
                  aria-label="Send note"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#4B8BF5] text-white hover:bg-[#60A0FF]"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showNewScript && (
        <NewScriptModal
          onClose={() => setShowNewScript(false)}
          onCreate={handleCreateScript}
        />
      )}

      {showShareModal && activeScript && (
        <PublishCommunityModal
          initialFileName={activeScript.name}
          initialCode={activeCode}
          initialUnityVersion={project.unityVersion}
          onClose={() => setShowShareModal(false)}
          onPublish={handlePublishToCommunity}
        />
      )}
    </div>
  );
};
