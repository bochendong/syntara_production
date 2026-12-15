import type { WorkspaceChat } from '../lib/use-chat-file-drop';
import {
  CopyPlus,
  FilePlus2,
  FolderInput,
  FolderPlus,
  History,
  Pencil,
  NotebookPen,
  Trash2,
  X,
} from 'lucide-react';
import {
  duplicateWorkspaceFile,
  removeFolder,
  removeWorkspaceFile,
  updateWorkspaceFile,
  writeFolder,
  WorkspaceError,
  type WorkspaceRecord,
} from '../data/workspace-files';
import {
  fileLocations,
  isNoteFolder,
  documentFilename,
  type WorkspaceFileKind,
  type LocalFolder,
  type CourseFolder,
  type WorkspaceFolder,
} from '../lib/course-files';
import type { Preview } from './CoursePreview';
import { useFileMenu, type FileAction } from './CourseFileMenu';
import { fileVersions, restoreCopy } from '../data/workspace-history';

export function useCourseFileActions(
  preview: Preview,
  scope: string,
  local: LocalFolder[],
  saved: WorkspaceRecord[],
  chatFiles: WorkspaceChat,
  canManageHandouts = false,
) {
  const { open, prompt, ...ui } = useFileMenu(chatFiles);
  function newWord(initialFolder: CourseFolder = '笔记') {
    preview.show({ kind: 'doc', id: crypto.randomUUID(), name: '未命名文档.docx', initialFolder });
  }
  function newInk(initialFolder: CourseFolder = '笔记') {
    preview.show({
      kind: 'ink',
      id: crypto.randomUUID(),
      name: documentFilename('', 'ink'),
      initialFolder,
    });
  }
  function create(parent: WorkspaceFolder | null): FileAction[] {
    const location = parent;
    if (!isNoteFolder(location)) return [];
    return [
      {
        label: '新建文件夹',
        icon: FolderPlus,
        run: () =>
          prompt({
            title: '新建文件夹',
            confirm: '创建',
            initial: '未命名文件夹',
            submit: async (value) => {
              await writeFolder(scope, location, value);
              preview.navigate(location);
            },
          }),
      },
      { label: '新建 Word 文档', icon: FilePlus2, run: () => newWord(location) },
      { label: '新建手写笔记', icon: NotebookPen, run: () => newInk(location) },
    ];
  }
  function folderActions(folder: LocalFolder): FileAction[] {
    return [
      ...create(folder.id),
      {
        label: '重命名',
        divider: true,
        icon: Pencil,
        run: () =>
          prompt({
            title: '重命名文件夹',
            confirm: '确定',
            initial: folder.name,
            submit: async (value) => {
              await writeFolder(scope, folder.parent, value, folder.id);
            },
          }),
      },
      {
        label: '删除文件夹…',
        icon: Trash2,
        run: () =>
          prompt({
            title: '删除文件夹？',
            description: '仅可删除空文件夹「' + folder.name + '」。',
            confirm: '删除',
            destructive: true,
            submit: async () => {
              await removeFolder(scope, folder.id);
              preview.forgetFolder(folder.id);
            },
          }),
      },
    ];
  }
  function rename(id: string, name: string, kind: WorkspaceFileKind, persist: boolean): FileAction {
    return {
      label: '重命名',
      icon: Pencil,
      divider: true,
      run: () =>
        prompt({
          title: kind === 'ink' ? '重命名手写笔记' : '重命名文档',
          confirm: '确定',
          initial: kind === 'ink' ? name : name.replace(/\.(docx|pptx)$/i, ''),
          suffix: kind === 'doc' ? '.docx' : kind === 'slides' ? '.pptx' : undefined,
          submit: async (value) => {
            const next = documentFilename(value, kind);
            if (persist) await updateWorkspaceFile(scope, id, { name: next });
            preview.rename(id, next);
            if (!persist) preview.markDirty(id, true);
          },
        }),
    };
  }
  function remove(item: WorkspaceRecord) {
    prompt({
      title: item.folder === '讲义' ? '删除课程讲义？' : '删除本机文档？',
      description:
        item.folder === '讲义'
          ? '同步后将从课程中删除「' + item.name + '」，此操作无法撤销。'
          : '「' + item.name + '」将从本机永久删除，此操作无法撤销。',
      confirm: '删除',
      destructive: true,
      submit: async () => {
        if (preview.dirty.has(item.id))
          throw new WorkspaceError('这份文档尚有未保存的修改，请先保存或关闭文档。');
        await removeWorkspaceFile(scope, item.id);
        if (preview.tabs.some((tab) => tab.id === item.id)) preview.close(item.id);
      },
    });
  }
  function documentActions(doc: WorkspaceRecord): FileAction[] {
    const { id, name, folder } = doc;
    const deletion = { label: '删除…', icon: Trash2, divider: true, run: () => remove(doc) };
    if (folder === '讲义') return canManageHandouts ? [deletion] : [];
    return [
      ...(['doc', 'ink', 'slides'].includes(doc.kind) ? [rename(id, name, doc.kind, true)] : []),
      ...(['doc', 'text'].includes(doc.kind)
        ? [
            {
              label: '版本历史',
              icon: History,
              run: async () => {
                const versions = await fileVersions(scope, id);
                if (!versions.length) {
                  prompt({
                    title: '版本历史',
                    description: '这份文件还没有 Agent 修改前的本机版本。',
                    confirm: '知道了',
                    submit: () => {},
                  });
                  return;
                }
                prompt({
                  title: '版本历史',
                  description: '选择 Agent 修改前的版本。恢复时会在当前目录创建副本，保留原文件。',
                  versions: true,
                  initial: versions[0].id,
                  locations: versions,
                  confirm: '恢复为副本',
                  submit: async (action: string) => {
                    preview.navigate(await restoreCopy(scope, id, action));
                  },
                });
              },
            },
          ]
        : []),
      {
        label: '移动到…',
        icon: FolderInput,
        run: () => {
          const locations = fileLocations(local);
          prompt({
            title: '移动到',
            description: name,
            initial: folder,
            locations,
            confirm: '移动',
            submit: async (value) => {
              const target = locations.find((entry) => entry.id === value);
              if (!target) throw new WorkspaceError('请选择文件夹。');
              await updateWorkspaceFile(scope, id, { folder: target.id });
              preview.navigate(target.id);
            },
          });
        },
      },
      {
        label: preview.dirty.has(id) ? '复制已保存的版本' : '制作副本',
        icon: CopyPlus,
        run: async () => {
          const copy = await duplicateWorkspaceFile(scope, id);
          preview.navigate(copy.folder);
        },
      },
      deletion,
    ];
  }
  function tabActions(tab: Preview['tabs'][number]): FileAction[] {
    const editable =
      (tab.kind === 'doc' || tab.kind === 'ink') &&
      (!tab.id.startsWith('handout:') || canManageHandouts);
    const doc = editable ? saved.find((row) => row.id === tab.id) : undefined;
    const actions = doc
      ? documentActions(doc)
      : editable
        ? [rename(tab.id, tab.name, tab.kind, false)]
        : [];
    return [
      ...actions,
      { label: '关闭标签页', divider: true, icon: X, run: () => preview.close(tab.id) },
    ];
  }
  return {
    ...ui,
    prompt,
    open,
    create,
    folderActions,
    documentActions,
    tabActions,
    newWord,
    newInk,
  };
}
