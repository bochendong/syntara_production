import { useMemo, useEffect, useEffectEvent, useState } from 'react';
import { warmWordWorker, wordRoom } from '../../data/word-room';
import { paperLabels, type WordPaper } from '../word-paper';
import type { WordBase } from '../../data/word-ink-sync';
import { readingKey, type Pen } from '../../data/paper-ink';
import type { SuperDocInstance } from '@superdoc/react';
import type { WordEditorProps } from './types';
import type { WordDocument } from './useWordDocument';

export function useWordCollaboration({
  workspace,
  instance,
  editorFile,
  selectionDoc,
  document: { copy, editableInk },
  tool,
  changed,
}: {
  workspace?: WordEditorProps;
  instance: SuperDocInstance | null;
  editorFile?: File;
  selectionDoc: boolean;
  document: WordDocument;
  tool?: Pen;
  changed: () => void;
}) {
  const { file, syncLabel } = workspace ?? {};
  // Keep the source scope for legacy scratch sheets. Saving only advances
  // the history pointer, so the current pen/page undo stack stays alive.
  const [inkHistory, setInkHistory] = useState<string>();
  const inkVersion = file?.lastModified;
  const [savedTime, setSavedTime] = useState(inkVersion);
  const [savedInk, setSavedInk] = useState<Pick<WordBase, 'embedded' | 'anchors'>>();
  const liveWorkspace =
    editableInk && !workspace?.newHandout && syncLabel ? workspace?.wordScope : undefined;
  const liveId = workspace?.id;
  // Pin the editor and worker to the opened file. Changing a save stamp must
  // not remount SuperDoc, discard the caret or interrupt an IME composition.
  const [offline, setOffline] = useState(false);
  const [bodyStatus, setBodyStatus] = useState('');
  const [initialRoom] = useState(() =>
    wordRoom(
      editableInk && !workspace?.newHandout ? workspace?.wordScope : undefined,
      liveId,
      inkVersion,
    ),
  );
  const room = offline || selectionDoc ? undefined : initialRoom;
  const documentSource = useMemo(
    () =>
      room && editorFile ? { data: editorFile, collaboration: room.collaboration } : editorFile,
    [room, editorFile],
  );
  const wordBase = useMemo<WordBase | undefined>(
    () =>
      liveWorkspace && liveId && savedTime !== undefined
        ? {
            workspace: liveWorkspace,
            id: liveId,
            version: savedTime,
            embedded: savedInk?.embedded ?? copy?.marks,
            anchors: savedInk?.anchors,
            body: room?.send,
          }
        : undefined,
    [liveWorkspace, liveId, savedTime, savedInk, copy?.marks, room],
  );
  const workspaceTime = workspace?.workspaceTime;
  const outdated =
    editableInk &&
    !workspace?.newHandout &&
    workspaceTime !== undefined &&
    savedTime !== undefined &&
    savedTime !== workspaceTime;
  const [insertedPages, setInsertedPages] = useState<Record<string, WordPaper>>({});
  const remoteChange = useEffectEvent(() => changed());
  const remoteWhileWriting = useEffectEvent(() => {
    if (tool) changed();
  });
  useEffect(() => {
    if (!room) return;
    return room.listen(({ data }) => {
      if (data.status !== undefined) setBodyStatus(data.status);
      if (data.pages) {
        const entries = Object.entries(data.pages as Record<string, WordPaper>).filter(
          ([key, paper]) =>
            /^word-added:[a-zA-Z0-9_-]{1,128}$/.test(key) && Object.hasOwn(paperLabels, paper),
        );
        if (entries.length)
          setInsertedPages((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
      }
      if (data.restored) remoteChange();
    });
  }, [room]);
  useEffect(() => {
    if (!room || !instance) return;
    room.send({ ready: true });
    return instance.ui.document.onChange((change) => {
      if (change.cause === 'remote') remoteWhileWriting();
    });
  }, [room, instance]);
  const visible = workspace?.visible !== false && !outdated;
  useEffect(() => {
    if (visible && room) warmWordWorker(room.workerUrls.collaboration);
  }, [room, visible]);
  useEffect(() => {
    if (room && instance && savedTime !== undefined) room.send({ version: savedTime, visible });
  }, [room, instance, savedTime, visible]);
  const papers = { ...copy?.papers, ...insertedPages };
  const insertedIds = Object.keys(insertedPages).map((key) => key.slice('word-added:'.length));
  const inkStorage =
    workspace && inkVersion
      ? readingKey(workspace.wordScope, workspace.id, inkVersion, 'teacher')
      : undefined;

  function addPage(id: string, paper: WordPaper) {
    const anchor = 'word-added:' + id;
    room?.send({ page: anchor, paper });
    setInsertedPages((prev) => ({ ...prev, [anchor]: prev[anchor] ?? paper }));
    changed();
  }
  function goOffline() {
    setOffline(true);
    setBodyStatus('正文实时同步不可用，已改为本地编辑。');
  }
  return {
    room,
    offline,
    goOffline,
    documentSource,
    bodyStatus,
    wordBase,
    outdated,
    papers,
    insertedIds,
    addPage,
    inkStorage,
    inkHistory,
    setInkHistory,
    savedTime,
    setSavedTime,
    setSavedInk,
  };
}
export type WordCollaboration = ReturnType<typeof useWordCollaboration>;
