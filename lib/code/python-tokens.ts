// The live code editor and the read-only Word examples share this lexer.
export type PythonTokenKind =
  | 'text'
  | 'builtin'
  | 'comment'
  | 'decorator'
  | 'function'
  | 'keyword'
  | 'number'
  | 'operator'
  | 'string';

const PYTHON_KEYWORDS = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield',
]);
const PYTHON_BUILTINS = new Set([
  'abs',
  'all',
  'any',
  'bool',
  'dict',
  'enumerate',
  'filter',
  'float',
  'input',
  'int',
  'isinstance',
  'len',
  'list',
  'map',
  'max',
  'min',
  'open',
  'print',
  'range',
  'reversed',
  'round',
  'set',
  'sorted',
  'str',
  'sum',
  'super',
  'tuple',
  'zip',
]);

function readSingleLineString(line: string, start: number) {
  const quote = line[start];
  let end = start + 1;
  while (end < line.length) {
    if (line[end] === '\\') {
      end += 2;
      continue;
    }
    if (line[end] === quote) {
      end += 1;
      break;
    }
    end += 1;
  }
  return end;
}

function readTripleString(line: string, start: number, marker: string, continuation = false) {
  const end = line.indexOf(marker, continuation ? start : start + marker.length);
  return end === -1
    ? { end: line.length, closed: false }
    : { end: end + marker.length, closed: true };
}

export function pythonLineTokens(line: string, tripleStringMarker: string | null = null) {
  const tokens: { kind: PythonTokenKind; text: string }[] = [];
  function push(kind: PythonTokenKind, text: string) {
    const last = tokens.at(-1);
    if (kind === 'text' && last?.kind === 'text') last.text += text;
    else tokens.push({ kind, text });
  }
  let index = 0;
  let marker = tripleStringMarker;

  while (index < line.length) {
    const rest = line.slice(index);

    if (marker) {
      const { end, closed } = readTripleString(line, index, marker, true);
      push('string', line.slice(index, end));
      if (closed) marker = null;
      index = end;
      continue;
    }

    if (rest.startsWith('#')) {
      push('comment', rest);
      break;
    }

    const tripleMarker = rest.startsWith('"""') || rest.startsWith("'''") ? rest.slice(0, 3) : null;
    if (tripleMarker) {
      const { end, closed } = readTripleString(line, index, tripleMarker);
      push('string', line.slice(index, end));
      if (!closed) marker = tripleMarker;
      index = end;
      continue;
    }

    if (line[index] === '"' || line[index] === "'") {
      const end = readSingleLineString(line, index);
      push('string', line.slice(index, end));
      index = end;
      continue;
    }

    const decorator = rest.match(/^@[A-Za-z_][A-Za-z0-9_.]*/)?.[0];
    if (decorator) {
      push('decorator', decorator);
      index += decorator.length;
      continue;
    }

    const number = rest.match(/^\b\d+(?:\.\d+)?\b/)?.[0];
    if (number) {
      push('number', number);
      index += number.length;
      continue;
    }

    const identifier = rest.match(/^[A-Za-z_][A-Za-z0-9_]*/)?.[0];
    if (identifier) {
      const nextChar = line.slice(index + identifier.length).trimStart()[0];
      const kind = PYTHON_KEYWORDS.has(identifier)
        ? 'keyword'
        : PYTHON_BUILTINS.has(identifier)
          ? 'builtin'
          : nextChar === '('
            ? 'function'
            : 'text';
      push(kind, identifier);
      index += identifier.length;
      continue;
    }

    const operator = rest.match(
      /^(?:->|==|!=|<=|>=|\+=|-=|\*=|\/=|\/\/|[-+*/%=<>:.,()[\]{}])/,
    )?.[0];
    if (operator) {
      push('operator', operator);
      index += operator.length;
      continue;
    }

    // Preserve surrogate pairs when a token becomes its own Word run.
    const literal = String.fromCodePoint(line.codePointAt(index)!);
    push('text', literal);
    index += literal.length;
  }

  return { tokens, tripleStringMarker: marker };
}

export function pythonNamedValue(name: string) {
  return /^(False|None|True)$/.test(name) || PYTHON_BUILTINS.has(name);
}
