import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  Eye,
  History,
  NotebookPen,
  SendHorizontal,
} from 'lucide-react';
import { submitHandout, type HandoutPractice } from '../../data/handout-exam';
import {
  answerHasContent,
  emptyAnswerForProblem,
  type LocalProblemAnswer,
} from '../../data/local-problem-grading';
import type { LocalProblem } from '../../domain/models';
import { ProblemChoices } from '../problem-bank/problem-presentation';
import { ProblemImageAssets, ProblemRichText } from '../problem-bank/problem-rich-text';
import { wordFieldsFor } from '../problem-bank/word-fields';
import { WordInlineBlanks } from '../problem-bank/WordInlineBlanks';
import { questionImages, wordChoiceInstruction } from '../problem-bank/word-exam-prompt';
import { nextChoice, wordReviewPanels } from '../problem-bank/WordReviewPanels';
import type { createExamDrafts } from '../problem-bank/use-exam-word';
import './handout-response.css';

export type ReadingPractice = HandoutPractice & {
  scope: string;
  drafts: ReturnType<typeof createExamDrafts>;
};
type Panel = 'scratch' | 'solution' | 'history';
type Props = {
  problem: LocalProblem;
  handout: ReadingPractice;
  expand: () => void;
};

function Writing({
  value,
  onChange,
  label,
  expand,
}: {
  value: string;
  onChange: (text: string) => void;
  label: string;
  expand: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    const height = el.scrollHeight;
    el.style.height = height + 'px';
    // The full editor continues a long answer on real Word pages.
    if (height > 440) {
      const frame = requestAnimationFrame(() => {
        if (el === document.activeElement) expand();
        else setLong(true);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [value, expand]);
  return long ? (
    <button className="hl-long" type="button" onClick={expand}>
      {value.slice(0, 110)}…　展开
    </button>
  ) : (
    <textarea
      ref={ref}
      rows={2}
      value={value}
      aria-label={label}
      onChange={(e) => onChange(e.currentTarget.value)}
    />
  );
}

export function HandoutResponse({ problem, handout, expand }: Props) {
  const { id, publicContent } = problem;
  const { store, drafts } = handout;
  const [initial] = useState(() => {
    try {
      return {
        answer: store.readDraft(id) ?? emptyAnswerForProblem(problem),
        records: store.attempts(id),
      };
    } catch {
      return { answer: emptyAnswerForProblem(problem), records: [], error: '无法读取本机记录。' };
    }
  });
  const [answer, setAnswer] = useState(initial.answer);
  const [records, setRecords] = useState(initial.records);
  const [panel, setPanel] = useState<Panel>();
  const [record, setRecord] = useState(0);
  const [error, setError] = useState(initial.error);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [scratch, setScratch] = useState(() => drafts.scratch.get(id) ?? '');
  const fields = useMemo(() => wordFieldsFor(publicContent), [publicContent]);
  const replay = panel === 'history' ? records[record] : undefined;
  const returned = records.find((item) => Array.isArray(item.result?.correctOptionIds))?.result
    ?.correctOptionIds;
  const grading = Array.isArray(returned)
    ? { ...problem.grading, correctOptionIds: returned }
    : problem.grading;
  const hasKey = !!(
    grading.correctOptionIds ||
    grading.handoutChoice ||
    grading.referenceAnswer ||
    grading.analysis ||
    grading.blanks ||
    questionImages(publicContent)?.some((im) => im.role === 'explanation')
  );
  const show = panel === 'solution' || !!replay;
  const review = show
    ? wordReviewPanels({
        problem: { ...problem, grading },
        fields,
        locale: 'zh-CN',
        replay,
        selectedIds: answer.kind === 'choice' ? answer.selectedOptionIds : undefined,
      })
    : undefined;
  const hint = wordChoiceInstruction(publicContent, 'zh-CN');
  function write(next: LocalProblemAnswer) {
    setFeedback('');
    setAnswer(next);
    try {
      store.writeDraft(id, next);
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : '作答未保存。');
    }
  }
  function toggle(name: Panel) {
    setPanel((current) => (current === name ? undefined : name));
    setRecord(0);
  }
  async function submit() {
    if (busy || !answerHasContent(answer)) return;
    setBusy(true);
    setError(undefined);
    try {
      const saved = await submitHandout(handout, id, answer);
      setRecords(saved.document.attempts);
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
    (im) => im.role === 'option' || (fields?.inline && im.role === 'question'),
  );
  return (
    <section
      className="hl-response"
      aria-label={'第 ' + problem.order + ' 题作答'}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && panel) {
          event.stopPropagation();
          setPanel(undefined);
        }
      }}
    >
      <div className="hl-box">
        <div className="hl-heading">
          <strong>{replay ? '作答记录' : show ? '参考答案' : '作答'}</strong>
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
        {fields?.inline?.question && <ProblemRichText content={fields.inline.question} />}
        {!!images?.length && <ProblemImageAssets images={images} />}
        <div className="hl-entry" inert={busy}>
          {review ? (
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
              content={fields.inline}
              values={answer.blanks}
              locale="zh-CN"
              onChange={(key, value) =>
                write({ kind: 'blanks', blanks: { ...answer.blanks, [key]: value } })
              }
            />
          ) : answer.kind === 'text' ? (
            answer.handwriting || answer.images?.length ? (
              <button type="button" onClick={expand}>
                查看图文作答
              </button>
            ) : (
              <Writing
                label="解答输入框"
                value={answer.text}
                expand={expand}
                onChange={(text) => write({ ...answer, text })}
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
          <button
            type="button"
            aria-pressed={panel === 'scratch'}
            onClick={() => toggle('scratch')}
          >
            <NotebookPen />
            草稿
          </button>
          <button
            type="button"
            disabled={busy || (!!error && error.includes('未保存'))}
            title="展开到完整 Word 做题器"
            onClick={expand}
          >
            <Expand />
            展开
          </button>
          <span role="status">{feedback}</span>
          <button
            type="button"
            className="hl-send"
            disabled={busy || show || !answerHasContent(answer)}
            onClick={() => void submit()}
          >
            <SendHorizontal />
            {busy ? '提交中' : '提交'}
          </button>
        </div>
        {error && <div role="alert">{error}</div>}
      </div>
      {panel === 'scratch' ? (
        <div className="hl-secondary hl-scratch">
          <div className="hl-heading">
            <strong>草稿</strong>
            <small>不提交</small>
          </div>
          <Writing
            label="草稿"
            value={scratch}
            expand={expand}
            onChange={(value) => {
              drafts.scratch.set(id, value);
              setScratch(value);
            }}
          />
        </div>
      ) : panel === 'history' && !replay ? (
        <div className="hl-secondary">暂无提交记录</div>
      ) : review && (replay || grading.analysis || publicContent.explanation) ? (
        <div className="hl-secondary">{review.explanation}</div>
      ) : null}
    </section>
  );
}
