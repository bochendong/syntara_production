import { repairProblemProseMath } from '../../../../../lib/problem-bank/problem-prose-math';
import { parseMathFragments } from '../../lib/math-engine';
import { unfencedWordExample } from './word-prompt-examples';

type PromptBlock =
  | { kind: 'prose'; value: string }
  | { kind: 'code'; language: string; lines: string[] }
  | { kind: 'table'; rows: string[][] };

// Pipes in inline code and absolute values belong to the cell, not the grid.
function cells(line: string) {
  const row: string[] = [];
  let cell = '';
  let start = 0;
  const content = line.trim().replace(/^\||(?<!\\)\|$/g, '');
  for (const m of content.matchAll(/(`+).*?\1|\\\(.+?\\\)|\$\$.*?\$\$|\$[^$]+\$|\\?\|/g)) {
    cell += content.slice(start, m.index);
    if (m[0] === '|') {
      row.push(cell.trim());
      cell = '';
    } else cell += m[0] === '\\|' ? '|' : m[0];
    start = m.index + m[0].length;
  }
  row.push((cell + content.slice(start)).trim());
  return row;
}

const markdownHeading = /^ {0,3}#{1,6}[ \t]+(.+?)\s*$/;
const starterHeading =
  /^(?:函数接口|Function interface|给定的数据定义（HtDD）|Provided data definitions \(HtDD\))$/i;

export function wordPromptBlocks(source: string) {
  const blocks: PromptBlock[] = [];
  const lines = source.split(/\r?\n/);
  const racket =
    /\b(?:BSL|ISL|HtDF|Racket)\b|(?:```|~~~)(?:rkt|scheme)\b|\((?:@htdf|check-expect)\s/i.test(
      source,
    );
  let prose: string[] = [];
  function flush() {
    const value = prose.join('\n').trim();
    if (value) blocks.push({ kind: 'prose', value });
    prose = [];
  }
  for (let i = 0; i < lines.length; i++) {
    // Ordering exercises include the letters in the supplied fragments.
    // Require consecutive labels and a Python control statement to avoid
    // treating ordinary lettered lists as code.
    if (/^A\. (?:for |while |if ).+:\s*$/.test(lines[i]) && /^B\. /.test(lines[i + 1] ?? '')) {
      flush();
      const code = [lines[i]];
      while (lines[i + 1]?.startsWith(String.fromCharCode(65 + code.length) + '. ')) {
        code.push(lines[++i]);
      }
      blocks.push({ kind: 'code', language: 'python', lines: code });
      continue;
    }
    const fence = lines[i].match(/^\s*(`{3,}|~{3,})\s*(\S*)/);
    if (fence) {
      flush();
      const code: string[] = [];
      while (++i < lines.length) {
        const marker = lines[i].trim();
        if (marker.startsWith(fence[1]) && [...marker].every((char) => char === marker[0])) break;
        code.push(lines[i].replace(/\t/g, '    '));
      }
      blocks.push({ kind: 'code', language: fence[2].toLowerCase(), lines: code });
      continue;
    }
    if (lines[i].includes('|') && lines[i + 1]?.includes('|')) {
      const separator = cells(lines[i + 1]);
      if (separator.every((cell) => /^:?-{3,}:?$/.test(cell))) {
        flush();
        const rows = [cells(lines[i])];
        i++;
        while (lines[i + 1]?.includes('|')) {
          const row = cells(lines[i + 1]);
          if (row.length === 1 && separator.length > 1) break;
          rows.push(row);
          i++;
        }
        if (rows.some((row) => row.length !== separator.length)) throw Error('无法识别题面表格。');
        blocks.push({ kind: 'table', rows });
        continue;
      }
    }
    const example = unfencedWordExample(lines, i, racket);
    if (example) {
      flush();
      if (!example.duplicate)
        blocks.push({
          kind: 'code',
          language: example.language,
          lines: lines.slice(i, example.end),
        });
      i = example.end - 1;
      continue;
    }
    const title = lines[i].match(markdownHeading)?.[1];
    if (!title) {
      prose.push(lines[i]);
      continue;
    }
    // Some imported headings are left empty when a copy of the starter
    // program is removed from the question and kept in the answer editor.
    if (starterHeading.test(title)) {
      let next = i + 1;
      while (next < lines.length && !lines[next].trim()) next++;
      if (next === lines.length || markdownHeading.test(lines[next])) continue;
    }
    // Keep headings that already have inline markup intact.
    prose.push(/[`*$\\]/.test(title) ? title : '**' + title + '**');
  }
  flush();
  return blocks;
}

// Currency signs from PDF imports must not absorb all the prose up to the
// next price or percentage. Keep delimited numbers and expressions intact.
function promptCurrency(text: string) {
  return text
    .replace(/\\[ \t]+\$(?=\d)/g, '\\$')
    .replace(
      /(?<![\\$])\$(?![ \t]+\d+\.(?:\s|$))[ \t]*(\d+(?:,\d{3})*(?:\.\d+)?)(?=[ \t]+[a-zA-Z]{2,}\b|[.,;:!?](?:\s|$))/g,
      (_, amount: string, offset: number, input: string) =>
        (/[a-zA-Z]/.test(input[offset - 1] ?? '') ? ' ' : '') + '\\$' + amount,
    );
}

function* wordProse(source: string) {
  const fragments = parseMathFragments(promptCurrency(source));
  for (const [index, part] of fragments.entries()) {
    if (part.type === 'math') {
      // An imported instruction can share delimiters with the following
      // piecewise definition. Keep the prose above the display.
      const lead = part.value.match(
        /^([A-Z][a-z]+(?: [a-z]+)+?)\s*(?=[a-z]\([a-z]\)\s*=\s*\\begin\{cases\})/,
      );
      if (lead) yield { type: 'text' as const, value: lead[1] };
      // Underlined spacers are printed response lines. Office Math otherwise
      // drops the phantom or places an accent above one blank character.
      const value = part.value
        .slice(lead?.[0].length ?? 0)
        .replaceAll('\u200b', '')
        .replace(
          /\\underline\{\\(?:hspace\{\d+(?:\.\d+)?(?:cm|em|mm|pt)\}|h?phantom\{[^{}]+\})\}/g,
          '\\text{\\_\\_\\_\\_\\_\\_}',
        );
      if (!value || /^(?:_{2,}|Let|if|for|[A-Za-z]{2,}(?: [a-z]+)+)$/.test(value))
        yield { type: 'text' as const, value };
      else yield { ...part, value };
      continue;
    }
    const before = fragments[index - 1];
    const after = fragments[index + 1];
    let text = part.value;
    if (before?.type === 'math' && before.delimiter === '$')
      text = text.replace(/^\$(?=\s|[.,;:!?]|$)/, '');
    if (before?.type === 'math' && !before.displayMode && /^[a-zA-Z]{2}/.test(text))
      text = ' ' + text;
    if (after?.type === 'math' && !after.displayMode && /[a-zA-Z]{2}$/.test(text)) text += ' ';
    text = text
      .replace(/\\\$[ \t]*(?=\d)/g, '$')
      .replace(/\\(?:emph|textit|textbf)\{([^{}\n*]+)\}/g, '**$1**')
      .replace(/\\(sin|cos|tan|ln|log)\b/g, '$1')
      .replace(/\\(?:quad|qquad)\b/g, '\u2003');
    // Some set-builder expressions were imported without delimiters and
    // use plain outer braces. Leave all ordinary lists and code alone.
    const sets = text
      .replace(
        /(?<!\\)\$([a-zA-Z]\s*=\s*[\da-zA-Z]+)([.。!?])$/,
        (_, expression: string, mark: string) => '$' + expression + '$' + mark,
      )
      .replace(
        /\b([A-Za-z])\s*=\s*\{((?:[^{}$\n]|\{[^{}$\n]*\})+)\}/g,
        (original, name: string, body: string) =>
          /\\(?:in|notin|mathbb|ldots|dots)\b/.test(body)
            ? '$' + name + '=\\{' + body + '\\}$'
            : original,
      );
    if (sets !== text) yield* parseMathFragments(sets);
    else if (text) yield { type: 'text' as const, value: text };
  }
}

// Repair imported LaTeX before parsing, but never turn literal program text into equations.
export function* wordPromptInline(source: string) {
  const value = repairProblemProseMath(source);
  let start = 0;
  for (const match of value.matchAll(/(`+)([^\n]*?)\1/g)) {
    yield* wordProse(value.slice(start, match.index));
    yield { type: 'code' as const, value: match[2] };
    start = match.index + match[0].length;
  }
  yield* wordProse(value.slice(start));
}

// An emphasized sentence can contain equations or code. Pair markers on
// the same line, treating each embedded object as one opaque character.
export function* styledPromptRuns(source: string) {
  const runs = [...wordPromptInline(source)];
  const plain = runs
    .map((run) =>
      run.type === 'text' ? run.value : run.type === 'math' && run.displayMode ? '\n' : '\uFFFC',
    )
    .join('');
  const markers = new Map<number, string>();
  const emphasis =
    /(?<![\\*\w])\*\*([^\n*]+)(?<!\s)\*\*(?![*\w])|(?<![\\*\p{L}\p{N}_])\*(?=\p{L})([^\n*]+?)\*(?![*\p{L}\p{N}_])/gu;
  for (const match of plain.matchAll(emphasis)) {
    const marker = match[1] ? '**' : '*';
    markers.set(match.index, marker);
    markers.set(match.index + match[0].length - marker.length, marker);
  }
  let offset = 0;
  let style = '';
  for (const run of runs) {
    if (run.type !== 'text') {
      yield { ...run, style };
      offset++;
      continue;
    }
    let start = 0;
    for (const match of run.value.matchAll(/\*+/g)) {
      const marker = markers.get(offset + match.index);
      if (!marker) continue;
      if (start < match.index) yield { ...run, value: run.value.slice(start, match.index), style };
      style = style ? '' : marker;
      start = match.index + marker.length;
    }
    if (start < run.value.length) yield { ...run, value: run.value.slice(start), style };
    offset += run.value.length;
  }
}
