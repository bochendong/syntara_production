import { memo, type ReactNode } from 'react';
import type { LocalProblemAttempt } from '../../domain/models';
import { AnswerReview, wordReviewPanels } from '../problem-bank/WordReviewPanels';

type PanelOptions = Parameters<typeof wordReviewPanels>[0];

// Editing a draft should not rebuild every read-only table and diagram.
const ReviewBody = memo(function ReviewBody(options: PanelOptions) {
  return <AnswerReview {...wordReviewPanels(options)} />;
});

// The draft, reference (including analysis), and available submissions all
// occupy the same grid cell. Only the current view is readable or interactive.
// Use the real renderers so wrapped text, math, diagrams and photos all count.
export function ReviewViews({
  activeOnly,
  options,
  reference,
  records,
  mode,
  selected,
  program,
  template,
}: {
  activeOnly?: boolean;
  options: Omit<PanelOptions, 'replay'>;
  reference: boolean;
  records: LocalProblemAttempt[];
  mode: 'answer' | 'solution' | 'history';
  selected?: string;
  program?: ReactNode;
  template?: ReactNode;
}) {
  // A bank question has a reserved answer frame. A private key or a previous
  // submission must not enlarge it until the reader opens that specific view.
  // Continuous handouts still reserve all views to keep annotations in place.
  if (activeOnly && mode === 'answer') return null;
  const attempts = activeOnly
    ? records.filter((item) => mode === 'history' && item.id === selected)
    : records;
  return (
    <>
      {reference && (!activeOnly || mode === 'solution') && (
        <div className="hl-review" inert={mode !== 'solution'}>
          {template}
          {program ?? <ReviewBody {...options} />}
        </div>
      )}
      {attempts.map((replay) => (
        <div
          className="hl-review"
          key={replay.id}
          inert={mode !== 'history' || replay.id !== selected}
        >
          <ReviewBody
            problem={options.problem}
            fields={options.fields}
            matrix={options.matrix}
            locale={options.locale}
            replay={replay}
            partLabel={replay.answer.kind === 'parts' ? options.partLabel : undefined}
          />
        </div>
      ))}
    </>
  );
}
