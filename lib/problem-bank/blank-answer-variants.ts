/** Compare single-line Python fragments without executing either value. */
export function samePythonFragment(actual: string, expected: string): boolean {
  if (actual.trim() === expected.trim()) return true;
  const read = (value: string) => {
    const source = value.trim();
    if (/[\r\n]/.test(source)) return null;
    const pattern =
      /[ \t]+|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\d+(?:\.\d+)?|[A-Za-z_]\w*|\.\.\.|==|!=|<=|>=|->|\*\*|\/\/|[()[\].,:=+\-*/%<>|]/gy;
    const result: string[] = [];
    let end = 0;
    for (const match of source.matchAll(pattern)) {
      const token = match[0];
      end = match.index + token.length;
      if (!token.trim()) continue;
      if ((token.startsWith('"') || token.startsWith("'")) && !token.includes('\\'))
        result.push(JSON.stringify(token.slice(1, -1)));
      else result.push(token);
    }
    return end === source.length && result.length ? JSON.stringify(result) : null;
  };
  const tokens = read(actual);
  return tokens !== null && tokens === read(expected);
}

/** Score one coherent answer variant at a time, never a mixture of two memory diagrams. */
export function countCorrectBlankAnswers<T extends { id: string; acceptedAnswers: string[] }>(
  grading: { blanks: T[]; answerVariants?: Array<Record<string, string>> },
  filled: Record<string, string>,
  matches: (blank: T, actual: string, expected: string) => boolean,
): number {
  const variants = grading.answerVariants?.length ? grading.answerVariants : [null];
  return Math.max(
    0,
    ...variants.map(
      (variant) =>
        grading.blanks.filter((blank) => {
          const actual = filled[blank.id] ?? '';
          const accepted = variant
            ? [variant[blank.id]].filter((v): v is string => typeof v === 'string')
            : blank.acceptedAnswers;
          return (
            actual.trim().length > 0 &&
            accepted.some((candidate) => matches(blank, actual, candidate))
          );
        }).length,
    ),
  );
}
