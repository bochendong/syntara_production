import { getDocument, GlobalWorkerOptions, type PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  pageParagraphs,
  runningText,
  type PdfLine,
  type Region,
  type Paragraph,
} from './handout-flow';
import { setBuilderLine } from './handout-math';
import { templateHandout } from './handout-template';
import { MAX_CHAT_FILE_BYTES } from './chat-files';
import { writeParagraphs } from '../ai/workspace-word';

GlobalWorkerOptions.workerSrc = workerUrl;
export type ImportedParagraph = Paragraph & {
  page?: number;
  picture?: { bytes: ArrayBuffer; width: number; height: number };
};

async function linesFor(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 1 });
  await page.getOperatorList();
  const { items } = await page.getTextContent();
  const glyphs = items
    .flatMap((item) => {
      if (!('str' in item) || !item.str.trim()) return [];
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      const font = page.commonObjs.has(item.fontName)
        ? page.commonObjs.get(item.fontName).name
        : '';
      const str = /MSBM|Doublestruck/i.test(font)
        ? item.str.replace(/[NZQRC]/g, (c) => 'ℕℤℚℝℂ'['NZQRC'.indexOf(c)])
        : item.str;
      return [{ x, y, size: item.height, width: item.width, str, extension: /CMEX/i.test(font) }];
    })
    .sort((a, b) => Math.round(a.y * 10) - Math.round(b.y * 10) || a.x - b.x);
  const rows: PdfLine[] = [];
  for (let i = 0; i < glyphs.length; ) {
    const start = i,
      first = glyphs[i++];
    // A large extensible brace, fraction or multi-line display is a single
    // visual block. The PDF's character map alone cannot reconstruct it.
    const brace = first.str.trim().charCodeAt(0);
    const reach =
      brace === 26 || brace === 27 ? 24 : brace === 8 ? 13 : Math.max(first.size * 0.48, 6);
    while (i < glyphs.length && glyphs[i].y - first.y <= reach) i++;
    const row = glyphs.slice(start, i).sort((a, b) => a.x - b.x);
    const main = row.reduce((a, b) => (a.size > b.size ? a : b));
    let text = '',
      right = 0;
    for (const item of row) {
      let value = item.str.trim();
      const small = item.size < main.size * 0.85;
      if (small && item.y < main.y - 1)
        value = value.replace(/[0-9+c∗]/g, (c) => '⁰¹²³⁴⁵⁶⁷⁸⁹⁺ᶜ∗'['0123456789+c∗'.indexOf(c)]);
      if (small && item.y > main.y + 1)
        value = value.replace(/\d/g, (c) => '₀₁₂₃₄₅₆₇₈₉'[Number(c)]);
      if (text && item.x - right > main.size * 0.13 && !small) text += ' ';
      text += value;
      right = item.x + item.width;
    }
    text = text
      .replace(/\s+([.,;!?])/g, '$1')
      .replace(/∈\s*(\{?)\s*\//g, '∉ $1')
      .replace(/\/\s*∈/g, '∉')
      .replace(/\b([A-Z]) \(/g, '$1(')
      .replace(/\s+([}:])/g, '$1')
      .replace(/′′/g, '”')
      .replace(/\s+/g, ' ')
      .trim();
    const art =
      Array.from(text).some((c) => c.charCodeAt(0) < 32 || c === '�') ||
      /[⌣⌢]/.test(text) ||
      /(?:\d+\.\s.*){2}/.test(text);
    rows.push({
      text,
      x: row[0].x,
      extent: glyphs[i - 1].y,
      right: row.reduce((r, g) => Math.max(r, g.x + g.width), 0),
      y: main.y,
      size: main.size,
      art,
      equation: art ? setBuilderLine(row, text) : undefined,
    });
  }
  return rows;
}

async function draw(page: PDFPageProxy) {
  const original = page.getViewport({ scale: 1 });
  const scale = Math.min(3, 2800 / Math.max(original.width, original.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return { canvas, scale };
}

// Trim only empty pixels. Preserve diagrams and notation in their original
// proportions while Word lays out all surrounding paragraphs independently.
async function crop(
  { canvas, scale }: Awaited<ReturnType<typeof draw>>,
  region: Region,
  optional = false,
) {
  const top = Math.max(0, Math.floor(region.top * scale));
  const h = Math.min(canvas.height, Math.ceil(region.bottom * scale)) - top;
  if (h <= 0) return;
  const w = canvas.width;
  const pixels = canvas.getContext('2d')!.getImageData(0, top, w, h).data;
  let left = w,
    right = 0,
    first = h,
    last = 0,
    ink = 0;
  const x0 = Math.max(0, Math.floor((region.left ?? 0) * scale));
  const x1 = Math.min(w, Math.ceil((region.right ?? w) * scale));
  for (let y = 0; y < h; y++) {
    for (let x = x0; x < x1; x++) {
      const k = (y * w + x) * 4;
      if (Math.min(pixels[k], pixels[k + 1], pixels[k + 2]) >= 205) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      first = Math.min(first, y);
      last = y;
      ink++;
    }
  }
  if (
    last <= first ||
    right <= left ||
    (optional && (last - first < scale * 19 || ink < scale * scale * 200))
  )
    return;
  const out = document.createElement('canvas');
  out.width = right - left + 5;
  out.height = last - first + 5;
  const context = out.getContext('2d')!;
  context.fillStyle = 'white';
  context.fillRect(0, 0, out.width, out.height);
  context.drawImage(
    canvas,
    left,
    top + first,
    right - left + 1,
    last - first + 1,
    2,
    2,
    right - left + 1,
    last - first + 1,
  );
  const blob = await new Promise<Blob>((resolve, reject) =>
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('图表转换失败。')))),
  );
  const ratio = Math.min(
    (out.height > scale * 140 ? 0.92 : 1.12) / scale,
    456 / out.width,
    480 / out.height,
  );
  return { bytes: await blob.arrayBuffer(), width: out.width * ratio, height: out.height * ratio };
}

export async function convertPdfHandout(
  file: File,
  course: string,
  progress: (value: string) => void,
  ai?: import('./handout-ai').OrganizeOptions,
) {
  const task = getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await task.promise;
    if (ai?.slides) return await slideHandout(pdf, file, course, ai);
    const pages: PdfLine[][] = [],
      heights: number[] = [];
    let size = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      ai?.signal.throwIfAborted();
      progress('正在识别正文 ' + n + ' / ' + pdf.numPages);
      const page = await pdf.getPage(n);
      heights.push(page.getViewport({ scale: 1 }).height);
      const lines = await linesFor(page);
      pages.push(lines);
      size += lines.reduce((sum, l) => sum + l.text.length, 0);
      page.cleanup();
      if (size > 600000 || n > 200) throw new Error('文件过长，请按章节拆分后再转换。');
    }
    const clean = runningText(pages, heights);
    const sizes = clean.pages
      .flat()
      .map((l) => l.size)
      .sort((a, b) => a - b);
    const base = sizes[Math.floor(sizes.length / 2)] || 11;
    const name = file.name.replace(/\.pdf$/i, '');
    const blocks: ImportedParagraph[] = [];
    let bytes = 0;
    for (const [i, lines] of clean.pages.entries()) {
      ai?.signal.throwIfAborted();
      progress('正在排版 ' + (i + 1) + ' / ' + pdf.numPages);
      const page = await pdf.getPage(i + 1);
      const image = await draw(page);
      const top = pages[i][0] !== lines[0] ? pages[i][0].y + base : 0;
      const bottom = pages[i].at(-1) !== lines.at(-1) ? pages[i].at(-1)!.y - base : heights[i];
      const parts: ImportedParagraph[] = pageParagraphs(lines, base, top, bottom);
      const gaps: Region[] = [];
      for (let j = 0; j <= lines.length; j++) {
        const a = j ? (lines[j - 1].extent ?? lines[j - 1].y) + base * 0.8 : top;
        const b = j < lines.length ? lines[j].y - base : bottom;
        if (
          b - a > 3 * base &&
          !parts.some((p) => p.region && p.region.top < b && p.region.bottom > a)
        )
          gaps.push({ top: a, bottom: b });
      }
      for (const gap of gaps) {
        const picture = await crop(image, gap, true);
        if (!picture) continue;
        const next = parts.findIndex((p) => (p.y ?? Infinity) >= gap.bottom);
        parts.splice(next < 0 ? parts.length : next, 0, {
          role: 'boundary',
          text: '',
          region: gap,
          picture,
        });
      }
      for (const part of parts) {
        if (part.region) {
          const picture = part.picture ?? (await crop(image, part.region));
          if (!picture) throw new Error('第 ' + (i + 1) + ' 页图表无法识别，请使用 Word 原稿。');
          bytes += picture.bytes.byteLength;
          if (bytes > MAX_CHAT_FILE_BYTES) throw new Error('图表过多，请按章节拆分后再转换。');
          blocks.push({ ...part, picture });
        } else blocks.push(part);
      }
      image.canvas.width = 0;
      page.cleanup();
    }
    if (!blocks.some((b) => b.text))
      throw new Error('未识别到正文，请上传带文字层的 PDF 或 Word 原稿。');
    if (clean.title && blocks[0].role === 'title') blocks[0].role = 'section';
    if (blocks[0].role !== 'title' || clean.title)
      blocks.unshift({ role: 'title', text: clean.title || name });
    // Attach a floated diagram and caption to their nearest explicit
    // reference, before a following definition changes the topic.
    for (let i = 1; i < blocks.length; i++) {
      const title =
        blocks[i].caption && blocks[i].text.match(/^(?:Figure|Table|图|表)\s*\d+/i)?.[0];
      if (!title || !blocks[i - 1].picture) continue;
      for (let j = i - 2; j >= Math.max(0, i - 12); j--) {
        if (blocks[j].role === 'title' || blocks[j].role === 'section') break;
        if (blocks[j].text.includes(title + '.')) {
          if (j < i - 2) blocks.splice(j + 1, 0, ...blocks.splice(i - 1, 2));
          break;
        }
      }
    }
    const data = await writeParagraphs(
      blocks.map((p) => p.text.replace(/[\r\n]/g, ' ')).join('\n'),
    );
    return templateHandout(new File([data], name + '.docx'), course, 'template', blocks, ai);
  } finally {
    await task.destroy();
  }
}
async function slideHandout(
  pdf: import('pdfjs-dist').PDFDocumentProxy,
  file: File,
  course: string,
  ai: import('./handout-ai').OrganizeOptions,
) {
  const sections = await (await import('./handout-slides')).readSlides(pdf, ai);
  const blocks: ImportedParagraph[] = [];
  let bytes = 0;
  for (const section of sections) {
    ai.signal.throwIfAborted();
    blocks.push({
      role: blocks.length ? 'section' : 'title',
      text: section.title,
      page: section.start,
    });
    for (const item of section.items) {
      ai.signal.throwIfAborted();
      if (item.kind === 'figure') {
        const page = await pdf.getPage(item.page);
        const view = page.getViewport({ scale: 1 });
        const image = await draw(page);
        const [left, top, right, bottom] = item.box;
        const picture = await crop(image, {
          left: (left * view.width) / 1000,
          top: (top * view.height) / 1000,
          right: (right * view.width) / 1000,
          bottom: (bottom * view.height) / 1000,
        });
        image.canvas.width = 0;
        page.cleanup();
        if (!picture) throw Error('第 ' + item.page + ' 页图形范围无法识别，请重试。');
        bytes += picture.bytes.byteLength;
        if (bytes > MAX_CHAT_FILE_BYTES) throw Error('图形过多，请按章节拆分课件。');
        const ratio = Math.min(420 / picture.width, 206 / picture.height);
        picture.width *= ratio;
        picture.height *= ratio;
        if (picture.bytes.byteLength <= 44000) {
          const png =
            'data:image/png;base64,' + btoa(String.fromCharCode(...new Uint8Array(picture.bytes)));
          (ai.figures ??= new Map()).set(blocks.length, png);
        }
        blocks.push({ role: 'boundary', text: '', picture, page: item.page });
        if (!item.text.trim()) continue;
      }
      if (item.kind === 'code') {
        for (const line of item.text.split(/\r?\n/)) {
          if (line.trim()) blocks.push({ role: 'code', text: line.trimEnd(), page: item.page });
        }
        continue;
      }
      const formula = item.kind === 'formula';
      const role = item.kind === 'figure' || item.kind === 'formula' ? 'body' : item.kind;
      const text = item.text.trim().replace(/[\r\n]+/g, ' ');
      blocks.push({
        role,
        text: formula && !text.includes('$') ? '$' + text + '$' : text,
        displayMath: formula,
        page: item.page,
      });
    }
  }
  if (!blocks.some((b) => b.picture || !['title', 'section'].includes(b.role)))
    throw Error('未找到可整理的教学内容。');
  ai.origins = blocks.map(({ role, text, page }) => ({ role, text, page }));
  ai.progress('正在排版推导、例题和图形…');
  const data = await writeParagraphs(blocks.map((b) => b.text).join('\n'));
  return templateHandout(
    new File([data], file.name.replace(/\.pdf$/i, '.docx')),
    course,
    'template',
    blocks,
    ai,
  );
}
