import type { SuperDocInstance } from '@superdoc/react';

import type { TableLook } from './word-table';
type Doc = NonNullable<NonNullable<SuperDocInstance['activeEditor']>['doc']>;
type Preset = Awaited<ReturnType<Doc['tables']['listPresets']>>['items'][number];

type Color = NonNullable<Preset['appearance']>['baseFill'];

// V2 paints the built-in styles using their literal OOXML colors even in
// a document with a custom color scheme. The generic Office fallback returned
// by getTheme is different. Use the same colors as the applied styles.
// Columns: original, 80/60/40% lighter, 25% darker.
const office = [
  ['000000', 'CCCCCC', '999999', '666666', '000000'],
  ['156082', 'C1E4F5', '83CAEB', '45B0E1', '0F4761'],
  ['E97132', 'FAE2D5', 'F6C5AC', 'F1A983', 'BF4E14'],
  ['196B24', 'C1F0C7', '84E290', '47D459', '124F1A'],
  ['0F9ED5', 'CAEDFB', '95DCF7', '60CAF3', '0B769F'],
  ['A02B93', 'F2CEED', 'E59EDC', 'D86DCB', '77206D'],
  ['4EA72E', 'D9F2D0', 'B3E5A1', '8DD873', '3A7C22'],
];
function color(ref: Color) {
  if (!ref) return;
  const key = ref.themeColor;
  if (!key) return ref.rgb;
  if (key === 'background1') return (ref.shade ?? 'FF').repeat(3);
  const palette = office[key === 'text1' ? 0 : Number(key.match(/^accent([1-6])$/)?.[1])];
  if (!palette) return ref.rgb;
  if (key === 'text1' && ref.tint === '80') return '7F7F7F';
  if (ref.shade === 'BF') return palette[4];
  return palette[['', '33', '66', '99'].indexOf(ref.tint ?? '')] ?? ref.rgb;
}
export async function tableCatalogue(doc: Doc) {
  const items = new Map<string, Preset>();

  let offset: number | null = 0;
  while (offset !== null) {
    const page: Awaited<ReturnType<Doc['tables']['listPresets']>> = await doc.tables.listPresets({
      source: 'word',
      limit: 25,
      offset,
    });
    for (const item of page.items) items.set(item.id, item);
    if (page.nextOffset !== null && page.nextOffset <= offset) break;
    offset = page.nextOffset;
  }
  return { items };
}
export type TableCatalogue = Awaited<ReturnType<typeof tableCatalogue>>;

// Use the same preset and six tblLook flags passed to applyPreset. The public
// appearance describes the base table. Corner/edge treatments are conditional
// in Word, so apply them after the band colors.
export function tablePreview(preset: Preset, look: TableLook) {
  const { id, group, appearance: a } = preset;
  if (!a) return;
  const n = Number(id.match(/-table-(\d)/)?.[1] ?? 0);
  const list = group === 'list',
    grid = group === 'grid',
    plain = group === 'plain';
  const ink: string = '000000',
    paper: string = 'FFFFFF';
  const accent = preset.accent ? 'accent' + preset.accent : 'text1';

  const main = color({ themeColor: accent })!;
  const line = color(a.borders.color) ?? ink;
  const text = !plain && n >= 6 ? color({ themeColor: accent, shade: 'BF' }) : ink;
  const dark = list && n === 5;
  const edgeFill = grid && n === 5;
  const whiteEdges =
    (grid && (n === 3 || n === 7)) || (list && (n === 3 || n === 7)) || (plain && n === 5);
  const band = color(a.bandedRows.fill);
  const base = color(a.baseFill);
  const header = color(a.header.fill);
  const headerText = color(a.header.textColor);
  const cells = Array.from({ length: 25 }, (_, i) => {
    const r = Math.floor(i / 5),
      c = i % 5;
    const top = r === 0 && look.headerRow,
      bottom = r === 4 && look.lastRow;
    const side = (c === 0 && look.firstColumn) || (c === 4 && look.lastColumn);
    const stripe =
      (!bottom && look.bandedRows && r % 2 === Number(look.headerRow)) ||
      (!(c === 4 && look.lastColumn) && look.bandedColumns && c % 2 === Number(look.firstColumn));
    let fill = (stripe ? band : undefined) ?? base ?? paper;
    let fg = dark ? paper : text;
    if (whiteEdges && (side || bottom)) fill = paper;
    if (grid && n === 2 && bottom) fill = paper;
    if (edgeFill && (side || bottom)) {
      fill = main;
      fg = paper;
    }
    if (top && (header || !stripe)) {
      fill = header ?? base ?? paper;
      fg = headerText ?? fg;
    }
    return { r, c, fill, fg };
  });
  const lines: { d: string; color: string; width: number }[] = [];
  function add(d: string, color = line, width = 1) {
    lines.push({ d, color, width });
  }
  const h = (i: number, color = line, width = 1) => add('M0 ' + 8 * i + 'h55', color, width);
  const v = (i: number, color = line, skip = false) =>
    add('M' + 11 * i + ' ' + (skip && look.headerRow ? 8 : 0) + 'V40', color);
  const box = (color = line, width = 1) => add('M0 0H55V40H0Z', color, width);
  const dividers = (plain && (n === 3 || n === 5)) || (list && (n === 7 || dark));
  if (a.borders.layout === 'grid') {
    if (!(grid && n === 2)) box();
    for (let i = 1; i < 5; i++) v(i, line, grid && n === 4);
    for (let i = grid && n === 2 ? 0 : 1; i <= (grid && n === 2 ? 5 : 4); i++) h(i);
  } else if ((plain && n === 2) || (list && (n === 3 || dark))) {
    const c = dark ? paper : line;
    if (list) box(line, dark ? 2 : 1);
    else {
      h(0);
      h(5);
    }
    if (look.bandedRows) for (let i = 1; i < 5; i++) h(i, c);
    if (look.bandedColumns) for (let i = 1; i < 5; i++) v(i, c);
  } else if (list && (n === 2 || n === 4 || n === 6)) {
    if (n === 4) box();
    else {
      h(0);
      h(5);
    }
    if (n !== 6) for (let i = 1; i < 5; i++) h(i);
  }
  if (dividers) {
    const c = dark ? paper : line;
    if (look.firstColumn) v(1, c, !dark);
    if (look.lastColumn && !(plain && n === 3)) v(4, c, !dark);
  }
  if (look.headerRow && a.header.treatment.includes('borders')) {
    const thick = (grid && [1, 2, 6].includes(n)) || dark;
    h(
      1,
      dark
        ? paper
        : n === 4
          ? main
          : grid && n === 1
            ? color({ themeColor: accent, tint: '99' })
            : line,
      thick ? 2 : 1,
    );
  }
  if (
    look.lastRow &&
    !(plain && (n === 0 || n === 3 || n === 4)) &&
    !(grid && (n === 3 || n === 7))
  )
    h(4, dark ? paper : line);
  return { cells, lines };
}
