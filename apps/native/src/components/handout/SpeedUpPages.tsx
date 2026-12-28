import type JSZip from 'jszip';
import type { CSSProperties } from 'react';
import type { openWord } from '../../data/handout-template';
import './speed-up-pages.css';

type Paper = Awaited<ReturnType<typeof openWord>>;
type Run = { text: string; style: CSSProperties };
type Box = { style: CSSProperties; runs: Run[] };
type Artwork = { src: string; style: CSSProperties };
export type SpeedUpLayout = {
  cover?: Artwork;
  boxes: Box[];
  header: Artwork;
  footer: Artwork;
  heading: Run[];
  tutor: Run[];
  firstNumber: number;
};

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const wp = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const width = 12240;
const height = 15840;
const x = (twips: number) => (100 * twips) / width + '%';
const y = (twips: number) => (100 * twips) / height + '%';
const size = (twips: number) => (100 * twips) / width + 'cqw';

function first(root: Element | undefined, name: string, ns = word) {
  return root?.getElementsByTagNameNS(ns, name)[0];
}

// Word can keep the subtitle paragraph style after a manual line break
// even though the author explicitly reset the text and math to body copy.
// An underline on the paragraph would also paint under those child runs.
export function restoreSubtitleRuns(paragraph: Element, row: Element) {
  const parts = Array.from(paragraph.children).filter(
    (part) => ['r', 'oMath', 'oMathPara'].includes(part.localName) && part.textContent?.trim(),
  );
  const plain = parts.map((part) => {
    const props = first(part, 'rPr');
    return (
      first(props, 'u')?.getAttributeNS(word, 'val') === 'none' &&
      first(props, 'color')?.getAttributeNS(word, 'val') === '000000'
    );
  });
  if (!plain.includes(true)) return;
  if (plain.includes(false)) {
    const spans = Array.from(row.children).filter((span) => span.textContent?.trim());
    if (spans.length !== parts.length) return;
    spans.forEach((span, i) => {
      if (!plain[i]) span.setAttribute('data-subtitle-label', '');
    });
  }
  row.setAttribute('data-subtitle-overrides', '');
}

function runs(root: Element) {
  const out: Run[] = [];
  for (const run of Array.from(root.getElementsByTagNameNS(word, 'r'))) {
    const raw = Array.from(run.getElementsByTagNameNS(word, 't'), (t) => t.textContent).join('');
    const text = out.length ? raw : raw.trimStart();
    if (!text) continue;
    const value = (name: string) => first(run, name)?.getAttributeNS(word, 'val');
    const color = value('color');
    const points = Number(value('sz'));
    const spacing = Number(value('spacing'));
    const style: CSSProperties = {
      fontWeight: first(run, 'b') && value('b') !== '0' ? 700 : 400,
      fontSize: size((points > 0 && points <= 160 ? points : 24) * 10),
      color: color && /^[\da-f]{6}$/i.test(color) ? '#' + color : undefined,
      letterSpacing: spacing && Math.abs(spacing) <= 90 ? size(spacing) : undefined,
      fontFamily:
        first(run, 'rFonts')?.getAttributeNS(word, 'ascii') === 'Times New Roman'
          ? '"Times New Roman", serif'
          : undefined,
    };
    out.push({ text, style });
  }
  return out;
}

// DrawingML stores offsets in EMUs (635 per twip). The cover's text boxes
// are relative to their paragraph, not the top edge of the sheet.
function rectangle(
  anchor: Element,
  margin: number,
  paragraph: number,
  band?: { min: number; max: number },
) {
  const extent = first(anchor, 'extent', wp);
  const w = Number(extent?.getAttribute('cx')) / 635;
  const h = Number(extent?.getAttribute('cy')) / 635;
  const axis = (name: string, end: number) => {
    const position = first(anchor, name, wp);
    const origin = position?.getAttribute('relativeFrom');
    if (/^(?:right|bottom)$/.test(first(position, 'align', wp)?.textContent ?? '')) return end;
    const base = origin === 'paragraph' ? paragraph : origin === 'margin' ? margin : 0;
    return base + Number(first(position, 'posOffset', wp)?.textContent ?? 0) / 635;
  };
  const left = axis('positionH', width - w);
  const top = axis('positionV', height - h);
  if (band && (top < band.min || top + h > band.max)) return;
  if (
    !(
      w > 0 &&
      w < width * 1.2 &&
      h > 0 &&
      h < height * 1.2 &&
      Math.abs(left) < width &&
      Math.abs(top) < height
    )
  )
    return;
  return { left: x(left), top: y(top), width: x(w), height: y(h) };
}

async function relationships(paper: Paper, part: string) {
  const doc = await paper.read('word/_rels/' + part + '.rels');
  return Array.from(doc.getElementsByTagNameNS('*', 'Relationship')).filter(
    (node) => (node.getAttribute('TargetMode') || 'Internal') === 'Internal',
  );
}

function target(links: Element[], id: string | null | undefined, kind: string) {
  return (
    id &&
    links
      .find(
        (node) => node.getAttribute('Id') === id && node.getAttribute('Type') === rel + '/' + kind,
      )
      ?.getAttribute('Target')
  );
}

async function raster(paper: Paper, anchor: Element, links: Element[]) {
  const path = target(links, first(anchor, 'blip', drawing)?.getAttributeNS(rel, 'embed'), 'image');
  if (!path || !/^media\/[\w.-]+\.(?:png|jpe?g)$/i.test(path)) return;
  const entry = paper.zip.file('word/' + path);
  if (!entry || (entry.unsafeOriginalName && entry.unsafeOriginalName !== entry.name)) return;
  // Bound decompressed bytes, not the ZIP entry's advertised compressed size.
  const stream = (
    entry as JSZip.JSZipObject & {
      internalStream(type: 'binarystring'): JSZip.JSZipStreamHelper<string>;
    }
  ).internalStream('binarystring');
  const data = await new Promise<string>((resolve, reject) => {
    let bytes = '';
    stream
      .on('data', (chunk) => {
        if (bytes.length + chunk.length > 2 * 1024 * 1024) {
          stream.pause();
          resolve('');
        } else bytes += chunk;
      })
      .on('error', reject)
      .on('end', () => resolve(bytes))
      .resume();
  });
  const mime = data.startsWith('\x89PNG\r\n\x1a\n')
    ? 'png'
    : data.startsWith('\xff\xd8\xff')
      ? 'jpeg'
      : '';
  return mime ? 'data:image/' + mime + ';base64,' + btoa(data) : undefined;
}

function coverLayout(paper: Paper, section: Element, margin: (name: string) => number) {
  const rows = Array.from(paper.body.children).filter(
    (node) => node.localName === 'p' || node.localName === 'tbl',
  );
  const art = first(rows[0], 'anchor', wp);
  const coverEnd = rows[7];
  if (
    !art ||
    !coverEnd ||
    !Array.from(coverEnd.getElementsByTagNameNS(word, 'br')).some(
      (node) => node.getAttributeNS(word, 'type') === 'page',
    )
  )
    return;
  const grid = Number(first(section, 'docGrid')?.getAttributeNS(word, 'linePitch')) || 360;
  const coverStyle = rectangle(art, margin('left'), margin('top'));
  if (!coverStyle) return;
  const boxes: Box[] = [];
  // Read only the DrawingML choice, never its duplicate VML fallback.
  for (const anchor of Array.from(coverEnd.getElementsByTagNameNS(wp, 'anchor'))) {
    const content = first(anchor, 'txbxContent');
    const body = first(anchor, 'bodyPr', '*');
    const rect = rectangle(anchor, margin('left'), margin('top') + 7 * grid);
    if (!content || !body || !rect) return;
    boxes.push({
      runs: runs(content),
      style: {
        ...rect,
        paddingLeft: size(Number(body.getAttribute('lIns')) / 635),
        paddingTop: size(Number(body.getAttribute('tIns')) / 635),
        paddingBottom: size(Number(body.getAttribute('bIns')) / 635),
        alignItems: body.getAttribute('anchor') === 'ctr' ? 'center' : 'flex-start',
      },
    });
  }
  if (
    boxes.length !== 4 ||
    !boxes.some((box) =>
      box.runs
        .map((run) => run.text)
        .join('')
        .includes('导师'),
    )
  )
    return;
  return { art, coverStyle, boxes };
}

export async function speedUpPages(paper: Paper): Promise<SpeedUpLayout | undefined> {
  const section = first(paper.body, 'sectPr');
  const page = first(section, 'pgSz');
  if (
    Number(page?.getAttributeNS(word, 'w')) !== width ||
    Number(page?.getAttributeNS(word, 'h')) !== height
  )
    return;
  const margins = first(section, 'pgMar');
  const margin = (name: string) => Number(margins?.getAttributeNS(word, name));
  const titlePage = first(section, 'titlePg');
  const cover = titlePage ? coverLayout(paper, section!, margin) : undefined;
  if (titlePage && !cover) return;
  try {
    const links = await relationships(paper, 'document.xml');
    async function band(kind: 'header' | 'footer') {
      const ref = Array.from(section!.getElementsByTagNameNS(word, kind + 'Reference')).find(
        (e) => e.getAttributeNS(word, 'type') === 'default',
      );
      const part = target(links, ref?.getAttributeNS(rel, 'id'), kind);
      if (!part || !part.startsWith(kind) || !/^(?:header|footer)\d+\.xml$/.test(part)) return;
      const doc = await paper.read('word/' + part);
      // The page number field is outside the tutor paragraph. The watermark
      // is a VML shape, unrelated to the branded DrawingML band.
      const paragraph = Array.from(doc.documentElement.children).find(
        (p) => p.localName === 'p' && first(p, 'anchor', wp),
      );
      const anchor = first(paragraph, 'anchor', wp);
      if (!anchor || !paragraph) return;
      // Only our newly authored stationery may omit the cover. Ordinary
      // documents retain their own headers and the standard reader fallback.
      const identity = first(anchor, 'docPr', wp);
      const marker = 'Syntara Speed Up ' + kind;
      if (
        !cover &&
        identity?.getAttribute('name') !== marker &&
        identity?.getAttribute('descr') !== marker
      )
        return;
      const limits =
        kind === 'header'
          ? { min: 0, max: margin('top') }
          : { min: height - margin('bottom'), max: height };
      const style = rectangle(anchor, margin('left'), margin(kind), limits);
      if (!style) return;
      const src = await raster(paper, anchor, await relationships(paper, part));
      return src ? { art: { src, style }, runs: runs(paragraph) } : undefined;
    }
    const [src, header, footer] = await Promise.all([
      cover && raster(paper, cover.art, links),
      band('header'),
      band('footer'),
    ]);
    if ((cover && !src) || !header || !footer) return;
    return {
      cover: cover && src ? { src, style: cover.coverStyle } : undefined,
      boxes: cover?.boxes ?? [],
      header: header.art,
      footer: footer.art,
      heading: header.runs,
      tutor: cover ? footer.runs : [],
      firstNumber: Number(first(section, 'pgNumType')?.getAttributeNS(word, 'start') ?? 1),
    };
  } catch {
    // A missing optional part should leave the ordinary lesson reader usable.
    return;
  }
}

function textRuns(items: Run[]) {
  return items.map(({ style, text }, i) => (
    <span key={i} style={style}>
      {text}
    </span>
  ));
}

export function SpeedUpCover({ layout }: { layout: SpeedUpLayout }) {
  return (
    <div className="speed-up-sheet">
      {layout.cover && <img {...layout.cover} alt="" />}
      {layout.boxes.map(({ runs, style }, i) => (
        <div className="speed-up-box" key={i} style={style}>
          <span>{textRuns(runs)}</span>
        </div>
      ))}
    </div>
  );
}

export function SpeedUpRunning({ layout, page }: { layout: SpeedUpLayout; page: number }) {
  if (page <= 1 && layout.cover) return null;
  return (
    <div className="speed-up-sheet" aria-hidden="true">
      <img {...layout.header} alt="" />
      <img {...layout.footer} alt="" />
      <div className="speed-up-heading">{textRuns(layout.heading)}</div>
      <div className="speed-up-tutor">{textRuns(layout.tutor)}</div>
      <div className="speed-up-number">{layout.firstNumber + page - 1}</div>
    </div>
  );
}
