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
  const docstringExample = /^docstring-example-(\d+)$/.exec(id);
  if (docstringExample) {
    const example = cases.find((item) => item.id.endsWith(`.test_example_${docstringExample[1]}`));
    if (example) return example;
  }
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

/** A public unittest suite can check requirements that have no corresponding example call. */
export function publicSuiteRows(
  cases: readonly { id: string }[],
  tests: ReturnType<typeof visibleCodeTests>,
): ReturnType<typeof visibleCodeTests> {
  const byCase = new Map<string, (typeof tests)[number]>();
  for (const [index, test] of tests.entries()) {
    const item = findServerTestCase(cases, tests, index);
    if (item) byCase.set(item.id, test);
  }
  if (byCase.size === tests.length && byCase.size === cases.length) return tests;
  return [
    ...Array.from(byCase, ([id, test]) => ({ ...test, id })),
    ...cases
      .filter(({ id }) => !byCase.has(id))
      .map(({ id }) => ({
        id,
        expression: 'course_check()',
        expected: '',
        description: id.replace(/^.*\.test_/, '').replaceAll('_', ' '),
      })),
  ];
}

/** Prefer the published tests; examples are only a fallback for older content. */
export function visibleCodeTests(content: {
  assessExamples?: true;
  publicTests?: CodeTest[];
  sampleIO?: CodeSample[];
}): Array<CodeTest & { stdin?: string; assessExamples?: true }> {
  const tests = content.publicTests?.length
    ? content.publicTests
    : (content.sampleIO ?? []).map((sample, index) => ({
        id: `sample-${index + 1}`,
        expression: sample.input,
        expected: sample.output,
        description: sample.explanation,
        ...(sample.stdin !== undefined ? { stdin: sample.stdin } : {}),
      }));
  // Preserve executable cases for the offline runner and its per-code pass receipts.
  return content.assessExamples ? tests.map((test) => ({ ...test, assessExamples: true })) : tests;
}
