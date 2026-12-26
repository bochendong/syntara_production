import { createPortal } from 'react-dom';
import { isFill, questionType, type WordQuestion } from '../../../../lib/word-question';
import { PythonCell } from './WordPython';
import type { Notebook } from './useWordPython';
import { useState } from 'react';
import { InkRegion } from './InkRegion';
import type { ChoiceGrade } from '../../../../lib/word-choice';
export type Grade = (q: WordQuestion, selected: string[]) => Promise<ChoiceGrade>;
type Block = {
  id: string;
  hosts?: { id: string; el: HTMLElement }[];
  row: HTMLElement;
  page: boolean;
  index: number;
  keep: boolean;
};
type Attempt = { selected: string[]; result?: ChoiceGrade };
function restore(key: string): Attempt {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? { selected: [] };
  } catch {
    return { selected: [] };
  }
}
function Content({ row, id, notebook }: { row: HTMLElement; id: string; notebook: Notebook }) {
  const cell = notebook.cells.find((c) => c.id === id);
  if (cell)
    return (
      <div className="wl-origin wc-code">
        <PythonCell cell={cell} book={notebook} />
      </div>
    );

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
  notebook,
  options,
  grade,
  storage,
  index,
}: {
  q: WordQuestion;
  stem: Block[];
  notebook: Notebook;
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
  const filled = selected.filter((value) => value.trim()).length;
  async function submit() {
    if (result) return save({ selected: [] });
    if (pending || !filled) return;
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
    <section
      className="wc-answer"
      data-question={q.stem}
      aria-label={'第 ' + index + ' 题 · ' + questionType(q)}
    >
      {stem.map(({ row, id, hosts, index: at, page, keep }, i) => (
        <div
          className="wl-static wc-stem"
          data-unit=""
          data-keep={i === 0 || i === stem.length - 1 || keep || undefined}
          data-page={page || undefined}
          key={at}
        >
          <InkRegion legacy anchor={'p:' + at}>
            <Content row={row} id={id} notebook={notebook} />
            {isFill(q) &&
              hosts?.map(({ el, id: field }) => {
                const slot = q.fields.findIndex((f) => f.id === field);
                const correct = result?.answers.includes(field);
                return createPortal(
                  <>
                    <input
                      className="wf-answer"
                      aria-label={'第 ' + index + ' 题，空 ' + field}
                      type="text"
                      maxLength={1024}
                      autoComplete="off"
                      placeholder={'空 ' + field}
                      value={selected[slot] ?? ''}
                      disabled={pending || !!result}
                      onChange={(e) =>
                        save({
                          selected: q.fields.map((_, i) =>
                            i === slot ? e.target.value : (selected[i] ?? ''),
                          ),
                        })
                      }
                    />
                    {result && (
                      <span
                        className={correct ? 'wc-right' : 'wc-wrong'}
                        aria-label={correct ? '回答正确' : '回答错误'}
                      >
                        {correct ? '✓' : '✕'}
                      </span>
                    )}
                  </>,
                  el,
                  field,
                );
              })}
          </InkRegion>
        </div>
      ))}
      {!isFill(q) && (
        <div
          role={q.multiple ? 'group' : 'radiogroup'}
          aria-label={q.multiple ? '多选题' : '单选题'}
        >
          {q.options.map((id, i) => {
            const checked = selected.includes(id);
            const correct = result?.answers.includes(id);
            const locked = pending || !!result;
            const parts = options[i];
            const multiple = q.multiple;
            function toggle() {
              if (locked) return;
              save({
                selected: checked
                  ? selected.filter((x) => x !== id)
                  : multiple
                    ? [...selected, id]
                    : [id],
              });
            }
            return (
              <div
                key={id}
                className="wc-option"
                data-checked={checked}
                data-locked={locked}
                onClick={(e) => {
                  if (!(e.target as Element).closest('[data-pen], .ink-panel, .wp-cell')) toggle();
                }}
              >
                {parts.map(({ row, id: partId, index: at, page, keep }, j) => (
                  <div
                    className="wl-static wc-part"
                    data-unit=""
                    data-keep={
                      j < parts.length - 1 || i === options.length - 1 || keep || undefined
                    }
                    data-page={page || undefined}
                    key={at}
                  >
                    <InkRegion legacy anchor={'p:' + at}>
                      {j === 0 && (
                        // Keep interactive code editors and run buttons outside the radio's
                        // accessibility subtree, even when the whole option is clickable.
                        <span
                          className="wc-label"
                          role={multiple ? 'checkbox' : 'radio'}
                          aria-checked={checked}
                          aria-disabled={locked}
                          aria-label={
                            String.fromCharCode(65 + i) +
                            '. ' +
                            parts
                              .filter((part) => !notebook.cells.some((c) => c.id === part.id))
                              .map((part) => part.row.textContent)
                              .join(' ')
                              .slice(0, 160)
                          }
                          tabIndex={locked ? -1 : 0}
                          onKeyDown={(e) => {
                            if (e.key === ' ' || e.key === 'Enter') {
                              e.preventDefault();
                              if (!e.repeat) toggle();
                            }
                          }}
                        >
                          <span className="wc-dot" />
                          {String.fromCharCode(65 + i)}.
                        </span>
                      )}
                      <Content row={row} id={partId} notebook={notebook} />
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
      )}
      <div
        className="wc-actions"
        data-unit=""
        data-keep={options.at(-1)?.at(-1)?.keep || undefined}
      >
        {isFill(q) && !result && (
          <span>
            已填 {filled}/{q.fields.length}
          </span>
        )}
        {error && <div role="alert">{error}</div>}
        <span className={result ? (result.score ? 'wc-right' : 'wc-wrong') : ''} aria-live="polite">
          {result && result.score + '/'}
          {q.points} 分
        </span>
        <button type="button" disabled={!filled || pending} onClick={() => void submit()}>
          {result ? '重做' : pending ? '批改中' : '提交'}
        </button>
      </div>
    </section>
  );
}
