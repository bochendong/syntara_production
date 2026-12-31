import { handoutGrid } from './handout-grid';
import { readAnswerSize } from '../../../../../lib/word-answer-size';
import { AnswerFrame } from './AnswerFrame';
import { AnswerResetDialog } from './AnswerResetDialog';
import { hasWordReference } from './AnswerHeading';
import { PaperInk } from '../PaperInk';
import { useFrameInk } from '../problem-bank/use-frame-ink';
import { captureAnswerInk, frameMarks, supportsAnswerInk } from '../problem-bank/word-ink-answer';
import { assessWordInk } from '../../data/word-ink-grading';
import { useContext, useMemo, useRef, useState } from 'react';
import type { ReaderTarget } from '../ReaderRibbon';
import { WordAttemptPicker } from '../problem-bank/WordAttemptPicker';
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
  partQuestionText,
  type LocalProblemPart,
} from '../../data/multipart-problem';
import {
  problemStem,
  answerHasContent,
  emptyAnswerForProblem,
  type LocalProblemAnswer,
} from '../../data/local-problem-grading';
import type { LocalProblem } from '../../domain/models';
import { codeSlotTemplateFor } from '../../../../../lib/problem-bank/code-slots';
import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import { untouchedHandoutCode } from '../../data/code-slot-submission';
import type { WordCodeActions } from '../problem-bank/WordCodeAnswer';
import { HandoutProgram } from './HandoutProgram';
import { hasDrawing } from '../memory-sketch';
import { ProblemChoices } from '../problem-bank/problem-presentation';
import { ProblemImageAssets, ProblemRichText } from '../problem-bank/problem-rich-text';
import { editWordBlank, wordFieldsFor } from '../problem-bank/word-fields';
import { wordSolutionContent, wordSolutionProblem } from '../problem-bank/word-solution-data';
import { CodeBlock } from '../../../../../lib/code';
import { questionImages, wordChoiceInstruction } from '../problem-bank/word-exam-prompt';
import { nextChoice } from '../problem-bank/WordReviewPanels';
import { ReviewViews } from './ReviewViews';
import type { WrittenHandle } from './WrittenAnswer';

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
    const saved = store.readDraft(id);
    const value = part ? handoutPartDraft(saved, part) : saved;
    // Keep the screenshot in history without mutating the stored attempt.
    let draft = value;
    if (value && 'images' in value && value.images?.length) {
      const result = submissions(store.attempts(id))[0]?.result;
      const submittedInk =
        part && Array.isArray(result?.parts)
          ? result.parts.find((item) => item.label === part.label)?.wordInk
          : result?.wordInk;
      if (submittedInk) draft = { ...value, images: undefined };
    }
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
  const written = useRef<WrittenHandle>(null);
  const [pendingWord, setPendingWord] = useState(false);
  const ink = useContext(PaperInk);
  const acceptsInk =
    supportsAnswerInk(problem.type) &&
    !publicContent.handoutChoiceStatements &&
    !(
      Array.isArray(publicContent.handoutFieldOptions) &&
      publicContent.handoutFieldOptions.every(Boolean)
    );
  const { box, hasInk } = useFrameInk(acceptsInk);
  const canSubmit =
    hasInk ||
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
  const [codePanel, setCodePanel] = useState<WordCodeActions['panel']>('code');
  const [resetting, setResetting] = useState(false);

  const [records, setRecords] = useState<ReturnType<typeof store.attempts>>(initial.records ?? []);
  const [version, setVersion] = useState(0);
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
  const instruction = !part && (grid?.instruction ?? fields?.inline?.question);
  const aboveBox = !!(fields?.inline?.reasonOption || fields?.inline?.requireReason);
  function write(next: LocalProblemAnswer) {
    setFeedback('');
    setVerdict(undefined);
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
        (!hasInk &&
          (latest.kind === 'text' || latest.kind === 'table') &&
          !answerHasContent(latest))
      )
        return;
      let draft = grid ? grid.store(latest) : latest;
      let grade;
      if (hasInk) {
        if (
          !box.current ||
          draft.kind === 'choice' ||
          draft.kind === 'code' ||
          draft.kind === 'parts'
        )
          throw Error('无法读取当前作答框。');
        const capture = await captureAnswerInk(
          box.current,
          ink.marks,
          'box',
          part?.label,
          part?.points || undefined,
        );
        const question = part
          ? partQuestionText(
              parent,
              multipartParts(parent).findIndex((p) => p.label === part.label),
            )
          : problemStem(original);
        grade = await assessWordInk(original, question, capture, 'zh-CN', handout.gradeInk);
        draft = { ...draft, images: capture.images };
      }
      const saved = part
        ? await submitHandoutParts(
            store,
            parent,
            { [part.label]: partValue(draft) },
            grade ? new Map([[part.label, grade]]) : undefined,
          )
        : await submitHandout(handout, id, draft, grade);
      setRecords(submissions(saved.document.attempts));
      if (answer.kind === 'choice') setCorrectOptionIds(choiceKey(saved.document.attempts));
      setVerdict(grade?.status ?? saved.attempt.status);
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
  function toggleDrawing(fallback: LocalProblemAnswer) {
    if (busy || show || !memory?.editable) return;
    let previous;
    try {
      previous = store.swapMemoryDraft(id, answer);
    } catch {
      setError('无法保存当前作答，请检查本机存储空间。');
      return;
    }
    const next = previous ?? fallback;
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
    if (acceptsInk && box.current) {
      ink.select();
      ink.commit({ remove: frameMarks(box.current, ink.marks), add: [] });
    }
    setPendingWord(false);
    setCodePanel('code');
    setResetting(false);
  }
  const images = questionImages(publicContent)?.filter(
    (im) =>
      im.role === 'option' ||
      ((fields?.inline || grid) && !publicContent.handoutPrintedPrompt && im.role === 'question'),
  );
  const program = (previewCode?: string) =>
    answer.kind === 'code' ? (
      <HandoutProgram
        key={version}
        draftPanel={previewCode ? undefined : { panel: codePanel, onPanelChange: setCodePanel }}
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
    <>
      <AnswerFrame
        number={problem.order}
        part={part?.label}
        kind={answer.kind}
        answerSize={readAnswerSize(publicContent.handoutAnswerSize)}
        pageBreak={pageBreak}
        starterLines={
          answer.kind === 'code' && typeof publicContent.starterCode === 'string'
            ? publicContent.starterCode.split('\n').length
            : undefined
        }
        choiceOptions={publicContent.options}
        box={box}
        tools={targetTools}
        revision={version}
        error={error}
        grading={!!(busy && hasInk && handout.gradeInk)}
        heading={{
          show,
          hint,
          feedback,
          verdict,
          busy,
          canSubmit,
          hasKey,
          submit,
          returnToAnswer,
          tests:
            answer.kind === 'code'
              ? {
                  active: !show && codePanel === 'tests',
                  toggle() {
                    if (show) returnToAnswer();
                    setCodePanel(!show && codePanel === 'tests' ? 'code' : 'tests');
                  },
                }
              : undefined,
          toggleAnswer: () => void openReview('solution'),
          showHistory: () => void openReview('history'),
          history: history && (
            <WordAttemptPicker inline records={records} selected={replay?.id} select={select} />
          ),
          reset: () => setResetting(true),
        }}
        instruction={
          <>
            {' '}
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
          </>
        }
        prompt={
          <>
            {' '}
            {!aboveBox && instruction && <ProblemRichText content={instruction} />}
            {!!images?.length && <ProblemImageAssets images={images} />}
          </>
        }
        written={
          answer.kind === 'text' || (answer.kind === 'table' && fields?.kind === 'table')
            ? {
                answer,
                grid:
                  answer.kind === 'table' && fields?.kind === 'table'
                    ? { content: fields.table, cells: fields.toCells(answer.cells) }
                    : undefined,
                write,
                ref: written,
                onPending: setPendingWord,
              }
            : undefined
        }
        memory={
          memory?.editable && answer.kind === 'blanks'
            ? {
                diagram: memory.diagram,
                answer,
                toggleDrawing,
                write,
                initialLayout: () => store.readMemoryLayout?.(id),
                onLayout: (layout) => store.writeMemoryLayout?.(id, layout),
              }
            : undefined
        }
        inlineBlanks={
          fields?.inline && answer.kind === 'blanks'
            ? {
                content: fields.inline,
                values: answer.blanks,
                onChange: (key, value) =>
                  write({
                    kind: 'blanks',
                    blanks: editWordBlank(fields.inline, answer.blanks, key, value),
                  }),
              }
            : undefined
        }
        reviews={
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
        }
      >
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
                    answer.selectedOptionIds.length === 1 && answer.selectedOptionIds[0] === value
                      ? []
                      : nextChoice(problem, answer.selectedOptionIds, value),
                })
              }
            />
          </div>
        ) : null}
      </AnswerFrame>
      {resetting && (
        <AnswerResetDialog
          part={!!part}
          memory={!!memory?.editable}
          code={answer.kind === 'code'}
          error={error}
          onCancel={() => setResetting(false)}
          onConfirm={resetAnswer}
        />
      )}
    </>
  );
}
