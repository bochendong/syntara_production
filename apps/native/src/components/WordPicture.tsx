import {
  useEffectEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Crop,
  ImageUp,
  RotateCw,
  RotateCcw,
  WrapText,
  LockKeyhole,
  LockKeyholeOpen,
  Trash2,
  Copy,
  Scissors,
  Download,
  ChevronDown,
  Check,
  FlipHorizontal2,
  FlipVertical2,
  Image as ImageIcon,
  Move,
  Undo2,
} from 'lucide-react';
import type { SuperDocInstance } from '@superdoc/react';
import { cellGroup } from './word-table';
import { AnswerTableBlocks } from './word-editor/answer-selection';
import { picture } from './WordInsertDialog';
import { ensure, type WordDoc } from './word-page-tools';
import {
  splitAtPicture,
  pictureElement,
  pictureSelector,
  pictureSize,
  readPicture,
  direct,
  localDelta,
  resized,
  cropSize,
  turn,
  uncropped,
  type Picture,
  type PictureProps,
} from './word-picture';
import './word-picture.css';

type Popup = { type: 'menu' | 'wrap' | 'rotate' | 'size'; x: number; y: number };
type Command = (doc: WordDoc, item: Picture) => Promise<void>;
function pointOf(item: Picture) {
  return { kind: 'text' as const, blockId: item.blockId, offset: item.offset };
}
function position(p: PictureProps, x: number, y: number) {
  return {
    hRelativeFrom: p.anchorData?.hRelativeFrom ?? 'margin',
    vRelativeFrom: p.anchorData?.vRelativeFrom ?? 'margin',
    marginOffset: { horizontal: x, top: y },
  };
}
function moveBy(doc: WordDoc, item: Picture, x: number, y: number) {
  const p = item.props;
  return Promise.resolve(
    doc.images.setPosition(
      {
        imageId: item.id,
        position: position(
          p,
          (p.marginOffset?.horizontal ?? 0) + x,
          (p.marginOffset?.top ?? 0) + y,
        ),
      },
      direct,
    ),
  ).then(ensure);
}
function track(
  e: PointerEvent,
  preview: (x: number, y: number, event: PointerEvent) => void,
  finish: (commit: boolean) => void,
) {
  const abort = new AbortController(),
    options = { signal: abort.signal, capture: true };
  const end = (ok: boolean) => {
    abort.abort();
    finish(ok);
  };
  window.addEventListener(
    'pointermove',
    (m) => {
      if (m.pointerId === e.pointerId) {
        m.stopImmediatePropagation();
        preview(m.clientX - e.clientX, m.clientY - e.clientY, m);
      }
    },
    options,
  );
  window.addEventListener(
    'pointerup',
    (m) => {
      if (m.pointerId === e.pointerId) end(true);
    },
    options,
  );
  window.addEventListener('pointercancel', () => end(false), options);
  window.addEventListener(
    'blur',
    (e) => {
      if (e.target === window) end(false);
    },
    options,
  );
  window.addEventListener(
    'keydown',
    (k) => {
      if (k.key === 'Escape') {
        k.preventDefault();
        k.stopImmediatePropagation();
        end(false);
      }
    },
    options,
  );
}
async function copyImage(item: Picture, save = false) {
  const { img, props } = item;
  const canvas = document.createElement('canvas');
  const { left, top, right, bottom } = { ...uncropped, ...props.crop };
  const w = (img.naturalWidth * (100 - left - right)) / 100,
    h = (img.naturalHeight * (100 - top - bottom)) / 100;
  const angle = ((props.transform?.rotation ?? 0) * Math.PI) / 180;
  canvas.width = Math.round(Math.abs(w * Math.cos(angle)) + Math.abs(h * Math.sin(angle)));
  canvas.height = Math.round(Math.abs(h * Math.cos(angle)) + Math.abs(w * Math.sin(angle)));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(angle);
  ctx.scale(props.transform?.horizontalFlip ? -1 : 1, props.transform?.verticalFlip ? -1 : 1);
  ctx.drawImage(
    img,
    (img.naturalWidth * left) / 100,
    (img.naturalHeight * top) / 100,
    w,
    h,
    -w / 2,
    -h / 2,
    w,
    h,
  );
  if (save) {
    const a = document.createElement('a');
    a.download = (props.name || '图片').replace(/\.(png|jpe?g)$/i, '') + '.png';
    a.href = canvas.toDataURL();
    a.click();
    return;
  }
  const blob = new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject())),
  );
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export function useWordPicture(
  canvas: RefObject<HTMLDivElement | null>,
  instance: SuperDocInstance | null,
  protectedBlocks: RefObject<Set<string>> | undefined,
  notice: (s: string) => void,
  changed: () => void,
) {
  const [selected, setSelected] = useState<Picture | null>(null);
  const [open, setOpen] = useState(true);
  const [popup, show] = useState<Popup | null>(null);
  const [cropping, crop] = useState(false);
  const [side, setSide] = useState<{ item: Picture; before: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const live = useRef<Picture | null>(null);
  const generation = useRef(0);
  const doc = instance?.activeEditor?.doc;
  function clear() {
    generation.current++;
    live.current = null;
    setSelected(null);
    setSide(null);
    show(null);
    crop(false);
  }
  async function select(id: string, refresh = false) {
    if (!doc || !canvas.current) return;
    const root = canvas.current;
    const ticket = ++generation.current;
    const el = pictureElement(root, id);
    if (!el) {
      if (refresh) clear();
      return;
    }
    const item = await readPicture(doc, el).catch(() => null);
    if (ticket !== generation.current || !item || !root.contains(item.element)) return;
    const guard = protectedBlocks?.current;
    if (
      guard?.has(item.blockId) ||
      (!(guard instanceof AnswerTableBlocks) &&
        guard?.has(el.closest<HTMLElement>('.ts-table')?.dataset.blockId ?? ''))
    )
      return;
    if (!refresh && guard instanceof AnswerTableBlocks) {
      const point = pointOf(item);
      instance?.ui.selection.apply({ kind: 'selection', start: point, end: point });
      instance?.focus({ preventScroll: true, restoreSelection: true });
    }
    live.current = item;
    setSelected(item);
    setSide(null);
    if (!refresh) {
      setOpen(true);
      crop(false);
    }
  }
  async function run(action: Command, item = live.current) {
    if (!doc || !item || !canvas.current || busy) return;
    const root = canvas.current;
    setBusy(true);
    show(null);
    try {
      await action(doc, item);
      changed();
      root.dispatchEvent(new Event('word-picture-change'));
      if (live.current?.id === item.id) await select(item.id, true);
    } catch {
      notice('图片操作未完成，请重新选择图片后重试。');
    } finally {
      setBusy(false);
    }
  }
  function caret(item: Picture, before: boolean) {
    if (!instance) return;
    const point = pointOf(item);
    clear();
    instance.ui.selection.apply({ kind: 'selection', start: point, end: point });
    instance.focus({ preventScroll: true, restoreSelection: false });
    if (item.props.placement === 'inline') setSide({ item, before });
  }
  function remove(item: Picture) {
    void run(async (d) => {
      ensure(await d.images.delete({ imageId: item.id }, direct));
      clear();
    }, item);
  }
  async function copy(item: Picture, cut = false, save = false) {
    show(null);
    try {
      await copyImage(item, save);
      if (cut) remove(item);
    } catch {
      notice('无法复制或保存图片，请检查浏览器权限。');
    }
  }
  const commands = useEffectEvent(() => ({ run, copy, remove, select, caret }));
  useEffect(() => {
    const root = canvas.current;
    if (!root || !instance || !doc) return;
    const abort = new AbortController(),
      options = { capture: true, signal: abort.signal };
    let pending = '',
      frame = 0;
    function synchronize() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const id = pending || live.current?.id;
        if (!id || !root) return;
        const el = pictureElement(root, id);
        if (pending && el) {
          pending = '';
          void commands().select(id);
          instance?.focus({ preventScroll: true, restoreSelection: false });
        } else if (
          !pending &&
          live.current &&
          (!el || el !== live.current.element || !live.current.img.isConnected)
        )
          void commands().select(id, true);
      });
    }
    root.addEventListener(
      'word-picture-insert',
      (e) => {
        pending = (e as CustomEvent<string>).detail;
        synchronize();
      },
      options,
    );
    const observer = new MutationObserver(synchronize);
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-sd-image-mutation-id'],
    });
    function hit(e: MouseEvent) {
      if (!(e.target instanceof Element) || !root?.contains(e.target)) return;
      if (e.target.closest('.wq-layer')) return;
      return (
        e.target.closest<HTMLElement>(pictureSelector) ??
        [...root.querySelectorAll<HTMLElement>(pictureSelector)].reverse().find((el) => {
          const r = el.getBoundingClientRect();
          return (
            e.clientX >= r.left &&
            e.clientX <= r.right &&
            e.clientY >= r.top &&
            e.clientY <= r.bottom
          );
        })
      );
    }
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (
          !(e.target instanceof Element) ||
          e.target.closest(
            '.wp-tools,.wp-popup,.wp-frame,.wr-header,.word-ribbon,[data-sd-image-resize-overlay]',
          )
        )
          return;
        const el = hit(e),
          id = el?.dataset.sdImageMutationId;
        pending = '';
        show(null);
        if (!el || !id) {
          clear();
          return;
        }
        if (live.current?.id !== id) clear();
        void commands().select(id);
        if (!el.classList.contains('ts-float') || e.button !== 0) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        instance.focus({ preventScroll: true, restoreSelection: false });
        const scale = (instance.ui.zoom.getSnapshot().value || 100) / 100;
        let dx = 0,
          dy = 0;
        track(
          e,
          (x, y) => {
            dx = x;
            dy = y;
            el.style.translate = x / scale + 'px ' + y / scale + 'px';
            const frame = root.querySelector<HTMLElement>('.wp-frame');
            if (frame) frame.style.translate = el.style.translate;
          },
          (commit) => {
            el.style.translate = '';
            const frame = root.querySelector<HTMLElement>('.wp-frame');
            if (frame) frame.style.translate = '';
            if (commit && Math.hypot(dx, dy) > 2 && live.current?.id === id)
              void commands().run((d, t) => moveBy(d, t, dx / scale, dy / scale));
          },
        );
      },
      options,
    );
    window.addEventListener(
      'contextmenu',
      (e) => {
        const id = hit(e)?.dataset.sdImageMutationId;
        if (!id) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        void commands()
          .select(id)
          .then(() => {
            if (live.current?.id === id) show({ type: 'menu', x: e.clientX, y: e.clientY });
          });
      },
      options,
    );
    window.addEventListener('resize', () => show(null), options);
    root.addEventListener('scroll', () => show(null), options);
    return () => {
      abort.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      clear();
    };
  }, [canvas, instance, doc, protectedBlocks]);
  useEffect(() => {
    const root = canvas.current;
    if (!root || !instance || !doc || (!selected && !side)) return;
    const abort = new AbortController(),
      options = { capture: true, signal: abort.signal };
    root.toggleAttribute('data-wp-active', true);
    window.addEventListener(
      'keydown',
      (e) => {
        if (
          !(e.target instanceof Element) ||
          !root.contains(e.target) ||
          e.target.closest('.wp-popup,.wq-layer')
        )
          return;
        const item = live.current;
        if (!item) {
          if (
            side &&
            e.key === 'Enter' &&
            !e.isComposing &&
            !e.shiftKey &&
            !e.ctrlKey &&
            !e.metaKey
          ) {
            e.preventDefault();
            e.stopImmediatePropagation();
            setSide(null);
            void commands().run(async (d) => {
              const start = pointOf(side.item);
              const paragraph = side.item.element.closest('.ts-para');
              const last = paragraph?.querySelectorAll('[data-run-id]');
              const atEnd = !!last && last[last.length - 1] === side.item.img;
              const blockId = await cellGroup(d, () =>
                splitAtPicture(d, side.item, side.before, atEnd),
              );
              const next = { ...start, blockId, offset: 0 };
              instance.ui.selection.apply({ kind: 'selection', start: next, end: next });
            }, side.item);
            return;
          }
          if (
            side &&
            e.key.length === 1 &&
            !e.isComposing &&
            !e.metaKey &&
            !e.ctrlKey &&
            !e.altKey
          ) {
            e.preventDefault();
            e.stopImmediatePropagation();
            insertAtPicture(e.key);
            return;
          }
          if (side && e.key === (side.before ? 'ArrowRight' : 'ArrowLeft')) {
            e.preventDefault();
            e.stopImmediatePropagation();
            void commands().select(side.item.id);
          } else if (side && e.key === (side.before ? 'Delete' : 'Backspace')) {
            e.preventDefault();
            e.stopImmediatePropagation();
            commands().remove(side.item);
          } else if (e.key.length > 1 && !['Shift', 'Process', 'Dead'].includes(e.key))
            setSide(null);
          return;
        }
        const key = e.key;
        if (['Meta', 'Control', 'Alt', 'Shift'].includes(key)) return;
        const mod = e.metaKey || e.ctrlKey;
        if (mod && ['c', 'x'].includes(key.toLowerCase()))
          void commands().copy(item, key.toLowerCase() === 'x');
        else if (mod || e.altKey) {
          clear();
          return;
        } else if (key === 'Escape' && popup) show(null);
        else if (key === 'Escape' && cropping) crop(false);
        else if (key === 'Delete' || key === 'Backspace') commands().remove(item);
        else if (key === 'ContextMenu' || (key === 'F10' && e.shiftKey)) {
          const r = item.element.getBoundingClientRect();
          show({ type: 'menu', x: r.left, y: r.top });
        } else if (key.startsWith('Arrow') && item.props.placement === 'floating')
          void commands().run((d, t) =>
            moveBy(
              d,
              t,
              Number(key === 'ArrowRight') - Number(key === 'ArrowLeft'),
              Number(key === 'ArrowDown') - Number(key === 'ArrowUp'),
            ),
          );
        else if (['ArrowLeft', 'ArrowRight', 'Escape'].includes(key))
          commands().caret(item, key !== 'ArrowRight');
        else if (key.length === 1 && !e.isComposing) {
          /* Word keeps an object selection until navigation. */
        } else {
          clear();
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      options,
    );
    // Selection offsets count only text. images.move counts the original drawing
    // as one unit when moving forward. Group both changes for a single undo.
    function insertAtPicture(text: string) {
      if (!side || !doc || !instance) return;
      const item = side.item,
        start = pointOf(item);
      const end = { ...start, offset: start.offset + text.length };
      void commands().run(async (d) => {
        await cellGroup(d, async () => {
          ensure(
            await d.insert(
              { target: { kind: 'selection', start, end: start }, value: text },
              direct,
            ),
          );
          ensure(
            await d.images.move(
              {
                imageId: item.id,
                to: {
                  kind: 'inParagraph',
                  target: { kind: 'block', nodeType: 'paragraph', nodeId: item.blockId },
                  offset: side.before ? end.offset + 1 : start.offset,
                },
              },
              direct,
            ),
          );
        });
        instance.ui.selection.apply({ kind: 'selection', start: end, end });
        if (!side.before) setSide(null);
        else
          setSide({
            item: {
              ...item,
              offset: end.offset,
              element: pictureElement(root!, item.id) ?? item.element,
            },
            before: true,
          });
      }, item);
    }
    window.addEventListener(
      'beforeinput',
      (e) => {
        if (!root.contains(e.target as Node) || !side || e.isComposing) return;
        if (e.target instanceof Element && e.target.closest('.wq-layer')) return;
        if (e.inputType === 'insertText' && e.data) {
          e.preventDefault();
          e.stopImmediatePropagation();
          insertAtPicture(e.data);
        } else setSide(null);
      },
      options,
    );
    return () => {
      abort.abort();
      root.removeAttribute('data-wp-active');
    };
  }, [selected, side, canvas, doc, instance, cropping, popup]);
  return {
    selected,
    open,
    setOpen,
    popup,
    show,
    cropping,
    crop,
    run,
    remove,
    copy,
    busy,
    side,
    canvas,
    instance,
  };
}
type Controller = ReturnType<typeof useWordPicture>;
function PictureFrame({
  item,
  controller: c,
  side,
}: {
  item: Picture;
  controller: Controller;
  side?: boolean;
}) {
  const page = item.element.closest<HTMLElement>('.ts-page');
  const ref = useRef<HTMLDivElement>(null);
  const angle = item.props.transform?.rotation ?? 0;
  useLayoutEffect(() => {
    const frame = ref.current;
    if (!page || !frame) return;
    const update = () => {
      const r = item.element.getBoundingClientRect(),
        p = page.getBoundingClientRect();
      const zoom = p.width / (parseFloat(page.style.width) || page.offsetWidth);
      if (!zoom) return;
      const { width, height } = pictureSize(item.props);
      Object.assign(frame.style, {
        left: (r.left + r.width / 2 - p.left) / zoom - width / 2 + 'px',
        top: (r.top + r.height / 2 - p.top) / zoom - height / 2 + 'px',
        width: width + 'px',
        height: height + 'px',
        rotate: angle + 'deg',
      });
      frame.style.setProperty('--wp-inverse', String(1 / zoom));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(page);
    observer.observe(item.element);
    const redraw = new MutationObserver(update);
    redraw.observe(page.closest('.ts-root') ?? page, {
      attributes: true,
      attributeFilter: ['style', 'data-sd-worker-dom-commit'],
    });
    return () => {
      observer.disconnect();
      redraw.disconnect();
    };
  }, [item, page, angle]);
  function drag(e: PointerEvent, button: HTMLElement, edge: string) {
    const frame = ref.current;
    if (!frame || !page || c.busy) return;
    e.stopPropagation();
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    const { width, height } = pictureSize(item.props),
      { img } = item;
    const imageId = item.id;
    const zoom =
      page.getBoundingClientRect().width / (parseFloat(page.style.width) || page.offsetWidth);
    const r = frame.getBoundingClientRect(),
      original = { ...uncropped, ...item.props.crop };
    let rotation = angle,
      size = { width, height },
      next = { ...original };
    const origin = (x: number, y: number) =>
      (Math.atan2(y - r.top - r.height / 2, x - r.left - r.width / 2) * 180) / Math.PI;
    const start = origin(e.clientX, e.clientY);
    let moved = false;
    track(
      e,
      (dx, dy, m) => {
        moved = true;
        if (edge === 'rotate') {
          const step = m.shiftKey ? 15 : 1;
          rotation = turn(Math.round((angle + origin(m.clientX, m.clientY) - start) / step) * step);
          frame.style.rotate = img.style.rotate = rotation + 'deg';
          frame.dataset.angle = rotation + '°';
          return;
        }
        const d = localDelta(dx / zoom, dy / zoom, angle);
        if (c.cropping) {
          const full = cropSize(item.props, uncropped);
          const x = (d.x * 100) / full.width,
            y = (d.y * 100) / full.height;
          const clamp = (value: number, other: number) => Math.min(99 - other, Math.max(0, value));
          next = {
            left: clamp(original.left + (edge.includes('w') ? x : 0), original.right),
            right: clamp(original.right - (edge.includes('e') ? x : 0), original.left),
            top: clamp(original.top + (edge.includes('n') ? y : 0), original.bottom),
            bottom: clamp(original.bottom - (edge.includes('s') ? y : 0), original.top),
          };
          size = cropSize(item.props, next);
        } else size = resized(width, height, d.x, d.y, edge);
        frame.style.width = size.width + 'px';
        frame.style.height = size.height + 'px';
        frame.style.translate =
          (edge.includes('w') ? width - size.width : 0) +
          'px ' +
          (edge.includes('n') ? height - size.height : 0) +
          'px';
      },
      (ok) => {
        frame.style.translate = '';
        frame.style.width = width + 'px';
        frame.style.height = height + 'px';
        frame.style.rotate = img.style.rotate = angle + 'deg';
        delete frame.dataset.angle;
        if (!ok || !moved || !frame.isConnected) return;
        void c.run(async (d) => {
          if (edge === 'rotate')
            return ensure(await d.images.rotate({ imageId, angle: rotation }, direct));
          await cellGroup(d, async () => {
            if (c.cropping) ensure(await d.images.crop({ imageId, crop: next }, direct));
            ensure(await d.images.setSize({ imageId, size }, direct));
            if (item.props.placement === 'floating' && (edge.includes('w') || edge.includes('n')))
              await moveBy(
                d,
                item,
                edge.includes('w') ? width - size.width : 0,
                edge.includes('n') ? height - size.height : 0,
              );
          });
        }, item);
      },
    );
  }
  const startDrag = useEffectEvent((e: PointerEvent, button: HTMLElement, edge: string) =>
    drag(e, button, edge),
  );
  useLayoutEffect(() => {
    // The editor captures presses in the page margin before React's
    // delegated handler. This also covers the handle outside the image.
    const press = (e: PointerEvent) => {
      const button =
        e.target instanceof Element ? e.target.closest<HTMLElement>('[data-wp-edge]') : null;
      if (button?.dataset.wpEdge && ref.current?.contains(button) && e.button === 0)
        startDrag(e, button, button.dataset.wpEdge);
    };
    window.addEventListener('pointerdown', press, true);
    return () => window.removeEventListener('pointerdown', press, true);
  }, []);
  if (!page) return null;
  return createPortal(
    <div
      ref={ref}
      className="wp-frame"
      data-side={side === undefined ? undefined : side ? 'before' : 'after'}
      data-crop={c.cropping || undefined}
    >
      {side === undefined && (
        <>
          {!c.cropping && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="旋转图片"
              className="wp-turn"
              data-wp-edge="rotate"
            >
              <RotateCw size={16} />
            </button>
          )}
          {['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((edge) => (
            <button
              tabIndex={-1}
              key={edge}
              type="button"
              className="wp-grip"
              aria-label={(c.cropping ? '裁剪' : '调整大小') + ' ' + edge}
              style={{
                left: edge.includes('w') ? '0' : edge.includes('e') ? '100%' : '50%',
                top: edge.includes('n') ? '0' : edge.includes('s') ? '100%' : '50%',
                cursor: edge + '-resize',
              }}
              data-wp-edge={edge}
            />
          ))}
        </>
      )}
    </div>,
    page,
  );
}

const wraps = [
  ['inline', '嵌入型'],
  ['Square', '四周型'],
  ['Tight', '紧密型'],
  ['Through', '穿越型'],
  ['TopAndBottom', '上下型'],
  ['behind', '衬于文字下方'],
  ['front', '浮于文字上方'],
] as const;
type Wrap = (typeof wraps)[number][0];
async function wrap(doc: WordDoc, t: Picture, mode: Wrap) {
  const imageId = t.id,
    images = doc.images;
  await cellGroup(doc, async () => {
    if (mode === 'inline') {
      if (t.props.placement !== 'inline') ensure(await images.convertToInline({ imageId }, direct));
      return;
    }
    if (t.props.placement === 'inline') ensure(await images.convertToFloating({ imageId }, direct));
    const type = mode === 'front' || mode === 'behind' ? 'None' : mode;
    ensure(await images.setWrapType({ imageId, type }, direct));
    ensure(
      await images.setAnchorOptions({ imageId, options: { behindDoc: mode === 'behind' } }, direct),
    );
  });
}

function Measure({
  label,
  value,
  apply,
}: {
  label: string;
  value: number;
  apply: (n: number) => void;
}) {
  const shown = Number(((value * 2.54) / 96).toFixed(2));

  return (
    <label>
      {label}
      <span>
        <input
          aria-label={'图片' + label}
          type="number"
          min=".1"
          max="55"
          step="0.01"
          key={shown}
          defaultValue={shown}
          onBlur={(e) => {
            const n = Number(e.currentTarget.value);
            if (n >= 0.1 && n <= 55 && n !== shown) apply((n * 96) / 2.54);
            else e.currentTarget.value = String(shown);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.currentTarget.value = String(shown);
              e.currentTarget.blur();
            }
          }}
        />
        厘米
      </span>
    </label>
  );
}
export function PictureTools({
  item,
  controller: c,
  visible,
}: {
  item: Picture;
  controller: Controller;
  visible: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null),
    pop = useRef<HTMLDivElement>(null);
  const { props, id: imageId } = item;
  const fixedCell = !!item.element.closest('.word-canvas[data-answer-grid]');
  const { width, height } = pictureSize(props);
  const lock = props.lockAspectRatio !== false;
  const { popup, show, run } = c;
  useLayoutEffect(() => {
    const el = pop.current;
    if (!el || !popup) return;
    el.style.left = Math.max(4, Math.min(popup.x, innerWidth - el.offsetWidth - 6)) + 'px';
    el.style.top = Math.max(4, Math.min(popup.y, innerHeight - el.offsetHeight - 6)) + 'px';
    function close(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        show(null);
      }
    }
    window.addEventListener('keydown', close, true);
    return () => window.removeEventListener('keydown', close, true);
  }, [popup, show]);
  function menu(button: HTMLElement, type: Popup['type']) {
    const r = button.getBoundingClientRect();
    show(popup?.type === type ? null : { type, x: r.left, y: r.bottom + 4 });
  }
  function replace() {
    show(null);
    picker.current?.click();
  }
  function crop() {
    show(null);
    c.setOpen(true);
    c.crop(!c.cropping);
  }
  function size(w: number, h: number) {
    void run(async (d) =>
      ensure(await d.images.setSize({ imageId, size: { width: w, height: h } }, direct)),
    );
  }
  const sizes = (
    <div className="wp-sizes">
      <div>
        <Measure
          label="高度"
          value={height}
          apply={(h) => size(lock ? (width * h) / height : width, h)}
        />
        <Measure
          label="宽度"
          value={width}
          apply={(w) => size(w, lock ? (height * w) / width : height)}
        />
      </div>
      <button
        type="button"
        title="锁定纵横比"
        aria-label="锁定纵横比"
        aria-pressed={lock}
        onClick={() => {
          void run(async (d) =>
            ensure(await d.images.setLockAspectRatio({ imageId, locked: !lock }, direct)),
          );
        }}
      >
        {lock ? <LockKeyhole /> : <LockKeyholeOpen />}
      </button>
    </div>
  );
  function resetCrop() {
    void run(async (d) =>
      cellGroup(d, async () => {
        ensure(await d.images.resetCrop({ imageId }, direct));
        ensure(await d.images.setSize({ imageId, size: cropSize(props, uncropped) }, direct));
      }),
    );
    c.crop(false);
  }
  function rotate(delta: number) {
    void run(async (d) =>
      ensure(
        await d.images.rotate(
          { imageId, angle: turn((props.transform?.rotation ?? 0) + delta) },
          direct,
        ),
      ),
    );
  }
  function flip(horizontal: boolean) {
    void run(async (d) =>
      ensure(
        await d.images.flip(
          {
            imageId,
            ...(horizontal
              ? { horizontal: !props.transform?.horizontalFlip }
              : { vertical: !props.transform?.verticalFlip }),
          },
          direct,
        ),
      ),
    );
  }
  return (
    <>
      <PictureFrame item={item} controller={c} side={c.side?.before} />
      <input
        ref={picker}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file)
            await run(async (d) => {
              const source = await picture(file);
              if (source.kind === 'image')
                ensure(
                  await d.images.replaceSource(
                    { imageId, src: source.src, resetSize: false },
                    direct,
                  ),
                );
            }, item);
        }}
      />
      {visible && (
        <fieldset className="wp-tools" disabled={c.busy}>
          <button type="button" onClick={replace}>
            <ImageUp />
            更改图片
          </button>
          <button type="button" onClick={() => void c.copy(item, false, true)}>
            <Download />
            另存为图片
          </button>
          <i />
          {!fixedCell && (
            <button
              type="button"
              onClick={(e) => menu(e.currentTarget, 'wrap')}
              aria-expanded={popup?.type === 'wrap'}
            >
              <WrapText />
              <span>
                自动换行
                <ChevronDown />
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={(e) => menu(e.currentTarget, 'rotate')}
            aria-expanded={popup?.type === 'rotate'}
          >
            <RotateCw />
            <span>
              旋转
              <ChevronDown />
            </span>
          </button>
          <i />
          <button type="button" aria-pressed={c.cropping} onClick={crop}>
            <Crop />
            {c.cropping ? '完成裁剪' : '裁剪'}
          </button>
          <button type="button" disabled={!props.crop} onClick={resetCrop}>
            <Undo2 />
            重设裁剪
          </button>
          {sizes}
          <i />
          <button type="button" onClick={() => c.remove(item)}>
            <Trash2 />
            删除图片
          </button>
        </fieldset>
      )}
      {popup &&
        createPortal(
          <div
            className="wp-popup"
            ref={pop}
            role="group"
            aria-label="图片操作"
            onMouseDown={(e) => {
              if ((e.target as Element).closest('button')) e.preventDefault();
            }}
          >
            {popup.type === 'menu' && (
              <>
                <button onClick={() => void c.copy(item, true)}>
                  <Scissors />
                  剪切
                </button>
                <button onClick={() => void c.copy(item)}>
                  <Copy />
                  复制
                </button>
                <button onClick={() => c.remove(item)}>
                  <Trash2 />
                  删除图片
                </button>
                <hr />
                <button onClick={() => void c.copy(item, false, true)}>
                  <Download />
                  另存为图片…
                </button>
                <button onClick={replace}>
                  <ImageUp />
                  更改图片…
                </button>
                <hr />
                {!fixedCell && (
                  <button onClick={() => show({ ...popup, type: 'wrap' })}>
                    <WrapText />
                    自动换行
                    <ChevronDown />
                  </button>
                )}
                <button onClick={crop}>
                  <Crop />
                  裁剪
                </button>
                <button onClick={() => show({ ...popup, type: 'size' })}>
                  <Move />
                  大小和位置…
                </button>
              </>
            )}
            {popup.type === 'wrap' &&
              wraps.map(([mode, label]) => (
                <button key={mode} onClick={() => void run((d, t) => wrap(d, t, mode))}>
                  {(props.placement === 'inline' ? mode === 'inline' : mode === props.wrap.type) ? (
                    <Check />
                  ) : (
                    <ImageIcon />
                  )}
                  {label}
                </button>
              ))}
            {popup.type === 'rotate' && (
              <>
                <button onClick={() => rotate(90)}>
                  <RotateCw />
                  向右旋转 90°
                </button>
                <button onClick={() => rotate(-90)}>
                  <RotateCcw />
                  向左旋转 90°
                </button>
                <hr />
                <button onClick={() => flip(false)}>
                  <FlipVertical2 />
                  垂直翻转
                </button>
                <button onClick={() => flip(true)}>
                  <FlipHorizontal2 />
                  水平翻转
                </button>
              </>
            )}
            {popup.type === 'size' && (
              <>
                {sizes}
                {props.placement === 'floating' && (
                  <div className="wp-sizes">
                    <div>
                      <Measure
                        label="水平"
                        value={props.marginOffset?.horizontal ?? 0}
                        apply={(x) =>
                          void run((d, t) =>
                            moveBy(d, t, x - (props.marginOffset?.horizontal ?? 0), 0),
                          )
                        }
                      />
                      <Measure
                        label="垂直"
                        value={props.marginOffset?.top ?? 0}
                        apply={(y) =>
                          void run((d, t) => moveBy(d, t, 0, y - (props.marginOffset?.top ?? 0)))
                        }
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>,
          item.element.closest('dialog') ?? document.body,
        )}
    </>
  );
}
