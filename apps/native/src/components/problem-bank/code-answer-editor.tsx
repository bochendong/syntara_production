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
import { bindCodeBackspace, pythonNewlineEdit } from './python-editor-indentation';
import { pythonLineTokens } from './python-tokens';
import type { EditableCodeDocument } from '../../../../../lib/problem-bank/code-slots';
import { codeAnswerRanges } from './response-controls';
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
const PRACTICE_SURFACE =
  '.word-response-body, .native-problem-practice .native-problem-practice-pane-body';

// In the Word sheet one logical line may occupy several visual rows. The
// syntax spans are already laid out at the textarea's width and zoom.
function codeRowTop(layer: HTMLPreElement | null, index: number, style: CSSStyleDeclaration) {
  const padding = parseFloat(style.paddingTop);
  const height = parseFloat(style.lineHeight);
  const row = layer?.firstElementChild?.children[index] as HTMLElement | undefined;
  const visualIndex =
    row && style.whiteSpace === 'pre-wrap' ? Math.round((row.offsetTop - padding) / height) : index;
  return padding + visualIndex * height;
}

const TOKEN_CLASS = {
  text: '',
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
// Tokenize a whole fragment before laying it out in individual rows, so a
// docstring stays a string even when the next line looks like executable code.
export function pythonHighlightRows(lines: string[]) {
  let tripleStringMarker: string | null = null;
  return lines.map((line, lineIndex) => {
    const result = pythonLineTokens(line, tripleStringMarker);
    tripleStringMarker = result.tripleStringMarker;
    return result.tokens.map(({ kind, text }, index) =>
      tokenSpan(TOKEN_CLASS[kind], text, `${lineIndex}-${index}`),
    );
  });
}

export function highlightPython(value: string, guides = false) {
  const lines = value.split('\n');
  const widths = guides ? pythonIndents(lines) : undefined;
  return pythonHighlightRows(lines).map((tokens, lineIndex) => {
    return (
      <span key={lineIndex}>
        {!!widths?.[lineIndex] && (
          <i className="python-indent" style={{ width: widths[lineIndex] + 'ch' }} />
        )}
        {tokens}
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
  value: draft,
  previewCode,
  onChange,
  disabled,
  placeholder,
  locale,
  className,
  plain = false,
  indentGuides = false,
  emptyRegionHints = [],
  editableRanges,
  language,
}: {
  value: string;
  /** Show a selectable, read-only completion without changing the student's document. */
  previewCode?: string;
  onChange: (value: string, caretAfterEdit?: number) => void | boolean;
  disabled?: boolean;
  placeholder?: string;
  locale: 'zh-CN' | 'en-US';
  className?: string;
  plain?: boolean;
  indentGuides?: boolean;
  emptyRegionHints?: Array<{ offset: number; text: string }>;
  editableRanges?: EditableCodeDocument['ranges'];
  /** publicContent.language; Racket gets paren-aware newlines and two-space tabs */
  language?: string;
}) {
  const value = previewCode ?? draft;
  const readOnly = previewCode !== undefined;
  const racket = isRacketLanguage(language);
  const indentUnit = racket ? '  ' : INDENT;
  const lineGutterRef = useRef<HTMLDivElement>(null);
  const codeLayerRef = useRef<HTMLPreElement>(null);
  const matchLayerRef = useRef<HTMLPreElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input || readOnly) return;
    if (editableRanges) codeAnswerRanges.set(input, editableRanges);
    const unbind = bindCodeBackspace(input, indentUnit.length, editableRanges);
    return () => {
      unbind?.();
      codeAnswerRanges.delete(input);
    };
  }, [editableRanges, indentUnit, readOnly]);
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

  useLayoutEffect(() => {
    const input = inputRef.current;
    const layer = codeLayerRef.current;
    const editor = input?.closest<HTMLElement>('.code-answer-editor');
    const code = layer?.querySelector('code');
    if (!input || !layer || !editor?.closest(PRACTICE_SURFACE) || !code) return syncScroll();
    const align = () => {
      if (!input.clientWidth) return;
      // Leave identical space on both layers for a non-overlay scrollbar.
      layer.style.width = input.clientWidth + 'px';
      if (matchLayerRef.current) matchLayerRef.current.style.width = layer.style.width;
      const style = getComputedStyle(input);
      // The mirror shrinks immediately after deletion, unlike scrollHeight.
      // Its final space preserves a trailing newline. Keep one row for empty code.
      const rows = Math.max(code.offsetHeight, lineNumbers.length * parseFloat(style.lineHeight));
      const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      // The editor may be taller than its contents. Count only the optional
      // title, borders and horizontal scrollbar, never the unused space.
      const title = plain ? 0 : (editor.firstElementChild as HTMLElement).offsetHeight;
      const frame =
        title +
        (editor.offsetHeight - editor.clientHeight) +
        (input.offsetHeight - input.clientHeight);
      const height = `max(var(--word-editor-height, 0px), ${Math.ceil(rows + padding + frame)}px)`;
      if (editor.style.getPropertyValue('--code-content-height') !== height)
        editor.style.setProperty('--code-content-height', height);
      if (input.scrollTop) input.scrollTop = 0;
      syncScroll();
      const hints = layer.querySelectorAll<HTMLElement>('.code-answer-empty-hint');
      for (const hint of hints) {
        const top = codeRowTop(layer, Number(hint.dataset.row), style);
        hint.style.top = top + 'px';
      }
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(input);
    observer.observe(code);
    return () => observer.disconnect();
  }, [value, lineNumbers.length, plain, syncScroll]);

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
    if (disabled || readOnly || event.nativeEvent.isComposing) return;
    // The supplied function is locked. Select the current answer on the
    // first shortcut, then allow a second Select All for copying the full file.
    if (
      editableRanges &&
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === 'a' &&
      !event.altKey &&
      !event.shiftKey
    ) {
      const input = event.currentTarget;
      const range = editableRanges.find(
        ({ start, end }) => input.selectionStart >= start && input.selectionEnd <= end,
      );
      if (range) {
        const indent = range.multiline
          ? (value.slice(range.start, range.end).match(/^[ \t]*/)?.[0].length ?? 0)
          : 0;
        const start = range.start + indent;
        if (
          start < range.end &&
          (input.selectionStart !== start || input.selectionEnd !== range.end)
        ) {
          event.preventDefault();
          event.stopPropagation();
          input.setSelectionRange(start, range.end);
        }
      }
      return;
    }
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
        if (target.closest(PRACTICE_SURFACE)) {
          target.scrollLeft = 0;
          syncScroll();
          return;
        }
        const style = getComputedStyle(target);
        const rowTop = codeRowTop(
          codeLayerRef.current,
          edit.value.slice(0, edit.caret).split('\n').length - 1,
          style,
        );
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
            {!readOnly &&
              emptyRegionHints.map(({ offset, text }) => {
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
                    data-row={lines.length - 1}
                    style={{
                      top: 12 + (lines.length - 1) * 24,
                      left: `calc(var(--code-text-start, 16px) + ${column}ch)`,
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
            readOnly={readOnly}
            value={value}
            onSelect={(event) => {
              if (racket) trackCaret(event.currentTarget);
              selectionRef.current = {
                start: event.currentTarget.selectionStart,
                end: event.currentTarget.selectionEnd,
              };
            }}
            onChange={(event) => {
              if (readOnly) return;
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
