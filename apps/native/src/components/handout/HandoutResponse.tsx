import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Eye, SendHorizontal } from 'lucide-react';
import { submitHandout, type HandoutPractice } from '../../data/handout-exam';
import {
  handoutPartDraft,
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
import { untouchedHandoutCode } from '../../data/code-slot-submission';
import { HandoutProgram } from './HandoutProgram';
import { ProblemChoices } from '../problem-bank/problem-presentation';
import { ProblemImageAssets, ProblemRichText } from '../problem-bank/problem-rich-text';
import { editWordBlank, wordFieldsFor } from '../problem-bank/word-fields';
import { wordSolutionContent, wordSolutionProblem } from '../problem-bank/word-solution-data';
import { WordInlineBlanks } from '../problem-bank/WordInlineBlanks';
import { questionImages, wordChoiceInstruction } from '../problem-bank/word-exam-prompt';
import { nextChoice, wordReviewPanels } from '../problem-bank/WordReviewPanels';
import { wordAnswerMedia } from '../problem-bank/WordAttempt';
import './handout-response.css';

type Props = {
  problem: LocalProblem;
  part?: LocalProblemPart;
  handout: HandoutPractice;
  pageBreak?: boolean;
};

export function HandoutResponse({ problem: parent, part, handout, pageBreak }: Props) {
  const problem = part ? wordSolutionProblem(parent, part) : parent;
  const { id, publicContent } = problem;
  const { store } = handout;
  function readAnswer() {
    const draft = store.readDraft(id);
    return part ? handoutPartDraft(draft, part) : (draft ?? emptyAnswerForProblem(problem));
  }
  // A graded choice can receive its answer key only after submission.
  function choiceKey(attempts: ReturnType<typeof store.attempts>) {
    const ids = attempts.find((item) => Array.isArray(item.result?.correctOptionIds))?.result
      ?.correctOptionIds;
    return Array.isArray(ids) ? ids : undefined;
  }
  const [initial] = useState(() => {
    try {
      return {
        answer: readAnswer(),
        correctOptionIds: problem.type === 'choice' ? choiceKey(store.attempts(id)) : undefined,
        error: store.hasUnsavedDraft(id) ? '作答未保存，请检查本机存储空间。' : undefined,
      };
    } catch {
      return {
        answer: (store.hasUnsavedDraft(id) && readAnswer()) || emptyAnswerForProblem(problem),
        error: '无法读取本机作答。',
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
      untouchedHandoutCode(template, answer.code, publicContent.starterCode)
    );
  const [correctOptionIds, setCorrectOptionIds] = useState(initial.correctOptionIds);
  const [show, setShow] = useState(false);
  const response = useRef<HTMLElement>(null);
  const previousShow = useRef(show);
  const draftPosition = useRef<number | null>(null);
  // Replacing a multi-sheet answer with a short key can otherwise leave
  // the reader looking at a different exercise. Only move on a panel change,
  // never while selecting text, scrolling or typing.
  useLayoutEffect(() => {
    if (previousShow.current === show) return;
    previousShow.current = show;
    function restorePosition() {
      const box = response.current?.querySelector<HTMLElement>('.hl-box');
      const pane = box?.closest<HTMLElement>('.wl-scroll');
      if (!box || !pane) return;
      const rect = box.getBoundingClientRect();
      const bounds = pane.getBoundingClientRect();
      if (!show && draftPosition.current !== null) {
        // The toolbar was at the end of a long draft. Return to the same
        // part of the answer even if the key occupied fewer sheets.
        pane.scrollTop += rect.bottom - bounds.top - draftPosition.current;
        draftPosition.current = null;
      } else if (
        rect.bottom < bounds.top + 48 ||
        rect.top > bounds.bottom - 48 ||
        (show && draftPosition.current !== null && rect.top < bounds.top)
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
  }, [show]);
  const [error, setError] = useState(initial.error);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const fields = useMemo(() => wordFieldsFor(publicContent), [publicContent]);
  const grading = correctOptionIds ? { ...problem.grading, correctOptionIds } : problem.grading;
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
  const completion = show ? codeKey?.code || undefined : undefined;
  const review =
    show && !completion
      ? wordReviewPanels({
          problem: { ...problem, grading },
          fields,
          locale: 'zh-CN',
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
  function toggleAnswer() {
    if (!show) {
      const box = response.current?.querySelector('.hl-box')?.getBoundingClientRect();
      const pane = response.current?.closest('.wl-scroll')?.getBoundingClientRect();
      draftPosition.current =
        box && pane && box.height > pane.height ? box.bottom - pane.top : null;
    }
    setShow((current) => !current);
  }
  async function submit() {
    if (busy || !canSubmit) return;
    setBusy(true);
    setError(undefined);
    try {
      const saved = part
        ? await submitHandoutParts(store, parent, { [part.label]: partValue(answer) })
        : await submitHandout(handout, id, answer);
      if (answer.kind === 'choice') setCorrectOptionIds(choiceKey(saved.document.attempts));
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
        if (event.key === 'Escape' && show) {
          event.stopPropagation();
          setShow(false);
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
            <strong>{show ? '参考答案' : '作答'}</strong>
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
                      // The handout has no separate reset toolbar. Clicking the
                      // last selected answer again clears the unsubmitted draft.
                      selectedOptionIds:
                        answer.selectedOptionIds.length === 1 &&
                        answer.selectedOptionIds[0] === value
                          ? []
                          : nextChoice(problem, answer.selectedOptionIds, value),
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
              <>
                {wordAnswerMedia(
                  { images: answer.images, handwriting: answer.handwriting },
                  'zh-CN',
                )}
                <textarea
                  aria-label="解答输入框"
                  rows={2}
                  value={answer.text}
                  onChange={(event) => write({ ...answer, text: event.currentTarget.value })}
                />
              </>
            ) : null}
          </div>
          <div className="hl-tools">
            {hasKey && (
              <button type="button" aria-pressed={show} onClick={toggleAnswer}>
                <Eye />
                答案
              </button>
            )}
            <span role="status">{!show && feedback}</span>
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
