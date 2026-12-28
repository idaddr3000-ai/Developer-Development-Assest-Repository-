import { inferLanguageFromFileName, LIMITS, sanitizeFileName, sanitizeFolder } from './validation';
import type { ProjectScript, ScriptLanguage } from '../types';

export interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
  }) => Promise<FileSystemDirectoryHandle>;
}

export function isDirectorySyncSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function'
  );
}

export async function pickUnityDirectory(): Promise<FileSystemDirectoryHandle | null> {
  const win = window as DirectoryPickerWindow;
  if (typeof win.showDirectoryPicker !== 'function') {
    throw new Error(
      'Direct folder sync requires Microsoft Edge or Google Chrome on Windows. On Android or other browsers, use Import and Export .cs instead.'
    );
  }
  try {
    return await win.showDirectoryPicker({
      id: 'scenebridge-unity-folder',
      mode: 'readwrite',
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

export async function ensureDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite' = 'readwrite'
): Promise<boolean> {
  const extended = handle as FileSystemDirectoryHandle & {
    queryPermission?: (desc: { mode: string }) => Promise<string>;
    requestPermission?: (desc: { mode: string }) => Promise<string>;
  };
  if (typeof extended.queryPermission === 'function') {
    const state = await extended.queryPermission({ mode });
    if (state === 'granted') return true;
  }
  if (typeof extended.requestPermission === 'function') {
    const next = await extended.requestPermission({ mode });
    return next === 'granted';
  }
  return true;
}

function getRelativeSegments(folder: string, rootName: string): string[] {
  const cleanFolder = sanitizeFolder(folder);
  const parts = cleanFolder.split('/').filter(Boolean);
  const lowerRoot = rootName.toLowerCase();

  // Avoid double-nesting like Assets/Scripts/Assets/Scripts when user picked Scripts or Assets directly
  if (lowerRoot === 'scripts' && parts[0]?.toLowerCase() === 'assets' && parts[1]?.toLowerCase() === 'scripts') {
    parts.splice(0, 2);
  } else if (lowerRoot === 'assets' && parts[0]?.toLowerCase() === 'assets') {
    parts.splice(0, 1);
  }

  return parts
    .map((p) => p.replace(/[<>:"/\\|?*]+/g, '_').replace(/\.+/g, '.').trim())
    .filter((p) => p && p !== '.' && p !== '..');
}

export async function writeScriptToDirectory(
  rootHandle: FileSystemDirectoryHandle,
  script: Pick<ProjectScript, 'name' | 'folder' | 'code'>
): Promise<string> {
  const permitted = await ensureDirectoryPermission(rootHandle, 'readwrite');
  if (!permitted) {
    throw new Error('Write permission to your Unity folder was denied.');
  }

  let dir = rootHandle;
  const segments = getRelativeSegments(script.folder, rootHandle.name);
  for (const seg of segments) {
    dir = await dir.getDirectoryHandle(seg, { create: true });
  }

  const safeName = sanitizeFileName(script.name);
  const fileHandle = await dir.getFileHandle(safeName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(script.code);
  await writable.close();

  const relPath = [...segments, safeName].join('/');
  return `${rootHandle.name}/${relPath}`;
}

export async function syncAllScriptsToDirectory(
  rootHandle: FileSystemDirectoryHandle,
  scripts: Array<Pick<ProjectScript, 'name' | 'folder' | 'code'>>
): Promise<number> {
  let written = 0;
  for (const script of scripts) {
    await writeScriptToDirectory(rootHandle, script);
    written += 1;
  }
  return written;
}

const ALLOWED_EXT = /\.(cs|shader|hlsl|cginc|json|asmdef)$/i;

export interface LocalUnityFile {
  name: string;
  folder: string;
  language: ScriptLanguage;
  code: string;
}

export async function readScriptsFromDirectory(
  rootHandle: FileSystemDirectoryHandle,
  maxFiles = 40
): Promise<LocalUnityFile[]> {
  const permitted = await ensureDirectoryPermission(rootHandle, 'read');
  if (!permitted) {
    throw new Error('Read permission to your Unity folder was denied.');
  }

  const results: LocalUnityFile[] = [];

  async function walk(dir: FileSystemDirectoryHandle, prefix: string) {
    if (results.length >= maxFiles) return;
    const iterable = dir as FileSystemDirectoryHandle & {
      entries?: () => AsyncIterable<[string, FileSystemHandle]>;
    };
    if (typeof iterable.entries !== 'function') return;

    for await (const [entryName, handle] of iterable.entries()) {
      if (results.length >= maxFiles) break;
      if (handle.kind === 'directory') {
        if (['Library', 'Temp', 'Logs', 'Obj', '.git', 'Build'].includes(entryName)) {
          continue;
        }
        await walk(handle as FileSystemDirectoryHandle, prefix ? `${prefix}/${entryName}` : entryName);
      } else if (handle.kind === 'file' && ALLOWED_EXT.test(entryName)) {
        const file = await (handle as FileSystemFileHandle).getFile();
        if (file.size > LIMITS.SCRIPT_CODE_MAX) continue;
        const code = await file.text();
        const folder = prefix
          ? rootHandle.name.toLowerCase() === 'scripts'
            ? `Assets/Scripts/${prefix}`
            : rootHandle.name.toLowerCase() === 'assets'
              ? `Assets/${prefix}`
              : `Assets/Scripts/${prefix}`
          : rootHandle.name.toLowerCase() === 'assets'
            ? 'Assets'
            : 'Assets/Scripts';

        results.push({
          name: sanitizeFileName(entryName),
          folder: sanitizeFolder(folder),
          language: inferLanguageFromFileName(entryName),
          code: code.slice(0, LIMITS.SCRIPT_CODE_MAX),
        });
      }
    }
  }

  await walk(rootHandle, '');
  return results;
}
