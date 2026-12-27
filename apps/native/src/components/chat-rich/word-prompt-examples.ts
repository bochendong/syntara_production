import { readRacketForms } from '../../../../../lib/problem-bank/racket-answer';

// Imported exams use >>> ... <<< for emphatic directions too. Require a
// session with at least two commands, keeping literal output in the same run.
const command = /^\s*>>>\s+(?!.*<<<)[\w.]+\s*[(\[=+*/%-]/;
const result = /^\s*(?:True|False|None|-?\d+(?:\.\d+)?|".*"|'.*'|\[.*\]|\{.*\})\s*$/;

function sessionEnd(lines: string[], start: number) {
  let count = 0;
  let end = start;
  while (end < lines.length) {
    if (command.test(lines[end])) count++;
    else if (!result.test(lines[end])) break;
    end++;
  }
  return count >= 2 ? end : start;
}

// The first assignment must be followed by accesses to the same object.
// Keep numbered call sequences distinct from ordinary numbered lists.
function objectTraceEnd(lines: string[], start: number) {
  const first = lines[start].trim().match(/^(1\.\s+)?([A-Za-z_]\w*)\s*=\s*(?:-?\d+|\w+\(.*\))$/);
  if (!first) return start;
  let end = start + 1;
  while (end < lines.length) {
    const next = lines[end]
      .trim()
      .match(/^(?:(\d+)\.\s+)?([A-Za-z_]\w*)(?:\.\w+)+(?:\s*=\s*-?\d+|\(.*\))$/);
    if (
      !next ||
      next[2] !== first[2] ||
      next[1] !== (first[1] ? String(end - start + 1) : undefined)
    )
      break;
    end++;
  }
  return end > start + 1 ? end : start;
}

function racketExample(line: string) {
  // A list embedded in an explanation such as "(f x) should produce …"
  // is prose. Accept only complete forms containing a Racket-specific cue.
  if (
    !/^\s*\(/.test(line) ||
    !/\((?:@htdf|@signature|check-expect|cons|length|make-[\w-]+)\s/.test(line)
  )
    return false;
  try {
    return readRacketForms(line).every((form) => form.kind === 'list');
  } catch {
    return false;
  }
}

// Some imports contain both the bare session and a verbatim fenced copy.
// Ignore only the first copy, leaving the original fence to the normal parser.
function repeatedSession(lines: string[], start: number, end: number) {
  let next = end;
  while (next < lines.length && !lines[next].trim()) next++;
  const fence = lines[next]?.match(/^\s*(`{3,}|~{3,})\s*(?:py|python3?|pycon)?\s*$/i);
  if (!fence) return false;
  for (let i = start; i < end; i++) {
    if (lines[++next] !== lines[i]) return false;
  }
  return lines[next + 1]?.trim() === fence[1];
}

export function unfencedWordExample(lines: string[], start: number, racket: boolean) {
  if (racket && racketExample(lines[start])) return { language: 'racket', end: start + 1 };
  if (command.test(lines[start])) {
    const end = sessionEnd(lines, start);
    if (end > start)
      return { language: 'python', end, duplicate: repeatedSession(lines, start, end) };
  } else {
    const end = objectTraceEnd(lines, start);
    if (end > start) return { language: 'python', end };
  }
}
