import { handoutGrid } from './handout-grid';
import { readAnswerSize } from '../../../../../lib/word-answer-size';
import { MemoryAnswer } from './MemoryAnswer';
import { AnswerHeading, hasWordReference } from './AnswerHeading';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReaderTarget } from '../ReaderRibbon';
import { WordAttemptPicker } from '../problem-bank/WordAttemptPicker';
import { ChevronLeft, ChevronRight, Eraser } from 'lucide-react';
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
import { emptySketch, hasDrawing } from '../memory-sketch';
import { ProblemChoices } from '../problem-bank/problem-presentation';
import { ProblemImageAssets, ProblemRichText } from '../problem-bank/problem-rich-text';
import { editWordBlank, wordFieldsFor } from '../problem-bank/word-fields';
import { wordSolutionContent, wordSolutionProblem } from '../problem-bank/word-solution-data';
import { CodeBlock } from '../../../../../lib/code';
import { WordInlineBlanks } from '../problem-bank/WordInlineBlanks';
import { questionImages, wordChoiceInstruction } from '../problem-bank/word-exam-prompt';
import { nextChoice } from '../problem-bank/WordReviewPanels';
import { ReviewViews } from './ReviewViews';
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
  const original = useMemo(
    () => (part ? wordSolutionProblem(parent, part) : parent),
    [parent, part],
  );
  const grid = useMemo(() => (part ? undefined : handoutGrid(original)), [original, part]);
  const problem = grid?.view ?? original;
  const { id, publicContent } = problem;
  const { store } = handout;
  function readAnswer() {
    const draft = store.readDraft(id);
    if (part) return handoutPartDraft(draft, part);
    return draft && grid ? grid.display(draft) : (draft ?? emptyAnswerForProblem(problem));
  }
  // A graded choice can receive its answer key only after submission.
  function choiceKey(attempts: ReturnType<typeof store.attempts>) {
    const ids = attempts.find((item) => {
      const key = item.result?.correctOptionIds;
      return Array.isArray(key) && key.length;
    })?.result?.correctOptionIds;
    return Array.isArray(ids) ? ids : undefined;
  }
  function submissions(items: ReturnType<typeof store.attempts>) {
    const attempts = items.filter((a) => a.kind === 'submit');
    return part
      ? handoutPartRecords(attempts, part.label, multipartParts(parent)[0]?.label === part.label)
      : grid
        ? attempts.map(grid.replay)
        : attempts;
  }
  const [initial] = useState(() => {
    try {
      const attempts = store.attempts(id);
      return {
        records: submissions(attempts),
        answer: readAnswer(),
        correctOptionIds: problem.type === 'choice' ? choiceKey(attempts) : undefined,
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
  const [mode, setMode] = useState<'answer' | 'solution' | 'history'>('answer');
  const show = mode !== 'answer';
  const history = mode === 'history';
  const [selected, select] = useState<string>();
  const response = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [resetting, setResetting] = useState(false);
  useLayoutEffect(() => {
    if (resetting) dialog.current?.showModal();
  }, [resetting]);
  const [records, setRecords] = useState<ReturnType<typeof store.attempts>>(initial.records ?? []);
  const [version, setVersion] = useState(0);
  const [blank, setBlank] = useState<HTMLElement>();
  const [error, setError] = useState(initial.error);
  const [verdict, setVerdict] = useState<string>();
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const fields = useMemo(() => wordFieldsFor(publicContent), [publicContent]);
  const memory = useMemo(() => readProblemMemoryDiagram(publicContent), [publicContent]);
  const reviewProblem = useMemo(
    () =>
      correctOptionIds
        ? { ...problem, grading: { ...problem.grading, correctOptionIds } }
        : problem,
    [problem, correctOptionIds],
  );
  const { grading } = reviewProblem;
  // Only offer review when the same renderers used below have a reference.
  // Empty grading metadata and an explanation alone are not an answer.
  const reference = useMemo(() => wordSolutionContent(problem, 'zh-CN'), [problem]);
  const hasKey = useMemo(
    () => hasWordReference(problem, fields, reference, correctOptionIds),
    [problem, fields, reference, correctOptionIds],
  );
  const replay = history ? (records.find((item) => item.id === selected) ?? records[0]) : undefined;
  const hint = wordChoiceInstruction(publicContent, 'zh-CN');
  const options = publicContent.options;
  const shortOptions =
    Array.isArray(options) &&
    options.length >= 6 &&
    options.every((option) => typeof option?.label === 'string' && option.label.length <= 12);
  const instruction = !part && (grid?.instruction ?? fields?.inline?.question);
  const aboveBox = !!(fields?.inline?.reasonOption || fields?.inline?.requireReason);
  function write(next: LocalProblemAnswer) {
    setFeedback('');
    setAnswer(next);
    try {
      if (part) writeHandoutPart(store, id, part.label, next);
      else store.writeDraft(id, grid ? grid.store(next) : next);
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : '作答未保存。');
    }
  }
  async function openReview(view: 'solution' | 'history') {
    if (busy || (written.current && !(await written.current.flush()))) return;
    if (view === 'history') {
      try {
        setRecords(submissions(store.attempts(id)));
        select(undefined);
      } catch {
        setError('无法读取作答记录。');
        return;
      }
    }
    targetTools?.onReview();
    setMode(view);
  }
  const returnToAnswer = () => setMode('answer');
  async function submit() {
    if (busy || !canSubmit) return;
    setBusy(true);
    setError(undefined);
    try {
      const latest = written.current ? await written.current.flush() : answer;
      if (
        !latest ||
        ((latest.kind === 'text' || latest.kind === 'table') && !answerHasContent(latest))
      )
        return;
      const saved = part
        ? await submitHandoutParts(store, parent, { [part.label]: partValue(latest) })
        : await submitHandout(handout, id, grid ? grid.store(latest) : latest);
      setRecords(submissions(saved.document.attempts));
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
    dialog.current?.close();
  }
  const blanks =
    targetTools?.tab === '填空' && answer.kind === 'blanks'
      ? Array.from(
          response.current?.querySelectorAll<HTMLElement>('.hl-draft [data-blank-id]') ?? [],
        )
      : [];
  const current = blank ? blanks.indexOf(blank) : -1;
  const key = blank?.dataset.blankId;
  const images = questionImages(publicContent)?.filter(
    (im) =>
      im.role === 'option' ||
      ((fields?.inline || grid) && !publicContent.handoutPrintedPrompt && im.role === 'question'),
  );
  const program = (previewCode?: string) =>
    answer.kind === 'code' ? (
      <HandoutProgram
        tools={
          !busy && !show && !previewCode && targetTools?.tab === '代码'
            ? targetTools.host
            : undefined
        }
        content={publicContent}
        setup={typeof grading.pythonSetup === 'string' ? grading.pythonSetup : undefined}
        template={template}
        value={answer.code}
        previewCode={previewCode}
        covered={show && !previewCode}
        write={(code) => write({ kind: 'code', code })}
      />
    ) : null;
  return (
    <section
      ref={response}
      className="hl-response"
      aria-label={
        '第 ' + problem.order + ' 题' + (part ? formatPartLabel(part.label) : '') + '作答'
      }
      onKeyDown={(event) => {
        if (event.key === 'Escape' && show && !resetting) {
          event.stopPropagation();
          returnToAnswer();
        }
      }}
    >
      {resetting &&
        createPortal(
          <dialog
            ref={dialog}
            className="rr-dialog"
            aria-label="重置作答"
            onClose={() => setResetting(false)}
          >
            <h3>重置{part ? '当前小问' : '本题'}的作答？</h3>
            <p>将清除当前草稿{memory?.editable ? '和内存图布局' : ''}，保留提交记录。</p>
            <footer>
              <button type="button" onClick={() => dialog.current?.close()}>
                取消
              </button>
              <button type="button" onClick={resetAnswer}>
                确认重置
              </button>
            </footer>
          </dialog>,
          document.body,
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
        data-answer-size={readAnswerSize(publicContent.handoutAnswerSize)}
        data-memory={memory?.editable || undefined}
        data-review={show || undefined}
        data-empty={(!show && !canSubmit) || undefined}
        data-starter-lines={
          answer.kind === 'code' && typeof publicContent.starterCode === 'string'
            ? publicContent.starterCode.split('\n').length
            : undefined
        }
        data-panel={
          memory?.editable
            ? 'memory'
            : answer.kind === 'text'
              ? 'written'
              : answer.kind === 'code'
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
            <CodeBlock
              className="word-answer-code"
              lineNumbers
              code={publicContent.starterCode}
              language="python"
            />
          </div>
        )}
        <div className="hl-box">
          <AnswerHeading
            {...{
              show,
              hint,
              feedback,
              verdict,
              busy,
              canSubmit,
              hasKey,
              submit,
              returnToAnswer,
            }}
            part={!!part}
            toggleAnswer={() => void openReview('solution')}
            showHistory={() => void openReview('history')}
            history={
              history && (
                <WordAttemptPicker inline records={records} selected={replay?.id} select={select} />
              )
            }
            reset={() => setResetting(true)}
          />
          {error && <div role="alert">{error}</div>}
          {!aboveBox && instruction && <ProblemRichText content={instruction} />}
          {!!images?.length && <ProblemImageAssets images={images} />}
          <div
            className="hl-entry"
            data-answer-tab={
              show || answer.kind === 'choice'
                ? undefined
                : memory?.editable
                  ? '内存图'
                  : answer.kind === 'table'
                    ? '表格填空'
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
            <div className="hl-draft" inert={show}>
              {answer.kind === 'code' ? (
                program()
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
                <MemoryAnswer
                  key={version}
                  diagram={memory.diagram}
                  {...{ answer, busy, toggleDrawing, write }}
                  targetTools={show ? undefined : targetTools}
                  initialLayout={() => store.readMemoryLayout?.(id)}
                  onLayout={(layout) => store.writeMemoryLayout?.(id, layout)}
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
              ) : answer.kind === 'text' ||
                (answer.kind === 'table' && fields?.kind === 'table') ? (
                <WrittenAnswer
                  key={version}
                  answer={answer}
                  grid={
                    answer.kind === 'table' && fields
                      ? { content: fields.table, cells: fields.toCells(answer.cells) }
                      : undefined
                  }
                  write={write}
                  ref={written}
                  tools={
                    !show && (targetTools?.tab === '简答' || targetTools?.tab === '表格填空')
                      ? targetTools
                      : undefined
                  }
                  onPending={setPendingWord}
                />
              ) : null}
            </div>
            <ReviewViews
              options={{
                problem: reviewProblem,
                fields: memory?.editable ? undefined : fields,
                locale: 'zh-CN',
                partLabel: part?.label,
                selectedIds: answer.kind === 'choice' ? answer.selectedOptionIds : undefined,
              }}
              reference={hasKey}
              records={records}
              mode={mode}
              selected={replay?.id}
              program={
                reference.code ? (
                  <>
                    {program(reference.code)}
                    {typeof grading.analysis === 'string' &&
                      grading.analysis.trim() &&
                      grading.analysis.trim() !== reference.code.trim() && (
                        <div className="hl-review-detail">
                          <div className="word-solution-explanation">
                            <h4>解析</h4>
                            <ProblemRichText content={grading.analysis} wordSolution />
                          </div>
                        </div>
                      )}
                  </>
                ) : undefined
              }
            />
          </div>
        </div>
      </div>
    </section>
  );
}
