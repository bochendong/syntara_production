import {
  notebookProblemGradingShortAnswerSchema,
  type NotebookProblemImageAsset,
  type NotebookProblemRecord,
} from '@/lib/problem-bank/schema';

export type ExamPartContext = {
  originalWeight: number;
  sharedImages?: NotebookProblemImageAsset[];
};

/** Legacy parts use the printed weight. Structured imports use a 100-point rubric per part. */
export function examRubric(problem: NotebookProblemRecord, part?: ExamPartContext) {
  const grading = problem.grading;
  if (problem.source !== 'pdf' || (grading.type !== 'short_answer' && grading.type !== 'proof'))
    return;
  const parsed = notebookProblemGradingShortAnswerSchema.shape.rubricCriteria.safeParse(
    grading.rubricCriteria,
  );
  if (!parsed.success || !parsed.data?.length) return;
  const criteria = parsed.data;
  if (new Set(criteria.map((c) => c.id)).size !== criteria.length) return;
  const total = criteria.reduce((sum, c) => sum + c.points, 0);
  const original = part?.originalWeight ?? problem.points;
  if (
    total <= 0 ||
    (Math.abs(total - 100) > 0.0001 && !(original > 0 && Math.abs(total - original) <= 0.0001))
  )
    return;
  return { criteria, total, description: grading.rubric };
}

/** Recompute the percentage from one bounded award per criterion. Never trust a second total. */
export function examRubricPercentage(
  rubric: NonNullable<ReturnType<typeof examRubric>>,
  awards: unknown,
) {
  if (!Array.isArray(awards) || awards.length !== rubric.criteria.length) return;
  const remaining = new Map(rubric.criteria.map((c) => [c.id, c.points]));
  let earned = 0;
  for (const award of awards) {
    const maximum = remaining.get(award?.id);
    const value = award?.earnedPoints;
    if (maximum === undefined || !Number.isFinite(value) || value < 0 || value > maximum) return;
    earned += value;
    remaining.delete(award.id);
  }
  return Math.min(100, (earned / rubric.total) * 100);
}

function inlineFigure(asset: NotebookProblemImageAsset) {
  // Use only embedded course images. Do not dereference filenames, links or other URLs.
  if (asset.src.length > 8_000_000) return;
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(asset.src);
  if (!match || (asset.mimeType && asset.mimeType !== match[1]) || match[2].length % 4) return;
  const mediaType = match[1];
  const image = Buffer.from(match[2], 'base64');
  const header = image.subarray(0, 12).toString('hex');
  const matchesType =
    mediaType === 'image/png'
      ? header.startsWith('89504e470d0a1a0a')
      : mediaType === 'image/jpeg'
        ? header.startsWith('ffd8ff')
        : header.startsWith('52494646') && header.endsWith('57454250');
  if (matchesType) return { type: 'image' as const, mediaType, image };
}

export function examFigures(problem: NotebookProblemRecord, part?: ExamPartContext) {
  const images: NonNullable<ReturnType<typeof inlineFigure>>[] = [];
  let unavailable = 0;
  if (problem.source === 'pdf') {
    const seen = new Set<string>();
    for (const asset of [
      ...(part?.sharedImages ?? []),
      ...(problem.publicContent.assets?.images ?? []),
    ]) {
      if (
        !['context', 'question', 'option'].includes(asset.role ?? 'question') ||
        seen.has(asset.src)
      )
        continue;
      seen.add(asset.src);
      const figure = inlineFigure(asset);
      if (figure) images.push(figure);
      else unavailable++;
    }
  }
  return { images, unavailable };
}
