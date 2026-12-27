import { fillBlankPrompt } from '../../../../../lib/problem-bank/fill-blank-presentation';
import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import {
  partBlankIds,
  type LocalPartAnswer,
  type LocalProblemPart,
} from '../../data/multipart-problem';
import { asCodeContent } from './problem-presentation';
import { questionImages, wordCodePrompt, wordDisplayText } from './word-exam-prompt';
import { wordFieldsFor, type WordFields } from './word-fields';
import { wordMemoryView } from './word-memory-view';

export type WordPartLayout = ReturnType<typeof wordPartLayout>;

// Imported part.points can be relative weights, including fractional shares
// of 100. Only show them as marks if they agree with the published scale.
export function partHeaderMarks(points: number, sum: number, marks: number | null) {
  if (marks && Math.abs(sum - marks) > 0.0001) return { totalMarks: marks };
  if (!marks && Math.abs(sum - 100) < 0.0001) return {};
  return { points: points || undefined };
}

export function wordPartLayout(part: LocalProblemPart, language: 'zh-CN' | 'en-US') {
  const content = wordMemoryView(part.content, language);
  const fields = wordFieldsFor(content, language);
  const written = ['short_answer', 'proof', 'calculation'].includes(part.type);
  const supported =
    (!content.memoryDiagram || !!readProblemMemoryDiagram(part.content)?.editable) &&
    !wordDisplayText(part.content, content, part.prompt).includes('![');
  const prompt =
    part.type === 'code'
      ? wordCodePrompt(asCodeContent(content), content.template, language)
      : (fields?.prompt ??
        wordDisplayText(
          part.content,
          content,
          part.type === 'fill_blank'
            ? fillBlankPrompt(part.prompt, partBlankIds(part))
            : part.prompt,
        ));
  return {
    part,
    content,
    fields,
    written,
    supported,
    prompt: { label: part.label, prompt, images: questionImages(content) },
  };
}

// Each part owns its own answer keys, even when several grids share a page.
export function wordPartAnswer(
  fields: WordFields | undefined,
  text: string,
  cells?: Record<string, string>,
): LocalPartAnswer {
  if (!fields) return { text, images: [] };
  const values = fields.fromCells(cells ?? {});
  return fields.kind === 'blanks' ? { blanks: values } : { cells: values };
}
