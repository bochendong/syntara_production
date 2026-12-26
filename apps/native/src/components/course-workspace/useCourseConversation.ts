import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { saveChatLecture } from '../../data/chat-temporary-files';
import { refreshConversationMessages } from '../../data/chat-sync';
import { getLocalRepository, type LocalRepository } from '../../data/repository';
import type {
  PersistedMiniLectureDeck,
  RuntimeMiniLectureDeck,
} from '../../domain/learning-experiences';
import type { LocalCourseWorkspace, LocalMessage } from '../../domain/models';
import { errorMessage } from '../../lib/error-message';
import { readConversation } from './conversation-messages';

// Selection identity changes synchronously, even when A → B → A happens before a read resolves.
export function useCourseConversation({
  workspace,
  initialConversationId,
  wordScope,
  setNotice,
  setError,
}: {
  workspace: LocalCourseWorkspace;
  initialConversationId: string | null;
  wordScope: string;
  setNotice: (text: string) => void;
  setError: (text: string) => void;
}) {
  const [selectedChat, setSelectedChat] = useState(() => ({
    id: workspace.conversations.some((conversation) => conversation.id === initialConversationId)
      ? initialConversationId
      : null,
  }));
  const selectedConversationId = selectedChat.id;
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [scopeReady, setScopeReady] = useState(!selectedConversationId);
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
    setScopeReady(!id || newlyCreated);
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
    setScopeReady(!selectedConversationId);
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
    const selected = selection.current;
    const id = selectedChat.id;
    let cancelled = false;
    const current = () => !cancelled && selected === selection.current;
    if (!id || created.current === id) return;
    const version = ++readVersion.current;
    const repository = getLocalRepository();
    const local = repository
      .then((repo) => readConversation(repo, id))
      .then(({ messages, decks, allDecks }) => {
        if (!current()) return;
        if (version === readVersion.current) {
          setMessages(messages);
          setScopeReady(true);
          setMiniLectureDecksByMessageId(decks);
        }
        for (const deck of allDecks) {
          if (deck.origin === 'generated' && deck.status === 'ready')
            void saveChatLecture(wordScope, id, deck).catch(() => {
              if (current()) setNotice('未能将已有讲解添加到临时文件。');
            });
        }
      })
      .catch((cause) => {
        if (current()) setError(errorMessage(cause));
      });

    // Start the download alongside local reads, but never let the older snapshot land last.
    void repository
      .then(async (repo) => {
        if (!current()) return;
        const page = await refreshConversationMessages(repo, courseId, id);
        if (!page || !current()) return;
        setOlderMessageCursor(page.olderCursor);
        await local;
        if (!page.inserted || !current() || busyRef.current) return;
        const version = ++readVersion.current;
        const snapshot = await readConversation(repo, id);
        if (!current() || busyRef.current || version !== readVersion.current) return;
        setMessages(snapshot.messages);
        setMiniLectureDecksByMessageId(snapshot.decks);
        setScopeReady(true);
      })
      .catch((cause) => console.warn('[chat-sync] conversation refresh failed', cause));
    return () => {
      cancelled = true;
    };
  }, [selectedChat, wordScope, courseId, setError, setNotice]);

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
        setScopeReady(true);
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
    scopeReady,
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
