import type { Fragment } from './word-paste-data';

type Paragraph = Extract<Fragment['blocks'][number], { kind: 'paragraph' | 'heading' }>;

function points(length: string) {
  const match = /^(-?[\d.]+)(pt|px|cm|mm|in)$/.exec(length);
  if (!match) return;
  const factor: Record<string, number> = { pt: 1, px: 0.75, cm: 72 / 2.54, mm: 72 / 25.4, in: 72 };
  const value = Number(match[1]) * factor[match[2]];
  return Number.isFinite(value) && Math.abs(value) <= 1584 ? value : undefined;
}
function rgb(color: string) {
  const m = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color);
  return m
    ?.slice(1)
    .map((v) => Number(v).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}
export function paragraphXml(p: HTMLElement, heading: number) {
  const s = p.style;
  const wrapper = p.parentElement?.closest<HTMLElement>('div[style*="para-border-div" i]')?.style;
  const shade = rgb(s.backgroundColor) || rgb(wrapper?.backgroundColor ?? '');
  const border = wrapper ?? s;
  const width = points(border.borderLeftWidth);
  const color = rgb(border.borderLeftColor);
  const tags: string[] = [];
  if (heading || s.pageBreakAfter === 'avoid') tags.push('<w:keepNext/><w:keepLines/>');
  if (s.pageBreakBefore === 'always' || s.breakBefore === 'page') tags.push('<w:pageBreakBefore/>');
  if (width && width > 0 && color && border.borderLeftStyle === 'solid')
    tags.push(
      '<w:pBdr><w:left w:val="single" w:sz="' +
        Math.min(96, Math.round(width * 8)) +
        '" w:space="0" w:color="' +
        color +
        '"/></w:pBdr>',
    );
  if (shade) tags.push('<w:shd w:val="clear" w:fill="' + shade + '"/>');
  const before = Math.max(0, Math.round((points(s.marginTop) ?? 0) * 20));
  const after = Math.max(0, Math.round((points(s.marginBottom) ?? 0) * 20));
  const height = points(s.lineHeight);
  const ratio = /^[\d.]+%?$/.test(s.lineHeight)
    ? parseFloat(s.lineHeight) / (s.lineHeight.endsWith('%') ? 100 : 1)
    : 1;
  const line = height
    ? Math.round(height * 20)
    : Math.round(Math.max(0.1, Math.min(10, ratio)) * 240);
  tags.push(
    '<w:spacing w:before="' +
      before +
      '" w:after="' +
      after +
      '" w:line="' +
      line +
      '" w:lineRule="' +
      (height ? 'atLeast' : 'auto') +
      '"/>',
  );
  const indent = Math.round((points(s.textIndent) ?? 0) * 20);
  const left = Math.round((points(s.marginLeft) ?? 0) * 20);
  const right = Math.round((points(s.marginRight) ?? 0) * 20);
  if (left || right || indent)
    tags.push(
      '<w:ind w:left="' +
        left +
        '" w:right="' +
        right +
        '" w:' +
        (indent < 0 ? 'hanging' : 'firstLine') +
        '="' +
        Math.abs(indent) +
        '"/>',
    );
  const align = s.textAlign || p.getAttribute('align') || '';
  if (/^(left|right|center|justify)$/.test(align))
    tags.push('<w:jc w:val="' + (align === 'justify' ? 'both' : align) + '"/>');
  if (heading) tags.push('<w:outlineLvl w:val="' + (heading - 1) + '"/>');
  // The paragraph mark controls the entire height of a blank Word line.
  const mark = p.lastElementChild?.closest('span')?.style;
  const face = (mark?.fontFamily || s.fontFamily || '').split(',')[0].replace(/["']/g, '').trim();
  const size = points(mark?.fontSize || s.fontSize);
  if (size && size > 0) {
    const fonts = /^[\p{L}\p{N} ._-]{1,64}$/u.test(face)
      ? '<w:rFonts w:ascii="' + face + '" w:hAnsi="' + face + '"/>'
      : '';
    tags.push('<w:rPr>' + fonts + '<w:sz w:val="' + Math.round(size * 2) + '"/></w:rPr>');
  }
  return '<w:pPr>' + tags.join('') + '</w:pPr>';
}

const paragraphs = 'p,h1,h2,h3,h4,h5,h6';

// Word can put a manual break in a standalone span between two paragraphs.
// Attach it to the following block before the HTML importer drops that span.
function normalizePageBreaks(body: DocumentFragment) {
  for (const br of body.querySelectorAll<HTMLBRElement>('br[style]')) {
    if (br.style.pageBreakBefore !== 'always' && br.style.breakBefore !== 'page') continue;
    const p = br.closest<HTMLElement>(paragraphs);
    if (p) {
      const tail = body.ownerDocument.createRange();
      tail.selectNodeContents(p);
      tail.setStartAfter(br);
      const after = tail.extractContents();
      br.remove();
      if (!p.textContent.trim() && !p.querySelector('img,br')) {
        p.replaceChildren(after);
        p.style.pageBreakBefore = 'always';
      } else {
        const split = body.ownerDocument.createElement('p');
        split.style.cssText = p.style.cssText;
        split.style.pageBreakBefore = 'always';
        split.append(after);
        p.after(split);
      }
      continue;
    }
    let wrapper: HTMLElement = br;
    while (
      wrapper.parentElement?.matches('span,b,i,font') &&
      !wrapper.parentElement.textContent.trim() &&
      wrapper.parentElement.children.length === 1
    )
      wrapper = wrapper.parentElement;
    const next = wrapper.nextElementSibling;
    if (next?.matches(paragraphs)) {
      (next as HTMLElement).style.pageBreakBefore = 'always';
      wrapper.remove();
    } else {
      const blank = body.ownerDocument.createElement('p');
      blank.style.pageBreakBefore = 'always';
      wrapper.replaceWith(blank);
    }
  }
}

// A Word paragraph can be empty or consist solely of a field. Use transient
// markers rather than matching by text or ordinal after the HTML conversion.
export function prepareOfficeParagraphs(body: DocumentFragment, token: string) {
  const entries: string[] = [];
  const prefix = token + 'P';
  const doc = body.ownerDocument;
  normalizePageBreaks(body);
  for (const p of body.querySelectorAll<HTMLElement>(paragraphs)) {
    if (!p.style.cssText || p.querySelector('table,img,object')) continue;
    const heading = /^h[1-6]$/.test(p.localName) ? Number(p.localName[1]) : 0;
    const listLabel = p.querySelector<HTMLElement>(
      'span[style*="mso-list:Ignore" i],span[style*="mso-list: Ignore" i]',
    );
    if (listLabel) {
      const label = listLabel.textContent.trim();
      listLabel.removeAttribute('style');
      listLabel.textContent = label + '\u2002';
    }
    const marker = prefix + entries.length + 'Z';
    entries.push(paragraphXml(p, heading));
    const paragraph = doc.createElement('p');
    const span = doc.createElement('span');
    for (const prop of [
      'font-size',
      'font-family',
      'font-weight',
      'font-style',
      'color',
      'text-decoration-line',
    ]) {
      const value = p.style.getPropertyValue(prop);
      if (value) span.style.setProperty(prop, value);
    }
    if (span.style.textDecorationLine) span.style.textDecoration = span.style.textDecorationLine;
    if (p.textContent.trim() || p.querySelector('br')) span.append(...p.childNodes);
    else if (p.nextElementSibling?.localName === 'table') span.textContent = '\u00a0';
    paragraph.append(marker, span);
    p.replaceWith(paragraph);
  }
  return (fragment: Fragment) => applyOfficeParagraphs(fragment, prefix, entries);
}

export function applyOfficeParagraphs(
  fragment: Fragment,
  prefix: string,
  entries: readonly string[],
) {
  const marker = new RegExp(prefix + '(\\d+)Z');
  function apply(block: Paragraph) {
    const match = marker.exec(block.runs.map((r) => r.text).join(''));
    if (!match) return;
    const id = Number(match[1]);
    block.pPrXml = entries[id];
    block.complete = true;
    block.runs = block.runs
      .map((r) => ({ ...r, text: r.text.replace(marker, '') }))
      .filter((r) => r.text);
    if (block.inlines)
      block.inlines = block.inlines
        .map((i) => (i.kind === 'text' ? { ...i, text: i.text.replace(marker, '') } : i))
        .filter((i) => i.kind !== 'text' || i.text);
  }
  for (const b of fragment.blocks) {
    if (b.kind === 'table')
      for (const r of b.rows) for (const c of r.cells) c.blocks.forEach(apply);
    else if (b.kind !== 'horizontalRule') apply(b);
  }
  if (entries.length && JSON.stringify(fragment.blocks).includes(prefix))
    throw Error('段落格式转换失败');
}
