'use client';

import { useMemo, type ReactNode, type CSSProperties } from 'react';
import { CodeEditor, type EditorProps } from './CodeEditor';
import { Console } from './Console';
import { isConsoleLanguage } from './syntax';
import { renderRuns, highlightCode } from './InlineCode';
import { codeRows } from './format';

type SourceProps = {
  language?: string;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  wrap?: boolean;
} & (
  | {
      code: string;
      lineNumbers?: boolean;
      activeLine?: number;
      highlightedLines?: readonly number[];
      onSelectLine?: (line: number) => void;
      selectRow?: boolean;
    }
  | {
      // Protected blanks and labels remain real controls, never part of the source.
      children: ReactNode;
    }
);

export function CodeBlock(props: SourceProps | EditorProps) {
  if ('value' in props) return <CodeEditor {...props} />;
  const { className, ariaLabel, style, wrap = true } = props;
  const slotted = 'children' in props;
  if (!slotted && props.language && isConsoleLanguage(props.language)) {
    const language = props.language.trim().toLowerCase();
    return (
      <Console
        className={className}
        style={style}
        aria-label={ariaLabel}
        data-wrap={wrap}
        error={language === 'python-traceback'}
      >
        {language === 'pycon' ? highlightCode(props.code, 'python') : props.code}
      </Console>
    );
  }
  return (
    <pre
      data-code="block"
      data-mode={slotted ? 'slots' : 'read'}
      data-wrap={wrap}
      data-lines={!slotted && !!props.lineNumbers}
      className={className}
      aria-label={ariaLabel}
      style={style}
    >
      {slotted ? props.children : <Source {...props} />}
    </pre>
  );
}

function Source({
  code,
  language,
  lineNumbers,
  activeLine,
  highlightedLines,
  onSelectLine,
  selectRow,
}: Extract<SourceProps, { code: string }>) {
  const rows = useMemo(() => codeRows(code, language), [code, language]);
  const highlights = useMemo(() => new Set(highlightedLines), [highlightedLines]);
  return (
    <code>
      {rows.map((row, i) => {
        const line = i + 1;
        const active = line === activeLine;
        const select = onSelectLine ? () => onSelectLine(line) : undefined;
        const label = '选择第 ' + line + ' 行';
        const number =
          lineNumbers &&
          (select && !selectRow ? (
            <button
              type="button"
              aria-label={label}
              title={label}
              className="code-number"
              data-line={line}
              onClick={select}
            />
          ) : (
            <span className="code-number" aria-hidden data-line={line} />
          ));
        const body = (
          <>
            {number}
            <span className="code-source">
              {renderRuns(row)}
              {line < rows.length ? '\n' : null}
            </span>
          </>
        );
        return selectRow && select ? (
          <button
            type="button"
            key={i}
            className="code-row"
            data-highlighted={highlights.has(line) || undefined}
            disabled={!row.length}
            aria-pressed={active}
            onClick={select}
          >
            {body}
          </button>
        ) : (
          <span
            key={i}
            className="code-row"
            data-highlighted={highlights.has(line) || undefined}
            aria-current={active ? 'step' : undefined}
          >
            {body}
          </span>
        );
      })}
    </code>
  );
}
