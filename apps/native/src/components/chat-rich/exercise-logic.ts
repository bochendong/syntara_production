type Pair = [string, string];
type Derivation = { answer: string; hint: string; why: string };
export type Exercise =
  | { kind: 'blanks'; parts: string[]; answers: string[]; code: boolean; hint?: string }
  | { kind: 'predict'; code: string; answer: string; why: string }
  | { kind: 'debug'; code: string; line: number; why: string }
  | { kind: 'flashcards'; cards: Pair[] }
  | { kind: 'order'; steps: string[] }
  | { kind: 'match'; pairs: Pair[] }
  | { kind: 'derive'; problem: string; steps: Derivation[] }
  | {
      kind: 'truth';
      expression: string;
      variables: string[];
      rows: { values: boolean[]; result: boolean }[];
    }
  | { kind: 'table'; headers: string[]; rows: number[][] };

function text(value: unknown, max = 600): value is string {
  return typeof value === 'string' && value.length <= max && value.trim().length > 0;
}

function unique(values: string[]) {
  return new Set(values.map((v) => v.trim())).size === values.length;
}

function pairs(values: unknown, min: number, max: number): values is Pair[] {
  return (
    Array.isArray(values) &&
    values.length >= min &&
    values.length <= max &&
    values.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every((v) => text(v)))
  );
}
function list(values: unknown, min: number, max: number): values is string[] {
  return (
    Array.isArray(values) &&
    values.length >= min &&
    values.length <= max &&
    values.every((v) => text(v))
  );
}

export function parseExercise(kind: string, data: Record<string, unknown>): Exercise | null {
  const { code, why, answer, answers, steps, problem, line, expression, headers, rows, hint } =
    data;
  switch (kind) {
    case 'blanks': {
      if (!text(data.text, 2400) || !list(answers, 1, 8)) return null;
      const parts = data.text.split(/_{3,}/);
      return parts.length === answers.length + 1
        ? {
            kind,
            parts,
            answers,
            code: code === true || data.text.includes('\n'),
            hint: text(hint) ? hint : undefined,
          }
        : null;
    }
    case 'predict':
      return text(code, 3000) && text(answer) && text(why) ? { kind, code, answer, why } : null;
    case 'debug': {
      if (!text(code, 3000) || !text(why) || typeof line !== 'number' || !Number.isInteger(line))
        return null;
      const lines = code.split('\n');
      return lines.length >= 2 && lines.length <= 20 && lines[line - 1]?.trim()
        ? { kind, code, line, why }
        : null;
    }
    case 'flashcards':
      return pairs(data.cards, 1, 20) ? { kind, cards: data.cards } : null;
    case 'match':
      return pairs(data.pairs, 2, 8) &&
        unique(data.pairs.map((p) => p[0])) &&
        unique(data.pairs.map((p) => p[1]))
        ? { kind, pairs: data.pairs }
        : null;
    case 'order':
      return list(steps, 2, 10) && unique(steps) ? { kind, steps } : null;
    case 'derive':
      return text(problem) &&
        Array.isArray(steps) &&
        steps.length > 0 &&
        steps.length <= 10 &&
        steps.every((s) => s && text(s.answer) && text(s.hint) && text(s.why))
        ? { kind, problem, steps }
        : null;
    case 'truth':
      return text(expression, 120) ? truthTable(expression) : null;
    case 'table':
      return list(headers, 1, 6) &&
        unique(headers) &&
        Array.isArray(rows) &&
        rows.length > 0 &&
        rows.length <= 20 &&
        rows.every(
          (row) =>
            Array.isArray(row) && row.length === headers.length && row.every(Number.isFinite),
        )
        ? { kind, headers, rows }
        : null;
    default:
      return null;
  }
}

// Interpret a bounded propositional language. Build truth vectors without executing input.
export function truthTable(input: string): Extract<Exercise, { kind: 'truth' }> | null {
  if (!text(input, 120)) return null;
  const expression = input
    .toUpperCase()
    .replace(/<->|<=>|⇔/g, '↔')
    .replace(/->|=>|⇒/g, '→')
    .replace(/[!~]/g, '¬')
    .replace(/&&?/g, '∧')
    .replace(/\|\|?/g, '∨');
  const tokens = expression.replace(/\s/g, '');
  if (!tokens || /[^PQRS()¬∨∧↔→]/.test(tokens)) return null;
  const variables = Array.from(new Set(tokens.match(/[PQRS]/g))).sort();
  if (!variables.length) return null;
  const rows = Array.from({ length: 2 ** variables.length }, (_, i) =>
    variables.map((_, j) => !(i & (1 << (variables.length - j - 1)))),
  );
  const operators: Record<string, number> = { '↔': 1, '→': 2, '∨': 3, '∧': 4 };
  let at = 0;
  function evaluate(min: number): boolean[] {
    const tok = tokens[at++];
    let left: boolean[];
    if (tok === '(') {
      left = evaluate(1);
      if (tokens[at++] !== ')') throw new Error('Missing closing parenthesis');
    } else if (tok === '¬') left = evaluate(5).map((x) => !x);
    else {
      const index = variables.indexOf(tok);
      if (index < 0) throw new Error('Expected a proposition');
      left = rows.map((row) => row[index]);
    }
    while (operators[tokens[at]] >= min) {
      const op = tokens[at++];
      const right = evaluate(operators[op] + (op === '→' ? 0 : 1));
      left = left.map((v, i) =>
        op === '→'
          ? !v || right[i]
          : op === '↔'
            ? v === right[i]
            : op === '∧'
              ? v && right[i]
              : v || right[i],
      );
    }
    return left;
  }
  try {
    const result = evaluate(1);
    if (at !== tokens.length) return null;
    return {
      kind: 'truth',
      expression,
      variables,
      rows: rows.map((values, i) => ({ values, result: result[i] })),
    };
  } catch {
    return null;
  }
}

export function accepts(value: string, key: string, math = false) {
  const normalize = (s: string) => {
    const t = s.trim().replace(/\r\n/g, '\n');
    return math ? t.normalize('NFC').replace(/[−–]/g, '-').replace(/[\s$]/g, '') : t;
  };
  const raw = normalize(value);
  return (
    raw.length > 0 && (normalize(key) === raw || key.split('|').some((s) => normalize(s) === raw))
  );
}

// A repeatable shuffle keeps the options in place across streamed updates and hydration.
export function shuffledIndices(labels: string[]): number[] {
  const result = labels.map((_, i) => i);
  let seed = 5381;
  for (const char of labels.join('\n')) seed = (Math.imul(33, seed) + char.charCodeAt(0)) >>> 0;
  for (let i = result.length - 1; i > 0; i--) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  if (result.length > 1 && result.every((id, i) => i === id)) result.push(result.shift()!);
  return result;
}

export function moveStep(items: number[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const updated = [...items];
  updated.splice(to, 0, updated.splice(from, 1)[0]);
  return updated;
}

export function columnStats(cells: string[]) {
  const numbers = cells.map((s) => (s.trim() ? Number(s) : NaN));
  if (!numbers.length || !numbers.every(Number.isFinite)) return null;
  const sum = numbers.reduce((a, b) => a + b, 0);
  if (!Number.isFinite(sum)) return null;
  return { sum, mean: sum / numbers.length, min: Math.min(...numbers), max: Math.max(...numbers) };
}
