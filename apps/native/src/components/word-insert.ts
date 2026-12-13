import type { SuperDocInstance } from '@superdoc/react';
import type { SelectionTarget } from 'superdoc/ui';
import katex from 'katex';
import { mml2omml } from 'mathml2omml';

const namespaces = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  m: 'http://schemas.openxmlformats.org/officeDocument/2006/math',
};

export function equation(source: string) {
  const latex = source.trim();
  if (!latex || latex.length > 1000 || /□|\\placeholder\b/.test(latex)) return null;
  const options = {
    trust: false,
    throwOnError: true,
    maxSize: 10,
    maxExpand: 300,
    displayMode: true,
  };
  try {
    // Keep the generated MathML only. The annotation is a copy of the user's LaTeX.
    const math = katex
      .renderToString(latex, { ...options, output: 'mathml' })
      .match(/<math\b[\s\S]*<\/math>/)?.[0]
      .replace(/<annotation\b[\s\S]*?<\/annotation>/g, '');
    if (!math || math.includes('<merror')) return null;
    // Flatten nested KaTeX operators before conversion and omit invalid optional styles.
    const omml = mml2omml(
      math
        .replace(/<mo><mi mathvariant="normal">([^<]+)<\/mi><\/mo>/g, '<mo>$1</mo>')
        .replaceAll('<mo fence="true">∣</mo>', '<mo fence="true">|</mo>')
        // LibreOffice can't read ⋃ and ⋂ as n-ary operators. A transient
        // function-application character makes the converter use stacked limits.
        .replace(/<munderover><mo>([⋃⋂])<\/mo>/g, '<munderover><mo>$1\u2061</mo>'),
    )
      .replace(/([⋃⋂])\u2061/g, '$1')
      // SuperDoc rejects an empty Word run style before a math run style, and
      // the converter's nonstandard script-level property on matrix cells.
      .replaceAll('<w:rPr/>', '')
      .replaceAll('<m:sty m:val="undefined"/>', '')
      .replaceAll('<m:argPr><m:scrLvl m:val="0"/></m:argPr>', '');
    if (!omml.includes('<m:t')) return null;
    return { omml, html: katex.renderToString(latex, { ...options, output: 'html' }) };
  } catch {
    return null;
  }
}

export type WordInsert =
  | { kind: 'formula'; omml: string; originalXml?: string }
  | { kind: 'link'; href: string; text: string }
  | { kind: 'table'; rows: number; columns: number }
  | { kind: 'image'; src: string; alt: string; width: number; height: number };

// Snapshot a collapsed target before a dialog or file picker takes focus.
// Never overwrite a selection or silently insert at the end of another story.
export function insertionPoint(selection: SelectionTarget | null): SelectionTarget | null {
  if (!selection || selection.end.kind !== 'text') return null;
  const story = selection.story ?? selection.end.story;
  if (story && story.storyType !== 'body') return null;
  return { ...selection, start: selection.end };
}

export async function insertWordContent(
  instance: SuperDocInstance,
  target: SelectionTarget,
  item: WordInsert,
) {
  const doc = instance.activeEditor?.doc;
  const point = target.end;
  if (!doc || point.kind !== 'text') throw new Error('请先在正文中放置光标');
  const at = {
    kind: 'inParagraph',
    target: { kind: 'block', nodeType: 'paragraph', nodeId: point.blockId },
    offset: point.offset,
  } as const;
  const options = { changeMode: 'direct' } as const;
  if (item.kind === 'formula') {
    const content = { type: 'ooxml', value: item.omml, namespaces, target } as const;
    if (item.originalXml !== undefined) {
      // Never replace a stale range or turn a failed edit into a duplicate insert.
      const current = await doc.selection.extractOoxml({ at: target });
      if (current.fragment.xml !== item.originalXml) throw new Error('原公式已变化');
      const result = await doc.replace(content, options);
      if (!result.success) throw new Error('公式更新失败');
    } else {
      const result = await doc.insert(content, options);
      if (!result.success) throw new Error('公式插入失败');
    }
  } else if (item.kind === 'link') {
    const result = await doc.hyperlinks.insert(
      {
        target: {
          kind: 'text',
          blockId: point.blockId,
          range: { start: point.offset, end: point.offset },
        },
        link: { destination: { href: item.href } },
        text: item.text,
      },
      options,
    );
    if (!result.success) throw new Error('链接插入失败');
  } else if (item.kind === 'table') {
    const result = await doc.create.table({ at, rows: item.rows, columns: item.columns }, options);
    if (!result.success) throw new Error('表格插入失败');
  } else {
    const result = await doc.create.image(
      { at, src: item.src, alt: item.alt, size: { width: item.width, height: item.height } },
      options,
    );
    if (!result.success) throw new Error('图片插入失败');
  }
}

export type ChartKind = 'bar' | 'line' | 'pie';
export type ChartRow = { label: string; value: string };

export function chartData(rows: ChartRow[], kind: ChartKind) {
  const data = rows.map((row) => ({ name: row.label.trim(), value: Number(row.value) }));
  if (
    !data.length ||
    data.some(({ name, value }, i) => !name || !rows[i].value.trim() || !Number.isFinite(value))
  )
    return null;
  if (kind === 'pie' && (data.some((d) => d.value < 0) || !data.some((d) => d.value > 0)))
    return null;
  return data;
}
