import type {
  LocalizableProblemContent,
  ProblemContentLanguage,
} from '../../../../../lib/problem-bank/i18n';
import { useContext, useEffect, useState, useMemo } from 'react';
import type { LocalProblem } from '../../domain/models';
import type { ProblemWord } from '../../../../../lib/problem-bank/word-source';
import { ProblemWordLoader } from './word-file';
import { originalFile, wordNodes } from './word-bytes';
import type { OriginalPart } from './word-part';

async function readPaper(saved: ProblemWord) {
  const [{ renderWordRows }, { openWord }, { typesetParagraph }] = await Promise.all([
    import('../handout/render-word'),
    import('../../data/handout-template'),
    import('../lesson-math'),
  ]);
  const file = originalFile(saved);
  const { body } = await openWord(file);
  const nodes = wordNodes(body);
  const { rows, ...size } = await renderWordRows(file, body, nodes, false, true);
  const parts = new Map<string, OriginalPart>();
  const invalid = new Error('原稿与题目版本不匹配，请刷新题库。');
  const w = body.namespaceURI;
  rows.forEach((row, i) => {
    const node = nodes[i];
    typesetParagraph(node, row);
    const enabled = (tag: string) => {
      const el = node.getElementsByTagNameNS(w, tag)[0];
      return el && !['0', 'off', 'false'].includes(el.getAttributeNS(w, 'val') ?? '');
    };
    if (enabled('keepNext')) row.dataset.keep = 'true';
    if (
      enabled('pageBreakBefore') ||
      Array.from(nodes[i - 1]?.getElementsByTagNameNS(w, 'br') ?? []).some(
        (n) => n.getAttributeNS(w, 'type') === 'page',
      )
    )
      row.dataset.page = 'true';
  });
  for (const [
    i,
    { label, type, start, stop, options, optionIds, after },
  ] of saved.index.parts.entries()) {
    if (
      stop > rows.length ||
      start > stop ||
      options.length !== optionIds.length ||
      parts.has(label)
    )
      throw invalid;
    const choices = new Map<string, HTMLElement[]>();
    options.forEach((at, j) => {
      const end = options[j + 1] ?? after;
      if (!end || end <= at || end > rows.length) throw invalid;
      choices.set(optionIds[j], rows.slice(at, end));
    });
    const table = type === 'table' ? nodes[stop] : undefined;
    if (type === 'table' && table?.localName !== 'tbl') throw invalid;
    // The exclusive end is also the first editable paragraph after the answer.
    // Its DOCX space-before reserves the editor overlay, already present here.
    const end = saved.index.parts[i + 1]?.start ?? rows.length;
    const boundary = table ? stop + 1 : after;
    const following = boundary === undefined ? [] : rows.slice(boundary, end);
    if (following.length) {
      const first = following[0];
      if (!table && !options.length) first.style.marginTop = '0';
      if (
        !first.textContent?.trim() &&
        !first.querySelector('img, math, br') &&
        !first.dataset.page
      )
        following.shift();
    }
    parts.set(label, { type, prompt: rows.slice(start, stop), choices, table, following });
  }
  return { parts, paper: { ...size, multiPage: true } };
}
type Paper = Awaited<ReturnType<typeof readPaper>>;

// Translations are separate from the authored DOCX. Overlay only translated fields,
// leaving unaffected paragraphs and cells on the saved version.
function bindParts(
  paper: Paper,
  content: LocalizableProblemContent,
  language?: ProblemContentLanguage,
) {
  const parts = new Map<string, OriginalPart>();
  const fields = [{ label: '', content }, ...(content.parts ?? [])];
  if (fields.length !== paper.parts.size) return;
  for (const { label, content: piece } of fields) {
    const block = paper.parts.get(label);
    if (
      !block ||
      piece.type !== block.type ||
      block.choices.size !== (piece.options?.length ?? 0) ||
      piece.options?.some((o) => !block.choices.has(o.id))
    )
      return;
    const translation = language && piece.translations?.[language];
    const choices = new Map(block.choices);
    for (const item of translation?.options ?? []) choices.delete(item.id);
    const translatedGrid = translation?.tableColumns?.length || translation?.tableCells?.length;
    parts.set(label, {
      ...block,
      choices,
      table: translatedGrid ? undefined : block.table,
      translated: !!(
        translation?.stem ||
        translation?.stemTemplate ||
        translation?.statementSections?.length
      ),
      stem: piece.stem,
    });
  }
  return parts;
}
export function useWordPaper(problem: LocalProblem, language?: ProblemContentLanguage) {
  const load = useContext(ProblemWordLoader);
  const { courseId, id, publicContent } = problem;
  const source = publicContent?.wordSource;
  const key = JSON.stringify([courseId, id, source]);
  const [version, retry] = useState(0);
  const [result, set] = useState<{ key: string; version: number; value?: Paper; error?: string }>();
  useEffect(() => {
    if (typeof source !== 'string') return;
    let live = true;
    void load(courseId, id, source)
      .then(readPaper)
      .then(
        (value) => {
          if (live) set({ key, version, value });
        },
        (cause) => {
          if (live)
            set({
              key,
              version,
              error: cause instanceof Error ? cause.message : '无法打开题目原稿。',
            });
        },
      );
    return () => {
      live = false;
    };
  }, [courseId, id, source, load, key, version]);
  const current = result?.key === key && result.version === version ? result : undefined;
  const document = current?.value;
  const parts = useMemo(
    () => document && bindParts(document, publicContent as LocalizableProblemContent, language),
    [document, publicContent, language],
  );
  if (typeof source !== 'string') return {};
  return {
    value: document && parts ? { ...document, parts } : undefined,
    loading: !current,
    error:
      current?.error ?? (document && !parts ? '原稿与题目版本不匹配，请刷新题库。' : undefined),
    retry: () => retry(version + 1),
  };
}
