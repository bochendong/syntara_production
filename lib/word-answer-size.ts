export const wordAnswerSizes = ['small', 'medium', 'large', 'auto'] as const;
export type WordAnswerSize = (typeof wordAnswerSizes)[number];

export const wordAnswerSizeLabels = {
  small: { name: '小', detail: '1/8 页' },
  medium: { name: '中', detail: '1/4 页' },
  large: { name: '大', detail: '1/2 页' },
  auto: { name: '自动', detail: '铺满剩余' },
} as const satisfies Record<WordAnswerSize, { name: string; detail: string }>;

// An explicit Auto overrides the parent. Missing or invalid values inherit
// a valid parent preset, otherwise the original document layout still applies.
export function readAnswerSize(value: unknown, inherited?: unknown) {
  return (
    wordAnswerSizes.find((size) => size === value) ??
    wordAnswerSizes.find((size) => size === inherited)
  );
}
