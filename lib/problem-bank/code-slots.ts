import type { NotebookCodeSlot, NotebookProblemPublicCode } from './schema';
import { usesCs103 } from './cs103-python';

/**
 * 带空位的代码题：template 里 {{slot_id}} 以外的部分锁住，学生只填空位。
 * 作答仍以拼好的整段代码存进 answer.code，判分照常跑测试；
 * 需要空位时再从整段代码里按锁住的片段把每个空的内容取回来。
 */

type TemplateSegment =
  | { kind: 'text'; text: string }
  | { kind: 'slot'; slot: NotebookCodeSlot; indent: string };

export type CodeSlotTemplate = {
  template: string;
  slots: NotebookCodeSlot[];
  /// 从旧题的 starterCode 推出来时，空位里原本就有的内容
  initialValues: Record<string, string>;
  derived: boolean;
};

const SLOT_MARKER = /\{\{\s*([\w-]+)\s*\}\}/g;
const EMPTY_BLOCK = 'pass';

export function parseCodeTemplate(
  template: string,
  slots: NotebookCodeSlot[],
): TemplateSegment[] | null {
  const byId = new Map(slots.map((slot) => [slot.id, slot]));
  const source = template.trim();
  const segments: TemplateSegment[] = [];
  let last = 0;
  for (const match of source.matchAll(SLOT_MARKER)) {
    const slot = byId.get(match[1]) ?? { id: match[1], kind: 'expr' as const };
    let start = match.index;
    let indent = '';
    if (slot.kind === 'block') {
      const lineStart = source.lastIndexOf('\n', start - 1) + 1;
      const before = source.slice(lineStart, start);
      const lineEnd = source.indexOf('\n', start);
      const after = source.slice(start + match[0].length, lineEnd < 0 ? source.length : lineEnd);
      // 代码块空位必须独占一行，缩进跟着这一行走
      if (before.trim() || after.trim()) return null;
      indent = before;
      start = lineStart;
    }
    const text = source.slice(last, start);
    // 两个空位紧挨着就分不清各自的内容
    if (segments.length > 0 && !text) return null;
    if (text) segments.push({ kind: 'text', text });
    segments.push({ kind: 'slot', slot, indent });
    last = match.index + match[0].length;
    if (slot.kind === 'block') {
      const lineEnd = source.indexOf('\n', last);
      last = lineEnd < 0 ? source.length : lineEnd;
    }
  }
  if (last < source.length) segments.push({ kind: 'text', text: source.slice(last) });
  return segments.some((segment) => segment.kind === 'slot') ? segments : null;
}

function renderSlot(segment: Extract<TemplateSegment, { kind: 'slot' }>, value: string): string {
  if (segment.slot.kind === 'block') {
    const lines = value.replace(/\s+$/, '').split('\n');
    // 学生常常连函数体的缩进一起打进来，去掉共同的缩进，否则会多缩一层
    const common = Math.min(
      ...lines.filter((line) => line.trim()).map((line) => line.match(/^[ \t]*/)![0].length),
    );
    if (Number.isFinite(common) && common > 0) {
      for (let i = 0; i < lines.length; i += 1) lines[i] = lines[i].slice(common);
    }
    const body = lines.some((line) => line.trim()) ? lines : [EMPTY_BLOCK];
    return body.map((line) => (line.trim() ? `${segment.indent}${line}` : '')).join('\n');
  }
  // 行内空位和单行空位都不能换行
  return value.replace(/\r?\n/g, ' ');
}

export function assembleCodeFromSlots(
  template: string,
  slots: NotebookCodeSlot[],
  values: Record<string, string>,
): string {
  const segments = parseCodeTemplate(template, slots);
  if (!segments) return template;
  return segments
    .map((segment) =>
      segment.kind === 'text' ? segment.text : renderSlot(segment, values[segment.slot.id] ?? ''),
    )
    .join('');
}

/** 从整段代码取回每个空位的内容；锁住的部分被改过就返回 null。 */
export function extractSlotValues(
  template: string,
  slots: NotebookCodeSlot[],
  code: string,
): Record<string, string> | null {
  const segments = parseCodeTemplate(template, slots);
  return segments && readSlots(segments, code.trim(), false);
}

// A partially filled last line may end in fixed whitespace ("assert ").
// Keep it when reopening drafts without changing submission validation.
export function restoreSlotDraft(
  { template, slots, initialValues }: CodeSlotTemplate,
  code: string,
  saved?: Record<string, string>,
) {
  const segments = parseCodeTemplate(template, slots);
  if (!segments) return initialValues;
  if (saved && assembleCodeFromSlots(template, slots, saved) === code) return saved;
  return readSlots(segments, code, true) ?? readSlots(segments, code.trim(), true) ?? initialValues;
}

// A delimiter inside a call, type annotation or quoted filename belongs to the
// current answer. Keep the old split as a fallback for unfinished expressions.
function draftSeparator(source: string, pos: number, separator: string) {
  const first = source.indexOf(separator, pos);
  if (first < 0 || separator.includes('\n')) return first;
  let quote = '';
  let depth = 0;
  for (let i = pos; i < source.length && source[i] !== '\n'; i++) {
    const ch = source[i];
    if (!quote && !depth && source.startsWith(separator, i)) return i;
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
  }
  return first;
}

function readSlots(segments: TemplateSegment[], source: string, draft: boolean) {
  const values: Record<string, string> = {};
  let pos = 0;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (segment.kind === 'text') {
      if (!source.startsWith(segment.text, pos)) return null;
      pos += segment.text.length;
      continue;
    }
    const next = segments[index + 1];
    let end = source.length;
    if (next?.kind === 'text') {
      const isLast = index + 1 === segments.length - 1;
      end = isLast
        ? source.endsWith(next.text) && source.length - next.text.length >= pos
          ? source.length - next.text.length
          : -1
        : draft
          ? draftSeparator(source, pos, next.text)
          : source.indexOf(next.text, pos);
      if (end < 0) return null;
      const following = segments[index + 2];
      // A following, less-indented block starts at the dedent, not at the
      // first newline of a multiline answer.
      if (
        draft &&
        next.text === '\n' &&
        segment.slot.kind === 'block' &&
        following?.kind === 'slot' &&
        following.slot.kind === 'block' &&
        following.indent.length < segment.indent.length
      ) {
        while (source.startsWith(segment.indent, end + 1) || source[end + 1] === '\n') {
          const line = source.indexOf('\n', end + 1);
          if (line < 0) break;
          end = line;
        }
      }
    }
    const raw = source.slice(pos, end);
    if (draft && segment.slot.kind !== 'block' && /[\r\n]/.test(raw)) return null;
    if (segment.slot.kind === 'block') {
      const dedented = raw
        .split('\n')
        .map((line) =>
          line.startsWith(segment.indent) ? line.slice(segment.indent.length) : line.trimStart(),
        )
        .join('\n');
      values[segment.slot.id] = dedented.trim() === EMPTY_BLOCK ? '' : dedented.replace(/\s+$/, '');
    } else {
      values[segment.slot.id] = raw;
    }
    pos = end;
  }
  return draft && pos !== source.length ? null : values;
}

/**
 * 旧的 docstring 代码题：只有一个顶层函数、函数头 + docstring 后面是函数体时，
 * 把函数体当成一个代码块空位。其它形状（多个函数、class）返回 null，照旧整段可改。
 */
export function deriveTemplateFromStarter(
  starterCode: string | undefined,
): CodeSlotTemplate | null {
  const source = (starterCode ?? '').replace(/\r\n/g, '\n').trim();
  if (!source) return null;
  // UBC CPSC 103 (cs103) answers are whole design-recipe files: the student comments out
  // the stub, adds a template and tests, so nothing outside the body is locked.
  if (usesCs103(source)) return null;
  const lines = source.split('\n');
  const topLevel = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /^(def|class|async def)\s/.test(line));
  if (topLevel.length !== 1 || !topLevel[0].line.startsWith('def ')) return null;
  const defIndex = topLevel[0].index;
  // 函数头可能跨行，找到以冒号结尾的那一行
  let headerEnd = defIndex;
  while (headerEnd < lines.length && !/\)\s*(->[^:]*)?:\s*(#.*)?$/.test(lines[headerEnd])) {
    headerEnd += 1;
  }
  if (headerEnd >= lines.length) return null;
  let cursor = headerEnd + 1;
  while (cursor < lines.length && !lines[cursor].trim()) cursor += 1;
  const docLine = lines[cursor] ?? '';
  const quote = docLine.trim().match(/^[rRuU]?("""|''')/)?.[1];
  if (!quote) return null;
  const indent = docLine.match(/^\s*/)?.[0] ?? '';
  if (!indent) return null;
  let docEnd = cursor;
  const opened = docLine.trim().replace(/^[rRuU]?("""|''')/, '');
  if (!opened.includes(quote)) {
    docEnd += 1;
    while (docEnd < lines.length && !lines[docEnd].includes(quote)) docEnd += 1;
    if (docEnd >= lines.length) return null;
  }
  let bodyEnd = docEnd + 1;
  while (bodyEnd < lines.length && (!lines[bodyEnd].trim() || /^\s/.test(lines[bodyEnd]))) {
    bodyEnd += 1;
  }
  const body = lines
    .slice(docEnd + 1, bodyEnd)
    .map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line.trim()))
    .join('\n')
    .trim();
  const initial =
    /^(pass|\.\.\.)?$/.test(body) ||
    body.split('\n').every((line) => !line.trim() || /^(#|pass$|\.\.\.$)/.test(line.trim()))
      ? ''
      : body;
  const before = lines.slice(0, docEnd + 1).join('\n');
  const after = lines.slice(bodyEnd).join('\n').trim();
  const template = `${before}\n${indent}{{body}}${after ? `\n\n\n${after}` : ''}`;
  return {
    template,
    slots: [{ id: 'body', kind: 'block' }],
    initialValues: { body: initial },
    derived: true,
  };
}

/** 这道代码题的空位：老师写了 template 用 template，否则尝试从 starterCode 推。 */
export function codeSlotTemplateFor(
  content: Pick<NotebookProblemPublicCode, 'template' | 'slots' | 'starterCode'>,
): CodeSlotTemplate | null {
  if (content.template?.trim() && content.slots?.length) {
    if (!parseCodeTemplate(content.template, content.slots)) return null;
    return {
      template: content.template.trim(),
      slots: content.slots,
      initialValues: {},
      derived: false,
    };
  }
  return deriveTemplateFromStarter(content.starterCode);
}

/** Preserve an existing body when a keyboard exercise removes its old sample_run harness. */
export function migrateScriptedInputDraft(
  code: string,
  content: Pick<NotebookProblemPublicCode, 'starterCode' | 'functionSignature'>,
): string {
  const { functionSignature } = content;
  if (
    !functionSignature ||
    !code.startsWith('from unittest.mock import patch') ||
    !code.includes('def sample_run(')
  )
    return code;
  const current = deriveTemplateFromStarter(content.starterCode);
  if (!current) return code;
  const { template, slots } = current;
  const start = code.indexOf('\n' + functionSignature);
  if (start < 0 || !template.startsWith(functionSignature)) return code;
  const previous = deriveTemplateFromStarter(code.slice(start + 1));
  if (!previous) return code;
  const values = extractSlotValues(previous.template, previous.slots, code.slice(start + 1));
  return values ? assembleCodeFromSlots(template, slots, values) : code;
}

/** 新开一道题时编辑器里的初始代码。 */
export function initialCodeForSlots(slotTemplate: CodeSlotTemplate): string {
  return assembleCodeFromSlots(
    slotTemplate.template,
    slotTemplate.slots,
    slotTemplate.initialValues,
  );
}

/** 作答还没动过时编辑器里的代码：有空位用空位版本，否则就是 starterCode。 */
export function defaultCodeAnswerFor(
  content: Pick<NotebookProblemPublicCode, 'template' | 'slots' | 'starterCode'> | null | undefined,
): string {
  if (!content) return '';
  const slotTemplate = codeSlotTemplateFor(content);
  return slotTemplate ? initialCodeForSlots(slotTemplate) : (content.starterCode ?? '');
}

/** A single source document, with editable ranges between the supplied fragments. */
export type EditableCodeDocument = {
  text: string;
  ranges: Array<{ id: string; start: number; end: number; multiline: boolean }>;
};

export function editableCodeDocument(
  template: CodeSlotTemplate,
  values: Record<string, string>,
): EditableCodeDocument {
  let text = '';
  const ranges: EditableCodeDocument['ranges'] = [];
  for (const segment of parseCodeTemplate(template.template, template.slots) ?? []) {
    if (segment.kind === 'text') {
      text += segment.text;
      continue;
    }
    const start = text.length;
    const value = values[segment.slot.id] ?? '';
    text +=
      segment.slot.kind === 'block'
        ? segment.indent + value.split('\n').join(`\n${segment.indent}`)
        : value;
    ranges.push({
      id: segment.slot.id,
      start,
      end: text.length,
      multiline: segment.slot.kind === 'block',
    });
  }
  return { text, ranges };
}

/** Reject an edit that touches any supplied code, including cross-boundary deletion. */
export function editCodeDocument(
  document: EditableCodeDocument,
  text: string,
  caretAfterEdit?: number,
): EditableCodeDocument | null {
  const before = document.text;
  if (before === text) return document;
  let oldEnd = before.length;
  let newEnd = text.length;
  // A newline plus indentation can be identical to the start of the locked footer.
  // Anchor the diff at the caret so identical characters stay on the side actually edited.
  const endBeforeEdit = (caretAfterEdit ?? text.length) - (text.length - before.length);
  const anchored =
    caretAfterEdit !== undefined &&
    endBeforeEdit >= 0 &&
    before.slice(endBeforeEdit) === text.slice(caretAfterEdit);
  if (anchored) {
    oldEnd = endBeforeEdit;
    newEnd = caretAfterEdit;
  }
  let start = 0;
  while (start < oldEnd && start < newEnd && before[start] === text[start]) start++;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === text[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  const range = document.ranges.find((item) => start >= item.start && oldEnd <= item.end);
  if (!range || (!range.multiline && /[\r\n]/.test(text.slice(start, newEnd)))) return null;
  const delta = text.length - before.length;
  return {
    text,
    ranges: document.ranges.map((item) =>
      item === range
        ? { ...item, end: item.end + delta }
        : item.start >= range.end
          ? { ...item, start: item.start + delta, end: item.end + delta }
          : item,
    ),
  };
}
