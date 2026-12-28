import { savePython } from '../word-python-docx';
import { removeSelectionHints } from '../word-paste-layout';
import { embedWordFonts } from '../../data/word-font-export';
import { embedInk, pageMarks } from '../word-docx-ink';
import { paperPages, type WordPaper } from '../word-paper';
import { wordInkAnchors } from '../word-ink-pages';
import type { Snapshot } from '../LessonDialog';
import { serializeBook, reconcileEdit } from '../../data/teaching-paper';
import type { ActivityBook } from '../../../../../lib/teaching-activity';
import type { SuperDocInstance } from '@superdoc/react';
import { isHandoutFolder } from '../../lib/course-files';
import type { SaveTarget } from '../WorkspaceSaveDialog';
import type { WordChoice } from '../../../../../lib/word-choice';
import {
  blankStatementMessage,
  hasBlankStatement,
  isFill,
  incomplete,
  type WordQuestion,
} from '../../../../../lib/word-question';
import { checkChoiceRows } from '../../data/choice-rows';
import type { Notebook } from '../useWordPython';
import type { PastedSelection } from './useWordPaste';
import type { EditorRefs, WordEditorProps } from './types';

// Measure anchors against the same editor snapshot as the body. A pristine full-document
// paste retains its original DOCX package until the first edit.
export async function exportWordDocument({
  instance,
  current,
  inkSnapshot,
  editableInk,
  selectionDoc,
  papers,
  insertedIds,
}: {
  instance: SuperDocInstance;
  current: number;
  inkSnapshot: EditorRefs['inkSnapshot'];
  editableInk: boolean;
  selectionDoc: PastedSelection;
  papers: Record<string, WordPaper>;
  insertedIds: string[];
}) {
  const metrics = instance.activeEditor?.pageMetrics;
  const currentInk = inkSnapshot.current?.ready ? inkSnapshot.current.marks : null;
  if (editableInk && !currentInk) throw new Error('正在读取笔迹，请稍后再试。');
  const hasLayers = currentInk?.length || Object.keys(papers).length;
  if (hasLayers && !metrics?.getSnapshot().pages.length) throw new Error('正在分页，请稍后再试。');
  const anchors = hasLayers && metrics ? wordInkAnchors(metrics, insertedIds) : [];
  const strokes = pageMarks(currentInk ?? [], anchors);
  const exported =
    selectionDoc?.applied && selectionDoc.revision === current
      ? selectionDoc.layout.original
      : await instance.export({
          triggerDownload: false,
          commentsType: 'external',
          isFinalDoc: false,
        });
  if (!exported?.size) throw new Error();
  const clean =
    selectionDoc?.applied && selectionDoc.revision !== current
      ? await removeSelectionHints(exported, selectionDoc.layout.hints)
      : exported;
  const blob = await embedInk(clean, instance, strokes, paperPages(anchors, papers));

  return { blob, strokes, anchors, currentInk };
}

export async function downloadWord(
  blob: Blob,
  filename: string,
  notebook: Notebook,
  choices: WordQuestion[],
) {
  const download = notebook.cells.length
    ? (await savePython(new File([blob], filename), notebook.cells, choices)).file
    : blob;
  const url = URL.createObjectURL(await embedWordFonts(download));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function prepareWordSave({
  workspace,
  destination,
  blob,
  lesson,
  notebook,
  choices,
}: {
  workspace: WordEditorProps;
  destination: SaveTarget;
  blob: Blob;
  lesson?: Snapshot;
  notebook: Notebook;
  choices: WordQuestion[];
}) {
  const { readOnly } = workspace;
  const { name, folder, handout } = destination;
  if (readOnly || (folder === '讲义' && !workspace.canManageHandouts))
    throw Error('没有保存讲义的权限。');
  if (handout && (!isHandoutFolder(handout) || folder !== '讲义')) throw Error('无效的讲义位置。');
  const checked = lesson?.book.items.length
    ? await reconcileEdit(lesson, new File([blob], name, { type: lesson.file.type }))
    : undefined;
  const book: ActivityBook = {
    ...(checked?.book ?? lesson?.book ?? { version: 1 as const, items: [] }),
    cells: notebook.cells.length ? notebook.cells : undefined,
    choices: undefined,
    fills: undefined,
  };
  let content: Blob = checked?.file || blob;
  if (book.cells) {
    if (folder !== '讲义') throw Error('代码块请保存到讲义文件夹。');
    if (notebook.busy) throw Error('请等待代码运行结束再保存。');
    const saved = await savePython(
      new File([content], name, { type: content.type }),
      book.cells,
      choices,
    );
    book.cells = saved.cells;
    content = saved.file;
  }
  if (choices.length) {
    if (folder !== '讲义') throw Error('互动题请保存到讲义文件夹。');
    const kept = await checkChoiceRows(
      new File([content], name),
      choices,
      new Set(book.cells?.map((c) => c.id)),
    );
    const singles = kept.filter((q): q is WordChoice => !isFill(q));
    const fills = kept.filter(isFill);
    book.choices = singles.length ? singles : undefined;
    book.fills = fills.length ? fills : undefined;
    if (handout && handout !== '草稿') {
      if (fills.some(hasBlankStatement)) throw Error(blankStatementMessage);
      if (kept.some(incomplete)) throw Error('请设置每题的正确答案，或先保存到草稿。');
      if (book.items.length || book.report) throw Error('含其他互动的讲义请先保存到草稿。');
    }
  }
  const activities = serializeBook(book);

  return { book, content, activities };
}
