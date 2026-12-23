import { cellRows } from './word-cell-math';
import { toLatex } from './word-equation-edit';
import { officeArguments, wrapEquation } from './word-equation-input';
import { equation } from './word-insert';

// Both the live editor and the page use native MathML, including the
// document renderer's matrix spacing. Only parse locally generated markup.
export function equationInk(markup: string) {
  const math = new DOMParser().parseFromString(markup, 'text/html').querySelector('math');
  math?.removeAttribute('display');
  math?.querySelectorAll('mtable').forEach((table) => table.removeAttribute('rowspacing'));
  return math;
}

function render(source: string) {
  const markup = equation(source)?.math;
  if (markup) return equationInk(markup);
}

// The SDK omits whitespace-only runs from the painted formula. On reopen
// recover them from Office Math even when the source cache is empty.
export function paintEquation(math: MathMLElement, item: Element, source?: string) {
  if (
    !source &&
    !item.getElementsByTagNameNS('*', 'eqArr').length &&
    !item.getElementsByTagNameNS('*', 'limUpp').length &&
    !item.getElementsByTagNameNS('*', 'limLow').length &&
    ![...item.getElementsByTagNameNS('*', 't')].some((t) => /[ \u00a0]/.test(t.textContent ?? ''))
  )
    return;
  const ink = render(officeArguments(source ?? toLatex(item)));
  if (!ink) return;
  math.replaceChildren(...ink.childNodes);
  math.setAttribute('data-we-ink', '');
  math.removeAttribute('data-cell-wrapped');
}

// Use the same unzoomed measurements during import, painting, and resize.
// Break only at outer operators and leave the underlying Office Math intact.
export function measureCellMath(
  item: Element,
  room: number,
  points: number,
  paint?: MathMLElement,
) {
  return measureCellSource(officeArguments(toLatex(item)), room, points, paint);
}

// Reflow is a presentation detail. The model and the exported Office Math
// keep one expression, so resizing a cell never inserts hard line breaks.
export function measureCellSource(
  source: string,
  room: number,
  points: number,
  paint?: MathMLElement,
) {
  const math = render(source);
  if (!math) return 0;
  math.style.cssText =
    'position:fixed;visibility:hidden;left:0;top:0;math-style:normal;font-family:"Cambria Math",math;font-size:' +
    points +
    'pt';
  document.body.append(math);
  try {
    const rows = cellRows(math.getBoundingClientRect().width, room);
    let previous = source;
    // Terms have uneven widths. One more break can avoid shrinking an
    // otherwise readable expression. Never split an indivisible structure.
    for (let n = rows; rows > 1 && n <= rows + 2; n++) {
      const multiline = wrapEquation(source, n);
      if (multiline === previous || multiline === source) break;
      const wrapped = render(multiline);
      if (!wrapped) break;
      math.replaceChildren(...wrapped.childNodes);
      previous = multiline;
      if (math.getBoundingClientRect().width <= room) break;
    }
    if (paint && previous !== source) {
      paint.replaceChildren(...math.cloneNode(true).childNodes);
      paint.setAttribute('data-cell-wrapped', '');
    }
    return math.getBoundingClientRect().height;
  } finally {
    math.remove();
  }
}
export function wrapCellMath(math: MathMLElement, item: Element, room: number) {
  if (math.hasAttribute('data-cell-wrapped')) return;
  const points = parseFloat(getComputedStyle(math).fontSize) * 0.75;
  measureCellMath(item, room, points, math);
}
