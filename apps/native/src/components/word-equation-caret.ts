import type { MathfieldElement } from 'mathlive';

const cursorSelector = '.ML__caret, .ML__text-caret, .ML__latex-caret';

// A short argument has a local baseline. The insertion stroke on the main line
// should not grow to the height of a fraction or shrink to a nested exponent.
export function caretMetrics(em: number, local: number, available: number, inside: boolean) {
  const height = Math.min(
    available,
    inside ? Math.max(em * 0.84, Math.min(em * 1.13, local * 1.13)) : em * 1.13,
  );
  return { height, shade: Math.min(height, local * 1.02) };
}

function normalized(node: Element) {
  return node.textContent
    ?.normalize('NFKC')
    .replace(/[\s\u200b\u2061]/g, '')
    .replaceAll('−', '-');
}

// The editable field and Word may have different widths and math styles.
// Match the innermost printed argument, resolving repeated values by distance.
function printedArgument(math: Element, slot: Element, x: number, y: number) {
  const text = normalized(slot);
  if (!text) return;
  let best: Element | undefined;
  let distance = Infinity;
  for (const el of math.querySelectorAll('mrow,mi,mn,mo,mtext,msqrt,msubsup,munderover')) {
    if (normalized(el) !== text) continue;
    const r = el.getBoundingClientRect();
    const d = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2);
    if (r.width && d < distance) {
      best = el;
      distance = d;
    }
  }
  return best;
}

// MathLive puts the base and its scripts in separate siblings. Immediately
// after a script the stroke belongs beside the whole MathML expression, at
// the height of its base. Matching just the preceding digit keeps it raised.
export function printedScriptEdge(math: Element, slot: Element, x: number, y: number) {
  const text = normalized(slot);
  if (!text) return;
  let best: { right: number; center: number } | undefined;
  let distance = Infinity;
  for (const script of math.querySelectorAll('msup,msub,msubsup')) {
    const [base, ...args] = script.children;
    if (!base || args.map(normalized).join('') !== text) continue;
    const box = script.getBoundingClientRect();
    const body = base.getBoundingClientRect();
    const center = body.top + body.height / 2;
    const d = Math.hypot(box.right - x, center - y);
    if (box.width && body.height && d < distance) {
      best = { right: box.right, center };
      distance = d;
    }
  }
  return best;
}

// Word gives limits and root indices a readable stroke even when the
// printed symbol is short. A matrix insertion stays on its own row.
export function argumentMetrics(
  em: number,
  ink: number,
  kind: 'fraction' | 'limit' | 'cell' | 'body',
  row = Infinity,
) {
  if (kind === 'fraction') return { height: ink + 1, shade: ink };
  const limit = kind === 'limit';
  return {
    height: Math.min(row, Math.max(ink + 1, em * (limit ? 0.84 : 1.08))),
    shade: Math.min(row, Math.max(ink, em * (limit ? 0.55 : 0.8))),
  };
}

// A printed glyph and MathLive's hidden hit target can be several pixels
// apart. Resolve identical symbols by distance (e.g. i below and after Σ).
export function printedOffset(
  field: MathfieldElement,
  math: Element | null | undefined,
  x: number,
  y: number,
) {
  if (!math?.isConnected) return;
  if (math.hasAttribute?.('data-cell-wrapped')) {
    const stop = closestStop(wrappedStops(field, math), x, y);
    if (stop) {
      wrapAffinity.set(field, stop);
      return stop.offset;
    }
  }
  for (const token of math.querySelectorAll('mi,mn,mo,mtext')) {
    const box = token.getBoundingClientRect();
    if (!box.width || x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
    const text = normalized(token);
    if (!text) continue;
    // MathML often combines consecutive digits in one <mn>, whereas
    // MathLive gives every digit an offset. Match the whole number before
    // choosing a boundary so repeated digits in another slot cannot win.
    const digits = /^\d{2,}$/.test(text);
    const length = digits ? text.length : 1;
    const boundary = Math.round(((x - box.left) / box.width) * length);
    let distance = Infinity;
    let offset: number | undefined;
    for (let i = 1; i + length - 1 <= field.lastOffset; i++) {
      const atom = field.getElementInfo(i);
      const r = atom?.bounds;
      if (!r || atom.latex !== (digits ? text[0] : text)) continue;
      let last = r;
      let j = 1;
      for (; j < length; j++) {
        const next = field.getElementInfo(i + j);
        if (next?.depth !== atom.depth || next?.latex !== text[j] || !next.bounds) break;
        last = next.bounds;
      }
      if (j !== length) continue;
      const d = Math.hypot(
        box.left + box.width / 2 - (r.left + last.right) / 2,
        box.top + box.height / 2 - r.top - r.height / 2,
      );
      if (d < distance) {
        distance = d;
        offset = i - 1 + boundary;
      }
    }
    return offset;
  }
}

// The hit layer can be several pixels narrower than a printed expression.
// Resolve a context click on the visible argument before falling back to
// MathLive's geometry, so it cannot select a neighbouring term.
export function printedScriptHit(
  field: MathfieldElement,
  math: Element | null | undefined,
  x: number,
  y: number,
) {
  if (!math?.isConnected) return;
  const slots = math.querySelectorAll(':is(msup,msub,msubsup) > :not(:first-child)');
  // Descendants follow their parents, so consider the innermost script first.
  for (const slot of Array.from(slots).reverse()) {
    const bounds = slot.getBoundingClientRect();
    if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) continue;
    const offset = printedOffset(field, math, x, y);
    if (offset === undefined) return;
    const parent = enclosing(field, offset);
    if (parent && scripted.test(parent.latex)) return { end: parent.range[1], bounds };
  }
}

type WrapStop = { offset: number; x: number; top: number; height: number; row: number };

// A soft break has two visual caret locations but only one model offset.
// Remember which end the pointer or vertical navigation landed on.
const wrapAffinity = new WeakMap<MathfieldElement, Pick<WrapStop, 'offset' | 'row'>>();
function wrappedCaret(field: MathfieldElement, stops: WrapStop[], offset: number) {
  const hit = wrapAffinity.get(field);
  if (hit?.offset === offset) {
    const exact = stops.find((s) => s.row === hit.row && s.offset === offset);
    if (exact) return exact;
  }
  // Typing changes the offset. Keep the previous side available for Undo.
  return stops
    .slice()
    .reverse()
    .find((s) => s.offset === offset);
}

// Soft breaks belong to the rendered MathML only. Map each visual boundary
// to an offset in the original expression, including repeated digits.
function wrappedStops(field: MathfieldElement, math: Element) {
  const stops: WrapStop[] = [];
  const rows = math.querySelectorAll('semantics > mtable > mtr');
  let offset = 0;
  rows.forEach((row, index) => {
    const style = row.querySelector('mtd > mstyle');
    const content =
      style?.firstElementChild?.localName === 'mrow' ? style.firstElementChild : style;
    if (!content) return;
    for (const el of content.children) {
      const r = el.getBoundingClientRect();
      const count =
        el.localName === 'mn' && /^\d+$/.test(el.textContent ?? '') ? el.textContent!.length : 1;
      const add = (x: number) =>
        stops.push({ offset, x, row: index, top: r.top, height: r.height });
      if (stops.at(-1)?.row !== index) add(r.left);
      for (let char = 1; char <= count; char++) {
        if (offset >= field.lastOffset) break;
        do {
          offset++;
        } while (offset < field.lastOffset && (field.getElementInfo(offset)?.depth ?? 0) > 0);
        add(r.left + (r.width * char) / count);
      }
    }
  });
  return stops;
}

function closestStop(stops: WrapStop[], x: number, y: number) {
  let best: WrapStop | undefined;
  let distance = Infinity;
  for (const stop of stops) {
    const d = Math.hypot(x - stop.x, 3 * (y - stop.top - stop.height / 2));
    if (d < distance) {
      best = stop;
      distance = d;
    }
  }
  return best;
}

export function moveWrappedLine(field: MathfieldElement, up: boolean, extend = false) {
  const math = field.parentElement?.querySelector('.we-ink[data-cell-wrapped]');
  if (!math) return false;
  const stops = wrappedStops(field, math);
  const here = wrappedCaret(field, stops, field.position);
  if (!here) return false;
  const next = stops.filter((s) => s.row === here.row + (up ? -1 : 1));
  if (!next.length) return false;
  const target = next.reduce((a, b) => (Math.abs(a.x - here.x) <= Math.abs(b.x - here.x) ? a : b));
  wrapAffinity.set(field, target);
  const [a, b] = field.selection.ranges[0];
  const anchor = field.selection.direction === 'backward' ? b : a;
  if (extend && target.offset !== anchor)
    selectMath(
      field,
      [Math.min(anchor, target.offset), Math.max(anchor, target.offset)],
      target.offset < anchor,
    );
  else field.position = target.offset;
  return true;
}

// Scroll only the math viewport. Account for a selected placeholder as
// well as a collapsed caret, leaving both clear of the frame controls.
export function equationScrollDelta(
  view: { left: number; right: number },
  left: number,
  right = left,
) {
  if (left < view.left + 3) return left - view.left - 3;
  if (right > view.right - 4) return right - view.right + 4;
  return 0;
}

export function visibleEquationInk(field: MathfieldElement, printed: Element | null | undefined) {
  if (field.closest('[data-show-original="true"]') && printed?.isConnected) return printed;
  if (field.hasAttribute('data-document-ink')) return field.parentElement?.querySelector('.we-ink');
}

// Keep the live editor as the sole owner of the selection, IME and keyboard
// navigation. Paint in viewport pixels outside its scaled, clipped hit layer.
export function observeEquationCaret(
  field: MathfieldElement,
  printed: Element | null | undefined,
  onSelection: (field: MathfieldElement) => void,
) {
  const root = field.shadowRoot,
    host = field.parentElement;
  if (!root || !host) return;
  const shade = document.createElement('span');
  const line = document.createElement('span');
  shade.className = 'we-argument';
  line.className = 'we-insertion';
  for (const el of [shade, line]) {
    el.setAttribute('aria-hidden', 'true');
    el.hidden = true;
    host.append(el);
  }
  const visibleInk = () => visibleEquationInk(field, printed);
  let request = 0;
  function update() {
    request = 0;
    if (!root || !host) return;
    const wrapped = visibleInk();
    host.querySelectorAll('.we-wrap-selection').forEach((el) => el.remove());
    if (wrapped?.hasAttribute('data-cell-wrapped') && field.hasFocus()) {
      const stops = wrappedStops(field, wrapped);
      const origin = host.getBoundingClientRect();
      const [a, b] = field.selection.ranges[0];
      if (a !== b) {
        shade.hidden = line.hidden = true;
        for (const row of new Set(stops.map((s) => s.row))) {
          const selected = stops.filter((s) => s.row === row && s.offset >= a && s.offset <= b);
          const first = selected[0],
            last = selected.at(-1);
          if (!first || !last || first === last) continue;
          const band = document.createElement('span');
          band.className = 'we-wrap-selection';
          Object.assign(band.style, {
            left: first.x - origin.left + 'px',
            top: first.top - origin.top + 'px',
            width: last.x - first.x + 'px',
            height: first.height + 'px',
          });
          host.append(band);
        }
        return;
      }
      const here = wrappedCaret(field, stops, a);
      if (here) {
        shade.hidden = true;
        line.hidden = false;
        line.style.left = here.x - origin.left + 'px';
        const height = Math.min(
          origin.height,
          Math.max(here.height, parseFloat(getComputedStyle(wrapped).fontSize)),
        );
        line.style.top =
          Math.max(
            0,
            Math.min(origin.height - height, here.top - origin.top + (here.height - height) / 2),
          ) + 'px';
        line.style.height = height + 'px';
        return;
      }
    }
    const scroller = host.closest<HTMLElement>(
      '.we-entry[data-cell="true"][data-show-original="false"] .we-content',
    );
    const scroll = scroller && scroller.scrollWidth > scroller.clientWidth ? scroller : null;
    if (scroll && field.hasFocus() && !field.selectionIsCollapsed) {
      const [a, b] = field.selection.ranges[0];
      if (Math.abs(b - a) === 1) {
        const active = field.getElementInfo(Math.max(a, b))?.bounds;
        if (active)
          scroll.scrollLeft += equationScrollDelta(
            scroll.getBoundingClientRect(),
            active.left,
            active.right,
          );
      }
    }
    const caret = root.querySelector<HTMLElement>(cursorSelector);
    const slot = caret?.parentElement;
    const show =
      field.isConnected && field.hasFocus() && field.selectionIsCollapsed && !!field.value;
    if (!show || !slot || !caret || !caret.getClientRects().length) {
      line.hidden = shade.hidden = true;
      return;
    }
    const origin = host.getBoundingClientRect();
    const rect = caret.getBoundingClientRect();

    const em = parseFloat(getComputedStyle(field).fontSize);
    const local = parseFloat(getComputedStyle(caret).fontSize);
    const operatorBody =
      slot.parentElement?.matches('.ML__base:has(.ML__op-group)') && slot.previousElementSibling;
    const nested = !!slot.closest('.ML__vlist,.ML__left-right') || !!operatorBody;
    const math = visibleInk();
    const viewport =
      (math ? host.parentElement : root.querySelector('.ML__content'))?.getBoundingClientRect() ??
      origin;
    const bounds = slot.getBoundingClientRect();
    let x = rect.left;
    let center = rect.top + rect.height / 2 + local * 0.055;
    let active = bounds;
    let minY = origin.top;
    let maxY = origin.bottom;
    let metrics = caretMetrics(em, local, origin.height, nested);
    if (math) {
      const ink = math.getBoundingClientRect();
      const prev = caret.previousElementSibling;
      const scriptEdge = prev?.matches('.ML__msubsup')
        ? printedScriptEdge(
            math,
            prev,
            field.position === field.lastOffset ? ink.right : rect.left,
            center,
          )
        : undefined;
      if (nested) {
        // MathLive stores matrix columns in DOM order, MathML stores rows.
        // The delimiter's inner boundary belongs to the whole table.
        const table = slot.matches('.ML__left-right') && math.querySelector('mtable');
        const el = table || printedArgument(math, slot, bounds.left + bounds.width / 2, center);
        if (el && bounds.width) {
          const match = el.getBoundingClientRect();
          const cell = el.closest('mtd')?.getBoundingClientRect();
          const limit = slot.closest('.ML__sqrt-index,.ML__op-group,.ML__msubsup');
          const kind = el.closest('mfrac') ? 'fraction' : limit ? 'limit' : cell ? 'cell' : 'body';
          const ratio = Math.min(1, Math.max(0, (x - bounds.left) / bounds.width));
          x = match.left + match.width * ratio;
          center = match.top + match.height / 2;
          active = match;
          if (table) {
            x = caret.previousElementSibling?.matches('.ML__mtable') ? match.right : match.left;
            metrics = { height: em * 1.13, shade: match.height };
          } else {
            metrics = argumentMetrics(em, match.height, kind, cell?.height);
            // Leave a gap below the radical bar and above the root's hook.
            if (el.closest('mroot,msqrt'))
              metrics.height = Math.min(metrics.height, match.height + em * 0.16);
            // At small zoom the upper limit can have just a few pixels of
            // clearance. Keep both ends off the large operator's ink.
            const op =
              limit &&
              el.closest('munderover,munder,mover')?.firstElementChild?.getBoundingClientRect();
            if (op) {
              if (center < op.top) maxY = Math.min(maxY, op.top - 1);
              if (center > op.bottom) minY = Math.max(minY, op.bottom + 1);
              if (maxY > minY) metrics.height = Math.min(metrics.height, maxY - minY);
              else {
                minY = origin.top;
                maxY = origin.bottom;
              }
            }
            if (cell && kind === 'cell') center = cell.top + cell.height / 2;
          }
        }
      } else if (!scriptEdge) {
        const next = caret.nextElementSibling;
        const before =
          prev && printedArgument(math, prev, rect.left, center)?.getBoundingClientRect();
        const after =
          next && printedArgument(math, next, rect.left, center)?.getBoundingClientRect();
        if (field.position === 0) x = ink.left;
        else if (field.position === field.lastOffset) x = ink.right;
        else if (before) x = before.right;
        else if (after) x = after.left;
        const base = before || after;
        center = base ? base.top + base.height / 2 : ink.top + ink.height / 2;
      }
      if (scriptEdge) {
        x = scriptEdge.right;
        center = scriptEdge.center;
      }
    }
    // Changing the font switches from printed MathML to the live stack.
    // The actual rule can move independently of MathLive's baseline.
    const bar =
      !math && slot.closest('.ML__mfrac')?.querySelector('.ML__frac-line')?.getBoundingClientRect();
    if (bar && bar.width) {
      const above = center < bar.top;
      const start = above ? origin.top : bar.bottom + 1;
      const end = above ? bar.top - 2 : origin.bottom;
      if (end > start) {
        metrics.height = Math.min(metrics.height, end - start);
        metrics.shade = Math.min(metrics.shade, metrics.height);
        center = Math.max(start + metrics.height / 2, Math.min(end - metrics.height / 2, center));
      }
    }
    const { height, shade: fill } = metrics;
    const left = Math.max(active.left, viewport.left, origin.left);
    const right = Math.min(active.right, viewport.right, origin.right);
    shade.hidden = !nested || right <= left;
    if (!shade.hidden) {
      shade.style.left = left - origin.left + 'px';
      shade.style.top = center - origin.top - fill / 2 + 'px';
      shade.style.width = right - left + 'px';
      shade.style.height = fill + 'px';
    }
    const top = Math.max(minY, Math.min(maxY - height, center - height / 2)) - origin.top;
    const visible = x >= viewport.left - 1 && x <= viewport.right + 1;
    // Leave clearance at both outer edges, including tall matrix delimiters.
    if (math && !nested) {
      if (field.position === 0) x -= 2;
      else if (field.position === field.lastOffset) x += 1;
    }
    if (scroll) scroll.scrollLeft += equationScrollDelta(scroll.getBoundingClientRect(), x);
    const pos = Math.round(x - origin.left) + 'px';
    if (line.hidden || line.style.left !== pos || line.style.top !== top + 'px') {
      for (const animation of line.getAnimations()) animation.currentTime = 0;
    }
    line.hidden = !visible;
    line.style.left = pos;
    line.style.top = top + 'px';
    line.style.height = height + 'px';
  }
  function schedule() {
    if (!request) request = requestAnimationFrame(update);
  }
  function onClick(event: MouseEvent) {
    if (event.detail !== 1 || event.shiftKey || !field.selectionIsCollapsed || !visibleInk())
      return;
    const offset = printedOffset(field, visibleInk(), event.clientX, event.clientY);
    if (offset !== undefined) {
      field.position = offset;
      onSelection(field);
    }
  }
  // A click on a wrapped row has no equivalent hit target in the
  // single-line input. Capture the drag on the host until release.
  let anchor: number | undefined;
  function point(event: PointerEvent) {
    const math = visibleInk();
    if (!math?.hasAttribute('data-cell-wrapped')) return;
    const stop = closestStop(wrappedStops(field, math), event.clientX, event.clientY);
    if (stop) wrapAffinity.set(field, stop);
    return stop?.offset;
  }
  function beginWrap(event: PointerEvent) {
    if (event.button !== 0) return;
    const target = point(event);
    if (target === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    anchor = event.shiftKey ? field.position : target;
    field.focus();
    host?.setPointerCapture(event.pointerId);
    dragWrap(event);
  }
  function dragWrap(event: PointerEvent) {
    if (anchor === undefined) return;
    const target = point(event);
    if (target === undefined) return;
    schedule();
    if (target === anchor) field.position = target;
    else selectMath(field, [Math.min(target, anchor), Math.max(target, anchor)], target < anchor);
  }
  function endWrap() {
    if (anchor !== undefined) onSelection(field);
    anchor = undefined;
  }
  host.addEventListener('pointerdown', beginWrap, true);
  host.addEventListener('pointermove', dragWrap, true);
  host.addEventListener('lostpointercapture', endWrap);
  let dragging = false;
  function startDrag() {
    dragging = true;
  }
  function finishDrag() {
    if (!dragging) return;
    dragging = false;
    queueMicrotask(() => {
      if (field.isConnected) {
        normalizeEquationDrag(field);
        onSelection(field);
      }
    });
  }
  field.addEventListener('pointerdown', startDrag, true);
  window.addEventListener('pointerup', finishDrag, true);
  window.addEventListener('pointercancel', finishDrag, true);
  field.addEventListener('click', onClick, true);
  const observer = new MutationObserver(schedule);
  observer.observe(root, { subtree: true, childList: true });
  const resize = new ResizeObserver(schedule);
  resize.observe(field);
  root.addEventListener('scroll', schedule, true);
  for (const event of ['focus', 'blur', 'selection-change', 'input'])
    field.addEventListener(event, schedule);
  schedule();
  return () => {
    host.removeEventListener('pointerdown', beginWrap, true);
    host.removeEventListener('pointermove', dragWrap, true);
    host.removeEventListener('lostpointercapture', endWrap);
    field.removeEventListener('pointerdown', startDrag, true);
    window.removeEventListener('pointerup', finishDrag, true);
    window.removeEventListener('pointercancel', finishDrag, true);
    field.removeEventListener('click', onClick, true);
    observer.disconnect();
    resize.disconnect();
    cancelAnimationFrame(request);
    root.removeEventListener('scroll', schedule, true);
    for (const event of ['focus', 'blur', 'selection-change', 'input'])
      field.removeEventListener(event, schedule);
    host.querySelectorAll('.we-wrap-selection').forEach((el) => el.remove());
    wrapAffinity.delete(field);
    shade.remove();
    line.remove();
  };
}

// MathLive lists children before their parent. A single offset just after a
// compound atom can be an invisible boundary instead of selectable content.
export function structureRange(
  field: Pick<MathfieldElement, 'getElementInfo' | 'lastOffset'>,
  position: number,
  backward: boolean,
): [number, number] | undefined {
  const info = (offset: number) => field.getElementInfo(offset);
  const depth = info(position)?.depth ?? 0;
  let start = position,
    end = position;
  if (backward) {
    if (!end) return;
    start--;
    while (start > 0 && (info(start)?.depth ?? 0) > depth) start--;
    // Superscripts/subscripts follow the base as a separate atom.
    if (start > 0 && scripted.test(info(end)?.latex ?? '') && info(start)?.latex) {
      start--;
      while (start > 0 && (info(start)?.depth ?? 0) > depth) start--;
    }
  } else {
    if (start >= field.lastOffset) return;
    end++;
    while (end < field.lastOffset && (info(end)?.depth ?? 0) > depth) end++;
    // Include a following script only when it belongs to this base.
    let next = end + 1;
    while (next < field.lastOffset && (info(next)?.depth ?? 0) > depth) next++;
    if (
      next <= field.lastOffset &&
      info(next)?.depth === depth &&
      scripted.test(info(next)?.latex ?? '')
    )
      end = next;
  }
  if (end - start > 1 && info(start)?.depth === depth && info(end)?.depth === depth)
    return [start, end];
}

type MathRange = [number, number];
type MathSelection = MathfieldElement['selection'];
type MathOffsets = Pick<MathfieldElement, 'getElementInfo' | 'lastOffset'>;

// An empty first atom marks each argument. Its next shallower atom closes
// the enclosing structure, including any other arguments after this one.
function enclosing(field: MathOffsets, position: number) {
  const depth = field.getElementInfo(position)?.depth ?? 0;
  if (!depth) return;
  for (let end = position + 1; end <= field.lastOffset; end++) {
    const atom = field.getElementInfo(end);
    if (atom?.depth !== depth - 1) continue;
    const range = structureRange(field, end, true);
    if (range) return { range, latex: atom.latex ?? '' };
    break;
  }
}

function slotEdge(field: MathOffsets, pos: number, backward: boolean) {
  const current = field.getElementInfo(pos);
  if (!current?.depth) return false;
  if (backward) return !current.latex;
  const next = field.getElementInfo(pos + 1);
  // The sentinel of a deeper child starts a new *term* in this slot.
  if ((next?.depth ?? 0) > current.depth) return false;
  return !next?.latex || (next.depth ?? 0) < current.depth;
}

const placeholder = /^\\placeholder(?:\[[^\]]*\])?\{\}$/;
const scripted = /^(?:\{\})?[_^]/;

function selectMath(field: MathfieldElement, [start, end]: MathRange, backward: boolean) {
  field.selection = { ranges: [[start, end]], direction: backward ? 'backward' : 'forward' };
}

const largeOperator = /^\\(?:sum|prod|coprod|bigcup|bigcap|bigvee|bigwedge|o?i{1,3}nt)(?![a-zA-Z])/;

// Offsets are postorder: a compound term belongs to the current argument,
// even though its descendants are deeper than both endpoints.
function argument(field: MathOffsets, pos: number): MathRange {
  const info = (i: number) => field.getElementInfo(i);
  const depth = info(pos)?.depth ?? 0;
  if (!depth) return [0, field.lastOffset];
  let a = pos,
    b = pos;
  while (a > 0 && (info(a)?.depth !== depth || info(a)?.latex)) a--;
  while (b < field.lastOffset) {
    const next = info(b + 1);
    if (!next || (next.depth ?? 0) < depth || (next.depth === depth && !next.latex)) break;
    b++;
  }
  return [a, b];
}

// Lift just the endpoint that crosses an argument boundary. A drag inside
// one numerator must still allow partial text selection.
export function normalizeEquationDrag(field: MathfieldElement) {
  const { ranges, direction } = field.selection;
  if (ranges.length !== 1) return;
  let [a, b] = ranges[0];
  if (a === b) return;
  for (;;) {
    const left = enclosing(field, a),
      right = enclosing(field, b);
    if (!left && !right) break;
    if (left && left.range[1] === right?.range[1]) {
      if (b <= argument(field, a)[1] || left.latex.startsWith('\\begin{gathered}')) break;
      [a, b] = left.range;
      if (/^\\begin\{[bpvVB]matrix\}/.test(left.latex)) {
        a++;
        b--;
      }
      break;
    }
    if (left && left.range[1] <= b) a = left.range[0];
    else if (right && right.range[0] >= a) b = right.range[1];
    else break;
  }
  if (a !== ranges[0][0] || b !== ranges[0][1]) selectMath(field, [a, b], direction === 'backward');
}

export function equationJump(
  field: MathfieldElement,
  backward: boolean,
  shift: boolean,
  word: boolean,
) {
  const pos = field.position;
  const [a, b] = argument(field, pos);
  let target = backward ? a : b;
  if (word) {
    if (pos === target) return false;
    const compound = structureRange(field, pos, backward);
    target = compound?.[backward ? 0 : 1] ?? pos + (backward ? -1 : 1);
    const token = (i: number) => {
      const s = field.getElementInfo(i)?.latex ?? '';
      return /^\p{L}$/u.test(s) ? 1 : /^\d$/.test(s) ? 2 : 0;
    };
    const kind = token(backward ? pos : pos + 1);
    if (!compound && kind) {
      if (backward) while (target > a && token(target) === kind) target--;
      else while (target < b && token(target + 1) === kind) target++;
    }
  } else if (!a && b === field.lastOffset) return false;
  const { ranges, direction } = field.selection;
  const origin = ranges[0][direction === 'backward' ? 1 : 0];
  if (shift)
    selectMath(field, [Math.min(origin, target), Math.max(origin, target)], target < origin);
  else field.position = target;
  return true;
}

// MathLive stores an n-ary operator and the next term separately. Only
// include a real operand, never the next relation or an adjacent sum.
function withOperand(field: MathOffsets, range: MathRange): MathRange {
  const [a, b] = range;
  if (
    !largeOperator.test(field.getElementInfo(b)?.latex ?? '') ||
    b === field.lastOffset ||
    slotEdge(field, b, false)
  )
    return range;
  const end = structureRange(field, b, false)?.[1] ?? b + 1;
  const latex = field.getElementInfo(end)?.latex ?? '';
  return !latex ||
    largeOperator.test(latex) ||
    /^(?:[+\-=−,;:<>]|\\(?:times|div|cdot|pm|leq?|geq?|neq|approx))$/.test(latex.trim())
    ? range
    : [a, end];
}

// Word exposes the inside of a grouped base and the start of an
// operator's operand. MathLive skips the base or stops on the invisible
// wrapper between the two arguments. Keep left and right reversible.
function moveAcrossGroup(field: MathfieldElement, pos: number, left: boolean) {
  const at = (i: number) => (i >= 0 && i <= field.lastOffset ? field.getElementInfo(i) : undefined);
  const group = (i: number) => /^\{[\s\S]+\}$/.test(at(i)?.latex ?? '');
  const edge = left ? pos - 1 : pos + 1;
  if (edge <= 0 || edge >= field.lastOffset) return false;
  if (
    largeOperator.test(at(edge)?.latex ?? '') &&
    !at(edge + 1)?.latex &&
    at(edge - 1)?.depth === at(edge + 1)?.depth
  ) {
    const operand = structureRange(field, edge, false);
    if (operand && group(operand[1])) {
      field.position = left ? edge - 1 : edge + 1;
      return true;
    }
  }
  // MathLive skips the entire group even when starting inside it.
  // Step explicitly at both ends and over individual symbols in the base.
  const first = left ? pos : pos + 1;
  const inside = left ? pos - 1 : pos;
  const starts = (i: number) => !at(i)?.latex && at(i)?.depth === (at(i - 1)?.depth ?? 0) + 1;
  const scriptedGroup = (end: number) => {
    if (!group(end) || !starts(end + 1)) return false;
    const script = structureRange(field, end, false);
    return !!script && scripted.test(at(script[1])?.latex ?? '');
  };
  if (scriptedGroup(edge) && at(edge + 1)?.depth === at(edge - 1)?.depth) {
    field.position = left ? edge - 1 : edge + 1;
    return true;
  }
  if (starts(first)) {
    const end = structureRange(field, first - 1, false)?.[1];
    // structureRange includes the script, so locate the grouped base
    // separately inside the combined range.
    if (end && scripted.test(at(end)?.latex ?? '')) {
      let base = first + 1;
      while (base < end && at(base)?.depth !== at(end)?.depth) base++;
      if (base < end && group(base)) {
        field.position = left ? first - 1 : first;
        return true;
      }
    }
  }
  if (
    at(inside)?.depth &&
    at(inside)?.depth === at(inside + 1)?.depth &&
    at(inside + 1)?.latex &&
    !placeholder.test(at(inside + 1)?.latex ?? '') &&
    (starts(inside) || group(inside + 2))
  ) {
    const parent = enclosing(field, inside);
    if (parent && scriptedGroup(parent.range[1])) {
      field.position = left ? inside : inside + 1;
      return true;
    }
  }
  return false;
}

// Moving vertically out of a nested fraction should preserve the side
// of a single-symbol argument, even when the outer fraction is wider.
function moveNested(field: MathfieldElement, pos: number, up: boolean) {
  const parent = enclosing(field, pos);
  if (!parent) return false;
  if (/^\\begin\{[bpvVB]?matrix\}/.test(parent.latex)) {
    if (!field.executeCommand) return false;
    field.executeCommand(up ? 'moveUp' : 'moveDown');
    const target = field.position;
    if (
      target !== pos &&
      field.selectionIsCollapsed &&
      /^\\sqrt\{/.test(field.getElementInfo(target)?.latex ?? '') &&
      slotEdge(field, target, false)
    )
      field.position = target - 1;
    return true;
  }
  if (!/^\\[dt]?frac/.test(parent.latex)) return false;
  const [start, end] = parent.range;
  const [a, b] = argument(field, pos);
  if ((up ? a !== start + 1 : b !== end - 1) || (pos !== a && pos !== b)) return false;
  const outer = enclosing(field, end);
  if (!outer || !/^\\[dt]?frac/.test(outer.latex)) return false;
  const [first, last] = argument(field, up ? outer.range[0] + 1 : outer.range[1] - 1);
  if (
    last !== first + 1 ||
    (end >= first && end <= last) ||
    placeholder.test(field.getElementInfo(last)?.latex ?? '')
  )
    return false;
  field.position = pos === a ? first : last;
  return true;
}

// Unlike a fraction, a script and its base can be separate MathLive
// siblings. Move vertically to the base, or back into the matching limit.
function moveScript(field: MathfieldElement, pos: number, up: boolean) {
  const info = (i: number) => field.getElementInfo(i);
  const depth = info(pos)?.depth ?? 0;
  let end = pos + 1;
  while (end <= field.lastOffset && (info(end)?.depth ?? 0) > depth) end++;
  if (
    end <= field.lastOffset &&
    info(end)?.depth === depth &&
    scripted.test(info(end)?.latex ?? '')
  ) {
    const slots = [];
    for (let i = pos + 1; i < end; i++)
      if (info(i)?.depth === depth + 1 && !info(i)?.latex) slots.push(i);
    const key = up ? '^' : '_';
    const latex = info(end)?.latex ?? '';
    if (!latex.includes(key) || !slots.length) return false;
    const target = up ? end - 1 : (slots[1] ?? end) - 1;
    if (placeholder.test(info(target)?.latex ?? '')) selectMath(field, [target - 1, target], false);
    else field.position = target;
    return true;
  }
  const parent = enclosing(field, pos);
  if (parent && largeOperator.test(parent.latex)) {
    const [a, b] = argument(field, pos);
    const other = up ? b + 1 : a - 1;
    if (other <= parent.range[0] || other >= parent.range[1] || info(other)?.depth !== depth)
      return false;
    const [first, last] = argument(field, other);
    let target = last;
    // Integral limits are staggered, unlike centered sum limits.
    if (/^\\o?i{1,3}nt/.test(parent.latex)) {
      const current = info(pos === a ? a + 1 : pos)?.bounds;
      const x = pos === a ? current?.left : current?.right;
      if (x !== undefined) {
        for (let i = first + 1; i <= last; i++) {
          const box = info(i)?.bounds;
          if (info(i)?.depth === depth && box && x < (box.left + box.right) / 2) {
            target = i - 1;
            break;
          }
        }
      }
    }
    if (placeholder.test(info(target)?.latex ?? '')) selectMath(field, [target - 1, target], false);
    else field.position = target;
    return true;
  }
  if (!parent || !scripted.test(parent.latex)) return false;
  const [start, stop] = parent.range;
  const slots = [];
  for (let i = start + 1; i < stop; i++)
    if (info(i)?.depth === depth && !info(i)?.latex) slots.push(i);
  if (!slots.length) return false;
  const upper = parent.latex.includes('^') && pos >= slots[slots.length - 1];
  if (up === upper) return false;
  field.position = slots[0] - 1;
  return true;
}

const fences: Record<string, [string, string]> = {
  bmatrix: ['[', ']'],
  pmatrix: ['(', ')'],
  vmatrix: ['|', '|'],
  Vmatrix: ['\\Vert', '\\Vert'],
  Bmatrix: ['\\{', '\\}'],
};

// A Shift step that widens an inner selection loses its original anchor
// in MathLive. Keep the exact preceding ranges for reverse Shift steps.
export function createEquationNavigation() {
  const steps: { before: MathSelection; after: MathSelection; backward: boolean }[] = [];
  let value = '';
  function reset() {
    steps.length = 0;
  }
  function handle(field: MathfieldElement, key: string, shift: boolean) {
    // Holding or pressing Shift again must not forget the original anchor.
    if (key === 'Shift') return false;
    const remove = key === 'Backspace' || key === 'Delete';
    const vertical = key === 'ArrowUp' || key === 'ArrowDown';
    const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
    const backward = key === 'Backspace' || key === 'ArrowLeft' || key === 'ArrowUp';
    const selection = field.selection;
    const [start, end] = selection.ranges[0];
    const collapsed = start === end;
    const last = steps.at(-1);
    if (
      last &&
      (value !== field.value ||
        last.after.direction !== selection.direction ||
        last.after.ranges[0][0] !== start ||
        last.after.ranges[0][1] !== end)
    )
      reset();
    if (!shift || (!vertical && !horizontal)) reset();
    const previous = horizontal ? steps.at(-1) : undefined;
    if (previous && previous.backward !== backward) {
      steps.pop();
      field.selection = previous.before;
      return true;
    }
    const typing = !collapsed && /^[a-zA-Z0-9+\-=.,/]$/.test(key);
    if (!remove && !vertical && !horizontal && !typing) return false;
    if (selection.ranges.length !== 1) return false;
    const info = (offset: number) => field.getElementInfo(offset);
    const pos = field.position;
    const slot = end === start + 1 && placeholder.test(info(end)?.latex ?? '');
    function extend(range: MathRange) {
      const shrinking = !collapsed && range[0] >= start && range[1] <= end;
      selectMath(field, range, shrinking ? selection.direction === 'backward' : backward);
      if (shift && !remove) {
        value = field.value;
        if (range[0] !== start || range[1] !== end)
          steps.push({ before: selection, after: field.selection, backward });
      }
      return true;
    }
    if (!shift && vertical && (collapsed || slot))
      return moveScript(field, pos, backward) || moveNested(field, pos, backward);
    if (!shift && horizontal && collapsed && moveAcrossGroup(field, pos, backward)) return true;
    if (!shift && (horizontal || vertical)) return false;
    // Inside a bracketed matrix Word first selects the contents. A second
    // deletion leaves the delimiters and one editable placeholder.
    if (!collapsed && !slot && end < field.lastOffset) {
      const matrix = /^\\begin\{([bpvVB]matrix)\}/.exec(info(end + 1)?.latex ?? '');
      if (matrix && structureRange(field, end + 1, true)?.[0] === start - 1) {
        const whole: MathRange = [start - 1, end + 1];
        if (!remove && !typing) return extend(whole);
        const [l, r] = fences[matrix[1]];
        selectMath(field, whole, backward);
        const content = typing ? key : '\\placeholder{}';
        const inserted = field.insert('\\left' + l + content + '\\right' + r, {
          format: 'latex',
          selectionMode: typing ? 'after' : 'placeholder',
        });
        if (typing && inserted) field.position--;
        return true;
      }
    }
    if (typing) return false;
    // A caret between a base and its attached script represents the
    // inner edge of that power. Never delete the base out from under it.
    if (
      collapsed &&
      remove &&
      pos > 0 &&
      pos < field.lastOffset &&
      info(pos)?.latex &&
      (info(pos + 1)?.depth ?? 0) > (info(pos)?.depth ?? 0)
    ) {
      const right = structureRange(field, pos, false);
      if (right && scripted.test(info(right[1])?.latex ?? '')) {
        const power = structureRange(field, right[1], true);
        if (power) return extend(power);
      }
    }
    const promote = vertical || slot || slotEdge(field, pos, backward);
    if (promote && (!remove || collapsed || slot)) {
      const parent = enclosing(field, pos);
      if (parent) {
        if (parent.latex.startsWith('\\begin{gathered}') && !slot && !vertical) return false;
        // The base's braces are only a grouping device. At their edges
        // the smallest selectable structure is the complete power.
        const span = /^\{/.test(parent.latex)
          ? structureRange(field, parent.range[0], false)
          : undefined;
        const [a, b] = withOperand(field, span ?? parent.range);
        if (/^\\begin\{[bpvVB]matrix\}/.test(parent.latex)) return extend([a + 1, b - 1]);
        return extend([Math.min(a, start), Math.max(b, end)]);
      }
    }
    if (vertical) return false;
    const term = !remove || collapsed ? structureRange(field, pos, backward) : undefined;
    const compound = term && withOperand(field, term);
    if (collapsed && backward && compound && compound[1] > pos) return extend(compound);
    if (remove) {
      if (collapsed && compound) return extend(compound);
      // Clearing the last symbol of a slot must not unwrap a radical,
      // join numerator and denominator, or drop an entire matrix row.
      const a = collapsed && !backward ? pos : collapsed ? pos - 1 : start;
      const b = collapsed && !backward ? pos + 1 : end;
      if (
        !slot &&
        a >= 0 &&
        b <= field.lastOffset &&
        slotEdge(field, a, true) &&
        slotEdge(field, b, false) &&
        info(a)?.depth === info(b)?.depth &&
        enclosing(field, a)?.range[1] === enclosing(field, b)?.range[1]
      ) {
        if (collapsed) selectMath(field, [a, b], backward);
        return field.insert('\\placeholder{}', { format: 'latex', selectionMode: 'placeholder' });
      }
      return false;
    }
    const anchor = selection.direction === 'backward' ? end : start;
    const next = compound?.[backward ? 0 : 1] ?? pos + (backward ? -1 : 1);
    if (next < 0 || next > field.lastOffset) return true;
    return extend([Math.min(anchor, next), Math.max(anchor, next)]);
  }
  return { handle, reset };
}
