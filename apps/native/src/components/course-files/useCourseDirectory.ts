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
  onTeacherVisibilityChange,
}: CourseFilesProps) {
  const requestedFolder = preview.folder;
  const [documents, setSaved] = useState<WorkspaceRecord[]>([]);
  const localPreview = import.meta.env.DEV && import.meta.env.VITE_SYNTARA_STAGING_PREVIEW === true;
  const [previewVisibility, setPreviewVisibility] = useState<{ scope: string; visible: boolean }>();
  const visible =
    localPreview && canManageHandouts && previewVisibility?.scope === wordScope
      ? previewVisibility.visible
      : teacherHandoutsVisible;

  const directory = projectDirectory(documents, requestedFolder, canManageHandouts, visible);
  const { saved, managing } = directory;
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
  function changeVisibility(busy: boolean) {
    if (!managing || busy) return;
    const next = !visible;
    actions.prompt({
      title: next ? '向学生开放「老师讲义」？' : '向学生隐藏「老师讲义」？',
      description:
        (next
          ? '本课程学生将能查看和下载该文件夹中现有及今后添加的全部讲义。请先检查原件中的答案和批注。'
          : '学生同步后将不再看到此文件夹。已经下载的副本无法收回。') +
        (localPreview ? '本次设置仅在本地预览生效，不会更改测试服。' : ''),
      confirm: next ? '确认开放' : '确认隐藏',
      submit: async () => {
        if (localPreview) {
          setPreviewVisibility({ scope: wordScope, visible: next });
          return;
        }
        const { setTeacherHandoutsVisible } = await import('../../data/workspace-cloud');
        await setTeacherHandoutsVisible(wordScope, next);
        onTeacherVisibilityChange(next);
      },
    });
  }

  return {
    ...directory,
    canManageHandouts,
    visible,
    local,
    temporary,
    actions,
    notice,
    setNotice,
    changeVisibility,
  };
}
