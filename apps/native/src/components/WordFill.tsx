import { bankPattern, updateField, type BlankTarget } from './word-editor/blank-marks';
import type { BankFields } from './problem-bank/word-fill-bindings';
import { useEffect, useState } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import { CircleCheck, Eraser, Grid2X2Check, TextCursorInput } from 'lucide-react';
import {
  fieldMark,
  fieldPattern,
  withFields,
  type WordField,
  type WordFill,
} from '../../../../lib/word-question';
import { cellGroup, check, singleCellText, type TableTarget } from './word-table';

type Doc = NonNullable<NonNullable<SuperDocInstance['activeEditor']>['doc']>;
const direct = { changeMode: 'direct' } as const;
const block = (nodeId: string) => ({ kind: 'block', nodeType: 'paragraph', nodeId }) as const;
const range = (blockId: string, start: number, end: number) =>
  ({
    kind: 'selection',
    start: { kind: 'text', blockId, offset: start },
    end: { kind: 'text', blockId, offset: end },
  }) as const;

async function paragraph(doc: Doc, id: string) {
  const { node } = await doc.getNode(block(id));
  if (node.kind !== 'paragraph') throw Error('请在正文或单元格文字中设空。');
  return node.paragraph.inlines
    .map((child) => (child.kind === 'run' ? child.run.text : '\uFFFC'))
    .join('');
}

async function replace(
  doc: Doc,
  id: string,
  from: number,
  to: number,
  value: string,
  expectedText?: string,
) {
  const target = range(id, from, to);
  check(
    from === to
      ? await doc.insert({ target, value }, direct)
      : await doc.replace({ target, text: value, expectedText }, direct),
  );
}

function nextField(fields: WordField[], answer = '', bank = false) {
  if (bank && (fields.length >= 32 || answer.length > 1000))
    throw Error('每题最多 32 空，每空答案最多 1000 字。');
  if (fields.length >= 100 || answer.length > 1024)
    throw Error('每题最多 100 空，每空答案最多 1024 字。');
  let id = 1;
  while (fields.some((f) => f.id === String(id))) id++;
  const field = { id: String(id), points: 1, answer };
  fields.push(field);
  return bank ? '{{' + field.id + '}}' : fieldMark(field.id);
}

async function restoreBankCell(doc: Doc, blockId: string, fields: WordField[], field: WordField) {
  if (await paragraph(doc, blockId)) throw Error('请先清空答题格。');
  if (field.answer) await replace(doc, blockId, 0, 0, field.answer);
  fields.splice(fields.indexOf(field), 1);
}

// Replace the selected text with a numbered slot. Private solutions never
// become hidden runs, annotations or field values in the distributed DOCX.
async function markSelection(
  instance: SuperDocInstance,
  doc: Doc,
  fields: WordField[],
  table?: TableTarget,
  bank?: BankFields,
  remove = false,
) {
  if (table) {
    const { cells } = await doc.tables.getCells({ nodeId: table.id });
    for (const ref of table.cells) {
      const cell = cells.find(
        (c) =>
          c.nodeId === ref.nodeId ||
          (c.rowIndex === ref.rowIndex && c.columnIndex === ref.columnIndex),
      );
      const id = cell?.firstParagraphNodeId;
      if (!id) throw Error('无法定位单元格。');
      const key = bank?.cells?.get(id);
      if (bank && !key) throw Error('请选择表格中的数据格。');
      const existing = fields.find((f) => f.id === key);
      if (key && !!existing !== remove) continue;
      const text = await paragraph(doc, id);
      if (
        text.includes('\uFFFC') ||
        (await singleCellText(doc, { ...table, cells: [ref] }, true)) !== text
      )
        throw Error('请选择只含文字或数字的单元格。');
      if (key) {
        if (existing) {
          await restoreBankCell(doc, id, fields, existing);
        } else {
          if (fields.length >= 160) throw Error('每题最多 160 个答题格。');
          if (text)
            check(
              await doc.delete({ target: range(id, 0, text.length), behavior: 'exact' }, direct),
            );
          fields.push({ id: key, points: 1, answer: text });
        }
        continue;
      }
      if (text.match(fieldPattern)) continue;
      await replace(doc, id, 0, text.length, nextField(fields, text), text);
    }
    return;
  }
  const t = instance.ui.selection.getSnapshot().selectionTarget;
  if (t?.start.kind !== 'text' || t.end.kind !== 'text' || t.start.blockId !== t.end.blockId)
    throw Error('请在同一段内设空。');
  const id = t.start.blockId;
  const from = Math.min(t.start.offset, t.end.offset),
    to = Math.max(t.start.offset, t.end.offset);
  const text = await paragraph(doc, id);
  if (
    [...text.matchAll(bank ? bankPattern : fieldPattern)].some(
      (m) => from < m.index + m[0].length && to > m.index,
    )
  )
    throw Error('选区包含已有空位。');
  if (to > text.length || text.slice(from, to).includes('\uFFFC'))
    throw Error('请在普通文本处设空。');
  const mark = nextField(fields, text.slice(from, to), !!bank);
  await replace(doc, id, from, to, mark, text.slice(from, to));
  instance.ui.selection.apply(range(id, from + mark.length, from + mark.length));
}

export async function createFill(
  instance: SuperDocInstance,
  kind: WordFill['kind'],
  existingEnds: ReadonlySet<string | undefined>,
  selectedTable?: TableTarget,
) {
  const doc = instance.activeEditor!.doc!;
  const snap = instance.ui.selection.getSnapshot();
  const point = snap.selectionTarget?.start;
  const id = point?.kind === 'text' ? point.blockId : undefined;
  const table = kind === 'table' ? selectedTable : undefined;
  const convert = kind === 'fill' && !selectedTable && id && !snap.empty;
  const fields: WordField[] = [];
  const prompt = '请输入题干';
  const { question: q, boundary } = await cellGroup(doc, async () => {
    let stem: string;
    let boundary: string | undefined;
    if (convert) {
      stem = id!;
      await markSelection(instance, doc, fields);
      // The first body paragraph after a question can itself be converted.
      // Keep the preceding question's exclusive end separate from the new stem.
      if (existingEnds.has(stem)) {
        const end = await doc.create.paragraph(
          { at: { kind: 'before', target: block(stem) } },
          direct,
        );
        if (!end.success) throw Error('无法分隔前一道题。');
        boundary = end.paragraph.nodeId;
      }
    } else {
      const result = await doc.create.paragraph(
        {
          at: table
            ? { kind: 'before', target: { kind: 'block', nodeType: 'table', nodeId: table.id } }
            : id
              ? { kind: 'after', target: block(id) }
              : { kind: 'documentEnd' },
          text: prompt + (kind === 'fill' ? ' ' + nextField(fields) : ''),
        },
        direct,
      );
      if (!result.success) throw Error('请先点击正文段落。');
      stem = result.paragraph.nodeId;
      await doc.format.paragraph.setSpacing(
        { target: block(stem), line: 420, lineRule: 'atLeast', before: 960, after: 200 },
        direct,
      );
      check(
        await doc.format.paragraph.setIndentation(
          { target: block(stem), left: 210, right: 210 },
          direct,
        ),
      );
    }
    let tableId = table?.id;
    if (table) await markSelection(instance, doc, fields, table);
    if (kind === 'table' && !table) {
      const rows = 3;
      const made = await doc.create.table(
        { at: { kind: 'after', target: block(stem) }, rows, columns: 2 },
        direct,
      );
      if (!made.success || !made.table) throw Error('表格创建失败。');
      tableId = made.table.nodeId;
      // Reserve the same space as the reader's answer control in the DOCX.
      // Only style a new template. Converted tables keep their Word formatting.
      check(
        await doc.tables.setLayout(
          { nodeId: tableId, alignment: 'center', preferredWidthType: 'pct', preferredWidth: 4775 },
          direct,
        ),
      );
      const edges = ['top', 'bottom', 'left', 'right', 'insideH', 'insideV'] as const;
      for (const edge of edges)
        check(
          await doc.tables.setBorder(
            { nodeId: tableId, edge, lineStyle: 'single', lineWeightPt: 0.75, color: 'A6AFBD' },
            direct,
          ),
        );
      for (let rowIndex = 0; rowIndex < rows; rowIndex++) {
        check(
          await doc.tables.setRowHeight(
            { nodeId: tableId, rowIndex, heightPt: 27, rule: 'atLeast' },
            direct,
          ),
        );
      }
      const { cells } = await doc.tables.getCells({ nodeId: tableId });
      for (const cell of cells) {
        const text =
          cell.rowIndex === 0
            ? cell.columnIndex
              ? '结果'
              : '项目'
            : cell.columnIndex
              ? nextField(fields)
              : String(cell.rowIndex);
        check(await doc.tables.setCellText({ nodeId: cell.nodeId, text }, direct));
        if (cell.rowIndex === 0)
          check(await doc.tables.setShading({ nodeId: cell.nodeId, color: 'E9ECF7' }, direct));
        check(
          await doc.tables.setCellProperties(
            { nodeId: cell.nodeId, verticalAlign: 'center' },
            direct,
          ),
        );
      }
    }
    const tail = await doc.create.paragraph(
      {
        at: {
          kind: 'after',
          target: tableId ? { kind: 'block', nodeType: 'table', nodeId: tableId } : block(stem),
        },
      },
      direct,
    );
    if (!tail.success) throw Error('无法创建题目边界。');
    return {
      question: { kind, stem, after: tail.paragraph.nodeId, fields, points: fields.length },
      boundary,
    };
  });
  instance.ui.selection.apply(range(q.stem, 0, convert ? 0 : prompt.length));
  instance.focus({ restoreSelection: true });
  return { question: q, boundary };
}

export function FillTools({
  inline,
  bank,
  instance,
  q,
  table,
  update,
  notice,
  extra,
}: {
  instance: SuperDocInstance;
  inline?: BlankTarget;
  bank?: BankFields;
  q: WordFill;
  table?: TableTarget;
  update: (q: WordFill) => void;
  notice: (s: string) => void;
  extra: React.ReactNode;
}) {
  const [caretField, setCaretField] = useState<string>();
  const [detail, show] = useState(false);
  const [busy, wait] = useState(false);
  // Inline inputs take precedence over SuperDoc's retained document selection.
  const target = inline?.field ?? caretField;
  const current = q.fields.find((f) => f.id === target);
  const locked = !!(current && bank?.checks.has(current.id));
  const single = table?.cells.length === 1;
  const immutable = busy || bank?.fixedLayout;
  const grid = q.kind === 'table' || (!bank && !!table);
  useEffect(() => {
    if (inline) {
      setCaretField(undefined);
      return;
    }
    let rev = 0;
    function read() {
      const seq = ++rev;
      const snap = instance.ui.selection.getSnapshot();
      const p = snap.selectionTarget?.start;
      if (bank?.cells) {
        setCaretField(p?.kind === 'text' ? bank.cells.get(p.blockId) : undefined);
        return;
      }
      const doc = instance.activeEditor?.doc;
      if (!doc || p?.kind !== 'text' || (!snap.empty && p.blockId === q.stem && p.offset === 0)) {
        setCaretField(undefined);
        return;
      }
      void paragraph(doc, p.blockId)
        .then((text) => {
          const hit = [...text.matchAll(bank ? bankPattern : fieldPattern)].find(
            (m) => p.offset >= m.index && p.offset <= m.index + m[0].length,
          );
          if (seq === rev) setCaretField(hit?.[1]);
        })
        .catch(() => {
          if (seq === rev) setCaretField(undefined);
        });
    }
    // Table creation moves the caret through each cell before selecting the stem.
    // Only follow the final caret, not the intermediate formatting transactions.
    let frame = 0;
    function schedule() {
      rev++;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    }
    schedule();
    const stop = instance.ui.selection.observe(schedule);
    return () => {
      rev++;
      cancelAnimationFrame(frame);
      stop();
    };
  }, [instance, q.stem, bank, inline]);
  function change(patch: Partial<WordField>) {
    if (current) update(updateField(q, current, patch));
  }
  async function edit(remove = false) {
    const doc = instance.activeEditor?.doc;
    if (!doc || busy) return;
    wait(true);
    try {
      const fields = q.fields.slice();
      await cellGroup(doc, async () => {
        if (bank?.cells) {
          if (inline) {
            // An overlay input owns focus, so Word's last selected cell can be unrelated.
            if (!remove || !current || bank.cells.get(inline.blockId) !== current.id)
              throw Error('请先点击要取消的答题格。');
            await restoreBankCell(doc, inline.blockId, fields, current);
          } else {
            if (!table) throw Error('请选中要设置的单元格。');
            await markSelection(instance, doc, fields, table, bank, remove);
          }
          const order = new Map(Array.from(bank.cells.values(), (id, index) => [id, index]));
          fields.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
        } else if (remove) {
          const point = instance.ui.selection.getSnapshot().selectionTarget?.start;
          const blockId = inline?.blockId ?? (point?.kind === 'text' ? point.blockId : undefined);
          if (!blockId || !current) throw Error('请点击要取消的空位。');
          const mark = bank ? '{{' + current.id + '}}' : fieldMark(current.id);
          const offset = (await paragraph(doc, blockId)).indexOf(mark);
          if (offset < 0) throw Error('请先点击文档中的对应空位。');
          await replace(doc, blockId, offset, offset + mark.length, current.answer || '____', mark);
          fields.splice(fields.indexOf(current), 1);
        } else await markSelection(instance, doc, fields, bank ? undefined : table, bank);
      });
      update(withFields(q, fields));
      instance.focus({ restoreSelection: true, preventScroll: true });
    } catch (e) {
      notice(e instanceof Error ? e.message : '设空失败，请重新选择。');
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="wr-commands">
        <div className="wr-stack wc-properties">
          <label className="wr-row">
            {bank?.fixedPoints ? (
              bank.cells ? (
                '按行计分'
              ) : (
                '按空计分'
              )
            ) : (
              <>
                分值
                <input
                  aria-label="每空分值"
                  type="number"
                  min={bank ? 0.001 : 1}
                  step={bank ? 'any' : 1}
                  max={1000}
                  disabled={!current}
                  key={current?.id}
                  defaultValue={current?.points ?? ''}
                  onChange={(e) => {
                    if (e.target.validity.valid && e.target.value)
                      change({ points: +e.target.value });
                  }}
                  onBlur={(e) => {
                    e.target.value = String(current?.points ?? '');
                  }}
                />
              </>
            )}
          </label>
        </div>
        <button
          type="button"
          aria-pressed={detail && !!current}
          disabled={!current}
          onClick={() => show(!detail)}
        >
          <i>
            <CircleCheck className="wib-icon" />
          </i>
          设置答案
        </button>
      </div>
      {detail && current && (
        <div className="wr-commands">
          <div className="wr-stack wf-key" key={current.id}>
            <input
              aria-label="其他答案"
              placeholder="其他答案，用 | 分隔"
              defaultValue={current.aliases?.join('|') ?? ''}
              onChange={(e) =>
                change({
                  aliases: e.target.value
                    .split('|')
                    .filter(Boolean)
                    .slice(0, bank ? 15 : 12),
                })
              }
            />
            <input
              aria-label="数值误差"
              disabled={locked}
              type="number"
              min={0}
              step="any"
              placeholder="数值误差（可选）"
              defaultValue={current.tolerance ?? ''}
              onChange={(e) => {
                if (e.target.validity.valid)
                  change({ tolerance: e.target.value === '' ? undefined : +e.target.value });
              }}
            />
          </div>
        </div>
      )}
      <div className="wr-commands">
        <button
          type="button"
          disabled={
            immutable ||
            !!inline ||
            (!!bank?.cells && (!table || (single && (!target || !!current))))
          }
          onClick={() => void edit()}
          title={grid ? '将选中的单元格设为答题格' : '选中文字设为填空，或在光标处插入空位'}
        >
          <i>
            {grid ? (
              <Grid2X2Check className="wib-icon" />
            ) : (
              <TextCursorInput className="wib-icon" />
            )}
          </i>
          {grid ? '答题格' : '设为填空'}
        </button>
        <button
          type="button"
          disabled={
            immutable ||
            (inline
              ? current?.id !== inline.field
              : bank?.cells
                ? !table || (single && !current)
                : !current)
          }
          title="点击文档中的空位后，将该空还原为普通文本"
          onClick={() => void edit(true)}
        >
          <i>
            <Eraser className="wib-icon" />
          </i>
          取消填空
        </button>
      </div>
      {extra}
    </>
  );
}
