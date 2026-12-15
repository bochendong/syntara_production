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
type Preset = (typeof teachingStyles)[number];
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

// Materialize a missing teaching style only on explicit use. Never redefine a
// school's own style or write anything when the user simply opens the pane.
export async function applyWordStyle(instance: SuperDocInstance, item: GalleryItem) {
  const doc = instance.activeEditor?.doc;
  if (!doc) throw new Error('文档未就绪');
  let id = item.id;
  if (item.preset && !item.style) {
    const catalog = await doc.styles.getCatalog({ includeHidden: true });
    const existing = styleGallery(catalog.styles).quick.find(
      (entry) => entry.preset === item.preset,
    )?.style;
    if (existing) id = existing.id;
    else {
      if (catalog.styles.some((style) => style.id === id)) throw new Error('样式标识已占用');
      const result = await doc.styles.create({
        ...item.preset,
        type: 'paragraph',
        qFormat: true,
        priority: teachingStyles.indexOf(item.preset) + 1,
        next: catalog.defaults.paragraphStyleId,
        run: {
          color: { val: '000000' },
          fontFamily: {
            ascii: 'Microsoft YaHei',
            hAnsi: 'Microsoft YaHei',
            eastAsia: 'Microsoft YaHei',
          },
          ...item.preset.run,
        },
      });
      if (!result.success) throw new Error('无法创建样式');
    }
  }
  const result = await instance.ui.toolbar.executeAsync('linked-style', id);
  if (!result || (typeof result !== 'boolean' && !result.success)) throw new Error('无法应用样式');
  instance.focus();
}
