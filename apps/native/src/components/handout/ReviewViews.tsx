import { memo, type ReactNode } from 'react';
import type { LocalProblemAttempt } from '../../domain/models';
import { handoutPartRecords } from '../../data/handout-multipart';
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
  pendingSnapshot,
  mode,
  selected,
  program,
  template,
}: {
  options: Omit<PanelOptions, 'replay'>;
  reference: boolean;
  records: LocalProblemAttempt[];
  pendingSnapshot?: LocalProblemAttempt;
  mode: 'answer' | 'solution' | 'history';
  selected?: string;
  program?: ReactNode;
  template?: ReactNode;
}) {
  const preview =
    pendingSnapshot &&
    (options.partLabel === undefined ||
      handoutPartRecords([pendingSnapshot], options.partLabel, false).length > 0);
  const views = preview ? [pendingSnapshot, ...records] : records;
  return (
    <>
      {reference && (
        <div className="hl-review" inert={mode !== 'solution'}>
          {template}
          {program ?? <ReviewBody {...options} />}
        </div>
      )}
      {views.map((replay) => (
        <div
          className="hl-review"
          key={replay.id}
          inert={replay === pendingSnapshot || mode !== 'history' || replay.id !== selected}
        >
          <ReviewBody
            problem={options.problem}
            fields={options.fields}
            matrix={options.matrix}
            locale={options.locale}
            showPercentage={options.showPercentage ?? false}
            replay={replay}
            partLabel={replay.answer.kind === 'parts' ? options.partLabel : undefined}
          />
        </div>
      ))}
    </>
  );
}
