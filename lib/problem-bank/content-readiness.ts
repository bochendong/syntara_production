import { formatPartLabel } from './multipart';
import { memoryDiagramBlankIds } from './memory-diagram';
import type { NotebookProblemImportDraft } from './schema';

/** 大题：共享题干和每一问分别按普通题检查，再查小问之间的对应关系。 */
function multipartReadinessErrors(draft: NotebookProblemImportDraft): string[] {
  const content = draft.publicContent;
  if (content.type !== 'multipart') return [];
  const errors = problemContentReadinessErrors({
    ...draft,
    type: 'short_answer',
    publicContent: { type: 'short_answer', stem: content.stem },
    grading: { type: 'short_answer' },
  });
  const labels = content.parts.map((part) => part.label);
  if (content.parts.length < 2) errors.push('小问：只有一问的题请改成普通题');
  if (new Set(labels).size !== labels.length) errors.push('小问：编号不能重复');
  const gradingParts = draft.grading.type === 'multipart' ? draft.grading.parts : [];
  for (const part of content.parts) {
    const label = formatPartLabel(part.label);
    const grading = gradingParts.find((item) => item.label === part.label)?.grading;
    if (!grading || grading.type !== part.content.type) {
      errors.push(`小问 ${label}：缺少与题型一致的评分数据`);
      continue;
    }
    for (const error of problemContentReadinessErrors({
      ...draft,
      type: part.content.type,
      publicContent: part.content,
      grading,
    })) {
      errors.push(`小问 ${label}：${error}`);
    }
  }
  if (gradingParts.some((item) => !labels.includes(item.label))) {
    errors.push('小问：评分数据里有题面不存在的小问');
  }
  return errors;
}

/** Delivery invariants apply to all generated/imported/edited subjects. */
export function problemContentReadinessErrors(draft: NotebookProblemImportDraft): string[] {
  const content = draft.publicContent;
  if (content.type === 'multipart') return multipartReadinessErrors(draft);
  const text = content.type === 'fill_blank' ? content.stemTemplate : content.stem;
  const errors: string[] = [];
  const diagramBlanks = content.memoryDiagram ? memoryDiagramBlankIds(content.memoryDiagram) : [];
  if (diagramBlanks.length && content.type !== 'fill_blank') {
    errors.push('题面结构：内存图里的可作答空格需要使用填空题');
  }
  let fence = '';
  let tableColumns = 0;
  let previousRow = 0;
  const cells = (line: string) =>
    line
      .trim()
      .replace(/`[^`]*`/g, 'CODE')
      .replace(/\\\|/g, 'PIPE')
      .replace(/^\||\|$/g, '')
      .split('|');
  for (const line of [...text.split('\n'), '']) {
    const match = line.match(/^\s*(`{3,}|~{3,})/);
    if (!fence && /^\s*\|.*(?:`{3,}|~{3,})/.test(line)) {
      errors.push('题面结构：多行代码不得嵌入 Markdown 表格；请使用独立代码块并在后面放置对应填空');
    }
    if (!match) {
      if (fence) continue;
      if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
        const row = cells(line);
        const separator = row.every((cell) => /^\s*:?-{3,}:?\s*$/.test(cell));
        if (separator) {
          if (!previousRow || previousRow !== row.length)
            errors.push('题面结构：表格表头与分隔行列数不一致');
          tableColumns = row.length;
        } else if (tableColumns && row.length !== tableColumns) {
          errors.push('题面结构：表格各行列数必须一致；代码中的竖线需要转义');
        }
        previousRow = row.length;
      } else {
        if (previousRow > 1 && !tableColumns)
          errors.push('题面结构：表格缺少连续的表头和分隔行，不能用空行拆开表格');
        tableColumns = 0;
        previousRow = 0;
      }
      continue;
    }
    if (!fence) fence = match[1];
    else if (match[1][0] === fence[0] && match[1].length >= fence.length) fence = '';
  }
  if (fence) errors.push('题面结构：代码围栏未闭合，请保留完整代码块与缩进');
  // 简答/表格等题型没有空位答题格，留下的 {{answer-1}} 学生只能看着
  if (
    content.type !== 'fill_blank' &&
    content.type !== 'code' &&
    /\{\{\s*[\w-]+\s*\}\}/.test(text)
  ) {
    errors.push('题面结构：只有填空题能用 {{id}} 空位标记；请改成填空题或表格题，或去掉标记');
  }
  if (content.type === 'fill_blank') {
    const usesFields = content.blankLayout === 'fields';
    const inlineCodeBlanks = usesFields
      ? []
      : content.blanks.filter((blank) => blank.answerKind === 'code_token');
    for (const blank of inlineCodeBlanks) {
      const codeBlocks = [
        ...text.matchAll(/^[ \t]*(`{3,}|~{3,})[ \t]*[A-Za-z][^\n]*\n([\s\S]*?)^[ \t]*\1[ \t]*$/gm),
      ];
      if (
        !codeBlocks.some((block) =>
          [...block[2].matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].some(
            (match) => match[1].trim() === blank.id,
          ),
        )
      ) {
        errors.push('题面结构：代码填空必须保留在完整的带语言标记代码块内');
      }
    }
    const ids = content.blanks.map((blank) => blank.id);
    const markers = [...text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((match) => match[1].trim());
    const figureBlanks = content.blankLayout === 'figure' && Boolean(content.assets?.images.length);
    const gradingIds =
      draft.grading.type === 'fill_blank' ? draft.grading.blanks.map((blank) => blank.id) : [];
    if (usesFields && (markers.length || diagramBlanks.length)) {
      errors.push('Separate answer fields must not also appear inline.');
    }
    if (
      new Set(ids).size !== ids.length ||
      new Set(gradingIds).size !== gradingIds.length ||
      (diagramBlanks.length > 0 &&
        (diagramBlanks.length !== ids.length ||
          new Set(diagramBlanks).size !== diagramBlanks.length ||
          diagramBlanks.some((id) => !ids.includes(id)))) ||
      ids.some(
        (id) =>
          (!usesFields && !figureBlanks && !markers.includes(id) && !diagramBlanks.includes(id)) ||
          !gradingIds.includes(id),
      ) ||
      markers.some((id) => !ids.includes(id)) ||
      gradingIds.some((id) => !ids.includes(id))
    ) {
      errors.push('题面结构：填空标记、作答项和评分项必须一一对应');
    }
    if (
      draft.grading.type === 'fill_blank' &&
      draft.grading.answerVariants?.some(
        (variant) =>
          ids.some((id) => !variant[id]?.trim()) ||
          Object.keys(variant).some((id) => !ids.includes(id)),
      )
    ) {
      errors.push('题面结构：每组替代答案必须完整对应所有填空项');
    }
    if (
      draft.grading.type === 'fill_blank' &&
      draft.grading.blanks.some((blank) => !blank.acceptedAnswers.some((answer) => answer.trim()))
    ) {
      errors.push('题面结构：每个空格必须提供可验证的参考答案');
    }
  }
  return errors;
}
