import { useEffect, useRef, useState } from 'react';
import {
  getDocument,
  GlobalWorkerOptions,
  TextLayer,
  type PDFDocumentProxy,
  type RenderTask,
} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

// Only allocate a canvas for pages in or near the viewport.
function PdfPage({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    const node = host.current!;
    const measure = () => {
      if (window.innerWidth > 1) setWidth(node.clientWidth);
    };
    const resize = new ResizeObserver(measure);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          measure();
          resize.observe(node);
        } else {
          resize.disconnect();
          setWidth(0);
        }
      },
      { root: node.closest('.cp-pdf'), rootMargin: '500px 0px' },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      resize.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!width) return;
    const node = host.current!;
    let cancelled = false;
    let task: RenderTask | undefined;
    let text: TextLayer | undefined;
    async function draw() {
      const page = await pdf.getPage(number);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const scale = width / base.width;
      const viewport = page.getViewport({ scale });
      node.style.aspectRatio = String(base.width / base.height);
      const density = Math.min(
        window.devicePixelRatio || 1,
        4096 / Math.max(width, viewport.height),
      );
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(width * density);
      canvas.height = Math.floor(viewport.height * density);
      const overlay = document.createElement('div');
      overlay.className = 'cp-text-layer';
      overlay.style.setProperty('--total-scale-factor', String(scale * page.userUnit));
      node.replaceChildren(canvas, overlay);
      task = page.render({ canvas, viewport, transform: [density, 0, 0, density, 0, 0] });
      await task.promise;
      if (cancelled) return;
      text = new TextLayer({
        container: overlay,
        viewport,
        textContentSource: page.streamTextContent(),
      });
      await text.render().catch(() => undefined);
    }
    draw().catch(() => {
      if (!cancelled) setError(true);
    });
    return () => {
      cancelled = true;
      task?.cancel();
      text?.cancel();
      node.replaceChildren();
    };
  }, [pdf, number, width]);
  return error ? (
    <p role="alert">第 {number} 页加载失败</p>
  ) : (
    <div className="cp-sheet" data-page={number} ref={host} aria-label={'第 ' + number + ' 页'} />
  );
}

export default function PdfPreview({ file, zoom }: { file: File; zoom: number }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    let task: ReturnType<typeof getDocument> | undefined;
    async function load() {
      const data = await file.arrayBuffer();
      if (cancelled) return;
      task = getDocument({ data });
      const doc = await task.promise;
      if (!cancelled) setPdf(doc);
    }
    load().catch((cause) => {
      if (!cancelled)
        setError(
          cause.name === 'PasswordException'
            ? '请先解锁加密 PDF 再打开。'
            : 'PDF 无法打开，请检查文件是否完整。',
        );
    });
    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [file]);
  return (
    <div className="cp-pdf">
      {error ? (
        <p role="alert">{error}</p>
      ) : !pdf ? (
        <p role="status">正在打开 PDF…</p>
      ) : (
        <div style={{ width: zoom + '%' }}>
          {Array.from({ length: pdf.numPages }, (_, index) => (
            <PdfPage key={index} pdf={pdf} number={index + 1} />
          ))}
        </div>
      )}
    </div>
  );
}
