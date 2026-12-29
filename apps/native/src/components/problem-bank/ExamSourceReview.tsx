import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  Scan,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ProblemDraftItem } from '../../data/platform-api-client';
import { fileDigest } from '../../lib/file-digest';
import type { NotebookProblemImageAsset } from '../../../../../lib/problem-bank/schema';
import './exam-source-review.css';

type Props = {
  problem: ProblemDraftItem;
  file?: File;
  onFile: (file: File) => void;
  onSave: (content: Record<string, unknown>) => Promise<void>;
  onSelectionChange?: (pending: boolean) => void;
  busy: boolean;
};

type Content = Record<string, unknown> & { assets?: { images?: NotebookProblemImageAsset[] } };
type Part = { label: string; content: Content };
type Point = { x: number; y: number };
type Selection = Point & { width: number; height: number };
type Image = Pick<NotebookProblemImageAsset, 'src' | 'mimeType' | 'width' | 'height'>;

// Keep coordinates normalized to the rendered page, independent of zoom and scrolling.
function point(event: PointerEvent<HTMLDivElement>): Point {
  const bounds = event.currentTarget.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)),
    y: Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)),
  };
}

function region(a: Point, b: Point): Selection {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

function crop(img: HTMLImageElement, rect: Selection): Image {
  const x = Math.floor(rect.x * img.naturalWidth);
  const y = Math.floor(rect.y * img.naturalHeight);
  const width = Math.min(img.naturalWidth, Math.ceil((rect.x + rect.width) * img.naturalWidth)) - x;
  const height =
    Math.min(img.naturalHeight, Math.ceil((rect.y + rect.height) * img.naturalHeight)) - y;
  if (width < 8 || height < 8) throw Error('选区太小，请重新框选。');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('无法读取选区，请重试。');
  ctx.drawImage(img, x, y, width, height, 0, 0, width, height);
  let src = canvas.toDataURL('image/png');
  if (src.length > 2_000_000) src = canvas.toDataURL('image/jpeg', 0.92);
  if (src.length > 2_000_000 || !src.startsWith('data:image/'))
    throw Error('题图过大，请缩小框选范围。');
  return {
    src,
    width,
    height,
    mimeType: src.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
  };
}

export function ExamSourceReview(props: Props) {
  const { problem, busy } = props;
  const [open, setOpen] = useState(false);
  if (!problem.pdfDigest) return null;
  const start = problem.pageStart;
  const end = problem.pageEnd;
  return (
    <section className="esr" aria-label="核对原卷">
      <button
        type="button"
        className="esr-toggle"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen(!open)}
      >
        <FileSearch size={17} />
        核对原卷
        {start && (
          <span>
            第 {start}
            {end && end > start ? '–' + end : ''} 页
          </span>
        )}
        <ChevronDown size={16} />
      </button>
      {open && <SourceFile key={problem.id + problem.pdfDigest + problem.updatedAt} {...props} />}
    </section>
  );
}

function SourceFile(props: Props) {
  const [selected, setSelected] = useState<File>();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const source = props.file ?? selected;
  if (source) return <Reader {...props} file={source} />;

  async function verify(candidate?: File) {
    if (!candidate || checking || props.busy) return;
    setError('');
    if (!/\.pdf$/i.test(candidate.name) || !candidate.size || candidate.size > 10 * 1024 * 1024) {
      setError('请选择不超过 10 MB 的原卷 PDF。');
      return;
    }
    setChecking(true);
    try {
      const digest = await fileDigest(await candidate.arrayBuffer());
      if (!input.current?.isConnected) return;
      if (digest !== props.problem.pdfDigest?.toLowerCase()) {
        setError('这份文件与导入的原卷不一致，请选择同一份 PDF。');
        return;
      }
      setSelected(candidate);
      props.onFile(candidate);
    } catch {
      setError('无法在本机核验文件，请重新选择。');
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="esr-file">
      <p>重新选择导入时的 PDF，仅在本机核对，不会重新上传。</p>
      <input
        hidden
        type="file"
        accept=".pdf,application/pdf"
        ref={input}
        onChange={(event) => {
          void verify(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={checking || props.busy}
        onClick={() => input.current?.click()}
      >
        {checking ? '正在核验…' : '选择原卷'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Reader({ file, problem, busy, onSave, onSelectionChange }: Props & { file: File }) {
  const first = Math.max(1, problem.pageStart || 1);
  const [page, setPage] = useState(first);
  const [pages, setPages] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [selecting, setSelecting] = useState(false);
  return (
    <>
      <div className="esr-tools">
        <div>
          <button
            type="button"
            aria-label="上一页"
            disabled={busy || page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </button>
          <span aria-live="polite">
            {page} / {pages || '…'}
          </span>
          <button
            type="button"
            aria-label="下一页"
            disabled={busy || page >= pages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
          {page !== first && (
            <button type="button" disabled={busy} onClick={() => setPage(first)}>
              回到本题
            </button>
          )}
          {page !== 1 && (
            <button type="button" disabled={busy} onClick={() => setPage(1)}>
              首页
            </button>
          )}
        </div>
        <div>
          <button
            type="button"
            aria-label="缩小"
            disabled={zoom <= 75}
            onClick={() => setZoom(zoom - 25)}
          >
            <ZoomOut />
          </button>
          <button type="button" aria-label="恢复原始缩放" onClick={() => setZoom(100)}>
            {zoom}%
          </button>
          <button
            type="button"
            aria-label="放大"
            disabled={zoom >= 300}
            onClick={() => setZoom(zoom + 25)}
          >
            <ZoomIn />
          </button>
          <button
            type="button"
            aria-pressed={selecting}
            disabled={busy}
            onClick={() => setSelecting(!selecting)}
          >
            <Scan />
            {selecting ? '退出框选' : '框选题图'}
          </button>
        </div>
      </div>
      <SourcePage
        key={page}
        {...{ file, problem, busy, onSave, onSelectionChange, page, zoom, selecting, setPages }}
      />
    </>
  );
}

function SourcePage({
  file,
  problem,
  busy,
  onSave,
  onSelectionChange,
  page,
  zoom,
  selecting,
  setPages,
}: Pick<Props, 'problem' | 'busy' | 'onSave' | 'onSelectionChange'> & {
  file: File;
  page: number;
  zoom: number;
  selecting: boolean;
  setPages: (count: number) => void;
}) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  const [box, setBox] = useState<Selection>();
  const [preview, setPreview] = useState<Image>();
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<(Point & { id: number }) | null>(null);
  const pending = !!box;
  useEffect(() => {
    if (!pending || !onSelectionChange) return;
    onSelectionChange(true);
    return () => onSelectionChange(false);
  }, [pending, onSelectionChange]);

  useEffect(() => {
    let active = true;
    void import('../../data/workspace-pdf')
      .then(({ readPdfPage }) => (active ? readPdfPage(file, page, true) : undefined))
      .then((result) => {
        if (!active || !result) return;
        setPages(result.pages);
        if (!result.image) throw Error();
        setSrc('data:image/jpeg;base64,' + result.image);
      })
      .catch(() => {
        if (active) setError('无法显示这一页，请检查原卷或切换页码。');
      });
    return () => {
      active = false;
    };
  }, [file, page, setPages]);

  function clear() {
    drag.current = null;
    setPreview(undefined);
    setBox(undefined);
    setError('');
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId || !image.current) return;
    const rect = region(drag.current, point(event));
    drag.current = null;
    setBox(rect);
    try {
      setPreview(crop(image.current, rect));
    } catch (err) {
      setBox(undefined);
      setError(err instanceof Error ? err.message : '无法生成题图，请重新框选。');
    }
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!src && !error && <p role="status">正在打开原卷…</p>}
      {src && (
        <>
          {selecting && <p>在原页拖动框选题图。退出框选即可滚动页面。</p>}
          <div className="esr-view">
            <div
              className="esr-page"
              data-selecting={selecting && !busy}
              style={{ width: zoom + '%' }}
              onPointerDown={(event) => {
                if (
                  !selecting ||
                  busy ||
                  !event.isPrimary ||
                  event.button !== 0 ||
                  !image.current?.naturalWidth
                )
                  return;
                clear();
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { ...point(event), id: event.pointerId };
              }}
              onPointerMove={(event) => {
                if (drag.current?.id === event.pointerId)
                  setBox(region(drag.current, point(event)));
              }}
              onPointerUp={finish}
              onLostPointerCapture={(event) => {
                if (drag.current?.id === event.pointerId) clear();
              }}
            >
              <img ref={image} src={src} draggable={false} alt={'原卷第 ' + page + ' 页'} />
              {box && (
                <span
                  style={{
                    left: box.x * 100 + '%',
                    top: box.y * 100 + '%',
                    width: box.width * 100 + '%',
                    height: box.height * 100 + '%',
                  }}
                />
              )}
            </div>
          </div>
          {preview && <FigurePreview {...{ problem, busy, page, preview, clear, onSave }} />}
        </>
      )}
    </>
  );
}

function FigurePreview({
  problem,
  busy,
  page,
  preview,
  clear,
  onSave,
}: Pick<Props, 'problem' | 'busy' | 'onSave'> & {
  page: number;
  preview: Image;
  clear: () => void;
}) {
  const [part, setPart] = useState(-1);
  const [replace, setReplace] = useState(-1);
  const root: Content = problem.publicContent;
  const parts: Part[] = root.type === 'multipart' && Array.isArray(root.parts) ? root.parts : [];
  const target = parts[part]?.content ?? root;
  const images = target.assets?.images ?? [];
  const previous = images[replace];
  const full = !previous && images.length >= 8;

  async function save() {
    if (busy || full || previous?.role === 'explanation') return;
    const figure: NotebookProblemImageAsset = {
      ...preview,
      id: previous?.id ?? crypto.randomUUID(),
      role: previous?.role ?? (part === -1 && parts.length ? 'context' : 'question'),
      pageNumber: page,
      alt: '原卷第 ' + page + ' 页题图',
    };
    const next = [...images];
    next[previous ? replace : next.length] = figure;
    const changed = { ...target, assets: { ...target.assets, images: next } };
    await onSave(
      part === -1
        ? changed
        : {
            ...root,
            parts: parts.map((entry, index) =>
              index === part ? { ...entry, content: changed } : entry,
            ),
          },
    );
  }

  return (
    <div className="esr-preview">
      <strong>题图预览</strong>
      <button type="button" disabled={busy} onClick={clear}>
        清除选区
      </button>
      <img alt="即将保存的题图" src={preview.src} />
      <p>请确认图中没有答案、批注或个人信息。</p>
      <div>
        {parts.length > 0 && (
          <select
            aria-label="题图位置"
            disabled={busy}
            value={part}
            onChange={(event) => {
              setPart(Number(event.target.value));
              setReplace(-1);
            }}
          >
            <option value={-1}>本题共用图</option>
            {parts.map((entry, index) => (
              <option key={index} value={index}>
                小问 {entry.label}
              </option>
            ))}
          </select>
        )}
        {images.length > 0 && (
          <select
            aria-label="添加或替换题图"
            disabled={busy}
            value={replace}
            onChange={(event) => setReplace(Number(event.target.value))}
          >
            <option value={-1}>新增题图</option>
            {images.map(
              (entry, index) =>
                entry.role !== 'explanation' && (
                  <option key={index} value={index}>
                    替换第 {index + 1} 张
                    {entry.pageNumber ? ' · 第 ' + entry.pageNumber + ' 页' : ''}
                  </option>
                ),
            )}
          </select>
        )}
        <button
          type="button"
          className="esr-save"
          disabled={busy || full}
          onClick={() => void save()}
        >
          {previous ? '替换题图' : '保存题图'}
        </button>
      </div>
      {full && <p role="alert">这里已有 8 张图，请选择替换或更换位置。</p>}
    </div>
  );
}
