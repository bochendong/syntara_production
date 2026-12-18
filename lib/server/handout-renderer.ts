import JSZip from 'jszip';
import { WorkspaceApiError } from './native-workspace-files';

const maxPdf = 20 * 1024 * 1024;
export async function renderPresentation(bytes: Buffer, signal: AbortSignal) {
  const endpoint = process.env.HANDOUT_RENDERER_URL;
  if (!endpoint) throw Error('Renderer unavailable');
  const zip = await JSZip.loadAsync(bytes).catch(() => null);
  if (!zip?.file('ppt/presentation.xml') || zip.file(/vbaProject\.bin$/i).length)
    throw new WorkspaceApiError(400, '请选择未加密、不含宏的 PPTX 文件。');
  const count = zip.file(/^ppt\/slides\/slide\d+\.xml$/).length;
  if (!count || count > 200)
    throw new WorkspaceApiError(400, '请提供 1 至 200 页的课件，过长时请按章拆分。');
  const form = new FormData();
  form.append(
    'files',
    new Blob([new Uint8Array(bytes)], {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    }),
    'slides.pptx',
  );
  form.append('exportNotesPages', 'false');
  form.append('exportHiddenSlides', 'false');
  const res = await fetch(new URL('/forms/libreoffice/convert', endpoint), {
    method: 'POST',
    body: form,
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(50000)]),
  });
  if (!res.ok || !res.body || !res.headers.get('content-type')?.startsWith('application/pdf'))
    throw Error('Invalid renderer response');
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > maxPdf) {
      await reader.cancel();
      throw new WorkspaceApiError(413, '转换后的文件超过 20 MB，请压缩图片或分章上传。');
    }
    chunks.push(value);
  }
  const pdf = Buffer.concat(chunks);
  if (pdf.toString('ascii', 0, 5) !== '%PDF-') throw Error('Invalid PDF');
  const { getDocumentProxy } = await import('unpdf');
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const pageCount = doc.numPages;
  await doc.destroy();
  if (!pageCount || pageCount > 200)
    throw new WorkspaceApiError(400, '请检查课件是否包含可见页面，最多支持 200 页。');
  return { pdf, pageCount };
}
