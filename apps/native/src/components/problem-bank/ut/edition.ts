import { tangentImage } from './tangent';
import type { NotebookProblemPublicContent } from '../../../../../../lib/problem-bank/schema';
import type { LocalProblem } from '../../../domain/models';
import editions from './editions.json';

export type PaperEdition = { course: string; marks: number | null; source: string };
const registry: Record<string, (string | number | null)[]> = editions;

// A display cache key, never an authorization check. A changed version stays
// in the existing practice layout until its content has been reviewed again.
export function editionKey(p: Pick<LocalProblem, 'courseId' | 'id' | 'updatedAt'>) {
  const input = [p.courseId, p.id, p.updatedAt].join('/');
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) h = Math.imul(h ^ input.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
export function paperEdition(p: LocalProblem): PaperEdition | null {
  if (p.status !== 'published') return null;
  const entry = registry[editionKey(p)];
  if (!entry) return null;
  const [course, marks, source] = entry;
  return {
    course: String(course),
    marks: typeof marks === 'number' ? marks : null,
    source: String(source || ''),
  };
}

export function marksText(marks: number, zh: boolean) {
  return zh ? '[' + marks + ' 分]' : '[' + marks + (marks === 1 ? ' mark]' : ' marks]');
}

// Keep both drafts intact while switching, but only ever grade the visible mode.
export function activeResponse<
  T extends { text?: string; handwriting?: unknown; images?: unknown[] },
>(draft: T, ink: boolean) {
  if (ink) return { ...draft, text: '', images: undefined };
  const { handwriting: _ink, ...typed } = draft;
  return typed;
}

// Layout-only repairs for the specific reviewed revisions. Keep original
// option IDs on wire and never change the stored rubric or student draft.
export function formatEdition(problem: LocalProblem): LocalProblem {
  const key = editionKey(problem);
  const c = problem.publicContent as NotebookProblemPublicContent;
  if (key === '1qkbmpa' && c.type === 'choice') {
    const images = (c.assets?.images ?? []).map((i) => ({
      ...i,
      src: tangentImage,
      width: 1120,
      height: 720,
    }));
    const analysis = String(problem.grading.analysis ?? '').replace(
      / The supplied value is a source given[^.]*\.$/,
      '',
    );
    return {
      ...problem,
      publicContent: { ...c, assets: { images } },
      grading: { ...problem.grading, analysis },
    };
  }
  if (key === 'tpchz2' && c.type === 'choice') {
    return {
      ...problem,
      publicContent: {
        ...c,
        stem: c.stem.replace(/([a-z])\$\s*K\s*\$/g, (_, letter) => letter + ' $K$'),
        options: c.options.map((o) => ({
          ...o,
          label: o.label.replace(/^\$\s*\$(K=[^$]+)\$\.\$$/, (_, formula) => '$' + formula + '$.'),
        })),
      },
    };
  }
  if (key === '1roy542' && c.type === 'choice')
    return {
      ...problem,
      publicContent: { ...c, stem: c.stem.replace(/\x60\x60([^\n]+?)''/g, '“$1”') },
    };
  if (key === 'cuh8gu' && c.type === 'fill_blank')
    return {
      ...problem,
      publicContent: {
        ...c,
        stemTemplate: c.stemTemplate.replace(/=(\{\{[\w-]+\}\})\$/g, (_, blank) => '=$ ' + blank),
      },
    };
  return problem;
}

export function optionLetter(problem: LocalProblem, id: string) {
  return editionKey(problem) === '1qkbmpa' ? id.replace(/^1(?=[ABC]$)/, '') : id;
}
