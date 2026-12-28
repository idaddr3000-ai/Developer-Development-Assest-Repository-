import React, { useMemo, useRef } from 'react';
import { highlightCode } from '../lib/csharpHighlight';
import type { ScriptLanguage } from '../types';

interface CodeEditorProps {
  code: string;
  language: ScriptLanguage;
  onChange?: (next: string) => void;
  onSave?: () => void;
  readOnly?: boolean;
  highlightLine?: number | null;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  code,
  language,
  onChange,
  onSave,
  readOnly = false,
  highlightLine = null,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const lineCount = useMemo(() => Math.max(1, code.split('\n').length), [code]);
  const highlighted = useMemo(() => highlightCode(code, language), [code, language]);

  const handleScroll = () => {
    const src = textareaRef.current;
    if (!src) return;
    if (preRef.current) {
      preRef.current.scrollTop = src.scrollTop;
      preRef.current.scrollLeft = src.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = src.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onSave?.();
      return;
    }
    if (readOnly || !onChange) return;

    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${code.slice(0, start)}    ${code.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => {
        target.selectionStart = start + 4;
        target.selectionEnd = start + 4;
      });
    } else if (e.key === 'Enter') {
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const currentLine = code.slice(lineStart, start);
      const indentMatch = currentLine.match(/^\s*/);
      const baseIndent = indentMatch ? indentMatch[0] : '';
      const extraIndent = currentLine.trimEnd().endsWith('{') ? '    ' : '';
      e.preventDefault();
      const insertion = `\n${baseIndent}${extraIndent}`;
      const next = `${code.slice(0, start)}${insertion}${code.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => {
        const pos = start + insertion.length;
        target.selectionStart = pos;
        target.selectionEnd = pos;
      });
    }
  };

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-[#0D1117] font-mono text-[12px] leading-[1.6] sm:text-[13px]">
      {/* Line numbers gutter */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="w-10 shrink-0 select-none overflow-hidden border-r border-[#263040] bg-[#10151D] py-4 pr-2 text-right text-[11px] leading-[1.6] text-[#5B6B80] tabular-nums sm:w-12 sm:pr-3 sm:text-[12px]"
      >
        {Array.from({ length: lineCount }, (_, idx) => {
          const num = idx + 1;
          const active = highlightLine === num;
          return (
            <div
              key={num}
              className={active ? 'font-semibold text-[#4B8BF5]' : undefined}
            >
              {num}
            </div>
          );
        })}
      </div>

      {/* Editor surface */}
      <div className="relative flex-1 overflow-hidden">
        <pre
          ref={preRef}
          aria-hidden="true"
          className={`pointer-events-none m-0 h-full w-full whitespace-pre py-4 pl-3 pr-5 font-mono text-[12px] leading-[1.6] text-[#E6EDF3] sm:pl-4 sm:pr-6 sm:text-[13px] ${
            readOnly ? 'overflow-auto overscroll-contain' : 'overflow-hidden'
          }`}
        >
          <code>{highlighted}</code>
        </pre>

        {!readOnly && (
          <textarea
            ref={textareaRef}
            value={code}
            onChange={(e) => onChange?.(e.target.value)}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label="Unity script code editor"
            className="absolute inset-0 h-full w-full resize-none overflow-auto overscroll-contain whitespace-pre bg-transparent py-4 pl-3 pr-5 font-mono text-[12px] leading-[1.6] text-transparent caret-[#E6EDF3] outline-none selection:bg-[#4B8BF5]/35 sm:pl-4 sm:pr-6 sm:text-[13px]"
          />
        )}
      </div>
    </div>
  );
};
