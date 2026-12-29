import { officePage, officeDocument } from '../word-paste-document';
import {
  browserPasteKey,
  pairedLayout,
  pairBrowserSelection,
  layoutSelection,
  type SelectionLayout,
} from '../word-paste-layout';
import { activeWordLayout, macWordPaste, selectionFile } from '../word-paste-package';
import { parseWordPaste, pasteModes } from '../word-clipboard';
import { maxBytes, capturePaste, isNativeFragment, useFile } from '../word-paste-data';
import { pasteCells } from '../word-paste-cells';
import { cellEndpoints } from '../word-table-selection';
import { wordDocumentTarget } from '../word-shortcuts';
import { selectionLocked } from '../word-context';
import { MAX_CHAT_FILE_BYTES } from '../../data/chat-files';
import { useBundledWordFonts } from '../../data/word-font-export';
import { prepareCellMath } from '../word-cell-math';
import { measureCellMath } from '../word-cell-render';
import type { Pen } from '../../data/paper-ink';
import { clipboardFiles } from '../../lib/clipboard-files';
import { prepareWordFile } from '../word-relationships';
import { picture } from '../WordInsertDialog';
import { insertionPoint, insertWordContent } from '../word-insert';
import { useRef, useState, type RefObject, type ClipboardEvent } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import type { DocumentEditorProps, EditorRefs, EditorFeedback } from './types';

export function useWordPaste({
  props,
  refs: { canvas, editor, version, inkSnapshot },
  feedback: { busy, setBusy, setNotice },
  instance,
  tool,
  blank,
  promptBlocks,
  ready,
  setInstance,
  changed,
}: {
  props: DocumentEditorProps;
  refs: EditorRefs;
  feedback: EditorFeedback;
  instance: SuperDocInstance | null;
  tool?: Pen;
  blank?: File;
  promptBlocks: RefObject<Set<string>>;
  ready: RefObject<boolean>;
  setInstance: (value: SuperDocInstance | null) => void;
  changed: () => void;
}) {
  const { lesson, file, active } = props;
  const workspace = 'answer' in props ? undefined : props;
  const answer = 'answer' in props;
  const { dirty, readOnly = false } = workspace ?? {};
  // A paste into a new, untouched document can carry sections, headers,
  // anchored shapes and styles that cannot be represented by HTML.
  const [mountKey, setMountKey] = useState(0);
  const [selectionDoc, setSelectionDoc] = useState<{
    layout: SelectionLayout;
    applied: boolean;
    revision: number;
  }>();
  const [supplement, setSupplement] = useState(false);
  const [browserPaste, setBrowserPaste] = useState<{
    key: string;
    plain: string;
    message: string;
    revision: number;
  }>();
  const refPicker = useRef<HTMLInputElement>(null);
  const docxInput = useRef<HTMLInputElement>(null);
  const pasting = useRef(false);
  const [layingOutPaste, setLayingOutPaste] = useState(false);
  const pasteChange = useRef(false);
  function openFile(files: File[], completingPaste = false) {
    if (!workspace?.onOpenDocx || readOnly || !active || busy || tool)
      return setNotice('请在可编辑的工作空间文档中打开文件。');
    if (files.length !== 1 || !/[.]docx$/i.test(files[0].name))
      return setNotice('请每次打开一份 .docx 文件。');
    if (!files[0].size || files[0].size > MAX_CHAT_FILE_BYTES)
      return setNotice('请选择非空且不超过 10 MB 的 Word 文档。');
    if (browserPaste && browserPaste.revision === version.current && completingPaste) {
      void supplementFrom(files[0]);
      return;
    }
    workspace.onOpenDocx(files[0]);
  }
  function pasteHistory(action: 'undo' | 'redo') {
    if (
      !selectionDoc ||
      !instance ||
      busy ||
      !active ||
      !!inkSnapshot.current?.marks.length ||
      selectionDoc.applied !== (action === 'undo')
    )
      return;
    const snapshot = selectionDoc;
    const doc = instance.activeEditor?.doc;
    if (!doc) return;
    const revision = version.current;
    void Promise.resolve(doc.history.get())
      .then((history) => {
        if (revision !== version.current || instance !== editor.current?.getInstance()) return;
        if (history.undoDepth || (action === 'redo' && history.redoDepth)) {
          if (action === 'undo') void doc.history.undo();
          else void doc.history.redo();
          return;
        }
        mountSelection(snapshot.layout, !snapshot.applied);
      })
      .catch(() => setNotice('无法恢复粘贴，请稍后再试。'));
  }
  function mountSelection(layout: SelectionLayout, applied: boolean) {
    changed();
    setMountKey((key) => key + 1);
    ready.current = false;
    setInstance(null);
    setSelectionDoc({ layout, applied, revision: version.current });
    setSupplement(applied && layout.incomplete);
  }
  async function supplementFrom(reference: File) {
    const revision = browserPaste?.revision ?? selectionDoc?.revision;
    if (
      !workspace ||
      !instance ||
      busy ||
      !active ||
      version.current !== revision ||
      inkSnapshot.current?.marks.length
    )
      return;
    setNotice('');
    setBusy(true);
    try {
      if (reference.size > MAX_CHAT_FILE_BYTES || !/\.docx$/i.test(reference.name)) throw Error();
      const layout = browserPaste
        ? await pairBrowserSelection(
            await prepareWordFile(
              reference,
              (xml) => prepareCellMath(xml, measureCellMath),
              useBundledWordFonts,
            ),
            workspace.wordScope,
            browserPaste,
          )
        : selectionDoc?.applied
          ? await layoutSelection(selectionDoc.layout.original, workspace.wordScope, reference)
          : undefined;
      if (
        !layout ||
        version.current !== revision ||
        editor.current?.getInstance() !== instance ||
        inkSnapshot.current?.marks.length
      )
        return;
      mountSelection(layout, true);
    } catch {
      setNotice('原稿与复制的完整正文不匹配，文档未更改。');
    } finally {
      setBusy(false);
    }
  }

  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    if (
      event.defaultPrevented ||
      readOnly ||
      tool ||
      !active ||
      !instance ||
      !canvas.current ||
      (answer
        ? !wordDocumentTarget(event.target)
        : (event.target as Element).closest(
            'input,textarea:not([data-v2-ime-host]),dialog,math-field,[role="dialog"]',
          ))
    )
      return;
    const data = event.clipboardData;
    const mode = pasteModes.get(event.nativeEvent) ?? 'source';
    const files = clipboardFiles(data);
    const attachment = files.find((f) => /[.]docx$/i.test(f.name));
    const range = cellEndpoints(instance);
    const selection = instance.ui.selection.getSnapshot();
    const target = selection.selectionTarget;
    const guard =
      answer && (!props.answer.handout || props.answer.table) ? promptBlocks.current : undefined;
    // React capture runs before the canvas listeners, including plain text,
    // native fragments and rectangular clipboard selections.
    if (answer && (selection.status !== 'ready' || selectionLocked(target, guard, range))) {
      event.preventDefault();
      event.stopPropagation();
      return setNotice('题面只读，请在下方作答。');
    }
    const fixedGrid = answer && !!props.answer.table;
    const richGrid = fixedGrid && props.answer.handout;
    if (fixedGrid && (attachment || (!richGrid && mode === 'picture'))) {
      event.preventDefault();
      event.stopPropagation();
      return setNotice('不能将整份文档粘贴进作答格。');
    }
    const blankTarget =
      mode === 'source' &&
      !range &&
      !!workspace &&
      !lesson &&
      !file &&
      !!blank &&
      ((!version.current && !dirty) || selectionDoc?.applied === false) &&
      !busy &&
      !inkSnapshot.current?.marks.length;
    if (attachment && !(blankTarget && files.length === 1)) {
      event.preventDefault();
      event.stopPropagation();
      return openFile(files, true);
    }
    const native = isNativeFragment(data.types);
    if (!fixedGrid && (mode === 'plain' || (mode === 'source' && native && !range))) return;
    const images = files.filter((f) => f.type.startsWith('image/'));
    const source = capturePaste(data, images);
    // Only user-initiated pastes may reuse a previously selected local file.
    const userPaste = event.nativeEvent.isTrusted || pasteModes.has(event.nativeEvent);
    const canUsePackage =
      blankTarget &&
      (!!attachment ||
        (userPaste &&
          !!source.text &&
          !!(source.html || source.rtf || images.length) &&
          macWordPaste()));
    // Native clipboard payloads can contain entire tables. In an answer cell
    // validate the HTML conversion or use the plain text representation.
    if (fixedGrid && (mode === 'plain' || (native && !source.html))) {
      event.preventDefault();
      event.stopPropagation();
      const doc = instance.activeEditor?.doc;
      if (!doc || !source.text || !target) return setNotice('请粘贴文字或公式。');
      void Promise.resolve(
        doc.clipboard.insert(
          {
            target,
            payload: { items: [{ kind: 'string', type: 'text/plain', data: source.text }] },
          },
          { changeMode: 'direct' },
        ),
      )
        .then((result) => {
          if (!result.success) setNotice('粘贴失败，请在作答格内重试。');
        })
        .catch(() => setNotice('粘贴失败，请在作答格内重试。'));
      return;
    }
    if (!source.html && !images.length && mode !== 'picture' && !canUsePackage) {
      // Text and TSV keep their normal editor/rectangular range handlers.
      if (range && source.rtf && /\\(?:pict|mmath|object)\b/i.test(source.rtf)) {
        event.preventDefault();
        event.stopPropagation();
        setNotice(useFile);
      }
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (pasting.current) return setNotice('正在粘贴，请稍候。');
    if (mode === 'picture' && images.length !== 1)
      return setNotice('剪贴板中没有单独的图片，请从 Word 复制为图片。');
    const root = canvas.current;
    const doc = instance.activeEditor?.doc;
    if (!doc || (!range && (selection.status !== 'ready' || !target || !insertionPoint(target))))
      return setNotice('请先在可编辑的正文中点击粘贴位置。');
    const revision = version.current;
    const unchanged = () =>
      editor.current?.getInstance() === instance &&
      root.isConnected &&
      root.getClientRects().length > 0 &&
      !root.closest('[inert],[data-writing]') &&
      revision === version.current &&
      JSON.stringify(target) ===
        JSON.stringify(instance.ui.selection.getSnapshot().selectionTarget) &&
      JSON.stringify(range) === JSON.stringify(cellEndpoints(instance));
    setBrowserPaste(undefined);
    setNotice('');
    pasting.current = true;
    void (async () => {
      if (canUsePackage && target?.start.kind === 'text' && target.start.offset === 0) {
        const selected = await selectionFile(source.text, attachment).catch(() => undefined);
        if (selected) {
          const { blocks } = await doc.extract({});
          if (
            blocks.length === 1 &&
            blocks[0].nodeId === target.start.blockId &&
            !blocks[0].text &&
            !blocks[0].tableContext
          ) {
            const prepared = await prepareWordFile(
              selected,
              (xml) => prepareCellMath(xml, measureCellMath),
              useBundledWordFonts,
            );
            const layout = attachment
              ? { original: selected, display: prepared, hints: new Map(), incomplete: false }
              : await layoutSelection(
                  prepared,
                  userPaste ? workspace.wordScope : '',
                  undefined,
                  userPaste && macWordPaste()
                    ? () => activeWordLayout(selected, source.text)
                    : undefined,
                );
            if (!unchanged() || inkSnapshot.current?.marks.length)
              return setNotice('选区已变化，请重新粘贴。');
            mountSelection(layout, true);
            return;
          }
        }
        if (attachment) return setNotice(useFile);
        if (!source.html && !images.length && source.text) {
          if (!unchanged()) return setNotice('选区已变化，请重新粘贴。');
          const result = await doc.clipboard.insert(
            {
              target,
              payload: { items: [{ kind: 'string', type: 'text/plain', data: source.text }] },
            },
            { changeMode: 'direct' },
          );
          if (!result.success) throw Error(useFile);
          return;
        }
      }
      let request: { key: string; plain: string } | undefined;
      if (
        blankTarget &&
        target?.start.kind === 'text' &&
        target.start.offset === 0 &&
        source.text.trim() &&
        source.text.length <= maxBytes &&
        source.html.length <= maxBytes &&
        /<v:(?:textbox|imagedata)\b|<img\b/i.test(source.html)
      ) {
        const { blocks } = await doc.extract({});
        if (
          blocks.length === 1 &&
          blocks[0].nodeId === target.start.blockId &&
          !blocks[0].text &&
          !blocks[0].tableContext
        ) {
          const key = await browserPasteKey(source.html, source.text);
          if (!unchanged() || inkSnapshot.current?.marks.length)
            return setNotice('选区已变化，请重新粘贴。');
          const paired = userPaste && pairedLayout(workspace.wordScope, key);
          if (paired) return mountSelection(paired, true);
          request = { key, plain: source.text };
        }
      }
      if (
        mode === 'picture' ||
        (!source.html && !source.text.trim() && images.length === 1 && !range)
      ) {
        if (range || !target) return setNotice('请先在单元格内放置图片插入点。');
        const item = await picture(images[0]);
        if (!unchanged()) return setNotice('选区已变化，请重新粘贴。');
        await insertWordContent(instance, target, item, root);
        return;
      }
      if (!source.html) {
        if (source.text.trim() || !images.length) return setNotice(useFile);
        source.html = images.map(() => '<p><img></p>').join('');
      }
      const page =
        blankTarget &&
        blank &&
        target?.start.kind === 'text' &&
        target.start.offset === 0 &&
        source.html.length <= maxBytes &&
        /urn:schemas-microsoft-com|mso-style-name/i.test(source.html) &&
        (source.html.match(/<p\b/gi)?.length ?? 0) >= 3
          ? officePage(source.html)
          : undefined;
      const pasted = await parseWordPaste(doc, source, !!page).catch((error) => {
        if (!request || !unchanged()) throw error;
        setBrowserPaste({ ...request, revision, message: '这次粘贴的格式无法完整读取' });
      });
      if (!pasted) return;
      const { fragment, missingImages, boxes } = pasted;
      if (
        fixedGrid &&
        fragment.blocks.some(
          (block) =>
            block.kind !== 'paragraph' ||
            block.inlines?.some(
              (item) =>
                !(richGrid && item.kind === 'image') &&
                !['text', 'lineBreak', 'math'].includes(item.kind),
            ),
        )
      )
        return setNotice('不能在作答格中嵌套表格或更改题面结构。');
      if (fragment.blocks.length > 30) {
        setLayingOutPaste(true);
        // Allow the browser to paint the status before synchronous table layout.
        await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
      }
      if (!unchanged()) return setNotice('选区已变化，请重新粘贴。');
      if (page && blank && fragment.blocks.length > 1) {
        const { blocks } = await doc.extract({});
        if (
          blocks.length === 1 &&
          !blocks[0].text &&
          !blocks[0].tableContext &&
          target?.start.kind === 'text' &&
          blocks[0].nodeId === target.start.blockId
        ) {
          const assembled = await officeDocument(blank, page, fragment, pasted.backgrounds).catch(
            () => undefined,
          );
          if (assembled) {
            const display = await prepareWordFile(
              assembled,
              (xml) => prepareCellMath(xml, measureCellMath),
              useBundledWordFonts,
            );
            if (!unchanged() || inkSnapshot.current?.marks.length)
              return setNotice('选区已变化，请重新粘贴。');
            mountSelection(
              { original: display, display, hints: new Map(), incomplete: false },
              true,
            );
            if (missingImages || boxes) {
              const message = [
                missingImages && missingImages + ' 张图片未随复制传入',
                boxes && '文本框已转为正文',
              ]
                .filter(Boolean)
                .join('，');
              if (request && missingImages)
                setBrowserPaste({ ...request, revision: version.current, message });
              else setNotice(message);
            }
            return;
          }
        }
      }
      if (range) await pasteCells(instance, root, fragment, mode === 'merge', guard, unchanged);
      else {
        if (!target) throw Error(useFile);
        const result = await doc.clipboard.insert(
          {
            target,
            fragment,
            formattingMode: mode === 'merge' ? 'match-destination' : 'preserve-source',
          },
          { changeMode: 'direct' },
        );
        if (!result.success) throw Error(useFile);
      }
      if (missingImages || boxes) {
        const message = [
          missingImages && missingImages + ' 张图片未随复制传入',
          boxes && '文本框已转为正文',
        ]
          .filter(Boolean)
          .join('，');
        if (request && !inkSnapshot.current?.marks.length)
          setBrowserPaste({ ...request, revision: version.current, message });
        else setNotice(message);
      }
    })()
      .catch((error) =>
        setNotice(
          error instanceof Error && error.message.startsWith('请选中') ? error.message : useFile,
        ),
      )
      .finally(() => {
        pasting.current = false;
        pasteChange.current = false;
        setLayingOutPaste(false);
      });
  }
  // A multi-block paste produces many updates, but only the first should mark the tab dirty.
  function recordChange() {
    if (pasteChange.current && pasting.current) return false;
    pasteChange.current = pasting.current;
    setBrowserPaste(undefined);
    setSupplement(false);
    setSelectionDoc((old) => (old?.applied ? old : undefined));
    return true;
  }
  return {
    onPaste,
    recordChange,
    selectionDoc,
    mountKey,
    supplement,
    setSupplement,
    browserPaste,
    setBrowserPaste,
    refPicker,
    docxInput,
    pasting,
    layingOutPaste,
    openFile,
    pasteHistory,
    supplementFrom,
  };
}
export type PastedSelection = ReturnType<typeof useWordPaste>['selectionDoc'];
