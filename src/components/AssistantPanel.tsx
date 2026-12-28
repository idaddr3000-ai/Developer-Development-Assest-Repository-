import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Download,
  FilePlus2,
  FolderSync,
  Replace,
  Send,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { highlightCode } from '../lib/csharpHighlight';
import {
  downloadTextFile,
  inferLanguageFromFileName,
  sanitizeFileName,
  sanitizeFolder,
} from '../lib/validation';
import type { ProjectScript, ScriptLanguage } from '../types';

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
  streaming?: boolean;
}

interface ParsedBlock {
  kind: 'text' | 'code';
  content: string;
  lang?: string;
  fileName?: string;
  folder?: string;
}

interface AssistantPanelProps {
  user: User;
  projectId: string;
  projectName: string;
  unityVersion: string;
  projectFiles?: string[];
  activeScript: ProjectScript | null;
  activeCode: string;
  hasLinkedFolder: boolean;
  onSaveScriptToProject: (data: {
    name: string;
    folder: string;
    language: ScriptLanguage;
    description: string;
    code: string;
  }) => Promise<void>;
  onApplyCodeToActive: (code: string) => void;
  onWriteScriptToUnityFolder?: (script: { name: string; folder: string; code: string }) => Promise<void>;
  onNotify: (msg: string) => void;
  fullPage?: boolean;
}

const STARTER_PROMPTS = [
  'Create a smooth 2D stickman player movement and double-jump C# script.',
  'Write an enemy chase and attack script using Vector3.Distance.',
  'Build a Unity health bar + damage system with respawn.',
  'Explain how to fix a NullReferenceException in Unity Start().',
];

function extractFileMeta(rawCode: string, fallbackName?: string): {
  code: string;
  fileName: string;
  folder: string;
} {
  const lines = rawCode.split('\n');
  let fileName = '';
  let folder = 'Assets/Scripts';
  let bodyStart = 0;

  const headerMatch = lines[0]?.match(/^\s*\/\/\s*File:\s*(.+?)\s*$/i);
  if (headerMatch) {
    const cleanPath = headerMatch[1].replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = cleanPath.split('/').filter(Boolean);
    if (parts.length > 0) {
      fileName = parts[parts.length - 1];
      folder = parts.length > 1 ? parts.slice(0, -1).join('/') : 'Assets/Scripts';
      bodyStart = 1;
    }
  }

  if (!fileName) {
    const classMatch = rawCode.match(/\bclass\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/);
    fileName = classMatch ? `${classMatch[1]}.cs` : fallbackName || 'GeneratedScript.cs';
  }

  const trimmedBody = lines.slice(bodyStart).join('\n').replace(/^\n+/, '');
  return {
    code: trimmedBody || rawCode,
    fileName: sanitizeFileName(fileName),
    folder: sanitizeFolder(folder),
  };
}

function parseAssistantBlocks(raw: string, activeFileName?: string): ParsedBlock[] {
  if (!raw) return [];
  const blocks: ParsedBlock[] = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)(```|$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const prose = raw.slice(lastIndex, match.index).trim();
      if (prose) blocks.push({ kind: 'text', content: prose });
    }
    const lang = (match[1] || 'csharp').toLowerCase();
    const meta = extractFileMeta(match[2].replace(/\n$/, ''), activeFileName);
    blocks.push({
      kind: 'code',
      lang,
      content: meta.code,
      fileName: meta.fileName,
      folder: meta.folder,
    });
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < raw.length) {
    const tail = raw.slice(lastIndex).trim();
    if (tail) blocks.push({ kind: 'text', content: tail });
  }
  return blocks;
}

function storageKey(projectId: string) {
  return `ddcsas_assistant_v2_${projectId}`;
}

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  user,
  projectId,
  projectName,
  unityVersion,
  projectFiles = [],
  activeScript,
  activeCode,
  hasLinkedFolder,
  onSaveScriptToProject,
  onApplyCodeToActive,
  onWriteScriptToUnityFolder,
  onNotify,
  fullPage = false,
}) => {
  const [messages, setMessages] = useState<AssistantMessage[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey(projectId));
      if (saved) {
        const parsed = JSON.parse(saved) as AssistantMessage[];
        if (Array.isArray(parsed)) return parsed.slice(-24);
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });
  const [input, setInput] = useState('');
  const [speedMode, setSpeedMode] = useState<'fast' | 'smart'>('fast');
  const [includeActiveScript, setIncludeActiveScript] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Swap saved history when switching projects
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey(projectId));
      if (saved) {
        const parsed = JSON.parse(saved) as AssistantMessage[];
        setMessages(Array.isArray(parsed) ? parsed.slice(-24) : []);
      } else {
        setMessages([]);
      }
    } catch {
      setMessages([]);
    }
  }, [projectId]);

  // Persist non-streaming messages cleanly
  useEffect(() => {
    if (busy) return;
    try {
      const clean = messages.filter((m) => !m.streaming && !m.error).slice(-24);
      localStorage.setItem(storageKey(projectId), JSON.stringify(clean));
    } catch {
      // Ignore quota errors
    }
  }, [messages, busy, projectId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false } : m))
    );
  };

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || busy) return;

    const userMsg: AssistantMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const assistantId = `a_${Date.now()}`;
    const nextHistory = [...messages, userMsg];
    setMessages([
      ...nextHistory,
      { id: assistantId, role: 'assistant', text: '', streaming: true },
    ]);
    setInput('');
    setBusy(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const idToken = await user.getIdToken();
      const response = await fetch('/api/assistant/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: trimmed,
          projectName,
          unityVersion,
          speedMode,
          projectFiles: projectFiles.slice(0, 40),
          activeFileName: includeActiveScript && activeScript ? activeScript.name : '',
          activeCode: includeActiveScript && activeScript ? activeCode.slice(0, 24000) : '',
          history: nextHistory
            .filter((m) => !m.error && m.text)
            .slice(-6)
            .map((m) => ({
              role: m.role,
              text: m.text.slice(0, 2000),
            })),
        }),
      });

      if (!response.ok || !response.body) {
        let errText = `Request failed (${response.status}).`;
        try {
          const data = (await response.json()) as { error?: string };
          if (data.error) errText = data.error;
        } catch {
          // Use status error
        }
        throw new Error(errText);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let streamError = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          let eventType = 'message';
          let dataLine = '';
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) eventType = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          try {
            const payload = JSON.parse(dataLine) as { text?: string; error?: string };
            if (eventType === 'delta' && payload.text) {
              accumulated += payload.text;
              const snapshot = accumulated;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, text: snapshot } : m))
              );
            } else if (eventType === 'error' && payload.error) {
              streamError = payload.error;
            }
          } catch {
            // Ignore malformed SSE fragment
          }
        }
      }

      if (streamError) {
        throw new Error(streamError);
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text: accumulated.trim() || 'I could not generate a response. Please try again.',
                streaming: false,
              }
            : m
        )
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, streaming: false, text: m.text || 'Generation stopped.' }
              : m
          )
        );
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to reach the Unity assistant.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, text: msg, error: true, streaming: false } : m
          )
        );
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const handleSaveGenerated = async (key: string, block: ParsedBlock) => {
    setSavingKey(key);
    try {
      const name = sanitizeFileName(block.fileName || 'GeneratedScript.cs');
      const folder = sanitizeFolder(block.folder || 'Assets/Scripts');
      await onSaveScriptToProject({
        name,
        folder,
        language: inferLanguageFromFileName(name),
        description: `Created with Unity Assistant in ${projectName}`,
        code: block.content,
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onNotify(`Copied ${label}.`);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const renderedMessages = useMemo(
    () =>
      messages.map((msg) => ({
        msg,
        blocks: msg.role === 'assistant' && !msg.error ? parseAssistantBlocks(msg.text, activeScript?.name) : [],
      })),
    [messages, activeScript?.name]
  );

  return (
    <div
      className={
        fullPage
          ? 'mx-auto flex h-full w-full max-w-4xl flex-col bg-[#0D1117] px-3.5 py-4 sm:px-6 sm:py-5'
          : 'flex h-full min-h-0 flex-col bg-[#141A23]'
      }
    >
      {/* Header */}
      <div
        className={
          fullPage
            ? 'mb-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#263040] pb-3'
            : 'flex items-center justify-between gap-2 border-b border-[#263040] px-3 py-2.5'
        }
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 shrink-0 text-[#4B8BF5]" />
            <h2
              className={
                fullPage
                  ? 'font-display text-base font-semibold text-[#E6EDF3] sm:text-lg'
                  : 'truncate text-xs font-semibold text-[#E6EDF3]'
              }
            >
              Unity Assistant
            </h2>
          </div>
          {fullPage && (
            <p className="mt-0.5 text-xs text-[#9BA8B8]">
              Live streaming C# generator & debugger for {projectName} · {unityVersion}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-md border border-[#263040] bg-[#0D1117] p-0.5">
            <button
              type="button"
              onClick={() => setSpeedMode('fast')}
              title="Fast streaming replies"
              className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors ${
                speedMode === 'fast'
                  ? 'bg-[#1A222E] text-[#79B8FF]'
                  : 'text-[#6E7D90] hover:text-[#E6EDF3]'
              }`}
            >
              <Zap className="h-3 w-3" />
              Fast
            </button>
            <button
              type="button"
              onClick={() => setSpeedMode('smart')}
              title="Deeper reasoning for tricky Unity bugs"
              className={`inline-flex h-7 items-center rounded px-2 text-[11px] font-medium transition-colors ${
                speedMode === 'smart'
                  ? 'bg-[#1A222E] text-[#E6EDF3]'
                  : 'text-[#6E7D90] hover:text-[#E6EDF3]'
              }`}
            >
              Smart
            </button>
          </div>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                stopGeneration();
                setMessages([]);
                try {
                  localStorage.removeItem(storageKey(projectId));
                } catch {
                  // Ignore
                }
              }}
              title="Clear conversation"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-[#263040] px-2 text-[11px] text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className={`flex-1 space-y-3 overflow-y-auto overscroll-contain ${fullPage ? 'pr-0.5' : 'p-3'}`}>
        {renderedMessages.length === 0 ? (
          <div className={fullPage ? 'py-6 sm:py-8' : 'py-4'}>
            <p className="text-xs leading-relaxed text-[#9BA8B8]">
              Describe a game mechanic, paste a Unity error, or ask to upgrade your active script. Code streams live so you can save straight into your project.
            </p>
            <div className={`mt-4 grid gap-2 ${fullPage ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
              {STARTER_PROMPTS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => void sendPrompt(starter)}
                  className="min-h-[44px] w-full rounded-xl border border-[#263040] bg-[#141A23] px-3.5 py-2.5 text-left text-xs leading-snug text-[#E6EDF3] transition-colors hover:border-[#4B8BF5]/60 hover:bg-[#1A222E]"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        ) : (
          renderedMessages.map(({ msg, blocks }) => (
            <div
              key={msg.id}
              className={`rounded-xl border p-3 text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'ml-6 border-[#334155] bg-[#1A222E] text-[#E6EDF3]'
                  : msg.error
                    ? 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]'
                    : 'border-[#263040] bg-[#11161F] text-[#E6EDF3]'
              }`}
            >
              <p className="mb-1.5 text-[11px] font-medium text-[#6E7D90]">
                {msg.role === 'user' ? 'You' : 'Unity Assistant'}
              </p>

              {msg.role === 'user' || msg.error ? (
                <p className="whitespace-pre-wrap break-words text-[#E6EDF3]">{msg.text}</p>
              ) : blocks.length === 0 && msg.streaming ? (
                <p className="text-[#9BA8B8]">Generating Unity code...</p>
              ) : (
                <div className="space-y-3">
                  {blocks.map((block, idx) => {
                    const key = `${msg.id}_${idx}`;
                    if (block.kind === 'text') {
                      return (
                        <p key={key} className="whitespace-pre-wrap break-words text-[#D6DEE8]">
                          {block.content}
                        </p>
                      );
                    }
                    const language = inferLanguageFromFileName(block.fileName || 'Script.cs');
                    return (
                      <div key={key} className="overflow-hidden rounded-lg border border-[#263040] bg-[#0D1117]">
                        <div className="flex items-center justify-between gap-2 border-b border-[#263040] bg-[#141A23] px-2.5 py-1.5">
                          <span className="truncate font-mono text-[11px] text-[#79B8FF]">
                            {block.folder ? `${block.folder}/` : ''}
                            {block.fileName || 'Script.cs'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(key, block.content, block.fileName || 'code')
                            }
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded px-1.5 text-[11px] text-[#9BA8B8] hover:bg-[#1A222E] hover:text-[#E6EDF3]"
                          >
                            {copiedKey === key ? (
                              <Check className="h-3 w-3 text-[#22C55E]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            Copy
                          </button>
                        </div>
                        <pre className="max-h-72 overflow-auto p-3 font-mono text-[11.5px] leading-[1.55] text-[#E6EDF3]">
                          <code>{highlightCode(block.content, language)}</code>
                        </pre>
                        {!msg.streaming && (
                          <div className="flex flex-wrap items-center gap-1.5 border-t border-[#263040] bg-[#141A23] p-2">
                            <button
                              type="button"
                              disabled={savingKey === key}
                              onClick={() => void handleSaveGenerated(key, block)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#4B8BF5] px-2.5 text-[11px] font-medium text-white hover:bg-[#60A0FF] disabled:opacity-60"
                            >
                              <FilePlus2 className="h-3.5 w-3.5" />
                              {savingKey === key ? 'Saving...' : 'Save to Project'}
                            </button>
                            {activeScript && (
                              <button
                                type="button"
                                onClick={() => {
                                  onApplyCodeToActive(block.content);
                                  onNotify(`Loaded code into ${activeScript.name}. Review and tap Save.`);
                                }}
                                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#263040] bg-[#1A222E] px-2.5 text-[11px] text-[#E6EDF3] hover:bg-[#212B3A]"
                              >
                                <Replace className="h-3.5 w-3.5" />
                                Put in Editor
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                downloadTextFile(
                                  sanitizeFileName(block.fileName || 'Script.cs'),
                                  block.content
                                )
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-[#263040] bg-[#1A222E] px-2.5 text-[11px] text-[#E6EDF3] hover:bg-[#212B3A]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              .cs
                            </button>
                            {hasLinkedFolder && onWriteScriptToUnityFolder && (
                              <button
                                type="button"
                                onClick={() =>
                                  void onWriteScriptToUnityFolder({
                                    name: sanitizeFileName(block.fileName || 'Script.cs'),
                                    folder: sanitizeFolder(block.folder || 'Assets/Scripts'),
                                    code: block.content,
                                  })
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#22C55E]/40 bg-[#22C55E]/10 px-2.5 text-[11px] text-[#86EFAC] hover:bg-[#22C55E]/20"
                              >
                                <FolderSync className="h-3.5 w-3.5" />
                                Send to Unity
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className={
          fullPage
            ? 'mt-3 space-y-2 border-t border-[#263040] pt-3'
            : 'space-y-2 border-t border-[#263040] p-3'
        }
      >
        {activeScript && (
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#9BA8B8]">
            <input
              type="checkbox"
              checked={includeActiveScript}
              onChange={(e) => setIncludeActiveScript(e.target.checked)}
              className="h-4 w-4 accent-[#4B8BF5]"
            />
            <span className="truncate">
              Include <span className="font-mono text-[#79B8FF]">{activeScript.name}</span> context
            </span>
          </label>
        )}
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            maxLength={4000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendPrompt(input);
              }
            }}
            placeholder="Ask for a Unity script, fix an error, or plan gameplay..."
            className="min-h-[44px] flex-1 resize-none rounded-lg border border-[#263040] bg-[#0D1117] px-3 py-2.5 text-xs text-[#E6EDF3] outline-none placeholder:text-[#6E7D90] focus:border-[#4B8BF5]"
          />
          {busy ? (
            <button
              type="button"
              onClick={stopGeneration}
              aria-label="Stop generating"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/25"
            >
              <Square className="h-4 w-4 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send to Unity assistant"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#4B8BF5] text-white transition-colors hover:bg-[#60A0FF] disabled:opacity-45"
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
