const number = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

// Dotted labels are strings. Converting Q3.10 to a number changes it to Q3.1.
export function printedQuestionLabel(value: unknown) {
  return typeof value === 'string'
    ? value
        .trim()
        .match(
          /^(?:(?:Q(?:uestion)?|第)\s*)?(\d{1,4}(?:[.-]\d{1,3}){0,3}(?:\([a-z]\)|[a-z])?)\s*题?$/i,
        )?.[1]
    : undefined;
}

// Do not expose arbitrary source metadata, which may include private teacher
// notes. A rubric weight is not evidence of a printed mark on an exam.
export function paperMarks(source: unknown, sourceMeta: unknown, content: unknown) {
  if (source !== 'pdf') return {};
  const { marks, partMarks, topLevelLabel } = record(sourceMeta);
  const label = printedQuestionLabel(topLevelLabel);
  const identity = label ? { sourceQuestion: label } : {};
  if (!number(marks)) return identity;
  const parts = record(content).parts;
  if (!Array.isArray(parts) || !parts.length) return { ...identity, sourceMarks: marks };
  const values = record(partMarks);
  const labels = parts.map((part) => record(part).label);
  const points = labels.map((label) =>
    typeof label === 'string' && Object.hasOwn(values, label) ? values[label] : undefined,
  );
  if (
    new Set(labels).size === parts.length &&
    points.every(number) &&
    Math.abs(points.reduce((a, b) => a + b, 0) - marks) < 0.0001
  )
    return { ...identity, sourceMarks: marks, sourcePartMarks: points };
  return { ...identity, sourceMarks: marks };
}
