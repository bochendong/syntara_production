import type { SuperDocInstance } from '@superdoc/react';

export type WordScript = 'superscript' | 'subscript';

type DocumentApi = NonNullable<NonNullable<SuperDocInstance['activeEditor']>['doc']>;
type Format = DocumentApi['format'];

// A range target reads only the saved runs. The live selection also includes
// a format toggled at a caret before the first character has been entered.
export async function readWordScript(format: Format) {
  const { properties, collapsed } = await format.readSelection({
    selection: 'current',
    keys: ['vertAlign', 'fontSize'],
  });
  const alignment = properties.vertAlign;
  const value = alignment?.state === 'uniform' ? alignment.value : undefined;
  const script: WordScript | undefined =
    value === 'superscript' || value === 'subscript' ? value : undefined;
  const size = properties.fontSize;
  const points = size?.state === 'uniform' ? Number(size.value) : undefined;
  return { script, collapsed, points: points && points > 0 ? points : undefined };
}

type CaretPatch = { fontSize?: number; vertAlign?: WordScript | 'baseline' };
type Pending = { blockId: string; offset: number; text: string; inline: CaretPatch };
type CaretSession = { pending?: Pending; schedule: () => void };
const sessions = new WeakMap<DocumentApi, CaretSession>();

async function paragraphText(doc: DocumentApi, blockId: string) {
  const { node } = await doc.getNode({ kind: 'block', nodeType: 'paragraph', nodeId: blockId });
  const p =
    node.kind === 'paragraph' ? node.paragraph : node.kind === 'heading' ? node.heading : undefined;
  return p?.inlines.map((child) => (child.kind === 'run' ? child.run.text : '\uFFFC')).join('');
}

// SuperDoc expands a collapsed target inside a word to its entire word,
// even for document API mutations. Defer the change until native input
// supplies a nonempty range. Never insert placeholders into the document.
async function deferInsideWord(
  doc: DocumentApi,
  point: { blockId: string; offset: number },
  inline: CaretPatch,
) {
  const session = sessions.get(doc);
  if (!session || !point.offset) return false;
  const { blockId, offset } = point;
  const text = await paragraphText(doc, blockId);
  if (
    !text ||
    !/[\p{L}\p{M}\p{N}_]$/u.test(text.slice(0, offset)) ||
    !/^[\p{L}\p{M}\p{N}_]/u.test(text.slice(offset))
  )
    return false;
  const old = session.pending;
  const same = old?.blockId === blockId && old.offset === offset && old.text === text;
  session.pending = { blockId, offset, text, inline: { ...(same ? old.inline : {}), ...inline } };
  session.schedule();
  return true;
}

export function insertedLength(before: string, after: string, offset: number) {
  const length = after.length - before.length;
  return length > 0 &&
    after.startsWith(before.slice(0, offset)) &&
    after.endsWith(before.slice(offset))
    ? length
    : 0;
}

export async function resizeWordCaret(
  instance: SuperDocInstance,
  size: (current?: number) => number,
  protectedBlocks?: Set<string>,
) {
  const editor = instance.activeEditor;
  const doc = editor?.doc;
  if (!doc) return false;
  const { empty, selectionTarget: target } = await doc.selection.current();
  if (!empty || target?.start.kind !== 'text') return false;
  if (protectedBlocks?.has(target.start.blockId)) return true;
  const { collapsed, points } = await readWordScript(doc.format);
  if (!collapsed || editor !== instance.activeEditor) return true;
  const fontSize = size(sessions.get(doc)?.pending?.inline.fontSize ?? points);
  if (!Number.isFinite(fontSize) || fontSize <= 0) return false;
  if (!(await deferInsideWord(doc, target.start, { fontSize }))) {
    const result = await doc.format.apply(
      { target, inline: { fontSize } },
      { changeMode: 'direct' },
    );
    if (!result.success) throw new Error('Cannot set insertion size');
  }
  editor.focus?.({ preventScroll: true, restoreSelection: false });
  return true;
}

export async function toggleWordScript(
  instance: SuperDocInstance,
  requested: WordScript,
  protectedBlocks?: Set<string>,
) {
  // The ribbon snapshot can lag a just-typed character by a frame.
  const doc = instance.activeEditor?.doc;
  if (!doc) return false;
  const { selectionTarget: target } = await doc.selection.current();
  const format = doc.format;
  if (!target) return false;
  if (
    [target.start, target.end].some(
      (point) => point.kind === 'text' && protectedBlocks?.has(point.blockId),
    )
  )
    return false;
  const { script, collapsed } = await readWordScript(format);
  const active = sessions.get(doc)?.pending?.inline.vertAlign ?? script;
  const vertAlign = active === requested ? 'baseline' : requested;
  if (
    !collapsed ||
    target.start.kind !== 'text' ||
    !(await deferInsideWord(doc, target.start, { vertAlign }))
  ) {
    const result = await format.apply({ target, inline: { vertAlign } }, { changeMode: 'direct' });
    if (!result.success) return false;
  }
  instance.activeEditor?.focus?.({ preventScroll: true, restoreSelection: false });
  return true;
}

// Selection and toolbar updates often arrive in the same frame. Discard any
// older read that finishes after a new selection or after the editor closes.
export function observeWordScript(
  instance: SuperDocInstance,
  canvas: HTMLElement,
  update: (script?: WordScript, points?: number) => void,
  protectedBlocks?: Set<string>,
  onFailure?: () => void,
) {
  let frame = 0;
  let revision = 0;
  const session: CaretSession = { schedule };
  const documentApi = instance.activeEditor?.doc;
  if (documentApi) sessions.set(documentApi, session);
  let composing = false;
  let committed: string | undefined;

  // Native typing closes SDK history groups. Group the first insertion
  // with its pending patch. Later characters inherit the new run normally.
  function insertPending(event: Event, value: string) {
    const pending = session.pending;
    if (
      !documentApi ||
      !pending ||
      !value ||
      /[\r\n]/.test(value) ||
      protectedBlocks?.has(pending.blockId) ||
      instance.activeEditor?.doc !== documentApi
    )
      return;
    const { empty, selectionTarget: target } = instance.ui.selection.getSnapshot();
    if (
      !empty ||
      target?.start.kind !== 'text' ||
      target.start.blockId !== pending.blockId ||
      target.start.offset !== pending.offset
    )
      return;
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
    session.pending = undefined;
    const point = { ...target.start, offset: pending.offset + value.length };
    const doc = documentApi;
    void (async () => {
      const group = await doc.history.beginGroup();
      try {
        const result = await doc.insert({ target, value }, { changeMode: 'direct' });
        if (!result.success) throw new Error('Insertion failed');
        const applied = await doc.format.apply(
          { target: { ...target, end: point }, inline: pending.inline },
          { changeMode: 'direct' },
        );
        if (!applied.success) throw new Error('Formatting failed');
        instance.ui.selection.apply({ ...target, start: point, end: point });
      } finally {
        await doc.history.endGroup(group);
        if (sessions.get(doc) === session) schedule();
      }
    })().catch(() => onFailure?.());
  }
  async function commitInput(doc: DocumentApi, pending: Pending) {
    const { blockId, offset, text, inline } = pending;
    const { empty, selectionTarget: target } = await doc.selection.current();
    if (composing || session.pending !== pending) return;
    if (!empty || target?.start.kind !== 'text' || target.start.blockId !== blockId)
      return cancelPending();
    if (target.start.offset === offset) return;
    const after = await paragraphText(doc, blockId);
    if (session.pending !== pending || composing || instance.activeEditor?.doc !== doc) return;
    session.pending = undefined;
    try {
      const length = after ? insertedLength(text, after, offset) : 0;
      if (!length || target.start.offset - offset !== length || protectedBlocks?.has(blockId))
        return;
      const start = { ...target.start, offset };
      const result = await doc.format.apply(
        { target: { ...target, start }, inline },
        { changeMode: 'direct' },
      );
      if (!result.success) onFailure?.();
    } finally {
      if (sessions.get(doc) === session) schedule();
    }
  }
  function cancelPending() {
    if (!session.pending) return;
    session.pending = undefined;
    schedule();
  }
  function inQuestion(event: Event) {
    return (event.target as Element | null)?.closest?.('.wq-layer');
  }
  // As with typing over a table selection, only take ownership of
  // composition when an explicit pending format needs an atomic insert.
  // Candidate changes and cancellation must leave the document untouched.
  function startComposition(event: CompositionEvent) {
    if (!session.pending || event.defaultPrevented || inQuestion(event)) return;
    composing = true;
    event.stopImmediatePropagation();
  }
  function composingInput(event: Event) {
    if (composing) event.stopImmediatePropagation();
  }
  function endComposition(event: CompositionEvent) {
    if (!composing) return;
    composing = false;
    event.stopImmediatePropagation();
    if (!event.data || !session.pending) return;
    committed = event.data;
    queueMicrotask(() => {
      committed = undefined;
    });
    insertPending(event, event.data);
  }
  function beforeInput(event: InputEvent) {
    if (inQuestion(event)) return;
    if (composing) return composingInput(event);
    if (event.defaultPrevented || event.isComposing || !event.cancelable || !event.data) return;
    if (event.inputType !== 'insertText' && event.inputType !== 'insertFromComposition') return;
    if (committed === event.data) {
      event.preventDefault();
      event.stopImmediatePropagation();
      committed = undefined;
      return;
    }
    if (event.inputType === 'insertText') insertPending(event, event.data);
  }

  function schedule() {
    revision++;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const current = revision;
      if (documentApi && session.pending && !composing)
        void commitInput(documentApi, session.pending).catch(cancelPending);
      const apply = (state?: Awaited<ReturnType<typeof readWordScript>>) => {
        if (current !== revision) return;
        const pending = state?.collapsed ? session.pending?.inline : undefined;
        const points = state?.collapsed ? (pending?.fontSize ?? state.points) : undefined;
        const script =
          pending?.vertAlign === 'baseline' ? undefined : (pending?.vertAlign ?? state?.script);
        update(script, points);
        if (points && canvas.dataset.wordCaretSize !== String(points))
          canvas.dataset.wordCaretSize = String(points);
        else if (!points) delete canvas.dataset.wordCaretSize;
        const caret = state?.collapsed ? script : undefined;
        if (canvas.dataset.wordScript === caret) return;
        if (caret) canvas.dataset.wordScript = caret;
        else delete canvas.dataset.wordScript;
      };
      const format = instance.activeEditor?.doc?.format;
      if (!format || !instance.ui.selection.getSnapshot().selectionTarget) return apply();
      void readWordScript(format).then(apply, () => apply());
    });
  }
  // Word retains the deleted character's position when Backspace removes
  // the last script in a run. Leave the deletion and its undo to the engine.
  let deletion = 0;
  function cancelDeletion() {
    deletion++;
  }
  function beforeKey(event: KeyboardEvent) {
    if (inQuestion(event)) return;
    if (composing) return composingInput(event);
    if (
      !event.isComposing &&
      (((event.metaKey || event.ctrlKey) && /^[azvyx]$/i.test(event.key)) ||
        /^(?:Arrow|Home|End|Page|Delete|Backspace|Enter|Tab|Escape)/.test(event.key))
    )
      cancelPending();
    if (
      session.pending &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.isComposing &&
      event.keyCode !== 229 &&
      !event.defaultPrevented &&
      event.cancelable &&
      /^[a-zA-Z0-9]$/.test(event.key)
    )
      insertPending(event, event.key);
    const id = ++deletion;
    const doc = instance.activeEditor?.doc;
    if (
      !doc ||
      event.key !== 'Backspace' ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.metaKey ||
      event.altKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.defaultPrevented
    )
      return;
    const before = Promise.all([doc.selection.current(), readWordScript(doc.format)]);
    void before
      .then(([selection, { script }]) => {
        const start = selection.selectionTarget?.start;
        if (
          !script ||
          !selection.empty ||
          start?.kind !== 'text' ||
          !start.offset ||
          protectedBlocks?.has(start.blockId)
        )
          return;
        window.setTimeout(() => {
          if (id !== deletion || instance.activeEditor?.doc !== doc) return;
          void restoreDeletedScript(
            doc,
            start.blockId,
            start.offset,
            script,
            () => id === deletion,
          ).catch(schedule);
        }, 0);
      })
      .catch(schedule);
  }
  const listeners = new AbortController();
  const capture = { capture: true, signal: listeners.signal };
  canvas.addEventListener('pointerdown', cancelPending, capture);
  canvas.addEventListener('beforeinput', beforeInput, capture);
  canvas.addEventListener('compositionstart', startComposition, capture);
  canvas.addEventListener('compositionupdate', composingInput, capture);
  canvas.addEventListener('input', composingInput, capture);
  canvas.addEventListener('compositionend', endComposition, capture);
  canvas.addEventListener('keydown', beforeKey, capture);
  canvas.addEventListener('pointerdown', cancelDeletion, capture);
  canvas.addEventListener(
    'focusout',
    () => {
      cancelDeletion();
      // Some hosts abort composition without a matching compositionend.
      if (composing) {
        composing = false;
        cancelPending();
      }
    },
    capture,
  );
  const stopSelection = instance.ui.selection.observe(schedule);
  const stopToolbar = instance.ui.toolbar.observe(schedule);
  schedule();
  return () => {
    revision++;
    cancelDeletion();
    if (documentApi) sessions.delete(documentApi);
    session.pending = undefined;
    listeners.abort();
    stopSelection();
    stopToolbar();
    cancelAnimationFrame(frame);
    delete canvas.dataset.wordScript;
    delete canvas.dataset.wordCaretSize;
  };
}

export async function restoreDeletedScript(
  doc: DocumentApi,
  blockId: string,
  offset: number,
  script: WordScript,
  current: () => boolean,
) {
  const [selection, format] = await Promise.all([
    doc.selection.current(),
    readWordScript(doc.format),
  ]);
  const target = selection.selectionTarget;
  if (
    !current() ||
    !selection.empty ||
    !format.collapsed ||
    target?.start.kind !== 'text' ||
    target.start.blockId !== blockId ||
    target.start.offset !== offset - 1 ||
    format.script === script
  )
    return;
  if ((await deferInsideWord(doc, target.start, { vertAlign: script })) || !current()) return;
  await doc.format.apply({ target, inline: { vertAlign: script } }, { changeMode: 'direct' });
}

// The SDK measures scripts at 65% size, then shifts their baseline. For a
// script-only line or a large exponent that shift can enter a neighboring
// line. Move only the overhang, without changing the DOCX or the text width.
export function scriptFit(lineHeight: number, top: number, height: number) {
  return Math.max(0, Math.min(top, lineHeight - height)) - top;
}

export function fitWordScripts(canvas: HTMLElement) {
  const selector = '.superdoc-text-run.ts-positioned-run';
  function fit(runs: Set<HTMLElement>) {
    const offsets = new Map<HTMLElement, number>();
    for (const run of runs) {
      if (!canvas.contains(run)) continue;
      const line = run.closest<HTMLElement>('.ts-line');
      const old = parseFloat(run.style.getPropertyValue('--word-script-fit')) || 0;
      if (!line || !run.matches(selector) || run.style.lineHeight !== '1') {
        if (old) offsets.set(run, 0);
        continue;
      }
      const bounds = line.getBoundingClientRect();
      const scale = bounds.height / parseFloat(line.style.height);
      if (!scale || !Number.isFinite(scale)) continue;
      const box = run.getBoundingClientRect();
      const top = (box.top - bounds.top) / scale - old;
      const delta = scriptFit(bounds.height / scale, top, box.height / scale);
      if (Math.abs(old - delta) > 0.05) offsets.set(run, delta);
    }
    for (const [run, delta] of offsets) {
      if (delta) run.style.setProperty('--word-script-fit', delta + 'px');
      else run.style.removeProperty('--word-script-fit');
    }
  }
  const observer = new MutationObserver((records) => {
    const runs = new Set<HTMLElement>();
    for (const { target, addedNodes } of records) {
      if (target instanceof HTMLElement) {
        if (target.matches(selector) || target.style.getPropertyValue('--word-script-fit'))
          runs.add(target);
        else if (target.matches('.ts-line'))
          target.querySelectorAll<HTMLElement>(selector).forEach((run) => runs.add(run));
      }
      for (const node of addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.matches(selector)) runs.add(node);
        else if (node.childElementCount)
          node.querySelectorAll<HTMLElement>(selector).forEach((run) => runs.add(run));
      }
    }
    if (runs.size) fit(runs);
  });
  fit(new Set(canvas.querySelectorAll<HTMLElement>(selector)));
  observer.observe(canvas, { subtree: true, childList: true, attributeFilter: ['class', 'style'] });
  return () => observer.disconnect();
}
