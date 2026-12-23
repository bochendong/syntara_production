import type { MathfieldElement } from 'mathlive';

type Field = Pick<MathfieldElement, 'getElementInfo' | 'lastOffset' | 'position'>;
export const matrixStart = /^\\begin\{(?:[bpBvV]?matrix|cases)\}/;

// MathLive exposes offsets in postorder. Each cell, script or fraction part
// begins with an empty atom. Never take a numerator from the preceding slot.
function siblings(field: Field) {
  const end = field.position;
  const depth = field.getElementInfo(end)?.depth ?? 0;
  const atoms: { latex: string; start: number }[] = [];
  for (let i = end; i > 0; ) {
    const info = field.getElementInfo(i);
    if (!info?.latex || info.depth !== depth) break;
    let start = i - 1;
    while (start > 0 && (field.getElementInfo(start)?.depth ?? 0) > depth) start--;
    atoms.push({ latex: info.latex, start });
    i = start;
  }
  return atoms.reverse();
}

// UnicodeMath keeps an unfinished backslash command as editable glyphs.
// Read only adjacent letters in this slot, never a sibling script or cell.
export function pendingMathCommand(field: Field) {
  const end = field.position;
  const depth = field.getElementInfo(end)?.depth ?? 0;
  let name = '';
  for (let i = end; i > 0 && name.length <= 32; i--) {
    const atom = field.getElementInfo(i);
    if (atom?.depth !== depth || !atom.latex) break;
    if (atom.latex.trim() === '\\backslash') return { start: i - 1, end, name };
    if (!/^[a-zA-Z]$/.test(atom.latex)) break;
    name = atom.latex + name;
  }
}

// A CJK layout can report the US backslash position as punctuation.
// Don't convert the same punctuation from another key or a composing IME.
export function wordBackslash(key: string, code: string) {
  return (
    key === '\\' ||
    ((code === 'Backslash' || code === 'IntlBackslash' || code === 'IntlYen') &&
      ['、', '＼', '￥', '¥'].includes(key))
  );
}

export function mathCommandKey(field: MathfieldElement, key: string, symbols: ReadonlySet<string>) {
  const insert = (latex: string) =>
    field.insert(latex, { format: 'latex', mode: 'math', selectionMode: 'after' });
  if (key === '\\') return insert('\\backslash');
  if (!field.selectionIsCollapsed || key.length !== 1 || !field.value.includes('\\backslash'))
    return false;
  const pending = pendingMathCommand(field);
  if (!pending) return false;
  // Don't let MathLive's inline shortcuts expand a prefix or open a LaTeX popup.
  if (/^[a-zA-Z]$/.test(key)) return insert(key);
  if (/\d/.test(key)) return false;
  const command = pending.name === 'sqrt' ? 'surd' : pending.name;
  if (!symbols.has(command)) return false;
  field.selection = { ranges: [[pending.start, pending.end]] };
  insert('\\' + command);
  // A delimiter like '+' still needs normal processing after conversion.
  return key === ' ';
}

// A completed script consumes its first space. Inside a denominator,
// matrix cell or the middle of a script, the space belongs to the text.
export function finishScript(field: Field & { selectionIsCollapsed: boolean }, fresh: boolean) {
  if (!fresh) return false;
  if (!field.selectionIsCollapsed || field.position >= field.lastOffset) return false;
  const here = field.getElementInfo(field.position);
  const next = field.getElementInfo(field.position + 1);
  if (
    !here?.latex ||
    !here.depth ||
    next?.depth !== here.depth - 1 ||
    !/^(?:\{\})?[_^]/.test(next.latex ?? '')
  )
    return false;
  field.position++;
  return true;
}

// UnicodeMath uses two conversions: \sqrt Space emits a radical, then
// Space after its operand builds the root without swallowing the next term.
export function buildRoot(field: MathfieldElement) {
  if (!field.selectionIsCollapsed || !field.value.includes('\\surd')) return false;
  const atoms = siblings(field);
  let first = atoms.length - 1;
  while (first >= 0 && atoms[first].latex.trim() !== '\\surd') first--;
  if (first < 0 || first === atoms.length - 1) return false;
  const terms = atoms.slice(first + 1);
  if (terms.some(({ latex }) => /^(?:[+\-−=,;<>/]|\\space)$/.test(latex.trim()))) return false;
  const body = ungroup(terms.map((a) => a.latex).join(' '));
  field.selection = { ranges: [[atoms[first].start, field.position]] };
  return field.insert('\\sqrt{' + body + '}', {
    format: 'latex',
    mode: 'math',
    selectionMode: 'after',
  });
}

function ungroup(s: string) {
  // Only strip parentheses around a complete operand.
  const plain = s.replace(/^\\left\(/, '(').replace(/\\right\)$/, ')');
  if (!plain.startsWith('(') || !plain.endsWith(')')) return s;
  let depth = 0;
  for (let i = 0; i < plain.length - 1; i++) {
    if (plain[i] === '(') depth++;
    if (plain[i] === ')' && --depth === 0) return s;
  }
  return depth === 1 ? plain.slice(1, -1) : s;
}

export function linearFraction(field: Field) {
  const atoms = siblings(field);
  let first = 0,
    slash = -1,
    depth = 0;
  for (const [i, { latex }] of atoms.entries()) {
    if (latex === '(' || latex === '[') depth++;
    else if (latex === ')' || latex === ']') depth--;
    else if (depth === 0) {
      if (latex === '/') slash = i;
      else if (
        /^(?:[+\-=−,;:<>×÷]|~|\\(?:space|land|lor|wedge|vee|times|div|cdot|pm|leq?|geq?|neq|approx))$/.test(
          latex.trim(),
        )
      ) {
        if (slash < 0 || i !== slash + 1 || !['-', '−'].includes(latex)) {
          first = i + 1;
          slash = -1;
        }
      }
    }
  }
  if (depth !== 0 || slash <= first || slash === atoms.length - 1) return;
  const part = (a: number, b: number) =>
    ungroup(
      atoms
        .slice(a, b)
        .map((atom) => atom.latex)
        .join(' '),
    );
  const top = part(first, slash);
  const bottom = part(slash + 1, atoms.length);
  if (!top.trim() || !bottom.trim() || /^(?:-|−)$/.test(bottom)) return;
  return {
    start: atoms[first].start,
    end: field.position,
    latex: '\\frac{' + top + '}{' + bottom + '}',
  };
}

export function equationParent(field: Field) {
  const depth = field.getElementInfo(field.position)?.depth ?? 0;
  if (depth < 1) return;
  for (let i = field.position + 1; i <= field.lastOffset; i++) {
    const atom = field.getElementInfo(i);
    if (atom?.depth === depth - 1) return atom.latex;
  }
}

export function buildFraction(field: MathfieldElement) {
  if (!field.selectionIsCollapsed || !field.value.includes('/')) return false;
  const edit = linearFraction(field);
  if (!edit) return false;
  field.selection = { ranges: [[edit.start, edit.end]] };
  return field.insert(edit.latex, { format: 'latex', mode: 'math', selectionMode: 'after' });
}

// The first split creates a single-column, multiline argument. Subsequent
// returns use MathLive's row operations, so Up, Down and Backspace see peers.
export function splitArgument(field: MathfieldElement) {
  if (!field.selectionIsCollapsed) return false;
  const start = siblings(field)[0]?.start ?? field.position;
  const depth = field.getElementInfo(field.position)?.depth ?? 0;
  let end = field.position;
  for (let i = end + 1; i <= field.lastOffset; i++) {
    const atom = field.getElementInfo(i);
    if (!atom || atom.depth === undefined || atom.depth < depth) break;
    if (atom.depth === depth) {
      if (!atom.latex) break;
      end = i;
    }
  }
  const slot = '\\placeholder{}';
  const before = field.getValue(start, field.position, 'latex') || slot;
  const after = field.getValue(field.position, end, 'latex') || slot;
  field.selection = { ranges: [[start, end]] };
  const ok = field.insert('\\begin{gathered}' + before + '\\\\' + after + '\\end{gathered}', {
    format: 'latex',
    selectionMode: 'after',
  });
  if (!ok) return false;
  if (after === slot) {
    const offset = field.position - 1;
    field.selection = { ranges: [[offset - 1, offset]] };
  } else {
    // A trailing radical or fraction has its own empty atoms. Only the
    // sentinel at the new row's depth is a valid destination.
    for (let i = field.position - 1; i > start; i--) {
      const atom = field.getElementInfo(i);
      if (atom?.depth === depth + 1 && !atom.latex) {
        field.position = i;
        break;
      }
    }
  }
  return true;
}

// Decide before MathLive mutates the selection. Deleting the last glyph
// leaves a blank editor. Deleting an already empty or fully selected
// equation removes the editor itself, never the surrounding prose.
export function deletesWholeEquation(
  field: Pick<MathfieldElement, 'value' | 'lastOffset' | 'selection'>,
) {
  if (!field.value.trim()) return true;
  const { ranges } = field.selection;
  if (ranges.length !== 1 || field.lastOffset === 0) return false;
  const [start, end] = ranges[0];
  return start === 0 && end === field.lastOffset;
}

// MathLive's row deletion removes the current row before checking that
// there is a neighbour to join. Never discard the first or last line.
export function protectRowEdge(field: MathfieldElement, backward: boolean) {
  if (!field.selectionIsCollapsed) return false;
  const pos = field.position;
  if (backward ? pos === 0 : pos === field.lastOffset) return true;
  const current = field.getElementInfo(pos);
  if (!current?.depth || (backward && current.latex)) return false;
  const neighbor = field.getElementInfo(pos + (backward ? -1 : 1));
  return (
    (neighbor?.depth ?? 0) < current.depth &&
    !!equationParent(field)?.startsWith('\\begin{gathered}')
  );
}

export function equationReturn(field: MathfieldElement, soft: boolean) {
  if (!field.selectionIsCollapsed) {
    const { ranges } = field.selection;
    if (ranges.length !== 1) return 'stay';
    const [start, end] = ranges[0];
    if (end === start + 1 && /^\\placeholder/.test(field.getElementInfo(end)?.latex ?? ''))
      return 'stay';
    if (matrixStart.test(equationParent(field) ?? '')) return 'stay';
    // Return splits before selected content. Do not let the next keystroke
    // replace the suffix, regardless of drag/Shift direction.
    field.position = start;
  }
  const parent = equationParent(field);
  const nested = (field.getElementInfo(field.position)?.depth ?? 0) > 0;
  if (field.selectionIsCollapsed && !(parent && matrixStart.test(parent))) {
    // A script is a separate postorder atom. A split between it and its
    // base would produce an orphan exponent or an invalid second equation.
    const depth = field.getElementInfo(field.position)?.depth ?? 0;
    for (let i = field.position + 1; i <= field.lastOffset; i++) {
      const atom = field.getElementInfo(i);
      if (!atom || atom.depth === undefined || atom.depth < depth) break;
      if (atom.depth > depth) continue;
      if (atom.latex && /^(?:\^|_)/.test(atom.latex)) field.position = i;
      break;
    }
  }
  const built = buildFraction(field);
  if (parent && matrixStart.test(parent)) return 'stay';
  if (!field.selectionIsCollapsed) return 'stay';
  if (!nested && !soft && field.position === field.lastOffset) return built ? 'built' : 'paragraph';
  if (parent?.startsWith('\\begin{gathered}') || (!nested && !soft)) {
    const pos = field.position;
    // The first top-level break selects the whole suffix by default.
    // Collapse at its beginning so typing does not replace that suffix.
    if (field.insert('\\\\') && !field.selectionIsCollapsed) field.position = pos + 1;
  } else {
    splitArgument(field);
  }
  return 'stay';
}

// MathLive serializes its outer rows as displaylines. Keep the separators
// within a matrix, text group or nested multiline argument intact.
export function equationRows(value: string) {
  const outer = /^\\displaylines\{([^]*)\}$/.exec(value.trim());
  if (!outer) return [value];
  const body = outer[1];
  const rows: string[] = [];
  let start = 0,
    depth = 0;
  for (const match of body.matchAll(/\\(?:begin|end)\{[^{}]+\}|\\.|[{}]/g)) {
    const token = match[0];
    if (token === '{' || token.startsWith('\\begin')) depth++;
    else if (token === '}' || token.startsWith('\\end')) depth--;
    else if (token === '\\\\' && depth === 0) {
      rows.push(body.slice(start, match.index).trim());
      start = match.index + 2;
    }
  }
  rows.push(body.slice(start).trim());
  return rows;
}

// Only direct empty cells of a partly filled array are legal. Track
// grouping so a nested matrix or line break never splits an outer cell.
export function matrixCells(value: string) {
  if (!value.includes('\\begin{') || !/□|\\placeholder\b/.test(value)) return value;
  const stack: { name: string; depth: number; start: number; cells: [number, number][] }[] = [];
  const blanks: [number, number][] = [];
  const empty = /^(?:\\placeholder\{\}|□)$/;
  let depth = 0;
  for (const match of value.matchAll(/\\(?:begin|end)\{([^{}]+)\}|\\.|[{}&]/g)) {
    const [token, name] = match;
    const at = match.index;
    if (token === '{') depth++;
    if (token === '}') depth--;
    if (token.startsWith('\\begin{')) {
      stack.push({ name, depth, start: at + token.length, cells: [] });
      continue;
    }
    const env = stack.at(-1);
    if (!env || depth !== env.depth) continue;
    if (token === '&' || token === '\\\\' || token.startsWith('\\end{')) {
      env.cells.push([env.start, at]);
      env.start = at + token.length;
    }
    if (!token.startsWith('\\end{')) continue;
    stack.pop();
    if (env.name !== name || !/^(?:[bpBvV]?matrix|gathered)$/.test(name)) continue;
    const parts = env.cells.map(([a, b]) => value.slice(a, b).trim());
    if (parts.some((part) => part && !empty.test(part)))
      env.cells.forEach((cell, i) => {
        if (empty.test(parts[i])) blanks.push(cell);
      });
  }
  for (const [a, b] of blanks.sort((x, y) => y[0] - x[0]))
    value = value.slice(0, a) + '{}' + value.slice(b);
  return value;
}

// Deleting the last symbol of an argument keeps its Office Math container.
// Only translate complete, empty arguments. A free placeholder or an
// entirely blank matrix still cannot be written as a document equation.
export function officeArguments(value: string) {
  return matrixCells(value)
    .replace(/\{(?:\\placeholder\{\}|□)\}/g, '{}')
    .replace(/([_^])(?:\\placeholder\{\}|□)/g, '$1{}');
}

// Break before a top-level relation or binary sign only. Delimiters, LaTeX
// arguments, environments, unary signs and script arguments stay intact.
export function wrapEquation(source: string, rows: number) {
  if (rows < 2 || source.includes('\\begin') || source.includes('\\\\')) return source;
  const cuts: number[] = [];
  let depth = 0;
  for (const match of source.matchAll(/\\[a-zA-Z]+|\\.|[{}()[\]+=\-<>]/g)) {
    const token = match[0];
    if (['{', '(', '[', '\\{'].includes(token)) depth++;
    else if (['}', ')', ']', '\\}'].includes(token)) depth--;
    else if (!depth && /^(?:[+=<>-]|\\(?:leq?|geq?|approx|neq|pm|times|cdot))$/.test(token)) {
      const before = source.slice(0, match.index).trimEnd();
      if (before && !/[_^+\-=<>]$/.test(before) && source.slice(match.index + token.length).trim())
        cuts.push(match.index);
    }
    if (depth < 0) return source;
  }
  if (depth || !cuts.length) return source;
  const lines: string[] = [];
  let start = 0;
  for (let i = 1; i < Math.min(rows, cuts.length + 1); i++) {
    const target = (i * source.length) / Math.min(rows, cuts.length + 1);
    const next = cuts.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
    if (next <= start) continue;
    lines.push(source.slice(start, next));
    start = next;
  }
  lines.push(source.slice(start));
  const result = '\\begin{gathered}' + lines.join('\\\\') + '\\end{gathered}';
  return result.length <= 1000 ? result : source;
}

// MathLive 0.111.4 records the selection when its own navigation commands
// finish. The initial Word click and our structural moves bypass those
// commands. Keep the adapter here so the field still owns undo and redo.
export function syncEquationUndo(field: MathfieldElement, nextKey?: string) {
  const editor = (
    field as unknown as {
      _mathfield?: {
        stopCoalescingUndo?: () => void;
        undoManager?: { lastOp?: string };
      };
    }
  )._mathfield;
  if (!nextKey) {
    editor?.stopCoalescingUndo?.();
    return;
  }
  const history = editor?.undoManager;
  if (!history || !field.selectionIsCollapsed) return;
  // Consecutive letters, digits and literal spaces are one typing action.
  // Don't merge structural conversions, operators, paste, or a navigation.
  if (history.lastOp === 'insert-space' && /^[0-9a-zA-Z]$/.test(nextKey))
    history.lastOp = 'insert-mord';
  else if (history.lastOp === 'insert-mord' && nextKey === ' ') history.lastOp = 'insert-space';
}
