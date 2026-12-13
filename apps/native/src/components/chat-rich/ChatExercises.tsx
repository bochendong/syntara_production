import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  GripVertical,
  Lightbulb,
  RotateCcw,
} from 'lucide-react';
import { ProblemTitleText } from '../problem-bank/problem-rich-text';
import { highlightCodeLines } from './code-highlight';
import {
  accepts,
  columnStats,
  moveStep,
  parseExercise,
  shuffledIndices,
  type Exercise,
} from './exercise-logic';
import './chat-exercises.css';

type Report = (summary: string) => void;
type Props<K extends Exercise['kind']> = { item: Extract<Exercise, { kind: K }>; report: Report };
const rich = (text: string) => <ProblemTitleText content={text} forceInlineMath />;
const replace = <T,>(items: T[], index: number, value: T) =>
  items.map((x, i) => (i === index ? value : x));

function Feedback({ good, children }: { good: boolean; children: ReactNode }) {
  return (
    <div role="status" className={good ? 'cx-success' : 'cx-retry'}>
      {children}
    </div>
  );
}
function Hint({ text }: { text: string }) {
  return (
    <details className="cx-tip">
      <summary>
        <Lightbulb size={16} />
        提示
      </summary>
      {rich(text)}
    </details>
  );
}
function CheckAnswers({
  complete,
  checked,
  onCheck,
  reveal,
}: {
  complete: boolean;
  checked: boolean;
  onCheck: () => void;
  reveal?: ReactNode;
}) {
  return (
    <div className="cx-controls">
      <button type="button" className="cx-main" disabled={!complete || checked} onClick={onCheck}>
        检查答案
      </button>
      {checked && reveal && (
        <details>
          <summary>查看参考答案</summary>
          {reveal}
        </details>
      )}
    </div>
  );
}

function Blanks({ item, report }: Props<'blanks'>) {
  const [inputs, setInputs] = useState(() => item.answers.map(() => ''));
  const [checked, setChecked] = useState(false);
  const matches = inputs.map((s, i) => accepts(s, item.answers[i]));
  const score = matches.filter(Boolean).length;
  const solved = score === matches.length;
  return (
    <>
      <div className={item.code ? 'cx-fill cx-mono' : 'cx-fill'}>
        {item.parts.map((part, i) => (
          <Fragment key={i}>
            {part}
            {i < inputs.length && (
              <input
                aria-label={'第 ' + (i + 1) + ' 空'}
                aria-invalid={checked && !matches[i]}
                value={inputs[i]}
                maxLength={600}
                autoCapitalize="off"
                spellCheck={false}
                style={{ width: Math.min(28, Math.max(7, inputs[i].length + 3)) + 'ch' }}
                onChange={(e) => {
                  setInputs(replace(inputs, i, e.target.value));
                  setChecked(false);
                }}
              />
            )}
          </Fragment>
        ))}
      </div>
      {item.hint && <Hint text={item.hint} />}
      {checked && (
        <Feedback good={solved}>
          {solved ? '全部答对' : '答对 ' + score + ' / ' + matches.length + ' 空。请再看标出的空。'}
        </Feedback>
      )}
      <CheckAnswers
        checked={checked}
        complete={inputs.every((v) => v.trim())}
        onCheck={() => {
          setChecked(true);
          report(
            '填空 ' +
              score +
              '/' +
              matches.length +
              '。' +
              inputs.map((v, i) => i + 1 + '. ' + v + (matches[i] ? ' ✓' : ' ✗')).join('，'),
          );
        }}
        reveal={
          !solved && (
            <div>
              {item.answers.map((answer, i) => (
                <div key={i}>
                  {i + 1}. {answer}
                </div>
              ))}
            </div>
          )
        }
      />
    </>
  );
}

function CodeTask({ item, report }: Props<'predict' | 'debug'>) {
  const [guess, setGuess] = useState('');
  const [checked, setChecked] = useState(false);
  const tokens = useMemo(() => highlightCodeLines(item.code, 'python'), [item.code]);
  const debug = item.kind === 'debug';
  const expected = debug ? String(item.line) : item.answer;
  const correct = debug ? guess === expected : guess.trim() === expected.trim();
  return (
    <>
      <div>{debug ? '点击出错的那一行。' : '这段代码会输出什么？'}</div>
      <div className="cx-code cx-mono">
        {tokens.map((line, i) => {
          const content = (
            <>
              <span className="cx-index">{i + 1}</span>
              <span>
                {line.map((t, j) => (
                  <span className={'tk-' + t.kind} key={j}>
                    {t.text}
                  </span>
                ))}
              </span>
            </>
          );
          return debug ? (
            <button
              type="button"
              key={i}
              disabled={!line.length}
              aria-pressed={guess === String(i + 1)}
              onClick={() => {
                setGuess(String(i + 1));
                setChecked(false);
              }}
            >
              {content}
            </button>
          ) : (
            <div key={i}>{content}</div>
          );
        })}
      </div>
      {!debug && (
        <textarea
          value={guess}
          rows={2}
          maxLength={600}
          aria-label="预测输出"
          placeholder="按原格式输入预测输出"
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => {
            setGuess(e.target.value);
            setChecked(false);
          }}
        />
      )}
      {checked && (
        <Feedback good={correct}>
          <strong>{correct ? '回答正确' : '和参考答案不同'}</strong>
          <div>
            {debug ? '错误位于第 ' + expected + ' 行' : '参考输出'}
            {!debug && <pre>{expected}</pre>}
          </div>
          {rich(item.why)}
        </Feedback>
      )}
      <CheckAnswers
        checked={checked}
        complete={!!guess.trim()}
        onCheck={() => {
          setChecked(true);
          report(
            (debug ? '找错行' : '预测输出') +
              '：' +
              guess +
              '，参考答案 ' +
              expected +
              '，' +
              (correct ? '正确' : '不匹配'),
          );
        }}
      />
    </>
  );
}

function Flashcards({ item: { cards }, report }: Props<'flashcards'>) {
  const [deck, setDeck] = useState(() => cards.map((_, i) => i));
  const [again, setAgain] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [back, setBack] = useState(false);
  function rate(repeat: boolean) {
    const pending = repeat ? [...again, deck[pos]] : again;
    setAgain(pending);
    setPos(pos + 1);
    setBack(false);
    const remaining = [...pending, ...deck.slice(pos + 1)];
    report(
      '记忆卡已掌握 ' +
        (cards.length - remaining.length) +
        '/' +
        cards.length +
        '。需复习：' +
        (pending.map((i) => cards[i][0]).join('、') || '暂无'),
    );
  }
  if (pos === deck.length)
    return (
      <>
        <Feedback good={!again.length}>
          已掌握 {cards.length - again.length} / {cards.length} 张
          {again.length > 0 ? '，再练 ' + again.length + ' 张。' : '，本轮复习完成。'}
        </Feedback>
        {!!again.length && (
          <button
            type="button"
            className="cx-main"
            onClick={() => {
              setDeck(again);
              setPos(0);
              setAgain([]);
            }}
          >
            <RotateCcw size={15} />
            只复习没记住的卡片
          </button>
        )}
      </>
    );
  return (
    <>
      <progress value={pos + 1} max={deck.length} aria-label="复习进度" />
      <button type="button" className="cx-flash" onClick={() => setBack(!back)}>
        <span>
          {back ? '答案' : '问题'} · {pos + 1}/{deck.length}
        </span>
        <strong>{rich(cards[deck[pos]][back ? 1 : 0])}</strong>
        <span>点击翻{back ? '回' : '面'}</span>
      </button>
      {back && (
        <div className="cx-controls">
          <button type="button" onClick={() => rate(true)}>
            <RotateCcw size={15} />
            没记住
          </button>
          <button type="button" className="cx-main" onClick={() => rate(false)}>
            <Check size={15} />
            记住了
          </button>
        </div>
      )}
    </>
  );
}

function Order({ item: { steps }, report }: Props<'order'>) {
  const [ids, setIds] = useState(() => shuffledIndices(steps));
  const [checked, setChecked] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  function move(from: number, to: number) {
    setIds(moveStep(ids, from, to));
    setChecked(false);
  }
  const score = ids.filter((id, i) => id === i).length;
  const solved = score === steps.length;
  return (
    <>
      <div className="cx-muted">拖动步骤或点击箭头，排出正确顺序。</div>
      <div className="cx-list">
        {ids.map((id, i) => (
          <div
            key={id}
            className="cx-row"
            draggable
            data-over={over === i}
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', String(i));
              setDrag(i);
            }}
            onDragOver={(e) => {
              if (drag !== null) {
                e.preventDefault();
                setOver(i);
              }
            }}
            onDrop={(e) => {
              if (drag !== null) {
                e.preventDefault();
                move(drag, i);
                setDrag(null);
                setOver(null);
              }
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
          >
            <GripVertical size={16} aria-hidden />
            <span>{i + 1}.</span>
            <span>
              {rich(steps[id])}
              {checked && id === i && ' ✓'}
            </span>
            <button
              type="button"
              disabled={!i}
              aria-label={'上移第 ' + (i + 1) + ' 步'}
              onClick={() => move(i, i - 1)}
            >
              <ArrowUp size={16} />
            </button>
            <button
              type="button"
              disabled={i === steps.length - 1}
              aria-label={'下移第 ' + (i + 1) + ' 步'}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown size={16} />
            </button>
          </div>
        ))}
      </div>
      {checked && (
        <Feedback good={solved}>
          {solved ? '顺序正确。' : score + ' / ' + steps.length + ' 个步骤位置正确。'}
        </Feedback>
      )}
      <CheckAnswers
        checked={checked}
        complete
        onCheck={() => {
          setChecked(true);
          report(
            '排序位置正确 ' +
              score +
              '/' +
              steps.length +
              '，当前顺序 ' +
              ids.map((i) => steps[i]).join(' → '),
          );
        }}
        reveal={
          !solved && (
            <div>
              {steps.map((step, i) => (
                <div key={i}>
                  {i + 1}. {rich(step)}
                </div>
              ))}
            </div>
          )
        }
      />
    </>
  );
}

function Match({ item: { pairs }, report }: Props<'match'>) {
  const [matched, setMatched] = useState<number[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const [wrong, setWrong] = useState<number | null>(null);
  const right = shuffledIndices(pairs.map((pair) => pair[1]));
  function check(index: number) {
    if (active === null) return;
    if (active !== index) {
      setWrong(index);
      report('配对不匹配：' + pairs[active][0] + ' → ' + pairs[index][1]);
      return;
    }
    setMatched([...matched, index]);
    setActive(null);
    setWrong(null);
    report(
      '配对完成 ' +
        (matched.length + 1) +
        '/' +
        pairs.length +
        '，最近配对 ' +
        pairs[index].join(' → '),
    );
  }
  const finished = matched.length === pairs.length;
  return (
    <>
      <div className="cx-muted">
        先选左侧，再选右侧对应项。{matched.length} / {pairs.length}
      </div>
      <div className="cx-pairs">
        {pairs.map(([term], i) => {
          const j = right[i];
          return (
            <Fragment key={i}>
              <button
                type="button"
                aria-pressed={active === i}
                disabled={matched.includes(i)}
                onClick={() => {
                  setActive(i);
                  setWrong(null);
                }}
              >
                <b>{i + 1}</b>
                {rich(term)}
              </button>
              <button
                type="button"
                data-error={j === wrong}
                disabled={active === null || matched.includes(j)}
                data-matched={matched.includes(j)}
                onClick={() => check(j)}
              >
                {matched.includes(j) && <b>{j + 1}</b>}
                {rich(pairs[j][1])}
              </button>
            </Fragment>
          );
        })}
      </div>
      {wrong !== null && <Feedback good={false}>这两项不匹配，请再试一次。</Feedback>}
      {finished && <Feedback good>全部匹配正确。</Feedback>}
    </>
  );
}

function Derive({ item: { problem, steps }, report }: Props<'derive'>) {
  const [history, setHistory] = useState<boolean[]>([]);
  const [attempt, setAttempt] = useState('');
  const [miss, setMiss] = useState(false);
  const i = history.length;
  const step = steps[i];
  function advance(revealed: boolean) {
    const matched = !revealed && accepts(attempt, step.answer, true);
    const state = revealed
      ? '已查看参考解法'
      : matched
        ? '与参考式匹配'
        : '与参考式不同，可能需要检查等价性';
    report(
      '推导第 ' +
        (i + 1) +
        ' 步，' +
        state +
        '。我的输入 ' +
        (attempt || '未填写') +
        '，参考式 ' +
        step.answer,
    );
    if (!matched && !revealed) {
      setMiss(true);
      return;
    }
    setHistory([...history, matched]);
    setAttempt('');
    setMiss(false);
  }
  return (
    <>
      <div className="cx-problem">{rich(problem)}</div>
      {history.map((matched, j) => (
        <div key={j} className="cx-proof">
          <span>{j + 1}</span>
          <div>
            <div>{rich(steps[j].answer.split('|')[0])}</div>
            <div className="cx-muted">
              {matched ? '答对' : '参考步骤'} · {rich(steps[j].why)}
            </div>
          </div>
        </div>
      ))}
      {step ? (
        <Fragment key={i}>
          <label>
            第 {i + 1} / {steps.length} 步
            <input
              placeholder="试着写出下一步"
              value={attempt}
              maxLength={600}
              spellCheck={false}
              autoCapitalize="off"
              onChange={(e) => {
                setAttempt(e.target.value);
                setMiss(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && attempt.trim()) {
                  e.preventDefault();
                  advance(false);
                }
              }}
            />
          </label>
          <Hint text={step.hint} />
          {miss && (
            <Feedback good={false}>
              写法与参考式不同。可以换个写法，或请 Agent 判断是否等价。
            </Feedback>
          )}
          <div className="cx-controls">
            <button
              type="button"
              className="cx-main"
              disabled={!attempt.trim() || miss}
              onClick={() => advance(false)}
            >
              检查这一步
            </button>
            <button type="button" onClick={() => advance(true)}>
              显示这一步
              <ChevronRight size={15} />
            </button>
          </div>
        </Fragment>
      ) : (
        <Feedback good>
          推导完成，独立答对 {history.filter(Boolean).length} / {steps.length} 步。
        </Feedback>
      )}
    </>
  );
}

function Truth({ item: { variables, rows, expression }, report }: Props<'truth'>) {
  const [values, setValues] = useState<(boolean | null)[]>(() => rows.map(() => null));
  const [checked, setChecked] = useState(false);
  const matches = values.map((value, i) => value === rows[i].result);
  const score = matches.filter(Boolean).length;
  const solved = score === rows.length;
  const tf = (value: boolean) => (value ? 'T' : 'F');
  return (
    <>
      <div className="cx-problem">{expression}</div>
      <div className="cx-muted">逐行判断命题真假，选 T（真）或 F（假）。</div>
      <div className="cx-scroll">
        <table className="cx-truth">
          <thead>
            <tr>
              {variables.map((v) => (
                <th key={v} scope="col">
                  {v}
                </th>
              ))}
              <th scope="col">结果</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.values.map((v, j) => (
                  <td key={j}>{tf(v)}</td>
                ))}
                <td>
                  <div data-error={checked && !matches[i]}>
                    {[true, false].map((value) => (
                      <button
                        type="button"
                        key={tf(value)}
                        aria-label={'第 ' + (i + 1) + ' 行 ' + tf(value)}
                        aria-pressed={values[i] === value}
                        onClick={() => {
                          setValues(replace(values, i, value));
                          setChecked(false);
                        }}
                      >
                        {tf(value)}
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {checked && (
        <Feedback good={solved}>
          {solved
            ? '真值表正确。'
            : '答对 ' +
              score +
              ' / ' +
              rows.length +
              ' 行，请再看第 ' +
              matches.flatMap((ok, i) => (ok ? [] : [i + 1])).join('、') +
              ' 行。'}
        </Feedback>
      )}
      <CheckAnswers
        checked={checked}
        complete={values.every((v) => v !== null)}
        onCheck={() => {
          setChecked(true);
          report(
            '真值表 ' +
              expression +
              '，答对 ' +
              score +
              '/' +
              rows.length +
              ' 行。' +
              variables.join('') +
              '：' +
              rows
                .map(
                  (row, i) =>
                    row.values.map(tf).join('') +
                    '→' +
                    tf(Boolean(values[i])) +
                    (matches[i] ? '' : ' ✗'),
                )
                .join('，'),
          );
        }}
        reveal={!solved && <div>{rows.map((row) => tf(row.result)).join(' · ')}</div>}
      />
    </>
  );
}

const precision = new Intl.NumberFormat('zh-CN', { maximumSignificantDigits: 8 });
function DataTable({ item: { headers, rows }, report }: Props<'table'>) {
  const [cells, setCells] = useState(() => rows.map((row) => row.map(String)));
  const statistics = headers.map((_, j) => columnStats(cells.map((row) => row[j])));
  const valid = statistics.every((stats) => !!stats);
  const labels = { sum: '合计', mean: '平均', min: '最小', max: '最大' } as const;
  function update(next: string[][]) {
    setCells(next);
    const stats = headers.map((label, j) => {
      const column = next.map((row) => row[j]);
      const result = columnStats(column);
      return (
        label +
        '：' +
        column.join(',') +
        (result ? '，平均 ' + precision.format(result.mean) : '，数据缺失或无效')
      );
    });
    report('数据表 ' + next.length + ' 行。' + stats.join('。'));
  }
  return (
    <>
      <div className="cx-muted">修改任意数值，统计结果会同步更新。</div>
      <div className="cx-scroll">
        <table className="cx-table">
          <thead>
            <tr>
              <th scope="col">行</th>
              {headers.map((h) => (
                <th scope="col" key={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cells.map((row, i) => (
              <tr key={i}>
                <th scope="row">{i + 1}</th>
                {row.map((v, j) => (
                  <td key={j}>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={'第 ' + (i + 1) + ' 行 ' + headers[j]}
                      value={v}
                      maxLength={28}
                      aria-invalid={!v.trim() || !Number.isFinite(Number(v))}
                      onChange={(e) => update(replace(cells, i, replace(row, j, e.target.value)))}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            {(Object.keys(labels) as Array<keyof typeof labels>).map((stat) => (
              <tr key={stat}>
                <th scope="row">{labels[stat]}</th>
                {statistics.map((s, j) => (
                  <td key={j}>{s ? precision.format(s[stat]) : '—'}</td>
                ))}
              </tr>
            ))}
          </tfoot>
        </table>
      </div>
      {!valid && <Feedback good={false}>请检查数值是否完整或超出范围。</Feedback>}
      <div className="cx-controls">
        <button
          type="button"
          disabled={cells.length >= 20}
          onClick={() => update([...cells, headers.map(() => '')])}
        >
          添加一行
        </button>
        <button
          type="button"
          disabled={cells.length <= 1}
          onClick={() => update(cells.slice(0, -1))}
        >
          移除末行
        </button>
      </div>
    </>
  );
}

function ExerciseBody({ item, report }: { item: Exercise; report: Report }) {
  switch (item.kind) {
    case 'blanks':
      return <Blanks item={item} report={report} />;
    case 'predict':
    case 'debug':
      return <CodeTask item={item} report={report} />;
    case 'flashcards':
      return <Flashcards item={item} report={report} />;
    case 'match':
      return <Match item={item} report={report} />;
    case 'order':
      return <Order item={item} report={report} />;
    case 'derive':
      return <Derive item={item} report={report} />;
    case 'truth':
      return <Truth item={item} report={report} />;
    case 'table':
      return <DataTable item={item} report={report} />;
  }
}

export function ChatExercises({
  kind,
  data,
  report,
}: {
  kind: string;
  data: Record<string, unknown>;
  report: Report;
}) {
  const item = useMemo(() => parseExercise(kind, data), [kind, data]);
  if (!item) return <div role="status">练习数据不完整，请让 Agent 重新出题。</div>;
  return (
    <div className="cx-practice">
      <ExerciseBody
        key={JSON.stringify(item)}
        item={item}
        report={(summary) => report(summary.slice(0, 350))}
      />
    </div>
  );
}
