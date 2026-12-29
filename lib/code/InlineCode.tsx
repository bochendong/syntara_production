import { codeRows, type CodeRun } from './format';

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

export function renderRuns(tokens: CodeRun[]) {
  return tokens.map(({ kind, text, color, italic }, i) => (
    <span
      key={i}
      className={'code-token-' + kind}
      style={{ color: '#' + color, fontStyle: italic ? 'italic' : undefined }}
    >
      {text}
    </span>
  ));
}

export function highlightCode(value: string, language = 'python', guides = false) {
  const widths = guides ? pythonIndents(value.split('\n')) : undefined;
  const rows = codeRows(value, language);
  return rows.map((row, i) => (
    <span key={i}>
      {!!widths?.[i] && <i className="python-indent" style={{ width: widths[i] + 'ch' }} />}
      {renderRuns(row)}
      {i < rows.length - 1 ? '\n' : null}
    </span>
  ));
}

export function InlineCode({
  code,
  language,
  className,
}: {
  code: string;
  language?: string;
  className?: string;
}) {
  return (
    <code data-code="inline" className={className}>
      {highlightCode(code, language)}
    </code>
  );
}
