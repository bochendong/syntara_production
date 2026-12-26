import { useState } from 'react';
import { InkRegion } from './InkRegion';
import type { ChoiceGrade, WordChoice } from '../../../../lib/word-choice';
export type Grade = (q: WordChoice, selected: string[]) => Promise<ChoiceGrade>;
type Block = { row: HTMLElement; page: boolean; index: number; keep: boolean };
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
  stem,
  options,
  grade,
  storage,
  index,
}: {
  q: WordChoice;
  stem: Block[];
  options: Block[][];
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
    <section className="wc-answer" data-question={q.stem} aria-label={'第' + index + '题'}>
      {stem.map(({ row, index: at, page, keep }, i) => (
        <div
          className="wl-static wc-stem"
          data-unit=""
          data-keep={i === 0 || i === stem.length - 1 || keep || undefined}
          data-page={page || undefined}
          key={at}
        >
          <InkRegion legacy anchor={'p:' + at}>
            {i === 0 && <span className="wc-number">{index}.</span>}
            <Content row={row} />
          </InkRegion>
        </div>
      ))}
      <div role={q.multiple ? 'group' : 'radiogroup'} aria-label={q.multiple ? '多选题' : '单选题'}>
        {q.options.map((id, i) => {
          const checked = selected.includes(id);
          const correct = result?.answers.includes(id);
          const locked = pending || !!result;
          const parts = options[i];
          function toggle() {
            if (locked) return;
            save({
              selected: checked
                ? selected.filter((x) => x !== id)
                : q.multiple
                  ? [...selected, id]
                  : [id],
            });
          }
          return (
            <div
              key={id}
              className="wc-option"
              role={q.multiple ? 'checkbox' : 'radio'}
              aria-checked={checked}
              aria-disabled={locked}
              tabIndex={locked ? -1 : 0}
              onClick={(e) => {
                if (!(e.target as Element).closest('[data-pen], .ink-panel')) toggle();
              }}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === ' ' || e.key === 'Enter')) {
                  e.preventDefault();
                  if (!e.repeat) toggle();
                }
              }}
            >
              {parts.map(({ row, index: at, page, keep }, j) => (
                <div
                  className="wl-static wc-part"
                  data-unit=""
                  data-keep={j < parts.length - 1 || i === options.length - 1 || keep || undefined}
                  data-page={page || undefined}
                  key={at}
                >
                  <InkRegion legacy anchor={'p:' + at}>
                    {j === 0 && (
                      <span className="wc-label">
                        <span className="wc-dot" />
                        {String.fromCharCode(65 + i)}.
                      </span>
                    )}
                    <Content row={row} />
                    {j === 0 && result && (correct || checked) && (
                      <span
                        className={correct ? 'wc-right' : 'wc-wrong'}
                        aria-label={correct ? '正确答案' : '回答错误'}
                      >
                        {correct ? '✓' : '✕'}
                      </span>
                    )}
                  </InkRegion>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div
        className="wc-actions"
        data-unit=""
        data-keep={options.at(-1)?.at(-1)?.keep || undefined}
      >
        {error && <div role="alert">{error}</div>}
        <span className={result ? (result.score ? 'wc-right' : 'wc-wrong') : ''} aria-live="polite">
          {result && result.score + '/'}
          {q.points} 分
        </span>
        <button type="button" disabled={!selected.length || pending} onClick={() => void submit()}>
          {result ? '重做' : pending ? '批改中' : '提交'}
        </button>
      </div>
    </section>
  );
}
