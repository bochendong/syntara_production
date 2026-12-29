import { codeRows, examplePaper, tokenColor, wordExampleLines, type CodeRun } from './format';
import { isConsoleLanguage, type CodeTokenKind } from './syntax';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
// Render the same tokens for non-React surfaces, including printed Word paragraphs.
// Only the lexer supplies token names and colors. Source text is always escaped.
export function runHtml(run: Pick<CodeRun, 'text' | 'color' | 'italic'>, kind?: CodeTokenKind) {
  const cls = kind ? ` class="problem-rich-code-token-${kind}"` : '';
  return `<span${cls} style="color:#${run.color}${run.italic ? ';font-style:italic' : ''}">${escapeHtml(run.text)}</span>`;
}

function renderCodeToken(kind: CodeTokenKind, text: string) {
  return runHtml({ text, color: tokenColor(kind), italic: kind === 'comment' }, kind);
}

function sourceHtml(code: string, language = 'python') {
  return codeRows(code, language)
    .map((row) =>
      row
        .map((run) =>
          run.kind === 'plain' || run.kind === 'text'
            ? escapeHtml(run.text)
            : runHtml(run, run.kind),
        )
        .join(''),
    )
    .join('\n');
}

export function inlineCodeHtml(code: string, wrap = false) {
  return `<code class="problem-rich-inline-code${wrap ? ' whitespace-pre-wrap' : ''}" data-code="inline">${sourceHtml(code)}</code>`;
}

function renderHighlightedPythonTraceback(lines: string[]): string {
  return lines
    .map((line) => {
      const frame = line.match(/^(\s*File )("[^"]+")(, line )(\d+)(.*)$/);
      if (frame) {
        const [, label, file, separator, lineNumber, context] = frame;
        return (
          escapeHtml(label) +
          renderCodeToken('string', file) +
          escapeHtml(separator) +
          renderCodeToken('number', lineNumber) +
          escapeHtml(context)
        );
      }

      const error = line.match(/^([\w.]*(?:Error|Exception))(:.*)?$/);
      if (error) return renderCodeToken('error', error[1]) + escapeHtml(error[2] ?? '');
      if (/^\s*[~^]+\s*$/.test(line)) return renderCodeToken('error', line);

      const check = line.match(/^(while checking [^:]+:)(.*)$/);
      if (check) {
        return renderCodeToken('error', check[1]) + sourceHtml(check[2]);
      }

      return /^[ \t]+\S/.test(line) ? sourceHtml(line) : escapeHtml(line);
    })
    .join('\n');
}

export function renderCodeBlock(lines: string[], language: string) {
  const id = language
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');
  const traceback = id === 'python-traceback';
  const terminal = isConsoleLanguage(id);
  const attr = id ? ` class="language-${id}"` : '';
  const cls = traceback ? ' problem-rich-code-block--traceback' : '';
  const body = traceback
    ? renderHighlightedPythonTraceback(lines)
    : terminal && id !== 'pycon'
      ? escapeHtml(lines.join('\n'))
      : sourceHtml(lines.join('\n'), language);
  return `<pre class="not-prose problem-rich-code-block${cls}" data-code="${terminal ? 'console' : 'block'}"><code${attr}>${body}</code></pre>`;
}

// Choices live inside a button, which only permits phrasing content.
export function wordChoiceCode(lines: string[], language: string, inline = false) {
  const kind = inline ? 'inline' : lines.length > 1 ? 'block' : 'line';
  const style = `font-family:${examplePaper.font},monospace;--paper-fill:#${examplePaper.fill};--paper-border:#${examplePaper.border}`;
  const content = wordExampleLines(lines, language)
    .map((row) => row.map((run) => runHtml(run)).join(''))
    .join('\n');
  return `<code class="not-prose word-choice-code is-${kind}" data-code="${kind === 'block' ? 'block' : 'inline'}" style="${style}">${content}</code>`;
}
