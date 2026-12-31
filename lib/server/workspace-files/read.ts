import type { PrismaClient, NativeWorkspaceFile } from '@/lib/server/generated-prisma';
import { publicBook, readBook } from '@/lib/teaching-activity';
import { directory, generalChat, query } from './schema';
import { invalid, WorkspaceApiError } from './errors';
import { identity, item, select } from './records';
import { requireWorkspaceAccess, isDraft, isTeacherHandout, teacherFolderVisible } from './access';

function visibleItem(row: Parameters<typeof item>[0], manage: boolean) {
  const result = item(row);
  const meta = row.metadata;
  if (
    !manage &&
    row.bucket === 'handout' &&
    meta &&
    typeof meta === 'object' &&
    'activities' in meta &&
    typeof meta.activities === 'string'
  ) {
    const { activities, ...rest } = meta;
    const visible = publicBook(readBook(activities));
    result.metadata =
      visible.items.length ||
      visible.choices?.length ||
      visible.fills?.length ||
      visible.cells?.length
        ? { ...rest, activities: JSON.stringify(visible) }
        : rest;
  }
  return result;
}

export async function readWorkspaceFiles(db: PrismaClient, userId: string, params: unknown) {
  const parsed = query.safeParse(params);
  if (!parsed.success) invalid();
  const input = parsed.data;
  const canManageHandouts = await requireWorkspaceAccess(db, userId, input);

  const teacherHandoutsVisible = await teacherFolderVisible(db, input.courseId);
  const canRead = (row: Pick<NativeWorkspaceFile, 'bucket' | 'metadata'>) =>
    canManageHandouts || (!isDraft(row) && (teacherHandoutsVisible || !isTeacherHandout(row)));
  if (!('bucket' in input)) {
    const rows = await db.nativeWorkspaceFile.findMany({
      where:
        input.courseId === generalChat
          ? { courseId: null, ownerId: userId, bucket: 'chat' }
          : {
              courseId: input.courseId,
              OR: [
                ...['file', 'folder', 'chat'].map((bucket) => ({ ownerId: userId, bucket })),
                { bucket: 'handout', ownerId: null },
                { bucket: 'handoutDirectory', ownerId: null },
              ],
            },
      select,
      orderBy: { key: 'asc' },
    });
    const index = rows.find((row) => row.bucket === 'handoutDirectory');
    const entries = index ? directory.shape.entries.parse(index.metadata) : [];
    return {
      directory: {
        revision: index?.revision ?? 0,
        entries: canManageHandouts
          ? entries
          : entries.flatMap((entry) => {
              if (
                entry.folder === '学生讲义' ||
                (entry.folder === '老师讲义' && teacherHandoutsVisible)
              )
                return [entry];
              return entry.id === entry.source
                ? [{ ...entry, name: '-', folder: 'removed' as const }]
                : [];
            }),
      },
      items: rows
        .filter(
          (row) =>
            row.bucket !== 'handoutDirectory' &&
            row.bucket !== 'wordInk' &&
            !(row.bucket === 'file' && row.id.startsWith('handout:')) &&
            canRead(row),
        )
        .map((row) => visibleItem(row, canManageHandouts)),
      canManageHandouts,
      canEditMaterials: canManageHandouts,
      teacherHandoutsVisible,
    };
  }
  const row = await db.nativeWorkspaceFile.findUnique({
    where: { ...identity(input), deleted: false },
    select: { ...select, data: true },
  });
  if (!row || !canRead(row)) throw new WorkspaceApiError(404, '文件不存在。');
  const { data, ...fields } = row;
  return {
    item: visibleItem(fields, canManageHandouts),
    dataBase64: data ? Buffer.from(data).toString('base64') : '',
  };
}
