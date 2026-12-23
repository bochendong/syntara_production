// macOS Word can put a picture in HTML and the actual UnicodeMath in
// text/plain. Only reinterpret that pair, never an ordinary slash or URL.
const operators: Record<string, string> = {
  '∑': 'sum',
  '∏': 'prod',
  '∐': 'coprod',
  '∫': 'int',
  '∬': 'iint',
  '∭': 'iiint',
  '∮': 'oint',
  '⋃': 'bigcup',
  '⋂': 'bigcap',
  '≤': 'le',
  '≥': 'ge',
  '≠': 'ne',
  '≈': 'approx',
  '∞': 'infty',
  '×': 'times',
  '÷': 'div',
  '±': 'pm',
  '→': 'to',
  '⋅': 'cdot',
};
const matrices: Record<string, string> = {
  '[': 'bmatrix',
  '(': 'pmatrix',
  '|': 'vmatrix',
  '': 'matrix',
};
export function wordClipboardText(html: string, text: string) {
  if (!/urn:schemas-microsoft-com|mso-|Microsoft Word/i.test(html) || !/<img\b/i.test(html)) return;
  if ((html.match(/<img\b/gi) ?? []).length !== 1) return;
  return wordLinearMath(text);
}

export function wordLinearMath(text: string) {
  const s = text
    .trim()
    .replace(/[\u{1D400}-\u{1D7FF}]/gu, (c) => c.normalize('NFKC'))
    .replaceAll('−', '-');
  if (!s || s.length > 1000 || /[\n\r\\{}$#%]|:\/\//.test(s)) return;
  let pos = 0;
  const peek = () => s[pos] ?? '';
  function take(c: string) {
    if (peek() !== c) return false;
    pos++;
    return true;
  }
  function requireToken(c: string) {
    if (!take(c)) throw new Error();
  }
  function group(depth: number) {
    requireToken('(');
    const value = expression(depth + 1);
    requireToken(')');
    return value;
  }
  function operand(depth: number, argument = false): string {
    if (depth > 40 || !peek()) throw new Error();
    const c = peek();
    if (c === '■' || (c in matrices && s[pos + 1] === '■')) {
      const fence = c === '■' ? '' : c;
      if (fence) pos++;
      requireToken('■');
      requireToken('(');
      const env = matrices[fence];
      let body = '';
      do {
        body += expression(depth + 1);
        if (take('&')) body += '&';
        else if (take('@')) body += '\\\\';
        else break;
      } while (peek());
      requireToken(')');
      if (fence) requireToken(fence === '[' ? ']' : fence === '(' ? ')' : '|');
      return '\\begin{' + env + '}' + body + '\\end{' + env + '}';
    }
    if (c === '(') {
      const inner = group(depth);
      return argument || peek() === '/' ? inner : '(' + inner + ')';
    }
    if ('√∛∜'.includes(c)) {
      pos++;
      const index = c === '√' ? '' : c === '∛' ? '[3]' : '[4]';
      return '\\sqrt' + index + '{' + operand(depth + 1, true) + '}';
    }
    if (c === '-' && argument) {
      pos++;
      return '-' + operand(depth + 1, true);
    }
    const word = /^[\p{L}\p{N}.]+/u.exec(s.slice(pos))?.[0];
    if (word) {
      pos += word.length;
      return word;
    }
    pos++;
    if (operators[c]) return '\\' + operators[c] + ' ';
    if ('+-=<>[]|!,:;'.includes(c)) return c;
    throw new Error();
  }
  function term(depth: number, arg = false) {
    let out = operand(depth, arg);
    while (peek() === '_' || peek() === '^') {
      const key = s[pos++];
      out += key + '{' + operand(depth + 1, true) + '}';
    }
    return out;
  }
  function expression(depth: number): string {
    let out = '';
    while (peek() && !')&@'.includes(peek())) {
      if (take(' ') || take('\u00a0') || take('▒') || take('\u2061')) continue;
      let part = term(depth);
      while (take('/')) part = '\\frac{' + part + '}{' + term(depth, true) + '}';
      out += part;
    }
    return out;
  }
  try {
    const result = expression(0);
    if (pos === s.length && result && result.length <= 1000) return result;
  } catch {
    // Unsupported Word notation stays available to the default paste handler.
    return;
  }
}
