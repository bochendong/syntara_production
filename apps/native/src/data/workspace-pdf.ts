import { getDocument, GlobalWorkerOptions, type PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

async function pageText(page: PDFPageProxy) {
  const content = await page.getTextContent();
  return content.items
    .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
    .join('')
    .trim();
}

export async function pdfSearchText(file: File) {
  const task = getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    let size = 0;
    while (pages.length < Math.min(200, pdf.numPages) && size < 600000) {
      const page = await pdf.getPage(pages.length + 1);
      const text = await pageText(page);
      pages.push(text);
      size += text.length;
      page.cleanup();
    }
    return { pages, total: pdf.numPages };
  } finally {
    await task.destroy();
  }
}

// Only render the requested page, including diagrams and scanned pages. Return
// extracted text even when the chat's image budget is exhausted.
export async function readPdfPage(file: File, number: number, visual: boolean) {
  const task = getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(number);
    const text = await pageText(page);
    let image: string | undefined;
    if (visual) {
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: Math.min(3, 1500 / Math.max(base.width, base.height)),
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      image = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
    }
    return { text, image, pages: pdf.numPages };
  } finally {
    await task.destroy();
  }
}
