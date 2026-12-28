import { selectionFromTrace, selectionValues, type SelectionExample } from './selection-sort';
import type { NativeTeachingEvidence } from '../../domain/teaching';

export interface TraceStep {
  state: string;
  note: string;
}

/** 每行 `式子、代码行或状态 | 一句说明`；按最后一个 “ | ” 切开，代码里偶尔的 | 不受影响。 */
export function parseTraceLines(lines: string[]): TraceStep[] {
  return lines
    .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').trimEnd())
    .filter((line) => line.trim())
    .map((line) => {
      const cut = line.lastIndexOf(' | ');
      if (cut < 0) return { state: line.trim(), note: '' };
      return { state: line.slice(0, cut).trim(), note: line.slice(cut + 3).trim() };
    });
}

export type CalloutKind = 'tip' | 'warning' | 'key';

type Segment =
  | { kind: 'markdown'; text: string }
  | { kind: 'steps'; lines: string[] }
  | { kind: 'trace'; title: string; lines: string[]; example?: SelectionExample | null }
  | { kind: 'selection'; example: SelectionExample }
  | { kind: 'quiz'; body: string }
  | { kind: 'activity'; body: string }
  | { kind: 'callout'; variant: CalloutKind; title: string; text: string }
  | { kind: 'code'; language: string; code: string };

const SPECIAL_FENCE = /^\s*```(steps|trace|tip|warning|key)\b[ \t]*(.*)$/;
const CODE_FENCE = /^\s*(`{3,}|~{3,})[ \t]*([^\s`]*)/;

/**
 * 把 ```steps / ```trace / ```tip / ```warning / ```key 和普通代码块切出来；流式输出时没闭合的块也照常画。
 * 代码块单独渲染，里面的 [^n]、$…$ 不会被当成引用或公式。
 */
export function splitSegments(text: string): Segment[] {
  const segments: Segment[] = [];
  let markdown: string[] = [];
  const flush = () => {
    if (markdown.join('').trim()) segments.push({ kind: 'markdown', text: markdown.join('\n') });
    markdown = [];
  };
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    // A proof may use a standalone <pre> to align nested hypotheses.
    // Treat only a complete, attribute-free block as plain text. Do not
    // swallow fenced code, in particular quiz/activities with hidden answers.
    if (/^[ \t]*<pre>[ \t]*$/i.test(lines[index])) {
      let end = index + 1;
      while (
        end < lines.length &&
        !CODE_FENCE.test(lines[end]) &&
        !/^[ \t]*<\/?pre>[ \t]*$/i.test(lines[end])
      )
        end++;
      if (end < lines.length && /^[ \t]*<\/pre>[ \t]*$/i.test(lines[end])) {
        flush();
        const code = lines.slice(index + 1, end).join('\n');
        if (code.trim()) segments.push({ kind: 'code', language: 'text', code });
        index = end;
        continue;
      }
    }
    const open = lines[index].match(SPECIAL_FENCE);
    const fence = open ? null : lines[index].match(CODE_FENCE);
    if (fence) {
      flush();
      const marker = fence[1];
      const closing = new RegExp(`^\\s*${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`);
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !closing.test(lines[index])) {
        body.push(lines[index]);
        index += 1;
      }
      const language = fence[2].toLowerCase();
      const code = body.join('\n');
      if (language === 'quiz' || language === 'activity') {
        // Never print partial quiz JSON (including solutions) as ordinary code.
        segments.push({ kind: language, body: code });
        continue;
      }
      const sort = language === 'selection-sort' || language === 'selection-sort-max';
      const values = sort && selectionValues(code);
      if (values) {
        segments.push({
          kind: 'selection',
          example: { values, order: language === 'selection-sort' ? 'min' : 'max' },
        });
      } else if (!sort || code.trim()) {
        segments.push({ kind: 'code', language: sort ? 'text' : fence[2], code });
      }
      continue;
    }
    if (!open) {
      markdown.push(lines[index]);
      continue;
    }
    flush();
    const body: string[] = [];
    index += 1;
    while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
      body.push(lines[index]);
      index += 1;
    }
    if (open[1] === 'steps') {
      segments.push({ kind: 'steps', lines: body.filter((line) => line.trim()) });
    } else if (open[1] === 'trace') {
      const title = open[2].trim();
      const example =
        index < lines.length && body.length <= 12
          ? selectionFromTrace(
              title,
              parseTraceLines(body).map((step) => step.state),
            )
          : null;
      segments.push({ kind: 'trace', title, lines: body, example });
    } else {
      segments.push({
        kind: 'callout',
        variant: open[1] as CalloutKind,
        title: open[2].trim(),
        text: body.join('\n'),
      });
    }
  }
  flush();
  return segments;
}

/** The server sends all candidates in citation order. Only display those actually cited. */
export function citedEvidence(text: string, evidence: NativeTeachingEvidence[]) {
  const citations = new Set<string>();
  for (const segment of text.includes('[^') ? splitSegments(text) : []) {
    if (
      segment.kind === 'selection' ||
      segment.kind === 'code' ||
      segment.kind === 'quiz' ||
      segment.kind === 'activity'
    )
      continue;
    const prose =
      segment.kind === 'trace'
        ? parseTraceLines(segment.lines)
            .map((step) => step.note)
            .join('\n')
        : segment.kind === 'steps'
          ? segment.lines.join('\n')
          : segment.text;
    for (const match of prose.matchAll(/\[\^(m?\d{1,2})\]/g)) citations.add(match[1]);
  }
  let note = 0;
  let memory = 0;
  return evidence.filter((item) => {
    if (item.sourceType === 'notebook') return citations.has(String(++note));
    if (item.sourceType === 'memory') return !!item.sourceId && citations.has('m' + ++memory);
    return true;
  });
}
