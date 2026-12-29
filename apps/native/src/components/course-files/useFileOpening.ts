import { useState } from 'react';
import { prepareChatImage } from '../../data/chat-images';
import { readPractice, readChatFile, type TemporaryFile } from '../../data/chat-temporary-files';
import { loadWorkspaceFile, type WorkspaceRecord } from '../../data/workspace-files';
import type { Citation } from '../../lib/chat-citation';
import type { Preview } from '../CoursePreview';
import type { Source } from '../WorkspaceFrame';
import { problemStatement } from '../../ai/problem-focus';
import {
  markdownFile,
  notebookFiles,
  savedFiles,
  temporaryFiles,
} from '../../data/workspace-chat-files';
import type { CourseFilesProps } from './types';
import type { CourseDirectory } from './useCourseDirectory';

export async function openSavedFile(
  preview: Preview,
  wordScope: string,
  item: WorkspaceRecord,
  citation?: Citation,
) {
  const existing = preview.tabs.find((tab) => tab.id === item.id);
  if (existing) return preview.show(existing, citation);
  const file = await loadWorkspaceFile(wordScope, item.id);
  if (item.kind === 'image') {
    const image = await prepareChatImage(file);
    preview.openAttachment({ ...image, id: item.id }, item.teacherHandout);
    return;
  }
  preview.show(
    {
      kind: item.kind,
      id: item.id,
      name: item.name,
      file,
      teacherHandout: item.teacherHandout,
    },
    citation,
  );
}

export async function openTemporaryFile(
  preview: Preview,
  wordScope: string,
  row: TemporaryFile,
  onOpenChatLecture: CourseFilesProps['onOpenChatLecture'],
  onOpenPractice: CourseFilesProps['onOpenPractice'],
) {
  if (row.kind === 'lecture') return onOpenChatLecture(row.deckId);

  if (row.kind === 'practice') return onOpenPractice(await readPractice(wordScope, row));
  const file = await readChatFile(wordScope, row);
  if (row.kind === 'image')
    preview.openAttachment({ ...(await prepareChatImage(file)), id: row.id });
  else
    preview.show({
      kind: row.kind,
      id: row.kind === 'doc' ? crypto.randomUUID() : row.id,
      temporaryId: row.id,
      file,
      name: row.name,
    });
}

export async function downloadOriginal(source: Promise<File>) {
  const file = await source;
  const link = document.createElement('a');
  link.download = file.name;
  link.href = URL.createObjectURL(file);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export type FileOpening = ReturnType<typeof useFileOpening>;

export function useFileOpening(
  {
    preview,
    wordScope,
    workspace,
    attachments,
    onOpenChatLecture,
    onOpenPractice,
  }: CourseFilesProps,
  { actions: { setError }, saved, temporary }: CourseDirectory,
) {
  const { problems, course, memories } = workspace;
  function readSaved(row: WorkspaceRecord) {
    if (preview.dirty.has(row.id))
      throw new Error('请先保存“' + row.name + '”的修改再添加到聊天。');
    return savedFiles(wordScope, row);
  }
  async function readProblem(id: string) {
    const problem = problems.find((p) => p.id === id && p.courseId === course.id);
    if (!problem) throw new Error('找不到这道题。');
    return markdownFile(problem.title, problemStatement(problem));
  }
  async function readTab(tab: Source) {
    if (tab.kind === 'note') return notebookFiles(course.id, tab.id);
    if (tab.kind === 'problem') return readProblem(tab.problemId);
    if (tab.kind === 'memory') {
      const memory = memories.find((m) => m.id === tab.memoryId);
      return markdownFile(tab.name, memory?.text ?? '');
    }
    const row = saved.find((item) => item.id === tab.id);
    if (row) return readSaved(row);
    if (preview.dirty.has(tab.id)) throw new Error('请先保存修改再添加到聊天。');
    const upload = attachments.find(({ item }) => item.id === tab.id);
    if (upload) return [upload.file];
    const archived = temporary.find((item) => item.id === tab.id);
    if (archived) return temporaryFiles(wordScope, archived);
    if (tab.kind === 'image') {
      const bytes = Uint8Array.from(atob(tab.src.split(',')[1]), (char) => char.charCodeAt(0));
      return [new File([bytes], tab.name, { type: 'image/jpeg' })];
    }
    if (tab.file) return [tab.file];
    throw new Error('请先保存这份文档再添加到聊天。');
  }
  const [opening, setOpening] = useState('');
  async function openTemporary(row: TemporaryFile) {
    if (row.kind === 'doc') setOpening(row.name);
    try {
      await openTemporaryFile(preview, wordScope, row, onOpenChatLecture, onOpenPractice);
    } catch {
      setError('无法打开这份临时文件。');
    } finally {
      setOpening('');
    }
  }
  async function openSaved(item: WorkspaceRecord) {
    if (item.kind === 'doc' && !preview.tabs.some((t) => t.id === item.id)) setOpening(item.name);
    try {
      await openSavedFile(preview, wordScope, item);
    } catch {
      setError('无法打开这份课程文件。');
    } finally {
      setOpening('');
    }
  }

  return { opening, readTab, readProblem, readSaved, openTemporary, openSaved };
}
