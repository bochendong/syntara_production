import {
  blankStatementMessage,
  hasBlankStatement,
  incomplete,
} from '../../../../lib/word-question';
import { useState, type KeyboardEvent } from 'react';
import { Copy, ClipboardPaste, Pencil, Trash2 } from 'lucide-react';
import { readBook } from '../../../../lib/teaching-activity';
import type { LocalNotebook } from '../domain/models';
import {
  copyFilename,
  handoutFolder,
  isHandoutFolder,
  type HandoutFolder,
  type WorkspaceFolder,
} from '../lib/course-files';
import { WorkspaceError, type WorkspaceRecord } from '../data/workspace-files';
import { saveEntry, saveHandoutFile, useHandoutDirectory } from '../data/handout-directory';
import type { FileAction } from './CourseFileMenu';
import type { useCourseFileActions } from './useCourseFileActions';
import type { Preview } from './CoursePreview';

type Target = {
  id: string;
  name: string;
  folder: HandoutFolder;
  file?: WorkspaceRecord;
  source?: string;
};
type Clipboard = { scope: string; target: Target };
export function useHandoutActions(
  scope: string,
  originals: LocalNotebook[],
  saved: WorkspaceRecord[],
  preview: Preview,
  manage: boolean,
  visible: boolean,
  actions: ReturnType<typeof useCourseFileActions>,
  notice: (s: string) => void,
) {
  const directory = useHandoutDirectory(scope);
  const [clipboard, setClipboard] = useState<Clipboard>();
  const [editing, setEditing] = useState<string>();
  const { prompt, setError } = actions;
  const byId = new Map(originals.map((note) => [note.id, note]));
  const overrides = new Map(directory.entries.map((e) => [e.id, e]));
  const notes = [
    ...originals
      .filter((n) => !overrides.has(n.id))
      .map((note) => ({ ...note, source: note.id, folder: '学生讲义' as const })),
    ...directory.entries.flatMap((e) => {
      const original = byId.get(e.source);
      if (
        !original ||
        e.folder === 'removed' ||
        (!manage && (e.folder === '草稿' || (e.folder === '老师讲义' && !visible)))
      )
        return [];
      return [{ ...original, ...e, folder: e.folder }];
    }),
  ];
  const document = (file: WorkspaceRecord): Target => ({
    id: file.id,
    name: file.name,
    folder: handoutFolder(file),
    file,
  });
  const all: Target[] = [...notes, ...saved.filter((f) => f.folder === '讲义').map(document)];
  const clip = manage && clipboard?.scope === scope ? clipboard : undefined;
  function check(t: Target) {
    if (!manage || preview.dirty.has(t.id)) throw new WorkspaceError('请先保存修改，再操作讲义。');
    const match = all.find((n) => n.id === t.id);
    if (
      !match ||
      match.name !== t.name ||
      match.folder !== t.folder ||
      match.file?.savedAt !== t.file?.savedAt
    )
      throw new WorkspaceError('讲义已变化，请重新选择。');
  }
  function names(folder: HandoutFolder) {
    return all.filter((n) => n.folder === folder).map((n) => n.name);
  }
  async function write(t: Target, name: string, destination?: HandoutFolder) {
    const folder = destination ?? t.folder;
    check(t);
    if (t.file) {
      const book = readBook(t.file.activities);
      if (folder !== '草稿' && book.fills?.some(hasBlankStatement))
        throw new WorkspaceError(blankStatementMessage);
      if (folder !== '草稿' && (book.choices?.some(incomplete) || book.fills?.some(incomplete)))
        throw new WorkspaceError('请先在「题目」中设置每道题的正确答案。');
      if (folder !== '草稿' && book.items.some((s) => s.review && s.activity.kind === 'scene'))
        throw new WorkspaceError('请先在讲义助手中核对 AI 制作的互动。');
      await saveHandoutFile(scope, t.file, name, destination);
    } else if (t.source) {
      await saveEntry(scope, directory, {
        id: destination ? 'copy:' + crypto.randomUUID() : t.id,
        source: t.source,
        folder,
        name,
      });
    }
    if (!destination && name !== t.name) preview.rename(t.source ?? t.id, name);
  }
  async function paste(folder: HandoutFolder) {
    if (!clip) return;
    const { target } = clip;
    const taken = names(folder);
    const name = taken.some((n) => n.toLowerCase() === target.name.toLowerCase())
      ? copyFilename(target.name, taken, target.file?.kind)
      : target.name;
    setError('');
    await write(target, name, folder);
    if (folder !== preview.folder) preview.navigate(folder);
  }
  function pasteActions(folder: WorkspaceFolder | null): FileAction[] {
    const target = folder === '讲义' ? '学生讲义' : folder;
    return manage && clip && isHandoutFolder(target)
      ? [{ label: '粘贴', icon: ClipboardPaste, run: () => paste(target) }]
      : [];
  }
  function select(t: Target) {
    setClipboard({ target: t, scope });
    notice('');
  }
  function menu(t: Target): FileAction[] {
    if (!manage) return [];
    return [
      { label: '重命名', icon: Pencil, divider: true, run: () => setEditing(t.id) },
      { label: '复制', icon: Copy, run: () => select(t) },
    ];
  }
  function remove(t: Target): FileAction[] {
    if (!manage) return [];
    if (t.file) return actions.documentActions(t.file);
    return [
      {
        label: '删除…',
        icon: Trash2,
        divider: true,
        run: () =>
          prompt({
            title: '删除课程讲义？',
            description: '将「' + t.name + '」从讲义目录中删除，保留原课程笔记和学习记录。',
            confirm: '删除',
            destructive: true,
            submit: async () => {
              check(t);
              await saveEntry(scope, directory, {
                id: t.id,
                source: t.source!,
                name: t.name,
                folder: 'removed',
              });
              if (clip?.target.id === t.id) setClipboard(undefined);
              notice('');
            },
          }),
      },
    ];
  }
  function failure(e: unknown) {
    setError(e instanceof WorkspaceError ? e.message : '操作失败，请重试。');
  }
  function props(t: Target) {
    if (!manage) return {};
    return {
      onFileKey: (e: KeyboardEvent<HTMLButtonElement>) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          setEditing(t.id);
        }
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
          e.preventDefault();
          select(t);
        }
      },
      rename:
        editing === t.id
          ? {
              suffix: t.file ? (t.name.match(/\.[^./]+$/)?.[0] ?? '') : '',
              finish: (value?: string) => {
                setEditing(undefined);
                if (!value || value === t.name) return;
                if (
                  /[\\/\r\n\0]/.test(value) ||
                  value === '.' ||
                  value === '..' ||
                  value.length > 255
                )
                  return setError('请输入有效的文件名。');
                if (
                  all.some(
                    (n) =>
                      n.folder === t.folder &&
                      n.id !== t.id &&
                      n.name.toLowerCase() === value.toLowerCase(),
                  )
                )
                  return setError('当前文件夹已有同名讲义。');
                setError('');
                void write(t, value).catch(failure);
              },
            }
          : undefined,
    };
  }
  const destination = preview.folder === '讲义' ? '学生讲义' : preview.folder;
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (
      !clip ||
      !manage ||
      !isHandoutFolder(destination) ||
      (e.target as HTMLElement).closest('input,textarea,dialog,[contenteditable]')
    )
      return;
    if (e.key === 'Escape') {
      setClipboard(undefined);
      notice('');
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      e.stopPropagation();
      void paste(destination).catch(failure);
    }
  }
  return {
    notes,
    menu,
    props,
    remove,
    pasteActions,
    document,
    onKeyDown,
    focusOnOpen: manage && !!clip && isHandoutFolder(destination),
  };
}
