import { useEffect, useState } from 'react';
import { watchChatFiles, type TemporaryFile } from '../../data/chat-temporary-files';
import { watchDirectory, type WorkspaceRecord } from '../../data/workspace-files';
import { projectDirectory, type LocalFolder } from '../../lib/course-files';
import { useCourseFileActions } from '../useCourseFileActions';
import type { CourseFilesProps } from './types';

export type CourseDirectory = ReturnType<typeof useCourseDirectory>;

export function useCourseDirectory({
  preview,
  wordScope,
  chatFiles,
  canManageHandouts = false,
  teacherHandoutsVisible = false,
}: CourseFilesProps) {
  const requestedFolder = preview.folder;
  const [documents, setSaved] = useState<WorkspaceRecord[]>([]);
  const visible = teacherHandoutsVisible;
  const directory = projectDirectory(documents, requestedFolder, canManageHandouts, visible);
  const { saved } = directory;
  const [notice, setNotice] = useState('');
  const [local, setLocal] = useState<LocalFolder[]>([]);
  const actions = useCourseFileActions(
    preview,
    wordScope,
    local,
    saved,
    chatFiles,
    canManageHandouts,
  );

  const { setError } = actions;
  useEffect(() => {
    const subscription = watchDirectory(wordScope, canManageHandouts).subscribe({
      next: ({ documents, folders }) => {
        setSaved(documents);
        setLocal(folders);
      },
      error: () => setError('无法读取课程文件，仍可打开文件并导出。'),
    });
    return () => subscription.unsubscribe();
  }, [wordScope, setError, canManageHandouts, teacherHandoutsVisible]);
  const [temporary, setTemporary] = useState<TemporaryFile[]>([]);
  useEffect(() => {
    const subscription = watchChatFiles(wordScope).subscribe({
      next: setTemporary,
      error: () => setError('无法读取本机临时文件。'),
    });
    return () => subscription.unsubscribe();
  }, [wordScope, setError]);
  return {
    ...directory,
    canManageHandouts,
    visible,
    local,
    temporary,
    actions,
    notice,
    setNotice,
  };
}
