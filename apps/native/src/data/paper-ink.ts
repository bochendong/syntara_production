export type Pen = 'pen' | 'marker' | 'erase' | 'lasso';
export type Sample = { x: number; y: number; pressure: number };
export type Mark = {
  id: string;
  scope: string;
  anchor: string;
  title?: string;
  page?: number;
  frame?: number;
  tool: 'pen' | 'marker';
  points: Sample[];
  /** Region size in px when the mark was drawn. */
  width: number;
  height: number;
  created: number;
  /** Nib in region px and ink. Marks saved before pens had settings carry neither. */
  size?: number;
  color?: string;
  pen?: 'fountain' | 'ball' | 'pencil';
  shape?: true;
};
export type InkEdit = { remove: Mark[]; add: Mark[] };

const LEGACY_MARKER = '#ffd22f';

/** How a mark looks on paper. Marks without settings keep the look they were written with. */
export function markLook({ tool, points, size, color, pen: kind }: Mark) {
  const pen = tool === 'pen';
  const ink = color ?? (pen ? '#2042a2' : LEGACY_MARKER);
  return {
    color: ink,
    size: size ?? (pen ? 1.35 + 1.8 * points[0].pressure : 16),
    opacity: pen ? (kind === 'pencil' ? 0.72 : 1) : ink === LEGACY_MARKER ? 0.38 : 0.5,
  };
}

/** Marks stay in writing order, so undoing an edit puts them back where they were. */
export function editMarks(marks: Mark[], { remove, add }: InkEdit) {
  const gone = new Set([...remove, ...add].map((mark) => mark.id));
  return [...marks.filter((mark) => !gone.has(mark.id)), ...add].sort(
    (a, b) => a.created - b.created,
  );
}

export function inkPoint(
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  p: Pick<PointerEvent, 'clientX' | 'clientY' | 'pressure'>,
): Sample {
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  return {
    x: clamp((p.clientX - rect.left) / rect.width),
    y: clamp((p.clientY - rect.top) / rect.height),
    pressure: clamp(p.pressure || 0.5),
  };
}

export function inkFrames(marks: Mark[], anchor: string) {
  return Array.from(
    new Set(marks.flatMap((m) => (m.anchor === anchor && m.frame !== undefined ? [m.frame] : []))),
  ).sort((a, b) => a - b);
}

// Keep existing student notes readable. Teacher annotations and student
// previews must never appear on one another's pages, even on the same device.
export function readingKey(
  scope: string,
  id: string,
  version: number,
  audience: 'teacher' | 'student' | 'preview',
) {
  const tag = audience === 'student' ? 'syntara.lesson.v1:' : 'syntara.lesson.' + audience + '.v1:';
  return tag + JSON.stringify([scope, id, version]);
}

export function courseInkPrefix(storage: string) {
  const tag = storage.match(/^syntara\.lesson\.(?:(?:teacher|preview)\.)?v1:/)?.[0];
  if (!tag) return;
  try {
    const [scope] = JSON.parse(storage.slice(tag.length));
    const [account, course] = JSON.parse(scope);
    if (typeof account !== 'string' || !account || typeof course !== 'string' || !course) return;
    return tag + JSON.stringify([scope]).slice(0, -1) + ',';
  } catch {
    return;
  }
}

// Keep the original page numbers stable even when the visible order changes.
export type NotePage = { source: number; id: string };
export function insertNotePage(
  notes: NotePage[],
  source: number,
  after: string | undefined,
  id: string,
) {
  const next = notes.slice();
  const index = after
    ? next.findIndex((note) => note.source === source && note.id === after) + 1
    : 0;
  next.splice(index, 0, { source, id });
  return next;
}
export function paperSheets(count: number, notes: NotePage[]) {
  const groups = new Map<number, NotePage[]>();
  for (const note of notes) {
    const group = groups.get(note.source);
    if (group) group.push(note);
    else groups.set(note.source, [note]);
  }
  return Array.from({ length: count }, (_, i) => [
    { source: i + 1, id: '' },
    ...(groups.get(i + 1) ?? []),
  ]).flat();
}
