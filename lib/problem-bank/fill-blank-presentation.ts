import { parseCodeTemplate, type CodeSlotTemplate } from './code-slots';
import type { NotebookProblemPublicFillBlank } from './schema';

/** Display answer references as numbered blanks, including inside code fences. */
export function fillBlankPrompt(template: string, blankIds: readonly string[]): string {
  return template.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_match, raw: string) => {
    const index = blankIds.indexOf(raw.trim());
    return index >= 0 ? `[${index + 1}] ____` : '____';
  });
}

export function inlinePythonBlanks(content: Partial<NotebookProblemPublicFillBlank>) {
  if (content.blankLayout !== 'inline' || !content.blanks?.length || !content.stemTemplate)
    return null;
  const { blanks, stemTemplate } = content;
  if (blanks.some((blank) => blank.answerKind !== 'code_token')) return null;
  for (const block of stemTemplate.matchAll(
    /^[ \t]*(`{3,}|~{3,})[ \t]*(?:python|py)[ \t]*\n([\s\S]*?)^[ \t]*\1[ \t]*$/gim,
  )) {
    const slots = blanks.map(({ id, placeholder }) => ({
      id,
      kind: 'expr' as const,
      hint: placeholder,
    }));
    const segments = parseCodeTemplate(block[2], slots);
    const order = segments?.flatMap((segment) =>
      segment.kind === 'slot' ? [segment.slot.id] : [],
    );
    if (order?.length !== slots.length || order.some((id, index) => id !== slots[index].id))
      continue;
    const template: CodeSlotTemplate = {
      template: block[2].trim(),
      slots,
      initialValues: {},
      derived: false,
    };
    const stem = (
      stemTemplate.slice(0, block.index) + stemTemplate.slice(block.index + block[0].length)
    ).trim();
    return { stem, template };
  }
  return null;
}
