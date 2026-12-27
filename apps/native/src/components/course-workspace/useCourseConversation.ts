import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { saveChatLecture } from '../../data/chat-temporary-files';
import { refreshConversationMessages } from '../../data/chat-sync';
import { getLocalRepository, type LocalRepository } from '../../data/repository';
import type {
  PersistedMiniLectureDeck,
  RuntimeMiniLectureDeck,
} from '../../domain/learning-experiences';
import type { LocalCourseWorkspace, LocalMessage } from '../../domain/models';
import { readConversation } from './conversation-messages';

type HistoryState = 'loading' | 'ready' | 'failed' | 'missing';

// Selection identity changes synchronously, even when A → B → A happens before a read resolves.
export function useCourseConversation({
  workspace,
  initialConversationId,
  wordScope,
  setNotice,
}: {
  workspace: LocalCourseWorkspace;
  initialConversationId: string | null;
  wordScope: string;
  setNotice: (text: string) => void;
}) {
  const [selectedChat, setSelectedChat] = useState(() => ({
    id: workspace.conversations.some((conversation) => conversation.id === initialConversationId)
      ? initialConversationId
      : null,
  }));
  const selectedConversationId = selectedChat.id;
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [history, setHistory] = useState<HistoryState>(
    selectedConversationId ? 'loading' : 'ready',
  );
  const [miniLectureDecksByMessageId, setMiniLectureDecksByMessageId] = useState<
    Map<string, PersistedMiniLectureDeck>
  >(() => new Map());
  const [miniLectureLoadingDeckId, setMiniLectureLoadingDeckId] = useState<string | null>(null);
  const [activeMiniLecture, setActiveMiniLecture] = useState<RuntimeMiniLectureDeck | null>(null);
  const miniLectureLoadRequestRef = useRef(0);
  const [olderMessageCursor, setOlderMessageCursor] = useState<string | null>(null);

  const selection = useRef(selectedChat);
  const created = useRef<string | null>(null);
  const courseId = workspace.course.id;
  const [busy, markBusy] = useState(false);
  const busyRef = useRef(false);
  const setBusy = useCallback((value: boolean) => {
    busyRef.current = value;
    markBusy(value);
  }, []);
  const changeConversation = useCallback((id: string | null, newlyCreated = false) => {
    selection.current = { id };
    created.current = newlyCreated ? id : null;
    setSelectedChat(selection.current);
    setHistory(!id || newlyCreated ? 'ready' : 'loading');
    miniLectureLoadRequestRef.current++;
    setMiniLectureLoadingDeckId(null);
    setActiveMiniLecture(null);
    setOlderMessageCursor(null);
    setMiniLectureDecksByMessageId(new Map());
    if (!newlyCreated) setMessages([]);
  }, []);
  const [loadedScope, setLoadedScope] = useState(wordScope);
  if (wordScope !== loadedScope) {
    setLoadedScope(wordScope);
    setMessages([]);
    setHistory(selectedConversationId ? 'loading' : 'ready');
    setOlderMessageCursor(null);
    setActiveMiniLecture(null);
    setMiniLectureLoadingDeckId(null);
    setMiniLectureDecksByMessageId(new Map());
  }
  const readVersion = useRef(0);
  useLayoutEffect(() => {
    return () => {
      selection.current = { id: selection.current.id };
      created.current = null;
    };
  }, [wordScope]);

  useEffect(() => {
    if (history !== 'loading') return;
    const selected = selection.current;
    const timer = setTimeout(() => {
      if (selected === selection.current)
        setHistory((state) => (state === 'loading' ? 'failed' : state));
    }, 15_000);
    return () => clearTimeout(timer);
  }, [history, selectedChat, wordScope]);

  useEffect(() => {
    const selected = selection.current;
    const id = selectedChat.id;
    let cancelled = false;
    const current = () => !cancelled && selected === selection.current;
    if (!id || created.current === id) return;
    const version = ++readVersion.current;
    const repository = getLocalRepository();
    // Course lists may contain only a title. Don't present that as an empty chat
    // until the first message download settles. Cached messages can show at once.
    const local = repository
      .then((repo) => readConversation(repo, id))
      .then(({ messages, decks, allDecks }) => {
        if (!current()) return;
        if (version === readVersion.current) {
          setMessages(messages);
          if (messages.length) setHistory('ready');
          setMiniLectureDecksByMessageId(decks);
        }
        for (const deck of allDecks) {
          if (deck.origin === 'generated' && deck.status === 'ready')
            void saveChatLecture(wordScope, id, deck).catch(() => {
              if (current()) setNotice('未能将已有讲解添加到临时文件。');
            });
        }
        return messages.length > 0;
      });

    // Start the download alongside local reads, but never let the older snapshot land last.
    const download = repository.then((repo) =>
      current() ? refreshConversationMessages(repo, courseId, id) : null,
    );
    void Promise.allSettled([local, download])
      .then(async ([cached, remote]) => {
        const repo = await repository;
        if (!current()) return;
        if (remote.status === 'rejected') throw remote.reason;
        const page = remote.value;
        if (!page) {
          if (cached.status === 'rejected') throw cached.reason;
          const rows = await repo.listConversations([courseId]);
          if (!current() || version !== readVersion.current) return;
          if (!rows.some((row) => row.id === id)) {
            setMessages([]);
            setHistory('missing');
          } else setHistory('ready');
          return;
        }
        setOlderMessageCursor(page.olderCursor);
        // Another pane or course prefetch may have inserted the rows before our sync.
        const hasCache = cached.status === 'fulfilled' && cached.value;
        if (hasCache && (!page.inserted || busyRef.current)) return;
        const syncVersion = ++readVersion.current;
        const snapshot = await readConversation(repo, id);
        if (!current() || syncVersion !== readVersion.current) return;
        // A concurrent visible refresh can unlock a send before this first download ends.
        const sending = busyRef.current;
        setMessages((previous) => (sending && previous.length ? previous : snapshot.messages));
        setMiniLectureDecksByMessageId(snapshot.decks);
        setHistory('ready');
      })
      .catch((cause) => {
        if (current()) setHistory((state) => (state === 'loading' ? 'failed' : state));
        console.warn('[chat-sync] conversation refresh failed', cause);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedChat, wordScope, courseId, setNotice]);

  const refreshMessages = useCallback(
    async (repository: LocalRepository, stopped: () => boolean) => {
      const selected = selection.current;
      const id = selected.id;
      const current = () => !stopped() && selected === selection.current && !busyRef.current;
      if (!id || !current()) return false;
      await refreshConversationMessages(repository, courseId, id);
      if (!current()) return false;
      const exists = (await repository.listConversations([courseId])).some(
        (item) => item.id === id,
      );
      if (!current()) return false;
      if (!exists) {
        changeConversation(null);
        return true;
      }
      const version = ++readVersion.current;
      const snapshot = await readConversation(repository, id);
      if (current() && version === readVersion.current) {
        setHistory('ready');
        setMessages((previous) =>
          JSON.stringify(previous) === JSON.stringify(snapshot.messages)
            ? previous
            : snapshot.messages,
        );
        setMiniLectureDecksByMessageId(snapshot.decks);
      }
      return false;
    },
    [courseId, changeConversation],
  );

  return {
    selectedConversationId,
    selection,
    changeConversation,
    messages,
    setMessages,
    scopeReady: history !== 'loading',
    historyError:
      history === 'missing'
        ? '找不到这段对话，可能已被删除。'
        : history === 'failed'
          ? '暂时无法加载这段对话。'
          : null,
    retryHistory: () => changeConversation(selectedConversationId),
    miniLectureDecksByMessageId,
    miniLectureLoadingDeckId,
    setMiniLectureLoadingDeckId,
    activeMiniLecture,
    setActiveMiniLecture,
    miniLectureLoadRequestRef,
    olderMessageCursor,
    setOlderMessageCursor,
    refreshMessages,
    busy,
    busyRef,
    setBusy,
  };
}
export type CourseConversation = ReturnType<typeof useCourseConversation>;
