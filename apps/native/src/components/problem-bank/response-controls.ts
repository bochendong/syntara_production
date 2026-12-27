import type { EditableCodeDocument } from '../../../../../lib/problem-bank/code-slots';

// Block code slots share a single textarea with the fixed function header
// and examples. Use the editor's actual edit boundaries, including empty slots.
export const codeAnswerRanges = new WeakMap<HTMLTextAreaElement, EditableCodeDocument['ranges']>();

type TextControl = HTMLInputElement | HTMLTextAreaElement;

// Keep jumps in the current answer, never in the test console, scratch pad
// or an adjacent part. Block-style programs have one editor and use its Tab.
export function answerField(target: EventTarget | null, customTools: boolean) {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  const root =
    target.closest('.native-slot-sheet') ?? (!customTools && target.closest('.word-response'));
  if (!root) return;
  const inputs = Array.from(
    root.querySelectorAll<TextControl>('input:read-write, textarea:read-write'),
  ).filter((field) => field.getClientRects().length && responseControlTab(field) === '开始');
  const index = inputs.indexOf(target);
  if (index < 0) return;
  return {
    element: target,
    index,
    count: inputs.length,
    focus: (step: number) => inputs[index + step]?.focus(),
  };
}

export function responseControlTab(target: Element) {
  // Single-choice, multiple-choice and true/false share this button, including
  // inside subquestions. Keep submission and navigation visible after a pick.
  if (
    target.closest(
      '.native-problem-choice, .practice-answer-select, select, input[type="radio"], input[type="checkbox"]',
    )
  )
    return '试题';
  if (target.closest('.word-blank.is-equation')) return '开始';
  const field = target.closest('input:read-write, textarea:read-write, [contenteditable="true"]');
  if (!field) {
    // Running tests or opening a debug panel should keep its current tools.
    if (target.closest('button')) return;
    return '试题';
  }
  if (field instanceof HTMLTextAreaElement) {
    const ranges = codeAnswerRanges.get(field);
    if (
      ranges &&
      !ranges.some(({ start, end }) => field.selectionStart >= start && field.selectionEnd <= end)
    )
      return '试题';
  }
  return '开始';
}
