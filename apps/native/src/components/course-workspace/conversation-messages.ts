import type { PersistedMiniLectureDeck } from '../../domain/learning-experiences';
import type { LocalMessage } from '../../domain/models';
import type { LocalRepository } from '../../data/repository';

function readyLectureDecks(decks: PersistedMiniLectureDeck[]) {
  return new Map(
    decks.filter((deck) => deck.status === 'ready').map((deck) => [deck.messageId, deck] as const),
  );
}

export async function readConversation(repository: LocalRepository, id: string) {
  const [messages, decks] = await Promise.all([
    repository.listMessages(id),
    repository.listMiniLectureDecks(id),
  ]);
  return { messages, decks: readyLectureDecks(decks), allDecks: decks };
}

// A page can overlap the live stream. Keep in-memory versions and their order for equal timestamps.
export function prependMessages(current: LocalMessage[], loaded: LocalMessage[]) {
  const known = new Set(current.map((message) => message.id));
  const older = loaded.filter((message) => {
    if (known.has(message.id)) return false;
    known.add(message.id);
    return true;
  });
  return older.length
    ? [...older, ...current].sort((left, right) => left.createdAt - right.createdAt)
    : current;
}

export function finishReply(messages: LocalMessage[], pendingId: string, reply: LocalMessage) {
  if (messages.some((m) => m.id === reply.id)) return messages.filter((m) => m.id !== pendingId);
  if (!messages.some((m) => m.id === pendingId)) return [...messages, reply];
  return messages.map((m) => (m.id === pendingId ? reply : m));
}

export function anchoredScrollTop(anchor: { height: number; top: number }, height: number) {
  return anchor.top + (height - anchor.height);
}
