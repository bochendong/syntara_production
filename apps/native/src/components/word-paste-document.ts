import { sheetStarts, type LineBox } from './word-paste-pagination';
import JSZip from 'jszip';
import type { Fragment, PictureInline } from './word-paste-data';
type Block = Fragment['blocks'][number];
type Para = Extract<Block, { kind: 'paragraph' | 'heading' }>;
type Inline = NonNullable<Para['inlines']>[number];
type Position = { left: number; top: number };
const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/';
const esc = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Word puts paper geometry in a named @page, even when the fragment itself
// has no section element. Only admit finite physical dimensions.
export function officePage(html: string) {
  const page = /@page\s+(?:Word)?Section\d+\s*\{([^{}]+)\}/i.exec(html)?.[1];
  if (!page) return;
  function read(value: string) {
    const units: Record<string, number> = {
      cm: 1440 / 2.54,
      mm: 1440 / 25.4,
      pt: 20,
      in: 1440,
      px: 15,
    };
    const m = /^(\d*\.?\d+)(cm|mm|pt|in|px)$/.exec(value);
    return m ? Math.round(+m[1] * units[m[2]]) : value === '0' ? 0 : NaN;
  }
  const [width, height] = (/(?:^|;)\s*size:\s*([^;]+)/i.exec(page)?.[1] ?? '')
    .trim()
    .split(/\s+/)
    .map(read);
  const [top, right = top, bottom = top, left = right] = (
    /(?:^|;)\s*margin:\s*([^;]+)/i.exec(page)?.[1] ?? ''
  )
    .trim()
    .split(/\s+/)
    .map(read);
  if (
    ![width, height, top, right, bottom, left].every(
      (v) => Number.isFinite(v) && v >= 0 && v <= 31680,
    ) ||
    width - left - right < 1440 ||
    height - top - bottom < 1440
  )
    return;
  return { width, height, top, right, bottom, left };
}
type Page = NonNullable<ReturnType<typeof officePage>>;

function image(i: PictureInline, id: number, rid: string, at?: Position) {
  const extent =
    'cx="' + Math.round(i.widthPx * 9525) + '" cy="' + Math.round(i.heightPx * 9525) + '"';
  const name = 'Picture ' + id;
  const placement = at
    ? '<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>' +
      Math.round(at.left * 12700) +
      '</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>' +
      Math.round(at.top * 12700) +
      '</wp:posOffset></wp:positionV>'
    : '<wp:inline>';
  return (
    '<w:r><w:drawing>' +
    placement +
    '<wp:extent ' +
    extent +
    '/>' +
    (at ? '<wp:wrapNone/>' : '') +
    '<wp:docPr id="' +
    id +
    '" name="' +
    name +
    '"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="' +
    drawing +
    'picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="' +
    id +
    '" name="' +
    name +
    '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' +
    rid +
    '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ' +
    extent +
    '/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:' +
    (at ? 'anchor' : 'inline') +
    '></w:drawing></w:r>'
  );
}
function run(i: Extract<Inline, { kind: 'text' }>) {
  const marks = i.marks ?? {};
  const face = marks.fontFamily?.split(',')[0]?.replace(/["']/g, '').trim();
  const style = [
    face &&
      '<w:rFonts w:ascii="' +
        esc(face) +
        '" w:hAnsi="' +
        esc(face) +
        '" w:eastAsia="' +
        esc(face) +
        '"/>',
    marks.bold && '<w:b/>',
    marks.italic && '<w:i/>',
    marks.strike && '<w:strike/>',
    marks.color && '<w:color w:val="' + esc(marks.color) + '"/>',
    marks.fontSizePt && '<w:sz w:val="' + Math.round(2 * marks.fontSizePt) + '"/>',
    marks.highlight && '<w:highlight w:val="' + esc(marks.highlight) + '"/>',
    marks.underline && '<w:u w:val="single"/>',
    marks.shading && '<w:shd w:val="clear" w:fill="' + esc(marks.shading) + '"/>',
    marks.verticalAlign && '<w:vertAlign w:val="' + esc(marks.verticalAlign) + '"/>',
  ]
    .filter(Boolean)
    .join('');
  return (
    '<w:r><w:rPr>' + style + '</w:rPr><w:t xml:space="preserve">' + esc(i.text) + '</w:t></w:r>'
  );
}

function table(
  block: Extract<Block, { kind: 'table' }>,
  width: number,
  paragraph: (p: Para) => string,
) {
  const cols = block.rows[0].cells.reduce((n, c) => n + (c.gridSpan ?? 1), 0);
  const shares = block.columnWidthShares ?? Array<number>(cols).fill(1);
  const total = shares.reduce((n, v) => n + v, 0);
  const widths = shares.map((v) => Math.round((width * v) / total));
  const grid = widths.map((v) => '<w:gridCol w:w="' + v + '"/>').join('');
  const rows = block.rows
    .map((row) => {
      let col = 0;
      const cells = row.cells
        .map((cell) => {
          const end = col + (cell.gridSpan ?? 1);
          const size = widths.slice(col, end).reduce((n, v) => n + v, 0);
          col = end;
          const edges = Object.entries(cell.borders ?? {})
            .filter(([side]) => ['left', 'right', 'top', 'bottom'].includes(side))
            .map(
              ([side, b]) =>
                '<w:' +
                side +
                ' w:val="' +
                esc(b.lineStyle) +
                '" w:sz="' +
                Math.round(b.lineWeightPt * 8) +
                '" w:color="' +
                esc(b.color) +
                '"/>',
            )
            .join('');
          const pad = Object.entries(cell.padding ?? {})
            .filter(([k]) => /^(left|top|right|bottom)Pt$/.test(k))
            .map(
              ([k, v]) =>
                '<w:' + k.slice(0, -2) + ' w:w="' + Math.round(v * 20) + '" w:type="dxa"/>',
            )
            .join('');
          const pr = [
            '<w:tcW w:w="' + size + '" w:type="dxa"/>',
            cell.gridSpan && '<w:gridSpan w:val="' + cell.gridSpan + '"/>',
            cell.vMerge && '<w:vMerge w:val="' + cell.vMerge + '"/>',
            edges && '<w:tcBorders>' + edges + '</w:tcBorders>',
            cell.shadingColor && '<w:shd w:val="clear" w:fill="' + esc(cell.shadingColor) + '"/>',
            pad && '<w:tcMar>' + pad + '</w:tcMar>',
            cell.verticalAlign && '<w:vAlign w:val="' + cell.verticalAlign + '"/>',
          ]
            .filter(Boolean)
            .join('');
          return (
            '<w:tc><w:tcPr>' +
            pr +
            '</w:tcPr>' +
            (cell.blocks.map(paragraph).join('') || '<w:p/>') +
            '</w:tc>'
          );
        })
        .join('');
      return '<w:tr>' + (row.header ? '<w:trPr><w:tblHeader/></w:trPr>' : '') + cells + '</w:tr>';
    })
    .join('');
  return (
    '<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="' +
    width +
    '"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>' +
    grid +
    '</w:tblGrid>' +
    rows +
    '</w:tbl>'
  );
}

// A large first paste already has a blank destination and complete paper.
// Write the parsed leaves once and mount that exact package for edit/undo/save.
export async function officeDocument(
  blank: File,
  page: Page,
  fragment: Fragment,
  backgrounds: Map<string, Position>,
) {
  const zip = await JSZip.loadAsync(await blank.arrayBuffer());
  const links = 'word/_rels/document.xml.rels';
  const manifest = '[Content_Types].xml';
  let rels = await zip.file(links)!.async('string');
  let types = await zip.file(manifest)!.async('string');
  const media = new Map<string, string>();
  for (const [index, asset] of (fragment.assets ?? []).entries()) {
    const rid = 'rIdPaste' + index;
    const path = 'media/paste' + index + (asset.mimeType === 'image/png' ? '.png' : '.jpeg');
    media.set(asset.id, rid);
    zip.file('word/' + path, asset.bytes);
    rels = rels.replace(
      '</Relationships>',
      '<Relationship Id="' +
        rid +
        '" Type="' +
        rel +
        '/image" Target="' +
        path +
        '"/></Relationships>',
    );
    types = types.replace(
      '</Types>',
      '<Override PartName="/word/' + path + '" ContentType="' + asset.mimeType + '"/></Types>',
    );
  }
  zip.file(links, rels);
  zip.file(manifest, types);
  let imageId = 0;
  function render(i: Inline): string {
    switch (i.kind) {
      case 'text':
        return run(i);
      case 'lineBreak':
        return '<w:r><w:br/></w:r>';
      case 'math':
        return i.omml;
      case 'image': {
        const rid = media.get(i.assetId);
        if (!rid) throw Error('Missing image');
        return image(i, ++imageId, rid, backgrounds.get(i.assetId));
      }
      default:
        throw Error('Use clipboard insertion');
    }
  }
  function paragraph(p: Para) {
    if (p.listIntent || p.numbering) throw Error('Use clipboard numbering');
    const content =
      p.inlines?.map(render).join('') ?? p.runs.map((r) => run({ ...r, kind: 'text' })).join('');
    return '<w:p>' + (p.pPrXml ?? '') + content + '</w:p>';
  }
  const content = fragment.blocks
    .map((b) => {
      if (b.kind === 'horizontalRule') throw Error('Use clipboard rules');
      return b.kind === 'table'
        ? table(b, page.width - page.left - page.right, paragraph)
        : paragraph(b);
    })
    .join('');
  const { width, height, left, right, top, bottom } = page;
  const section =
    '<w:sectPr><w:pgSz w:w="' +
    width +
    '" w:h="' +
    height +
    '"/><w:pgMar w:top="' +
    top +
    '" w:right="' +
    right +
    '" w:bottom="' +
    bottom +
    '" w:left="' +
    left +
    '" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>';
  const xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="' +
    w +
    '" xmlns:r="' +
    rel +
    '" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="' +
    drawing +
    'wordprocessingDrawing" xmlns:a="' +
    drawing +
    'main" xmlns:pic="' +
    drawing +
    'picture"><w:body>' +
    content +
    section +
    '</w:body></w:document>';
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror') || doc.doctype) throw Error('Invalid paste');
  paginate(doc, page);
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return new File(
    [await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })],
    blank.name,
    { type: blank.type },
  );
}
function paginate(doc: Document, page: Page) {
  const body = doc.getElementsByTagNameNS(w, 'body')[0];
  const elements = [...body.children].filter((el) => el.localName !== 'sectPr');
  const get = (e: Element, tag: string) => Array.from(e.getElementsByTagNameNS(w, tag));
  const make = (name: string) => doc.createElementNS(w, 'w:' + name);
  const available = (page.height - page.top - page.bottom) / 20;
  const width = (page.width - page.left - page.right) / 20;
  const props = (p: Element) => {
    const pr = get(p, 'pPr')[0] ?? make('pPr');
    if (!pr.parentNode) p.prepend(pr);
    return pr;
  };
  const setBreak = (p: Element) => {
    const pr = props(p);
    if (!get(pr, 'pageBreakBefore').length)
      pr.insertBefore(
        make('pageBreakBefore'),
        [...pr.children].find((e) => !['pStyle', 'keepNext', 'keepLines'].includes(e.localName)) ??
          null,
      );
  };
  function line(p: Element): LineBox {
    const spacing = get(p, 'spacing')[0];
    const ratio = Number(spacing?.getAttributeNS(w, 'line') || 240) / 240;
    const font =
      get(p, 'sz').reduce(
        (largest, el) => Math.max(largest, Number(el.getAttributeNS(w, 'val')) / 2),
        1,
      ) || 12;
    const size = font === 1 ? 12 : font;
    const yahei = get(p, 'rFonts').some((el) =>
      /微软雅黑|Microsoft YaHei/i.test(el.getAttributeNS(w, 'ascii') ?? ''),
    );
    // Mac Word's single-line advance for YaHei and Times, measured in em.
    const value = ratio * size * (yahei ? 1.74 : 1.15);
    const auto = spacing?.getAttributeNS(w, 'lineRule') === 'auto';
    const height = auto ? value : spacing ? ratio * 12 : 18;
    const image = p.getElementsByTagNameNS(drawing + 'wordprocessingDrawing', 'inline')[0];
    const extent = image?.getElementsByTagNameNS('*', 'extent')[0];
    const text = p.textContent.trim();
    const empty = !text && !image && !get(p, 'drawing').length && !get(p, 'br').length;
    const heading = !!(get(p, 'shd').length || get(p, 'outlineLvl').length);
    const manual = !!get(p, 'pageBreakBefore').length;
    if (auto && !image && value >= size && value < 200) {
      spacing.setAttributeNS(w, 'w:line', String(Math.round(value * 20)));
      spacing.setAttributeNS(w, 'w:lineRule', empty ? 'exact' : 'atLeast');
    }
    // Allow for wrapped text and the baseline below inline images.
    const advance =
      Array.from(text).reduce(
        (sum, c) => sum + (/[\u3000-\u9fff\uff00-\uffef]/u.test(c) ? 1 : 0.52),
        0,
      ) * size;
    return {
      height: extent ? Number(extent.getAttribute('cy')) / 12700 : height,
      manual,
      empty,
      heading,
      reserve: image ? height : Math.floor(advance / width) * height,
    };
  }
  const lines = elements.map((el) => {
    if (el.localName === 'p') return line(el);
    const rows = get(el, 'tr');
    const height = rows.reduce(
      (sum, row) =>
        sum +
        Math.max(
          0,
          ...get(row, 'tc').map((cell) => get(cell, 'p').reduce((h, p) => h + line(p).height, 0)),
        ),
      0,
    );
    return { height, empty: false, heading: true, manual: false, reserve: rows.length * 2 };
  });
  const starts = sheetStarts(lines, available);
  if (!starts.length) return;
  const indices = [
    0,
    ...lines.flatMap((l, i) => (i && l.manual ? [i] : [])),
    ...starts,
    lines.length,
  ].sort((a, b) => a - b);
  for (let k = 0; k < indices.length - 1; k++) {
    const first = indices[k],
      end = indices[k + 1];
    if (starts.includes(first)) {
      const el = elements[first];
      if (el.localName === 'tbl') {
        const separator = make('p');
        setBreak(separator);
        const spacing = make('spacing');
        spacing.setAttributeNS(w, 'w:line', '20');
        spacing.setAttributeNS(w, 'w:lineRule', 'exact');
        props(separator).append(spacing);
        el.before(separator);
      } else setBreak(el);
    }
    const group = lines.slice(first, end);
    const extra = group.reduce((n, l) => n + l.height + l.reserve, 0) - available * 0.94;
    if (extra <= 0) continue;
    // Drop no paragraph marks. Absorb small metric differences in trailing
    // answer space first, keeping headings, text and image sizes unchanged.
    let remaining = extra;
    const blanks = group.flatMap((l, i) => (l.empty && !l.manual ? [first + i] : [])).reverse();
    for (const pos of blanks) {
      const spacing = get(elements[pos], 'spacing')[0];
      if (!spacing) continue;
      const shrink = Math.min(remaining, lines[pos].height * 0.7);
      spacing.setAttributeNS(w, 'w:line', String(Math.round((lines[pos].height - shrink) * 20)));
      spacing.setAttributeNS(w, 'w:lineRule', 'exact');
      remaining -= shrink;
      if (remaining <= 0) break;
    }
  }
}
