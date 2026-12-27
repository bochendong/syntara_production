/** Insert a Python newline without treating colons inside strings/comments as blocks. */
export function pythonNewlineEdit(value: string, start: number, end = start) {
  const prefix = value.slice(0, start);
  const lineStart = prefix.lastIndexOf('\n') + 1;
  const indent = prefix.slice(lineStart).match(/^[\t ]*/)?.[0] ?? '';
  let stringMarker: string | null = null;
  let comment = false;
  let codeLine = '';

  for (let i = 0; i < prefix.length; i += 1) {
    const char = prefix[i];
    if (char === '\n') {
      comment = false;
      codeLine = '';
      continue;
    }
    if (comment) continue;
    if (stringMarker) {
      if (char === '\\') {
        i += 1;
      } else if (prefix.startsWith(stringMarker, i)) {
        i += stringMarker.length - 1;
        stringMarker = null;
      }
      continue;
    }
    if (char === '#') {
      comment = true;
    } else if (char === '"' || char === "'") {
      stringMarker = prefix.startsWith(char.repeat(3), i) ? char.repeat(3) : char;
      i += stringMarker.length - 1;
      codeLine += 's';
    } else {
      codeLine += char;
    }
  }

  const extra =
    !stringMarker && codeLine.trimEnd().endsWith(':')
      ? indent.includes('\t')
        ? '\t'
        : '    '
      : '';
  const insertion = `\n${indent}${extra}`;
  return {
    value: `${prefix}${insertion}${value.slice(end)}`,
    caret: start + insertion.length,
  };
}

// Only leading whitespace participates, never a newline or a text selection.
// Literal tabs render at four columns even when the editor inserts two spaces.
export function pythonBackspaceStart(value: string, start: number, end = start, indentSize = 4) {
  if (start !== end || start <= 0) return start;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  let stop = lineStart;
  let column = 0;
  for (let i = lineStart; i < start; i++) {
    if (column % indentSize === 0) stop = i;
    if (value[i] === ' ') column++;
    else if (value[i] === '\t') column += 4 - (column % 4);
    else return start;
  }
  return stop;
}

// Extend the browser's deletion instead of rewriting the textarea. This keeps
// native undo and also covers software keyboards that don't send keydown.
export function bindCodeBackspace(
  input: HTMLTextAreaElement | null,
  indentSize = 4,
  ranges?: readonly { start: number; end: number }[],
) {
  if (!input) return;
  const beforeDelete = (event: InputEvent) => {
    if (event.inputType !== 'deleteContentBackward' || event.isComposing || event.defaultPrevented)
      return;
    const { selectionStart: start, selectionEnd: end } = input;
    const range = ranges?.find((slot) => start >= slot.start && end <= slot.end);
    // Reject edits to the supplied template before the browser moves the caret.
    if (ranges && (!range || (start === end && start === range.start))) {
      event.preventDefault();
      return;
    }
    const from = Math.max(
      range?.start ?? 0,
      pythonBackspaceStart(input.value, start, end, indentSize),
    );
    if (from < start - 1) input.setSelectionRange(from, start);
  };
  input.addEventListener('beforeinput', beforeDelete);
  return () => input.removeEventListener('beforeinput', beforeDelete);
}
