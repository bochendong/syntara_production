import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReaderTarget } from '../ReaderRibbon';
import { AttemptHistory } from '../problem-bank/attempt-history';
import {
  FilePlus2,
  PanelsTopLeft,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Eye,
  History,
  RotateCcw,
  SendHorizontal,
  X,
} from 'lucide-react';
import { submitHandout, type HandoutPractice } from '../../data/handout-exam';
import {
  handoutPartDraft,
  handoutPartRecords,
  submitHandoutParts,
  partValue,
  writeHandoutPart,
} from '../../data/handout-multipart';
import {
  multipartParts,
  formatPartLabel,
  type LocalProblemPart,
} from '../../data/multipart-problem';
import {
  answerHasContent,
  emptyAnswerForProblem,
  type LocalProblemAnswer,
} from '../../data/local-problem-grading';
import type { LocalProblem } from '../../domain/models';
import { codeSlotTemplateFor } from '../../../../../lib/problem-bank/code-slots';
import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import { untouchedHandoutCode } from '../../data/code-slot-submission';
import { HandoutProgram } from './HandoutProgram';
import { emptySketch, hasDrawing, drawingBase, combineSketch } from '../memory-sketch';
import { MemoryCanvas } from '../MemoryCanvas';
import { needsWidePaper } from '../memory-graph';
import { ProblemChoices } from '../problem-bank/problem-presentation';
import { ProblemImageAssets, ProblemRichText } from '../problem-bank/problem-rich-text';
import { editWordBlank, wordFieldsFor } from '../problem-bank/word-fields';
import { wordSolutionContent, wordSolutionProblem } from '../problem-bank/word-solution-data';
import { WordAnswerCode } from '../problem-bank/WordAnswerCode';
import { WordInlineBlanks } from '../problem-bank/WordInlineBlanks';
import { questionImages, wordChoiceInstruction } from '../problem-bank/word-exam-prompt';
import { nextChoice, wordReviewPanels } from '../problem-bank/WordReviewPanels';
import WrittenAnswer, { type WrittenHandle } from './WrittenAnswer';
import './handout-response.css';

type Props = {
  targetTools?: ReaderTarget;
  problem: LocalProblem;
  part?: LocalProblemPart;
  handout: HandoutPractice;
  pageBreak?: boolean;
};

export function HandoutResponse({ problem: parent, part, handout, pageBreak, targetTools }: Props) {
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
  const drawing = answer.kind === 'blanks' ? answer.drawing : undefined;
  const free = !!drawing?.free;
  const written = useRef<WrittenHandle>(null);
  const [pendingWord, setPendingWord] = useState(false);
  const canSubmit =
    pendingWord ||
    ((answerHasContent(answer) || !!(drawing && hasDrawing(drawing.sketch))) &&
      !(
        answer.kind === 'code' &&
        untouchedHandoutCode(template, answer.code, publicContent.starterCode)
      ));
  const [correctOptionIds, setCorrectOptionIds] = useState(initial.correctOptionIds);
  const [show, setShow] = useState(false);
  const response = useRef<HTMLElement>(null);
  const history = useRef<HTMLDialogElement>(null);
  const reset = useRef<HTMLDialogElement>(null);
  const [records, setRecords] = useState<ReturnType<typeof store.attempts>>([]);
  const [version, setVersion] = useState(0);
  const [blank, setBlank] = useState<HTMLElement>();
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
  const [verdict, setVerdict] = useState<string>();
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const fields = useMemo(() => wordFieldsFor(publicContent), [publicContent]);
  const memory = useMemo(() => readProblemMemoryDiagram(publicContent), [publicContent]);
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
  async function toggleAnswer() {
    if (!show && written.current && !(await written.current.flush())) return;
    if (!show) {
      targetTools?.onReview();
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
      const latest = written.current ? await written.current.flush() : answer;
      if (!latest || (latest.kind === 'text' && !answerHasContent(latest))) return;
      const saved = part
        ? await submitHandoutParts(store, parent, { [part.label]: partValue(latest) })
        : await submitHandout(handout, id, latest);
      if (answer.kind === 'choice') setCorrectOptionIds(choiceKey(saved.document.attempts));
      setVerdict(saved.attempt.status);
      setFeedback(
        String(
          saved.attempt.result?.feedback ??
            (saved.attempt.status === 'pending' ? '已保存' : '已提交'),
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交失败。');
    } finally {
      setBusy(false);
    }
  }
  function showHistory() {
    try {
      const attempts = store.attempts(id).filter((a) => a.kind === 'submit');
      setRecords(
        part
          ? handoutPartRecords(
              attempts,
              part.label,
              multipartParts(parent)[0]?.label === part.label,
            )
          : attempts,
      );
      history.current?.showModal();
    } catch {
      setError('无法读取作答记录。');
    }
  }
  function toggleDrawing() {
    if (busy || show || !memory?.editable) return;
    let previous;
    try {
      previous = store.swapMemoryDraft(id, answer);
    } catch {
      setError('无法保存当前作答，请检查本机存储空间。');
      return;
    }
    const next = previous ?? {
      kind: 'blanks',
      blanks: {},
      drawing: { free: !free, sketch: emptySketch(), layout: {} },
    };
    setVersion((v) => v + 1);
    write(next);
  }
  function resetAnswer() {
    if (busy || show) return;
    if (memory?.editable) {
      try {
        store.clearMemoryDrafts(id);
        store.writeMemoryLayout?.(id, {});
      } catch {
        setError('无法重置内存图布局。');
        return;
      }
    }
    setVersion((v) => v + 1);
    write(part ? handoutPartDraft(undefined, part) : emptyAnswerForProblem(problem));
    setPendingWord(false);
    reset.current?.close();
  }
  const blanks =
    targetTools?.tab === '填空' && answer.kind === 'blanks'
      ? Array.from(
          response.current?.querySelectorAll<HTMLElement>('.hl-entry [data-blank-id]') ?? [],
        )
      : [];
  const current = blank ? blanks.indexOf(blank) : -1;
  const key = blank?.dataset.blankId;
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
      {targetTools &&
        createPortal(
          <>
            {!show && (
              <button
                type="button"
                className="pp-submit pp-header-submit"
                disabled={busy || !canSubmit}
                onClick={() => void submit()}
              >
                <SendHorizontal />
                {busy ? '提交中' : '提交'}
              </button>
            )}
            <div className="rr-pair">
              <button
                type="button"
                className="pp-solution-button"
                aria-label={show ? '返回作答' : '答案'}
                title={show ? '返回作答' : '查看参考答案'}
                disabled={busy || !hasKey}
                aria-pressed={show}
                onClick={toggleAnswer}
              >
                <Eye />
                {show ? '返回作答' : '答案'}
              </button>
              <button
                type="button"
                className="pp-history-button"
                aria-label="记录"
                title="提交记录"
                onClick={showHistory}
              >
                <History />
                记录
              </button>
            </div>
            {!show && (
              <button
                type="button"
                className="pp-reset-button"
                title="重置本题作答"
                disabled={busy}
                onClick={() => reset.current?.showModal()}
              >
                <RotateCcw />
                重置
              </button>
            )}
            {memory?.editable && !show && targetTools.tab === '内存图' && (
              <button
                type="button"
                disabled={busy}
                className="rr-drawing"
                title={
                  free
                    ? '返回题图并保留自由绘制内容'
                    : '打开空白调用栈和对象区，切换时自动保存当前模式'
                }
                onClick={toggleDrawing}
              >
                {free ? <PanelsTopLeft /> : <FilePlus2 />}
                {free ? '返回题图' : '空白绘制'}
              </button>
            )}
            <dialog className="rr-dialog" aria-label="重置作答" ref={reset}>
              <h3>重置{part ? '当前小问' : '本题'}的作答？</h3>
              <p>将清除当前草稿{memory?.editable ? '和内存图布局' : ''}，保留提交记录。</p>
              <footer>
                <button type="button" onClick={() => reset.current?.close()}>
                  取消
                </button>
                <button type="button" onClick={resetAnswer}>
                  确认重置
                </button>
              </footer>
            </dialog>
            <dialog className="rr-dialog" aria-label="作答记录" ref={history}>
              <button
                className="rr-close"
                type="button"
                aria-label="关闭记录"
                onClick={() => history.current?.close()}
              >
                <X size={16} />
              </button>
              <h3>
                第 {problem.order} 题{part && formatPartLabel(part.label)} · 作答记录
              </h3>
              {records.length && memory?.editable ? (
                records.map((record, i) => {
                  const entry = record.answer as LocalProblemAnswer;
                  if (entry.kind !== 'blanks') return null;
                  const data = entry.drawing;
                  const diagram = combineSketch(
                    drawingBase(memory.diagram, !!data?.free),
                    data?.sketch ?? emptySketch(),
                  );
                  return (
                    <details key={record.id} open={!i}>
                      <summary>
                        {new Date(record.createdAt).toLocaleString('zh-CN')} ·{' '}
                        {String(record.result?.feedback ?? '已保存')}
                      </summary>
                      <MemoryCanvas
                        diagram={diagram}
                        values={{ ...entry.blanks, ...data?.sketch.values }}
                        initialLayout={() => data?.layout}
                        paperPreview
                        widePaper={needsWidePaper(memory.diagram)}
                        readOnly
                      />
                    </details>
                  );
                })
              ) : records.length ? (
                <AttemptHistory attempts={records} title="" />
              ) : (
                <p>暂无提交记录</p>
              )}
            </dialog>
          </>,
          targetTools.actions,
        )}
      {targetTools?.tab === '填空' &&
        !show &&
        !busy &&
        answer.kind === 'blanks' &&
        fields?.inline &&
        createPortal(
          <>
            <button
              type="button"
              disabled={current <= 0}
              onClick={() => blanks[current - 1]?.focus()}
            >
              <ChevronLeft />
              上一空
            </button>
            <button
              type="button"
              disabled={current >= blanks.length - 1}
              onClick={() => blanks[current + 1]?.focus()}
            >
              <ChevronRight />
              下一空
            </button>
            <button
              type="button"
              disabled={!key || current < 0}
              onClick={() => {
                if (key) {
                  write({
                    kind: 'blanks',
                    blanks: editWordBlank(fields.inline, answer.blanks, key, ''),
                  });
                  blank?.focus();
                }
              }}
            >
              <Eraser />
              清空此处
            </button>
          </>,
          targetTools.host,
        )}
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
          memory?.editable && !show
            ? 'memory'
            : answer.kind === 'text'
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
        {memory?.editable && typeof publicContent.starterCode === 'string' && (
          <div className="hl-instruction">
            <WordAnswerCode code={publicContent.starterCode} language="python" />
          </div>
        )}
        <div className="hl-box">
          {(!memory?.editable || show) && (
            <div className="hl-heading">
              <strong>{show ? '参考答案' : '作答'}</strong>
              {hint && !show && <small>{hint}</small>}
            </div>
          )}
          {!aboveBox && instruction && <ProblemRichText content={instruction} />}
          {!!images?.length && <ProblemImageAssets images={images} />}
          <div
            className="hl-entry"
            data-answer-tab={
              show || answer.kind === 'choice'
                ? undefined
                : memory?.editable
                  ? '内存图'
                  : answer.kind === 'code'
                    ? '代码'
                    : answer.kind === 'text'
                      ? '简答'
                      : answer.kind === 'blanks' && fields?.inline
                        ? '填空'
                        : undefined
            }
            onFocusCapture={(event) => {
              if (answer.kind === 'blanks' && !memory)
                setBlank(event.target.closest<HTMLElement>('[data-blank-id]') ?? undefined);
            }}
            data-short-options={shortOptions || undefined}
            inert={busy}
          >
            {answer.kind === 'code' && !review ? (
              <HandoutProgram
                tools={!busy && !show && targetTools?.tab === '代码' ? targetTools.host : undefined}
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
                      selectedOptionIds:
                        answer.selectedOptionIds.length === 1 &&
                        answer.selectedOptionIds[0] === value
                          ? []
                          : nextChoice(problem, answer.selectedOptionIds, value),
                    })
                  }
                />
              </div>
            ) : memory?.editable && answer.kind === 'blanks' ? (
              <MemoryCanvas
                key={version}
                paletteHost={targetTools?.tab === '内存图' && !busy ? targetTools.host : null}
                sketchable
                widePaper={needsWidePaper(memory.diagram)}
                diagram={drawingBase(memory.diagram, free)}
                values={answer.blanks}
                initialSketch={drawing?.sketch}
                initialLayout={() => drawing?.layout ?? store.readMemoryLayout?.(id)}
                onDrawing={(sketch, layout) =>
                  write({ ...answer, drawing: { free, sketch, layout } })
                }
                onLayout={free ? undefined : (layout) => store.writeMemoryLayout?.(id, layout)}
                onChange={(key, value) =>
                  write({ ...answer, blanks: { ...answer.blanks, [key]: value } })
                }
              />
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
              <WrittenAnswer
                key={version}
                answer={answer}
                write={write}
                ref={written}
                tools={targetTools?.tab === '简答' ? targetTools : undefined}
                onPending={setPendingWord}
              />
            ) : null}
          </div>
          {feedback && !show && (
            <span className="hl-feedback" data-status={verdict} role="status">
              {feedback}
            </span>
          )}
          <div className="hl-tools">
            {hasKey && (
              <button type="button" aria-pressed={show} onClick={toggleAnswer}>
                <Eye />
                答案
              </button>
            )}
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
