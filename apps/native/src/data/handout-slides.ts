import { type PDFDocumentProxy } from 'pdfjs-dist';
import {
  handoutBatch,
  checkSlidePlan,
  checkSlideRange,
  questionFrame,
  questionFigure,
  type SlideSection,
} from '../../../../lib/handout-plan';
import type { OrganizeOptions } from './handout-ai';

export async function readSlides(pdf: PDFDocumentProxy, ai: OrganizeOptions) {
  if (ai.slidePlan) return checkSlideRange(1, pdf.numPages, ai.slidePlan).sections;
  const result: SlideSection[] = [];
  let pageBytes = 0;
  ai.pages = pdf.numPages <= 60 ? [] : undefined;
  const pending: { id: number; text: string; image: string; footer: string }[] = [];
  const send = async (count: number) => {
    const slides = pending.splice(0, count);
    const batch = handoutBatch.parse({
      context: '',
      blocks: slides.map(({ id, text }) => ({ id, text, kind: 'body', locked: false })),
      pages: slides.map((s) => s.image),
    });
    ai.signal.throwIfAborted();
    ai.progress(
      'AI 正在整理幻灯片 ' + slides[0].id + '–' + slides.at(-1)!.id + ' / ' + pdf.numPages,
    );
    const response = await ai.request(batch);
    ai.signal.throwIfAborted();
    for (const section of checkSlidePlan(batch, response).sections) {
      const frame = questionFrame(section);
      if (frame) {
        const i = frame.page - batch.blocks[0].id;
        const question = handoutBatch.parse({
          context: '',
          blocks: [batch.blocks[i]],
          pages: [slides[i].image],
        });
        ai.progress('正在核对第 ' + frame.page + ' 页题图与解答…');
        const checked = checkSlidePlan(question, await ai.request(question));
        ai.signal.throwIfAborted();
        const picture = questionFigure(checked.sections);
        frame.figure.page = picture.page;
        frame.figure.box = picture.box;
      }
      result.push(section);
    }
  };
  if (pdf.numPages > 200) throw Error('课件过长，请按章节拆分后再整理。');
  for (let id = 1; id <= pdf.numPages; id++) {
    ai.signal.throwIfAborted();
    const page = await pdf.getPage(id);
    const unit = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 1220 / Math.max(unit.width, unit.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const { items } = await page.getTextContent();
    const strings = items.flatMap((item) => ('str' in item ? [item.str] : []));
    const text = strings
      .join(' ')
      .replace(/[\p{Cc}\s]+/gu, ' ')
      .trim()
      .slice(0, 860);
    const footer =
      items
        .flatMap((item) =>
          'str' in item &&
          unit.convertToViewportPoint(item.transform[4], item.transform[5])[1] > unit.height * 0.93
            ? [item.str]
            : [],
        )
        .join(' ')
        .match(/\b\d{1,3}\s*\/\s*\d{1,3}\b/)?.[0]
        .replace(/\s/g, '') ?? '';
    let image = canvas.toDataURL('image/jpeg', 0.88);
    if (image.length > 300000) image = canvas.toDataURL('image/jpeg', 0.65);
    if (image.length > 500000) throw Error('幻灯片图像过大，请压缩后重试。');
    pageBytes += image.length;
    if (pageBytes > 8000000) ai.pages = undefined;
    ai.pages?.push(image);
    canvas.width = 0;
    page.cleanup();
    if (
      pending.length &&
      (pending.length >= 10 || pending.reduce((n, s) => n + s.image.length, image.length) > 3200000)
    ) {
      // Avoid splitting a reveal sequence across requests.
      let split = pending.length;
      while (footer && split > 0 && pending[split - 1].footer === footer) split--;
      await send(split || pending.length);
    }
    pending.push({ id, text, footer, image });
  }
  if (pending.length) await send(pending.length);
  return result;
}
