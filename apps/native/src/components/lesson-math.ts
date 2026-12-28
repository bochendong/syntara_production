import katex from 'katex';
import { toLatex } from './word-equation-edit';

const officeMath = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const latinVariables: Record<string, string> = { А: 'A', В: 'B', С: 'C', а: 'a', х: 'x', у: 'y' };

export function lessonLatex(node: Element) {
  const tex = toLatex(node, 'lesson');
  return (
    tex
      .replace(/\^\{(′+)\}/g, '$1')
      .replaceAll('′', "'")
      .replace(/[\u200b\u2063]/g, '')
      .replace(/[\u2005\u2009\u200a]/g, '\\,')
      .replaceAll('•', '\\cdot ')
      .replaceAll('⋆', '\\star ')
      .replace(/[~～]/g, '\\sim ')
      // Pasted predicate expressions can mix visually identical alphabets.
      .replace(/[АВСаху]/g, (letter) => (/[∀∃]/.test(tex) ? latinVariables[letter] : letter))
      .replaceAll('{sec}^{', '{\\sec}^{')
      .replace(/\\(left|right)∣/g, '\\$1|')
      // Word accepts a literal opening bracket after a row break. TeX
      // otherwise treats it as the optional spacing argument of that break.
      .replaceAll('\\\\[', '\\\\{}[')
      .replace(/\\\{\\begin\{matrix\}(.+?)\\end\{matrix\}/g, '\\begin{cases}$1\\end{cases}')
      .replace(/=\^\{h≠0\}/g, '\\overset{h\\ne 0}{=}')
  );
}

// A hard return at the end of an Office Math run separates statements.
// Keep it outside the TeX so the same break survives in the answer editor.
export function endsMathLine(node: Element) {
  const breaks = node.getElementsByTagNameNS('*', 'br');
  if (!breaks.length) return false;
  const content = Array.from(node.getElementsByTagNameNS('*', '*')).filter(
    (child) => child.localName === 'br' || (child.localName === 't' && child.textContent?.trim()),
  );
  return content.at(-1)?.localName === 'br';
}

export function renderFormula(host: HTMLElement, source: string, displayMode: boolean) {
  katex.render(source, host, {
    displayMode,
    throwOnError: true,
    trust: false,
    maxExpand: 300,
    maxSize: 10,
  });
}

// docx-preview combines runs like "f(x)=" into one MathML string token.
// Use the Office Math tree, never the rendered text, to recover operators and limits.
export function typesetParagraph(paragraph: Element, row: HTMLElement) {
  const equations = Array.from(paragraph.getElementsByTagNameNS(officeMath, 'oMath'));
  if (!equations.length) return;
  const targets = Array.from(row.querySelectorAll('math'));
  if (equations.length !== targets.length) return;
  const standalone =
    equations.length === 1 &&
    !row.querySelector('img,br') &&
    row.textContent?.trim() === targets[0].textContent?.trim();
  equations.forEach((source, i) => {
    const target = targets[i];
    const host = document.createElement('span');
    host.className = standalone ? 'wl-display' : 'wl-inline';
    try {
      const tex = lessonLatex(source);
      if (!tex.trim()) {
        target.remove();
        return;
      }
      if (tex.length > 4096) return;
      renderFormula(host, tex, standalone);
    } catch {
      // Keep the original, sanitized MathML if this construct isn't supported.
      if (standalone) target.setAttribute('display', 'block');
      return;
    }
    if (!standalone && endsMathLine(source)) target.replaceWith(host, document.createElement('br'));
    else target.replaceWith(host);
    if (standalone) {
      row.classList.add('wl-equation');
      row.style.lineHeight = 'normal';
    }
  });
}

// Only join explicit continuations. A new left-hand side starts a new derivation.
// Fixed-height interactive derivations align their own rows, independently of the page.
export function alignDerivations(units: HTMLElement[]) {
  type Line = { math: HTMLElement; left: number; right: number; width: number };
  const groups: Line[][] = [];
  let group: Line[] | undefined;
  for (const unit of units) {
    if (unit.classList.contains('wl-derivation')) {
      group = undefined;
      continue;
    }
    const host = unit.querySelector<HTMLElement>(
      '.wl-step > .wl-display, .wl-equation .wl-display, :scope.wl-equation .wl-display',
    );
    const math = host?.querySelector<HTMLElement>('.katex-display');
    const equal = math?.querySelector('.katex-html > .base > .mrel');
    if (!host || !math || equal?.textContent !== '=' || !host.clientWidth) {
      group = undefined;
      continue;
    }
    const rect = math.getBoundingClientRect();
    const scale = host.getBoundingClientRect().width / host.clientWidth;
    if (!scale) continue;
    const left = (equal.getBoundingClientRect().left - rect.left) / scale;
    if (!group || !math.querySelector('annotation')?.textContent?.trimStart().startsWith('=')) {
      group = [];
      groups.push(group);
    }
    group.push({ math, left, right: rect.width / scale - left, width: host.clientWidth });
  }
  for (const lines of groups) {
    const lhs = Math.max(...lines.map((l) => l.left));
    const rhs = Math.max(...lines.map((l) => l.right));
    for (const { math, left, width } of lines) {
      const inset =
        lines.length > 1 && lhs + rhs <= width ? (width + lhs - rhs) / 2 - left : undefined;
      math.style.marginLeft = inset === undefined ? '' : inset + 'px';
    }
  }
}
