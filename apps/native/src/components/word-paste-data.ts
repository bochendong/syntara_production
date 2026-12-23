import type { SuperDocInstance } from '@superdoc/react';
export type Doc = NonNullable<NonNullable<SuperDocInstance['activeEditor']>['doc']>;
export type Fragment = NonNullable<Parameters<Doc['clipboard']['insert']>[0]['fragment']>;
export const useFile = '剪贴板未提供完整内容。请右键选择「选择性粘贴」打开原文件或仅保留文本。';
export const maxBytes = 10 * 1024 * 1024;

// Capture synchronously. Browsers invalidate clipboard DataTransfer after the event.
export function capturePaste(data: DataTransfer, images: File[]) {
  const html = data.getData('text/html') || data.getData('application/mathml+xml');
  const text = data.getData('text/plain');
  const rtf = data.getData('text/rtf') || data.getData('application/rtf');
  return { html, text, rtf, images };
}
export type Source = ReturnType<typeof capturePaste>;

export function isNativeFragment(types: readonly string[]) {
  return types.some((type) => /^application\/x-superdoc-(v2-fragment|slice)/.test(type));
}

// Word's HTML often contains file:///... links. Only use accompanying bytes,
// never access a local path or fetch a URL from a pasted document.
export function embeddedPictures(rtf: string) {
  const result: string[] = [];
  if (rtf.length > maxBytes * 2 || /\\bin\d/.test(rtf)) return result;
  for (const match of rtf.matchAll(/\{\\pict\b((?:[^{}]|\{[^{}]*\})*)\}/gi)) {
    const body = match[1].replace(/\{[^{}]*\}/g, ' ');
    const mime = /\\pngblip\b/i.test(body) ? 'png' : /\\jpegblip\b/i.test(body) ? 'jpeg' : null;
    if (!mime) continue;
    const magic = mime === 'png' ? '89504e470d0a1a0a' : 'ffd8ff';
    const data = body.replace(/\s/g, '');
    const start = data.toLowerCase().indexOf(magic);
    if (start < 0) continue;
    const hex = data.slice(start);
    if (hex.length % 2 || /[^a-f0-9]/i.test(hex)) continue;
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    result.push('data:image/' + mime + ';base64,' + btoa(binary));
    if (result.length > 16) throw Error(useFile);
  }
  return result;
}
// Resolve the whole rectangle before clearing a single cell. A merged or
// oversized source must never be silently tiled over a smaller destination.
export function cellPayloads(fragment: Fragment, rows: number, cols: number) {
  const [first] = fragment.blocks;
  if (first?.kind === 'table') {
    if (
      fragment.blocks.length !== 1 ||
      first.rows.length !== rows ||
      first.rows.some(
        (row) =>
          row.cells.length !== cols || row.cells.some((c) => c.vMerge || (c.gridSpan ?? 1) > 1),
      )
    )
      return;
    return first.rows.map((row) => row.cells.map((cell) => cell.blocks));
  }
  if (fragment.blocks.some((b) => b.kind === 'table')) return;
  return [[fragment.blocks]];
}

type Block = Fragment['blocks'][number];
type Paragraph = Extract<Block, { kind: 'paragraph' }>;
type Inline = NonNullable<Paragraph['inlines']>[number];

function paragraphs(blocks: readonly Block[]) {
  return blocks.flatMap((b) =>
    b.kind === 'table'
      ? b.rows.flatMap((row) => row.cells.flatMap((cell) => cell.blocks))
      : b.kind === 'horizontalRule'
        ? []
        : [b],
  );
}

export function restoreMath(fragment: Fragment, equations: readonly string[], token: string) {
  if (!equations.length) return fragment;
  const match = new RegExp(token + '(\\d+)Z', 'g');
  let inserted = 0;
  const separator = new RegExp(token + '[0-9]+Z');
  for (const p of paragraphs(fragment.blocks)) {
    if (!p.inlines) continue;
    p.inlines = p.inlines.flatMap((entry): Inline[] => {
      if (entry.kind !== 'text' || !entry.text.includes(token)) return [entry];
      const parts: Inline[] = [];
      let at = 0;
      for (const m of entry.text.matchAll(match)) {
        if (m.index > at) parts.push({ ...entry, text: entry.text.slice(at, m.index) });
        parts.push({ kind: 'math', omml: equations[Number(m[1])] });
        inserted++;
        at = m.index + m[0].length;
      }
      if (at < entry.text.length) parts.push({ ...entry, text: entry.text.slice(at) });
      return parts;
    });
    // The kernel checks runs against the text leaves one by one. A math
    // placeholder inside a single run creates two separate text leaves.
    p.runs = p.runs.flatMap((run) =>
      run.text
        .split(separator)
        .filter(Boolean)
        .map((text) => ({ ...run, text })),
    );
  }
  if (inserted !== equations.length) throw Error(useFile);
  return { ...fragment, version: 'v2.2' };
}

// Word's plain-text flavor linearizes fractions and scripts. Restrict
// normalization to whitespace and the extra grouping characters it inserts.
export function matchesWordBody(plain: string, body: string) {
  const normalize = (s: string) => s.replaceAll('−', '-').replace(/\s+/gu, '');
  const a = normalize(plain),
    b = normalize(body);
  if (!b || a.length < b.length || a.length > b.length + Math.min(512, Math.ceil(b.length / 8)))
    return false;
  let pos = 0;
  for (const char of a) {
    if (b.startsWith(char, pos)) pos += char.length;
    else if (!'()/^_'.includes(char)) return false;
  }
  return pos === b.length;
}

// Word sends native equations followed by an !msEquation picture (often
// an inaccessible .emz). Only discard that alternative after retaining OMML.
export function wordMarkup(html: string) {
  return (
    html
      .replace(
        /<!--\[if ([^\]]+)\]>([\s\S]*?)<!\[endif\]-->/gi,
        (_, condition: string, part: string) =>
          /<m:oMath\b|<v:(?:textbox|imagedata)\b/i.test(part) ||
          /!supportLists|!vml/i.test(condition)
            ? part
            : '',
      )
      .replace(
        /(<\/m:oMath(?:Para)?>)\s*(?:<!--)?<!?\[if !msEquation\]>(?:[\s\S]*?)<!\[endif\](?:--)?\s*>/gi,
        '$1',
      )
      // The !mso table inside a textbox is a display wrapper, not a nested table.
      .replace(/<v:textbox\b[^>]*>[\s\S]*?<\/v:textbox>/gi, (box) =>
        box.replace(/<!\[if !mso\]>[\s\S]*?<!\[endif\]>/gi, ''),
      )
  );
}

// Office HTML wraps math runs in HTML font spans and can put their text
// directly in m:r. Preserve the run properties and real structured OMML.
export function officeMathRuns(xml: string) {
  return (
    xml
      .replace(/<\/?(?:span|i|b|u|font|em|strong)\b[^>]*>/gi, '')
      .replace(/&nbsp;/gi, '&#160;')
      // Word's HTML exporter may append lit after scr/sty. Native OMML
      // requires lit first, even when the run is only a literal space.
      .replace(
        /(<m:rPr\b[^>]*>)(\s*(?:<m:(?:scr|sty)\b[^>]*\/>\s*)+)(<m:lit\b[^>]*\/>)/gi,
        '$1$3$2',
      )
      .replace(/(<m:r(?:\s[^>]*)?>)([\s\S]*?)<\/m:r>/gi, (_, start: string, body: string) => {
        const parts = /^(\s*<m:rPr\b[^>]*>[\s\S]*?<\/m:rPr>)?([^<]+)$/i.exec(body);
        if (!parts) return start + body + '</m:r>';
        return start + (parts[1] ?? '') + '<m:t>' + parts[2] + '</m:t></m:r>';
      })
  );
}
