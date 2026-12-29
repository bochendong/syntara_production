import type {
  MemoryDiagramCell,
  ProblemMemoryDiagram,
} from '../../../../lib/problem-bank/memory-diagram';
import { wordFont } from './word-defaults';

const navy = '#19396d',
  brown = '#774619',
  ink = '#202d42';
const width = 720,
  side = 56,
  perRow = 7,
  gap = 22;
type Frame = { kind: 'frame'; name: string; bindings: [string, string][]; h: number };
type List = { kind: 'list'; id: string; type: string; refs: string[]; h: number };
type Scalars = { kind: 'scalars'; items: { id: string; type: string; value: string }[]; h: number };
type Block = Frame | List | Scalars;
const size = (blocks: Block[]) => blocks.reduce((sum, b) => sum + b.h + gap, -gap);

function paginate(blocks: Block[]) {
  const pages: Block[][] = [[]];
  for (const block of blocks) {
    if (size(pages.at(-1)!) + gap + block.h > 680) pages.push([]);
    pages.at(-1)!.push(block);
  }
  return pages;
}

function columns(diagram: ProblemMemoryDiagram, show: (cell: MemoryDiagramCell) => string) {
  const frames: Frame[] = [],
    objects: Block[] = [];
  const names = diagram.frames ?? ['__main__'];
  // Active calls sit above their callers. Repeat the frame title on overflow.
  for (let i = names.length - 1; i >= 0; i--) {
    const locals = diagram.variables.filter(({ frame }) => (frame ?? 0) === i);
    for (let start = 0; start < Math.max(1, locals.length); start += 12) {
      const rows = locals.slice(start, start + 12);
      frames.push({
        kind: 'frame',
        name: names[i],
        bindings: rows.map((v) => [v.name, show(v.reference)]),
        h: 48 + Math.max(rows.length, 1) * 50,
      });
    }
  }
  const scalars: Scalars['items'] = [];
  for (const o of diagram.objects) {
    const id = show(o.id),
      type = show(o.pythonType);
    if (Array.isArray(o.value)) {
      const refs = o.value.map(show);
      objects.push({
        kind: 'list',
        id,
        type,
        refs,
        h: 48 + Math.max(1, Math.ceil(refs.length / perRow)) * 90,
      });
    } else scalars.push({ id, type, value: show(o.value) });
  }
  for (let i = 0; i < scalars.length; i += 3)
    objects.push({ kind: 'scalars', items: scalars.slice(i, i + 3), h: 96 });
  return [paginate(frames), paginate(objects)];
}

function draw(groups: Block[][], logicalWidth: number) {
  const height = Math.max(...groups.map(size)) + 80;
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('无法绘制内存图。');
  ctx.scale(2, 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.3;
  const text = (
    s: string,
    x: number,
    y: number,
    color: string,
    font: number,
    max: number,
    mono = true,
  ) => {
    ctx.font =
      '600 ' +
      font +
      'px ' +
      (mono ? 'Menlo, Consolas, monospace' : '"' + wordFont + '", sans-serif');
    ctx.fillStyle = color;
    ctx.fillText(s, x, y, max);
  };
  const box = (x: number, y: number, w: number, h: number) => ctx.strokeRect(x, y, w, h);
  const heading = (id: string, type: string, x: number, y: number, w: number) => {
    const tag = Math.min(72, Math.floor(w / 2) - 1);
    box(x, y, tag, 30);
    box(x + w - tag, y, tag, 30);
    text(id, x + tag / 2, y + 16, brown, 18, tag - 8);
    text(type, x + w - tag / 2, y + 16, navy, 18, tag - 8);
  };
  const description: string[] = [];
  for (const [column, blocks] of groups.entries()) {
    const cx = column ? 480 : 118;
    const title = column ? 'Objects' : 'Call Stack';
    text(title, cx, 26, navy, 21, 206, false);
    description.push(title);
    let y = 58;
    for (const block of blocks) {
      if (block.kind === 'frame') {
        const name = block.name;
        description.push(block.name);
        box(12, y, 212, block.h);
        box(12, y, 212, 36);
        text(name, cx, y + 19, navy, 19, 198);
        block.bindings.forEach(([variable, ref], i) => {
          const cy = y + 66 + i * 50;
          text(variable, 66, cy, ink, 19, 92);
          box(120, cy - 19, 88, 38);
          text(ref, 164, cy, brown, 19, 78);
          description.push(variable + ' = ' + ref);
        });
      } else if (block.kind === 'list') {
        const { id, type, refs } = block;
        const w = Math.max(222, Math.min(perRow, refs.length) * side + 36);
        box(cx - w / 2, y, w, block.h);
        heading(id, type, cx - w / 2, y, w);
        if (!refs.length) text('[]', cx, y + 82, ink, 22, 120);
        // One shared edge between adjacent squares, with the index just above it.
        for (let start = 0; start < refs.length; start += perRow) {
          const row = refs.slice(start, start + perRow);
          const x = cx - (row.length * side) / 2;
          const top = y + 64 + 90 * (start / perRow);
          box(x, top, row.length * side, side);
          row.forEach((ref, i) => {
            const mid = x + (i + 0.5) * side;
            if (i) {
              ctx.fillStyle = ink;
              ctx.fillRect(x + i * side - 0.65, top, 1.3, side);
            }
            text(String(start + i), mid, top - 13, ink, 16, side);
            text(ref, mid, top + side / 2, brown, 19, side - 6);
          });
        }
        description.push(id + ' (' + type + ') [' + refs.join(', ') + ']');
      } else {
        const w = 134;
        block.items.forEach(({ id, type, value }, i) => {
          const x = cx + (i - (block.items.length - 1) / 2) * 152 - w / 2;
          box(x, y, w, block.h);
          box(x + 4, y + 4, w - 8, block.h - 8);
          heading(id, type, x + 4, y + 4, w - 8);
          text(value, x + w / 2, y + 63, ink, 22, w - 20);
          description.push(id + ' (' + type + ') ' + value);
        });
      }
      y += block.h + gap;
    }
  }
  return {
    canvas,
    description: description.join('\n'),
    width: logicalWidth,
    height: (logicalWidth * height) / width,
  };
}

export async function memoryPictures(
  diagram: ProblemMemoryDiagram,
  show: (cell: MemoryDiagramCell) => string,
  printWidth: number,
) {
  const parts = columns(diagram, show);
  const images = [];
  for (let page = 0; page < Math.max(...parts.map((column) => column.length)); page++) {
    const { canvas, description, width, height } = draw(
      parts.map((column) => column[page] ?? []),
      printWidth,
    );
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('无法生成内存图。');
    images.push({ description, picture: { bytes: await blob.arrayBuffer(), width, height } });
  }
  return images;
}
