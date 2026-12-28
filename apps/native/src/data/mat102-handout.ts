export type HandoutRow = {
  text: string;
  style: string;
  picture: boolean;
  list: boolean;
  table: boolean;
};

type HandoutExercise = {
  start: number;
  end: number;
  label: string;
  options?: number[];
  answer?: [number, number];
};

const title =
  /^(?:Example|Exercise|Take Home Exercise|考试真题|True or False|Question(?: \d+)?|易错考点)$/i;
const prompt = /^(Show that\b|Determine whether\b|将以下转化为符号语言)/i;
const solution = /^(?:Answer|答案)$/i;
const sectionStyle = /^(?:1|aff1|affa|afb|Heading\d+)$/i;

// The quantifier examples print a one-paragraph explanation without an
// Answer heading. Keep it as source text, never as a correct option ID.
export function mat102ChoiceExplanation(row: HandoutRow) {
  if (row.list || row.picture || row.table || sectionStyle.test(row.style)) return false;
  const text = row.text.trim();
  return (
    /^那么显然第一种是错误的[。.]?$/.test(text) ||
    /^因此我们当然要选择第一种了(?:[，,][^。！？\r\n]+)?[。.…]?$/.test(text)
  );
}

function line(row: HandoutRow, index: number) {
  const text = row.text.replace(/\s+/g, ' ').trim();
  const name = text.replace(/\s*[:：]$/, '');
  const heading = title.test(name) ? name : '';
  const instruction = text.match(prompt)?.[1];
  const answer = solution.test(name);
  // The handouts use localized Word style IDs for sections and definitions.
  const boundary =
    !!heading ||
    answer ||
    sectionStyle.test(row.style) ||
    /^(?:Summary|总结)$/i.test(name) ||
    /^(?:(?:那么)?显然|因此.*选择|同时[，,]还有)/.test(text);
  return { ...row, text, index, heading, instruction, answer, boundary };
}

type Line = ReturnType<typeof line>;

function sectionEnd(lines: Line[], from: number) {
  let next = from;
  while (next < lines.length && !lines[next].boundary && !lines[next].instruction) next++;
  return next;
}

function choiceStarts(body: Line[]) {
  const first = body.findIndex(({ text }) => /^A[.．、)]/.test(text));
  if (first > 0) {
    const options = body.slice(first);
    if (
      options.length >= 2 &&
      options.every(
        ({ text }, i) => text.match(/^([A-Z])[.．、)]/)?.[1] === String.fromCharCode(65 + i),
      )
    ) {
      return options.map(({ index }) => index);
    }
  }

  // Word also numbers subquestions as lists. Only convert a list to choices
  // when there is a selection cue or a set of alternative truth assignments.
  const start = body.findIndex(({ list }) => list);
  if (start > 0) {
    const items = body.slice(start);
    if (
      items.length >= 2 &&
      items.every(({ list }) => list) &&
      (body
        .slice(0, start)
        .some(({ text }) => /选项|Identify the negation|Which of the following/i.test(text)) ||
        items.every(({ text }) => /^A\s*=\s*(?:True|False)\b/i.test(text)))
    ) {
      return items.map(({ index }) => index);
    }
  }

  const cue = body.findIndex(({ text }) => /几种可能[:：]?$/.test(text));
  if (cue >= 0) {
    const formulas = body.slice(cue + 1);
    if (formulas.length >= 2 && formulas.every(({ text }) => text.startsWith('$'))) {
      return formulas.map(({ index }) => index);
    }
  }
}

/** Half-open ranges into the original w:p / w:tbl sequence, including blank rows. */
export function mat102Exercises(rows: HandoutRow[]): HandoutExercise[] {
  const lines = rows.map(line).filter(({ text, picture, table }) => text || picture || table);
  const exercises: HandoutExercise[] = [];
  for (let i = 0; i < lines.length; i++) {
    const marker = lines[i];
    const label = marker.heading || marker.instruction;
    if (!label) continue;
    // A titled exercise can start with an instruction such as "Show that".
    const first = marker.heading ? i + 1 : i;
    const stem = lines[first];
    if (!stem || stem.boundary) continue;
    // Worked proofs and the short Question section go straight into a lesson
    // without an Answer heading. Keep only their stated problem.
    const singleLine = /^Show that\s+\S/i.test(stem.text) || /^Question/i.test(label);
    let next = singleLine ? first + 1 : sectionEnd(lines, first + 1);
    const exercise: HandoutExercise = {
      start: marker.index,
      end: lines[next - 1].index + 1,
      label,
    };
    const options = choiceStarts(lines.slice(first, next));
    if (options) exercise.options = options;
    if (lines[next]?.answer) {
      const from = next + 1;
      next = sectionEnd(lines, from);
      if (next > from) exercise.answer = [lines[from].index, lines[next - 1].index + 1];
    } else if (options && lines[next] && mat102ChoiceExplanation(rows[lines[next].index])) {
      const from = lines[next].index;
      exercise.answer = [from, from + 1];
      next++;
    }
    exercises.push(exercise);
    i = next - 1;
  }
  return exercises;
}
