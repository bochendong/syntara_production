import { fileDigest } from '../lib/file-digest';
import { splitSegments } from '../components/chat-rich/chat-segments';
import { describeStudy } from '../components/chat-rich/study-records';
import type { NativeTeachingEvidence } from '../domain/teaching';
import Dexie, { liveQuery, type Table } from 'dexie';
import type { PersistedMiniLectureDeck } from '../domain/learning-experiences';
import type { PendingChatFile } from './chat-files';
import type { PendingChatImage } from './chat-images';

type Key = [string, string];
type Content = { scope: string; id: string; bytes: ArrayBuffer };
export type ChatUpload = { digest: string; file: File; item: PendingChatFile | PendingChatImage };
export type TemporaryFile = {
  scope: string;
  id: string;
  name: string;
  savedAt: number;
  conversations: string[];
} & (
  | { kind: PendingChatFile['kind'] | 'image' | 'practice'; thumbnail?: string; mimeType: string }
  | { kind: 'lecture'; deckId: string }
);

// Offline cache. Course listings never read file bodies.
const db = new Dexie('syntara-chat-temporary');
db.version(1).stores({ files: '[scope+id], scope', content: '[scope+id]' });
db.version(2).stores({ cloud: '[scope+bucket+id], scope' });
export { db as temporaryDB };
const files: Table<TemporaryFile, Key> = db.table('files');
const content: Table<Content, Key> = db.table('content');
export function listChatFiles(scope: string) {
  return files.where('scope').equals(scope).reverse().sortBy('savedAt');
}
export function watchChatFiles(scope: string) {
  return liveQuery(() => listChatFiles(scope));
}

export async function saveSubmittedFiles(
  scope: string,
  conversation: string,
  uploads: ChatUpload[],
  image?: PendingChatImage | PendingChatImage[],
) {
  if (image) {
    const images = Array.isArray(image) ? image : [image];
    if (!images.length) return;
    return saveChatUploads(
      scope,
      conversation,
      await Promise.all(
        images.map(async (item) => {
          const bytes = Uint8Array.from(atob(item.dataBase64), (ch) => ch.charCodeAt(0));
          const file = new File([bytes], item.name, { type: item.mimeType });
          return { item, file, digest: await fileDigest(bytes.buffer) };
        }),
      ),
    );
  }
  if (uploads.length) await saveChatUploads(scope, conversation, uploads);
}
export async function saveChatUploads(scope: string, conversation: string, uploads: ChatUpload[]) {
  const batch = await Promise.all(
    uploads.map(async ({ digest, file, item }) => ({
      id: 'upload:' + digest,
      file,
      item,
      bytes: await file.arrayBuffer(),
    })),
  );
  await db.transaction('rw', files, content, async () => {
    for (const { id, file, item, bytes } of batch) {
      const old = await files.get([scope, id]);
      const savedAt = Date.now();
      if (old) {
        await files.put({
          ...old,
          savedAt,
          conversations: [...new Set([...old.conversations, conversation])],
        });
        continue;
      }
      await content.add({ scope, id, bytes });
      await files.add({
        scope,
        id,
        savedAt,
        conversations: [conversation],
        name: file.name || item.name,
        mimeType: file.type,
        ...('kind' in item
          ? { kind: item.kind }
          : { kind: 'image' as const, thumbnail: item.thumbnailDataUrl }),
      });
    }
  });
}

export async function saveChatLecture(
  scope: string,
  conversation: string,
  deck: PersistedMiniLectureDeck,
) {
  const id = 'lecture:' + deck.messageId;
  const bytes = new TextEncoder().encode(JSON.stringify(deck)).buffer;
  await db.transaction('rw', files, content, async () => {
    const existing = await files.get([scope, id]);
    if (existing && existing.savedAt > deck.updatedAt) return;
    await content.put({ scope, id, bytes });
    await files.put({
      scope,
      // Regeneration replaces the previous deck for the same message in the repository.
      id: 'lecture:' + deck.messageId,
      savedAt: deck.updatedAt,
      conversations: [conversation],
      name: deck.title,
      kind: 'lecture',
      deckId: deck.id,
    });
  });
}
export async function readChatFile(scope: string, row: TemporaryFile) {
  if (row.kind === 'lecture') throw Error('请在课堂讲解中打开。');
  if (row.scope !== scope) throw Error('临时文件不可用。');
  return db.transaction('r', files, content, async () => {
    const key: Key = [scope, row.id];
    const [meta, value] = await Promise.all([files.get(key), content.get(key)]);
    if (!meta || !value) throw Error('本机找不到这份临时文件。');
    if (meta.savedAt !== row.savedAt) throw Error('临时文件版本已更改，请重新打开。');
    return new File([value.bytes], row.name, { type: row.mimeType });
  });
}

export async function forgetChatFiles(scope: string, conversation: string) {
  await db.transaction('rw', files, content, async () => {
    for (const row of await files.where('scope').equals(scope).toArray()) {
      if (!row.conversations.includes(conversation)) continue;
      const remaining = row.conversations.filter((id) => id !== conversation);
      // Deleting a conversation detaches the reference, never the original.
      await files.put({ ...row, conversations: remaining });
    }
  });
}

export type PracticeCopy = {
  context: string;
  id: string;
  name: string;
  text: string;
  sources: NativeTeachingEvidence[];
};
// Store the original interactive message (including its code and diagrams), not rendered HTML.
// A stable key keeps retries and initial history indexing idempotent across devices.
export async function savePractice(
  scope: string,
  conversation: string,
  message: {
    id: string;
    createdAt: number;
    text: string;
    metadata?: { evidence?: NativeTeachingEvidence[] } | null;
  },
) {
  const cards = splitSegments(message.text)
    .map(describeStudy)
    .filter((card) => card !== null);
  if (!cards.length) return;
  const id = 'practice:' + message.id;
  const name = cards[0].title + (cards.length > 1 ? ' 等 ' + cards.length + ' 项' : '');
  const sources =
    message.metadata?.evidence?.filter(
      (e) => e.sourceType === 'source' && typeof e.metadata?.workspaceFolder === 'string',
    ) ?? [];
  const bytes = new TextEncoder().encode(JSON.stringify({ text: message.text, sources })).buffer;
  await db.transaction('rw', files, content, async () => {
    if (await files.get([scope, id])) return;
    await content.add({ scope, id, bytes });
    await files.add({
      scope,
      id,
      name,
      savedAt: message.createdAt,
      kind: 'practice',
      mimeType: 'application/json',
      conversations: [conversation],
    });
  });
}
export async function readPractice(scope: string, row: TemporaryFile): Promise<PracticeCopy> {
  if (row.scope !== scope || row.kind !== 'practice') throw Error('练习不可用');
  const { text, sources } = JSON.parse(await (await readChatFile(scope, row)).text());
  if (
    typeof text !== 'string' ||
    !Array.isArray(sources) ||
    !sources.every(
      (e) =>
        e?.sourceType === 'source' &&
        typeof e.title === 'string' &&
        typeof e.metadata?.workspaceFolder === 'string' &&
        (!e.metadata?.workspaceNumber || typeof e.metadata.workspaceNumber === 'number') &&
        (!e.sourceId || typeof e.sourceId === 'string'),
    )
  )
    throw Error('练习格式无效');
  const context = splitSegments(text)
    .map(describeStudy)
    .flatMap((card) => (card ? [card.title + '\n' + card.content] : []))
    .join('\n')
    .slice(0, 2400);
  return { text, sources, id: row.id, name: row.name, context };
}
