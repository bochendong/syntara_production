import type { NotebookProblemPublicCode } from './schema';

type CodeTest = NonNullable<NotebookProblemPublicCode['publicTests']>[number];
type CodeSample = NonNullable<NotebookProblemPublicCode['sampleIO']>[number];

export function findServerTestCase<T extends { id: string }>(
  cases: readonly T[],
  tests: readonly { id: string }[],
  index: number,
) {
  const id = tests[index].id;
  const exact = cases.find((item) => item.id === id);
  if (exact) return exact;
  const visible = cases.find((item) => item.id.endsWith(`.test_visible_${index + 1}`));
  if (visible) return visible;

  // Older sample-based questions generate unittest methods test_case_0, test_case_1, ...
  if (
    id === `sample-${index + 1}` &&
    cases.length === tests.length &&
    tests.every((_, i) => cases.some((item) => item.id.endsWith(`.test_case_${i}`)))
  ) {
    return cases.find((item) => item.id.endsWith(`.test_case_${index}`));
  }
}

/** Prefer the published tests; examples are only a fallback for older content. */
export function visibleCodeTests(content: {
  publicTests?: CodeTest[];
  sampleIO?: CodeSample[];
}): Array<CodeTest & { stdin?: string }> {
  if (content.publicTests?.length) return content.publicTests;
  return (content.sampleIO ?? []).map((sample, index) => ({
    id: `sample-${index + 1}`,
    expression: sample.input,
    expected: sample.output,
    description: sample.explanation,
    ...(sample.stdin !== undefined ? { stdin: sample.stdin } : {}),
  }));
}
