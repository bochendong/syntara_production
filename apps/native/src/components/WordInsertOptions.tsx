import { useState, useEffect, useRef, type RefObject } from 'react';
import { X } from 'lucide-react';
import type { SuperDocInstance } from '@superdoc/react';
import { insertionPoint } from './word-insert';
import { selectionLocked } from './word-context';
import {
  addCover,
  readPart,
  writePart,
  sectionAt,
  slot,
  ensure,
  type WordDoc,
  type Part,
  type Design,
} from './word-page-tools';

export type Option =
  | { type: Part; design?: Design; remove?: boolean }
  | { type: 'number'; format?: boolean; remove?: boolean }
  | { type: 'cover' | 'mark' | 'ref' | 'symbols' };
const names = {
  header: '页眉',
  footer: '页脚',
  number: '页码',
  mark: '书签',
  ref: '交叉引用',
  cover: '封面',
  symbols: '符号',
};
const formats = {
  decimal: '1, 2, 3, …',
  lowerRoman: 'i, ii, iii, …',
  upperRoman: 'I, II, III, …',
  lowerLetter: 'a, b, c, …',
  upperLetter: 'A, B, C, …',
  numberInDash: '– 1 –, – 2 –, …',
  hebrew1: 'א, ב, ג',
  hebrew2: 'א׳, ב׳, ג׳',
};
const sets = {
  数学符号: '±×÷−∓∙⋅√∛∑∏∫∬∮∞∂∇∆≈≃≡≠≤≥≪≫∝∴∵∠⊥∥°′″∈∉∩∪⊆⊂⊃∅∀∃∧∨¬ℕℤℝℂ',
  希腊字母: 'αβγδεζηθικλμνξοπρστυφχψωΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ',
  箭头: '←↑→↓↔↕↖↗↘↙⇐⇑⇒⇓⇔⇕↦↩↪⟶⟹',
  常用符号: '©®™℃℉‰€£¥§¶※•…—「」『』【】①②③④⑤⑥⑦⑧⑨⑩✓✗★☆○●□■△▲',
};
const direct = { changeMode: 'direct' } as const;
type Snapshot = ReturnType<SuperDocInstance['ui']['selection']['getSnapshot']>;
async function prepare(
  doc: WordDoc,
  option: Option,
  snapshot: Snapshot,
  protectedIds?: Set<string>,
) {
  const p = insertionPoint(snapshot.selectionTarget)?.end;
  if (option.type === 'symbols' || option.type === 'cover') return { kind: option.type } as const;
  if (option.type === 'mark' || option.type === 'ref') {
    if (selectionLocked(snapshot.selectionTarget, protectedIds))
      throw new Error('题面只读，请在下方作答。');
    if (
      p?.kind === 'text' &&
      option.type === 'mark' &&
      !snapshot.empty &&
      snapshot.selectionTarget?.start.kind === 'text' &&
      snapshot.selectionTarget.start.blockId !== p?.blockId
    )
      throw new Error('请在同一段落内选取书签文字。');
    if (p?.kind !== 'text' || protectedIds?.has(p.blockId))
      throw new Error('请先在正文中放置光标。');
    const { items } = await doc.bookmarks.list({ in: { kind: 'story', storyType: 'body' } });
    const start = snapshot.selectionTarget?.start;
    const offset =
      option.type === 'mark' && start?.kind === 'text' && start.blockId === p.blockId
        ? start.offset
        : p.offset;
    const segment = {
      blockId: p.blockId,
      range: { start: Math.min(offset, p.offset), end: Math.max(offset, p.offset) },
    };
    return { kind: option.type, items, segment } as const;
  }
  const section = await sectionAt(doc, p?.kind === 'text' ? p : undefined);
  if (option.type === 'number') {
    const info = await doc.headerFooters.pageNumbers.get({ section: section.address });
    return { kind: option.type, info, section } as const;
  }
  const prior = await readPart(doc, section, option.type);
  return { kind: option.type, prior, section } as const;
}

export default function WordInsertOptions({
  instance,
  doc,
  option,
  promptBlocks,
  symbol,
  changed,
  close,
}: {
  instance: SuperDocInstance;
  doc: WordDoc;
  option: Option;
  promptBlocks?: RefObject<Set<string>>;
  symbol: (s: string) => void;
  changed: () => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [snapshot] = useState(() => instance.ui.selection.getSnapshot());
  const [data, setData] = useState<Awaited<ReturnType<typeof prepare>>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [group, setGroup] = useState<keyof typeof sets>('数学符号');
  const [glyph, setGlyph] = useState('±');
  const [mark, setMark] = useState('');
  const [action, setAction] = useState('content');
  const [mode, setMode] = useState<Design>();
  const remove = 'remove' in option && option.remove;
  const format = option.type === 'number' && option.format;
  const title =
    (remove ? '删除' : format ? '设置' : '') + names[option.type] + (format ? '格式' : '');
  useEffect(() => {
    const node = dialog.current!;
    let active = true;
    node.showModal();
    void prepare(doc, option, snapshot, promptBlocks?.current).then(
      (result) => {
        if (!active) return;
        setData(result);
        if (result.kind === 'ref') setMark(result.items[0]?.name ?? '');
        requestAnimationFrame(() => node.querySelector<HTMLElement>('input,select')?.focus());
      },
      (e) => {
        if (active) setError(e instanceof Error ? e.message : '暂时无法读取文档。');
      },
    );
    return () => {
      active = false;
      node.close();
    };
  }, [doc, option, promptBlocks, snapshot]);
  const part = data && (data.kind === 'header' || data.kind === 'footer') ? data : null;
  const design =
    mode ?? ('design' in option ? option.design : undefined) ?? part?.prior?.design ?? 'blank';
  const label = ['左侧文字', '中间文字', '右侧文字'];
  const noItem =
    remove && ((part && !part.prior) || (data?.kind === 'number' && !data.info.placements.length));
  async function submit(form: HTMLFormElement) {
    if (!data || busy) return;
    const fields = new FormData(form);
    const text = (key: string) => String(fields.get(key) ?? '').trim();
    setBusy(true);
    setError('');
    try {
      if (data.kind === 'symbols') {
        symbol(glyph);
        close();
        return;
      }
      if (data.kind === 'cover') {
        if (!text('title') || promptBlocks) throw new Error('请输入封面标题。');
        await addCover(doc, text('title'), text('subtitle'));
      } else if (data.kind === 'number') {
        const section = data.section.address;
        const format = text('format') as keyof typeof formats;
        const start = text('start') ? Number(text('start')) : null;
        if (remove) ensure(await doc.headerFooters.pageNumbers.remove({ section }, direct));
        else if (option.type === 'number' && option.format)
          ensure(await doc.sections.setPageNumbering({ target: section, format, start }, direct));
        else
          ensure(
            await doc.headerFooters.pageNumbers.set(
              {
                section,
                kind: text('position') as Part,
                alignment: text('align') as 'left' | 'center' | 'right',
                showOnFirstPage: fields.has('first'),
                format,
                start,
              },
              direct,
            ),
          );
      } else if (part) {
        if (remove) {
          const target = slot(part.section, part.kind);
          if (part.section.index > 0) {
            // Clearing a reference in a later section would silently restore
            // the previous section's header. Use an independent empty part.
            const empty = await doc.headerFooters.parts.create({ kind: part.kind }, direct);
            if (!empty.success) throw new Error('无法清空当前节。');
            ensure(await doc.headerFooters.refs.set({ target, refId: empty.refId }, direct));
          } else ensure(await doc.headerFooters.refs.clear({ target }, direct));
        } else {
          const values = label.map((_, i) => text('part' + i));
          if (!values.some(Boolean)) throw new Error('请输入文字。');
          await writePart(doc, part.section, part.kind, design, values, part.prior);
        }
      } else if (data.kind === 'mark' || data.kind === 'ref') {
        const name = mark.trim();
        const segment = data.segment;
        if (promptBlocks?.current.has(segment.blockId)) throw new Error('不能修改题目。');
        const at = { kind: 'text' as const, segments: [segment] as [typeof segment] };
        if (data.kind === 'mark') {
          if (!/^[\p{L}_][\p{L}\p{M}\p{Nd}_]*$/u.test(name) || name.length > 40)
            throw new Error('请以字母、汉字或下划线开头，名称不能包含空格。');
          if (data.items.some((b) => b.name === name)) throw new Error('书签名已存在。');
          ensure(await doc.bookmarks.insert({ at, name }, direct));
          if (snapshot.selectionTarget) instance.ui.selection.apply(snapshot.selectionTarget);
        } else if (action === 'link') {
          ensure(
            await doc.hyperlinks.insert(
              {
                target: { kind: 'text', ...segment },
                link: { destination: { anchor: name } },
                text: name,
              },
              direct,
            ),
          );
        } else
          ensure(
            await doc.crossRefs.insert(
              {
                at,
                target: { kind: 'bookmark', name },
                display: action === 'pageNumber' ? 'pageNumber' : 'content',
              },
              direct,
            ),
          );
      }
      changed();
      close();
    } catch (e) {
      setError(
        e instanceof Error && /[\u4e00-\u9fa5]/.test(e.message)
          ? e.message
          : '无法应用更改，请检查选区或文档内容。',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      className="word-insert wib-dialog"
      ref={dialog}
      aria-label={title}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <header>
          <h3>{title}</h3>
          <button type="button" aria-label="关闭" disabled={busy} onClick={close}>
            <X size={16} />
          </button>
        </header>
        <fieldset disabled={busy}>
          {!data && !error && '正在读取文档…'}
          {remove && data && (
            <p>
              {noItem
                ? '当前节没有可删除的' + names[option.type] + '。'
                : '确定删除当前节的' + names[option.type] + (part ? '及其中的内容' : '') + '？'}
            </p>
          )}
          {data?.kind === 'cover' && (
            <>
              <label>
                标题
                <input required name="title" maxLength={120} placeholder="文档标题" />
              </label>
              <label>
                副标题
                <input name="subtitle" maxLength={180} placeholder="课程、作者或日期（可选）" />
              </label>
            </>
          )}
          {part && !remove && (
            <>
              <label>
                样式
                <select value={design} onChange={(e) => setMode(e.target.value as Design)}>
                  <option value="blank">空白</option>
                  <option value="columns">空白（三栏）</option>
                  <option value="title">标题</option>
                </select>
              </label>
              {label.slice(0, design === 'columns' ? 3 : 1).map((name, i) => (
                <label key={i}>
                  {design === 'columns' ? name : '文字'}
                  <input
                    name={'part' + i}
                    maxLength={250}
                    defaultValue={part.prior?.text.split('\t')[i] ?? ''}
                    placeholder="在此处键入"
                  />
                </label>
              ))}
              {part.prior?.prepend && <small>将另起一行，保留现有内容。</small>}
            </>
          )}
          {data?.kind === 'number' && !remove && (
            <>
              {!format && (
                <>
                  <label>
                    位置
                    <select
                      name="position"
                      defaultValue={data.info.placements[0]?.kind ?? 'footer'}
                    >
                      <option value="header">页面顶端（页眉）</option>
                      <option value="footer">页面底端（页脚）</option>
                    </select>
                  </label>
                  <label>
                    对齐方式
                    <select
                      name="align"
                      defaultValue={data.info.placements[0]?.alignment ?? 'right'}
                    >
                      <option value="left">左侧</option>
                      <option value="center">居中</option>
                      <option value="right">右侧</option>
                    </select>
                  </label>
                  <label className="wib-check">
                    <input
                      type="checkbox"
                      name="first"
                      defaultChecked={data.info.showOnFirstPage}
                    />
                    首页显示页码
                  </label>
                </>
              )}
              <label>
                编号格式
                <select name="format" defaultValue={data.info.format}>
                  {Object.entries(formats).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                起始页码
                <input
                  name="start"
                  type="number"
                  min={0}
                  max={32767}
                  defaultValue={data.info.start ?? ''}
                  placeholder="续前节"
                />
              </label>
            </>
          )}
          {data?.kind === 'mark' && (
            <>
              <label>
                书签名
                <input
                  required
                  value={mark}
                  maxLength={40}
                  onChange={(e) => setMark(e.target.value)}
                />
              </label>
              {data.items.length > 0 && (
                <small>已有书签　{data.items.map((item) => item.name).join('、')}</small>
              )}
            </>
          )}
          {data?.kind === 'ref' &&
            (data.items.length ? (
              <>
                <label>
                  引用书签
                  <select value={mark} onChange={(e) => setMark(e.target.value)}>
                    {data.items.map((item) => (
                      <option key={item.name}>{item.name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  引用内容
                  <select value={action} onChange={(e) => setAction(e.target.value)}>
                    <option value="content">书签文字</option>
                    <option value="pageNumber">页码</option>
                    <option value="link">指向书签的链接</option>
                  </select>
                </label>
              </>
            ) : (
              <p>请先选中文字，再通过“链接 → 书签”添加书签。</p>
            ))}
          {data?.kind === 'symbols' && (
            <>
              <label>
                子集
                <select
                  value={group}
                  onChange={(e) => {
                    const v = e.target.value as keyof typeof sets;
                    setGroup(v);
                    setGlyph(sets[v][0]);
                  }}
                >
                  {Object.keys(sets).map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              <div className="wib-symbols">
                {Array.from(sets[group]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={glyph === c}
                    onClick={() => setGlyph(c)}
                    onDoubleClick={() => {
                      symbol(c);
                      close();
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </>
          )}
          {error && <span role="alert">{error}</span>}
        </fieldset>
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            取消
          </button>
          <button
            type="submit"
            className="word-primary"
            disabled={
              busy ||
              !data ||
              !!noItem ||
              ((data.kind === 'ref' || data.kind === 'mark') && !mark.trim())
            }
          >
            {remove
              ? '删除'
              : option.type === 'mark'
                ? '添加'
                : option.type === 'symbols' || option.type === 'ref' || option.type === 'cover'
                  ? '插入'
                  : '确定'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
