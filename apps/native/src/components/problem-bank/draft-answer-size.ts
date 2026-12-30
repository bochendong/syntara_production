import { readAnswerSize, type WordAnswerSize } from '../../../../../lib/word-answer-size';
import type { ProblemDraftItem } from '../../data/platform-api-client';

type Content = ProblemDraftItem['publicContent'];
type Part = { label: string; content: Content };
type Area = { index: number; label: string; size?: WordAnswerSize; inherited?: boolean };
export type DraftSizes = ReadonlyMap<number, WordAnswerSize>;

// Index by the original part, never by the text of an OCR-generated label.
export function draftAnswerAreas(content: Content): Area[] {
  const parent = readAnswerSize(content.handoutAnswerSize);
  if (content.type !== 'multipart') return [{ index: -1, label: '本题', size: parent }];
  if (!Array.isArray(content.parts)) return [];
  return content.parts.map(({ label, content: part }: Part, index) => {
    const size = readAnswerSize(part.handoutAnswerSize, parent);
    return {
      index,
      label: '小问 ' + label,
      size,
      inherited: !!size && size !== part.handoutAnswerSize,
    };
  });
}

export function changeDraftSize(changes: DraftSizes, area: Area, size: WordAnswerSize) {
  const next = new Map(changes);
  if (area.size === size) next.delete(area.index);
  else next.set(area.index, size);
  return next;
}

// Preview and save share one immutable snapshot. Untouched legacy questions
// keep the absence of a preset, which is different from explicitly choosing auto.
export function sizedDraft(row: ProblemDraftItem, changes: DraftSizes): ProblemDraftItem {
  if (!changes.size) return row;
  const content = row.publicContent;
  const single = changes.get(-1);
  if (content.type !== 'multipart')
    return single ? { ...row, publicContent: { ...content, handoutAnswerSize: single } } : row;
  if (!Array.isArray(content.parts)) return row;
  const parts = content.parts.map((part: Part, index) => {
    const size = changes.get(index);
    return size ? { ...part, content: { ...part.content, handoutAnswerSize: size } } : part;
  });
  return { ...row, publicContent: { ...content, parts } };
}

export type ReviewEdit =
  | { kind: 'confirmFigures' }
  | { kind: 'figure' | 'size'; publicContent: Content };

export function draftReviewPatch(row: ProblemDraftItem, edit: ReviewEdit) {
  return {
    draftRevision: row.updatedAt,
    ...(edit.kind === 'confirmFigures'
      ? { confirmFigures: true as const }
      : {
          publicContent: edit.publicContent,
          // A public-only patch preserves pending answer and figure checks.
          ...(edit.kind === 'figure' ? { grading: row.grading } : {}),
        }),
  };
}
