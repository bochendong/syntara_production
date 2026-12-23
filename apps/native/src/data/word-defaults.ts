export const yaheiFont = 'Microsoft YaHei';
export const notoFont = 'Noto Sans SC';

// fonts.check() can succeed for a nonexistent system font. Compare the same
// glyphs against two different generic fallbacks before registering aliases.
export function resolveWordFont(
  context: Pick<CanvasRenderingContext2D, 'font' | 'measureText'> | null,
) {
  if (!context) return notoFont;
  const width = (fallback: string, family = '') => {
    context.font = '32px ' + family + fallback;
    return context.measureText('微软雅黑 AaWi19 0123456789，。').width;
  };
  const local = '"Microsoft YaHei", "微软雅黑", ';
  return width('serif') !== width('monospace') &&
    width('serif', local) === width('monospace', local)
    ? yaheiFont
    : notoFont;
}

export const wordFont =
  typeof document === 'undefined'
    ? yaheiFont
    : resolveWordFont(document.createElement('canvas').getContext('2d'));
export const wordPoints = 12; // 小四. OOXML sizes use half points.
const fonts = `<w:rFonts w:ascii="${wordFont}" w:hAnsi="${wordFont}" w:eastAsia="${wordFont}" w:cs="${wordFont}"/>`;
const size = `<w:sz w:val="${wordPoints * 2}"/>`;
const sizeCs = `<w:szCs w:val="${wordPoints * 2}"/>`;

export const wordDefaults = `<w:docDefaults><w:rPrDefault><w:rPr>${fonts}${size}${sizeCs}</w:rPr></w:rPrDefault></w:docDefaults>`;

// Only the SDK's bundled blank template passes through here. Keep its page
// setup, styles, language and kerning. Replace theme fonts as well as ASCII.
export function blankWordStyles(styles: string) {
  return styles.replace(/<w:rPrDefault>[\s\S]*?<\/w:rPrDefault>/, (defaults) =>
    defaults
      .replace(/<w:rFonts\b[^>]*\/>/, fonts)
      .replace(/<w:sz\b[^>]*\/>/, size)
      .replace(/<w:szCs\b[^>]*\/>/, sizeCs),
  );
}
