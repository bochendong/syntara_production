import {
  memoryDiagramBlankIds,
  type MemoryDiagramCell,
  type ProblemMemoryDiagram,
} from '../../../../lib/problem-bank/memory-diagram';
import type { Point, Placement } from './memory-graph';

export type Sketch = {
  frames: string[];
  variables: ProblemMemoryDiagram['variables'];
  objects: ProblemMemoryDiagram['objects'];
  values: Record<string, string>;
};

export function emptySketch(): Sketch {
  return { frames: [], variables: [], objects: [], values: {} };
}

export type MemoryDrawing = { free: boolean; sketch: Sketch; layout: Placement };

export function hasDrawing(sketch: Sketch) {
  return !!(sketch.frames.length || sketch.variables.length || sketch.objects.length);
}

export function drawingBase(template: ProblemMemoryDiagram, free: boolean): ProblemMemoryDiagram {
  if (!free) return template;
  return { frames: ['__main__'], variables: [], objects: [], listCount: template.listCount };
}

// Keep authored field IDs intact so a template can still use per-cell grading.
export function combineSketch(base: ProblemMemoryDiagram, s: Sketch): ProblemMemoryDiagram {
  if (!s.frames.length && !s.variables.length && !s.objects.length) return base;
  return {
    ...base,
    frames: [...(base.frames ?? ['__main__']), ...s.frames],
    variables: [...base.variables, ...s.variables],
    objects: [...base.objects, ...s.objects],
  };
}

function nextName(used: Set<string>, prefix: string) {
  let n = 1;
  while (used.has(prefix + n)) n++;
  return prefix + n;
}

function inputs(base: ProblemMemoryDiagram, s: Sketch) {
  const used = new Set([...memoryDiagramBlankIds(base), ...memoryDiagramBlankIds(s)]);
  const values = { ...s.values };
  function blank() {
    const blankId = nextName(used, 'sketch-');
    used.add(blankId);
    values[blankId] = '';
    return { blankId };
  }
  return { values, blank };
}
const keyOf = (id: string) => id.trim().toLowerCase();
const scalars = ['int', 'float', 'bool', 'str', 'NoneType'];
const collections = ['class', 'list', 'tuple', 'set', 'dict'];

export function addSketch(
  s: Sketch,
  base: ProblemMemoryDiagram,
  values: Record<string, string>,
  type: string,
  at: Point | undefined,
  frame: number,
): Sketch {
  const diagram = combineSketch(base, s);
  const frames = diagram.frames ?? ['__main__'];
  if (type === 'function') {
    if (frames.length >= 20) return s;
    return { ...s, frames: [...s.frames, nextName(new Set(frames), 'f')] };
  }
  const position = at && { x: at.x, y: at.y };
  const fields = inputs(base, s);
  if (type === 'variable') {
    if (
      diagram.variables.length >= 24 ||
      !Number.isInteger(frame) ||
      frame < 0 ||
      frame >= frames.length
    )
      return s;
    const names = new Set(
      diagram.variables.filter((v) => (v.frame ?? 0) === frame).map((v) => v.name.trim()),
    );
    let i = 0;
    while (names.has(String.fromCharCode(97 + i))) i++;
    const variable = {
      name: String.fromCharCode(97 + i),
      frame,
      position,
      reference: fields.blank(),
    };
    return { ...s, variables: [...s.variables, variable], values: fields.values };
  }
  const container = collections.includes(type);
  if (diagram.objects.length >= 32 || (!container && !scalars.includes(type))) return s;
  const used = new Set<string>();
  const reserve = (cell: MemoryDiagramCell) => {
    const id =
      typeof cell === 'string' ? cell : (values[cell.blankId] ?? s.values[cell.blankId] ?? '');
    used.add(keyOf(id));
  };
  // A reference can already be filled even if its target ID is still blank.
  for (const v of diagram.variables) reserve(v.reference);
  for (const object of diagram.objects) {
    reserve(object.id);
    if (Array.isArray(object.value)) object.value.forEach(reserve);
  }
  const object = {
    id: nextName(used, 'id'),
    pythonType: type,
    position,
    value: container ? [fields.blank(), fields.blank()] : fields.blank(),
  };
  return { ...s, objects: [...s.objects, object], values: fields.values };
}

function prune(s: Sketch): Sketch {
  const live = new Set(memoryDiagramBlankIds(s));
  return {
    ...s,
    values: Object.fromEntries(Object.entries(s.values).filter(([id]) => live.has(id))),
  };
}

export function removeSketch(s: Sketch, base: ProblemMemoryDiagram, key: string): Sketch {
  if (!/^[ovf](?:0|[1-9]\d*)$/.test(key)) return s;
  const index = Number(key.slice(1));
  if (key[0] === 'f') {
    const local = index - (base.frames?.length ?? 1);
    if (local < 0 || local >= s.frames.length) return s;
    const frames = s.frames.filter((_, i) => i !== local);
    const variables = s.variables
      .filter((v) => v.frame !== index)
      .map((v) => (v.frame !== undefined && v.frame > index ? { ...v, frame: v.frame - 1 } : v));
    return prune({ ...s, frames, variables });
  }
  if (key[0] === 'v') {
    const local = index - base.variables.length;
    if (!s.variables[local]) return s;
    return prune({ ...s, variables: s.variables.filter((_, i) => i !== local) });
  }
  const local = index - base.objects.length;
  const removed = s.objects[local];
  if (!removed) return s;
  const objects = s.objects.filter((_, i) => i !== local);
  const values = { ...s.values };
  const id = keyOf(
    typeof removed.id === 'string' ? removed.id : (values[removed.id.blankId] ?? ''),
  );
  const unlink = (ref: MemoryDiagramCell) => {
    if (id && typeof ref !== 'string' && keyOf(values[ref.blankId] ?? '') === id)
      values[ref.blankId] = '';
  };
  // A scalar string containing an ID is data, not a reference.
  s.variables.forEach((v) => unlink(v.reference));
  for (const o of objects) if (Array.isArray(o.value)) o.value.forEach(unlink);
  return prune({ ...s, objects, values });
}

export function resizeSketch(
  s: Sketch,
  base: ProblemMemoryDiagram,
  key: string,
  delta: number,
): Sketch {
  if (!/^o(?:0|[1-9]\d*)$/.test(key) || Math.abs(delta) !== 1) return s;
  const index = Number(key.slice(1)) - base.objects.length;
  const object = s.objects[index];
  if (!object || !Array.isArray(object.value)) return s;
  const length = object.value.length + delta;
  if (length < 0 || length > 24) return s;
  const fields = inputs(base, s);
  const value = delta > 0 ? [...object.value, fields.blank()] : object.value.slice(0, -1);
  const objects = [...s.objects];
  objects[index] = { ...object, value };
  return prune({ ...s, objects, values: fields.values });
}
