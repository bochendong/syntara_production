// Recover only complete, recognisable expressions. PDF.js drops the small
// CMEX closing brace (a tab), and a fraction's numerator and denominator
// otherwise become adjacent letters in reading order.
export type MathGlyph = { str: string; x: number; y: number; size: number; extension: boolean };

function mathTex(value: string) {
  if (
    !/^[a-zA-Z0-9ℕℤℚℝℂ♡♢♣♠∩∪∈∉≠≤≥=<>−+⁰¹²³⁴⁵⁶⁷⁸⁹⁺∗\s{}():,.]*$/u.test(value) ||
    /[a-z]{2,}/i.test(value)
  )
    return;
  const stack: string[] = [];
  for (const c of value) {
    if (c === '{' || c === '(') stack.push(c === '{' ? '}' : ')');
    else if ((c === '}' || c === ')') && stack.pop() !== c) return;
  }
  if (stack.length) return;
  return value
    .replace(/[{}]/g, '\\$&')
    .replace(/[ℕℤℚℝℂ]/g, (c) => '\\mathbb{' + 'NZQRC'['ℕℤℚℝℂ'.indexOf(c)] + '}')
    .replace(
      /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺∗]+/g,
      (s) => '^{' + Array.from(s, (c) => '0123456789+*'['⁰¹²³⁴⁵⁶⁷⁸⁹⁺∗'.indexOf(c)]).join('') + '}',
    )
    .replace(
      /[♡♢♣♠]/g,
      (c) => '\\' + ['heartsuit', 'diamondsuit', 'clubsuit', 'spadesuit']['♡♢♣♠'.indexOf(c)] + ' ',
    );
}

export function setBuilderLine(row: MathGlyph[], text: string) {
  const open = row.find((g) => g.extension && (g.str === '\x1a' || g.str === '\b'));
  if (!open || row.length > 100) return;
  const tall = open.str === '\x1a';
  const [head, body, extra] = text.split(open.str);
  if (!body || extra !== undefined) return;
  const label = head.match(/^(?:\([a-z]\)|•\s+[\p{L} ]+?(?=[ℕℤℚℝℂ]))\s*/iu)?.[0] ?? '';
  const lhs = mathTex(head.slice(label.length));
  if (lhs === undefined || (lhs.trim() && !lhs.trim().endsWith('='))) return;
  let expression = '';
  if (tall) {
    const close = row.find((g) => g.extension && g.str === '\x1b');
    const colon = row.find((g) => g.x > open.x && g.str.trim() === ':');
    if (!close || !colon) return;
    const inside = row.filter((g) => g.x > open.x && g.x < close.x);
    const variable = inside
      .filter((g) => g.x < colon.x)
      .map((g) => g.str)
      .join('')
      .trim();
    const words = inside
      .filter((g) => g.x > colon.x)
      .sort((a, b) => (Math.abs(a.y - b.y) < 1 ? a.x - b.x : a.y - b.y));
    const condition = words.map((g) => g.str.trim()).join(' ');
    const end = body.split('\x1b')[1]?.trim();
    if (
      !/^[A-Za-z]$/.test(variable) ||
      !/^[a-z] is [a-z0-9 ]+$/i.test(condition) ||
      !words.some((g) => g.y < colon.y - 1) ||
      !words.some((g) => g.y > colon.y + 1) ||
      end === undefined ||
      !/^[.,]?(?:\s*■)?$/.test(end)
    )
      return;
    expression =
      lhs +
      '\\{' +
      variable +
      ': ' +
      condition[0] +
      '\\text{ ' +
      condition.slice(2) +
      ' }\\}' +
      end.replace('■', '\\blacksquare');
  } else {
    const parts = body.trim().match(/^(.+?)(?:\s+and\s+([A-Z]\s*=\s*.+?))?([.,]?)$/);
    if (!parts) return;
    const [, inner, other, stop] = parts;
    const suffix = mathTex(other ?? '');
    if (suffix === undefined) return;
    const description = inner.match(/^([a-z])\s*:\s*([a-z])\s+(is [a-z0-9 ]+)$/i);
    let set: string | undefined;
    if (description) {
      set = description[1] + ': ' + description[2] + '\\text{ ' + description[3] + ' }';
    } else {
      const small = row.filter((g) => g.size < open.size * 0.85).sort((a, b) => a.y - b.y);
      const [num, den] = small;
      const colon = row.find((g) => g.str.trim() === ':');
      if (
        small.length === 2 &&
        colon &&
        Math.abs(num.x - den.x) < 1 &&
        num.y < colon.y - 1 &&
        den.y > colon.y + 1 &&
        /^[a-z0-9]$/i.test(num.str) &&
        /^[a-z0-9]$/i.test(den.str) &&
        inner.split(':')[0].replace(/\s/g, '') === num.str + den.str
      ) {
        const tail = mathTex(inner.slice(inner.indexOf(':')).replace(/̸\s*=/g, '≠'));
        if (!tail) return;
        set = '\\frac{' + num.str + '}{' + den.str + '}' + tail;
      } else {
        if (small.some((g) => !/^[0-9+]+$/.test(g.str)) || !inner.includes(':')) return;
        set = mathTex(inner);
      }
    }
    if (!set) return;
    expression =
      lhs + '\\{' + set + '\\}' + (suffix ? '\\quad\\text{and}\\quad ' + suffix : '') + stop;
  }
  return (label ? label.trimEnd() + ' ' : '') + '$' + expression + '$';
}

// A multi-column list of predicates is read row-major by the PDF. Reorder
// by number only when the complete sequence is present exactly once.
export function predicateRows(rows: string[]) {
  if (rows.length < 2 || rows.length > 5) return;
  const items = rows.flatMap((row) => row.trim().split(/\s+(?=\d+\.\s*)/));
  if (items.length > 12 || items.length < rows.length * 2) return;
  const sorted = items.map((item) => item.match(/^(\d+)\.\s*([¬∧∨()A-Za-z\s]+)$/));
  if (sorted.some((m) => !m)) return;
  sorted.sort((a, b) => Number(a![1]) - Number(b![1]));
  const result: string[] = [];
  for (const [i, match] of sorted.entries()) {
    const value = match![2].replace(/\s/g, '');
    if (Number(match![1]) !== i + 1 || !/[a-z]\([a-z]\)/i.test(value) || /[a-z]{2}/i.test(value))
      return;
    let depth = 0;
    for (const c of value) {
      if (c === '(') depth++;
      if (c === ')' && --depth < 0) return;
    }
    if (depth) return;
    result.push(match![1] + '. $' + value + '$');
  }
  return result;
}

// Retain every source character on a rejected model edit. Long identities
// get their own line, including the original trailing punctuation.
export function proofLayout(source: string) {
  if (source.includes('$')) return source;
  return source.replace(
    /\b[A-Za-z](?:\s*[∈∩∪⊆⊇∉∨∧=]\s*(?:[A-Za-z]|\d+[A-Za-z]?)(?:\s*\([a-z]\s*[+−-]\s*\d+\))?(?:\s*[+−-]\s*\d+)?)+(?![\w(])([.,]?)/g,
    (value, stop: string) =>
      value.includes('=') && value.length >= 13
        ? '\n$' + value + '$\n'
        : '$' + value.slice(0, value.length - stop.length) + '$' + stop,
  );
}

// Adjacent truth tables can share their input columns only if the values
// coincide on every row. A smaller unary table is joined by input value.
export function truthGrid(lines: string[]) {
  const rows = lines.map((line) => line.replace(/\s/g, ''));
  if (!rows.length || rows.length > 10) return;
  const names = rows[0].match(/^(?:AND|OR|NOT)+$/)?.[0];
  if (names) rows.shift();
  let header = rows.shift() ?? '';
  let unary = '';
  if (header.endsWith('NOT')) {
    header = header.slice(0, -3);
    const pair = rows[0]?.match(/([A-Za-z])¬\1$/);
    if (!pair) return;
    unary = pair[1];
    rows[0] = rows[0].slice(0, -pair[0].length);
  }
  const token =
    /¬?(?:[A-Za-z]|\(¬?[A-Za-z](?:[∧∨]¬?[A-Za-z])*\))(?:[∧∨]¬?(?:[A-Za-z]|\(¬?[A-Za-z]\)))*/g;
  const columns = header.match(token);
  if (
    !columns ||
    columns.length < 3 ||
    columns.length > 12 ||
    columns.join('') !== header ||
    !/[∧∨¬]/.test(header) ||
    ![2, 4, 8].includes(rows.length)
  )
    return;
  const inputs = columns.filter((c) => c.length === 1);
  const variables = [...new Set(inputs)];
  if (2 ** variables.length !== rows.length || !rows.every((r) => /^[TF]+$/.test(r))) return;
  if (
    names &&
    names !==
      columns
        .filter((c) => c.length > 1)
        .map((c) => (c.includes('∧') ? 'AND' : c.includes('∨') ? 'OR' : 'NOT'))
        .join('')
  )
    return;
  const indices = columns.flatMap((c, i) => (c.length > 1 || columns.indexOf(c) === i ? [i] : []));
  const unaryValues = new Map<string, string>();
  const seen = new Set<string>();
  for (const row of rows) {
    const extra = row.slice(columns.length);
    if (
      row.length < columns.length ||
      (extra && (!unary || extra.length !== 2 || unaryValues.has(extra[0])))
    )
      return;
    if (extra) unaryValues.set(extra[0], extra[1]);
    if (columns.some((c, j) => c.length === 1 && row[columns.indexOf(c)] !== row[j])) return;
    seen.add(variables.map((c) => row[columns.indexOf(c)]).join(''));
  }
  if (
    seen.size !== rows.length ||
    (unary && (!variables.includes(unary) || unaryValues.size !== 2))
  )
    return;
  const titles = indices.map((i) => '$' + columns[i] + '$');
  if (unary) titles.push('$¬' + unary + '$');
  return [
    titles,
    ...rows.map((row) => {
      const values = indices.map((i) => row[i]);
      if (unary) values.push(unaryValues.get(row[columns.indexOf(unary)])!);
      return values;
    }),
  ];
}
