import React from 'react';
import type { ScriptLanguage } from '../types';

const CSHARP_KEYWORDS = new Set([
  'using', 'namespace', 'public', 'private', 'protected', 'internal', 'static',
  'readonly', 'const', 'class', 'struct', 'interface', 'enum', 'void', 'return',
  'if', 'else', 'for', 'foreach', 'while', 'do', 'switch', 'case', 'break',
  'continue', 'new', 'this', 'base', 'null', 'true', 'false', 'var', 'in', 'out',
  'ref', 'override', 'virtual', 'abstract', 'sealed', 'async', 'await', 'try',
  'catch', 'finally', 'throw', 'get', 'set', 'event', 'delegate', 'bool', 'int',
  'float', 'double', 'string', 'char', 'byte', 'long', 'yield', 'is', 'as',
]);

const UNITY_TYPES = new Set([
  'MonoBehaviour', 'ScriptableObject', 'GameObject', 'Transform', 'Vector2',
  'Vector3', 'Vector4', 'Quaternion', 'Color', 'Rigidbody', 'Rigidbody2D',
  'Collider', 'Collider2D', 'CharacterController', 'NavMeshAgent', 'AudioSource',
  'AudioClip', 'Camera', 'Animator', 'LayerMask', 'Time', 'Input', 'Mathf',
  'Physics', 'Physics2D', 'Cursor', 'CursorLockMode', 'KeyCode', 'Random',
  'Debug', 'Action', 'Func', 'List', 'Dictionary', 'Queue', 'Stack', 'HashSet',
  'IEnumerator', 'Coroutine', 'SerializeField', 'Header', 'RequireComponent',
  'Range', 'Tooltip', 'Shader', 'Material', 'Texture2D', 'Object', 'Destroy',
  'Instantiate', 'Math', 'String',
]);

const TOKEN_REGEX =
  /(\/\/.*$|\/\*[\s\S]*?\*\/|@"(?:""|[^"])*"|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|^\s*#\w+.*$|\b\d+(?:\.\d+)?f?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;

function renderHighlightedLine(line: string, language: ScriptLanguage, lineIdx: number): React.ReactNode {
  if (language === 'json') {
    const parts = line.split(/("(?:\\.|[^"\\])*")/g);
    return parts.map((part, i) => {
      if (part.startsWith('"') && part.endsWith('"')) {
        const isKey = line.indexOf(part) !== -1 && line.slice(line.indexOf(part) + part.length).trimStart().startsWith(':');
        return (
          <span key={`${lineIdx}-${i}`} className={isKey ? 'tok-keyword' : 'tok-string'}>
            {part}
          </span>
        );
      }
      if (/^\s*-?\d+(?:\.\d+)?\s*[,}\]]?\s*$/.test(part)) {
        return (
          <span key={`${lineIdx}-${i}`} className="tok-number">
            {part}
          </span>
        );
      }
      return <React.Fragment key={`${lineIdx}-${i}`}>{part}</React.Fragment>;
    });
  }

  const trimmed = line.trimStart();
  if (trimmed.startsWith('//')) {
    return <span className="tok-comment">{line}</span>;
  }
  if (trimmed.startsWith('#')) {
    return <span className="tok-preproc">{line}</span>;
  }

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = '';

    if (token.startsWith('//') || token.startsWith('/*')) {
      cls = 'tok-comment';
    } else if (token.startsWith('"') || token.startsWith('@"') || token.startsWith("'")) {
      cls = 'tok-string';
    } else if (/^\d/.test(token)) {
      cls = 'tok-number';
    } else if (CSHARP_KEYWORDS.has(token)) {
      cls = 'tok-keyword';
    } else if (UNITY_TYPES.has(token)) {
      cls = 'tok-type';
    } else {
      const nextChar = line[match.index + token.length];
      if (nextChar === '(') {
        cls = 'tok-method';
      }
    }

    nodes.push(
      cls ? (
        <span key={`${lineIdx}-${match.index}`} className={cls}>
          {token}
        </span>
      ) : (
        <React.Fragment key={`${lineIdx}-${match.index}`}>{token}</React.Fragment>
      )
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

export function highlightCode(code: string, language: ScriptLanguage): React.ReactNode {
  const lines = code.split('\n');
  return lines.map((line, i) => (
    <React.Fragment key={i}>
      {line.length > 0 ? renderHighlightedLine(line, language, i) : ' '}
      {i < lines.length - 1 ? '\n' : ''}
    </React.Fragment>
  ));
}
