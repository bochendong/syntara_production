import type { SuperDocInstance } from '@superdoc/react';
import { selectionLocked } from '../word-context';
import { AnswerTableBlocks } from './answer-selection';
import { examPaper } from '../problem-bank/ut/paper-size';
import { responseControlTab } from '../problem-bank/response-controls';

type PracticeTab = '试题' | '开始';

// Ignore clicks outside the paper. A code panel or diagram can contain both
// writable controls and read-only instructions, just like a Word table.
export function practiceClickTab(
  root: HTMLElement,
  event: MouseEvent,
  instance: SuperDocInstance,
  locked: Set<string>,
  responseOnly: boolean,
): PracticeTab | undefined {
  const { target, clientX: x, clientY: y } = event;
  if (event.button !== 0 || !(target instanceof Element)) return;
  // Scratch work, feedback and history have no access to the graded answer.
  if (target.closest('.word-scratch-layer')) return '试题';
  if (responseOnly && target.closest('.word-response-body')) return responseControlTab(target);
  if (!target.closest('.ts-root')) return;
  return paperTabAt(root, { x, y }, instance, locked, responseOnly);
}

// Word can already have a caret in the answer before the first interaction.
// Use the actual page position, including clicks passed on by the equation editor.
export function paperTabAt(
  root: HTMLElement,
  { x, y }: { x: number; y: number },
  instance: SuperDocInstance,
  locked: Set<string>,
  responseOnly = false,
): PracticeTab | undefined {
  const contains = (element: Element) => {
    const rect = element.getBoundingClientRect();
    return x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
  };
  const page = Array.from(root.querySelectorAll('.superdoc-page')).find(contains);
  if (!page) return;
  if (responseOnly) return '试题';
  if (!locked.size) return;
  // Empty paper can snap to the last cell. Only use that hit inside the
  // cell bounds. A written matrix may have a separate body below the grid.
  const grid = locked instanceof AnswerTableBlocks ? locked : undefined;
  if (grid) {
    const cell = Array.from(page.querySelectorAll('.ts-tchrome-cell')).find(contains);
    if (cell) {
      const id = cell.querySelector<HTMLElement>('.ts-para[data-block-id]')?.dataset.blockId;
      if (id) return grid.coordinate(id) ? '开始' : '试题';
      const hit = instance.ui.contextMenu.contextAt({ x, y });
      return selectionLocked(hit.position?.target, locked) ? '试题' : '开始';
    }
  }
  const box = !grid && page.querySelector('.word-answer-box');
  if (box) {
    if (!contains(box)) return '试题';
    const label = Array.from(
      page.querySelectorAll('.ts-para.superdoc-structured-content-block[data-block-id]'),
    ).at(-1);
    return label && y < label.getBoundingClientRect().bottom ? '试题' : '开始';
  }
  // The engine does not always resolve a text position on a blank line.
  // The writable body extends from the first answer paragraph on this
  // page to the bottom margin, including the unused paper below the caret.
  const first = Array.from(page.querySelectorAll<HTMLElement>('.ts-para[data-block-id]')).find(
    (p) => !locked.has(p.dataset.blockId!) && !grid?.coordinate(p.dataset.blockId!),
  );
  if (!first) return '试题';
  const bounds = page.getBoundingClientRect();
  const side = (bounds.width * examPaper.side) / examPaper.width;
  const bottom = (bounds.height * examPaper.vertical) / examPaper.height;
  const writable =
    x >= bounds.left + side &&
    x <= bounds.right - side &&
    y >= first.getBoundingClientRect().top &&
    y < bounds.bottom - bottom;
  return writable ? '开始' : '试题';
}
