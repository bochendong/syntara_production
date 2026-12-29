// Keep the same plain-text citation format for history, retries and the model.
export type ChatQuote = {
  id: string;
  name: string;
  text: string;
  origin?: { x: number; y: number };
};

export const COURSE_DRAFT_LIMIT = 4000;

export function quotePrefix(quotes: ChatQuote[]) {
  return quotes
    .map(({ name, text }) => `《${name}》\n> ${text.replaceAll('\n', '\n> ')}\n\n`)
    .join('');
}
