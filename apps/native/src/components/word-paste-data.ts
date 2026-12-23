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
// A Word selection includes separate header, footer and fallback renderings.
// Walk groups before decoding: even a single inline PNG can have nested
// picprop / blipuid groups and a second WMF rendition in nonshppict.
export function embeddedPictures(rtf: string) {
  const result: string[] = [];
  // Hex encoding doubles the payload. Word also includes alternate images
  // and equation previews, so bound decoded media separately.
  if (!rtf || rtf.length > maxBytes * 6 || /\\bin-?\d/i.test(rtf)) return result;
  const stack: number[] = [];
  let ignore = 0;
  let picture = 0;
  let head = '';
  let start = 0;
  let total = 0;
  for (const match of rtf.matchAll(/\\[{}\\]|[{}]/g)) {
    const pos = match.index;
    if (match[0] === '{') {
      if (stack.length >= 256) return [];
      stack.push(pos);
      if (ignore) continue;
      const group = rtf.slice(pos + 1, pos + 64);
      if (
        /^\s*(?:\\\*\s*)?\\(?:header[flr]?|footer[flr]?|nonshppict|shprslt|object|footnote|annotation|deleted)\b/i.test(
          group,
        )
      ) {
        ignore = stack.length;
      } else if (!picture && /^\\pict\b/i.test(group)) {
        picture = stack.length;
        start = pos + 6;
        head = '';
      }
      if (picture && stack.length === picture + 1) {
        if (pos - start > 65536 || head.length > 65536) return [];
        head += rtf.slice(start, pos) + ' ';
      }
    } else if (match[0] === '}') {
      if (!stack.length) return [];
      if (stack.length === ignore) ignore = 0;
      if (picture && stack.length === picture + 1) start = pos + 1;
      if (stack.length === picture) {
        picture = 0;
        const body = head + rtf.slice(start, pos);
        const mime = /\\pngblip\b/i.test(body) ? 'png' : /\\jpegblip\b/i.test(body) ? 'jpeg' : null;
        if (mime) {
          const signature = mime === 'png' ? /89504e47\s*0d0a1a0a/i : /ffd8ff/i;
          const offset = body.search(signature);
          if (offset < 0) return [];
          const hex = body.slice(offset).replace(/\s/g, '');
          if (hex.length % 2 || /[^a-f0-9]/i.test(hex)) return [];
          total += hex.length / 2;
          if (total > maxBytes || result.length >= 16) throw Error(useFile);
          let binary = '';
          for (let i = 0; i < hex.length; i += 16384) {
            const bytes = new Uint8Array(Math.min(8192, (hex.length - i) / 2));
            for (let j = 0; j < bytes.length; j++)
              bytes[j] = parseInt(hex.slice(i + 2 * j, i + 2 * j + 2), 16);
            binary += String.fromCharCode(...bytes);
          }
          result.push('data:image/' + mime + ';base64,' + btoa(binary));
        }
      }
      stack.pop();
    }
  }
  return stack.length ? [] : result;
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

export type PictureInline = Extract<Inline, { kind: 'image' }>;
export function restoreMath(
  fragment: Fragment,
  equations: readonly (string | PictureInline)[],
  token: string,
) {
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
        const value = equations[Number(m[1])];
        if (value === undefined) throw Error(useFile);
        parts.push(typeof value === 'string' ? { kind: 'math', omml: value } : value);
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
