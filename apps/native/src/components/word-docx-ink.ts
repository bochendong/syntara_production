import JSZip from 'jszip';
import { paperPattern, paperLabels, type WordPaper, type PaperPage } from './word-paper';
import type { SuperDocInstance } from '@superdoc/react';
import { markLook, type Mark } from '../data/paper-ink';

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const w14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
const wp = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const a = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const wps = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
const ink = 'urn:syntara:word-ink:1';
const emu = 9525;

export function pageMarks(marks: Mark[], anchors: string[]) {
  const pages = new Map(anchors.map((anchor, i) => [anchor, i + 1]));
  return marks.flatMap((mark) => {
    const page = pages.get(mark.anchor);
    if (!page || mark.frame !== undefined) return [];
    return [{ ...mark, anchor: 'word:' + page, page }];
  });
}

type Stroke = ReturnType<typeof pageMarks>[number];
type Size = { widthPx: number; heightPx: number };

// Only pen samples travel with the document. Local identifiers, account,
// history and the source filename must never appear in the shape.
export function readStroke(text: string): Stroke {
  const { page, width, height, tool, points, size, color, pen, shape } = JSON.parse(text);
  const unit = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0 ||
    (tool !== 'pen' && tool !== 'marker') ||
    !Array.isArray(points) ||
    !points.length ||
    !points.every((p) => Array.isArray(p) && p.length === 3 && p.every(unit))
  )
    throw new Error('文档中的笔迹数据不完整。');
  return {
    id: crypto.randomUUID(),
    scope: '',
    created: Date.now(),
    anchor: 'word:' + page,
    page,
    width,
    height,
    tool,
    points: points.map(([x, y, pressure]) => ({ x, y, pressure })),
    // Files from before pens had settings have none of these. A value this
    // version cannot use must not keep the document from opening.
    ...(Number.isFinite(size) && size > 0 && size <= width && { size }),
    ...(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) && { color }),
    ...((pen === 'fountain' || pen === 'ball' || pen === 'pencil') && { pen }),
    ...(shape === true && { shape }),
  };
}

// One page-relative Word freeform per stroke. There is no inline image or
// extra paragraph to reflow the text. The extension preserves pen pressure
// and normalised coordinates for lossless editing on another device.
export function strokeRun(mark: Stroke, size: Size, id: number, order: number) {
  const { page, width, height, tool, points } = mark;
  const data = JSON.stringify({
    page,
    width,
    height,
    tool,
    points: points.map(({ x, y, pressure }) => [x, y, pressure]),
    size: mark.size,
    color: mark.color,
    pen: mark.pen,
    shape: mark.shape,
  });
  const look = markLook(mark);
  // Word freeforms have a single width and alpha. The extension above
  // keeps individual pressures so the editor can reconstruct the grain.
  const pressure = points.reduce((sum, p) => sum + p.pressure, 0) / points.length;
  const nib =
    mark.pen === 'pencil'
      ? 0.82 + 0.34 * pressure
      : mark.pen === 'fountain' && !mark.shape
        ? 0.4 + 1.4 * pressure
        : 1;
  const opacity = mark.pen === 'pencil' ? 0.32 + 0.5 * pressure : look.opacity;
  const thickness = Math.round((look.size * nib * emu * size.widthPx) / width);
  let left = Infinity,
    top = Infinity,
    right = 0,
    bottom = 0;
  const coords = points.map((p) => {
    const x = Math.round(p.x * size.widthPx * emu),
      y = Math.round(p.y * size.heightPx * emu);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
    return { x, y };
  });
  // Word can discard zero-length freeforms. Give a pen tap a solid
  // circular shape centred on the sample, with the actual nib diameter.
  const tap = left === right && top === bottom;
  const cx = tap ? thickness : Math.max(1, right - left);
  const cy = tap ? thickness : Math.max(1, bottom - top);
  if (tap) {
    left -= Math.round(cx / 2);
    top -= Math.round(cy / 2);
  }
  const path = coords
    .map(({ x, y }, i) => {
      const op = i ? 'lnTo' : 'moveTo';
      return `<a:${op}><a:pt x="${x - left}" y="${y - top}"/></a:${op}>`;
    })
    .join('');
  const fill = `<a:solidFill><a:srgbClr val="${look.color.slice(1).toUpperCase()}"><a:alpha val="${Math.round(opacity * 100000)}"/></a:srgbClr></a:solidFill>`;
  const geometry = tap
    ? `<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>${fill}<a:ln><a:noFill/></a:ln>`
    : `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/>
    <a:pathLst><a:path w="${cx}" h="${cy}" fill="none">${path}</a:path></a:pathLst></a:custGeom>
    <a:noFill/><a:ln w="${thickness}" cap="rnd">${fill}<a:round/></a:ln>`;
  return `<w:r xmlns:w="${w}" xmlns:wp="${wp}" xmlns:a="${a}" xmlns:wps="${wps}"><w:drawing>
    <wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251658240 + order}" behindDoc="0" locked="0" layoutInCell="0" allowOverlap="1">
    <wp:simplePos x="0" y="0"/>
    <wp:positionH relativeFrom="page"><wp:posOffset>${left}</wp:posOffset></wp:positionH>
    <wp:positionV relativeFrom="page"><wp:posOffset>${top}</wp:posOffset></wp:positionV>
    <wp:extent cx="${cx}" cy="${cy}"/><wp:wrapNone/>
    <wp:docPr id="${id}" name="Syntara Ink ${id}"/><wp:cNvGraphicFramePr/>
    <a:graphic><a:graphicData uri="${wps}"><wps:wsp><wps:cNvSpPr/><wps:spPr>
    <a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
    ${geometry}
    <a:extLst><a:ext uri="{81C1842F-6215-4865-B51A-95CCA277BBBC}"><syn:ink xmlns:syn="${ink}">${data}</syn:ink></a:ext></a:extLst>
    </wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
}

// A single page-relative shape behind body text. Even an unmarked sheet
// carries its paper type, and other DOCX readers can draw the ruling.
export function paperRun({ paper, page }: PaperPage, size: Size, id: number) {
  const width = Math.round(size.widthPx),
    height = Math.round(size.heightPx);
  const cx = width * emu,
    cy = height * emu;
  const { lines, background, color, weight, dots, step, marginRule } = paperPattern(
    paper,
    width,
    height,
  );
  // A narrow band in the page fill keeps the red margin and the ruling
  // together in one anchored shape. Word uses 100000 units across the fill.
  let fill = `<a:solidFill><a:srgbClr val="${background}"/></a:solidFill>`;
  if (marginRule) {
    const stop = (x: number, value: string) =>
      `<a:gs pos="${Math.round((x / width) * 100000)}"><a:srgbClr val="${value}"/></a:gs>`;
    const left = marginRule.x - marginRule.width / 2;
    const right = left + marginRule.width;
    fill = `<a:gradFill><a:gsLst>${stop(0, background)}${stop(left, background)}${stop(left, marginRule.color)}${stop(right, marginRule.color)}${stop(right, background)}${stop(width, background)}</a:gsLst><a:lin ang="0" scaled="0"/></a:gradFill>`;
  }
  const linePaths = lines
    .map(
      ([x, y, u, v]) =>
        `<a:moveTo><a:pt x="${x}" y="${y}"/></a:moveTo><a:lnTo><a:pt x="${u}" y="${v}"/></a:lnTo>`,
    )
    .join('');
  const dash = dots
    ? `<a:custDash><a:ds d="4000" sp="${Math.round(((step - 0.1) / weight) * 100000)}"/></a:custDash>`
    : '';
  return `<w:r xmlns:w="${w}" xmlns:wp="${wp}" xmlns:a="${a}" xmlns:wps="${wps}"><w:drawing>
  <wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="1" layoutInCell="0" allowOverlap="1">
  <wp:simplePos x="0" y="0"/>
  <wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>
  <wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>
  <wp:extent cx="${cx}" cy="${cy}"/><wp:wrapNone/>
  <wp:docPr id="${id}" name="Syntara Paper ${id}"/><wp:cNvGraphicFramePr/>
  <a:graphic><a:graphicData uri="${wps}"><wps:wsp><wps:cNvSpPr/><wps:spPr>
  <a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
  <a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst>
  <a:path w="${width}" h="${height}" stroke="0"><a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="${width}" y="0"/></a:lnTo><a:lnTo><a:pt x="${width}" y="${height}"/></a:lnTo><a:lnTo><a:pt x="0" y="${height}"/></a:lnTo><a:close/></a:path>
  ${linePaths ? `<a:path w="${width}" h="${height}" fill="none">${linePaths}</a:path>` : ''}
  </a:pathLst></a:custGeom>
  ${fill}
  <a:ln w="${Math.round(emu * weight)}" cap="rnd"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill>${dash}</a:ln>
  <a:extLst><a:ext uri="{1AC6BB67-3A63-44B5-9571-8D89B61D1741}"><syn:paper xmlns:syn="${ink}" page="${page}" type="${paper}"/></a:ext></a:extLst>
  </wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
}

function parse(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('无法解析 Word 文档。');
  return doc;
}

export function unpackInk(xml: string) {
  if (!xml.includes(ink)) return { xml };
  const doc = parse(xml);
  const marks: Mark[] = [];
  const papers: Record<string, WordPaper> = {};
  for (const drawing of Array.from(doc.getElementsByTagNameNS(w, 'drawing'))) {
    const payload = drawing.getElementsByTagNameNS(ink, 'ink')[0];
    const name = drawing.getElementsByTagNameNS(wp, 'docPr')[0]?.getAttribute('name');
    const paper = drawing.getElementsByTagNameNS(ink, 'paper')[0];
    const run = drawing.parentElement;
    if (!run || run.localName !== 'r' || run.namespaceURI !== w) continue;
    if (payload && name?.startsWith('Syntara Ink '))
      marks.push(readStroke(payload.textContent ?? ''));
    else if (paper && name?.startsWith('Syntara Paper ')) {
      const page = Number(paper.getAttribute('page'));
      const type = paper.getAttribute('type');
      if (
        !type ||
        !Object.hasOwn(paperLabels, type) ||
        type === 'current' ||
        !Number.isSafeInteger(page) ||
        page < 1
      )
        continue;
      papers['word:' + page] = type as WordPaper;
    } else continue;
    run.removeChild(drawing);
    if (!run.firstChild) run.parentNode?.removeChild(run);
  }
  if (!marks.length && !Object.keys(papers).length) return { xml };
  return { xml: new XMLSerializer().serializeToString(doc), marks, papers };
}

export async function embedInk(
  blob: Blob,
  instance: SuperDocInstance,
  marks: Stroke[],
  papers: PaperPage[] = [],
) {
  if (!marks.length && !papers.length) return blob;
  const editor = instance.activeEditor;
  const metrics = editor?.pageMetrics;
  if (!editor?.doc || !metrics) throw new Error('正在分页，请稍后再保存。');
  const { pages } = metrics.getSnapshot();
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const part = zip.file('word/document.xml');
  if (!part) throw new Error('找不到 Word 正文。');
  const doc = parse(await part.async('string'));
  const paragraphs = Array.from(doc.getElementsByTagNameNS(w, 'p'));
  const byId = new Map(paragraphs.map((p) => [p.getAttributeNS(w14, 'paraId'), p]));
  const { blocks } = await editor.doc.extract({});
  const needed = new Set([...marks, ...papers].map((m) => m.page));
  const targets = new Map<number, Element>();
  // Prefer the first body paragraph on the sheet. Some minimal DOCX
  // exporters omit paraId, in which case match the same paragraph order.
  for (const [i, block] of blocks.entries()) {
    const index = metrics.pageIndexForBodyTarget({ paraId: block.nodeId, blockOffset: 0 });
    if (index == null || !needed.has(index + 1)) continue;
    const p =
      byId.get(block.nodeId) ?? (paragraphs.length === blocks.length ? paragraphs[i] : undefined);
    if (!p) continue;
    targets.set(index + 1, p);
    if (!block.tableContext) needed.delete(index + 1);
    if (!needed.size) break;
  }
  const used = new Set(
    Array.from(doc.getElementsByTagNameNS(wp, 'docPr'), (n) => Number(n.getAttribute('id'))),
  );
  let id = 1;
  for (const sheet of papers) {
    const target = targets.get(sheet.page);
    const size = pages[sheet.page - 1]?.base;
    if (!target || !size)
      throw new Error(`无法定位第 ${sheet.page} 页的纸张，请检查分页后再保存。`);
    while (used.has(id)) id++;
    const run = parse(paperRun(sheet, size, id++)).documentElement;
    target.appendChild(doc.importNode(run, true));
  }
  for (const [order, mark] of marks.entries()) {
    const target = targets.get(mark.page);
    const size = pages[mark.page - 1]?.base;
    if (!target || !size) throw new Error(`无法定位第 ${mark.page} 页的笔迹，请检查分页后再保存。`);
    while (used.has(id)) id++;
    const run = parse(strokeRun(mark, size, id++, order)).documentElement;
    target.appendChild(doc.importNode(run, true));
  }
  zip.file(part.name, new XMLSerializer().serializeToString(doc));
  return new Blob([await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })], {
    type: blob.type,
  });
}
