import { useEffect, useRef, useState } from 'react';
import { writeParagraphs } from '../ai/workspace-word';
import { wordFilename } from '../lib/course-files';
import {
  importWorkspaceFile,
  listWorkspaceFiles,
  loadWorkspaceFile,
  saveWorkspaceFile,
  type WorkspaceRecord,
} from '../data/workspace-files';
import {
  inspectLesson,
  reviseProse,
  revise,
  serializeBook,
  type Slot,
  type Lesson,
} from '../data/teaching-paper';
import { activitySchema, graph, readBook, type TeachingActivity } from '../data/teaching';
import { withoutQuestionOutputs } from './word-python-docx';
import { PaperAgent } from './PaperAgent';
import { LessonBlock, MathText } from './LessonBlock';

export type Snapshot = Lesson & { record: WorkspaceRecord };
export async function snapshot(scope: string, record: WorkspaceRecord): Promise<Snapshot> {
  const file = await loadWorkspaceFile(scope, record.id, record.savedAt);
  return { record, ...(await withoutQuestionOutputs(file, readBook(record.activities))) };
}
export async function storeLesson(scope: string, record: WorkspaceRecord, lesson: Lesson) {
  const activities = serializeBook(lesson.book);
  const savedAt = await saveWorkspaceFile(
    scope,
    record.id,
    record.name,
    lesson.file,
    '讲义',
    'doc',
    { expected: record.savedAt, activities },
  );
  return { ...lesson, record: { ...record, savedAt, activities, byteLength: lesson.file.size } };
}
const labels = { scene: 'AI 原创互动', steps: '分步推导', answer: '折叠答案', plot: '函数图像' };
function fresh(kind: Exclude<TeachingActivity['kind'], 'scene'>, prompt = ''): TeachingActivity {
  if (kind === 'plot') return graph(prompt);
  if (kind === 'answer') return { kind, prompt, answer: '', lines: 2, access: 'teacher' };
  return { kind, prompt, steps: [''], initial: 1 };
}
function Fields({
  value: a,
  update,
}: {
  value: TeachingActivity;
  update: (next: TeachingActivity) => void;
}) {
  if (a.kind === 'scene') return null;
  return (
    <>
      <label>
        题干或图注
        <textarea
          rows={2}
          value={a.prompt}
          onChange={(e) => update({ ...a, prompt: e.target.value })}
        />
      </label>
      {a.kind === 'steps' ? (
        <>
          <label>
            推导与说明 · 每行一步
            <textarea
              rows={5}
              placeholder="用 $…$ 包住公式，可在同一行补充条件"
              value={a.steps.join('\n')}
              onChange={(e) => update({ ...a, steps: e.target.value.split('\n') })}
            />
          </label>
          <label>
            开始时显示几步
            <input
              type="number"
              min={1}
              max={a.steps.length}
              value={a.initial}
              onChange={(e) => update({ ...a, initial: +e.target.value })}
            />
          </label>
        </>
      ) : a.kind === 'answer' ? (
        <>
          <label>
            解答
            <textarea
              rows={4}
              value={a.answer}
              onChange={(e) => update({ ...a, answer: e.target.value })}
            />
          </label>
          <div className="wl-fields">
            <label>
              可见范围
              <select
                value={a.access}
                onChange={(e) =>
                  update({ ...a, access: e.target.value === 'self' ? 'self' : 'teacher' })
                }
              >
                <option value="teacher">仅教师可见</option>
                <option value="self">允许学生自查</option>
              </select>
            </label>
            <label>
              作答线
              <input
                type="number"
                min={0}
                max={10}
                value={a.lines}
                onChange={(e) => update({ ...a, lines: +e.target.value })}
              />
            </label>
          </div>
        </>
      ) : (
        <>
          <label>
            函数
            <select
              value={a.fn}
              onChange={(e) =>
                update(
                  graph(a.prompt, {
                    kind: 'plot',
                    fn: e.target.value as typeof a.fn,
                    a: 1,
                    b: 1,
                    c: 0,
                  }),
                )
              }
            >
              <option value="quadratic">Ax² + Bx + C</option>
              <option value="linear">Ax + B</option>
              <option value="sine">A sin(Bx) + C</option>
              <option value="normal">正态密度函数 (μ, σ)</option>
            </select>
          </label>
          <div className="wl-fields">
            {(['a', 'b', 'c', 'min', 'max', 'bottom', 'top', 'point', 'h', 'step'] as const).map(
              (k) =>
                k === 'c' && (a.fn === 'linear' || a.fn === 'normal') ? null : (
                  <label key={k}>
                    {
                      {
                        a: a.fn === 'normal' ? 'μ' : 'A',
                        b: a.fn === 'normal' ? 'σ' : 'B',
                        c: 'C',
                        min: 'x 下限',
                        max: 'x 上限',
                        bottom: 'y 下限',
                        top: 'y 上限',
                        point: '初始 a',
                        h: '初始 h',
                        step: '步长',
                      }[k]
                    }
                    <input
                      type="number"
                      step="any"
                      value={a[k]}
                      onChange={(e) => update({ ...a, [k]: +e.target.value })}
                    />
                  </label>
                ),
            )}
          </div>
        </>
      )}
    </>
  );
}
type Props = {
  scope: string;
  source?: Snapshot;
  selected?: Slot;
  quote?: string;
  incoming?: TeachingActivity;
  dirty?: ReadonlySet<string>;
  close: () => void;
  onSaved?: (next: Snapshot) => void;
};
export default function LessonDialog({
  scope,
  source,
  selected,
  quote,
  incoming,
  dirty,
  close,
  onSaved,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [drafts, setDrafts] = useState<WorkspaceRecord[]>([]);
  const [target, pick] = useState(source?.record.id || '');
  const [name, rename] = useState('课堂讲义');
  const [doc, setDoc] = useState<Lesson>();
  const [info, setInfo] = useState<Awaited<ReturnType<typeof inspectLesson>>>();
  const [slot, choose] = useState<Slot>({ activity: incoming || fresh('steps'), at: 0, count: 0 });
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [done, finish] = useState('');
  const [undo, setUndo] = useState<() => Promise<void>>();
  const record = source?.record || drafts.find((d) => d.id === target);
  const a = slot.activity;
  const [manual, setManual] = useState(false);
  const agent =
    !!source &&
    a.kind !== 'scene' &&
    !incoming &&
    !slot.review &&
    (!slot.id || a.kind !== 'plot' || !!a.motion) &&
    !manual;
  const selection = slot.id
    ? ''
    : slot.source
      ? info?.rows
          .slice(slot.at, slot.at + slot.count)
          .map((r) => r.text)
          .join('\n') || ''
      : quote || '';
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    if (!source)
      void listWorkspaceFiles(scope, true)
        .then((rows) => {
          const docs = rows.filter((d) => d.folder === '讲义' && d.draft && d.kind === 'doc');
          setDrafts(docs);
          pick(docs.find((d) => !dirty?.has(d.id))?.id || '');
        })
        .catch(() => fail('无法读取草稿。'));
    return () => el.close();
  }, [scope, source, dirty]);
  useEffect(() => {
    let live = true;
    setInfo(undefined);
    fail('');
    async function open() {
      const doc =
        source ||
        (record
          ? await snapshot(scope, record)
          : {
              file: new File([await writeParagraphs('')], '课堂讲义.docx', {
                type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              }),
              book: readBook(),
            });
      const info = await inspectLesson(doc);
      if (!live) return;
      setDoc(doc);
      const selection = quote?.trim().split(/\r?\n/).filter(Boolean) || [];
      const matches = selection.length
        ? info.rows.flatMap((r, i) =>
            selection.every((s, j) => info.rows[i + j]?.text === s.trim()) ? [i] : [],
          )
        : [];
      const found = matches.length === 1 ? matches[0] : -1;
      const range =
        found >= 0 && info.rows.slice(found, found + selection.length).every((r) => r.available)
          ? {
              at: found,
              count: selection.length,
              source: '第 ' + (found + 1) + '–' + (found + selection.length) + ' 段',
              activity: { kind: 'steps' as const, prompt: '', steps: selection, initial: 1 },
            }
          : undefined;
      if (range) info.suggestions.push(range);
      setInfo(info);
      const bound = info.slots.find((s) => found >= s.at && found < s.at + s.count);
      const suggested = info.suggestions.find((s) => found >= s.at && found < s.at + s.count);
      choose(
        selected ||
          bound ||
          (!incoming && !quote ? info.slots.find((s) => s.review) : undefined) ||
          suggested ||
          range || {
            activity: incoming || fresh('steps', quote),
            at: found < 0 ? info.rows.length : found + 1,
            count: 0,
          },
      );
    }
    void open().catch(() => {
      if (live) fail('无法读取这份稿件，请重新打开。');
    });
    return () => {
      live = false;
    };
  }, [scope, record, source, selected, quote, incoming]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      fail(e instanceof Error ? e.message : '修改失败，请重试。');
    } finally {
      wait(false);
    }
  }
  async function apply(
    action: 'apply' | 'static' | 'remove',
    proposed = slot,
    plain = false,
    rewrite = false,
  ) {
    if (!doc || !info || dirty?.has(target)) throw Error('请先保存正在编辑的稿件。');
    let result: Lesson;
    if (rewrite) {
      if (slot.id || proposed.activity.kind !== 'steps' || !info.rows[proposed.at - 1]?.prose)
        throw Error('重新选择需要修改的段落。');
      result = await reviseProse(
        doc,
        proposed.at - 1,
        info.rows[proposed.at - 1].text,
        proposed.activity.steps[0],
      );
    } else result = await revise(doc, proposed, action);
    if (plain && !rewrite) {
      const added = result.book.items.at(-1);
      if (!added || proposed.id || action !== 'apply') throw Error('请重新预览。');
      result = await revise(result, { ...added, at: proposed.at }, 'static');
    }
    if (record) {
      const next = await storeLesson(scope, record, result);
      if (onSaved) {
        onSaved(next);
        return;
      }
      setUndo(() => async () => {
        await storeLesson(scope, next.record, doc);
        close();
      });
    } else {
      const file = new File([result.file], wordFilename(name), { type: result.file.type });
      if (
        !(await importWorkspaceFile(scope, file, '讲义', 'doc', [], {
          canManage: true,
          activities: serializeBook(result.book),
        }))
      )
        throw Error('已有相同讲义。');
    }
    finish('已保存到「草稿」 · ' + (record?.name || wordFilename(name)));
  }
  const change = (activity: TeachingActivity) => choose({ ...slot, activity });
  const valid = activitySchema.safeParse(a).success;
  return (
    <dialog
      className="wl-dialog"
      ref={dialog}
      aria-label="课堂互动"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <strong>{incoming ? '插入讲义' : slot.id ? '编辑互动' : '课堂互动'}</strong>
        <button disabled={busy} onClick={close} aria-label="关闭">
          ×
        </button>
      </header>
      {done ? (
        <p>{done}</p>
      ) : (
        <div className="wl-form">
          {!source && (
            <>
              <label>
                草稿
                <select value={target} onChange={(e) => pick(e.target.value)}>
                  <option value="">新建讲义</option>
                  {drafts.map((d) => (
                    <option value={d.id} key={d.id} disabled={dirty?.has(d.id)}>
                      {d.name}
                      {dirty?.has(d.id) ? ' · 请先保存' : ''}
                    </option>
                  ))}
                </select>
              </label>
              {!target && (
                <label>
                  文档名称
                  <input value={name} onChange={(e) => rename(e.target.value)} maxLength={80} />
                </label>
              )}
            </>
          )}
          {info && (
            <>
              {source?.book.report && !incoming && (
                <details className="wl-report">
                  <summary>
                    整讲制作报告 · {source.book.report.outline.length} 个教学单元 ·{' '}
                    {source.book.report.checks.length} 处需核对
                  </summary>
                  {source.book.report.checks.map((text, i) => (
                    <p key={i}>
                      请核对　
                      <MathText text={text} />
                    </p>
                  ))}
                  <ol>
                    {source.book.report.outline.map((text, i) => (
                      <li key={i}>
                        <MathText text={text} />
                      </li>
                    ))}
                  </ol>
                </details>
              )}
              {!incoming && (
                <label>
                  正文中的互动与建议
                  <select
                    value={slot.id || slot.source || ''}
                    onChange={(e) =>
                      choose(
                        [...info.slots, ...info.suggestions].find(
                          (s) => (s.id || s.source) === e.target.value,
                        ) || { at: info.rows.length, count: 0, activity: fresh('steps') },
                      )
                    }
                  >
                    <option value="">新增互动</option>
                    {[...info.slots, ...info.suggestions].map((s) => (
                      <option key={s.id || s.source} value={s.id || s.source}>
                        {s.review
                          ? '待审核 · ' + s.review
                          : s.source
                            ? '建议 · ' + s.source
                            : '第 ' + (s.at + 1) + ' 段'}{' '}
                        · {labels[s.activity.kind]} ·{' '}
                        {s.activity.kind === 'scene'
                          ? s.activity.title
                          : info.rows[s.at].text.slice(0, 35)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {slot.source ? (
                agent ? null : (
                  <div>
                    将替换{slot.source}。
                    <button
                      onClick={() => {
                        setInfo({
                          ...info,
                          suggestions: info.suggestions.filter((s) => s.source !== slot.source),
                        });
                        choose({ at: info.rows.length, count: 0, activity: fresh('steps') });
                      }}
                    >
                      保留静态原文
                    </button>
                  </div>
                )
              ) : (
                !slot.id &&
                record && (
                  <label>
                    插入位置
                    <select
                      value={slot.at}
                      onChange={(e) => choose({ ...slot, at: +e.target.value })}
                    >
                      <option value={0}>正文开头</option>
                      {info.rows.map((r, i) => (
                        <option
                          key={i}
                          disabled={info.slots.some((s) => i >= s.at && i + 1 < s.at + s.count)}
                          value={i + 1}
                        >
                          第 {i + 1} 段后　{r.text.slice(0, 44) || '图表或空段落'}
                        </option>
                      ))}
                    </select>
                  </label>
                )
              )}
              {source &&
                !incoming &&
                !slot.review &&
                a.kind !== 'scene' &&
                !(a.kind === 'plot' && a.motion) &&
                (!slot.id || a.kind !== 'plot') && (
                  <button disabled={busy} onClick={() => setManual(!manual)}>
                    {agent ? '查看原有编辑工具' : '返回讲义助手'}
                  </button>
                )}
              {agent ? (
                <PaperAgent
                  key={JSON.stringify([slot.id, slot.at, slot.source])}
                  scope={scope}
                  slot={slot}
                  selection={selection}
                  prose={
                    !slot.id && slot.count <= 1 && info.rows[slot.at + slot.count - 1]?.prose
                      ? info.rows[slot.at + slot.count - 1].text
                      : undefined
                  }
                  disabled={busy}
                  accept={(next, plain, rewrite) =>
                    void run(() => apply('apply', next, plain, rewrite))
                  }
                />
              ) : (
                <>
                  {!incoming && !slot.id && !slot.source && (
                    <div className="wl-tools">
                      {(['steps', 'answer', 'plot'] as const).map((k) => (
                        <button
                          key={k}
                          aria-pressed={a.kind === k}
                          onClick={() => change(fresh(k, a.prompt))}
                        >
                          {labels[k]}
                        </button>
                      ))}
                    </div>
                  )}
                  {slot.review && (
                    <p>
                      来源为{slot.review}。
                      {a.kind === 'answer'
                        ? '请对照题意、变量和单位。未经确认的解答仅教师可见，还原静态内容只保留题干和作答线。'
                        : a.kind === 'scene' && a.teacherOnly
                          ? '本图来自解答段落，仅在教师阅读与教师导出中显示。'
                          : a.kind === 'plot' || a.kind === 'scene'
                            ? '这是补充演示，原稿内容保留。请先核对演示内容。'
                            : '确认后学生可逐步展开。'}
                    </p>
                  )}
                  {slot.review && a.kind === 'answer' && slot.at > 0 && (
                    <div>
                      前文　
                      <MathText text={info.rows[slot.at - 1].text} />
                    </div>
                  )}
                  {a.kind === 'answer' && a.answer.includes('\n') && (
                    <button
                      onClick={() =>
                        change({
                          kind: 'steps',
                          prompt: a.prompt,
                          steps: a.answer.split('\n').filter(Boolean),
                          initial: 1,
                        })
                      }
                    >
                      转成学生可展开的分步推导
                    </button>
                  )}
                  {!incoming && a.kind === 'steps' && (
                    <button
                      onClick={() =>
                        change({
                          kind: 'answer',
                          prompt: a.prompt,
                          answer: a.steps.join('\n'),
                          lines: 2,
                          access: 'teacher',
                        })
                      }
                    >
                      改为折叠解答
                    </button>
                  )}
                  {a.kind === 'plot' && !slot.review && (
                    <div className="wl-fields">
                      <label>
                        章节编号
                        <input
                          value={a.section || ''}
                          placeholder="选填"
                          maxLength={16}
                          onChange={(e) => change({ ...a, section: e.target.value })}
                        />
                      </label>
                      <label>
                        关联推导
                        <select
                          value={a.proof || ''}
                          onChange={(e) => change({ ...a, proof: e.target.value || undefined })}
                        >
                          <option value="">不关联</option>
                          {info.slots.map(
                            (s) =>
                              s.id &&
                              !s.review &&
                              s.activity.kind === 'steps' && (
                                <option key={s.id} value={s.id}>
                                  第 {s.at + 1} 段 · {s.activity.steps.length} 步 ·{' '}
                                  {(s.activity.prompt || s.activity.steps[0]).slice(0, 28)}
                                </option>
                              ),
                          )}
                        </select>
                      </label>
                    </div>
                  )}
                  {(!slot.review || a.kind !== 'plot') && <Fields value={a} update={change} />}
                  {valid && (
                    <div className="wl-preview">
                      <LessonBlock
                        key={JSON.stringify(a)}
                        activity={a}
                        derivation={
                          a.kind === 'plot'
                            ? info.slots.find((s) => s.id === a.proof && !s.review)?.activity
                            : undefined
                        }
                      />
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        {done ? (
          <>
            {undo && (
              <button disabled={busy} onClick={() => void run(undo)}>
                撤销插入
              </button>
            )}
            <button onClick={close}>完成</button>
          </>
        ) : (
          <>
            {slot.id && (
              <>
                <button disabled={busy} onClick={() => void run(() => apply('static'))}>
                  还原为静态内容
                </button>
                <button disabled={busy} onClick={() => void run(() => apply('remove'))}>
                  删除
                </button>
              </>
            )}
            <button onClick={close} disabled={busy}>
              取消
            </button>
            {!agent && (
              <button
                className="wl-primary"
                disabled={!valid || !info || busy}
                onClick={() => void run(() => apply('apply'))}
              >
                {busy
                  ? '保存中…'
                  : slot.review
                    ? '确认互动'
                    : slot.id
                      ? '保存修改'
                      : slot.source
                        ? '接受并替换'
                        : '插入讲义'}
              </button>
            )}
          </>
        )}
      </footer>
    </dialog>
  );
}
