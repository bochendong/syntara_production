import { z } from 'zod';
import { workspaceEdit, workspaceRename } from '../../../../lib/workspace-read';
import type { NativeLearningAction } from '../domain/teaching';
import type { WorkspaceHandles } from './workspace-directory';
import { recordChange } from '../data/workspace-history';
import {
  loadWorkspaceFile,
  readDirectory,
  workspaceDB,
  WorkspaceError,
} from '../data/workspace-files';
import { isNoteFolder, folderTrail } from '../lib/course-files';

const change = z.union([workspaceEdit, workspaceRename]);
const plan = z.object({
  change,
  courseId: z.string(),
  fileId: z.string().min(1),
  name: z.string(),
  path: z.string(),
  savedAt: z.number().nonnegative().int(),
});
const courseOf = (scope: string) =>
  z.tuple([z.string().nullable(), z.string()]).parse(JSON.parse(scope))[1];
const extension = (s: string) => s.match(/\.[^./]+$/)?.[0].toLowerCase() ?? '';

function checkName(current: string, next: string) {
  if (
    current === next ||
    extension(current) !== extension(next) ||
    /[<>:"?*|]/.test(next) ||
    next.endsWith('.')
  )
    throw new WorkspaceError('请使用有效的新名称，并保留原扩展名。');
}
export function fileChangeCard(
  scope: string,
  handles: WorkspaceHandles,
  raw: unknown,
): NativeLearningAction {
  const request = change.parse(raw);
  const item = handles.movable(scope, request.id);
  if (!item) throw new WorkspaceError('只能修改本次已查阅的个人文件。');
  const { row, path } = item;
  if ('name' in request) checkName(row.name, request.name);
  else if (!['text', 'doc'].includes(row.kind) || request.original === request.replacement)
    throw new WorkspaceError('文件类型或修改内容无效。');
  return {
    kind: 'workspace.propose_edit',
    id: crypto.randomUUID(),
    status: 'proposed',
    confirmation: 'required',
    label: ('name' in request ? '重命名' : '修改') + '「' + row.name + '」',
    payload: plan.parse({
      change: request,
      fileId: row.id,
      courseId: courseOf(scope),
      name: row.name,
      path,
      savedAt: row.savedAt,
    }),
  };
}
export function fileChangePreview(payload: unknown) {
  const result = plan.safeParse(payload);
  return result.success ? result.data : null;
}
export function replaceTextFragment(bytes: ArrayBuffer, original: string, replacement: string) {
  const value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  if (value.includes('\0')) throw new WorkspaceError('仅支持 UTF-8 文本。');
  const lines = (text: string) => text.replace(/\r?\n/g, value.includes('\r\n') ? '\r\n' : '\n');
  const from = lines(original),
    to = lines(replacement);
  const start = value.indexOf(from);
  if (!from || start < 0 || start !== value.lastIndexOf(from) || from === to)
    throw new WorkspaceError('请指定唯一且有变化的原文片段。');
  return new TextEncoder().encode(value.slice(0, start) + to + value.slice(start + from.length))
    .buffer;
}
export async function confirmFileChange(
  scope: string,
  actionId: string,
  payload: unknown,
  openIds: string[],
) {
  const { courseId, fileId: id, savedAt, name, change: request, path } = plan.parse(payload);
  if (courseOf(scope) !== courseId || id.startsWith('handout:'))
    throw new WorkspaceError('不能修改此文件。');
  if (openIds.includes(id)) throw new WorkspaceError('请先保存并关闭这份文件，再确认修改。');
  const rename = 'name' in request;
  const check = async () => {
    const { documents, folders } = await readDirectory(scope);
    const item = documents.find((f) => f.id === id);
    if (!item || item.savedAt !== savedAt || item.name !== name || !isNoteFolder(item.folder))
      throw new WorkspaceError('文件已更改或不存在，请重新查阅。');
    if ([...folderTrail(item.folder, folders).map((f) => f.name), name].join('/') !== path)
      throw new WorkspaceError('文件位置已更改，请重新查阅。');
    if (rename) {
      checkName(name, request.name);
      const same = (s: string) =>
        s.normalize('NFKC').toLowerCase() === request.name.normalize('NFKC').toLowerCase();
      if (
        documents.some((f) => f.id !== id && f.folder === item.folder && same(f.name)) ||
        folders.some((f) => f.parent === item.folder && same(f.name))
      )
        throw new WorkspaceError('此位置已有同名文件或文件夹。');
    }
    return item;
  };
  const item = await check();
  let bytes: ArrayBuffer | undefined;
  if (!rename) {
    const file = await loadWorkspaceFile(scope, id, savedAt);
    const { original, replacement } = request;
    if (item.kind === 'text')
      bytes = replaceTextFragment(await file.arrayBuffer(), original, replacement);
    else if (item.kind === 'doc') {
      const { replaceWordFragment } = await import('./workspace-word');
      bytes = await replaceWordFragment(file, original, replacement);
    } else throw new WorkspaceError('仅支持修改个人 Word 和文本文件。');
  }
  return recordChange(scope, actionId, rename ? '重命名' : '修改正文', [id], !rename, async () => {
    await check();
    const key = [scope, id];
    if (bytes) await workspaceDB.table('content').put({ scope, id, bytes });
    await workspaceDB.table('files').update(key, {
      ...(rename ? { name: request.name } : { byteLength: bytes?.byteLength }),
      savedAt: Math.max(Date.now(), savedAt + 1),
    });
    return rename ? '已重命名为 ' + request.name : '已修改 ' + name;
  });
}
