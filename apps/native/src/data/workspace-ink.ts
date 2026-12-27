import { decodeNotebook, encodeNotebook } from '../lib/ink-notebook';
import { MAX_CHAT_IMAGES } from './chat-images';
import { renderHandwritingPage } from './handwriting-answer';
import {
  redrawInk,
  INK_WIDTH,
  notebookPageHeight,
  type HandwritingPage,
} from './handwriting-draft';
import type { WorkspaceRecord } from './workspace-files';

export function inkFile(id: string, name: string, page: HandwritingPage) {
  const blob = encodeNotebook({
    key: id,
    pages: [{ ...page, size: 'A4' }],
    activePageId: page.imageId,
  });
  return new File([blob], name, { type: blob.type });
}

async function notebookPage(id: string, file: Blob, page: number) {
  const { pages } = await decodeNotebook(id, file);
  const sheet = pages[page - 1];
  if (!sheet) throw new Error();
  return { sheet, pages: pages.length };
}

export async function readInkPage(id: string, file: Blob, page: number, visual: boolean) {
  const { sheet, pages } = await notebookPage(id, file, page);
  if (!visual) return { text: '', pages, needsImage: true };
  const canvas = document.createElement('canvas');
  if (!renderHandwritingPage(canvas, sheet, notebookPageHeight(sheet)))
    return { text: '本页没有笔迹。', pages };
  return {
    text: '',
    image: canvas.toDataURL('image/jpeg', 0.83).split(',')[1],
    pages,
    needsImage: true,
  };
}

// The original notebook search includes blank pages as white JPEGs.
export async function inkSearchImage(id: string, file: Blob, page: number) {
  const { sheet, pages } = await notebookPage(id, file, page);
  const canvas = document.createElement('canvas');
  canvas.width = INK_WIDTH;
  canvas.height = notebookPageHeight(sheet);
  const pen = canvas.getContext('2d')!;
  redrawInk(pen, sheet.strokes, canvas.height);
  pen.globalCompositeOperation = 'destination-over';
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, INK_WIDTH, canvas.height);
  const dataBase64 = canvas.toDataURL('image/jpeg', 0.86).split(',')[1];
  if (!dataBase64 || dataBase64.length > 2800000) throw new Error();
  return { dataBase64, pages };
}

export async function inkAttachments(row: WorkspaceRecord, file: Blob) {
  const { pages } = await decodeNotebook(row.id, file);
  const canvas = document.createElement('canvas');
  const images: File[] = [];
  for (const [index, page] of pages.entries()) {
    if (!renderHandwritingPage(canvas, page, notebookPageHeight(page))) continue;
    if (images.length >= MAX_CHAT_IMAGES)
      throw new Error('手写笔记超过 ' + MAX_CHAT_IMAGES + ' 页，请分批导出为图片后添加。');
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('无法读取手写笔记。');
    images.push(new File([blob], row.name + ' - 第' + (index + 1) + '页.png', { type: blob.type }));
  }
  if (!images.length) throw new Error('这份手写笔记还没有笔迹。');
  return images;
}
