// Preserve the literal (including .0 and large integers). A Python value
// question grades the result, so never evaluate a student's expression.
const scalar = /^([+−-]?)\s*((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/;

export function tableEquationValue(source: string) {
  const text = source.trim();
  const number = scalar.exec(text);
  return number ? number[1].replace('−', '-') + number[2] : text;
}

export function isTableEquation(value: string) {
  return value.length <= 1000 && !/[\n'"]/.test(value) && /\\[a-zA-Z]+|\^|_\{/.test(value);
}

export function tableEquationRange(value: string, start: number, end: number) {
  // Reopen a whole formula, otherwise insert at the caret or edit the selection.
  if (start === end && (scalar.test(value) || isTableEquation(value))) {
    return { start: 0, end: value.length };
  }
  return { start, end };
}
