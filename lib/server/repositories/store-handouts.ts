import { Prisma } from '@/lib/server/generated-prisma';
import { compareHandouts } from '@/lib/handout-order';
import { directory } from '@/lib/server/workspace-files/schema';
import type { DbClient } from './types';

type ListedCourse = { id: string; ownerId: string };
type DirectoryOrFile = { courseId: string; id: string; createdAt: Date; updatedAt: Date } & (
  | { bucket: 'handoutDirectory'; entries: unknown }
  | { bucket: 'handout'; name: string }
);

function workspaceHandouts(db: DbClient, courseIds: string[]) {
  // Project only the directory and public filenames. Never load DOCX bytes or
  // activity/answer metadata into the catalogue, even for a course manager.
  return db.$queryRaw<DirectoryOrFile[]>(Prisma.sql`
    SELECT "courseId", "bucket", "id", "createdAt", "updatedAt",
           "metadata"->>'name' AS "name",
           CASE WHEN "bucket" = 'handoutDirectory' THEN "metadata" END AS "entries"
    FROM "NativeWorkspaceFile"
    WHERE "courseId" IN (${Prisma.join(courseIds)}) AND "ownerId" IS NULL AND NOT "deleted"
      AND (
        ("bucket" = 'handoutDirectory' AND "id" = 'handoutDirectory')
        OR (
          "bucket" = 'handout' AND "id" LIKE 'handout:%'
          AND "size" > 0 AND "data" IS NOT NULL
          AND "metadata" @> '{"folder":"讲义","localHandout":true,"sharedHandout":true}'::jsonb
          AND "metadata"->>'kind' IN ('doc', 'pdf', 'image', 'text', 'slides')
          AND jsonb_typeof("metadata"->'name') = 'string'
          AND NOT ("metadata" ?| ARRAY['draft', 'teacherHandout'])
        )
      )
  `);
}

function validName(name: string) {
  return name.trim() !== '' && name.trim() !== '-';
}

/** Resolve student-facing handouts once per catalogue, including MD directory overrides. */
export async function withStudentHandouts<T extends ListedCourse>(
  db: DbClient,
  courses: T[],
  detail: boolean,
) {
  const [notes, files] = courses.length
    ? await Promise.all([
        db.notebook.findMany({
          where: {
            removedAt: null,
            OR: courses.map(({ id, ownerId }) => ({ courseId: id, ownerId })),
            NOT: { tags: { has: '封面占位' } },
            AND: {
              OR: [
                { notebookKind: 'markdown', markdownSections: { some: { markdown: { not: '' } } } },
                { notebookKind: 'image', scenes: { some: {} } },
              ],
            },
          },
          select: {
            courseId: true,
            id: true,
            name: true,
            sceneCount: true,
            speechReadyCount: true,
            speechTotalCount: true,
            speechStatus: true,
            description: detail,
            tags: detail,
            avatarUrl: detail,
            listedInNotebookStore: detail,
            notebookPriceCents: detail,
            updatedAt: detail,
            createdAt: detail,
            sectionCount: detail,
            problemCount: detail,
            publishedProblemCount: detail,
          },
        }),
        workspaceHandouts(
          db,
          courses.map((c) => c.id),
        ),
      ])
    : [[], []];
  type Handout = Omit<(typeof notes)[number], 'courseId'>;
  const originals = new Map<string, Map<string, Handout>>();
  for (const { courseId, ...note } of notes) {
    if (!courseId || !validName(note.name)) continue;
    const items = originals.get(courseId) ?? new Map<string, Handout>();
    items.set(note.id, note);
    originals.set(courseId, items);
  }
  const directories = new Map<string, unknown>();
  const documents = new Map<string, Handout[]>();
  for (const file of files) {
    if (file.bucket === 'handoutDirectory') {
      directories.set(file.courseId, file.entries);
      continue;
    }
    if (!validName(file.name)) continue;
    const items = documents.get(file.courseId) ?? [];
    items.push({
      id: file.id,
      name: file.name,
      createdAt: file.createdAt,
      updatedAt: file.updatedAt,
      description: null,
      avatarUrl: null,
      tags: [],
      listedInNotebookStore: false,
      notebookPriceCents: 0,
      sceneCount: 0,
      sectionCount: 0,
      problemCount: 0,
      publishedProblemCount: 0,
      speechStatus: 'no_speech',
      speechReadyCount: 0,
      speechTotalCount: 0,
    });
    documents.set(file.courseId, items);
  }
  return courses.map((course) => {
    const sources = originals.get(course.id);
    const notebooks = documents.get(course.id) ?? [];
    // As in useHandoutActions, an override shadows the original even when the
    // target is hidden. A missing or foreign source cannot create an entry.
    const entries = directory.shape.entries.safeParse(
      directories.has(course.id) ? directories.get(course.id) : [],
    );
    if (sources && entries.success) {
      const overrides = new Map(entries.data.map((entry) => [entry.id, entry]));
      for (const note of sources.values()) if (!overrides.has(note.id)) notebooks.push(note);
      for (const entry of overrides.values()) {
        const source = sources.get(entry.source);
        if (source && entry.folder === '学生讲义' && validName(entry.name)) {
          notebooks.push({ ...source, id: entry.id, name: entry.name });
        }
      }
    }
    if (detail) notebooks.sort(compareHandouts);
    return {
      ...course,
      notebooks,
      _count: { notebooks: notebooks.length },
      notebookCount: notebooks.length,
      sceneCount: notebooks.reduce((sum, item) => sum + item.sceneCount, 0),
    };
  });
}
