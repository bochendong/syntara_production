import { createHash } from 'node:crypto';
import { createIsomorphicCanvasFactory, getDocumentProxy } from 'unpdf';
import { z } from 'zod';
import type {
  NotebookProblemImageAsset,
  NotebookProblemImportDraft,
  NotebookProblemPublicContent,
} from '@/lib/problem-bank/schema';

const coordinate = z.number().int().min(0).max(1000);
const cropSchema = z
  .object({
    page: z.number().int().positive(),
    box: z.tuple([coordinate, coordinate, coordinate, coordinate]),
    part: z.string().min(1).max(40).optional(),
  })
  .strict();

type Crop = z.infer<typeof cropSchema>;
type Pdf = Awaited<ReturnType<typeof getDocumentProxy>>;
type Figure = Pick<Crop, 'page' | 'box'> & {
  id: string;
  result?: NotebookProblemImageAsset | string;
};
type Attachment = {
  draft: NotebookProblemImportDraft;
  target: NotebookProblemPublicContent;
  figure: Figure;
};

const MAX_PAGE_EDGE = 2800;
const MAX_PAGES = 16;
const MAX_CROPS = 32;
// Data URLs count towards the two-million-byte import envelope, including reused figures.
const MAX_SRC_LENGTH = 450_000;
const MAX_TOTAL_LENGTH = 1_500_000;

function report(draft: NotebookProblemImportDraft, message: string) {
  const error = '试卷配图：' + message;
  if (!draft.validationErrors.includes(error)) draft.validationErrors.push(error);
}

async function renderPage(pdf: Pdf, number: number, signal: AbortSignal) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const page = await pdf.getPage(number);
  try {
    signal.throwIfAborted();
    const natural = page.getViewport({ scale: 1 });
    const scale = MAX_PAGE_EDGE / Math.max(natural.width, natural.height);
    const viewport = page.getViewport({ scale });
    const width = Math.round(viewport.width);
    const height = Math.round(viewport.height);
    if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= MAX_PAGE_EDGE)) {
      throw new Error('Invalid PDF dimensions');
    }
    const canvas = createCanvas(width, height);
    const task = page.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      viewport,
      annotationMode: 0, // Omit PDF notes, marked answers and form annotations.
      background: '#ffffff',
    });
    const cancel = () => task.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try {
      await task.promise;
      signal.throwIfAborted();
      return { data: canvas.data(), width, height };
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  } finally {
    page.cleanup();
  }
}

async function cropImage(
  page: Awaited<ReturnType<typeof renderPage>>,
  figure: Figure,
): Promise<NotebookProblemImageAsset | string> {
  const { default: sharp } = await import('sharp');
  const [x1, y1, x2, y2] = figure.box;
  const left = Math.floor((page.width * x1) / 1000);
  const top = Math.floor((page.height * y1) / 1000);
  const width = Math.ceil((page.width * x2) / 1000) - left;
  const height = Math.ceil((page.height * y2) / 1000) - top;
  if (width < 20 || height < 20 || width * height > 3_800_000)
    return '裁剪尺寸不合适，请调整选区。';
  const region = sharp(page.data, { raw: { width: page.width, height: page.height, channels: 4 } })
    .extract({ left, top, width, height })
    .removeAlpha();
  let image = await region.clone().png().toBuffer();
  let mimeType = 'image/png';
  if ((image.length * 4) / 3 > MAX_SRC_LENGTH) {
    image = await region.webp({ lossless: true }).toBuffer();
    mimeType = 'image/webp';
  }
  const prefix = 'data:' + mimeType + ';base64,';
  if (prefix.length + Math.ceil(image.length / 3) * 4 > MAX_SRC_LENGTH)
    return '图片数据过大，请缩小裁剪范围或单独添加图片。';
  if ((await sharp(image).stats()).channels.every((c) => c.min >= 250))
    return '选区为空白，请核对图的位置。';
  return {
    id: figure.id,
    sourceImageId: figure.id,
    role: 'question',
    alt: 'Question figure',
    pageNumber: figure.page,
    src: prefix + image.toString('base64'),
    mimeType,
    width,
    height,
  };
}

async function renderFigures(
  bytes: Buffer,
  pages: Map<number, Map<string, Figure>>,
  signal: AbortSignal,
) {
  const CanvasFactory = await createIsomorphicCanvasFactory(() => import('@napi-rs/canvas'));
  signal.throwIfAborted();
  const pdf = await getDocumentProxy(new Uint8Array(bytes), {
    CanvasFactory,
    verbosity: 0,
    useWorkerFetch: false,
    isEvalSupported: false,
    stopAtErrors: true,
    maxImageSize: 16_000_000,
    canvasMaxAreaInBytes: 32_000_000,
  });
  try {
    // A single page raster is live at a time. Repeated references reuse a single encoded crop.
    for (const [number, figures] of pages) {
      signal.throwIfAborted();
      if (number > pdf.numPages) continue;
      const page = await renderPage(pdf, number, signal).catch(() => null);
      if (!page) continue;
      for (const figure of figures.values()) {
        signal.throwIfAborted();
        figure.result = await cropImage(page, figure).catch(() => '裁剪失败，请核对原图。');
      }
    }
  } finally {
    await pdf.destroy();
  }
}

/** Rectangles use thousandths of the displayed physical PDF page, from its top left. */
export async function attachExamFigures(
  bytes: Buffer,
  drafts: NotebookProblemImportDraft[],
  pageCount: number,
  signal: AbortSignal,
): Promise<NotebookProblemImportDraft[]> {
  if (!drafts.some((d) => d.sourceMeta.figureCrops !== undefined)) return drafts;
  signal.throwIfAborted();
  const pages = new Map<number, Map<string, Figure>>();
  const jobs: Attachment[] = [];
  const validFile = bytes.length > 0 && bytes.length <= 50 * 1024 * 1024;
  const hash = validFile ? createHash('sha256').update(bytes).digest('hex').slice(0, 16) : '';
  const output = drafts.map((original) => {
    const crops = original.sourceMeta.figureCrops;
    if (crops === undefined || (Array.isArray(crops) && !crops.length)) return original;
    const draft = {
      ...original,
      validationErrors: [...original.validationErrors],
      publicContent: structuredClone(original.publicContent),
    };
    if (!validFile) {
      report(draft, '原卷为空或超过 50 MiB，请检查文件。');
      return draft;
    }
    if (!Array.isArray(crops) || crops.length > 8) {
      report(draft, '每道题请提供至多 8 个裁剪框。');
      return draft;
    }
    for (const entry of crops) {
      const parsed = cropSchema.safeParse(entry);
      if (!parsed.success) {
        report(draft, '请核对页码、小问编号和裁剪框，坐标须为 0 至 1000 的整数。');
        continue;
      }
      const { page, box, part } = parsed.data;
      if (!Number.isSafeInteger(pageCount) || page > pageCount) {
        report(draft, '请核对原卷页码，首页为第 1 页。');
        continue;
      }
      const [left, top, right, bottom] = box;
      if (right <= left || bottom <= top) {
        report(draft, '请按左、上、右、下的顺序填写有效裁剪框。');
        continue;
      }
      let target = draft.publicContent;
      if (part !== undefined) {
        const matches =
          target.type === 'multipart' ? target.parts.filter((p) => p.label === part) : [];
        if (matches.length !== 1) {
          report(draft, '找不到唯一对应的小问，请核对配图的小问编号。');
          continue;
        }
        target = matches[0].content;
      }
      if (jobs.length >= MAX_CROPS || (!pages.has(page) && pages.size >= MAX_PAGES)) {
        report(draft, '一次最多处理 16 页、32 张配图，请分批导入。');
        continue;
      }
      const id = 'exam-crop-' + hash + '-' + page + '-' + box.join('-');
      const figures = pages.get(page) ?? new Map<string, Figure>();
      let figure = figures.get(id);
      if (!figure) {
        // Prevent one large crop or a set of tiles from exposing the full page.
        const area = (right - left) * (bottom - top);
        let total = area;
        for (const {
          box: [x, y, r, b],
        } of figures.values())
          total += (r - x) * (b - y);
        if (area > 550_000 || total > 700_000) {
          report(draft, '第 ' + page + ' 页的裁剪范围过大，请只框选题目需要的图。');
          continue;
        }
        figure = { id, page, box };
        figures.set(id, figure);
        pages.set(page, figures);
      }
      jobs.push({ draft, target, figure });
    }
    return draft;
  });
  if (!jobs.length) return output;
  try {
    await renderFigures(bytes, pages, signal);
  } catch {
    // A PDF load error leaves the requests unresolved. Report only safe details below.
    signal.throwIfAborted();
  }
  signal.throwIfAborted();
  const imageBytes = (content: NotebookProblemPublicContent) =>
    (content.assets?.images ?? []).reduce((n, a) => n + Buffer.byteLength(a.src), 0);
  let totalLength = 0;
  for (const { publicContent } of drafts) {
    totalLength += imageBytes(publicContent);
    if (publicContent.type === 'multipart') {
      for (const part of publicContent.parts) totalLength += imageBytes(part.content);
    }
  }
  for (const { draft, target, figure } of jobs) {
    const image = figure.result;
    if (!image || typeof image === 'string') {
      report(draft, '第 ' + figure.page + ' 页' + (image ?? '无法读取，请核对原卷和页码。'));
      continue;
    }
    const images = target.assets?.images ?? [];
    if (images.some((a) => a.sourceImageId === image.sourceImageId && a.src === image.src))
      continue;
    if (images.some((a) => a.id === image.id) || images.length >= 8) {
      report(draft, '题图编号重复或数量已达上限，请检查已有图片。');
      continue;
    }
    if (totalLength + image.src.length > MAX_TOTAL_LENGTH) {
      report(draft, '本批次题图总量过大，请缩小选区或分批导入。');
      continue;
    }
    totalLength += image.src.length;
    target.assets = { images: [...images, { ...image }] };
  }
  return output;
}
