import { z } from 'zod';
import { folderSegment, workspaceMoves } from '../../../../lib/workspace-read';
import type { WorkspaceHandles } from './workspace-directory';
import { recordChange } from '../data/workspace-history';
import type { NativeLearningAction } from '../domain/teaching';
import { folderTrail, isNoteFolder, type LocalFolderId } from '../lib/course-files';
import { readDirectory, workspaceDB, writeFolder, WorkspaceError } from '../data/workspace-files';

const planSchema = z.object({
  courseId: z.string().min(1),
  moves: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        savedAt: z.number().int().nonnegative(),
        from: z
          .string()
          .min(1)
          .max(1200)
          .regex(/^[^\p{Cc}\p{Cf}]+$/u),
        name: z
          .string()
          .min(1)
          .max(300)
          .regex(/^[^/\\\p{Cc}\p{Cf}]+$/u),
        folders: z.array(folderSegment).max(6),
      }),
    )
    .min(1)
    .max(12),
});

const courseOf = (scope: string) =>
  z.tuple([z.string().nullable(), z.string()]).parse(JSON.parse(scope))[1];
const destination = (move: { folders: string[]; name: string }) =>
  ['笔记', ...move.folders, move.name].join('/');

// Bind only handles that this device actually returned for this question.
// The model cannot choose document IDs, current paths or revisions.
export function organizationCard(
  scope: string,
  handles: WorkspaceHandles,
  raw: unknown,
): NativeLearningAction {
  const requests = workspaceMoves.parse(raw);
  const moves = requests
    .map(({ id, folders }) => {
      const source = handles.movable(scope, id);
      if (!source) throw new WorkspaceError('未查阅这份个人文件，请重新选择。');
      const { row, path } = source;
      return { id: row.id, savedAt: row.savedAt, from: path, name: row.name, folders };
    })
    .filter((move) => move.from !== destination(move));
  if (!moves.length) throw new WorkspaceError('文件已经在目标位置。');
  if (new Set(moves.map((move) => move.id)).size !== moves.length)
    throw new WorkspaceError('同一份文件只能移动一次。');
  const payload = planSchema.parse({ courseId: courseOf(scope), moves });
  return {
    id: crypto.randomUUID(),
    kind: 'workspace.propose_move',
    label: '整理 ' + moves.length + ' 份个人文件',
    confirmation: 'required',
    status: 'proposed',
    payload,
  };
}

export function organizationPreview(payload: unknown) {
  const plan = planSchema.safeParse(payload);
  return plan.success
    ? plan.data.moves.map((move) => move.from + '\n→ ' + destination(move)).join('\n\n')
    : '建议无效，请重新整理。';
}

// Directory creation and all moves succeed together. Never change file bytes,
// overwrite an existing file, or silently resolve a stale source by its name.
export async function confirmOrganization(
  scope: string,
  payload: unknown,
  openIds: string[],
  actionId = crypto.randomUUID() as string,
) {
  const plan = planSchema.parse(payload);
  if (plan.courseId !== courseOf(scope)) throw new WorkspaceError('课程已切换，请重新整理。');
  return recordChange(
    scope,
    actionId,
    '整理文件',
    plan.moves.map((m) => m.id),
    false,
    async () => {
      const { documents, folders } = await readDirectory(scope);
      const files = workspaceDB.table('files');
      const same = (a: string, b: string) =>
        a.normalize('NFKC').toLowerCase() === b.normalize('NFKC').toLowerCase();
      for (const move of plan.moves) {
        const file = documents.find((item) => item.id === move.id);
        if (
          !file ||
          file.id.startsWith('handout:') ||
          !isNoteFolder(file.folder) ||
          file.savedAt !== move.savedAt ||
          file.name !== move.name
        )
          throw new WorkspaceError('文件已更改或不可移动，请重新整理。');
        if (openIds.includes(file.id))
          throw new WorkspaceError('请先关闭「' + file.name + '」再整理。');
        const trail = folderTrail(file.folder, folders);
        if (
          trail[0]?.id !== '笔记' ||
          [...trail.map((item) => item.name), file.name].join('/') !== move.from
        )
          throw new WorkspaceError('文件位置已更改，请重新整理。');
        let parent: '笔记' | LocalFolderId = '笔记';
        for (const name of move.folders) {
          const matches = folders.filter((item) => item.parent === parent && same(item.name, name));
          if (
            matches.length > 1 ||
            documents.some((item) => item.folder === parent && same(item.name, name))
          )
            throw new WorkspaceError('目标目录存在名称冲突，请重新选择。');
          let folder = matches[0];
          if (!folder) {
            const id = await writeFolder(scope, parent, name);
            folder = { id, name, parent };
            folders.push(folder);
          }
          parent = folder.id;
        }
        if (
          documents.some((item) => item.folder === parent && same(item.name, file.name)) ||
          folders.some((item) => item.parent === parent && same(item.name, file.name))
        )
          throw new WorkspaceError('目标位置已有「' + file.name + '」，整批文件均未移动。');
        file.folder = parent;
        file.savedAt = Math.max(Date.now(), move.savedAt + 1);
        if (
          !(await files.update([scope, file.id], {
            folder: parent,
            savedAt: file.savedAt,
            localHandout: false,
          }))
        )
          throw new WorkspaceError('文件已不存在。');
      }
      return plan.moves.length;
    },
  );
}
