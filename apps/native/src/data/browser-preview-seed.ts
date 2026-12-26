import type { LocalAsset } from '../domain/models';
import type {
  PersistedMiniLectureAction,
  PersistedMiniLectureDeck,
  PersistedMiniLecturePage,
} from '../domain/learning-experiences';
import type { NativePreviewDatabase } from './browser-repository';
import {
  bundledMockConversationVersion,
  legacyMockConversationIds,
  legacyMockMessageIds,
  seedConversations,
  seedCourses,
  seedMessages,
  seedNotebooks,
  seedProblems,
} from './seed';
import { bundledProblemSnapshotVersion, legacyDemoProblemIds } from './bundled-problem-snapshot';
import {
  bundledLearningContentVersion,
  bundledLearningMarkdownSections,
  bundledLearningMemories,
  bundledLearningNotebooks,
} from './bundled-learning-content';
import {
  bundledMiniLectureVersion,
  bundledMockMiniLectures,
  type NativeMiniLectureDeck,
} from './mock-mini-lectures';
import { NATIVE_MAT136_MOCK_EXAM } from './mock-review-plan';
import { sparseMemoryPreviewCourses, sparseMemoryPreviewMemories } from './sparse-memory-preview';

const BUNDLED_LECTURE_PACKAGE_NAME = 'mat136-image2-openai-tts';

function bundledAssetId(kind: 'image' | 'audio', sourceId: string): string {
  return `bundled-mini-lecture:${kind}:${sourceId}`;
}

function staticAsset(
  id: string,
  path: string,
  mimeType: string,
  sizeBytes: number,
  sha256: string,
  timestamp: number,
): LocalAsset {
  return {
    id,
    path,
    mimeType,
    sizeBytes,
    sha256,
    source: 'bundled-static-url',
    dataBase64: null,
    storagePath: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function persistBundledMiniLecture(
  lecture: NativeMiniLectureDeck,
  timestamp: number,
): {
  deck: PersistedMiniLectureDeck;
  pages: PersistedMiniLecturePage[];
  assets: LocalAsset[];
} {
  const assets: LocalAsset[] = [];
  const pages = lecture.pages.map((page, order): PersistedMiniLecturePage => {
    const imageAssetId = bundledAssetId('image', page.id);
    assets.push(
      staticAsset(
        imageAssetId,
        page.imageUrl,
        'image/png',
        page.imageBytes,
        page.imageSha256,
        timestamp,
      ),
    );

    const actions: PersistedMiniLectureAction[] = page.actions.map((action) => {
      if (action.type === 'spotlight') return { ...action };
      const audioAssetId = bundledAssetId('audio', action.id);
      assets.push(
        staticAsset(
          audioAssetId,
          action.audioUrl,
          'audio/mpeg',
          action.audioBytes,
          action.audioSha256,
          timestamp,
        ),
      );
      return {
        id: action.id,
        type: action.type,
        regionId: action.regionId,
        title: action.title,
        text: action.text,
        audioAssetId,
        audioProvider: action.audioProvider,
        audioModel: action.audioModel,
        audioVoice: action.audioVoice,
        audioSha256: action.audioSha256,
        audioBytes: action.audioBytes,
      };
    });

    return {
      id: page.id,
      deckId: lecture.id,
      order,
      title: page.title,
      imageAssetId,
      width: page.width,
      height: page.height,
      recoveryStatus: page.recoveryStatus,
      regions: page.regions,
      actions,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  });

  return {
    deck: {
      id: lecture.id,
      messageId: lecture.sourceMessageId,
      title: lecture.title,
      origin: 'bundled',
      packageName: BUNDLED_LECTURE_PACKAGE_NAME,
      packageVersion: 1,
      status: lecture.status,
      generatorMeta: lecture.generatedBy,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    pages,
    assets,
  };
}

async function installBundledCourseEvents(database: NativePreviewDatabase): Promise<void> {
  const metadataKey = 'bundled-course-events-version';
  const version = 'mat136-stage-exam-v1';
  const metadata = await database.appMetadata.get(metadataKey);
  if (metadata?.value === version) return;

  const timestamp = Date.now();
  await database.transaction('rw', [database.courseEvents, database.appMetadata], async () => {
    const existing = await database.courseEvents.get(NATIVE_MAT136_MOCK_EXAM.id);
    if (!existing) {
      await database.courseEvents.put({
        ...NATIVE_MAT136_MOCK_EXAM,
        courseId: 'course-mat136-local',
        kind: 'exam',
        source: 'bundled',
        status: 'active',
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
    await database.appMetadata.put({
      key: metadataKey,
      value: version,
      updatedAt: timestamp,
    });
  });
}

async function installBundledMiniLectures(database: NativePreviewDatabase): Promise<void> {
  const metadataKey = 'bundled-mini-lecture-version';
  const metadata = await database.appMetadata.get(metadataKey);
  if (metadata?.value === bundledMiniLectureVersion) return;

  const timestamp = Date.now();
  const documents = bundledMockMiniLectures().map((lecture) =>
    persistBundledMiniLecture(lecture, timestamp),
  );
  const decks = documents.map((document) => document.deck);
  const pages = documents.flatMap((document) => document.pages);
  const assets = documents.flatMap((document) => document.assets);

  await database.transaction(
    'rw',
    [database.assets, database.lectureDecks, database.lecturePages, database.appMetadata],
    async () => {
      const previousDecks = await database.lectureDecks
        .where('packageName')
        .equals(BUNDLED_LECTURE_PACKAGE_NAME)
        .toArray();
      const previousDeckIds = previousDecks.map((deck) => deck.id);
      const previousPages = previousDeckIds.length
        ? await database.lecturePages.where('deckId').anyOf(previousDeckIds).toArray()
        : [];
      const previousAssetIds = previousPages.flatMap((page) => [
        page.imageAssetId,
        ...page.actions.flatMap((action) =>
          action.type === 'speech' ? [action.audioAssetId] : [],
        ),
      ]);

      if (previousAssetIds.length) {
        await database.assets.bulkDelete([...new Set(previousAssetIds)]);
      }
      if (previousPages.length) {
        await database.lecturePages.bulkDelete(previousPages.map((page) => page.id));
      }
      if (previousDeckIds.length) {
        await database.lectureDecks.bulkDelete(previousDeckIds);
      }
      if (assets.length) await database.assets.bulkPut(assets);
      if (decks.length) await database.lectureDecks.bulkPut(decks);
      if (pages.length) await database.lecturePages.bulkPut(pages);
      await database.appMetadata.put({
        key: metadataKey,
        value: bundledMiniLectureVersion,
        updatedAt: timestamp,
      });
    },
  );
}

async function installBundledMockConversations(database: NativePreviewDatabase): Promise<void> {
  const metadataKey = 'bundled-mock-conversation-version';
  const metadata = await database.appMetadata.get(metadataKey);
  if (metadata?.value === bundledMockConversationVersion) return;

  await database.transaction(
    'rw',
    [database.conversations, database.messages, database.appMetadata],
    async () => {
      await database.messages.bulkDelete(legacyMockMessageIds);
      await database.conversations.bulkDelete(legacyMockConversationIds);
      await database.conversations.bulkPut(seedConversations);
      await database.messages.bulkPut(seedMessages);
      await database.appMetadata.put({
        key: metadataKey,
        value: bundledMockConversationVersion,
        updatedAt: Date.now(),
      });
    },
  );
}

async function installBundledLearningContent(database: NativePreviewDatabase): Promise<void> {
  const metadataKey = 'bundled-learning-content-version';
  const metadata = await database.appMetadata.get(metadataKey);
  if (metadata?.value === bundledLearningContentVersion) return;

  await database.transaction(
    'rw',
    [database.notebooks, database.markdownSections, database.studyMemories, database.appMetadata],
    async () => {
      await database.notebooks.bulkPut(bundledLearningNotebooks);
      await database.markdownSections.bulkPut(bundledLearningMarkdownSections);
      await database.studyMemories.bulkPut(bundledLearningMemories);
      await database.appMetadata.put({
        key: metadataKey,
        value: bundledLearningContentVersion,
        updatedAt: Date.now(),
      });
    },
  );
}

async function installSparseMemoryPreview(database: NativePreviewDatabase): Promise<void> {
  const key = 'sparse-memory-ui-preview-v1';
  if (await database.appMetadata.get(key)) return;
  await database.transaction(
    'rw',
    [database.courses, database.studyMemories, database.appMetadata],
    async () => {
      for (const course of sparseMemoryPreviewCourses) {
        if (!(await database.courses.get(course.id))) await database.courses.add(course);
      }
      for (const memory of sparseMemoryPreviewMemories) {
        if (!(await database.studyMemories.get(memory.id)))
          await database.studyMemories.add(memory);
      }
      await database.appMetadata.put({ key, value: '1', updatedAt: Date.now() });
    },
  );
}

export async function installBrowserPreviewSeed(database: NativePreviewDatabase): Promise<void> {
  const isNewDatabase = (await database.courses.count()) === 0;
  if (isNewDatabase) {
    await database.transaction(
      'rw',
      [database.courses, database.notebooks, database.conversations, database.messages],
      async () => {
        await database.courses.bulkPut(seedCourses);
        await database.notebooks.bulkPut(seedNotebooks);
        await database.conversations.bulkPut(seedConversations);
        await database.messages.bulkPut(seedMessages);
      },
    );
  }

  const metadataKey = 'bundled-problem-snapshot-version';
  const metadata = await database.appMetadata.get(metadataKey);
  if (metadata?.value !== bundledProblemSnapshotVersion) {
    await database.transaction(
      'rw',
      [database.courses, database.problems, database.appMetadata],
      async () => {
        const existingCourses = await database.courses.bulkGet(
          seedCourses.map((course) => course.id),
        );
        const missingCourses = seedCourses.filter((_, index) => !existingCourses[index]);
        if (missingCourses.length) await database.courses.bulkAdd(missingCourses);
        await database.problems.bulkDelete(legacyDemoProblemIds);
        await database.problems.bulkPut(seedProblems);
        await database.appMetadata.put({
          key: metadataKey,
          value: bundledProblemSnapshotVersion,
          updatedAt: Date.now(),
        });
      },
    );
  }
  await installBundledLearningContent(database);
  await installBundledMockConversations(database);
  await installBundledCourseEvents(database);
  await installBundledMiniLectures(database);
  if (import.meta.env.DEV) await installSparseMemoryPreview(database);
}
