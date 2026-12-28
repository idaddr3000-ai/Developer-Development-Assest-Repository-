import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderPlus,
  Heart,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, extractErrorMessage, handleFirestoreError, OperationType } from '../lib/firebase';
import { COMMUNITY_STARTER_SCRIPTS } from '../lib/starterScripts';
import {
  clampStr,
  downloadTextFile,
  generateSafeId,
  LIMITS,
  SCRIPT_CATEGORIES,
} from '../lib/validation';
import type { CommunityScript, ScriptCategory } from '../types';
import { CodeEditor } from './CodeEditor';
import { PublishCommunityModal } from './Modals';

interface CommunityViewProps {
  user: User;
  activeProjectId: string | null;
  activeProjectName: string | null;
  onForkToProject: (script: CommunityScript) => Promise<void>;
  onNotify: (message: string) => void;
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  user,
  activeProjectId,
  activeProjectName,
  onForkToProject,
  onNotify,
}) => {
  const [scripts, setScripts] = useState<CommunityScript[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<ScriptCategory | 'All'>('All');
  const [sortBy, setSortBy] = useState<'popular' | 'newest'>('popular');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [showPublish, setShowPublish] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyFork, setBusyFork] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const loadScripts = async () => {
    setLoading(true);
    setError(null);
    const path = 'communityScripts';
    try {
      const q = query(collection(db, path), where('isPublic', '==', true), limit(50));
      const snap = await getDocs(q);
      const list: CommunityScript[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: data.title || 'Untitled Script',
            fileName: data.fileName || 'Script.cs',
            category: (data.category as ScriptCategory) || 'Utility',
            unityVersion: data.unityVersion || 'Unity 6 (6000.0)',
            description: data.description || '',
            code: data.code || '',
            authorId: data.authorId || '',
            authorName: data.authorName || 'Developer',
            isPublic: Boolean(data.isPublic),
            likesCount: Number(data.likesCount || 0),
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        })
        .sort((a, b) => (b.likesCount - a.likesCount));

      setScripts(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }

      // Check like status for loaded scripts (bounded batch of owner-only gets)
      const likeChecks = await Promise.all(
        list.slice(0, 20).map(async (s) => {
          try {
            const likeSnap = await getDoc(doc(db, 'communityScripts', s.id, 'likes', user.uid));
            return likeSnap.exists() ? s.id : null;
          } catch {
            return null;
          }
        })
      );
      setLikedIds(new Set(likeChecks.filter((id): id is string => id !== null)));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        setError(extractErrorMessage(wrapped));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadScripts();
  }, [user.uid]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = scripts.filter((s) => {
      if (category !== 'All' && s.category !== category) return false;
      if (!term) return true;
      return (
        s.title.toLowerCase().includes(term) ||
        s.fileName.toLowerCase().includes(term) ||
        s.description.toLowerCase().includes(term) ||
        s.authorName.toLowerCase().includes(term)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'newest') {
        return (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0);
      }
      return b.likesCount - a.likesCount || (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0);
    });
  }, [scripts, search, category, sortBy]);

  const selected = useMemo(
    () => filtered.find((s) => s.id === selectedId) || filtered[0] || null,
    [filtered, selectedId]
  );

  const handlePublish = async (payload: {
    title: string;
    fileName: string;
    category: ScriptCategory;
    unityVersion: string;
    description: string;
    code: string;
  }) => {
    const id = generateSafeId('pub');
    const path = `communityScripts/${id}`;
    const displayName = clampStr(
      user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
      LIMITS.DISPLAY_NAME_MAX
    );
    const batch = writeBatch(db);
    batch.set(doc(db, path), {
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
    try {
      await batch.commit();
      setSelectedId(id);
      onNotify(`Published ${payload.fileName} to Community Code.`);
      await loadScripts();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleSeedStarters = async () => {
    setSeeding(true);
    setError(null);
    const displayName = clampStr(
      user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
      LIMITS.DISPLAY_NAME_MAX
    );
    try {
      const batch = writeBatch(db);
      COMMUNITY_STARTER_SCRIPTS.forEach((item) => {
        const id = generateSafeId('tpl');
        batch.set(doc(db, 'communityScripts', id), {
          title: item.title,
          fileName: item.fileName,
          category: item.category,
          unityVersion: item.unityVersion,
          description: item.description,
          code: item.code,
          authorId: user.uid,
          authorName: displayName,
          isPublic: true,
          likesCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      onNotify('Added 5 Unity C# starter scripts to the community library.');
      await loadScripts();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSeeding(false);
    }
  };

  const handleToggleLike = async (script: CommunityScript) => {
    const alreadyLiked = likedIds.has(script.id);
    const batch = writeBatch(db);
    const likeRef = doc(db, 'communityScripts', script.id, 'likes', user.uid);
    const scriptRef = doc(db, 'communityScripts', script.id);

    if (alreadyLiked) {
      batch.delete(likeRef);
      batch.update(scriptRef, { likesCount: increment(-1), updatedAt: serverTimestamp() });
    } else {
      batch.set(likeRef, { uid: user.uid, createdAt: serverTimestamp() });
      batch.update(scriptRef, { likesCount: increment(1), updatedAt: serverTimestamp() });
    }

    try {
      await batch.commit();
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (alreadyLiked) next.delete(script.id);
        else next.add(script.id);
        return next;
      });
      setScripts((prev) =>
        prev.map((s) =>
          s.id === script.id
            ? { ...s, likesCount: Math.max(0, s.likesCount + (alreadyLiked ? -1 : 1)) }
            : s
        )
      );
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleDelete = async (script: CommunityScript) => {
    if (script.authorId !== user.uid) return;
    try {
      await deleteDoc(doc(db, 'communityScripts', script.id));
      setScripts((prev) => prev.filter((s) => s.id !== script.id));
      onNotify(`Removed ${script.fileName}.`);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleCopy = async (script: CommunityScript) => {
    await navigator.clipboard.writeText(script.code);
    setCopiedId(script.id);
    onNotify(`Copied ${script.fileName} to clipboard.`);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleFork = async (script: CommunityScript) => {
    if (!activeProjectId) {
      onNotify('Create or select a Unity project first to add this script.');
      return;
    }
    setBusyFork(true);
    try {
      await onForkToProject(script);
    } finally {
      setBusyFork(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0D1117]">
      {/* Library Toolbar */}
      <div className="shrink-0 space-y-2.5 border-b border-[#263040] bg-[#141A23] px-3.5 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7D90]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Unity C# scripts..."
              className="h-9 w-full rounded-lg border border-[#263040] bg-[#0D1117] pl-8 pr-3 text-xs text-[#E6EDF3] outline-none placeholder:text-[#6E7D90] focus:border-[#4B8BF5]"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowPublish(true)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#4B8BF5] px-3 text-xs font-medium text-white transition-colors hover:bg-[#60A0FF] sm:px-3.5"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="sm:hidden">Share</span>
            <span className="hidden sm:inline">Share Script</span>
          </button>
        </div>

        {/* Single-line horizontal scrollable filter strip + sort switcher */}
        <div className="flex items-center justify-between gap-2">
          <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5">
            {(['All', ...SCRIPT_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`h-8 shrink-0 whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors ${
                  category === cat
                    ? 'bg-[#212E42] text-[#E6EDF3]'
                    : 'text-[#6E7D90] hover:bg-[#1A222E] hover:text-[#E6EDF3]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-[#263040] bg-[#0D1117] p-0.5">
            <button
              type="button"
              onClick={() => setSortBy('popular')}
              className={`h-7 rounded px-2 text-[11px] font-medium transition-colors ${
                sortBy === 'popular'
                  ? 'bg-[#212E42] text-[#E6EDF3]'
                  : 'text-[#6E7D90] hover:text-[#E6EDF3]'
              }`}
            >
              Top
            </button>
            <button
              type="button"
              onClick={() => setSortBy('newest')}
              className={`h-7 rounded px-2 text-[11px] font-medium transition-colors ${
                sortBy === 'newest'
                  ? 'bg-[#212E42] text-[#E6EDF3]'
                  : 'text-[#6E7D90] hover:text-[#E6EDF3]'
              }`}
            >
              New
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2.5 text-xs text-[#FCA5A5]">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadScripts()}
            className="shrink-0 rounded border border-[#EF4444]/40 px-2.5 py-1 text-[11px] font-medium text-[#FEE2E2] hover:bg-[#EF4444]/20"
          >
            Retry
          </button>
        </div>
      )}

      {/* Mobile list/code toggle when a script is selected */}
      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-12">
        {/* Left Script Catalog */}
        <div
          className={`${
            selectedId ? 'hidden lg:block' : 'block'
          } min-h-0 flex-1 overflow-y-auto overscroll-contain border-[#263040] bg-[#11161F] lg:col-span-4 lg:border-r`}
        >
          {loading ? (
            <div className="space-y-2 p-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-20 animate-pulse rounded-lg bg-[#1A222E]" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm font-medium text-[#E6EDF3]">
                {scripts.length === 0 ? 'No shared scripts yet' : 'No matching scripts'}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9BA8B8]">
                {scripts.length === 0
                  ? 'Publish your own Unity C# script or add 5 ready-to-use starter examples.'
                  : 'Try another category or search term.'}
              </p>
              {scripts.length === 0 && !error ? (
                <button
                  type="button"
                  onClick={() => void handleSeedStarters()}
                  disabled={seeding}
                  className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#4B8BF5] px-4 py-2 text-xs font-medium text-white hover:bg-[#60A0FF] disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {seeding ? 'Adding examples...' : 'Load 5 Starter Scripts'}
                </button>
              ) : (search.trim() || category !== 'All') ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategory('All');
                  }}
                  className="mt-4 inline-flex min-h-[36px] items-center rounded-lg border border-[#263040] bg-[#1A222E] px-3.5 py-1.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A]"
                >
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : (
            <div className="divide-y divide-[#263040]/70">
              {filtered.map((script) => {
                const isActive = selected?.id === script.id;
                const liked = likedIds.has(script.id);
                return (
                  <button
                    key={script.id}
                    type="button"
                    onClick={() => setSelectedId(script.id)}
                    className={`block min-h-[68px] w-full px-4 py-3.5 text-left transition-colors ${
                      isActive ? 'bg-[#1A222E]' : 'hover:bg-[#161D28]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-sm font-medium text-[#E6EDF3]">
                        {script.title}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-[#9BA8B8] tabular-nums">
                        <Heart
                          className={`h-3.5 w-3.5 ${liked ? 'fill-[#EF4444] text-[#EF4444]' : 'text-[#6E7D90]'}`}
                        />
                        {script.likesCount}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#9BA8B8]">
                      {script.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6E7D90]">
                      <span className="font-mono text-[#79B8FF]">{script.fileName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{script.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{script.authorName}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Code Viewer */}
        <div
          className={`${
            selectedId ? 'flex' : 'hidden lg:flex'
          } min-h-0 flex-1 flex-col lg:col-span-8`}
        >
          {selected ? (
            <>
              <div className="shrink-0 space-y-2.5 border-b border-[#263040] bg-[#141A23] px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedId(null)}
                      className="mb-1.5 inline-flex items-center text-xs font-medium text-[#79B8FF] lg:hidden"
                    >
                      ← All Scripts
                    </button>
                    <h2 className="truncate font-display text-base font-semibold text-[#E6EDF3]">
                      {selected.title}
                    </h2>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#9BA8B8]">
                      <span className="font-mono">{selected.fileName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selected.unityVersion}</span>
                      <span aria-hidden="true">·</span>
                      <span>By {selected.authorName}</span>
                    </div>
                  </div>
                </div>
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => void handleToggleLike(selected)}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors tabular-nums ${
                      likedIds.has(selected.id)
                        ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]'
                        : 'border-[#263040] bg-[#1A222E] text-[#E6EDF3] hover:bg-[#212B3A]'
                    }`}
                  >
                    <Heart
                      className={`h-3.5 w-3.5 ${likedIds.has(selected.id) ? 'fill-[#EF4444]' : ''}`}
                    />
                    {selected.likesCount}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(selected)}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#263040] bg-[#1A222E] px-2.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A]"
                  >
                    {copiedId === selected.id ? (
                      <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile(selected.fileName, selected.code)}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#263040] bg-[#1A222E] px-2.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    .cs
                  </button>
                  <button
                    type="button"
                    disabled={busyFork}
                    onClick={() => void handleFork(selected)}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-[#4B8BF5] px-3 text-xs font-medium text-white hover:bg-[#60A0FF] disabled:opacity-60"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    {activeProjectName ? `Add to ${activeProjectName}` : 'Add to Project'}
                  </button>
                  {selected.authorId === user.uid && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(selected)}
                      title="Delete your published script"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#263040] text-[#9BA8B8] hover:border-[#EF4444]/40 hover:text-[#FCA5A5]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="min-h-0 flex-1">
                <CodeEditor code={selected.code} language="csharp" readOnly />
              </div>
            </>
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-center text-sm text-[#6E7D90]">
              Select a script from the left to inspect its C# code.
            </div>
          )}
        </div>
      </div>

      {showPublish && (
        <PublishCommunityModal
          onClose={() => setShowPublish(false)}
          onPublish={handlePublish}
        />
      )}
    </div>
  );
};
