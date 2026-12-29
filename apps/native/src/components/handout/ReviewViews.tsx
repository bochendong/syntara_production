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
  options,
  reference,
  records,
  mode,
  selected,
  program,
  template,
}: {
  options: Omit<PanelOptions, 'replay'>;
  reference: boolean;
  records: LocalProblemAttempt[];
  mode: 'answer' | 'solution' | 'history';
  selected?: string;
  program?: ReactNode;
  template?: ReactNode;
}) {
  return (
    <>
      {reference && (
        <div className="hl-review" inert={mode !== 'solution'}>
          {template}
          {program ?? <ReviewBody {...options} />}
        </div>
      )}
      {records.map((replay) => (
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
