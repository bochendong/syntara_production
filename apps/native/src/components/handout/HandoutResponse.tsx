import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, Eye, History, SendHorizontal } from 'lucide-react';
import { submitHandout, type HandoutPractice } from '../../data/handout-exam';
import {
  handoutPartDraft,
  handoutPartRecords,
  submitHandoutParts,
  partValue,
  writeHandoutPart,
} from '../../data/handout-multipart';
import { formatPartLabel, type LocalProblemPart } from '../../data/multipart-problem';
import {
  answerHasContent,
  emptyAnswerForProblem,
  type LocalProblemAnswer,
} from '../../data/local-problem-grading';
import type { LocalProblem } from '../../domain/models';
import { codeSlotTemplateFor } from '../../../../../lib/problem-bank/code-slots';
import { emptyCodeSlotAnswer } from '../../data/code-slot-submission';
import { HandoutProgram } from './HandoutProgram';
import { ProblemChoices } from '../problem-bank/problem-presentation';
import { ProblemImageAssets, ProblemRichText } from '../problem-bank/problem-rich-text';
import { editWordBlank, wordFieldsFor } from '../problem-bank/word-fields';
import { wordSolutionContent, wordSolutionProblem } from '../problem-bank/word-solution-data';
import { WordInlineBlanks } from '../problem-bank/WordInlineBlanks';
import { questionImages, wordChoiceInstruction } from '../problem-bank/word-exam-prompt';
import { nextChoice, wordReviewPanels } from '../problem-bank/WordReviewPanels';
import type { createExamDrafts } from '../problem-bank/use-exam-word';
import './handout-response.css';

export type ReadingPractice = HandoutPractice & {
  scope: string;
  drafts: ReturnType<typeof createExamDrafts>;
};
type Panel = 'solution' | 'history';
type Props = {
  problem: LocalProblem;
  part?: LocalProblemPart;
  firstPart?: boolean;
  handout: ReadingPractice;
  expand: () => void;
  pageBreak?: boolean;
};

export function HandoutResponse({
  problem: parent,
  part,
  firstPart,
  handout,
  expand,
  pageBreak,
}: Props) {
  const problem = part ? wordSolutionProblem(parent, part) : parent;
  const { id, publicContent } = problem;
  const { store } = handout;
  function readAnswer() {
    const draft = store.readDraft(id);
    return part ? handoutPartDraft(draft, part) : (draft ?? emptyAnswerForProblem(problem));
  }
  function history(records: ReturnType<typeof store.attempts>) {
    return part ? handoutPartRecords(records, part.label, !!firstPart) : records;
  }
  const [initial] = useState(() => {
    try {
      return {
        answer: readAnswer(),
        records: history(store.attempts(id)),
        error: store.hasUnsavedDraft(id) ? '作答未保存，请检查本机存储空间。' : undefined,
      };
    } catch {
      return {
        answer: (store.hasUnsavedDraft(id) && readAnswer()) || emptyAnswerForProblem(problem),
        records: [],
        error: '无法读取本机记录。',
      };
    }
  });
  const [answer, setAnswer] = useState(initial.answer);
  const template = useMemo(
    () => (problem.type === 'code' ? codeSlotTemplateFor(publicContent) : null),
    [problem.type, publicContent],
  );
  const canSubmit =
    answerHasContent(answer) &&
    !(
      answer.kind === 'code' &&
      (answer.code === publicContent.starterCode || emptyCodeSlotAnswer(template, answer.code))
    );
  const [records, setRecords] = useState(initial.records);
  const [panel, setPanel] = useState<Panel>();
  const [record, setRecord] = useState(0);
  const response = useRef<HTMLElement>(null);
  const previousPanel = useRef(panel);
  const draftPosition = useRef<number | null>(null);
  // Replacing a multi-sheet answer with a short key can otherwise leave
  // the reader looking at a different exercise. Only move on a panel change,
  // never while selecting text, scrolling or typing.
  useLayoutEffect(() => {
    if (previousPanel.current === panel) return;
    previousPanel.current = panel;
    function restorePosition() {
      const box = response.current?.querySelector<HTMLElement>('.hl-box');
      const pane = box?.closest<HTMLElement>('.wl-scroll');
      if (!box || !pane) return;
      const rect = box.getBoundingClientRect();
      const bounds = pane.getBoundingClientRect();
      if (!panel && draftPosition.current !== null) {
        // The toolbar was at the end of a long draft. Return to the same
        // part of the answer even if the key occupied fewer sheets.
        pane.scrollTop += rect.bottom - bounds.top - draftPosition.current;
        draftPosition.current = null;
      } else if (
        rect.bottom < bounds.top + 48 ||
        rect.top > bounds.bottom - 48 ||
        (panel === 'solution' && draftPosition.current !== null && rect.top < bounds.top)
      ) {
        pane.scrollTop += rect.top - bounds.top - 64;
      }
    }
    // In-place code previews keep the same unit. The reader measures its
    // new height on the next frame, after the mutation observer runs.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(restorePosition);
    });
    return () => cancelAnimationFrame(frame);
  }, [panel]);
  const [error, setError] = useState(initial.error);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const fields = useMemo(() => wordFieldsFor(publicContent), [publicContent]);
  const replay = panel === 'history' ? records[record] : undefined;
  const returned = records.find((item) => Array.isArray(item.result?.correctOptionIds))?.result
    ?.correctOptionIds;
  const grading = Array.isArray(returned)
    ? { ...problem.grading, correctOptionIds: returned }
    : problem.grading;
  const hasExplanationImage = questionImages(publicContent)?.some(
    (im) => im.role === 'explanation' && im.src,
  );
  const codeKey = answer.kind === 'code' ? wordSolutionContent(problem, 'zh-CN') : undefined;
  const hasKey = codeKey
    ? !!(codeKey.code || codeKey.answer)
    : !!(
        grading.correctOptionIds ||
        grading.handoutChoice ||
        grading.referenceAnswer ||
        grading.analysis ||
        grading.blanks ||
        hasExplanationImage
      );
  const show = panel === 'solution' || !!replay;
  const completion = panel === 'solution' ? codeKey?.code || undefined : undefined;
  const review =
    show && !completion
      ? wordReviewPanels({
          problem: { ...problem, grading },
          fields,
          locale: 'zh-CN',
          replay,
          partLabel: replay?.answer.kind === 'parts' ? part?.label : undefined,
          selectedIds: answer.kind === 'choice' ? answer.selectedOptionIds : undefined,
        })
      : undefined;
  const hint = wordChoiceInstruction(publicContent, 'zh-CN');
  const options = publicContent.options;
  const shortOptions =
    Array.isArray(options) &&
    options.length >= 6 &&
    options.every((option) => typeof option?.label === 'string' && option.label.length <= 12);
  const instruction = !part && fields?.inline?.question;
  const aboveBox = !!(fields?.inline?.reasonOption || fields?.inline?.requireReason);
  function write(next: LocalProblemAnswer) {
    setFeedback('');
    setAnswer(next);
    try {
      if (part) writeHandoutPart(store, id, part.label, next);
      else store.writeDraft(id, next);
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : '作答未保存。');
    }
  }
  function toggle(name: Panel) {
    if (!panel) {
      const box = response.current?.querySelector('.hl-box')?.getBoundingClientRect();
      const pane = response.current?.closest('.wl-scroll')?.getBoundingClientRect();
      draftPosition.current =
        box && pane && box.height > pane.height ? box.bottom - pane.top : null;
    }
    setPanel((current) => (current === name ? undefined : name));
    setRecord(0);
  }
  async function submit() {
    if (busy || !canSubmit) return;
    setBusy(true);
    setError(undefined);
    try {
      const saved = part
        ? await submitHandoutParts(store, parent, { [part.label]: partValue(answer) })
        : await submitHandout(handout, id, answer);
      setRecords(history(saved.document.attempts));
      setFeedback(
        saved.attempt.status === 'pending'
          ? '已保存'
          : String(saved.attempt.result?.feedback ?? '已提交'),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交失败。');
    } finally {
      setBusy(false);
    }
  }
  const images = questionImages(publicContent)?.filter(
    (im) =>
      im.role === 'option' ||
      (fields?.inline && !publicContent.handoutPrintedPrompt && im.role === 'question'),
  );
  const secondary = review?.explanation ? (
    <div className="hl-secondary">{review.explanation}</div>
  ) : null;
  return (
    <section
      ref={response}
      className="hl-response"
      aria-label={
        '第 ' + problem.order + ' 题' + (part ? formatPartLabel(part.label) : '') + '作答'
      }
      onKeyDown={(event) => {
        if (event.key === 'Escape' && panel) {
          event.stopPropagation();
          setPanel(undefined);
        }
      }}
    >
      <div
        className="hl-unit"
        data-unit=""
        data-kind={answer.kind}
        data-empty={(!show && !canSubmit) || undefined}
        data-starter-lines={
          answer.kind === 'code' && typeof publicContent.starterCode === 'string'
            ? publicContent.starterCode.split('\n').length
            : undefined
        }
        data-panel={
          answer.kind === 'text'
            ? 'written'
            : answer.kind === 'code' && !review
              ? 'program'
              : 'control'
        }
        data-page={pageBreak || undefined}
      >
        {aboveBox && instruction && (
          <div className="hl-instruction">
            <ProblemRichText content={instruction} />
          </div>
        )}
        <div className="hl-box">
          <div className="hl-heading">
            <strong>
              {replay
                ? part && replay.answer.kind !== 'parts'
                  ? '原整题作答'
                  : '作答记录'
                : show
                  ? '参考答案'
                  : '作答'}
            </strong>
            {replay && (
              <div className="hl-records">
                <button
                  type="button"
                  aria-label="较早记录"
                  disabled={record + 1 >= records.length}
                  onClick={() => setRecord(record + 1)}
                >
                  <ChevronLeft />
                </button>
                <span>
                  {records.length - record} / {records.length}
                </span>
                <button
                  type="button"
                  aria-label="较新记录"
                  disabled={!record}
                  onClick={() => setRecord(record - 1)}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
            {hint && !show && <small>{hint}</small>}
          </div>
          {!aboveBox && instruction && <ProblemRichText content={instruction} />}
          {!!images?.length && <ProblemImageAssets images={images} />}
          <div className="hl-entry" data-short-options={shortOptions || undefined} inert={busy}>
            {answer.kind === 'code' && !review ? (
              <HandoutProgram
                content={publicContent}
                setup={typeof grading.pythonSetup === 'string' ? grading.pythonSetup : undefined}
                template={template}
                value={answer.code}
                previewCode={completion}
                write={(code) => write({ kind: 'code', code })}
              />
            ) : review ? (
              review.solution
            ) : answer.kind === 'choice' ? (
              <div
                className="word-response"
                data-multiple={publicContent.selectionMode === 'multiple' || undefined}
              >
                <ProblemChoices
                  word
                  problem={problem}
                  selectedIds={answer.selectedOptionIds}
                  onSelect={(value) =>
                    write({
                      kind: 'choice',
                      selectedOptionIds: nextChoice(problem, answer.selectedOptionIds, value),
                    })
                  }
                />
              </div>
            ) : fields?.inline && answer.kind === 'blanks' ? (
              <WordInlineBlanks
                multiline
                content={fields.inline}
                values={answer.blanks}
                locale="zh-CN"
                onChange={(key, value) =>
                  write({
                    kind: 'blanks',
                    blanks: editWordBlank(fields.inline, answer.blanks, key, value),
                  })
                }
              />
            ) : answer.kind === 'text' ? (
              answer.handwriting || answer.images?.length ? (
                <button type="button" onClick={expand}>
                  查看图文作答
                </button>
              ) : (
                <textarea
                  aria-label="解答输入框"
                  rows={2}
                  value={answer.text}
                  onChange={(event) => write({ ...answer, text: event.currentTarget.value })}
                />
              )
            ) : null}
          </div>
          <div className="hl-tools">
            {hasKey && (
              <button
                type="button"
                aria-pressed={panel === 'solution'}
                onClick={() => toggle('solution')}
              >
                <Eye />
                答案
              </button>
            )}
            <button
              type="button"
              aria-pressed={panel === 'history'}
              onClick={() => toggle('history')}
            >
              <History />
              记录
            </button>
            <button type="button" disabled={busy} title="展开到完整 Word 做题器" onClick={expand}>
              <Expand />
              展开
            </button>
            <span role="status">
              {panel === 'history' && !replay ? '暂无提交记录' : !show && feedback}
            </span>
            <button
              type="button"
              className="hl-send"
              disabled={busy || show || !canSubmit}
              onClick={() => void submit()}
            >
              <SendHorizontal />
              {busy ? '提交中' : '提交'}
            </button>
          </div>
          {error && <div role="alert">{error}</div>}
        </div>
      </div>
      {secondary && (
        <div className="hl-unit" data-unit="" data-panel="review">
          {secondary}
        </div>
      )}
    </section>
  );
}
