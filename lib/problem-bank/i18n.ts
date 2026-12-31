export type ProblemContentLanguage = 'zh-CN' | 'en-US';

/** Prefer the English version. The localization helpers fall back to the original content. */
export const DEFAULT_PROBLEM_CONTENT_LANGUAGE: ProblemContentLanguage = 'en-US';

/** Structural contract shared with the native client, without server schema dependencies. */
export type LocalizableProblemContent = {
  type: string;
  stem?: string;
  stemTemplate?: string;
  explanation?: string;
  constraints?: string[];
  starterCodeDescription?: string;
  statementSections?: Array<{ id: string; title?: string; body?: string; items?: string[] }>;
  sampleIO?: Array<{ input: string; output: string; explanation?: string }>;
  assets?: { images?: Array<{ id: string; alt?: string; caption?: string }> };
  options?: Array<{ id: string; label: string }>;
  blanks?: Array<{ id: string; placeholder?: string }>;
  columns?: Array<{
    id: string;
    header: string;
    role: 'given' | 'answer';
    answerRowIds?: string[];
    cellKind: string;
  }>;
  rows?: Array<{ id: string; cells: Record<string, string> }>;
  parts?: Array<{ label: string; content: LocalizableProblemContent }>;
  translations?: Partial<
    Record<
      ProblemContentLanguage,
      {
        title?: string;
        chapterName?: string;
        stem?: string;
        stemTemplate?: string;
        explanation?: string;
        constraints?: string[];
        starterCodeDescription?: string;
        statementSections?: Array<{ id: string; title?: string; body?: string; items?: string[] }>;
        sampleExplanations?: Array<{ index: number; explanation: string }>;
        assetTexts?: Array<{ id: string; alt?: string; caption?: string }>;
        options?: Array<{ id: string; label: string }>;
        tableColumns?: Array<{ id: string; header: string }>;
        tableCells?: Array<{ rowId: string; colId: string; value: string }>;
      }
    >
  >;
};

export type LocalizableProblemRecord = {
  title: string;
  publicContent: LocalizableProblemContent;
  sourceMeta?: Record<string, unknown> | null;
};

/** Conservatively leave common code syntax untouched even when imported as text. */
function mayContainCode(value: string): boolean {
  return /[`()[\]{}=<>]|(?:^|\n)\s*(?:def|class|for|while|if|elif|else|return|import|from)\b/.test(
    value,
  );
}

// These are control labels on imported worksheets. Unknown hints may contain
// Python or mathematical symbols and must remain verbatim.
const blankLabels = new Map([
  ['Line number', '行号'],
  ['Corrected line of Python', '修改后的 Python 代码行'],
  ['Corrected statement', '修改后的语句'],
  ['Step letters in order', '按顺序填写步骤字母'],
  ['Initial value', '初始值'],
]);

function chineseBlankLabel(label: string) {
  const part = /^Part (\d+) — (.+)$/.exec(label);
  const translated = blankLabels.get(part?.[2] ?? label);
  if (translated) return part ? `第 ${part[1]} 部分 — ${translated}` : translated;
  return label.replace(/^Stage (\d+)$/, '第 $1 阶段');
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readTitleTranslation(
  sourceMeta: Record<string, unknown> | null | undefined,
  language: ProblemContentLanguage,
): string | null {
  const meta = readRecord(sourceMeta);
  const translations = readRecord(meta?.translations);
  const languageTranslations = readRecord(translations?.[language]);
  const title = languageTranslations?.title;
  return typeof title === 'string' && title.trim() ? title : null;
}

export function getLocalizedProblemTitle(
  problem: LocalizableProblemRecord,
  language: ProblemContentLanguage = DEFAULT_PROBLEM_CONTENT_LANGUAGE,
): string {
  return (
    problem.publicContent.translations?.[language]?.title ??
    readTitleTranslation(problem.sourceMeta, language) ??
    problem.title
  );
}

export function getLocalizedProblemContent<T extends LocalizableProblemContent>(
  content: T,
  language: ProblemContentLanguage = DEFAULT_PROBLEM_CONTENT_LANGUAGE,
): T {
  const translation = content.translations?.[language];
  const next = { ...content };
  if (content.type === 'multipart' && content.parts)
    next.parts = content.parts.map((part) => ({
      ...part,
      content: getLocalizedProblemContent(part.content, language),
    }));
  if (!translation) return next as T;
  if ('stem' in next && translation.stem) {
    next.stem = translation.stem;
  }
  if (next.type === 'fill_blank' && (translation.stemTemplate || translation.stem)) {
    next.stemTemplate = translation.stemTemplate || translation.stem;
    if (language === 'zh-CN' && Array.isArray(next.blanks)) {
      next.blanks = next.blanks.map((blank) =>
        typeof blank?.placeholder === 'string'
          ? { ...blank, placeholder: chineseBlankLabel(blank.placeholder) }
          : blank,
      );
    }
  }
  if (translation.explanation) {
    next.explanation = translation.explanation;
  }
  if (translation.constraints) next.constraints = translation.constraints;
  if (translation.starterCodeDescription)
    next.starterCodeDescription = translation.starterCodeDescription;
  if (next.type === 'code' && translation.statementSections && next.statementSections) {
    const texts = new Map(translation.statementSections.map((section) => [section.id, section]));
    next.statementSections = next.statementSections.map((section) => {
      const translated = texts.get(section.id);
      return {
        ...section,
        ...(translated?.title ? { title: translated.title } : {}),
        ...(translated?.body ? { body: translated.body } : {}),
        ...(translated?.items ? { items: translated.items } : {}),
      };
    });
  }
  if (translation.sampleExplanations && next.sampleIO) {
    const explanations = new Map(
      translation.sampleExplanations.map((item) => [item.index, item.explanation]),
    );
    next.sampleIO = next.sampleIO.map((sample, index) => ({
      ...sample,
      ...(explanations.has(index) ? { explanation: explanations.get(index) } : {}),
    }));
  }
  if (translation.assetTexts && next.assets?.images) {
    const texts = new Map(translation.assetTexts.map((item) => [item.id, item]));
    next.assets = {
      ...next.assets,
      images: next.assets.images.map((image) => {
        const translated = texts.get(image.id);
        return {
          ...image,
          ...(translated?.alt ? { alt: translated.alt } : {}),
          ...(translated?.caption ? { caption: translated.caption } : {}),
        };
      }),
    };
  }
  if (next.type === 'choice' && translation.options?.length) {
    const labelsById = new Map(translation.options.map((option) => [option.id, option.label]));
    next.options = next.options?.map((option) => ({
      ...option,
      label: labelsById.get(option.id) ?? option.label,
    }));
  }
  if (next.type === 'table' && next.columns && next.rows) {
    const headers = new Map<string, string>();
    const duplicateHeaders = new Set<string>();
    for (const item of translation.tableColumns ?? []) {
      if (headers.has(item.id)) duplicateHeaders.add(item.id);
      else headers.set(item.id, item.header);
    }
    next.columns = next.columns.map((column) => ({
      ...column,
      header:
        duplicateHeaders.has(column.id) || mayContainCode(column.header)
          ? column.header
          : (headers.get(column.id) ?? column.header),
    }));
    // Only teacher-supplied text cells may change. Code, Python values, output,
    // answer cells, unknown rows/columns and the grading keys remain unchanged.
    const textColumns = next.columns.filter((column) => column.cellKind === 'text');
    const translations = new Map<string, string>();
    const duplicates = new Set<string>();
    for (const item of translation.tableCells ?? []) {
      const key = JSON.stringify([item.rowId, item.colId]);
      if (translations.has(key)) duplicates.add(key);
      else translations.set(key, item.value);
    }
    next.rows = next.rows.map((row) => {
      const cells = { ...row.cells };
      for (const { id: colId, role, answerRowIds } of textColumns) {
        if (role === 'answer' && (!answerRowIds || answerRowIds.includes(row.id))) continue;
        const key = JSON.stringify([row.id, colId]);
        // Occupancy exercises mix two given tuples with a percentage label.
        // Translate only that label locally, never the tuples or the target.
        if (
          language === 'zh-CN' &&
          (translation.stem || translation.tableColumns?.length) &&
          Object.hasOwn(cells, colId) &&
          typeof cells[colId] === 'string' &&
          !translations.has(key)
        ) {
          cells[colId] = cells[colId].replace(
            /^(\(\d+, \d+\), \(\d+, n\) — )target (\d+(?:\.\d+)?%)$/,
            '$1目标 $2',
          );
        }
        if (
          Object.hasOwn(cells, colId) &&
          (!mayContainCode(cells[colId]) ||
            (/^(?:\[[A-Za-z]\]\s*)?(?:There|The|This|In |Line |[A-Za-z][\w-]* (?:is|are|has)\b)/.test(
              cells[colId],
            ) &&
              !cells[colId].includes('\n'))) &&
          !duplicates.has(key) &&
          translations.has(key)
        )
          cells[colId] = translations.get(key)!;
      }
      return { ...row, cells };
    });
  }

  return next as T;
}

function contentHasTranslation(
  content: LocalizableProblemContent,
  language: ProblemContentLanguage,
): boolean {
  const translation = content.translations?.[language];
  return Boolean(
    translation?.title ||
    translation?.chapterName ||
    translation?.stem ||
    translation?.stemTemplate ||
    translation?.explanation ||
    translation?.constraints?.length ||
    translation?.starterCodeDescription ||
    translation?.statementSections?.some(
      (section) => section.title || section.body || section.items?.length,
    ) ||
    translation?.sampleExplanations?.length ||
    translation?.assetTexts?.length ||
    translation?.options?.length ||
    translation?.tableColumns?.length ||
    translation?.tableCells?.length ||
    content.parts?.some((part) => contentHasTranslation(part.content, language)),
  );
}

/** With no language specified, detect either translation so both kinds of base work. */
export function hasProblemTranslation(
  problem: LocalizableProblemRecord | null | undefined,
  language?: ProblemContentLanguage,
): boolean {
  if (!problem) return false;
  const languages: ProblemContentLanguage[] = language ? [language] : ['zh-CN', 'en-US'];
  return languages.some(
    (locale) =>
      Boolean(readTitleTranslation(problem.sourceMeta, locale)) ||
      contentHasTranslation(problem.publicContent, locale),
  );
}
