import { currentHandoutIndex, type HandoutTopicIndex } from '../../../../lib/handout-topics';
import { browserAccountId } from './browser-runtime';
import type { NativeSyncedNotebook } from './platform-api-contracts';
import type { LocalRepository } from './repository';

// This is a hint for this signed-in session, not a local copy of the catalog.
// A complete replacement also drops revoked IDs and data from older servers.
type Catalog = ReadonlyMap<string, HandoutTopicIndex>;
const catalogs = new WeakMap<LocalRepository, Map<string, { scope: string; topics: Catalog }>>();

export function handoutScope(courseId: string) {
  try {
    return JSON.stringify([browserAccountId(), courseId]);
  } catch {
    return undefined;
  }
}

export function updateHandoutCatalog(
  repository: LocalRepository,
  courseId: string,
  scope: string | undefined,
  notebooks: NativeSyncedNotebook[],
) {
  if (!scope || scope !== handoutScope(courseId)) return;
  const topics = new Map<string, HandoutTopicIndex>();
  for (const notebook of notebooks) {
    if (
      notebook.courseId === courseId &&
      notebook.kind === 'markdown' &&
      Number.isSafeInteger(notebook.contentVersion) &&
      currentHandoutIndex(notebook.topicIndex, notebook)
    )
      topics.set(notebook.id, notebook.topicIndex);
  }
  const courses = catalogs.get(repository) ?? new Map();
  courses.set(courseId, { scope, topics });
  catalogs.set(repository, courses);
}

export function syncedHandoutTopics(repository: LocalRepository, courseId: string, scope: string) {
  const entry = catalogs.get(repository)?.get(courseId);
  return entry?.scope === scope && scope === handoutScope(courseId) ? entry.topics : undefined;
}
