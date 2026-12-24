import { parseInkTools, type InkToolSettings } from './ink-tools';

export type WordPen = 'pencil' | 'ball' | 'highlighter';

const commonInks = {
  '#616161': '深灰',
  '#999999': '灰色',
  '#d2d2d2': '浅灰',
  '#ffffff': '白色',
  '#902493': '紫色',
  '#d00404': '红色',
};
const accents = {
  '#ff9a9a': '粉色',
  '#f59924': '橙色',
  '#0e7afc': '亮蓝',
  '#0a468e': '深蓝',
  '#00674c': '墨绿',
  '#82c442': '黄绿',
  '#ffff86': '浅黄',
};

const highlights = {
  '#ffff78': '浅黄',
  '#71ff80': '薄荷绿',
  '#71fbfb': '青色',
  '#ffcf96': '杏色',
  '#ff84ef': '粉色',
  '#86caff': '天蓝',
  '#ab0000': '深红',
  '#0000ad': '靛蓝',
  '#a47b00': '赭黄',
  '#000000': '黑色',
};

type Palette = { name: string; colors: Record<string, string>; shortcuts: string[] };
export const wordPalettes: Record<WordPen, Palette> = {
  pencil: {
    name: '铅笔',
    colors: {
      '#000000': '黑色',
      '#313338': '石墨灰',
      ...commonInks,
      ...accents,
    },
    shortcuts: ['#313338', '#616161', '#999999', '#0a468e', '#d00404', '#82c442'],
  },
  ball: {
    name: '圆珠笔',
    colors: { '#000000': '黑色', ...commonInks, '#ff5050': '珊瑚红', ...accents },
    shortcuts: ['#d00404', '#0e7afc', '#000000', '#0a468e', '#f59924', '#82c442'],
  },
  highlighter: {
    name: '荧光笔',
    colors: highlights,
    shortcuts: ['#ffcf96', '#71fbfb', '#86caff', '#71ff80', '#0000ad', '#ffff78'],
  },
};

// Replace the shared practice-sheet defaults, retaining explicit custom inks.
export function wordInkDefaults(settings: InkToolSettings) {
  const defaults = parseInkTools(null, true);
  const { pen, highlighter } = settings;
  return {
    ...settings,
    pen:
      pen.color === defaults.pen.color && pen.custom !== pen.color
        ? { ...pen, color: wordPalettes.ball.shortcuts[1] }
        : pen,
    highlighter:
      highlighter.color === defaults.highlighter.color && highlighter.custom !== highlighter.color
        ? { ...highlighter, color: wordPalettes.highlighter.shortcuts[0] }
        : highlighter,
  };
}

export function inkHex(input: string) {
  const hex = input.trim().replace(/^#/, '');
  return /^[0-9a-f]{6}$/i.test(hex) ? '#' + hex.toLowerCase() : undefined;
}

// One neutral column and twelve hues, from shadows through pure colour to tints.
export function inkSpectrum() {
  const hues = [
    0xff0000, 0xff6400, 0xff9600, 0xffcc00, 0xffff00, 0xbaff00, 0x00ff00, 0x00e4ff, 0x008aff,
    0x0000ff, 0x9600ff, 0xff00a0,
  ];
  const byte = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return Array.from({ length: 10 }, (_, row) => {
    const neutral = '#' + byte((255 * row) / 9).repeat(3);
    const shade = Math.min(1, (row + 1) / 5);
    const tint = Math.max(0, (row - 4) * 0.18);
    return [
      neutral,
      ...hues.map(
        (hue) =>
          '#' +
          [16, 8, 0]
            .map((shift) => byte(((hue >> shift) & 255) * shade * (1 - tint) + 255 * tint))
            .join(''),
      ),
    ];
  }).flat();
}

export function readShortcuts(tool: WordPen, raw: string | null, previous?: string) {
  const defaults = wordPalettes[tool].shortcuts;
  try {
    const data: unknown = JSON.parse(raw || 'null');
    if (Array.isArray(data)) {
      const colors = new Set<string>();
      for (const value of data) {
        const hex = typeof value === 'string' && inkHex(value);
        if (hex) colors.add(hex);
      }
      if (colors.size) return [...colors];
    }
  } catch {
    // Recover the default strip if a stored preference is corrupt.
  }
  return previous ? [...new Set([...defaults, previous.toLowerCase()])] : defaults;
}
