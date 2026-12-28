import {
  DEFAULT_PROBLEM_CONTENT_LANGUAGE,
  getLocalizedProblemContent,
  type ProblemContentLanguage,
  type LocalizableProblemContent,
} from '../../../../lib/problem-bank/i18n';
import { protectProblemMath } from '../../../../lib/problem-bank/problem-prose-math';
import type { LocalProblem } from '../domain/models';
import { splitNotebookName } from './notebook-reading';

export type { ProblemContentLanguage } from '../../../../lib/problem-bank/i18n';
export { DEFAULT_PROBLEM_CONTENT_LANGUAGE };

// A translated list title or chapter name alone doesn't change the paper.
function hasPaperTranslation(content: LocalizableProblemContent): boolean {
  return (
    (['en-US', 'zh-CN'] as const).some((locale) =>
      Object.entries(content.translations?.[locale] ?? {}).some(
        ([key, value]) =>
          key !== 'title' &&
          key !== 'chapterName' &&
          (typeof value === 'string' ? !!value.trim() : Array.isArray(value) && value.length > 0),
      ),
    ) || !!content.parts?.some((part) => hasPaperTranslation(part.content))
  );
}

export function hasBilingualProblem(problem: LocalProblem): boolean {
  return hasPaperTranslation(problem.publicContent as LocalizableProblemContent);
}

/** Match paper labels to the source prose, even when the catalogue title is in another language. */
export function problemDisplayLanguage(
  problem: LocalProblem,
  requested: ProblemContentLanguage = DEFAULT_PROBLEM_CONTENT_LANGUAGE,
): ProblemContentLanguage {
  const content = problem.publicContent as LocalizableProblemContent;
  if (hasBilingualProblem(problem) || problem.type === 'code' || content.type === 'code')
    return requested;
  const prompts = [content, ...(content.parts ?? []).map((part) => part.content)]
    .filter((item) => item.type !== 'code')
    .map((item) => (item.type === 'fill_blank' ? (item.stemTemplate ?? item.stem) : item.stem))
    .join('\n')
    .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*\r?$/gm, ' ')
    .replace(/`[^`\n]*`|\{\{[\w-]+\}\}|!\[[^\]\n]*\]\([^\n)]*\)/g, ' ');
  const math = protectProblemMath(prompts, () => ' ');
  const prose = math.restore(math.text);
  const han = prose.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words = prose.match(/\b[A-Za-z][a-z]+\b/g)?.length ?? 0;
  if ((han >= 2 && han > 2 * words) || (!words && /^\s*求/.test(prose))) return 'zh-CN';
  if (
    (words >= 2 && words > 2 * han) ||
    (!han &&
      /^\s*(?:compute|find|evaluate|simplify|solve|differentiate|integrate|prove|sketch)\b/i.test(
        prose,
      ))
  )
    return 'en-US';
  // Symbols, abbreviations and mixed-language prompts don't establish a language.
  return requested;
}

function localizedGrading(
  input: LocalProblem['grading'],
  language: ProblemContentLanguage,
): LocalProblem['grading'] {
  if (!input) return input;
  if (input.type === 'multipart' && Array.isArray(input.parts)) {
    input = {
      ...input,
      parts: input.parts.map((part) =>
        part?.grading && part.grading.type !== 'code'
          ? { ...part, grading: localizedGrading(part.grading, language) }
          : part,
      ),
    };
  }
  // A translated solution may only replace text the user already has. In
  // particular, a preview without grading must stay a preview without answers.
  const translations = input?.presentation as
    | Partial<Record<ProblemContentLanguage, Record<string, unknown>>>
    | undefined;
  const solution = translations?.[language];
  const grading = solution ? { ...input } : input;
  if (solution) {
    for (const key of ['analysis', 'referenceAnswer', 'referenceProof']) {
      const original = grading[key];
      const next = solution[key];
      if (
        typeof original === 'string' &&
        original.trim() &&
        typeof next === 'string' &&
        next.trim()
      )
        grading[key] = next;
    }
  }
  if (language === 'en-US' && input.type === 'fill_blank' && Array.isArray(input.blanks)) {
    // A bilingual key can list a Chinese synonym first. Keep all accepted
    // alternatives, but show the English form on the solution sheet.
    return {
      ...grading,
      blanks: input.blanks.map((blank) => {
        const answers: unknown = blank?.acceptedAnswers;
        if (
          !Array.isArray(answers) ||
          typeof answers[0] !== 'string' ||
          !/\p{Script=Han}/u.test(answers[0])
        )
          return blank;
        const english = answers.find(
          (item) =>
            typeof item === 'string' && /[A-Za-z]/.test(item) && !/\p{Script=Han}/u.test(item),
        );
        return english
          ? { ...blank, acceptedAnswers: [english, ...answers.filter((a) => a !== english)] }
          : blank;
      }),
    };
  }
  return grading;
}

/** Localize only the presentation; attempts and grading keep the original record. */
export function localizeProblem(
  problem: LocalProblem,
  language: ProblemContentLanguage = DEFAULT_PROBLEM_CONTENT_LANGUAGE,
): LocalProblem {
  const publicContent = getLocalizedProblemContent(
    problem.publicContent as LocalizableProblemContent,
    language,
  );
  const translatedStem = 'stem' in publicContent ? publicContent.stem : undefined;
  const translation = publicContent.translations?.[language];
  const grading = localizedGrading(problem.grading, language);
  // Respect the course's ordering. A bilingual label for a numbered chapter
  // is current only when both its source name and its position still match.
  const chapterNumber =
    problem.chapterId && problem.chapterName && !problem.chapterId.startsWith('topic:')
      ? splitNotebookName(problem.chapterName).number
      : null;
  const sourceLanguage = language === 'zh-CN' ? 'en-US' : 'zh-CN';
  const chapter = translation?.chapterName;
  const useChapter =
    chapter &&
    (!chapterNumber ||
      (publicContent.translations?.[sourceLanguage]?.chapterName === problem.chapterName &&
        splitNotebookName(chapter).number === chapterNumber));
  return {
    ...problem,
    publicContent,
    grading,
    ...(useChapter ? { chapterName: chapter } : {}),
    title:
      translation?.title ??
      (typeof translatedStem === 'string' && translatedStem !== problem.publicContent.stem
        ? translatedStem.replace(/\s+/g, ' ')
        : problem.title),
  };
}
