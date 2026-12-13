export type QuizOption = { text: string; why: string };
export type QuizQuestion = {
  stem?: string;
  code?: string;
  language?: string;
  question: string;
  options: QuizOption[];
  answer: string;
  hint: string;
};

export const letters = 'ABCDEF';

function validText(value: unknown, limit = 1200): value is string {
  return typeof value === 'string' && value.length <= limit && value.trim().length > 0;
}

function validQuestion(q: QuizQuestion): boolean {
  if (
    !q ||
    !validText(q.question) ||
    !validText(q.hint) ||
    (q.stem != null && !validText(q.stem)) ||
    (q.code != null && !validText(q.code, 4000)) ||
    (q.language != null && !validText(q.language, 24)) ||
    !Array.isArray(q.options) ||
    q.options.length < 2 ||
    q.options.length > letters.length ||
    !q.options.every((o) => o && validText(o.text, 600) && validText(o.why)) ||
    !validText(q.answer, 1) ||
    !letters.slice(0, q.options.length).includes(q.answer)
  )
    return false;
  const labels = q.options.map((o) =>
    o.text
      .trim()
      .replace(/^`(.*)`$/, '$1')
      .trim(),
  );
  return new Set(labels).size === labels.length;
}

/** The answer comes from the model. Never evaluate snippets or guess missing keys. */
export function parseQuiz(body: string): QuizQuestion[] | null {
  if (body.length > 48000) return null;
  try {
    const items = JSON.parse(body)?.questions;
    return Array.isArray(items) &&
      items.length > 0 &&
      items.length <= 10 &&
      items.every(validQuestion)
      ? items
      : null;
  } catch {
    return null;
  }
}

/** Copy / share only the exercise, without its key, explanations, or student answers. */
export function quizQuestionText(item: QuizQuestion) {
  return [
    item.stem,
    item.code,
    item.question,
    item.options.map((o, i) => letters[i] + '. ' + o.text).join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');
}
