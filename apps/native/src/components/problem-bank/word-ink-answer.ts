import { preparePhotoAnswer } from '../../../../../lib/problem-bank/photo-answer';
import type { PhotoAnswerImage } from '../../data/local-problem-grading';
import type { Mark } from '../../data/paper-ink';
import { paintStroke } from '../../lib/ink-stroke';
import { markStroke } from '../../lib/paper-strokes';

export type InkSubmission = {
  context: PhotoAnswerImage[];
  images: PhotoAnswerImage[];
  points?: number;
  scope?: 'sheet' | 'box';
  label?: string;
};
export type AnswerInk = {
  has: (label?: string) => boolean;
  capture: (label?: string) => Promise<InkSubmission>;
  clear: (label?: string) => void;
};

// Read older answer-relative strokes, but always write new ones on the page.
export const answerAnchor = (label?: string) => 'answer:' + JSON.stringify(label ?? null);
export const supportsAnswerInk = (kind: string) =>
  ['text', 'blanks', 'table', 'short_answer', 'proof', 'calculation', 'fill_blank'].includes(kind);

type Rect = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
type Layer = { anchor: string; rect: Rect };
const overlaps = (a: Rect, b: Rect) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

function layers(root: HTMLElement, marks: Mark[]) {
  const anchors = new Set(marks.map((mark) => mark.anchor));
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      '.word-ink-sheet:not([data-note]) > [data-ink-anchor], [data-legacy-ink]',
    ),
  )
    .filter((node) => !node.hasAttribute('data-legacy-ink') || anchors.has(node.dataset.inkAnchor!))
    .map((node) => ({ anchor: node.dataset.inkAnchor!, rect: node.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width && rect.height);
}

// Compare normalized page points with the rendered frame in the same coordinate
// system. This also works for spread columns, zoom and continuation sheets.
export function inkInFrame(layers: Layer[], marks: Mark[], frame: Rect, zoom: number) {
  const regions = new Map(
    layers.filter((l) => overlaps(l.rect, frame)).map((l) => [l.anchor, l.rect]),
  );
  return marks.filter((mark) => {
    const rect = regions.get(mark.anchor);
    if (!rect || mark.frame !== undefined) return false;
    const height = mark.anchor.startsWith('answer:') ? mark.height * zoom : rect.height;
    return mark.points.some((p) => {
      const x = rect.left + p.x * rect.width - frame.left;
      const y = rect.top + p.y * height - frame.top;
      return x >= 0 && y >= 0 && x <= frame.width && y <= frame.height;
    });
  });
}

export function frameMarks(box: HTMLElement, marks: Mark[], singleSheetQuestion = false) {
  const root = box.closest<HTMLElement>('.wl-pages');
  if (!root || !marks.length) return [];
  const bounds = root.getBoundingClientRect();
  if (!bounds.width) return [];
  return inkInFrame(
    layers(root, marks),
    marks,
    singleSheetQuestion ? bounds : box.getBoundingClientRect(),
    bounds.width / root.offsetWidth,
  );
}

const scale = 2;
async function snapshot(
  node: HTMLElement,
  bounds: Rect,
  crop: Rect,
  zoom: number,
  regions: Layer[],
  marks: Mark[],
  name: string,
  compact: boolean,
) {
  const { toCanvas } = await import('html-to-image');
  const width = Math.round(crop.width / zoom),
    height = Math.round(crop.height / zoom);
  const x = (bounds.left - crop.left) / zoom,
    y = (bounds.top - crop.top) / zoom;
  // Keep the measured block boxes in flow but skip cloning off-page editors,
  // tables and backgrounds for every captured sheet.
  const outside = new Set<Node>();
  for (const block of node.querySelectorAll('[data-unit], .wl-page-background, .wl-running')) {
    if (!overlaps(block.getBoundingClientRect(), crop)) outside.add(block);
  }
  // Rasterize the printed DOM in logical units. Use the full layout width
  // even when only one column of a spread is inside the image viewport.
  const canvas = await toCanvas(node, {
    width,
    height,
    pixelRatio: scale,
    backgroundColor: '#fff',
    skipFonts: true,
    style: {
      margin: '0',
      position: 'relative',
      inset: 'auto',
      zoom: '1',
      width: node.offsetWidth + 'px',
      height: node.offsetHeight + 'px',
      transformOrigin: '0 0',
      transform: 'translate(' + x + 'px,' + y + 'px)',
    },
    // Submission locks the entry, but the visible draft still belongs in
    // the screenshot. Inactive drafts and reviews must stay excluded.
    filter: (child) =>
      !(child.parentNode && outside.has(child.parentNode)) &&
      !(
        child instanceof Element &&
        child.matches(
          '.word-ink-sheet,.hl-review,[inert]:not(.hl-entry),.paper-surface,.paper-selection,.ink-eraser-cursor,.ts-caret,.ts-sel,.we-entry,.sr-only,[data-v2-local-selection-caret],.bank-grid-skeleton,.hl-feedback',
        )
      ),
  });
  const ctx = canvas.getContext('2d')!;
  const visible = new Map(
    regions.filter((r) => overlaps(r.rect, crop)).map((r) => [r.anchor, r.rect]),
  );
  for (const mark of marks) {
    const rect = visible.get(mark.anchor);
    if (!rect || mark.frame !== undefined) continue;
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate((rect.left - crop.left) / zoom, (rect.top - crop.top) / zoom);
    const sheet = {
      width: rect.width / zoom,
      height: mark.anchor.startsWith('answer:') ? mark.height : rect.height / zoom,
    };
    ctx.beginPath();
    ctx.rect(0, 0, sheet.width, sheet.height);
    ctx.clip();
    paintStroke(ctx, markStroke(mark, sheet));
    ctx.restore();
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error('无法保存完整作答，请重试。'))),
      'image/png',
    ),
  );
  return preparePhotoAnswer(
    new File([blob], name + '.jpg', { type: blob.type }),
    compact ? 180 * 1024 : undefined,
  );
}

export async function captureAnswerInk(
  box: HTMLElement,
  marks: Mark[],
  scope: 'sheet' | 'box',
  label?: string,
  points?: number,
): Promise<InkSubmission> {
  await document.fonts.ready;
  const root = box.closest<HTMLElement>('.wl-pages');
  if (
    !root ||
    !box.isConnected ||
    box.closest('[data-review], [aria-busy="true"]') ||
    box.querySelector('[role="alert"]')
  )
    throw new Error('请返回作答，等试题加载完成后再提交。');
  const bounds = root.getBoundingClientRect();
  const zoom = bounds.width / root.offsetWidth;
  const frame = box.getBoundingClientRect();
  if (!zoom || !frame.height) throw new Error('作答区域尚未准备好。');
  const regions = layers(root, marks);
  const images: PhotoAnswerImage[] = [];
  if (scope === 'box') {
    // Never include a neighbouring handout exercise, even on the same sheet.
    const step = 1100 * zoom;
    if (frame.height > step * 4) throw new Error('作答框超过四页，请缩短作答。');
    for (let offset = 0; offset < frame.height; offset += step) {
      const crop = {
        left: frame.left,
        top: frame.top + offset,
        width: frame.width,
        height: Math.min(step, frame.height - offset),
      };
      images.push(
        await snapshot(
          box,
          frame,
          crop,
          zoom,
          regions,
          marks,
          '讲义作答框_' + (images.length + 1),
          true,
        ),
      );
    }
  } else {
    const prompts = Array.from(root.querySelectorAll<HTMLElement>('[data-ink-prompt]'))
      .filter((node) => !node.dataset.inkPrompt || node.dataset.inkPrompt === label)
      .map((node) => node.getBoundingClientRect());
    const sheets = regions.filter(
      ({ anchor, rect }) =>
        anchor.startsWith('page:') &&
        (!label || overlaps(rect, frame) || prompts.some((prompt) => overlaps(rect, prompt))),
    );
    if (!sheets.length || sheets.length > 4)
      throw new Error('无法完整截图，请检查试题和作答是否在四页以内。');
    for (const { rect } of sheets) {
      images.push(
        await snapshot(
          root,
          bounds,
          rect,
          zoom,
          regions,
          marks,
          '试卷_' + (images.length + 1),
          !!label,
        ),
      );
    }
  }
  if (!box.isConnected || Math.abs(root.getBoundingClientRect().width - bounds.width) > 1)
    throw new Error('试卷已切换或缩放，请重新提交。');
  return { scope, label, context: [], images, points };
}
