import { z } from 'zod';
import type { MemoryDiagramCell, ProblemMemoryDiagram } from './memory-diagram';
import type { WordFill } from '../word-question';

// Only submit the student's bindings and values. Canvas geometry, field
// markers, grading rules and the teacher's identifiers never travel here.
const text = z.string().max(1024);
export const memorySubmissionSchema = z
  .object({
    frames: z.array(z.string().max(64)).min(1).max(20),
    variables: z
      .array(
        z
          .object({
            name: z.string().max(64),
            frame: z.number().int().min(0).max(19),
            reference: text,
          })
          .strict(),
      )
      .max(24),
    objects: z
      .array(
        z
          .object({ id: text, pythonType: text, value: z.union([text, z.array(text).max(24)]) })
          .strict(),
      )
      .max(32),
    listCount: text.optional(),
  })
  .strict();
export type MemorySubmission = z.infer<typeof memorySubmissionSchema>;

export function memorySubmission(
  diagram: ProblemMemoryDiagram,
  values: Record<string, string>,
): MemorySubmission {
  const read = (cell: MemoryDiagramCell) =>
    typeof cell === 'string' ? cell : (values[cell.blankId] ?? '');
  return {
    frames: diagram.frames ?? ['__main__'],
    variables: diagram.variables.map(({ frame, name, reference }) => ({
      frame: frame ?? 0,
      name,
      reference: read(reference),
    })),
    objects: diagram.objects.map(({ id, pythonType, value }) => ({
      id: read(id),
      pythonType: read(pythonType),
      value: Array.isArray(value) ? value.map(read) : read(value),
    })),
    ...(diagram.listCount !== undefined && { listCount: read(diagram.listCount) }),
  };
}

const key = (id: string) => id.trim().toLowerCase();
const binding = (frame: number, name: string) => frame + ' ' + name.trim();
type Pair = { expected: string; actual: string; path: string };
type ObjectRow = MemorySubmission['objects'][number];
type Mapping = Map<string, string>;

// A variable is anchored by its stack depth and spelling. Following both
// directions of the ID mapping distinguishes aliases from equal copies.
// An already mapped pair also terminates a cycle, including x[0] = x.
export function compareMemory(
  diagram: ProblemMemoryDiagram,
  expected: MemorySubmission,
  actual: MemorySubmission,
  matches: (cell: MemoryDiagramCell, actual: string) => boolean,
): string | undefined {
  if (actual.frames.length !== expected.frames.length)
    return '调用栈的层数不对，请检查函数是否已经返回。';
  for (const [i, name] of actual.frames.entries()) {
    if (name.trim() !== expected.frames[i].trim())
      return '从底部数第 ' + (i + 1) + ' 个栈帧的函数名或顺序不对。';
  }
  const variables = new Map<string, string>();
  for (const v of actual.variables) {
    if (v.frame >= actual.frames.length || !v.name.trim()) return '请检查变量名及其所在的栈帧。';
    const k = binding(v.frame, v.name);
    if (variables.has(k)) return '同一栈帧内变量 ' + v.name + ' 重复。';
    variables.set(k, key(v.reference));
  }
  const roots: Pair[] = [];
  for (const v of expected.variables) {
    const k = binding(v.frame, v.name);
    const path = actual.frames[v.frame] + ' 中的 ' + v.name;
    if (!variables.has(k)) return '缺少 ' + path + '，请检查作用域。';
    roots.push({ expected: key(v.reference), actual: variables.get(k)!, path });
    variables.delete(k);
  }
  if (variables.size) return '有多余的变量，请检查每个栈帧。';
  const objects = new Map<string, ObjectRow>();
  for (const o of actual.objects) {
    if (!key(o.id)) return '存在没有 ID 的对象。';
    if (objects.has(key(o.id))) return '对象 ID ' + o.id + ' 重复。';
    objects.set(key(o.id), o);
  }
  const target = new Map(expected.objects.map((o, i) => [key(o.id), { o, i }]));
  function propagate(pairs: Pair[], map: Mapping) {
    const reverse = new Map([...map].map(([a, b]) => [b, a]));
    for (const { expected: a, actual: b, path } of pairs) {
      const student = objects.get(b);
      if (!student) return path + ' 的引用为空或对象不存在。';
      if (map.has(a)) {
        if (map.get(a) !== b) return path + ' 应与之前的引用指向同一对象，不能用副本替代。';
        continue;
      }
      if (reverse.has(b)) return path + ' 错误地共用了同一个对象。';
      const item = target.get(a);
      if (!item) return '题图中的引用无效，请联系老师。';
      const { o, i } = item;
      const cells = diagram.objects[i];
      if (!matches(cells.pythonType, student.pythonType)) return path + ' 指向的对象类型不对。';
      map.set(a, b);
      reverse.set(b, a);
      if (Array.isArray(o.value)) {
        if (!Array.isArray(student.value) || o.value.length !== student.value.length)
          return path + ' 的元素数量不对。';
        if (o.pythonType === 'set') continue;
        for (const [j, id] of o.value.entries())
          pairs.push({
            expected: key(id),
            actual: key(student.value[j]),
            path: path + '[' + j + ']',
          });
      } else if (
        Array.isArray(student.value) ||
        Array.isArray(cells.value) ||
        !matches(cells.value, student.value)
      )
        return path + ' 指向的对象值不对。';
    }
  }
  const map: Mapping = new Map();
  const issue = propagate(roots, map);
  if (issue) return issue;
  if (objects.size > target.size) {
    const unused = [...objects.entries()].find(([id]) => ![...map.values()].includes(id));
    return unused
      ? '存在多余的对象 ' + unused[1].id + '，请检查它是否被引用。'
      : '存在多余的对象。';
  }
  if (objects.size < target.size) return '缺少对象，请检查各处引用。';
  if (map.size === target.size && !expected.objects.some((o) => o.pythonType === 'set')) return;
  // Only unordered set members and intentionally detached components
  // need candidate matching. Bound the work for ambiguous imported diagrams.
  let budget = 4096;
  function complete(bound: Mapping): boolean {
    if (--budget < 0) return false;
    let pending = [...target.keys()].find((id) => !bound.has(id));
    let candidates = [...objects.keys()];
    for (const [a, b] of bound) {
      const o = target.get(a)!.o;
      if (o.pythonType !== 'set' || !Array.isArray(o.value)) continue;
      const refs = (objects.get(b)!.value as string[]).map(key);
      let next: string | undefined;
      for (const id of o.value.map(key)) {
        const match = bound.get(id);
        if (match === undefined) {
          next = id;
          continue;
        }
        const index = refs.indexOf(match);
        if (index < 0) return false;
        refs.splice(index, 1);
      }
      if (next && refs.length <= candidates.length) {
        pending = next;
        candidates = refs;
      }
    }
    if (!pending) return true;
    const used = new Set(bound.values());
    for (const id of candidates) {
      if (budget < 0) return false;
      if (used.has(id)) continue;
      const next = new Map(bound);
      if (!propagate([{ expected: pending, actual: id, path: '对象' }], next) && complete(next))
        return true;
    }
    return false;
  }
  if (!complete(map)) return '集合元素或未连接的对象不匹配，请检查引用。';
}

export function gradeMemory(
  q: WordFill,
  submission: MemorySubmission,
  matchField: (id: string, value: string) => boolean,
) {
  const diagram = q.memoryDiagram!;
  const expected = memorySubmission(
    diagram,
    Object.fromEntries(q.fields.map((f) => [f.id, f.answer!])),
  );
  const match = (cell: MemoryDiagramCell, value: string) =>
    typeof cell === 'string' ? cell.trim() === value.trim() : matchField(cell.blankId, value);
  const issue = compareMemory(diagram, expected, submission, match);
  const count = diagram.listCount;
  const countId = count && typeof count !== 'string' ? count.blankId : undefined;
  const countCorrect = !countId || matchField(countId, submission.listCount ?? '');
  // Some authored templates have only a list-count blank. Drawing the
  // wrong graph cannot earn full credit for that blank alone.
  const correct = q.fields.filter((f) =>
    f.id === countId ? countCorrect && (!issue || q.fields.length > 1) : !issue,
  );
  return {
    score: correct.reduce((n, f) => n + f.points, 0),
    answers: correct.map((f) => f.id),
    feedback: issue ?? (countCorrect ? '内存图正确。' : '图中的引用正确，请检查 list 对象数量。'),
  };
}
