import { MAX_CHAT_FILE_BYTES } from '../../data/chat-files';
import { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { archiveWordInk } from '../PaperInk';
import { readingKey, type Pen } from '../../data/paper-ink';
import {
  loadWorkspaceFile,
  workspaceLocation,
  importWorkspaceFile,
  saveWorkspaceFile,
} from '../../data/workspace-files';
import { wordFilename } from '../../lib/course-files';
import type { SaveTarget } from '../WorkspaceSaveDialog';
import type { WordQuestion } from '../../../../../lib/word-question';
import type { Notebook } from '../useWordPython';
import type { EditorRefs, DocumentEditorProps, EditorFeedback } from './types';
import type { PastedSelection } from './useWordPaste';
import type { WordCollaboration } from './useWordCollaboration';
import { exportWordDocument, downloadWord, prepareWordSave } from './word-export';

export function useWordSave({
  props,
  refs: { editor, canvas, version, inkSnapshot },
  feedback: { busy, setBusy, setNotice },
  loaded,
  editableInk,
  tool,
  selectionDoc,
  notebook,
  choices,
  collaboration,
}: {
  props: DocumentEditorProps;
  refs: EditorRefs;
  feedback: EditorFeedback;
  loaded: boolean;
  editableInk: boolean;
  tool?: Pen;
  selectionDoc: PastedSelection;
  notebook: Notebook;
  choices: WordQuestion[];
  collaboration: WordCollaboration;
}) {
  const { name, lesson, readAction, onCommit } = props;
  const workspace = 'id' in props ? props : undefined;
  const { dirty, readOnly = false, session, workspaceTime } = workspace ?? {};
  const {
    room,
    outdated,
    wordBase,
    papers,
    insertedIds,
    savedTime,
    setSavedTime,
    setSavedInk,
    setInkHistory,
  } = collaboration;
  const savedVersion = useRef(0);
  const saving = useRef(false);
  const restoreCaret = useRef<HTMLElement | null>(null);
  const inlinePosition = useRef<{
    host: HTMLElement;
    left: number;
    top: number;
    range?: [number, number, 'forward' | 'backward' | 'none'];
  } | null>(null);
  useLayoutEffect(() => {
    const target = restoreCaret.current;
    if (busy || !target) return;
    restoreCaret.current = null;
    const position = inlinePosition.current;
    inlinePosition.current = null;
    if (!props.active || document.activeElement !== document.body) return;
    if (target === canvas.current)
      editor.current?.getInstance()?.focus({ restoreSelection: true, preventScroll: true });
    else if (target.isConnected) {
      target.focus({ preventScroll: true });
      if (position) {
        if (position.range && target instanceof HTMLTextAreaElement)
          target.setSelectionRange(...position.range);
        position.host.scrollTo({ left: position.left, top: position.top, behavior: 'instant' });
      }
    }
  }, [busy, props.active, editor, canvas]);
  const [choosing, setChoosing] = useState(false);
  const [saveError, setSaveError] = useState('');
  const label = name.replace(/\.docx$/i, '');
  const filename = wordFilename(label);
  const [saveAs, setSaveAs] = useState(false);
  const locating = useRef(false);
  async function reloadWord() {
    if (!workspace?.reloadFile || !outdated || dirty || busy || tool) return;
    const before = version.current;
    setBusy(true);
    try {
      const next = await loadWorkspaceFile(workspace.wordScope, workspace.id, workspaceTime);
      if (!editor.current || before !== version.current) return;
      workspace.reloadFile(next);
    } catch {
      setNotice('读取新版失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  }
  async function saveInPlace() {
    if ('bank' in props) {
      if (!props.bank.dirty) return;
      if (canvas.current?.closest('.word-pane')?.querySelector('.we-mode')) {
        setNotice('请先完成或取消公式，再保存题目。');
        return;
      }
      return save();
    }
    if (!workspace || readOnly || !loaded || busy || locating.current) return;
    if (outdated && workspace.onSavedCopy) return chooseFolder(true);
    locating.current = true;
    try {
      const location = await workspaceLocation(workspace.wordScope, workspace.id);
      if (!editor.current) return;
      if (!location) return chooseFolder();
      await save({ name: filename, folder: location.folder });
    } catch {
      setNotice('无法读取保存位置，请重试。');
    } finally {
      locating.current = false;
    }
  }
  function chooseFolder(copy = false) {
    setSaveAs(copy);
    if (!loaded || busy) return;
    setNotice('');
    setSaveError('');
    setChoosing(true);
  }

  // Switching modes must use the same export and anchor validation as an
  // ordinary save. Never open a stale reader if the transaction fails.
  useImperativeHandle(readAction, () => () => {
    if (busy || choosing) return;
    if (canvas.current?.closest('.word-pane')?.querySelector('.we-mode')) {
      setNotice('请先在公式选项里完成或取消公式，再切换到阅读');
      return;
    }
    if (workspace?.newHandout && workspace.canManageHandouts && !readOnly) {
      // Preview never publishes an unsaved handout.
      void save({ name: filename, folder: '讲义', handout: '草稿' }, true);
    } else if (dirty || version.current !== savedVersion.current) {
      void save({ name: filename, folder: '讲义' }, true);
    } else if (lesson) {
      onCommit?.(lesson);
    }
  });

  async function save(destination?: SaveTarget, readAfter = false) {
    const instance = editor.current?.getInstance();
    if (!instance || busy || !loaded || saving.current) return;
    saving.current = true;
    // The editor is inert while serializing, which blurs its input even on Cmd+S.
    if ((lesson || 'bank' in props) && !readAfter && canvas.current) {
      const focused = canvas.current.ownerDocument.activeElement;
      if (canvas.current.contains(focused)) {
        // Inline question fields share the canvas but own their text selection.
        if (focused instanceof HTMLElement && focused.closest('.wq-layer')) {
          restoreCaret.current = focused;
          const host = canvas.current.querySelector<HTMLElement>('.superdoc__sub-document');
          if (host)
            inlinePosition.current = {
              host,
              top: host.scrollTop,
              left: host.scrollLeft,
              range:
                focused instanceof HTMLTextAreaElement
                  ? [focused.selectionStart, focused.selectionEnd, focused.selectionDirection]
                  : undefined,
            };
        } else restoreCaret.current = canvas.current;
      } else if (
        focused instanceof HTMLElement &&
        focused.matches('input,select') &&
        canvas.current.closest('.word-pane')?.contains(focused)
      )
        restoreCaret.current = focused;
    }
    const current = version.current;
    setBusy(true);
    setNotice('');
    try {
      const { blob, strokes, anchors, currentInk } = await exportWordDocument({
        instance,
        current,
        inkSnapshot,
        editableInk,
        selectionDoc,
        papers,
        insertedIds,
      });
      if ('bank' in props) {
        if (current !== version.current) throw Error('题目已变化，请重新保存。');
        await props.bank.save(blob, choices);
        if (current !== version.current) props.bank.changed();
        return;
      }
      if (!destination) {
        await downloadWord(blob, filename, notebook, choices);
        setNotice('已请求下载，请检查下载列表');
      } else {
        if (!workspace) return;
        const { id, wordScope, onRename, onSaved, onDirty } = workspace;
        const { name, folder } = destination;
        const { handout, copy: saveCopy } = destination;

        const { book, content, activities } = await prepareWordSave({
          workspace,
          destination,
          blob,
          lesson,
          notebook,
          choices,
        });
        const switchFile = saveCopy || !!handout !== !!workspace.newHandout;
        if (handout || switchFile) {
          if (switchFile && !workspace.onSavedCopy) throw Error('当前工作空间不支持另存为。');

          if (handout && content.size > MAX_CHAT_FILE_BYTES)
            throw Error('讲义大小不能超过 10 MB，请缩小图片后重试。');
          if (current !== version.current) throw Error('内容已变化，请重新保存。');
          const nextId = switchFile ? (handout ? 'handout:' : '') + crypto.randomUUID() : id;
          let saved = new File([content], name, {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          });
          if (handout) {
            await importWorkspaceFile(wordScope, saved, '讲义', 'doc', [], {
              canManage: !!workspace.canManageHandouts,
              destination: handout,
              newDocumentId: nextId,
              activities,
              templated: lesson?.record.templated,
            });
          } else {
            const time = await saveWorkspaceFile(wordScope, nextId, name, saved, folder, 'doc');
            saved = new File([saved], name, { type: saved.type, lastModified: time });
          }
          setChoosing(false);
          if (current !== version.current) {
            setNotice('已保存副本，当前文档仍有新修改。');
            return;
          }
          if (switchFile) workspace.onSavedCopy?.(nextId, saved, folder, handout);
          else {
            onRename(id, name);
            onDirty(id, false);
            if (readAfter) onCommit?.();
            onSaved(folder, handout);
          }
          return;
        }
        // A peer can finish a stroke while SuperDoc is exporting. Don't
        // advance the document version with a stale overlay.
        if (room && current !== version.current) throw Error('正文已更新，请重新保存。');
        if (wordBase && currentInk !== inkSnapshot.current?.marks)
          throw Error('笔迹已更新，请重新保存。');
        const savedAt = await saveWorkspaceFile(
          wordScope,
          id,
          name,
          content,
          folder,
          'doc',
          lesson
            ? {
                expected: lesson.record.savedAt,
                activities,
              }
            : undefined,
          editableInk && workspaceTime !== undefined ? savedTime : undefined,
        );
        if (!editor.current) return;
        if (editableInk) {
          setSavedInk({ embedded: strokes, anchors });
          setSavedTime(savedAt);
        }
        let inkCopyFailed = false;
        if (editableInk) {
          const scope = readingKey(wordScope, id, savedAt, 'teacher');
          await archiveWordInk(scope, name, strokes).catch(() => {
            inkCopyFailed = true;
          });
          setInkHistory(scope);
        }
        const unchanged = current === version.current;
        if (unchanged) {
          savedVersion.current = current;
          // Retain the exact committed bytes without replacing a live editor's input.
          if (session && !lesson)
            session.saved = new File([content], name, {
              type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              lastModified: savedAt,
            });
        }
        if (lesson) {
          const file = new File([content], name, { type: lesson.file.type });
          const next = { file, book, record: { ...lesson.record, savedAt, activities, name } };
          if (readAfter && unchanged) {
            onRename(id, name);
            onDirty(id, false);
            onCommit?.(next);
            return;
          }
          onCommit?.(next, true);
        } else onCommit?.();
        onRename(id, name);
        setNotice(
          inkCopyFailed
            ? '笔迹已写入 Word，本机笔记历史未能更新。'
            : unchanged && lesson && !choosing
              ? ''
              : unchanged
                ? strokes.length
                  ? '正文和笔迹已保存到 Word'
                  : '已保存到工作空间'
                : '已保存，仍有新的修改未保存',
        );
        // An in-place save must not navigate from 草稿 to its parent or focus the tab strip.
        if (!lesson) onSaved(folder);
        setChoosing(false);
        if (unchanged) onDirty(id, false);
      }
    } catch (e) {
      if (readAfter)
        setNotice(e instanceof Error && e.message ? e.message : '保存失败，已保留编辑内容。');
      else if (destination && choosing)
        setSaveError(e instanceof Error && e.message ? e.message : '本机保存失败，请重试。');
      else
        setNotice(
          e instanceof Error && e.message
            ? e.message
            : destination
              ? '保存失败，请重试。'
              : 'bank' in props
                ? '保存题目失败，请重试。'
                : '导出失败，请重试。',
        );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return {
    filename,
    label,
    save,
    saveInPlace,
    chooseFolder,
    choosing,
    setChoosing,
    saveAs,
    saveError,
    reloadWord,
    locating,
  };
}
