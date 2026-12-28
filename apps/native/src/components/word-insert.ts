import type { SuperDocInstance } from '@superdoc/react';
import type { SelectionTarget } from 'superdoc/ui';
import katex from 'katex';
import { mml2omml } from 'mathml2omml';

const namespaces = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  m: 'http://schemas.openxmlformats.org/officeDocument/2006/math',
};

// The OMML converter flattens these variants into ordinary letters. On a
// locked prompt, preserve the distinction between a variable R and the set ℝ.
const alphabets = {
  'double-struck': Array.from('𝔸𝔹ℂ𝔻𝔼𝔽𝔾ℍ𝕀𝕁𝕂𝕃𝕄ℕ𝕆ℙℚℝ𝕊𝕋𝕌𝕍𝕎𝕏𝕐ℤ'),
  script: Array.from('𝒜ℬ𝒞𝒟ℰℱ𝒢ℋℐ𝒥𝒦ℒℳ𝒩𝒪𝒫𝒬ℛ𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵'),
};

function promptSymbols(math: string) {
  // The converter trims text nodes before decoding XML character references.
  // Preserve KaTeX's non-breaking spaces at the edges of \text{if } and peers.
  return math
    .replaceAll('\u00a0', '&#160;')
    .replace(
      /<mi mathvariant="(double-struck|script)">([A-Z])<\/mi>/g,
      (_, variant: keyof typeof alphabets, letter: string) =>
        '<mi mathvariant="normal">' + alphabets[variant][letter.charCodeAt(0) - 65] + '</mi>',
    );
}

export function equation(source: string, mode?: 'prompt') {
  // Printed derivatives may use Unicode primes copied from the source PDF.
  // Normalize the prompt only, preserving input from the equation editor.
  const latex =
    mode === 'prompt' ? source.trim().replaceAll('′', "'").replaceAll('″', "''") : source.trim();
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
      .replace(/<annotation\b[\s\S]*?<\/annotation>/g, '')
      // The converter drops whitespace-only mtext. Each mspace becomes
      // an explicit Office Math run with xml:space="preserve".
      .replace(/<mtext>(\u00a0+)<\/mtext>/g, (_, spaces: string) =>
        '<mspace width="0.22em"/>'.repeat(spaces.length),
      );
    if (!math || math.includes('<merror')) return null;
    // Flatten nested KaTeX operators before conversion and omit invalid optional styles.
    const omml = mml2omml(
      (mode === 'prompt' ? promptSymbols(math) : math)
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
    return { omml, math, html: katex.renderToString(latex, { ...options, output: 'html' }) };
  } catch {
    return null;
  }
}

// Keep the paragraph and adjacent text, including a neighbouring math run.
// Re-read the original fragment before destructive edits, just as for replace.
export async function removeEquation(
  instance: SuperDocInstance,
  target: SelectionTarget,
  originalXml: string,
) {
  const doc = instance.activeEditor?.doc;
  if (
    !doc ||
    target.start.kind !== 'text' ||
    target.end.kind !== 'text' ||
    target.start.blockId !== target.end.blockId ||
    target.start.offset >= target.end.offset
  )
    throw new Error('缺少公式位置');
  const current = await doc.selection.extractOoxml({ at: target });
  if (current.fragment.xml !== originalXml) throw new Error('原公式已变化');
  const result = await doc.delete({ target, behavior: 'exact' }, { changeMode: 'direct' });
  if (!result.success) throw new Error('删除公式失败');
  return { ...target, end: target.start };
}

export type EquationRow = { omml: string; source: string; line?: number };

// A top-level Return produces independent, editable math runs. Keep the
// paragraph prefix, suffix and original-XML guard, with one undo for the edit.
export async function insertEquationRows(
  instance: SuperDocInstance,
  target: SelectionTarget,
  rows: (EquationRow & { length: number })[],
  originalXml?: string,
  applySpacing?: (positions: { blockId: string; line?: number }[]) => Promise<void>,
  mixed = false,
  paragraphs?: { ids: readonly string[]; length: number; mathLength: number },
  inCell = false,
) {
  const doc = instance.activeEditor?.doc;
  if (!doc || (!rows.length && !mixed) || target.start.kind !== 'text')
    throw new Error('缺少公式位置');
  const first = rows.findIndex((row) => row.omml);
  if (first < 0 && rows.length) throw new Error('空公式');
  const history =
    mixed || rows.length > 1 || (applySpacing && rows.some((row) => row.line))
      ? doc.history
      : undefined;
  const depth = (await history?.get())?.undoDepth;
  const group = await history?.beginGroup();
  let written = false;
  let complete = false;
  let point = target.start;
  const positions = [];
  try {
    // Write the first nonempty row against the original selection before
    // splitting, even if Enter was pressed at the very start of the run.
    // A text + math range isn't a single replaceable OMML node. Delete
    // only the validated range and reinsert within the same undo group.
    let at = target;
    if (mixed) {
      if (!originalXml || !group) throw new Error('无法确认选区');
      if (target.end.kind !== 'text') throw new Error('无效选区');
      if (target.start.blockId === target.end.blockId) {
        at = await removeEquation(instance, target, originalXml);
      } else {
        const ids = paragraphs?.ids;
        const current = await doc.selection.extractOoxml({ at: target });
        if (
          !paragraphs ||
          !ids ||
          ids[0] !== target.start.blockId ||
          ids.at(-1) !== target.end.blockId ||
          current.fragment.xml !== originalXml
        )
          throw new Error('原选区已变化');
        at = { ...target, end: target.start };
        const last = target.end;
        // Joining paragraphs destroys the paragraph boundary in grouped
        // math undo. Keep the unselected tail as a native inline fragment.
        const block = (nodeId: string) =>
          ({ kind: 'block', nodeType: 'paragraph', nodeId }) as const;
        // blocks.delete refuses paragraphs containing Office Math. Remove
        // the already validated original equation before dropping its block.
        if (paragraphs.mathLength) {
          const start = { ...last, offset: last.offset - paragraphs.mathLength };
          if (start.offset < 0) throw new Error('原式已变化');
          const result = await doc.delete(
            { target: { ...target, start }, behavior: 'exact' },
            { changeMode: 'direct' },
          );
          if (!result.success) throw new Error('删除原式失败');
          written = true;
        }
        const tailStart = last.offset - paragraphs.mathLength;
        const { node } = await doc.getNode(block(last.blockId));
        const p =
          node.kind === 'paragraph'
            ? node.paragraph
            : node.kind === 'heading'
              ? node.heading
              : null;
        if (!p || p.breaks?.length) throw new Error('段落不可用');
        let offset = 0;
        const tail = [];
        for (const child of p.inlines) {
          if (child.kind === 'run') {
            const text = child.run.text.slice(Math.max(0, tailStart - offset));
            if (text) {
              const { fonts, ...props } = child.run.props ?? {};
              const family = /[㐀-鿿]/u.test(text) ? fonts?.eastAsia : undefined;
              if (fonts)
                props.fontFamily ??= family ?? fonts.ascii ?? fonts.hAnsi ?? fonts.eastAsia;
              tail.push({ kind: 'run' as const, run: { ...child.run, text, props } });
            }
            offset += child.run.text.length;
          } else throw new Error('选区含其他对象');
        }
        if (offset < tailStart) throw new Error('选区已变化');
        if (paragraphs.length) {
          const end = { ...target.start, offset: target.start.offset + paragraphs.length };
          const del = await doc.delete(
            { target: { ...target, end }, behavior: 'exact' },
            { changeMode: 'direct' },
          );
          if (!del.success) throw new Error('删除选区失败');
          written = true;
        }
        if (tail.length) {
          const result = await doc.replace(
            { target: at, content: { kind: 'paragraph', paragraph: { inlines: tail } } },
            { changeMode: 'direct' },
          );
          if (!result.success) throw new Error('无法保留段尾');
          written = true;
        }
        for (const id of ids.slice(1)) {
          const removed = await doc.blocks.delete({ target: block(id) }, { changeMode: 'direct' });
          if (!removed.success) throw new Error('删除段落失败');
          written = true;
        }
      }
      written = true;
    }
    if (!rows.length) {
      complete = true;
      return { positions: [], selection: at };
    }
    await insertWordContent(instance, at, {
      kind: 'formula',
      omml: rows[first].omml,
      originalXml: mixed ? undefined : originalXml,
      ...(inCell ? { inCell } : {}),
    });
    written = true;
    for (const [index, row] of rows.entries()) {
      if (index > 0) {
        const result = await doc.blocks.split(
          {
            target: { kind: 'block', nodeType: 'paragraph', nodeId: point.blockId },
            offset: point.offset,
          },
          { changeMode: 'direct' },
        );
        if (!result.success) throw new Error('公式换行失败');
        point = { ...point, blockId: result.inserted.nodeId, offset: 0 };
      }
      if (index > first && row.omml) {
        await insertWordContent(
          instance,
          { kind: 'selection', start: point, end: point },
          { kind: 'formula', omml: row.omml, ...(inCell ? { inCell } : {}) },
        );
      }
      positions.push({ blockId: point.blockId, line: row.line });
      point = { ...point, offset: point.offset + row.length };
    }
    await applySpacing?.(positions);
    complete = true;
    return { positions, selection: { ...target, end: point } };
  } finally {
    if (history && group) {
      const result = await history.endGroup(group);
      if (
        !complete &&
        written &&
        result.closed &&
        depth !== undefined &&
        (await history.get()).undoDepth === depth + 1
      )
        await history.undo();
    }
  }
}

export type WordInsert =
  | { kind: 'formula'; omml: string; originalXml?: string; inCell?: boolean }
  | { kind: 'link'; href: string; text: string }
  | {
      kind: 'table';
      rows: number;
      columns: number;
      fit?: 'fitContents' | 'fixedWidth' | 'fitWindow';
      widthCm?: number;
    }
  | { kind: 'image'; src: string; alt: string; width: number; height: number };

// Snapshot a collapsed target before a dialog or file picker takes focus.
// Never overwrite a selection or silently insert at the end of another story.
export function insertionPoint(selection: SelectionTarget | null): SelectionTarget | null {
  if (!selection || selection.end.kind !== 'text') return null;
  const story = selection.story ?? selection.end.story;
  if (story && story.storyType !== 'body') return null;
  return { ...selection, start: selection.end };
}

// Document pixels, independent of viewport zoom. Never upscale a small original.
export function fitPicture(width: number, height: number, available: number, pageHeight: number) {
  const scale = Math.min(1, available / width, pageHeight / height);
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function insertWordContent(
  instance: SuperDocInstance,
  target: SelectionTarget,
  item: WordInsert,
  canvas?: HTMLElement | null,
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
    }
    if (item.inCell) {
      // The generic OOXML writer rejects inline content inside a table.
      // Use the structured in-memory paste API at the same validated range.
      const pasted = await doc.clipboard.insert(
        {
          target,
          fragment: {
            kind: 'superdoc.clipboard.fragment',
            version: 'v2.2',
            blocks: [{ kind: 'paragraph', runs: [], inlines: [{ kind: 'math', omml: item.omml }] }],
          },
        },
        options,
      );
      if (!pasted.success) throw new Error('单元格公式写入失败');
    } else if (item.originalXml !== undefined) {
      const result = await doc.replace(content, options);
      if (!result.success) throw new Error('公式更新失败');
    } else {
      const result = await doc.insert(content, options);
      if (!result.success) throw new Error('公式插入失败');
    }
  } else if (item.kind === 'link') {
    const start = target.start;
    if (start.kind !== 'text' || start.blockId !== point.blockId)
      throw new Error('无法跨段添加链接');
    const range = {
      start: Math.min(start.offset, point.offset),
      end: Math.max(start.offset, point.offset),
    };
    const at = { kind: 'text' as const, blockId: point.blockId, range };
    const link = { destination: { href: item.href } };
    const result =
      range.start === range.end
        ? await doc.hyperlinks.insert({ target: at, link, text: item.text }, options)
        : await doc.hyperlinks.wrap({ target: at, link }, options);
    if (!result.success) throw new Error('链接插入失败');
  } else if (item.kind === 'table') {
    const result = await doc.create.table({ at, rows: item.rows, columns: item.columns }, options);
    if (!result.success) throw new Error('表格插入失败');
    return result.table?.nodeId;
  } else {
    const paragraphs = canvas?.querySelectorAll<HTMLElement>(
      '.ts-para[data-block-id="' + CSS.escape(point.blockId) + '"]',
    );
    const paragraph =
      paragraphs &&
      ([...paragraphs].find((p) => p.offsetWidth && !p.closest('.ts-table-origins')) ??
        [...paragraphs].find((p) => p.offsetWidth));
    const page = paragraph?.closest<HTMLElement>('.ts-page');
    const width = parseFloat(paragraph?.style.width ?? '') || paragraph?.clientWidth || item.width;
    const section = page
      ? await (await import('./word-page-tools')).sectionAt(doc, point).catch(() => undefined)
      : undefined;
    const height = page
      ? page.clientHeight - 96 * ((section?.margins?.top ?? 1) + (section?.margins?.bottom ?? 1))
      : item.height;
    const size = fitPicture(item.width, item.height, width, height > 0 ? height : item.height);
    const result = await doc.create.image({ at, src: item.src, alt: item.alt, size }, options);
    if (!result.success) throw new Error('图片插入失败');
    canvas?.dispatchEvent(new CustomEvent('word-picture-insert', { detail: result.image?.nodeId }));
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
