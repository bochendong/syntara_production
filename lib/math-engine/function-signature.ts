const SET_TERM = String.raw`(?:\\\{[A-Z]\\\}|\{[A-Z]\}|[A-Z])`;
const FUNCTION_SIGNATURE = new RegExp(
  String.raw`(\b[A-Za-z][A-Za-z0-9_'’]*\s*:\s*${SET_TERM})(?:\s*(?:\\to|→|->))?\s*(${SET_TERM})(?![A-Za-z])`,
  'g',
);

// Repair missing or run-together arrows without inferring a number set from
// a capital letter. Z, \mathbb{Z} and the singleton \{Z\} are distinct.
export function normalizeBrokenFunctionSignature(latex: string): string {
  return latex.replace(FUNCTION_SIGNATURE, '$1 \\to $2');
}
