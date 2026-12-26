import type { SuperDocInstance } from '@superdoc/react';
import type { SelectionTarget } from 'superdoc/ui';

export type WordPosition = {
  page?: string;
  fraction: number;
  top: number;
  left: number;
  zoom?: number;
  selection?: SelectionTarget;
  reading?: boolean;
};
export type WordSession = {
  saved?: File;
  position?: WordPosition;
  capture?: () => WordPosition | null;
};

// A tab keeps this small session while its SuperDoc instance is unmounted.
export function takeWordPosition(session: WordSession) {
  const position = session.position;
  session.position = undefined;
  return position;
}

export function registerWordCapture(
  session: WordSession,
  capture: NonNullable<WordSession['capture']>,
) {
  session.capture = capture;
  return () => {
    if (session.capture === capture) session.capture = undefined;
  };
}

export function captureWordPosition(
  host: HTMLElement,
  doc?: SuperDocInstance | null,
): WordPosition {
  const top = host.getBoundingClientRect().top;
  const page = Array.from(host.querySelectorAll<HTMLElement>('.superdoc-page')).find(
    (el) => el.getBoundingClientRect().bottom > top,
  );
  const box = page?.getBoundingClientRect();
  const selection = doc?.ui.selection.getSnapshot();
  const zoom = doc?.ui.zoom.getSnapshot();
  return {
    page: page?.dataset.pageIndex,
    fraction: box?.height ? (top - box.top) / box.height : 0,
    top: host.scrollTop,
    left: host.scrollLeft,
    zoom: zoom && zoom.mode !== 'fit-width' ? zoom.value : undefined,
    selection:
      selection?.status === 'ready' && selection.selectionTarget
        ? structuredClone(selection.selectionTarget)
        : undefined,
  };
}

export function restoreWordPosition(canvas: HTMLElement, doc: SuperDocInstance, pos: WordPosition) {
  const host = canvas.querySelector<HTMLElement>('.superdoc__sub-document');
  if (!host) return;
  if (pos.zoom) doc.setZoom(pos.zoom);
  let frame = 0;
  let attempts = 0;
  const cancel = () => {
    cancelAnimationFrame(frame);
    host.removeEventListener('pointerdown', cancel);
    host.removeEventListener('wheel', cancel);
    host.removeEventListener('keydown', cancel);
  };
  const apply = () => {
    const page =
      pos.page === undefined
        ? null
        : host.querySelector<HTMLElement>(
            '.superdoc-page[data-page-index="' + CSS.escape(pos.page) + '"]',
          );
    const box = page?.getBoundingClientRect();
    if (++attempts < 60 && (!host.clientHeight || (pos.page !== undefined && !box?.height))) {
      frame = requestAnimationFrame(apply);
      return;
    }
    if (pos.selection) {
      try {
        doc.ui.selection.apply(pos.selection);
      } catch {
        /* A newer revision can have different block ids. */
      }
    }
    host.scrollTop = box?.height
      ? host.scrollTop + box.top - host.getBoundingClientRect().top + pos.fraction * box.height
      : pos.top;
    host.scrollLeft = pos.left;
    cancel();
  };
  host.addEventListener('pointerdown', cancel);
  host.addEventListener('wheel', cancel);
  host.addEventListener('keydown', cancel);
  frame = requestAnimationFrame(apply);
  return cancel;
}

// File contents are immutable. A same-name upload or save is a different key.
// Retain only the prepared DOCX, never the editor, XML trees or decoded images.
export class PreparedWordFiles {
  private entries = new Map<File, File>();
  private bytes = 0;
  get(source: File) {
    const file = this.entries.get(source);
    if (file) {
      this.entries.delete(source);
      this.entries.set(source, file);
    }
    return file;
  }
  delete(source: File) {
    const file = this.entries.get(source);
    if (!file) return;
    this.bytes -= file.size;
    this.entries.delete(source);
  }
  remember(source: File, file: File) {
    this.delete(source);
    const limit = 24 * 1024 * 1024;
    if (file.size > limit) return;
    for (const oldest of this.entries.keys()) {
      if (this.entries.size < 6 && this.bytes + file.size <= limit) break;
      this.delete(oldest);
    }
    this.entries.set(source, file);
    this.bytes += file.size;
  }
}
