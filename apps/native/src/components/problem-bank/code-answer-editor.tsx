import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Code2 } from 'lucide-react';
import { cn } from '../../lib/cn';
import { pythonNewlineEdit } from './python-editor-indentation';
import {
  isRacketLanguage,
  racketBracketAtCaret,
  racketBracketPairs,
  racketLineTokens,
  racketNewlineEdit,
} from '../../../../../lib/problem-bank/racket-editor';
import './code-answer-editor.css';
import './racket-code.css';

const INDENT = '    ';
const PYTHON_KEYWORDS = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield',
]);
const PYTHON_BUILTINS = new Set([
  'bool',
  'dict',
  'enumerate',
  'float',
  'int',
  'len',
  'list',
  'max',
  'min',
  'print',
  'range',
  'set',
  'str',
  'sum',
  'tuple',
]);
const TOKEN_CLASS = {
  builtin: 'text-sky-700',
  comment: 'text-slate-500 italic',
  decorator: 'text-cyan-700',
  function: 'text-amber-700',
  keyword: 'text-fuchsia-700',
  number: 'text-orange-700',
  operator: 'text-slate-600',
  string: 'text-emerald-700',
} as const;

function lineNumbersFor(value: string) {
  return Array.from({ length: Math.max(1, value.split('\n').length) }, (_, index) => index + 1);
}

function getLineBounds(value: string, start: number, end: number) {
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const nextLineBreak = value.indexOf('\n', end);
  return {
    lineStart,
    lineEnd: nextLineBreak === -1 ? value.length : nextLineBreak,
  };
}

function unindentLine(line: string) {
  if (line.startsWith('\t')) return line.slice(1);
  const leadingSpaces = line.match(/^ {1,4}/)?.[0].length ?? 0;
  return leadingSpaces > 0 ? line.slice(leadingSpaces) : line;
}

function tokenSpan(className: string, text: string, key: string) {
  return (
    <span key={key} className={className}>
      {text}
    </span>
  );
}

function readSingleLineString(line: string, start: number) {
  const quote = line[start];
  let end = start + 1;
  while (end < line.length) {
    if (line[end] === '\\') {
      end += 2;
      continue;
    }
    if (line[end] === quote) {
      end += 1;
      break;
    }
    end += 1;
  }
  return end;
}

function readTripleString(line: string, start: number, marker: string, continuation = false) {
  const end = line.indexOf(marker, continuation ? start : start + marker.length);
  return end === -1
    ? { end: line.length, closed: false }
    : { end: end + marker.length, closed: true };
}

function highlightPythonLine(line: string, lineIndex: number, tripleStringMarker: string | null) {
  const nodes = [];
  let index = 0;
  let marker = tripleStringMarker;

  while (index < line.length) {
    const key = `${lineIndex}-${index}`;
    const rest = line.slice(index);

    if (marker) {
      const { end, closed } = readTripleString(line, index, marker, true);
      nodes.push(tokenSpan(TOKEN_CLASS.string, line.slice(index, end), key));
      if (closed) marker = null;
      index = end;
      continue;
    }

    if (rest.startsWith('#')) {
      nodes.push(tokenSpan(TOKEN_CLASS.comment, rest, key));
      break;
    }

    const tripleMarker = rest.startsWith('"""') || rest.startsWith("'''") ? rest.slice(0, 3) : null;
    if (tripleMarker) {
      const { end, closed } = readTripleString(line, index, tripleMarker);
      nodes.push(tokenSpan(TOKEN_CLASS.string, line.slice(index, end), key));
      if (!closed) marker = tripleMarker;
      index = end;
      continue;
    }

    if (line[index] === '"' || line[index] === "'") {
      const end = readSingleLineString(line, index);
      nodes.push(tokenSpan(TOKEN_CLASS.string, line.slice(index, end), key));
      index = end;
      continue;
    }

    const decorator = rest.match(/^@[A-Za-z_][A-Za-z0-9_.]*/)?.[0];
    if (decorator) {
      nodes.push(tokenSpan(TOKEN_CLASS.decorator, decorator, key));
      index += decorator.length;
      continue;
    }

    const number = rest.match(/^\b\d+(?:\.\d+)?\b/)?.[0];
    if (number) {
      nodes.push(tokenSpan(TOKEN_CLASS.number, number, key));
      index += number.length;
      continue;
    }

    const identifier = rest.match(/^[A-Za-z_][A-Za-z0-9_]*/)?.[0];
    if (identifier) {
      const nextChar = line.slice(index + identifier.length).trimStart()[0];
      const className = PYTHON_KEYWORDS.has(identifier)
        ? TOKEN_CLASS.keyword
        : PYTHON_BUILTINS.has(identifier)
          ? TOKEN_CLASS.builtin
          : nextChar === '('
            ? TOKEN_CLASS.function
            : '';
      nodes.push(
        className ? tokenSpan(className, identifier, key) : <span key={key}>{identifier}</span>,
      );
      index += identifier.length;
      continue;
    }

    const operator = rest.match(
      /^(?:->|==|!=|<=|>=|\+=|-=|\*=|\/=|\/\/|[-+*/%=<>:.,()[\]{}])/,
    )?.[0];
    if (operator) {
      nodes.push(tokenSpan(TOKEN_CLASS.operator, operator, key));
      index += operator.length;
      continue;
    }

    nodes.push(<span key={key}>{line[index]}</span>);
    index += 1;
  }

  return { nodes, tripleStringMarker: marker };
}

// Continue guides across blank lines only while both sides are indented.
function pythonIndents(lines: string[]) {
  const widths = lines.map((line) => {
    if (!line.trim()) return -1;
    let width = 0;
    for (const ch of line) {
      if (ch === ' ') width++;
      else if (ch === '\t') width += 4 - (width % 4);
      else break;
    }
    return width;
  });
  let previous = 0;
  for (let i = 0; i < widths.length; i++) {
    if (widths[i] >= 0) {
      previous = widths[i];
      continue;
    }
    let end = i + 1;
    while (widths[end] === -1) end++;
    widths.fill(Math.min(previous, widths[end] ?? 0), i, end);
    i = end - 1;
  }
  return widths;
}
export function highlightPython(value: string, guides = false) {
  const lines = value.split('\n');
  const widths = guides ? pythonIndents(lines) : undefined;
  let tripleStringMarker: string | null = null;

  return lines.map((line, lineIndex) => {
    const result = highlightPythonLine(line, lineIndex, tripleStringMarker);
    tripleStringMarker = result.tripleStringMarker;
    return (
      <span key={lineIndex}>
        {!!widths?.[lineIndex] && (
          <i className="python-indent" style={{ width: widths[lineIndex] + 'ch' }} />
        )}
        {result.nodes}
        {lineIndex < lines.length - 1 ? '\n' : null}
      </span>
    );
  });
}

export function highlightRacket(value: string) {
  const lines = value.split('\n');
  let state = { blockComment: false, string: false };
  return lines.map((line, lineIndex) => {
    const result = racketLineTokens(line, state);
    state = result.state;
    return (
      <span key={lineIndex}>
        {result.tokens.map((token, index) =>
          tokenSpan(`racket-token-${token.kind}`, token.text, `${lineIndex}-${index}`),
        )}
        {lineIndex < lines.length - 1 ? '\n' : null}
      </span>
    );
  });
}

/** Highlight by problem language; Python stays the default for older problems. */
export function highlightCode(value: string, language?: string) {
  return isRacketLanguage(language) ? highlightRacket(value) : highlightPython(value);
}

export function codeLanguageLabel(language?: string) {
  if (isRacketLanguage(language)) return 'Racket';
  return language && language.toLowerCase() !== 'python' ? language : 'Python';
}

/**
 * DrRacket-style shading behind the text: the span between the bracket next to the caret
 * and its partner, with lines the span runs past shaded to the editor's right edge.
 * The text is transparent so widths match the code layer exactly (CJK included).
 */
function BracketMatchLayer({
  value,
  open,
  close,
  matched,
}: {
  value: string;
  open: number;
  close: number;
  matched: boolean;
}) {
  const lines = value.split('\n');
  const lineStarts = [0];
  for (const line of lines) lineStarts.push(lineStarts.at(-1)! + line.length + 1);
  return (
    <>
      {lines.map((line, index) => {
        const lineStart = lineStarts[index];
        const lineEnd = lineStart + line.length;
        if (lineEnd < open || lineStart > close) {
          return (
            <div key={index} className="h-6">
              {line}
            </div>
          );
        }
        const from = Math.max(open, lineStart) - lineStart;
        const to = Math.min(close + 1, lineEnd) - lineStart;
        const continues = close >= lineEnd;
        const segment = line.slice(from, to);
        const bracketClass = matched ? 'bg-slate-300/90' : 'bg-rose-200';
        // Split the segment so the two brackets get their own darker chip.
        const parts: ReactNode[] = [];
        let plainStart = 0;
        for (let i = 0; i <= segment.length; i += 1) {
          const at = lineStart + from + i;
          if (i < segment.length && at !== open && at !== close) continue;
          if (i > plainStart) parts.push(segment.slice(plainStart, i));
          if (i < segment.length) {
            parts.push(
              <span key={i} className={cn('rounded-[2px]', bracketClass)}>
                {segment[i]}
              </span>,
            );
          }
          plainStart = i + 1;
        }
        return (
          <div key={index} className="flex h-6">
            <span>{line.slice(0, from)}</span>
            <span className={cn(matched && 'bg-slate-200', continues && 'flex-1')}>{parts}</span>
            <span>{continues ? '' : line.slice(to)}</span>
          </div>
        );
      })}
    </>
  );
}

export function CodeAnswerEditor({
  value,
  onChange,
  disabled,
  placeholder,
  locale,
  className,
  plain = false,
  indentGuides = false,
  emptyRegionHints = [],
  language,
}: {
  value: string;
  onChange: (value: string, caretAfterEdit?: number) => void | boolean;
  disabled?: boolean;
  placeholder?: string;
  locale: 'zh-CN' | 'en-US';
  className?: string;
  plain?: boolean;
  indentGuides?: boolean;
  emptyRegionHints?: Array<{ offset: number; text: string }>;
  /** publicContent.language; Racket gets paren-aware newlines and two-space tabs */
  language?: string;
}) {
  const racket = isRacketLanguage(language);
  const indentUnit = racket ? '  ' : INDENT;
  const lineGutterRef = useRef<HTMLDivElement>(null);
  const codeLayerRef = useRef<HTMLPreElement>(null);
  const matchLayerRef = useRef<HTMLPreElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);
  const lineNumbers = lineNumbersFor(value);
  const selectionRef = useRef({ start: 0, end: 0 });
  const [caret, setCaret] = useState<number | null>(null);
  const bracketPairs = useMemo(() => (racket ? racketBracketPairs(value) : null), [racket, value]);
  const bracketMatch =
    bracketPairs && caret !== null && caret <= value.length
      ? racketBracketAtCaret(value, caret, bracketPairs)
      : null;
  const trackCaret = (target: HTMLTextAreaElement) =>
    setCaret(target.selectionStart === target.selectionEnd ? target.selectionStart : null);

  const syncScroll = useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    if (lineGutterRef.current) {
      lineGutterRef.current.style.transform = `translateY(-${input.scrollTop}px)`;
    }
    const transform = `translate(${-input.scrollLeft}px, ${-input.scrollTop}px)`;
    if (codeLayerRef.current) codeLayerRef.current.style.transform = transform;
    if (matchLayerRef.current) matchLayerRef.current.style.transform = transform;
  }, []);

  useLayoutEffect(syncScroll, [value, syncScroll]);

  useLayoutEffect(() => {
    const selection = pendingSelection.current;
    if (!selection || !inputRef.current) return;
    inputRef.current.setSelectionRange(selection.start, selection.end);
    if (racket) trackCaret(inputRef.current);
    pendingSelection.current = null;
  }, [value, racket]);

  const updateSelection = (_target: HTMLTextAreaElement, start: number, end = start) => {
    pendingSelection.current = { start, end };
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (disabled || event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      const target = event.currentTarget;
      const edit = (racket ? racketNewlineEdit : pythonNewlineEdit)(
        value,
        target.selectionStart,
        target.selectionEnd,
      );
      if (onChange(edit.value, edit.caret) === false) return;
      updateSelection(target, edit.caret);
      requestAnimationFrame(() => {
        const style = getComputedStyle(target);
        const rowTop =
          parseFloat(style.paddingTop) +
          (edit.value.slice(0, edit.caret).split('\n').length - 1) * parseFloat(style.lineHeight);
        const rowBottom = rowTop + parseFloat(style.lineHeight);
        if (rowBottom > target.scrollTop + target.clientHeight) {
          target.scrollTop = rowBottom - target.clientHeight;
        } else if (rowTop < target.scrollTop) {
          target.scrollTop = rowTop;
        }
        target.scrollLeft = 0;
        syncScroll();
      });
      return;
    }
    if (event.key !== 'Tab') return;
    event.preventDefault();
    event.stopPropagation();

    const target = event.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;

    if (start === end && !event.shiftKey) {
      if (
        onChange(
          `${value.slice(0, start)}${indentUnit}${value.slice(end)}`,
          start + indentUnit.length,
        ) === false
      )
        return;
      updateSelection(target, start + indentUnit.length);
      return;
    }

    const { lineStart, lineEnd } = getLineBounds(value, start, end);
    const selectedBlock = value.slice(lineStart, lineEnd);
    const lines = selectedBlock.split('\n');
    const nextLines = event.shiftKey
      ? lines.map(unindentLine)
      : lines.map((line) => indentUnit + line);
    const nextBlock = nextLines.join('\n');
    const nextValue = `${value.slice(0, lineStart)}${nextBlock}${value.slice(lineEnd)}`;
    const selectionDelta = nextBlock.length - selectedBlock.length;

    if (onChange(nextValue) === false) return;
    updateSelection(
      target,
      Math.max(
        lineStart,
        start + (event.shiftKey ? Math.min(0, selectionDelta) : indentUnit.length),
      ),
      Math.max(lineStart, end + selectionDelta),
    );
  };

  return (
    <div
      className={cn(
        'code-answer-editor group flex min-h-[280px] flex-1 flex-col overflow-hidden rounded-md border border-slate-200 bg-white shadow-xs transition focus-within:border-sky-400 focus-within:ring-2 focus-within:ring-sky-100 dark:border-slate-700 dark:bg-white dark:focus-within:border-sky-500 dark:focus-within:ring-sky-200/70',
        disabled && 'opacity-60',
        className,
      )}
    >
      {!plain ? (
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-3 text-xs text-slate-600 dark:border-slate-200 dark:bg-slate-50 dark:text-slate-600">
          <div className="flex min-w-0 items-center gap-2 font-semibold">
            <Code2 className="h-3.5 w-3.5 text-sky-600" />
            <span>{codeLanguageLabel(language)}</span>
          </div>
          <span className="font-mono text-[11px] text-slate-500">
            {lineNumbers.length} {locale === 'zh-CN' ? '行' : 'lines'}
          </span>
        </div>
      ) : null}
      <div className="grid min-h-0 flex-1 grid-cols-[3rem_minmax(0,1fr)]">
        <div className="code-answer-line-column min-h-0 overflow-hidden border-r border-slate-200 bg-slate-50 text-right dark:border-slate-200 dark:bg-slate-50">
          <div
            ref={lineGutterRef}
            className="code-answer-gutter px-2 py-3 font-mono text-[11px] leading-6 text-slate-400"
          >
            {lineNumbers.map((lineNumber) => (
              <div key={lineNumber}>{lineNumber}</div>
            ))}
          </div>
        </div>
        <div className="code-answer-surface relative h-full min-h-0 overflow-hidden bg-white dark:bg-white">
          <pre
            ref={matchLayerRef}
            aria-hidden="true"
            className="code-answer-match pointer-events-none absolute inset-0 min-w-max whitespace-pre px-4 py-3 font-mono text-[13px] leading-6 text-transparent"
            style={{ tabSize: 4 }}
          >
            {bracketMatch ? <BracketMatchLayer value={value} {...bracketMatch} /> : null}
          </pre>
          <pre
            ref={codeLayerRef}
            aria-hidden="true"
            className="code-answer-highlight pointer-events-none absolute inset-0 min-w-max whitespace-pre px-4 py-3 font-mono text-[13px] leading-6 text-slate-900"
            style={{ tabSize: 4 }}
          >
            <code>
              {indentGuides && !racket
                ? highlightPython(value, true)
                : highlightCode(value, language)}
              {value.endsWith('\n') ? ' ' : null}
            </code>
            {emptyRegionHints.map(({ offset, text }) => {
              const prefix = value.slice(0, offset);
              const lines = prefix.split('\n');
              const column = [...lines[lines.length - 1]].reduce(
                (width, char) => (char === '\t' ? width + 4 - (width % 4) : width + 1),
                0,
              );
              return (
                <span
                  key={offset}
                  className="code-answer-empty-hint"
                  style={{
                    top: 12 + (lines.length - 1) * 24,
                    left: `calc(16px + ${column}ch)`,
                  }}
                >
                  {text}
                </span>
              );
            })}
          </pre>
          <textarea
            ref={inputRef}
            aria-label={locale === 'zh-CN' ? '代码编辑器' : 'Code editor'}
            value={value}
            onSelect={(event) => {
              if (racket) trackCaret(event.currentTarget);
              selectionRef.current = {
                start: event.currentTarget.selectionStart,
                end: event.currentTarget.selectionEnd,
              };
            }}
            onChange={(event) => {
              const target = event.currentTarget;
              const caret =
                target.selectionStart === target.selectionEnd ? target.selectionEnd : undefined;
              if (onChange(target.value, caret) === false) {
                event.target.value = value;
                event.target.setSelectionRange(
                  selectionRef.current.start,
                  selectionRef.current.end,
                );
              }
            }}
            onKeyDown={handleKeyDown}
            onBlur={racket ? () => setCaret(null) : undefined}
            onScroll={syncScroll}
            disabled={disabled}
            placeholder={placeholder}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            className="code-answer-input relative z-10 h-full min-h-0 w-full resize-none overflow-auto border-0 bg-transparent px-4 py-3 font-mono text-[13px] leading-6 text-transparent caret-sky-600 outline-none selection:bg-sky-200/80 placeholder:text-slate-400 disabled:cursor-not-allowed"
            style={{ tabSize: 4 }}
          />
        </div>
      </div>
    </div>
  );
}
