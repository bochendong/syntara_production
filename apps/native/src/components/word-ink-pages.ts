import type { PageMetricsHandle } from 'superdoc/ui';
import type { WordDoc } from './word-page-tools';

type Metrics = Pick<PageMetricsHandle, 'pageIndexForBodyTarget' | 'getSnapshot'>;
type Block = Awaited<ReturnType<WordDoc['extract']>>['blocks'][number];

// The insertion point follows the visible sheet, not the last typing caret.
// A single paragraph may continue on the next page. Locate that line in
// document offsets, not by counting DOM text (which may include decorations).
export function nextPageStart(metrics: Metrics, blocks: Block[], next: number) {
  for (const { nodeId, text, tableContext } of blocks) {
    const at = (blockOffset: number) =>
      metrics.pageIndexForBodyTarget({ paraId: nodeId, blockOffset });
    const start = at(0);
    if (start == null) continue;
    if (start < next && (at(text.length) ?? start) < next) continue;
    if (tableContext || start > next) break;
    let low = 0,
      high = text.length;
    if (start < next) {
      while (low < high) {
        const mid = (low + high) >>> 1;
        if ((at(mid) ?? -1) < next) low = mid + 1;
        else high = mid;
      }
    }
    if (at(low) === next) return { nodeId, offset: low };
    break;
  }
  throw new Error('无法安全拆分此页的表格或特殊内容，请在另一页加页。');
}

// Keep original page anchors stable until save. Inserted sheets are keyed
// by the new Word paragraph, so undo never attaches their ink to a neighbour.
export function wordInkAnchors(metrics: Metrics, inserted: readonly string[]) {
  const added = new Map<number, string>();
  for (const paraId of inserted) {
    const index = metrics.pageIndexForBodyTarget({ paraId });
    if (index != null) added.set(index, 'word-added:' + paraId);
  }
  let original = 0;
  return metrics
    .getSnapshot()
    .pages.map(({ pageIndex }) => added.get(pageIndex) ?? 'word:' + ++original);
}
