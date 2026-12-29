export const wordAnswerSizes = ['small', 'medium', 'large', 'auto'] as const;
export type WordAnswerSize = (typeof wordAnswerSizes)[number];

export function readAnswerSize(value: unknown) {
  return wordAnswerSizes.find((size) => size === value);
}
