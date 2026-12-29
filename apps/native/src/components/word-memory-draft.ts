import {
  memoryFramesSchema,
  memoryScopeError,
  type MemoryDiagramCell,
  type MemoryPosition,
  type ProblemMemoryDiagram,
} from '../../../../lib/problem-bank/memory-diagram';
import { withFields, type WordField, type WordFill } from '../../../../lib/word-question';

export type MemorySlot = { text: string; blank: boolean; field?: WordField };
function placement({ position }: { position?: MemoryPosition }): { position?: MemoryPosition } {
  return position ? { position: { x: position.x, y: position.y } } : {};
}

export function memoryDraft(q: WordFill, diagram: ProblemMemoryDiagram) {
  function slot(cell: MemoryDiagramCell): MemorySlot {
    if (typeof cell === 'string') return { text: cell, blank: false };
    const field = q.fields.find((f) => f.id === cell.blankId);
    return { text: field?.answer ?? '', blank: true, field };
  }
  return {
    ...(diagram.frames ? { frames: [...diagram.frames] } : {}),
    variables: diagram.variables.map((v) => ({
      name: v.name,
      ...(v.frame !== undefined ? { frame: v.frame } : {}),
      reference: slot(v.reference),
      ...placement(v),
    })),
    objects: diagram.objects.map((o) => ({
      id: slot(o.id),
      pythonType: slot(o.pythonType),
      value: Array.isArray(o.value) ? o.value.map(slot) : slot(o.value),
      ...placement(o),
    })),
    listCount: diagram.listCount === undefined ? undefined : slot(diagram.listCount),
  };
}
export type MemoryDraft = ReturnType<typeof memoryDraft>;

// Retain IDs and any extra grading rules on unchanged fields. Reusing a
// deleted ID for a new cell could attach an old draft to another answer.
export function applyMemoryDraft(q: WordFill, draft: MemoryDraft): WordFill {
  const frames = memoryFramesSchema.safeParse(draft.frames);
  if (!frames.success) throw Error('请保留 1 至 20 个栈帧，每个栈帧名称为 1 至 64 个字符。');
  const scopeError = memoryScopeError(draft);
  if (scopeError) throw Error(scopeError);
  const ids = new Set<string>();
  const used = new Set(q.fields.map((f) => f.id));
  const fields: WordField[] = [];
  function cell(s: MemorySlot): MemoryDiagramCell {
    const answer = s.text.trim();
    if (!s.blank) {
      if (!answer || answer.length > 160) throw Error('请补全已知内容，每格不超过 160 个字符。');
      return answer;
    }
    let id = s.field?.id;
    if (!id) {
      let n = 1;
      while (used.has(String(n))) n++;
      id = String(n);
      used.add(id);
    }
    const old = q.fields.find((f) => f.id === id);
    fields.push(
      old && (old.answer ?? '') === answer
        ? old
        : { id, points: old?.points ?? q.fields[0]?.points ?? 1, answer: answer || undefined },
    );
    return { blankId: id };
  }
  for (const { id } of draft.objects) {
    const key = id.text.trim().toLowerCase();
    if (!key) throw Error('请填写每个对象的 ID。');
    if (ids.has(key)) throw Error('对象 ID 不能重复。');
    ids.add(key);
  }
  function ref(s: MemorySlot) {
    const key = s.text.trim().toLowerCase();
    if (key && !ids.has(key)) throw Error('找不到对象 ' + s.text + '，请检查引用。');
    return cell(s);
  }
  const memoryDiagram: ProblemMemoryDiagram = {
    ...(frames.data ? { frames: frames.data } : {}),
    variables: draft.variables.map((v) => ({
      name: v.name.trim(),
      ...(v.frame !== undefined ? { frame: v.frame } : {}),
      reference: ref(v.reference),
      ...placement(v),
    })),
    objects: draft.objects.map((o) => ({
      id: cell(o.id),
      pythonType: cell(o.pythonType),
      value: Array.isArray(o.value) ? o.value.map(ref) : cell(o.value),
      ...placement(o),
    })),
    ...(draft.listCount ? { listCount: cell(draft.listCount) } : {}),
  };
  if (!fields.length || fields.length > 100) throw Error('请保留 1 至 100 个作答空格。');
  return withFields({ ...q, memoryDiagram }, fields);
}
