/** Offline transformations for a versioned paper export. No database client or network. */
import { createJiti } from 'jiti';
import { z } from 'zod';
const { getLocalizedProblemContent } = createJiti(import.meta.url)(
  '../../lib/problem-bank/i18n.ts',
);
const {
  notebookProblemLocalizedContentSchema,
  notebookProblemImageAssetSchema,
  notebookProblemPublicContentSchema,
} = createJiti(import.meta.url)('../../lib/problem-bank/schema.ts');
const text = notebookProblemLocalizedContentSchema
  .pick({
    title: true,
    stem: true,
    stemTemplate: true,
    options: true,
    assetTexts: true,
  })
  .strict();
const solution = z
  .object({
    referenceAnswer: z.string().trim().min(1).max(40000).optional(),
    referenceProof: z.string().trim().min(1).max(16000).optional(),
    analysis: z.string().trim().min(1).max(12000).optional(),
  })
  .strict();
const changeSchema = z
  .object({
    id: z.string().min(1),
    courseId: z.string().min(1),
    updatedAt: z.number().int(),
    type: z.string(),
    correctReference: z.literal(true).optional(),
    translations: z
      .object({ 'en-US': text.optional(), 'zh-CN': text.optional() })
      .strict()
      .optional(),
    figures: z
      .array(
        z.object({
          index: z.number().int().min(0),
          replace: z.boolean(),
          image: notebookProblemImageAssetSchema,
        }),
      )
      .max(8)
      .optional(),
    partSolutions: z.record(z.string(), solution).optional(),
    solution: solution.optional(),
    englishOriginal: z.literal(true).optional(),
  })
  .strict();
const markers = (s) => JSON.stringify(s?.match(/\{\{[\w-]+\}\}/g) ?? []);

// Work from the authorized version every time. Never apply a correction to a
// newly edited question, another course, or a user's copy of the paper.
export function reviewedWordPaper(problem, change) {
  if (!change) return problem;
  const edit = changeSchema.parse(change);
  if (
    ['id', 'courseId', 'updatedAt', 'type'].some((k) => problem[k] !== edit[k]) ||
    problem.publicContent.type !== edit.type ||
    edit.type === 'code'
  )
    throw new Error('Paper version mismatch');
  const content = { ...problem.publicContent };
  const images = [...(content.assets?.images ?? [])];
  for (const { index, image, replace } of edit.figures ?? []) {
    if (
      !['question', 'option'].includes(image.role) ||
      !/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(image.src) ||
      index > images.length ||
      (replace
        ? images[index]?.id !== image.id || images[index]?.role !== image.role
        : images.some((x) => x.id === image.id))
    )
      throw new Error('Question figure mismatch');
    images.splice(index, Number(replace), image);
  }
  if (edit.figures) content.assets = { ...content.assets, images };
  for (const [language, values] of Object.entries(edit.translations ?? {})) {
    if (
      values.options &&
      (edit.type !== 'choice' ||
        values.options.length !== content.options?.length ||
        values.options.some((o, i) => o.id !== content.options[i].id))
    )
      throw new Error('Option order mismatch');
    if (values.assetTexts?.some((asset) => !images.some((img) => img.id === asset.id)))
      throw new Error('Unknown figure');
    if (values.stemTemplate && edit.type !== 'fill_blank') throw new Error('Unexpected template');
    if (
      edit.type === 'fill_blank' &&
      (values.stem || values.stemTemplate) &&
      markers(values.stemTemplate ?? values.stem) !== markers(content.stemTemplate)
    )
      throw new Error('Blank identifier mismatch');
    const prior = content.translations?.[language];
    const translation = { ...prior, ...values };
    if (prior?.assetTexts && values.assetTexts) {
      const labels = new Map(prior.assetTexts.map((a) => [a.id, a]));
      for (const a of values.assetTexts) labels.set(a.id, { ...labels.get(a.id), ...a });
      translation.assetTexts = [...labels.values()];
    }
    content.translations = { ...content.translations, [language]: translation };
  }
  // Correct a monolingual English source in place in the copy. A fixed caption
  // or typo alone does not create a second language for the language switch.
  let title = problem.title;
  if (edit.englishOriginal) {
    if (
      problem.publicContent.translations ||
      edit.translations?.['zh-CN'] ||
      /\p{Script=Han}/u.test(content.stemTemplate ?? content.stem ?? '')
    )
      throw new Error('Bilingual paper would lose a translation');
    Object.assign(content, getLocalizedProblemContent(content, 'en-US'));
    title = edit.translations?.['en-US']?.title ?? title;
    delete content.translations;
  }
  if (edit.figures || edit.translations) notebookProblemPublicContentSchema.parse(content);
  const grading = { ...problem.grading };
  // An independently verified source correction is distinct from localization.
  // Only a short-answer paper with an existing worked reference is eligible.
  if (edit.correctReference) {
    if (
      edit.type !== 'short_answer' ||
      !edit.englishOriginal ||
      !edit.translations?.['en-US']?.stem ||
      !grading.referenceAnswer ||
      !edit.solution?.referenceAnswer
    )
      throw new Error('Missing source for correction');
    grading.referenceAnswer = edit.solution.referenceAnswer;
    if (edit.solution.analysis && grading.analysis) {
      if (content.explanation === grading.analysis) content.explanation = edit.solution.analysis;
      grading.analysis = edit.solution.analysis;
    }
  }
  if (edit.partSolutions) {
    if (problem.type !== 'multipart' || !Array.isArray(grading.parts))
      throw new Error('Missing parts');
    const translations = new Map(Object.entries(edit.partSolutions));
    grading.parts = grading.parts.map((part) => {
      const translated = translations.get(part.label);
      if (!translated || part.grading.type === 'code') return part;
      translations.delete(part.label);
      return { ...part, grading: withSolution(part.grading, translated) };
    });
    if (translations.size) throw new Error('Unknown part');
  }
  return {
    ...problem,
    title,
    publicContent: content,
    grading: edit.correctReference ? grading : withSolution(grading, edit.solution),
  };
}

function withSolution(original, translation) {
  if (!translation) return original;
  const grading = { ...original };
  const allowed = Object.entries(translation).filter(
    ([k]) => typeof grading[k] === 'string' && grading[k].trim(),
  );
  if (allowed.length)
    grading.presentation = {
      ...grading.presentation,
      'en-US': { ...grading.presentation?.['en-US'], ...Object.fromEntries(allowed) },
    };
  return grading;
}
