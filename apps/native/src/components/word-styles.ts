import type { SuperDocInstance } from '@superdoc/react';
import type { StyleCatalogItem } from 'superdoc/ui';

const blue = '0872B8';
const gold = 'FFBD00';
const rule = { val: 'single', color: gold, size: 8, space: 4 };
const title = {
  justification: 'center',
  keepNext: true,
  spacing: { before: 0, after: 400, line: 560, lineRule: 'atLeast' },
};
const shade = (fill: string) => ({ val: 'clear', fill });

export const teachingStyles = [
  {
    id: 'SyntaraLessonTitle',
    name: '速成大标题',
    paragraph: {
      ...title,
      outlineLvl: 0,
      shading: shade(blue),
      borders: { left: { ...rule, size: 24 } },
    },
    run: { bold: true, fontSize: 32, color: { val: 'FFFFFF' } },
  },
  {
    id: 'SyntaraDefinition',
    name: '速成定义',
    paragraph: {
      shading: shade('EAEDF6'),
      spacing: { before: 0, after: 0, line: 516, lineRule: 'atLeast' },
    },
    run: { fontSize: 24 },
  },
  {
    id: 'SyntaraSubtitle',
    name: '速成小标题',
    paragraph: {
      keepNext: true,
      spacing: { before: 400, after: 0, line: 516, lineRule: 'atLeast' },
    },
    run: { bold: true, fontSize: 24, color: { val: blue }, underline: { val: 'single' } },
  },
  {
    id: 'SyntaraBody',
    name: '速成正文',
    paragraph: { spacing: { before: 0, after: 0, line: 516, lineRule: 'atLeast' } },
    run: { fontSize: 24 },
  },
  {
    id: 'SyntaraTopic',
    name: '速成知识点标题',
    paragraph: {
      ...title,
      outlineLvl: 1,
      spacing: { before: 0, after: 320, line: 560, lineRule: 'atLeast' },
      borders: { left: rule, right: rule, top: rule, bottom: rule },
    },
    run: { bold: true, fontSize: 32, color: { val: blue } },
  },
  {
    id: 'SyntaraKeyPoint',
    name: '要点',
    paragraph: { keepNext: true },
    run: { fontSize: 24, bold: true },
  },
  {
    id: 'SyntaraList',
    name: '速成列表段落',
    paragraph: {
      indent: { left: 420, hanging: 210 },
      spacing: { before: 0, after: 0, line: 516, lineRule: 'atLeast' },
    },
    run: { fontSize: 24 },
  },
] as const;
const headings = [
  {
    id: 'Heading1',
    name: '标题 1',
    paragraph: { outlineLvl: 0, keepNext: true },
    run: { bold: true, fontSize: 32 },
  },
  {
    id: 'Heading2',
    name: '标题 2',
    paragraph: { outlineLvl: 1, keepNext: true },
    run: { bold: true, fontSize: 28 },
  },
  {
    id: 'Heading3',
    name: '标题 3',
    paragraph: { outlineLvl: 2, keepNext: true },
    run: { bold: true, fontSize: 24 },
  },
] as const;
type Preset = (typeof teachingStyles)[number] | (typeof headings)[number];
export type GalleryItem = { id: string; name: string; preset?: Preset; style?: StyleCatalogItem };

function paragraph(item: StyleCatalogItem) {
  return item.type === 'paragraph' || item.type === 'linked';
}

export function styleGallery(catalog: readonly StyleCatalogItem[]) {
  const available = catalog.filter(paragraph);
  const quick: GalleryItem[] = teachingStyles.map((preset) => {
    const style = available.find(
      (item) => item.name === preset.name || item.aliases.includes(preset.name),
    );
    return { id: style?.id ?? preset.id, name: preset.name, preset, style };
  });
  const rest: GalleryItem[] = available
    .filter(
      (item) => !item.visibility.effectivelyHidden && !quick.some((entry) => entry.id === item.id),
    )
    .sort((a, b) => Number(b.custom) - Number(a.custom) || Number(b.qFormat) - Number(a.qFormat))
    .map((style) => ({ id: style.id, name: style.name, style }));
  return { quick, rest };
}

// Prefer the document's own localized styles, even if they have not been used yet.
export function ribbonStyles(catalog: readonly StyleCatalogItem[]): GalleryItem[] {
  return paragraphStyles(catalog).slice(0, 3);
}

export function paragraphStyles(catalog: readonly StyleCatalogItem[]): GalleryItem[] {
  const entries = catalog.filter(paragraph);
  const normal =
    entries.find((item) => item.default) ?? entries.find((item) => item.id === 'Normal');
  const titles = headings.map((preset) => {
    const style =
      entries.find((item) => item.id === preset.id) ??
      entries.find((item) =>
        [item.name, ...item.aliases].some(
          (name) =>
            name.replaceAll(' ', '').toLowerCase() === preset.id.toLowerCase() ||
            name.replaceAll(' ', '') === preset.name.replaceAll(' ', ''),
        ),
      );
    return { id: style?.id ?? preset.id, name: preset.name, style, preset };
  });
  return [{ id: normal?.id ?? 'Normal', name: '正文', style: normal }, ...titles];
}

// Materialize a missing teaching style only on explicit use. Never redefine a
// school's own style or write anything when the user simply opens the pane.
export async function applyWordStyle(
  instance: SuperDocInstance,
  item: GalleryItem,
  family = 'Microsoft YaHei',
  locked?: () => boolean,
) {
  if (locked?.()) throw new Error('题面只读');
  const doc = instance.activeEditor?.doc;
  if (!doc) throw new Error('文档未就绪');
  let id = item.id;
  if (item.preset && !item.style) {
    const catalog = await doc.styles.getCatalog({ includeHidden: true });
    const existing = [
      ...paragraphStyles(catalog.styles),
      ...styleGallery(catalog.styles).quick,
    ].find((entry) => entry.preset === item.preset)?.style;
    if (existing) id = existing.id;
    else {
      if (catalog.styles.some((style) => style.id === id)) throw new Error('样式标识已占用');
      const result = await doc.styles.create({
        ...item.preset,
        type: 'paragraph',
        qFormat: true,
        priority: [...teachingStyles, ...headings].indexOf(item.preset) + 1,
        next: catalog.defaults.paragraphStyleId,
        run: {
          color: { val: '000000' },
          fontFamily: {
            ascii: family,
            hAnsi: family,
            eastAsia: family,
          },
          ...item.preset.run,
        },
      });
      if (!result.success) throw new Error('无法创建样式');
    }
  }
  if (locked?.()) throw new Error('题面只读');
  const result = await instance.ui.toolbar.executeAsync('linked-style', id);
  if (!result || (typeof result !== 'boolean' && !result.success)) throw new Error('无法应用样式');
  instance.focus();
}
