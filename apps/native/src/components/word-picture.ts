import type { SuperDocInstance } from '@superdoc/react';
import type { WordDoc } from './word-page-tools';

export type PictureProps = Awaited<ReturnType<WordDoc['images']['get']>>['properties'];
export type CropRect = Required<NonNullable<PictureProps['crop']>>;
export const uncropped: CropRect = { left: 0, right: 0, top: 0, bottom: 0 };
export const direct = { changeMode: 'direct' } as const;
export const pictureSelector = '[data-sd-image-mutation-id]';
export type Picture = {
  id: string;
  element: HTMLElement;
  img: HTMLImageElement;
  props: PictureProps;
  blockId: string;
  offset: number;
};
export function pictureSize(p: PictureProps) {
  return { width: p.size?.width ?? 1, height: p.size?.height ?? 1 };
}
export function cropSize(props: PictureProps, next: CropRect) {
  const old = { ...uncropped, ...props.crop };
  const { width, height } = pictureSize(props);
  return {
    width: width * ((100 - next.left - next.right) / Math.max(1, 100 - old.left - old.right)),
    height: height * ((100 - next.top - next.bottom) / Math.max(1, 100 - old.top - old.bottom)),
  };
}
export function turn(angle: number) {
  return ((angle % 360) + 360) % 360;
}
export function localDelta(x: number, y: number, degrees: number) {
  const a = (degrees * Math.PI) / 180;
  return { x: x * Math.cos(a) + y * Math.sin(a), y: y * Math.cos(a) - x * Math.sin(a) };
}
export function resized(width: number, height: number, dx: number, dy: number, edge: string) {
  const x = edge.includes('w') ? -dx : edge.includes('e') ? dx : 0;
  const y = edge.includes('n') ? -dy : edge.includes('s') ? dy : 0;
  if (edge.length === 2) {
    const factor = Math.max(
      4 / Math.min(width, height),
      1 + (x * width + y * height) / (width * width + height * height),
    );
    return { width: width * factor, height: height * factor };
  }
  return { width: Math.max(4, width + x), height: Math.max(4, height + y) };
}
export function cropBackground(crop: CropRect) {
  const axis = (a: number, b: number) => ({
    size: 10000 / Math.max(1, 100 - a - b) + '%',
    position: (a + b ? (100 * a) / (a + b) : 0) + '%',
  });
  const h = axis(crop.left, crop.right),
    v = axis(crop.top, crop.bottom);
  return {
    backgroundSize: h.size + ' ' + v.size,
    backgroundPosition: h.position + ' ' + v.position,
  };
}
// V2 paints the entire bitmap into wp:extent, ignoring a:srcRect. Paint
// the same source within that exact box, keeping hit testing and layout intact.
type PicturePaint = Pick<PictureProps, 'crop' | 'transform'>;
function paint(img: HTMLImageElement, p: PicturePaint) {
  const crop = { ...uncropped, ...p.crop };
  const cropped = Object.values(crop).some(Boolean);
  const transform = p.transform;
  const style = img.style;
  if (cropped && img.src) {
    style.objectPosition = '200000px 200000px';
    style.backgroundImage = 'url(' + JSON.stringify(img.src) + ')';
    style.backgroundRepeat = 'no-repeat';
    Object.assign(style, cropBackground(crop));
  } else if (style.objectPosition) {
    style.objectPosition = '';
    style.background = '';
  }
  style.rotate = transform?.rotation ? transform.rotation + 'deg' : '';
  style.scale =
    transform?.horizontalFlip || transform?.verticalFlip
      ? (transform.horizontalFlip ? '-1' : '1') + ' ' + (transform.verticalFlip ? '-1' : '1')
      : '';
}
export function pictureElement(root: HTMLElement, id: string) {
  return root.querySelector<HTMLElement>('[data-sd-image-mutation-id="' + CSS.escape(id) + '"]');
}
export async function readPicture(doc: WordDoc, el: HTMLElement): Promise<Picture | null> {
  const id = el.dataset.sdImageMutationId;
  const img = el instanceof HTMLImageElement ? el : el.querySelector('img');
  if (!id || !img) return null;
  // V2 list addresses contain paragraph offsets, get returns full drawing properties.
  const [detail, list] = await Promise.all([doc.images.get({ imageId: id }), doc.images.list({})]);
  const address = list.items.find((i) => i.sdImageId === id)?.address as
    | { blockId?: string; offset?: number }
    | undefined;
  const blockId =
    address?.blockId ??
    el.closest<HTMLElement>('.ts-para')?.dataset.blockId ??
    el.dataset.floatPara;
  if (!blockId) return null;
  return { id, img, element: el, props: detail.properties, blockId, offset: address?.offset ?? 0 };
}
export function paintWordPictures(root: HTMLElement, instance: SuperDocInstance) {
  const api = instance.activeEditor?.doc?.images;
  if (!api) return;
  // Virtual pages recreate drawings (including repeated headers). Keep only
  // geometry for this document revision, never image bytes or detached nodes.
  const geometry = new Map<string, Promise<PicturePaint>>();
  let painted = new WeakMap<HTMLImageElement, string>();
  let frame = 0;
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const current = painted;
      for (const el of root.querySelectorAll<HTMLElement>(pictureSelector)) {
        const imageId = el.dataset.sdImageMutationId;
        const img = el instanceof HTMLImageElement ? el : el.querySelector('img');
        if (!imageId || !img || current.get(img) === imageId) continue;
        current.set(img, imageId);
        let lookup = geometry.get(imageId);
        if (!lookup) {
          lookup = Promise.resolve().then(async () => {
            const {
              properties: { crop, transform },
            } = await api!.get({ imageId });
            return { crop, transform };
          });
          geometry.set(imageId, lookup);
        }
        void lookup
          .then((props) => {
            if (current === painted && current.get(img) === imageId && root.contains(img))
              paint(img, props);
          })
          .catch(() => {
            if (geometry.get(imageId) === lookup) geometry.delete(imageId);
            if (current.get(img) === imageId) current.delete(img);
          });
      }
    });
  }
  function invalidate() {
    painted = new WeakMap();
    geometry.clear();
    schedule();
  }
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.attributeName === 'src' && record.target instanceof HTMLImageElement)
        painted.delete(record.target);
      if (record.attributeName || record.addedNodes.length) schedule();
    }
  });
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['src', 'data-sd-image-mutation-id'],
  });
  const off = instance.ui.document.onChange(invalidate);
  root.addEventListener('word-picture-change', invalidate);
  schedule();
  return () => {
    off();
    painted = new WeakMap();
    geometry.clear();
    cancelAnimationFrame(frame);
    observer.disconnect();
    root.removeEventListener('word-picture-change', invalidate);
  };
}

// blocks.split uses text offsets and puts a drawing at the split point in
// the new paragraph. Moving it back also deletes an otherwise empty source,
// so create the trailing paragraph directly when the image ends the line.
export async function splitAtPicture(
  doc: WordDoc,
  item: Pick<Picture, 'id' | 'blockId' | 'offset'>,
  before: boolean,
  atEnd: boolean,
) {
  const target = { kind: 'block', nodeType: 'paragraph', nodeId: item.blockId } as const;
  if (!before && atEnd) {
    const added = await doc.create.paragraph({ at: { kind: 'after', target } }, direct);
    if (!added.success) throw new Error('无法在图片后插入段落');
    return added.paragraph.nodeId;
  }
  const split = await doc.blocks.split({ target, offset: item.offset }, direct);
  if (!split.success) throw new Error('图片所在段落无法拆分');
  if (!before) {
    const moved = await doc.images.move(
      { imageId: item.id, to: { kind: 'inParagraph', target, offset: item.offset } },
      direct,
    );
    if (!moved.success && moved.failure.code !== 'NO_OP') throw new Error('无法保留图片位置');
  }
  return split.inserted.nodeId;
}
