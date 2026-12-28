import {
  codeSlotTemplateFor,
  initialCodeForSlots,
  type CodeSlotTemplate,
} from '../../../../lib/problem-bank/code-slots';
import type { LocalPartAnswer, LocalProblemPart } from './multipart-problem';

// Only explicit blanks start empty. Inferred templates may have a real starter body.
// Compare against the assembled skeleton (including synthetic "pass" for blocks).
// Whitespace typed into an empty blank is retained in the draft but cannot submit it.
export function emptyCodeSlotAnswer(template: CodeSlotTemplate | null, code: string) {
  if (!template || template.derived) return false;
  return code.replace(/\s+/g, '') === initialCodeForSlots(template).replace(/\s+/g, '');
}

export function emptyCodeSlotParts(
  parts: LocalProblemPart[],
  drafts: Record<string, LocalPartAnswer>,
) {
  const empty = new Set<string>();
  for (const { label, type, content } of parts) {
    const code = drafts[label]?.code;
    if (
      type !== 'code' ||
      !code ||
      typeof content.template !== 'string' ||
      !Array.isArray(content.slots)
    )
      continue;
    const template = codeSlotTemplateFor({ template: content.template, slots: content.slots });
    if (emptyCodeSlotAnswer(template, code)) empty.add(label);
  }
  return empty;
}

// A function stub with an empty inferred body is displayed as an editable
// blank. The Python representation adds "pass" even before the first keystroke.
export function untouchedHandoutCode(
  template: CodeSlotTemplate | null,
  code: string,
  starter: unknown,
) {
  if (!code.trim() || (typeof starter === 'string' && code.trimEnd() === starter.trimEnd()))
    return true;
  return template?.derived
    ? code.trimEnd() === initialCodeForSlots(template).trimEnd()
    : emptyCodeSlotAnswer(template, code);
}
