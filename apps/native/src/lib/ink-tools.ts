import { DEFAULT_INK_COLOR, HIGHLIGHT_PALETTE, INK_PALETTE, PENCIL_PALETTE } from './ink-palette';

/** Each tool remembers its own thickness and color, like picking up a different pen. */
export type InkToolSettings = {
  pen: { kind: 'fountain' | 'ball' | 'pencil'; width: number; color: string; custom?: string };
  pencil: { width: number; color: string; custom?: string };
  highlighter: { width: number; color: string; custom?: string };
  eraser: { width: number; whole: boolean; highlighterOnly: boolean };
};

export const PEN_WIDTHS = [
  { value: 1.8, label: '细' },
  { value: 3, label: '中' },
  { value: 5, label: '粗' },
] as const;
export const HIGHLIGHTER_WIDTHS = [
  { value: 14, label: '细' },
  { value: 24, label: '中' },
  { value: 36, label: '粗' },
] as const;
export const ERASER_WIDTHS = [
  { value: 16, label: '小' },
  { value: 34, label: '中' },
  { value: 70, label: '大' },
] as const;

const KEY = 'syntara.handwriting-tools.v1';
const isColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

/** Unknown or damaged values fall back one by one; a preference must never block writing. */
export function parseInkTools(raw: string | null, overPrint = false): InkToolSettings {
  let saved: Partial<Record<keyof InkToolSettings, Record<string, unknown>>> = {};
  try {
    saved = JSON.parse(raw || '{}') || {};
  } catch {
    /* Use the defaults. */
  }
  const width = (value: unknown, options: readonly { value: number }[]) =>
    options.find((option) => option.value === value)?.value ?? options[1].value;
  const { pen, pencil, highlighter, eraser } = saved;
  return {
    pen: {
      kind: pen?.kind === 'ball' ? 'ball' : 'fountain',
      width: width(pen?.width, PEN_WIDTHS),
      // Blue stands out from the printed question on a practice sheet.
      color: isColor(pen?.color) ? pen.color : overPrint ? INK_PALETTE[1].color : DEFAULT_INK_COLOR,
      ...(isColor(pen?.custom) && { custom: pen.custom }),
    },
    pencil: {
      width: width(pencil?.width, PEN_WIDTHS),
      color: isColor(pencil?.color) ? pencil.color : PENCIL_PALETTE[0].color,
      ...(isColor(pencil?.custom) && { custom: pencil.custom }),
    },
    highlighter: {
      width: width(highlighter?.width, HIGHLIGHTER_WIDTHS),
      color: isColor(highlighter?.color) ? highlighter.color : HIGHLIGHT_PALETTE[0].color,
      ...(isColor(highlighter?.custom) && { custom: highlighter.custom }),
    },
    eraser: {
      width: width(eraser?.width, ERASER_WIDTHS),
      whole: eraser?.whole === true,
      highlighterOnly: eraser?.highlighterOnly === true,
    },
  };
}

export function readInkTools(overPrint: boolean) {
  try {
    return parseInkTools(localStorage.getItem(KEY), overPrint);
  } catch {
    return parseInkTools(null, overPrint);
  }
}

export function saveInkTools(settings: InkToolSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* Optional UI preference. */
  }
}
