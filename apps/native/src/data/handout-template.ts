import { wordFont as handoutFont } from './word-defaults';
import type JSZip from 'jszip';
import { formatEquationRuns } from '../components/word-equation-edit';
import {
  bodyLine,
  codeLine,
  handoutPage,
  handoutRole,
  planHandout,
  type Block,
} from './handout-layout';
import type { ImportedParagraph } from './handout-pdf';
import type { officeXmlReader } from './office';
import { MAX_CHAT_FILE_BYTES } from './chat-files';

const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const main = 'word/document.xml';
const blue = '0872B8';
const gold = 'FFBD00';
const monoFont =
  /^(?:menlo|monaco|consolas|courier(?: new)?|source code pro|jetbrains mono|sfmono-regular)$/i;
export function child(node: Element | undefined, name: string) {
  return (
    node && Array.from(node.children).find((el) => el.namespaceURI === ns && el.localName === name)
  );
}
function value(node: Element | undefined, name: string) {
  return child(node, name)?.getAttributeNS(ns, 'val') ?? '';
}

// Keep Word's property ordering and replace only the attributes controlled by
// the template. Leave links, numbering, bookmarks, math and drawings in place.
const paragraphOrder =
  'pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange'.split(
    ' ',
  );
const runOrder =
  'rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath rPrChange'.split(
    ' ',
  );

const sectionOrder =
  'headerReference footerReference footnotePr endnotePr type pgSz pgMar paperSrc pgBorders lnNumType pgNumType cols formProt vAlign noEndnote titlePg textDirection bidi rtlGutter docGrid printerSettings sectPrChange'.split(
    ' ',
  );
export function property(
  parent: Element,
  name: string,
  attrs: Record<string, string | number> = {},
) {
  const node = parent.ownerDocument.createElementNS(ns, 'w:' + name);
  for (const [k, v] of Object.entries(attrs)) node.setAttributeNS(ns, 'w:' + k, String(v));
  const old = child(parent, name);
  if (old) old.replaceWith(node);
  else {
    const order =
      parent.localName === 'sectPr'
        ? sectionOrder
        : parent.localName === 'pPr'
          ? paragraphOrder
          : runOrder;
    const before = Array.from(parent.children).find(
      (el) => order.indexOf(el.localName) > order.indexOf(name),
    );
    parent.insertBefore(node, before ?? null);
  }
  return node;
}
export function props(node: Element) {
  const name = node.localName + 'Pr';
  const existing = child(node, name);
  if (existing) return existing;
  const pr = node.ownerDocument.createElementNS(ns, 'w:' + name);
  node.prepend(pr);
  return pr;
}

// 小四 is 12 pt. Word stores run sizes in half points, including Office Math.
const handoutPoints = 12;
function handoutSize(rp: Element) {
  for (const key of ['sz', 'szCs']) property(rp, key, { val: handoutPoints * 2 });
}
function font(rp: Element, face = handoutFont) {
  property(rp, 'rFonts', { ascii: face, hAnsi: face, eastAsia: handoutFont, cs: handoutFont });
  handoutSize(rp);
}
export function sizeHandoutRuns(root: Element) {
  for (const run of Array.from(root.getElementsByTagNameNS(ns, 'r'))) {
    if (child(run, 't') || child(run, 'sym')) handoutSize(props(run));
  }
  formatEquationRuns(root, { size: handoutPoints });
}

function normalStyle(styles: XMLDocument, light: boolean) {
  const names = new Map<string, string>();
  for (const style of styles.getElementsByTagNameNS(ns, 'style')) {
    const id = style.getAttributeNS(ns, 'styleId');
    if (!id) continue;
    names.set(id, value(style, 'name'));
    if (light) continue;
    if (
      id !== 'Normal' &&
      !(
        style.getAttributeNS(ns, 'type') === 'paragraph' &&
        style.getAttributeNS(ns, 'default') === '1'
      )
    )
      continue;
    let pr = child(style, 'pPr');
    if (!pr) {
      pr = styles.createElementNS(ns, 'w:pPr');
      style.insertBefore(pr, child(style, 'rPr') ?? null);
    }
    property(pr, 'spacing', { before: 0, after: 0, line: bodyLine, lineRule: 'atLeast' });
    let rp = child(style, 'rPr');
    if (!rp) {
      rp = styles.createElementNS(ns, 'w:rPr');
      style.append(rp);
    }
    font(rp);
  }
  return names;
}
function wordRuns(p: Element) {
  return Array.from(p.getElementsByTagNameNS(ns, 'r')).filter(
    (r) => child(r, 't') && r.closest('p') === p,
  );
}
function face(run: Element) {
  const fonts = child(child(run, 'rPr'), 'rFonts');
  return fonts?.getAttributeNS(ns, 'ascii') || fonts?.getAttributeNS(ns, 'hAnsi') || '';
}
const mathNs = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const modifiers = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺ᶜ∗₀₁₂₃₄₅₆₇₈₉';
const plain = '0123456789+c∗0123456789';

// Only generated single-run PDF paragraphs go through this path. Existing
// Word equations retain their full original OMML, including nested fractions.
function writeDisplay(p: Element, text: string, prefix = '') {
  const original = child(p, 'r');
  if (!original) return;
  const math = (name: string) => p.ownerDocument.createElementNS(mathNs, 'm:' + name);
  const equation = math('oMath');
  const run = (token: string) => {
    const r = math('r'),
      style = math('rPr'),
      kind = math('sty');
    kind.setAttributeNS(mathNs, 'm:val', /^[a-zα-ω]$/i.test(token) ? 'i' : 'p');
    style.append(/\s/.test(token) ? math('nor') : kind);
    const rp = p.ownerDocument.createElementNS(ns, 'w:rPr');
    font(rp, 'Cambria Math');
    const t = math('t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = token === '\\' ? '∖' : token;
    r.append(style, rp, t);
    return r;
  };
  const tokens =
    text
      .slice(prefix.length)
      .match(/\s+(?:and|or|for some)\s+|\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹⁺ᶜ∗]+|[₀₁₂₃₄₅₆₇₈₉]+|\S/gu) ?? [];
  for (const token of tokens) {
    const index = modifiers.indexOf(token[0]);
    const base = equation.lastElementChild;
    if (index < 0 || !base || (token === '∗' && !/[ℤℕℚℝℂ]/.test(base.textContent ?? ''))) {
      equation.append(run(token));
      continue;
    }
    const script = math(index < 13 ? 'sSup' : 'sSub');
    const e = math('e'),
      power = math(index < 13 ? 'sup' : 'sub');
    e.append(base);
    power.append(run(Array.from(token, (c) => plain[modifiers.indexOf(c)]).join('')));
    script.append(e, power);
    equation.append(script);
  }
  if (prefix) {
    child(original, 't')!.textContent = prefix.trim() + '\u2003';
    original.after(equation);
  } else original.replaceWith(equation);
}

export function format(
  p: Element,
  block: Block,
  layout: ReturnType<typeof planHandout>[number],
  table = false,
  source?: ImportedParagraph,
) {
  const { role } = block;
  if (role === 'boundary') return;
  const pr = props(p);
  const heading = role === 'title' || role === 'section';
  const label = role === 'label' || role === 'question' || role === 'answer';
  const code = role === 'code';
  if (layout.page) property(pr, 'pageBreakBefore');
  if (layout.keepNext && !table) property(pr, 'keepNext');
  if (layout.keepLines && !table) property(pr, 'keepLines');
  property(pr, 'widowControl');
  property(pr, 'snapToGrid', { val: 0 });
  property(pr, 'spacing', {
    before: table ? 0 : layout.before,
    after: table ? 0 : layout.after,
    line: block.displayMath ? 640 : code ? codeLine : table ? 410 : heading ? 560 : bodyLine,
    lineRule: 'atLeast',
  });
  if (heading) {
    property(pr, 'jc', { val: 'center' });
    const edges = property(pr, 'pBdr');
    if (role === 'title') {
      property(pr, 'shd', { val: 'clear', fill: blue });
      property(edges, 'left', { val: 'single', sz: 24, space: 1, color: gold });
    } else {
      property(pr, 'shd', { val: 'clear', fill: 'FFFFFF' });
      for (const edge of ['top', 'left', 'bottom', 'right'])
        property(edges, edge, { val: 'single', sz: 8, space: 3, color: gold });
    }
  } else if (layout.shaded && !table) property(pr, 'shd', { val: 'clear', fill: 'EAEDF6' });
  if (block.displayMath && !table) {
    property(pr, 'jc', { val: source?.mathPrefix ? 'left' : 'center' });
    if (source) writeDisplay(p, block.text, source.mathPrefix);
  } else if (source) {
    // Word lays out true superscripts/subscripts without depending on
    // fallback fonts for individual Unicode modifier letters.
    const original = child(p, 'r');
    let previous = '';
    if (original && Array.from(block.text).some((c) => modifiers.includes(c))) {
      for (const part of block.text.split(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁺ᶜ∗₀₁₂₃₄₅₆₇₈₉])/).filter(Boolean)) {
        const next = original.cloneNode(true) as Element;
        const index = part === '∗' && !/[ℤℕℚℝℂ]$/.test(previous) ? -1 : modifiers.indexOf(part);
        previous = part;
        child(next, 't')!.textContent = index < 0 ? part : plain[index];
        if (index >= 0)
          property(props(next), 'vertAlign', { val: index < 13 ? 'superscript' : 'subscript' });
        original.before(next);
      }
      original.remove();
    }
  }
  formatEquationRuns(p, { size: handoutPoints });
  for (const run of wordRuns(p)) {
    const old = face(run);
    const rp = props(run);
    if (/symbol|wingdings|webdings|cambria math/i.test(old)) {
      handoutSize(rp);
      continue;
    }
    const mono = code || (!heading && monoFont.test(old));
    font(rp, mono ? (monoFont.test(old) ? old : 'Menlo') : handoutFont);
    if (heading || label || role === 'definition') property(rp, 'b');
    if (role === 'definition') property(rp, 'color', { val: '161C24' });
    if (heading || label) property(rp, 'color', { val: role === 'title' ? 'FFFFFF' : blue });
    if (label) property(rp, 'u', { val: 'single' });
  }
}

function pageSetup(body: Element) {
  let last = child(body, 'sectPr');
  if (!last) {
    last = body.ownerDocument.createElementNS(ns, 'w:sectPr');
    body.append(last);
  }
  const sections = Array.from(body.getElementsByTagNameNS(ns, 'sectPr')).filter(
    (el) => el.parentElement?.localName !== 'sectPrChange',
  );
  for (const section of sections) {
    const { width, height, top, bottom, left, right } = handoutPage;
    const landscape = child(section, 'pgSz')?.getAttributeNS(ns, 'orient') === 'landscape';
    property(
      section,
      'pgSz',
      landscape ? { w: height, h: width, orient: 'landscape' } : { w: width, h: height },
    );
    property(section, 'pgMar', { top, bottom, left, right, header: 640, footer: 640, gutter: 0 });
  }
  return sections;
}

// Add running matter only when absent. Keep the original section links and
// any teacher-authored headers or page numbering intact.
async function runningMatter(
  zip: JSZip,
  read: ReturnType<typeof officeXmlReader>,
  sections: Element[],
  course: string,
) {
  const relPath = 'word/_rels/document.xml.rels';
  const typesPath = '[Content_Types].xml';
  const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const rels = zip.file(relPath)
    ? await read(relPath)
    : new DOMParser().parseFromString('<Relationships xmlns="' + pkg + '"/>', 'application/xml');
  const types = await read(typesPath);
  let changed = false;
  for (const kind of ['header', 'footer']) {
    const ref = kind + 'Reference';
    if (sections.some((s) => child(s, ref))) continue;
    const header = kind === 'header';
    const target = 'syntara-' + kind + '.xml';
    const id = 'rIdSyntara' + kind;
    if (zip.file('word/' + target) || rels.querySelector('[Id="' + id + '"]')) continue;
    const relationship = rels.createElementNS(pkg, 'Relationship');
    relationship.setAttribute('Id', id);
    relationship.setAttribute('Type', relationships + '/' + kind);
    relationship.setAttribute('Target', target);
    rels.documentElement.append(relationship);
    const override = types.createElementNS(types.documentElement.namespaceURI, 'Override');
    override.setAttribute('PartName', '/word/' + target);
    override.setAttribute(
      'ContentType',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.' + kind + '+xml',
    );
    types.documentElement.append(override);
    const section = sections[0];
    const link = property(section, ref, { type: 'default' });
    link.setAttributeNS(relationships, 'r:id', id);
    const part = new DOMParser().parseFromString(
      header ? '<w:hdr xmlns:w="' + ns + '"/>' : '<w:ftr xmlns:w="' + ns + '"/>',
      'application/xml',
    );
    const p = part.createElementNS(ns, 'w:p');
    part.documentElement.append(p);
    const pr = props(p);
    property(pr, 'spacing', { before: 0, after: 0, line: 300, lineRule: 'atLeast' });
    property(pr, 'jc', { val: 'right' });
    if (header)
      property(property(pr, 'pBdr'), 'bottom', { val: 'single', color: '84B6D7', sz: 8, space: 4 });
    const run = part.createElementNS(ns, 'w:r');
    font(props(run));
    property(props(run), 'color', { val: '356388' });
    const text = part.createElementNS(ns, 'w:t');
    text.textContent = header ? course : '1';
    run.append(text);
    if (header) p.append(run);
    else {
      const field = part.createElementNS(ns, 'w:fldSimple');
      field.setAttributeNS(ns, 'w:instr', 'PAGE');
      field.append(run);
      p.append(field);
    }
    writePart(zip, 'word/' + target, part);
    changed = true;
  }
  if (changed) {
    writePart(zip, relPath, rels);
    writePart(zip, typesPath, types);
  }
}
function writePart(zip: JSZip, path: string, doc: XMLDocument) {
  zip.file(path, new XMLSerializer().serializeToString(doc), {
    date: zip.file(path)?.date ?? zip.file(main)!.date,
    createFolders: false,
  });
}

export async function openWord(file: File) {
  const { officeArchive, officeXmlReader } = await import('./office');
  const zip = await officeArchive(file);
  const read = officeXmlReader(zip, 'Word 文档');
  const doc = await read(main);
  const body = doc.getElementsByTagNameNS(ns, 'body')[0];
  if (!body || !body.children.length) throw new Error('未找到可排版的 Word 正文。');
  return { zip, read, doc, body };
}

// Attach diagrams to inline runs so they move with the reflowed body.
export async function embedPictures(
  zip: JSZip,
  read: ReturnType<typeof officeXmlReader>,
  nodes: Element[],
  blocks: ImportedParagraph[],
  serial = 0,
) {
  const relPath = 'word/_rels/document.xml.rels';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const rels = zip.file(relPath)
    ? await read(relPath)
    : new DOMParser().parseFromString(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
        'application/xml',
      );
  const types = await read('[Content_Types].xml');
  const png = types.createElementNS(types.documentElement.namespaceURI, 'Default');
  png.setAttribute('Extension', 'png');
  png.setAttribute('ContentType', 'image/png');
  if (
    !Array.from(types.documentElement.children).some((el) => el.getAttribute('Extension') === 'png')
  )
    types.documentElement.prepend(png);
  for (const [i, { picture }] of blocks.entries()) {
    if (!picture || !nodes[i].parentNode) continue;
    const name = 'diagram' + (serial + i + 1) + '.png';
    const id = 'rPicture' + (serial + i + 1);
    zip.file('word/media/' + name, picture.bytes);
    const rel = rels.createElementNS(rels.documentElement.namespaceURI, 'Relationship');
    rel.setAttribute('Id', id);
    rel.setAttribute('Type', office + '/image');
    rel.setAttribute('Target', 'media/' + name);
    rels.documentElement.append(rel);
    const dimensions =
      'cx="' +
      Math.round(picture.width * 12700) +
      '" cy="' +
      Math.round(picture.height * 12700) +
      '"';
    const drawing = new DOMParser().parseFromString(
      '<w:drawing xmlns:w="' +
        ns +
        '" xmlns:r="' +
        office +
        '" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<wp:inline><wp:extent ' +
        dimensions +
        '/><wp:docPr id="' +
        (serial + i + 1) +
        '" name="' +
        name +
        '"/>' +
        '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
        '<pic:nvPicPr><pic:cNvPr id="0" name="' +
        name +
        '"/><pic:cNvPicPr/></pic:nvPicPr>' +
        '<pic:blipFill><a:blip r:embed="' +
        id +
        '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ' +
        dimensions +
        '/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
        '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>',
      'application/xml',
    );
    const p = nodes[i];
    child(p, 'r')!.replaceChildren(p.ownerDocument.importNode(drawing.documentElement, true));
    const pr = props(p);
    property(pr, 'jc', { val: 'center' });
    property(pr, 'spacing', { before: 120, after: 120, line: 240, lineRule: 'auto' });
    if (blocks[i + 1]?.caption) property(pr, 'keepNext');
  }
  writePart(zip, relPath, rels);
  writePart(zip, '[Content_Types].xml', types);
}
export async function templateHandout(
  file: File,
  course: string,
  mode: 'template' | 'light' = 'template',
  imported?: ImportedParagraph[],
  ai?: import('./handout-ai').OrganizeOptions,
) {
  const { zip, read, doc, body } = await openWord(file);
  const light = mode === 'light';
  const stylePath = 'word/styles.xml';
  const styles = zip.file(stylePath) ? await read(stylePath) : null;
  const names = styles ? normalStyle(styles, light) : new Map<string, string>();
  if (styles && !light) writePart(zip, stylePath, styles);
  const nodes = Array.from(body.children);
  let first = true;
  let breakBefore = false;
  const blocks =
    imported ??
    nodes.map((node): Block => {
      if (node.namespaceURI !== ns || node.localName !== 'p') {
        breakBefore = false;
        return { role: 'boundary', text: '' };
      }
      const pr = child(node, 'pPr');
      const manual = child(pr, 'pageBreakBefore');
      const explicitBreak =
        breakBefore || (!!manual && !['false', 'off', '0'].includes(value(pr, 'pageBreakBefore')));
      const runs = wordRuns(node);
      const text = runs
        .map((run) =>
          Array.from(run.children)
            .map((t) => (t.localName === 't' ? t.textContent : t.localName === 'br' ? '\n' : ''))
            .join(''),
        )
        .join('')
        .trim();
      const style = value(pr, 'pStyle');
      const displayMath = !text && node.getElementsByTagNameNS(mathNs, 'oMath').length > 0;
      const role = displayMath
        ? 'body'
        : handoutRole(
            text,
            names.get(style) || style,
            first,
            !!runs.length && runs.every((run) => monoFont.test(face(run))),
          );
      if (text || displayMath) first = false;
      const pageBreak = Array.from(node.getElementsByTagNameNS(ns, 'br')).some(
        (el) => el.getAttributeNS(ns, 'type') === 'page',
      );
      breakBefore = pageBreak || !!child(pr, 'sectPr') || (!text && !displayMath && explicitBreak);
      return { role, text, displayMath, explicitBreak: explicitBreak || pageBreak };
    });
  const applyAI =
    ai && !light ? await (await import('./handout-ai')).planWithAI(nodes, blocks, ai) : undefined;
  const plan = planHandout(blocks);
  // Bound each keep group. A short worked example can move to the next
  // page, but never chain the whole chapter into one unbreakable unit.
  const together = new Set<number>();
  if (imported && !ai?.slides) {
    for (let i = 0; i < imported.length; i++) {
      const part = imported[i];
      if (!['definition', 'question'].includes(part.role)) continue;
      let end = i + 1,
        height = 30;
      while (end < imported.length) {
        const next = imported[end];
        if (next.role !== 'body' && next.role !== 'answer' && !next.picture) break;
        if (next.caption || (next.picture && next.picture.height > 110)) break;
        height += next.picture
          ? next.picture.height + 14
          : Math.ceil(next.text.length / 64) * 26 + 8 + plan[end].after / 20;
        end++;
      }
      // Start longer worked examples before the problem, not mid-proof.
      if (
        part.role === 'question' &&
        height >= 370 &&
        i > 1 &&
        !['section', 'title'].includes(imported[i - 1].role) &&
        imported.slice(i + 1, end).some((p) => p.role === 'answer')
      ) {
        plan[i].page = true;
        plan[i].before = 0;
      }
      if (height < 420) for (let j = i; j < end - 1; j++) together.add(j);
    }
  }
  nodes.forEach((node, i) => {
    if (ai?.slides) return;
    const { role, text } = blocks[i];
    if (!light) {
      if (imported) {
        const part = imported[i];
        const next = imported[i + 1];
        if (i && !plan[i].page && !part.picture)
          plan[i].before = Math.max(plan[i].before, role === 'body' ? 140 : 360);
        plan[i].keepNext =
          together.has(i) ||
          (plan[i].keepNext && next?.role === 'definition') ||
          (!!next?.displayMath && !part.displayMath) ||
          (role !== 'body' && role !== 'boundary') ||
          /[:：]$|\b(?:so that|for example|as follows)$/i.test(text) ||
          !!imported[i + 1]?.picture;
        if (/^\d+[.、]\s/.test(text) && !plan[i].page) plan[i].before = 320;
        if (
          /^(?:•|\([a-z]\))/.test(text) &&
          /^(?:•|\([a-z]\))/.test(imported[i + 1]?.text || '') &&
          !/^(?:•|\([a-z]\))/.test(imported[i + 2]?.text || '')
        )
          plan[i].keepNext = true;
        if (imported[i + 1]?.role === 'definition' && blocks[i - 1]?.role === 'section')
          plan[i].keepNext = true;
        if (text === 'while' || text.endsWith(' to be')) plan[i].keepNext = true;
        plan[i].shaded =
          role === 'definition' ||
          (role === 'body' && blocks[i - 1]?.role === 'definition' && !text.startsWith('•'));
        plan[i].keepLines = role !== 'body' || !!part.caption || text.length < 300;
        if (part.picture && together.has(i) && !plan[i + 1]?.page)
          property(props(node), 'keepNext');
        if (plan[i].after >= bodyLine * 3 || (next && plan[i + 1].page)) plan[i].keepNext = false;
      }
      format(node, blocks[i], plan[i], false, imported?.[i]);
      if (imported?.[i]?.caption) {
        property(props(node), 'spacing', { line: 320, lineRule: 'atLeast', after: 140 });
        for (const run of wordRuns(node)) {
          font(props(run));
          property(props(run), 'color', { val: '465C74' });
        }
      }
      return;
    }
    if (role === 'boundary') return;
    const pr = props(node);
    // Do not impose lesson breaks or re-style runs on authored layouts.
    if (!child(pr, 'widowControl')) property(pr, 'widowControl');
    if (
      (role === 'title' ||
        role === 'section' ||
        (text.length <= 60 && role !== 'body' && role !== 'code')) &&
      !blocks[i + 1]?.explicitBreak
    ) {
      if (!child(pr, 'keepNext')) property(pr, 'keepNext');
      if (!child(pr, 'keepLines')) property(pr, 'keepLines');
    }
  });
  const cell = { role: 'body', text: '' } as const;
  const [cellLayout] = planHandout([cell]);
  for (const table of body.getElementsByTagNameNS(ns, 'tbl')) {
    for (const row of Array.from(table.children).filter((el) => el.localName === 'tr')) {
      let pr = child(row, 'trPr');
      if (!pr) {
        pr = doc.createElementNS(ns, 'w:trPr');
        row.insertBefore(pr, child(row, 'tc') ?? null);
      }
      if (!child(pr, 'cantSplit')) {
        const keep = doc.createElementNS(ns, 'w:cantSplit');
        const next = Array.from(pr.children).find((el) =>
          ['trHeight', 'tblHeader', 'tblCellSpacing', 'jc', 'hidden', 'trPrChange'].includes(
            el.localName,
          ),
        );
        pr.insertBefore(keep, next ?? null);
      }
      if (light) continue;
      for (const p of row.getElementsByTagNameNS(ns, 'p')) {
        if (p.closest('tbl') === table) format(p, cell, cellLayout, true);
      }
    }
  }
  const finishLayout = applyAI?.();
  if (imported) await embedPictures(zip, read, nodes, imported);
  finishLayout?.();
  if (!light) {
    const sections = pageSetup(body);
    await runningMatter(zip, read, sections, course);
  }
  writePart(zip, main, doc);
  // Stable archive dates let the workspace recognize repeated conversions.
  if (imported)
    zip.forEach((_, part) => {
      part.date = new Date('2000-01-01T00:00:00Z');
    });
  const bytes = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
  if (bytes.byteLength > MAX_CHAT_FILE_BYTES)
    throw new Error('转换后的文件超过 10 MB，请拆分讲义后重试。');
  return new File(
    [bytes],
    file.name.replace(/\.docx$/i, '') +
      (light ? ' · 轻排版.docx' : ai ? ' · AI 整理稿.docx' : ' · 排版稿.docx'),
    {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  );
}
