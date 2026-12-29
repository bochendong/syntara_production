import { tangentImage } from './tangent';
import type { NotebookProblemPublicContent } from '../../../../../../lib/problem-bank/schema';
import type { LocalProblem } from '../../../domain/models';
import editions from './editions.json';
import placements from './placements.json';
import {
  calculusPaperSourceTag,
  paperSetPositionTag,
  paperSetPosition,
} from '../../../data/problem-bank-filters';

// Source, reading order within the source, and an optional topic for
// legacy imports whose chapter was a filename or was missing.
const catalog: Record<string, (string | number)[]> = placements;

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

export function groupExamProblem(p: LocalProblem): LocalProblem {
  if (p.status !== 'published') return p;
  const key = editionKey(p);
  // This extract is Q7 of the already catalogued 2023F final.
  // Keep its separate review assignment without creating another final.
  if (key === 'dhl2iy' || key === 'hom044')
    return { ...p, tags: p.tags.filter((t) => t !== 'UTSG 2023 Final · Q7') };
  const row = catalog[key];
  if (!row) return p;
  const [name, order, topic] = row;
  const tags = [...p.tags];
  if (typeof name === 'string' && name) {
    if (!paperSetPosition(tags, name)) tags.push(paperSetPositionTag(name, String(order)));
    const source = calculusPaperSourceTag(name);
    if (source && !tags.includes(source)) tags.push(source);
    if (registry[key]?.[0] === 'MAT136' && !tags.includes('原卷有暂缓题'))
      tags.push('原卷有暂缓题');
  }
  if (typeof topic === 'string')
    return { ...p, tags, chapterName: topic, chapterId: 'ut-topic:' + topic };
  return { ...p, tags };
}

// A source collection can group several versions of the same quiz. If
// its suffix conflicts with the explicit version, leave that to the stem.
export function quizSource(source: string, stem: unknown) {
  const version =
    typeof stem === 'string' &&
    /^(?:Quiz|小测)\s*\d+\s*·\s*(?:Version|版本)\s*([A-Z])\s*(?:\n|$)/.exec(stem);
  const suffix = /Quiz ([A-Z])$/.exec(source);
  return version && suffix && version[1] !== suffix[1] ? source.slice(0, -2) : source;
}

// Only localize the printed label. The original source is also a catalogue
// key for grouping questions, whose value must survive language changes.
export function printedSource(source: string, language?: string) {
  return language === 'en-US' && source === '期中复习题集' ? 'Midterm Review' : source;
}

export function paperEdition(p: LocalProblem, language?: string): PaperEdition | null {
  if (p.status !== 'published') return null;
  const key = editionKey(p);
  const entry = registry[key];
  if (!entry) return null;
  const [course, marks, source] = entry;
  return {
    course: String(course),
    marks: typeof marks === 'number' ? marks : null,
    source: printedSource(
      quizSource(String(catalog[key]?.[0] || source || ''), p.publicContent.stem),
      language,
    ),
  };
}

export function marksText(marks: number, zh: boolean) {
  return zh ? '[' + marks + ' 分]' : '[' + marks + (marks === 1 ? ' mark]' : ' marks]');
}

// Keep both drafts intact while switching, but only ever grade the visible mode.
export function activeResponse<
  T extends { text?: string; wordDocx?: string; handwriting?: unknown; images?: unknown[] },
>(draft: T, ink: boolean) {
  if (ink) {
    const { wordDocx: _docx, ...written } = draft;
    return { ...written, text: '', images: undefined };
  }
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
  const { options } = problem.publicContent;
  // Internal keys (e.g. chemical names) can be much longer than the badge.
  // Renumber the whole set consistently even in history and solution views.
  if (
    problem.id?.startsWith('word-handout:') ||
    (Array.isArray(options) && options.some((o) => typeof o?.id === 'string' && o.id.length > 2))
  ) {
    const index = Array.isArray(options) ? options.findIndex((option) => option?.id === id) : -1;
    return index < 0 ? '—' : String.fromCharCode(65 + index);
  }
  return editionKey(problem) === '1qkbmpa' ? id.replace(/^1(?=[ABC]$)/, '') : id;
}
