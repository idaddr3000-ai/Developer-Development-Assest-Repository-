import React, { useState } from 'react';
import { AlertTriangle, Check, Copy, ExternalLink, FolderSync, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  LIMITS,
  normalizeInviteCode,
  sanitizeFileName,
  sanitizeFolder,
  SCRIPT_CATEGORIES,
  UNITY_VERSIONS,
} from '../lib/validation';
import type { ScriptCategory, ScriptLanguage } from '../types';

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[#263040] bg-[#141A23] shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#263040] px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#9BA8B8]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#9BA8B8] transition-colors hover:bg-[#212B3A] hover:text-[#E6EDF3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain p-5">{children}</div>
      </div>
    </div>
  );
}

export const CreateProjectModal: React.FC<{
  onClose: () => void;
  onCreate: (data: { name: string; description: string; unityVersion: string }) => Promise<void>;
}> = ({ onClose, onCreate }) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [unityVersion, setUnityVersion] = useState<string>(UNITY_VERSIONS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a project name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onCreate({ name: name.trim(), description: description.trim(), unityVersion });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create project.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title="New Shared Unity Project"
      subtitle="Creates a cloud server with a private invite code for your team."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <p className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-2.5 text-xs text-[#FCA5A5]">
            {error}
          </p>
        )}
        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="proj-name">
            Project name
          </label>
          <input
            id="proj-name"
            type="text"
            required
            maxLength={LIMITS.PROJECT_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Skyfall Co-op RPG"
            className="mt-1.5 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="proj-unity">
            Unity version
          </label>
          <select
            id="proj-unity"
            value={unityVersion}
            onChange={(e) => setUnityVersion(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          >
            {UNITY_VERSIONS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="proj-desc">
            Short description
          </label>
          <textarea
            id="proj-desc"
            rows={2}
            maxLength={LIMITS.PROJECT_DESC_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="3D survival prototype built with friends"
            className="mt-1.5 w-full resize-none rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#263040] px-4 py-2 text-xs font-medium text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#4B8BF5] px-4 py-2 text-xs font-medium text-white hover:bg-[#60A0FF] disabled:opacity-60"
          >
            {busy ? 'Creating...' : 'Create Project'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const JoinProjectModal: React.FC<{
  onClose: () => void;
  onJoin: (inviteCode: string) => Promise<void>;
}> = ({ onClose, onJoin }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeInviteCode(code);
    if (cleaned.length < LIMITS.INVITE_MIN) {
      setError('Enter the invite code shared with you (at least 6 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onJoin(cleaned);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invite code not found.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title="Join a Unity Server"
      subtitle="Enter the invite code to access shared scripts, channels, and voice chat."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <p className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-2.5 text-xs text-[#FCA5A5]">
            {error}
          </p>
        )}
        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="invite-code">
            Invite code
          </label>
          <input
            id="invite-code"
            type="text"
            required
            value={code}
            onChange={(e) => setCode(normalizeInviteCode(e.target.value))}
            placeholder="AB12CD34"
            className="mt-1.5 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2.5 font-mono text-base tracking-widest text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#263040] px-4 py-2 text-xs font-medium text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#4B8BF5] px-4 py-2 text-xs font-medium text-white hover:bg-[#60A0FF] disabled:opacity-60"
          >
            {busy ? 'Joining...' : 'Join Project'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const NewScriptModal: React.FC<{
  onClose: () => void;
  onCreate: (data: {
    name: string;
    folder: string;
    language: ScriptLanguage;
    description: string;
    code: string;
  }) => Promise<void>;
}> = ({ onClose, onCreate }) => {
  const [name, setName] = useState('NewBehaviour.cs');
  const [folder, setFolder] = useState('Assets/Scripts');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fileName = sanitizeFileName(name);
    const className = fileName.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_]/g, '') || 'NewBehaviour';
    const isShader = fileName.toLowerCase().endsWith('.shader') || fileName.toLowerCase().endsWith('.hlsl');
    const isJson = fileName.toLowerCase().endsWith('.json');
    const language: ScriptLanguage = isShader
      ? fileName.toLowerCase().endsWith('.hlsl')
        ? 'hlsl'
        : 'shader'
      : isJson
        ? 'json'
        : 'csharp';

    const template =
      language === 'csharp'
        ? `using UnityEngine;\n\npublic class ${className} : MonoBehaviour\n{\n    private void Start()\n    {\n        \n    }\n\n    private void Update()\n    {\n        \n    }\n}\n`
        : language === 'json'
          ? '{\n    "name": "GameConfig"\n}\n'
          : '// Unity Shader\n';

    setBusy(true);
    setError(null);
    try {
      await onCreate({
        name: fileName,
        folder: sanitizeFolder(folder),
        language,
        description: description.trim(),
        code: template,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create script.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title="New Unity Script"
      subtitle="Creates a synced file visible to everyone in your project."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <p className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-2.5 text-xs text-[#FCA5A5]">
            {error}
          </p>
        )}
        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="script-name">
            File name
          </label>
          <input
            id="script-name"
            type="text"
            required
            maxLength={LIMITS.SCRIPT_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 font-mono text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="script-folder">
            Unity folder path
          </label>
          <input
            id="script-folder"
            type="text"
            maxLength={LIMITS.SCRIPT_FOLDER_MAX}
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 font-mono text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="script-desc">
            Notes (optional)
          </label>
          <input
            id="script-desc"
            type="text"
            maxLength={LIMITS.SCRIPT_DESC_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What this script handles in your game"
            className="mt-1.5 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#263040] px-4 py-2 text-xs font-medium text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#4B8BF5] px-4 py-2 text-xs font-medium text-white hover:bg-[#60A0FF] disabled:opacity-60"
          >
            {busy ? 'Creating...' : 'Create Script'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const PublishCommunityModal: React.FC<{
  initialFileName?: string;
  initialCode?: string;
  initialUnityVersion?: string;
  onClose: () => void;
  onPublish: (data: {
    title: string;
    fileName: string;
    category: ScriptCategory;
    unityVersion: string;
    description: string;
    code: string;
  }) => Promise<void>;
}> = ({
  initialFileName = 'CustomScript.cs',
  initialCode = '',
  initialUnityVersion = UNITY_VERSIONS[0],
  onClose,
  onPublish,
}) => {
  const [title, setTitle] = useState(initialFileName.replace(/\.cs$/i, ''));
  const [fileName, setFileName] = useState(initialFileName);
  const [category, setCategory] = useState<ScriptCategory>('Utility');
  const [unityVersion, setUnityVersion] = useState(initialUnityVersion);
  const [description, setDescription] = useState('');
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim() || !code.trim()) {
      setError('Fill out title, description, and Unity C# code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onPublish({
        title: title.trim(),
        fileName: sanitizeFileName(fileName),
        category,
        unityVersion,
        description: description.trim(),
        code,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish script.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title="Share Script to Community"
      subtitle="Other Unity developers can inspect, copy, download, or fork this script."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        {error && (
          <p className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-2.5 text-xs text-[#FCA5A5]">
            {error}
          </p>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="pub-title">
              Title
            </label>
            <input
              id="pub-title"
              type="text"
              required
              maxLength={LIMITS.COMMUNITY_TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="pub-file">
              File name
            </label>
            <input
              id="pub-file"
              type="text"
              required
              maxLength={LIMITS.SCRIPT_NAME_MAX}
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 font-mono text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="pub-cat">
              Category
            </label>
            <select
              id="pub-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as ScriptCategory)}
              className="mt-1 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
            >
              {SCRIPT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="pub-ver">
              Unity version
            </label>
            <select
              id="pub-ver"
              value={unityVersion}
              onChange={(e) => setUnityVersion(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
            >
              {UNITY_VERSIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="pub-desc">
            Description
          </label>
          <input
            id="pub-desc"
            type="text"
            required
            maxLength={LIMITS.COMMUNITY_DESC_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Briefly explain what this Unity script does"
            className="mt-1 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="pub-code">
            C# code
          </label>
          <textarea
            id="pub-code"
            rows={7}
            required
            maxLength={LIMITS.COMMUNITY_CODE_MAX}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="using UnityEngine; ..."
            className="mt-1 w-full resize-none rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 font-mono text-xs leading-relaxed text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#263040] px-4 py-2 text-xs font-medium text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#4B8BF5] px-4 py-2 text-xs font-medium text-white hover:bg-[#60A0FF] disabled:opacity-60"
          >
            {busy ? 'Publishing...' : 'Publish Script'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const WindowsInstallModal: React.FC<{
  onClose: () => void;
  isInstallable: boolean;
  onTriggerInstall: () => void;
  inviteCode?: string | null;
  projectName?: string | null;
}> = ({ onClose, isInstallable, onTriggerInstall, inviteCode, projectName }) => {
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<'android' | 'windows'>(() =>
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
      ? 'android'
      : 'windows'
  );

  const isPrivatePreview =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');
  const suggestedUrl =
    typeof window !== 'undefined'
      ? isPrivatePreview
        ? `https://${window.location.hostname.replace(/^ais-dev-/, 'ais-pre-')}`
        : window.location.origin
      : '';
  const [shareUrl, setShareUrl] = useState(suggestedUrl);

  const shareText = inviteCode
    ? `Hey! Install DDCSAS so we can edit our Unity game "${projectName || 'project'}" together and voice chat.\n\n1. Open this link in Chrome (Android) or Edge (Windows): ${shareUrl}\n2. Tap "Install App" to add it to your phone or PC.\n3. Join my project with invite code: ${inviteCode}`
    : `Hey! Install DDCSAS so we can share Unity C# scripts and voice chat while building our game together.\n\nOpen in Chrome (Android) or Edge (Windows) and tap Install App: ${shareUrl}`;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  const copyLink = async () => {
    await navigator.clipboard.writeText(shareText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'DDCSAS — Unity Code & Voice Studio',
          text: shareText,
          url: shareUrl,
        });
      } catch {
        // User cancelled share sheet
      }
    }
  };

  return (
    <ModalShell
      title="Install & Share DDCSAS"
      subtitle="Install as an app on Android or Windows, and send the link straight on WhatsApp."
      onClose={onClose}
    >
      <div className="space-y-4">
        {isPrivatePreview && (
          <div className="rounded-lg border border-[#E5A00D]/40 bg-[#E5A00D]/10 p-3 text-xs leading-relaxed text-[#FCD34D]">
            Your app is still in private preview (<span className="font-mono">ais-dev</span> gives 403 and <span className="font-mono">ais-pre</span> gives 404 until live). Click <strong>Publish</strong> in AI Studio first, then paste the live link below before sending on WhatsApp.
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="share-app-url">
            Published app link to send on WhatsApp
          </label>
          <input
            id="share-app-url"
            type="url"
            value={shareUrl}
            onChange={(e) => setShareUrl(e.target.value)}
            placeholder="https://your-published-app-url"
            className="mt-1.5 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 font-mono text-xs text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>

        {/* Send via WhatsApp block */}
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#15803D]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Send on WhatsApp
          </a>
          {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#263040] bg-[#1A222E] px-3.5 py-2 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A]"
            >
              Share
            </button>
          )}
          <button
            type="button"
            onClick={() => void copyLink()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#263040] bg-[#1A222E] px-3.5 py-2 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#22C55E]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Invite'}
          </button>
        </div>

        {/* Direct install button when browser allows prompt */}
        {isInstallable && (
          <button
            type="button"
            onClick={() => {
              onTriggerInstall();
              onClose();
            }}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#4B8BF5] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#60A0FF]"
          >
            Install App on This Device
          </button>
        )}

        {/* Platform instructions tabs */}
        <div>
          <div className="flex items-center gap-1 rounded-lg bg-[#0D1117] p-1">
            <button
              type="button"
              onClick={() => setTab('android')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === 'android'
                  ? 'bg-[#1A222E] text-[#E6EDF3]'
                  : 'text-[#6E7D90] hover:text-[#E6EDF3]'
              }`}
            >
              Android Phone
            </button>
            <button
              type="button"
              onClick={() => setTab('windows')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === 'windows'
                  ? 'bg-[#1A222E] text-[#E6EDF3]'
                  : 'text-[#6E7D90] hover:text-[#E6EDF3]'
              }`}
            >
              Windows PC
            </button>
          </div>

          {tab === 'android' ? (
            <div className="mt-3 space-y-3">
              <ol className="space-y-2.5">
                <li className="flex gap-3">
                  <span className="font-mono text-xs text-[#4B8BF5] tabular-nums">01.</span>
                  <span className="text-xs leading-relaxed text-[#9BA8B8]">
                    Send the link above to your teammate on <strong className="text-[#E6EDF3]">WhatsApp</strong>.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-xs text-[#4B8BF5] tabular-nums">02.</span>
                  <span className="text-xs leading-relaxed text-[#9BA8B8]">
                    They tap the link and open it in <strong className="text-[#E6EDF3]">Google Chrome</strong>.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-xs text-[#4B8BF5] tabular-nums">03.</span>
                  <span className="text-xs leading-relaxed text-[#9BA8B8]">
                    Tap the Chrome menu (<strong className="text-[#E6EDF3]">⋮</strong>) → <strong className="text-[#E6EDF3]">Install app</strong> (or <strong className="text-[#E6EDF3]">Add to Home screen</strong>). It appears right beside their other Android apps!
                  </span>
                </li>
              </ol>

              <div className="rounded-lg border border-[#263040] bg-[#0D1117] p-3">
                <p className="text-xs font-semibold text-[#E6EDF3]">
                  Want a downloadable Android .APK file?
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#9BA8B8]">
                  After clicking <strong>Publish</strong> in AI Studio, paste your public app URL into{' '}
                  <strong className="text-[#E6EDF3]">PWABuilder</strong> → choose{' '}
                  <strong className="text-[#E6EDF3]">Package for stores → Android</strong> to download a signed <span className="font-mono text-[#E6EDF3]">.apk</span> file ready to send on WhatsApp.
                </p>
                <a
                  href={`https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(shareUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#263040] bg-[#1A222E] px-3 py-1.5 text-xs font-medium text-[#79B8FF] hover:border-[#4B8BF5] hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open PWABuilder APK Generator
                </a>
              </div>
            </div>
          ) : (
            <ol className="mt-3 space-y-2.5">
              <li className="flex gap-3">
                <span className="font-mono text-xs text-[#4B8BF5] tabular-nums">01.</span>
                <span className="text-xs leading-relaxed text-[#9BA8B8]">
                  Open the link in <strong className="text-[#E6EDF3]">Microsoft Edge</strong> or <strong className="text-[#E6EDF3]">Google Chrome</strong> on Windows.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-[#4B8BF5] tabular-nums">02.</span>
                <span className="text-xs leading-relaxed text-[#9BA8B8]">
                  Click the <strong className="text-[#E6EDF3]">Install</strong> icon on the right side of the address bar (or Menu → Apps → Install DDCSAS).
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-[#4B8BF5] tabular-nums">03.</span>
                <span className="text-xs leading-relaxed text-[#9BA8B8]">
                  Confirm <strong className="text-[#E6EDF3]">Install</strong> to launch it as its own desktop window and pin it to your taskbar.
                </span>
              </li>
            </ol>
          )}
        </div>
      </div>
    </ModalShell>
  );
};

export const DeleteProjectModal: React.FC<{
  projectName: string;
  isOwner: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}> = ({ projectName, isOwner, onClose, onConfirm }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete that action.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title={isOwner ? 'Delete Unity Project' : 'Leave Unity Project'}
      subtitle={
        isOwner
          ? 'Permanently removes this room, its scripts, notes, and invite code.'
          : 'Removes this project from your list. You can rejoin later with the invite code.'
      }
      onClose={onClose}
    >
      <div className="space-y-4">
        {error && (
          <p className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-2.5 text-xs text-[#FCA5A5]">
            {error}
          </p>
        )}
        <div className="flex items-start gap-3 rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/10 p-3.5 text-xs leading-relaxed text-[#FCA5A5]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {isOwner
              ? `Are you sure you want to permanently delete "${projectName}"? This cannot be undone.`
              : `Are you sure you want to leave "${projectName}"?`}
          </span>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#263040] px-4 py-2 text-xs font-medium text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConfirm()}
            className="rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-medium text-white hover:bg-[#EF4444] disabled:opacity-60"
          >
            {busy ? (isOwner ? 'Deleting...' : 'Leaving...') : isOwner ? 'Delete Project' : 'Leave Project'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

export const UnityFolderSyncModal: React.FC<{
  supported: boolean;
  folderName: string | null;
  scriptCount: number;
  busy: boolean;
  onClose: () => void;
  onPickFolder: () => Promise<void>;
  onPullAllToUnity: () => Promise<void>;
  onPushAllFromUnity: () => Promise<void>;
  onUnlink: () => void;
}> = ({
  supported,
  folderName,
  scriptCount,
  busy,
  onClose,
  onPickFolder,
  onPullAllToUnity,
  onPushAllFromUnity,
  onUnlink,
}) => {
  return (
    <ModalShell
      title="Direct Unity Folder Sync"
      subtitle="Link your Unity project's Assets/Scripts folder on Windows to sync code directly."
      onClose={onClose}
    >
      <div className="space-y-4">
        {!supported ? (
          <div className="rounded-lg border border-[#E5A00D]/40 bg-[#E5A00D]/10 p-3.5 text-xs leading-relaxed text-[#FCD34D]">
            Direct folder linking works in <strong>Microsoft Edge</strong> and <strong>Google Chrome</strong> on Windows/desktop. On Android or other browsers, you can still use <strong>Import</strong> and <strong>Export .cs</strong> right inside the Studio.
          </div>
        ) : (
          <>
            <div className="rounded-lg border border-[#263040] bg-[#0D1117] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <FolderSync className="h-4 w-4 shrink-0 text-[#4B8BF5]" />
                  <span className="truncate font-mono text-xs text-[#E6EDF3]">
                    {folderName ? `Linked: ${folderName}` : 'No Unity folder linked yet'}
                  </span>
                </div>
                {folderName && (
                  <button
                    type="button"
                    onClick={onUnlink}
                    className="text-[11px] text-[#9BA8B8] hover:text-[#FCA5A5]"
                  >
                    Unlink
                  </button>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#9BA8B8]">
                Select your local Unity <span className="font-mono text-[#E6EDF3]">Assets/Scripts</span> folder. Scripts your team edits in DDCSAS can be written straight into Unity with subfolders preserved.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void onPickFolder()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#4B8BF5] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#60A0FF] disabled:opacity-60"
              >
                <FolderSync className="h-4 w-4" />
                {folderName ? 'Change Linked Unity Folder' : 'Link Unity Assets/Scripts Folder'}
              </button>

              {folderName && (
                <>
                  <button
                    type="button"
                    disabled={busy || scriptCount === 0}
                    onClick={() => void onPullAllToUnity()}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#263040] bg-[#1A222E] px-4 py-2 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A] disabled:opacity-50"
                  >
                    Write All {scriptCount} Shared Scripts → Unity Folder
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onPushAllFromUnity()}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#263040] bg-[#1A222E] px-4 py-2 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A] disabled:opacity-50"
                  >
                    Import Local Unity Scripts → Shared Room
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </ModalShell>
  );
};

export const WhatsNewModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <ModalShell
      title="DDCSAS Version 1.2"
      subtitle="Faster Unity AI, self-healing voice chat, persistent login, and native-feeling Android & Windows layouts."
      onClose={onClose}
    >
      <div className="space-y-3 text-xs leading-relaxed text-[#9BA8B8]">
        <div className="rounded-lg border border-[#263040] bg-[#0D1117] p-3">
          <div className="flex items-center gap-2 text-[#E6EDF3]">
            <Sparkles className="h-3.5 w-3.5 text-[#4B8BF5]" />
            <span className="font-semibold">Streaming Unity Assistant (Fast & Smart)</span>
          </div>
          <p className="mt-1">
            Responses now stream live with a Fast/Smart speed toggle and generate complete C# scripts with one-click Save to Project, Put in Editor, Copy, and Send to Unity.
          </p>
        </div>
        <div className="rounded-lg border border-[#263040] bg-[#0D1117] p-3">
          <p className="font-semibold text-[#E6EDF3]">Auto-Cleanup Voice Chat & Audio Recovery</p>
          <p className="mt-1">
            Refreshing or swiping the app away removes your voice slot immediately, stale connections expire automatically, and switching apps triggers auto-leave or one-tap Fix Audio recovery.
          </p>
        </div>
        <div className="rounded-lg border border-[#263040] bg-[#0D1117] p-3">
          <p className="font-semibold text-[#E6EDF3]">Persistent In-App & Google Sign-In</p>
          <p className="mt-1">
            Sign in with Email/Password or Google and stay logged in on Android and Windows without being asked every time you reopen the app.
          </p>
        </div>
        <div className="rounded-lg border border-[#263040] bg-[#0D1117] p-3">
          <p className="font-semibold text-[#E6EDF3]">Redesigned Android & Windows Workspace</p>
          <p className="mt-1">
            Phones get a bottom thumb-zone tab bar, floating active-call strip, slide-over notes, and single-pane code browsing; desktops keep the full 3-pane IDE layout.
          </p>
        </div>
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#4B8BF5] px-4 py-2 text-xs font-medium text-white hover:bg-[#60A0FF]"
          >
            Got it
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

export const ServerSettingsModal: React.FC<{
  initialName: string;
  initialDescription: string;
  initialUnityVersion: string;
  inviteCode: string;
  onClose: () => void;
  onSave: (data: { name: string; description: string; unityVersion: string }) => Promise<void>;
}> = ({
  initialName,
  initialDescription,
  initialUnityVersion,
  inviteCode,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [unityVersion, setUnityVersion] = useState(
    UNITY_VERSIONS.includes(initialUnityVersion as (typeof UNITY_VERSIONS)[number])
      ? initialUnityVersion
      : UNITY_VERSIONS[0]
  );
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCopyInvite = async () => {
    await navigator.clipboard.writeText(inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a server name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave({
        name: name.trim(),
        description: description.trim(),
        unityVersion,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save server settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title="Server Settings"
      subtitle="Update your server details or copy the invite code to bring teammates in."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <p className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-2.5 text-xs text-[#FCA5A5]">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2">
          <div>
            <p className="text-[11px] text-[#9BA8B8]">Private Invite Code</p>
            <p className="font-mono text-sm font-semibold tracking-widest text-[#79B8FF]">
              {inviteCode}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#263040] bg-[#1A222E] px-2.5 text-xs font-medium text-[#E6EDF3] hover:bg-[#212B3A]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#22C55E]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="srv-name">
            Server name
          </label>
          <input
            id="srv-name"
            type="text"
            required
            maxLength={LIMITS.PROJECT_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="srv-unity">
            Unity version
          </label>
          <select
            id="srv-unity"
            value={unityVersion}
            onChange={(e) => setUnityVersion(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          >
            {UNITY_VERSIONS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#9BA8B8]" htmlFor="srv-desc">
            Description
          </label>
          <textarea
            id="srv-desc"
            rows={2}
            maxLength={LIMITS.PROJECT_DESC_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What your team is building"
            className="mt-1.5 w-full resize-none rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] outline-none focus:border-[#4B8BF5]"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#263040] px-4 py-2 text-xs font-medium text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#4B8BF5] px-4 py-2 text-xs font-medium text-white hover:bg-[#60A0FF] disabled:opacity-60"
          >
            {busy ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const PrivacyTermsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <ModalShell
      title="Privacy Policy & Terms"
      subtitle="Clear summary of how DDCSAS handles accounts, scripts, voice chat, and AI."
      onClose={onClose}
    >
      <div className="space-y-3.5 text-xs leading-relaxed text-[#9BA8B8]">
        <div className="flex items-start gap-2.5 rounded-lg border border-[#263040] bg-[#0D1117] p-3">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#4B8BF5]" />
          <div>
            <p className="font-semibold text-[#E6EDF3]">Accounts &amp; Security</p>
            <p className="mt-1">
              Sign-in is powered by Google Firebase Authentication (Email/Password or Google). Your email is kept private and is never shown publicly in Community Code or server profiles.
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-[#263040] bg-[#0D1117] p-3">
          <p className="font-semibold text-[#E6EDF3]">Cloud Storage &amp; Shared Content</p>
          <p className="mt-1">
            Projects, C# scripts, channel messages, and avatar styles are stored securely in Cloud Firestore. Only members who join with your server invite code can view your private server. Scripts published to Community Code are visible to all signed-in users.
          </p>
        </div>

        <div className="rounded-lg border border-[#263040] bg-[#0D1117] p-3">
          <p className="font-semibold text-[#E6EDF3]">Voice Chat &amp; Microphone</p>
          <p className="mt-1">
            Microphone access is used only while you actively join a voice room. Live audio streams peer-to-peer via WebRTC and is not recorded or saved by DDCSAS. Refreshing or closing the app removes your voice slot automatically.
          </p>
        </div>

        <div className="rounded-lg border border-[#263040] bg-[#0D1117] p-3">
          <p className="font-semibold text-[#E6EDF3]">Unity AI Assistant &amp; Local Storage</p>
          <p className="mt-1">
            Messages sent to the Unity Assistant are processed through the app server to return C# help and code. Avoid pasting passwords or private API keys into prompts. Your device stores sign-in session state and avatar preferences locally so you stay logged in.
          </p>
        </div>

        <div className="rounded-lg border border-[#263040] bg-[#0D1117] p-3">
          <p className="font-semibold text-[#E6EDF3]">Community Guidelines &amp; Control</p>
          <p className="mt-1">
            Share only code and content you have the right to publish. Server owners can update server details, remove members, or permanently delete a project and its scripts at any time. Authors can delete their own Community Code posts and channel messages.
          </p>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#4B8BF5] px-4 py-2 text-xs font-medium text-white hover:bg-[#60A0FF]"
          >
            Close
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
