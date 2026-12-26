import { useState } from 'react';
import type { ChoiceGrade, WordChoice } from '../../../../lib/word-choice';
export type Grade = (q: WordChoice, selected: string[]) => Promise<ChoiceGrade>;
type Attempt = { selected: string[]; result?: ChoiceGrade };
function restore(key: string): Attempt {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? { selected: [] };
  } catch {
    return { selected: [] };
  }
}
function Content({ row }: { row: HTMLElement }) {
  return (
    <div
      className="wl-origin"
      ref={(el) => {
        if (el && el.firstChild !== row) el.replaceChildren(row);
      }}
    />
  );
}
export default function ChoiceAnswer({
  q,
  rows,
  grade,
  storage,
  index,
}: {
  q: WordChoice;
  rows: HTMLElement[];
  grade: Grade;
  storage: string;
  index: number;
}) {
  const key = 'word-choice:' + storage + ':' + q.stem;
  const [attempt, set] = useState(() => restore(key));
  const { selected, result } = attempt;
  const [pending, wait] = useState(false);
  const [error, fail] = useState('');
  function save(next: Attempt) {
    set(next);
    fail('');
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      fail('本机无法保存作答记录。');
    }
  }
  async function submit() {
    if (result) return save({ selected: [] });
    if (pending || !selected.length) return;
    wait(true);
    fail('');
    try {
      save({ selected, result: await grade(q, selected) });
    } catch (e) {
      fail(e instanceof Error ? e.message : '提交失败，请重试。');
    } finally {
      wait(false);
    }
  }
  return (
    <section className="wc-answer" aria-label={'第' + index + '题'}>
      <div className="wc-stem">
        <span>{index}.</span>
        <Content row={rows[0]} />
        <span className={result ? (result.score ? 'wc-right' : 'wc-wrong') : ''}>
          {result && result.score + '/'}
          {q.points} 分
        </span>
        <button type="button" disabled={!selected.length || pending} onClick={() => void submit()}>
          {result ? '重做' : pending ? '批改中' : '提交'}
        </button>
      </div>
      <div role={q.multiple ? 'group' : 'radiogroup'} aria-label={q.multiple ? '多选题' : '单选题'}>
        {q.options.map((id, i) => {
          const checked = selected.includes(id);
          const correct = result?.answers.includes(id);
          return (
            <button
              type="button"
              className="wc-option"
              key={id}
              role={q.multiple ? 'checkbox' : 'radio'}
              aria-checked={checked}
              disabled={pending || !!result}
              onClick={() =>
                save({
                  selected: checked
                    ? selected.filter((x) => x !== id)
                    : q.multiple
                      ? [...selected, id]
                      : [id],
                })
              }
            >
              <span className="wc-dot" />
              <span>{String.fromCharCode(65 + i)}.</span>
              <Content row={rows[i + 1]} />
              {result && (correct || checked) && (
                <span
                  className={correct ? 'wc-right' : 'wc-wrong'}
                  aria-label={correct ? '正确答案' : '回答错误'}
                >
                  {correct ? '✓' : '✕'}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {error && <div role="alert">{error}</div>}
    </section>
  );
}
