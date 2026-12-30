import { preparePhotoAnswer } from '../../../../../lib/problem-bank/photo-answer';
import type { PhotoAnswerImage } from '../../data/local-problem-grading';
import type { Mark } from '../../data/paper-ink';
import { paintStroke } from '../../lib/ink-stroke';
import { markStroke } from '../../lib/paper-strokes';

export type InkSubmission = {
  context: PhotoAnswerImage[];
  images: PhotoAnswerImage[];
  points?: number;
};
export type AnswerInk = {
  has: (label?: string) => boolean;
  capture: (label?: string) => Promise<InkSubmission>;
  clear: (label?: string) => void;
};

export const answerAnchor = (label?: string) => 'answer:' + JSON.stringify(label ?? null);
export const supportsAnswerInk = (kind: string) =>
  ['text', 'blanks', 'table', 'short_answer', 'proof', 'calculation', 'fill_blank'].includes(kind);

const scale = 2;
const pageHeight = 1100 * scale;

// Snapshot logical content, never the viewport. Neither the offscreen review
// panels nor the annotation layer covering the whole page belong in the crop.
async function raster(node: HTMLElement) {
  const { toCanvas } = await import('html-to-image');
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  if (!node.isConnected || !width || !height || height > (pageHeight * 4) / scale)
    throw new Error('作答区域尚未准备好或内容过长，无法完整截图。');
  await Promise.all(Array.from(node.querySelectorAll('img'), (image) => image.decode()));
  return toCanvas(node, {
    width,
    height,
    pixelRatio: scale,
    backgroundColor: '#fff',
    skipFonts: true,
    style: { margin: '0', position: 'relative', inset: 'auto', transform: 'none', zoom: '1' },
    filter: (child) =>
      !(
        child instanceof Element &&
        child.matches(
          '.hl-review, [inert], .exam-scratchpad, .paper-surface, .paper-selection, .ink-eraser-cursor, .ts-caret, .ts-sel, .we-entry, .sr-only, [data-v2-local-selection-caret], .bank-marks',
        )
      ),
  });
}

// Replay Word ink at export resolution, independent of the reader zoom.
function paint(canvas: HTMLCanvasElement, marks: Mark[]) {
  const ctx = canvas.getContext('2d')!;
  for (const mark of marks) {
    if (mark.tool !== 'pen') continue;
    ctx.save();
    ctx.scale(canvas.width / mark.width, scale);
    paintStroke(ctx, markStroke(mark));
    ctx.restore();
  }
}

// Reviews share the draft's height. Never include the extra whitespace
// reserved for previous feedback or every resubmission grows the frame.
function trimFooter(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  let i = pixels.length - 4;
  while (i >= 0 && pixels[i] === 255 && pixels[i + 1] === 255 && pixels[i + 2] === 255) i -= 4;
  if (i < 0) throw new Error('未能读取笔迹，请检查作答后重试。');
  const bottom = Math.floor(i / (4 * width)) + 1 + 6 * scale;
  if (bottom >= height) return canvas;
  const crop = document.createElement('canvas');
  crop.width = width;
  crop.height = bottom;
  crop.getContext('2d')!.drawImage(canvas, 0, 0);
  return crop;
}

async function pages(blocks: HTMLCanvasElement[], name: string, limit: number, maxBytes?: number) {
  if (!blocks.length) return [];
  const width = Math.max(...blocks.map((b) => b.width));
  const gap = 16;
  const height = blocks.reduce((h, b) => h + b.height + gap, -gap);
  if (limit < 1) throw new Error('题目和作答超过四张图片，请缩短作答后重试。');
  const rows = Math.max(pageHeight, Math.ceil(height / limit));
  const result: PhotoAnswerImage[] = [];
  for (let top = 0; top < height; top += rows) {
    const sheet = document.createElement('canvas');
    sheet.width = width;
    sheet.height = Math.min(rows, height - top);
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, sheet.height);
    let y = -top;
    for (const block of blocks) {
      ctx.drawImage(block, 0, y);
      y += block.height + gap;
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      sheet.toBlob(
        (value) => (value ? resolve(value) : reject(new Error('无法保存完整作答，请重试。'))),
        'image/png',
      ),
    );
    result.push(
      await preparePhotoAnswer(
        new File([blob], name + (result.length + 1) + '.jpg', { type: blob.type }),
        maxBytes,
      ),
    );
  }
  return result;
}

export async function captureAnswerInk(
  root: HTMLElement,
  marks: Mark[],
  label?: string,
  points?: number,
): Promise<InkSubmission> {
  const unit = Array.from(root.querySelectorAll<HTMLElement>('.wl-response-unit')).find(
    (node) => node.dataset.part === label,
  );
  const draft = unit?.querySelector<HTMLElement>(
    '.hl-unit:not([data-review]) .hl-draft:not([inert])',
  );
  if (
    !unit ||
    !draft ||
    unit.querySelector('.bank-grid-opening, [role="alert"]') ||
    !marks.some((m) => m.tool === 'pen')
  )
    throw new Error('请返回作答，等试题加载完成后再提交。');
  await document.fonts.ready;
  const prompt = Array.from(root.querySelectorAll<HTMLElement>('[data-ink-prompt]')).filter(
    (node) => !node.dataset.inkPrompt || node.dataset.inkPrompt === label,
  );
  const content = await raster(draft);
  paint(content, marks);
  const blocks = [];
  for (const node of prompt) blocks.push(await raster(node));
  const context = await pages(blocks, '题目_', 2);
  const images = await pages(
    [trimFooter(content)],
    '手写答题区_',
    4 - context.length,
    label ? 180 * 1024 : undefined,
  );
  if (!draft.isConnected) throw new Error('题目已切换，请重新提交。');
  return { context, images, points };
}
