import type { SuperDocInstance } from '@superdoc/react';
import type { SelectionTarget } from 'superdoc/ui';
import { nextPageStart } from './word-ink-pages';
import { cellGroup } from './word-table';

export type WordDoc = NonNullable<NonNullable<SuperDocInstance['activeEditor']>['doc']>;
type Section = Awaited<ReturnType<WordDoc['sections']['list']>>['items'][number];
type Point = Extract<SelectionTarget['end'], { kind: 'text' }>;
export type Part = 'header' | 'footer';
export type Design = 'blank' | 'title' | 'columns';
const direct = { changeMode: 'direct' } as const;
export function ensure(result: { success: boolean; failure?: { code: string } }) {
  if (!result.success && result.failure?.code !== 'NO_OP')
    throw new Error('无法在当前位置完成操作。');
}
const block = (nodeId: string) => ({ kind: 'block', nodeType: 'paragraph', nodeId }) as const;
const run = (text: string) => ({ kind: 'run' as const, run: { text } });
const tab = () => ({ kind: 'tab' as const, tab: {} });
export async function sectionAt(doc: WordDoc, point?: Point) {
  const sections = (await doc.sections.list({})).items;
  if (sections.length === 1) return sections[0];
  const i = (await doc.extract({})).blocks.findIndex((b) => b.nodeId === point?.blockId);
  const section = sections.find(
    (s) => i >= s.range.startParagraphIndex && i <= s.range.endParagraphIndex,
  );
  if (!section) throw new Error('请先在需要编辑的节中放置光标。');
  return section;
}

export async function pageFlow(doc: WordDoc, point: Point, mode: 'break' | 'blank' | 'remove') {
  let position = point;
  await cellGroup(doc, async () => {
    const flow = async (nodeId: string, enabled = true) =>
      ensure(
        await doc.format.paragraph.setFlowOptions(
          { target: block(nodeId), pageBreakBefore: enabled },
          direct,
        ),
      );
    if (mode === 'remove') return flow(point.blockId, false);
    const split = async (p: Point) => {
      const result = await doc.blocks.split({ target: block(p.blockId), offset: p.offset }, direct);
      if (!result.success) throw new Error('当前段落无法分页。');
      return { ...p, blockId: result.inserted.nodeId, offset: 0 };
    };
    // A blank page at the start needs only one new paragraph. In the
    // middle, isolate it from both the preceding and following text.
    if (mode === 'blank' && point.offset === 0) {
      const first = (await doc.extract({})).blocks[0];
      if (first?.nodeId !== point.blockId) await flow(point.blockId);
      await flow((await split(point)).blockId);
      return;
    }
    position = await split(point);
    if (mode === 'blank') await flow((await split(position)).blockId);
    await flow(position.blockId);
  });
  return position;
}

// Number of sheets preceding the new page. Zero inserts before the first sheet.
export async function insertDrawingPage(instance: SuperDocInstance, page: number) {
  const doc = instance.activeEditor?.doc;
  const metrics = instance.activeEditor?.pageMetrics;
  const count = metrics?.getSnapshot().pages.length;
  if (!doc || !metrics || !count || page < 0 || page > count) throw new Error('请先滚动到正文页。');
  const next = page === count ? null : nextPageStart(metrics, (await doc.extract({})).blocks, page);
  let id = '';
  await cellGroup(doc, async () => {
    let following = next && block(next.nodeId);
    if (following && next?.offset) {
      const split = await doc.blocks.split({ target: following, offset: next.offset }, direct);
      if (!split.success) throw new Error('无法在此处拆分段落。');
      following = block(split.inserted.nodeId);
    }
    const result = await doc.create.paragraph(
      { at: following ? { kind: 'before', target: following } : { kind: 'documentEnd' } },
      direct,
    );
    if (!result.success) throw new Error('无法添加空白页。');
    id = result.paragraph.nodeId;
    for (const target of [page ? block(id) : null, following]) {
      if (target)
        ensure(
          await doc.format.paragraph.setFlowOptions({ target, pageBreakBefore: true }, direct),
        );
    }
  });
  return id;
}

export async function addCover(doc: WordDoc, title: string, subtitle: string) {
  const first = (await doc.extract({})).blocks[0];
  if (!first || first.tableContext || !['paragraph', 'heading'].includes(first.type))
    throw new Error('请在文档开头保留一个正文段落后再插入封面。');
  const target = block(first.nodeId);
  const row = (text: string, large: boolean) => ({
    kind: 'paragraph' as const,
    paragraph: {
      props: { alignment: 'center' as const, spacing: { before: large ? 160 : 12, after: 10 } },
      inlines: [
        { kind: 'run' as const, run: { text, props: { bold: large, fontSize: large ? 30 : 16 } } },
      ],
    },
  });
  await cellGroup(doc, async () => {
    ensure(
      await doc.insert(
        {
          target,
          placement: 'before',
          content: [row(title, true), ...(subtitle ? [row(subtitle, false)] : [])],
        },
        direct,
      ),
    );
    ensure(await doc.format.paragraph.setFlowOptions({ target, pageBreakBefore: true }, direct));
  });
}

export function slot(section: Section, kind: Part) {
  return {
    kind: 'headerFooterSlot',
    section: section.address,
    variant: 'default',
    headerFooterKind: kind,
  } as const;
}
export async function readPart(doc: WordDoc, section: Section, kind: Part) {
  const target = slot(section, kind);
  const resolved = await doc.headerFooters.resolve({ target });
  if (resolved.status === 'none') return null;
  const story = { kind: 'story', storyType: 'headerFooterPart', refId: resolved.refId } as const;
  const { items } = await doc.find({
    select: { type: 'node', nodeType: 'paragraph' },
    in: story,
    limit: 1,
    options: { includeResolved: true },
  });
  const first = items[0];
  if (!first || first.address.kind !== 'block' || first.node.kind !== 'paragraph')
    throw new Error('无法读取该页眉或页脚。');
  const para = first.node.paragraph;
  const text = para.inlines
    .map((n) => (n.kind === 'run' ? n.run.text : n.kind === 'tab' ? '\t' : ''))
    .join('');
  // Dynamic fields can appear as plain runs in the projected paragraph.
  // Inspect the original fragment so an edit never flattens a live PAGE field.
  let prepend = para.inlines.some((n) => n.kind !== 'run' && n.kind !== 'tab');
  if (!prepend && text) {
    const start = { kind: 'text', blockId: first.address.nodeId, offset: 0, story } as const;
    try {
      const source = await doc.selection.extractOoxml({
        at: { kind: 'selection', story, start, end: { ...start, offset: text.length } },
      });
      prepend = /<w:(?:fldSimple|fldChar|instrText|drawing|sdt|hyperlink|pict)\b/.test(
        source.fragment.xml,
      );
    } catch {
      prepend = true;
    }
  }
  return {
    story,
    refId: resolved.refId,
    first: first.address,
    prepend,
    text: prepend ? '' : text,
    design: text.includes('\t')
      ? ('columns' as const)
      : para.props?.alignment === 'center'
        ? ('title' as const)
        : ('blank' as const),
    inherited: resolved.status === 'inherited',
  };
}

export async function writePart(
  doc: WordDoc,
  section: Section,
  kind: Part,
  design: Design,
  values: string[],
  prior: Awaited<ReturnType<typeof readPart>>,
) {
  const target = slot(section, kind);
  const hf = doc.headerFooters;
  const width =
    72 *
    ((section.pageSetup?.width ?? 8.5) -
      (section.margins?.left ?? 1) -
      (section.margins?.right ?? 1));
  const columns = design === 'columns';
  const content = {
    kind: 'paragraph' as const,
    paragraph: {
      props: {
        alignment: design === 'title' ? ('center' as const) : ('left' as const),
        ...(columns
          ? {
              tabs: [
                {
                  kind: 'set' as const,
                  position: Math.round(width / 2),
                  alignment: 'center' as const,
                },
                { kind: 'set' as const, position: Math.round(width), alignment: 'right' as const },
              ],
            }
          : {}),
      },
      inlines: columns
        ? [run(values[0]), tab(), run(values[1]), tab(), run(values[2])]
        : [run(values[0])],
    },
  };
  const current = await hf.resolve({ target });
  if ((current.status === 'none' ? undefined : current.refId) !== prior?.refId)
    throw new Error('文档已变化，请重新打开菜单。');
  // A newly created part is private until refs.set. Make an inherited
  // part independent before editing it so earlier sections stay unchanged.
  const fresh = !prior || prior.inherited;
  const created = fresh
    ? await hf.parts.create({ kind, ...(prior ? { sourceRefId: prior.refId } : {}) }, direct)
    : null;
  if (created && !created.success) throw new Error('未能创建页眉或页脚。');
  const story = created
    ? ({ kind: 'story', storyType: 'headerFooterPart', refId: created.refId } as const)
    : prior?.story;
  if (!story) throw new Error('未能定位页眉或页脚。');
  try {
    const address = created
      ? (await doc.find({ select: { type: 'node', nodeType: 'paragraph' }, in: story, limit: 1 }))
          .items[0]?.address
      : prior?.first;
    if (address?.kind !== 'block') throw new Error('无法定位首段。');
    if (prior?.prepend)
      ensure(
        await doc.insert({ target: address, in: story, placement: 'before', content }, direct),
      );
    else ensure(await doc.replace({ target: address, in: story, content }, direct));
    if (created) ensure(await hf.refs.set({ target, refId: created.refId }, direct));
  } catch (e) {
    if (created)
      await Promise.resolve(
        hf.parts.delete({ target: { kind: 'headerFooterPart', refId: created.refId } }, direct),
      ).catch(() => undefined);
    throw e;
  }
}
