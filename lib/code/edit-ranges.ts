import type { EditableCodeDocument } from '../problem-bank/code-slots';

// Block code slots share a single textarea with the fixed function header
// and examples. Use the editor's actual edit boundaries, including empty slots.
export const codeAnswerRanges = new WeakMap<HTMLTextAreaElement, EditableCodeDocument['ranges']>();
