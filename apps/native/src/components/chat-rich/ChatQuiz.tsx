import { useChatInteraction } from './chat-interaction';
import { Fragment, memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Lightbulb,
  RotateCcw,
  Share,
  X,
} from 'lucide-react';
import { ProblemTitleText } from '../problem-bank/problem-rich-text';
import { highlightCodeLines } from './code-highlight';
import { letters, parseQuiz, quizQuestionText, type QuizQuestion } from './chat-quiz';
import './chat-quiz.css';

function Text({ text }: { text: string }) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    i % 2 ? (
      <strong key={i}>
        <ProblemTitleText content={part.slice(2, -2)} forceInlineMath />
      </strong>
    ) : (
      <ProblemTitleText key={i} content={part} forceInlineMath />
    ),
  );
}

const QuizCode = memo(function QuizCode({ code, language }: { code: string; language?: string }) {
  const lines = highlightCodeLines(code, language || 'text');
  return (
    <pre className="cq-code">
      <code>
        {lines.map((tokens, i) => (
          <span key={i}>
            {tokens.map((token, j) => (
              <span key={j} className={'tk-' + token.kind}>
                {token.text}
              </span>
            ))}
            {i < lines.length - 1 && '\n'}
          </span>
        ))}
      </code>
    </pre>
  );
});

function QuestionTools({
  item,
  hint,
  toggle,
}: {
  item: QuizQuestion;
  hint: boolean;
  toggle: () => void;
}) {
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 1800);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  async function sendQuestion(copy: boolean) {
    const text = quizQuestionText(item);
    try {
      if (copy) {
        await navigator.clipboard.writeText(text);
        setNotice('已复制题目');
      } else if (canShare) {
        await navigator.share({ text });
      } else {
        const link = document.createElement('a');
        const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
        link.href = url;
        link.download = '小测题目.txt';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setNotice(copy ? '复制失败' : '无法分享，请复制题目');
    }
  }
  const label = canShare ? '分享本题' : '下载本题';
  return (
    <div className="cq-tools">
      <button type="button" title="提示" aria-label="提示" aria-pressed={hint} onClick={toggle}>
        <Lightbulb size={18} />
      </button>
      <button
        type="button"
        title="复制题目"
        aria-label="复制题目"
        onClick={() => void sendQuestion(true)}
      >
        {notice === '已复制题目' ? <Check size={17} /> : <Copy size={17} />}
      </button>
      <button
        type="button"
        title={label}
        aria-label={label}
        onClick={() => void sendQuestion(false)}
      >
        {canShare ? <Share size={17} /> : <Download size={17} />}
      </button>
      {notice && (
        <span className="cq-notice" role="status">
          {notice}
        </span>
      )}
    </div>
  );
}

function QuizDeck({ questions }: { questions: QuizQuestion[] }) {
  const { report, ask } = useChatInteraction();
  function record(picks: Record<number, string>, latest: number) {
    const score = questions.filter((q, i) => q.answer === picks[i]).length;
    const responses = questions.map((q, i) =>
      picks[i]
        ? i + 1 + ' 选了 ' + picks[i] + (picks[i] === q.answer ? ' 正确' : ' 正确答案 ' + q.answer)
        : i + 1 + ' 未作答',
    );
    const q = questions[latest];
    report(
      '小测共 ' +
        questions.length +
        ' 题，已答 ' +
        Object.keys(picks).length +
        ' 题，答对 ' +
        score +
        ' 题。' +
        responses.join('，') +
        '。最近回答第 ' +
        (latest + 1) +
        ' 题 ' +
        q.question +
        ' ' +
        (q.code || '') +
        ' 我的选择 ' +
        q.options[letters.indexOf(picks[latest])].text +
        '，正确选项 ' +
        q.options[letters.indexOf(q.answer)].text,
    );
  }
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [hint, setHint] = useState(false);
  const [summary, setSummary] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const count = questions.length;
  const item = questions[index];
  const chosen = answers[index];
  const remaining = questions.findIndex((_, i) => !answers[i]);
  const done = remaining < 0;
  const firstMiss = questions.findIndex((q, i) => answers[i] !== q.answer);
  const correct = questions.filter((q, i) => q.answer === answers[i]).length;
  function go(next: number, results = false) {
    setHint(false);
    setSummary(results);
    setIndex(next);
    const el = card.current;
    if (el) {
      el.focus({ preventScroll: true });
      const top = el.getBoundingClientRect().top;
      if (top < 80 || top > 200) el.scrollIntoView({ block: 'start' });
    }
  }
  function advance() {
    if (done) go(index, true);
    else go(index + 1 < count ? index + 1 : remaining);
  }
  return (
    <div
      className="chat-quiz"
      ref={card}
      tabIndex={-1}
      role="group"
      aria-label={summary ? '小测成绩' : '互动小测，第 ' + (index + 1) + ' 题，共 ' + count + ' 题'}
    >
      {summary ? (
        <div className="cq-results">
          <div className="cq-score" role="status">
            答对{' '}
            <strong>
              {correct} / {count}
            </strong>{' '}
            题
          </div>
          <div className="cq-review">
            {questions.map((q, i) => {
              const right = answers[i] === q.answer;
              return (
                <button
                  type="button"
                  key={i}
                  onClick={() => go(i)}
                  aria-label={'第 ' + (i + 1) + ' 题，' + (right ? '答对' : '答错') + '，查看解析'}
                >
                  <span className={right ? 'is-right' : 'is-wrong'}>
                    {right ? <Check size={16} /> : <X size={16} />}
                  </span>
                  第 {i + 1} 题
                  <span>
                    {right ? '回答正确' : '选了 ' + answers[i] + '，正确答案 ' + q.answer}
                  </span>
                  <ChevronRight size={16} />
                </button>
              );
            })}
          </div>
          <div className="cq-bottom">
            {ask && (
              <button
                type="button"
                onClick={() => {
                  record(answers, Math.max(0, firstMiss));
                  ask('请结合刚才的小测结果，分析我最需要复习的知识点。');
                }}
              >
                分析作答
              </button>
            )}
            <button type="button" onClick={() => go(Math.max(0, firstMiss))}>
              {correct === count ? '查看解析' : '回看错题'}
            </button>
            <button
              type="button"
              className="cq-next"
              onClick={() => {
                report('小测重新开始，尚未作答。');
                setAnswers({});
                go(0);
              }}
            >
              <RotateCcw size={15} />
              重新作答
            </button>
          </div>
        </div>
      ) : (
        <Fragment key={index}>
          <div className="cq-head">
            <div className="cq-stem">
              <Text text={item.stem || item.question} />
            </div>
            <div className="cq-actions">
              <div className="cq-pages">
                <button
                  type="button"
                  aria-label="上一题"
                  disabled={!index}
                  onClick={() => go(index - 1)}
                >
                  <ChevronLeft size={20} />
                </button>
                <span aria-live="polite">
                  {index + 1}/{count}
                </span>
                <button
                  type="button"
                  aria-label="下一题"
                  disabled={index === count - 1}
                  onClick={() => go(index + 1)}
                >
                  <ChevronRight size={20} />
                </button>
              </div>
              <QuestionTools item={item} hint={hint} toggle={() => setHint(!hint)} />
            </div>
          </div>
          {item.code && <QuizCode code={item.code} language={item.language} />}
          {item.stem && (
            <div className="cq-question">
              <Text text={item.question} />
            </div>
          )}
          {hint && (
            <div className="cq-hint" role="status">
              <Lightbulb size={16} />
              <div>
                <Text text={item.hint} />
              </div>
            </div>
          )}
          <div className="cq-options">
            {item.options.map((option, i) => {
              const letter = letters[i];
              const picked = chosen === letter;
              const right = Boolean(chosen) && item.answer === letter;
              const state = right ? 'is-right' : picked ? 'is-wrong' : chosen ? 'is-muted' : '';
              return (
                <button
                  key={letter}
                  type="button"
                  className={'cq-option ' + state}
                  aria-disabled={!!chosen}
                  aria-pressed={picked}
                  onClick={() => {
                    if (!chosen) {
                      record({ ...answers, [index]: letter }, index);
                      setAnswers({ ...answers, [index]: letter });
                      setHint(false);
                    }
                  }}
                >
                  <span className="cq-letter">{letter}</span>
                  <span className="cq-label">
                    <Text text={option.text} />
                    {(right || picked) && (
                      <span className="cq-why">
                        <span className="cq-verdict">
                          {right ? (picked ? '回答正确' : '正确答案') : '回答错误'}
                        </span>
                        <Text text={option.why} />
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="cq-bottom">
            <span role="status">
              {done
                ? '答对 ' + correct + ' / ' + count + ' 题'
                : chosen
                  ? '已答 ' + Object.keys(answers).length + ' / ' + count + ' 题'
                  : ''}
            </span>
            <button type="button" className="cq-next" disabled={!chosen} onClick={advance}>
              {done ? '查看成绩' : index === count - 1 ? '继续答题' : '下一步'}
            </button>
          </div>
        </Fragment>
      )}
    </div>
  );
}

export function ChatQuiz({ body, streaming }: { body: string; streaming: boolean }) {
  const questions = useMemo(() => (streaming ? null : parseQuiz(body)), [body, streaming]);
  if (!questions)
    return (
      <div className="chat-quiz cq-placeholder" role="status">
        {streaming ? '正在生成小测…' : '小测格式不完整，请让 Agent 重新出题。'}
      </div>
    );
  return <QuizDeck key={body} questions={questions} />;
}
