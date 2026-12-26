import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FilePlus2, FolderUp, Upload } from 'lucide-react';
import { chatFileKind, MAX_CHAT_FILE_BYTES } from '../../data/chat-files';
import { importWorkspaceFile, type WorkspaceRecord } from '../../data/workspace-files';
import {
  type WorkspaceFolder,
  handoutFolder,
  handoutCreationTargets,
  isHandoutFolder,
  isNoteFolder,
  uploadDestination,
  noteDirectoryPath,
} from '../../lib/course-files';
import type { FileAction } from '../CourseFileMenu';
import type { CourseFilesProps } from './types';
import type { CourseDirectory } from './useCourseDirectory';
import { convertible, prepareHandout, type ConversionMode } from './prepare-handout';

export type FileTransfers = ReturnType<typeof useFileTransfers>;

export function useFileTransfers(
  { wordScope, preview, workspace: { course } }: CourseFilesProps,
  { folder, canManageHandouts, managing, saved, actions, setNotice }: CourseDirectory,
  opening: string,
) {
  const { setError } = actions;
  const { setQuery, navigate } = preview;
  const courseName = course.courseCode || course.name;
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const destination = uploadDestination(folder, canManageHandouts);
  const [progress, setProgress] = useState('');
  const organizing = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      organizing.current?.abort();
    },
    [wordScope, managing],
  );
  const noteFolder = isNoteFolder(folder);
  function newHandouts(location: WorkspaceFolder | null) {
    return handoutCreationTargets(location, canManageHandouts).map((target) => ({
      label: location === '讲义' ? '新建 Word 讲义到「' + target + '」' : '新建 Word 讲义',
      icon: FilePlus2,
      run: () => {
        const names = new Set(
          [
            ...saved.filter((row) => row.folder === '讲义' && handoutFolder(row) === target),
            ...preview.tabs.filter((tab) => tab.kind === 'doc' && tab.newHandout === target),
          ].map((item) => item.name),
        );
        let name = '未命名讲义.docx';
        for (let i = 2; names.has(name); i++) name = '未命名讲义 ' + i + '.docx';
        preview.show({
          kind: 'doc',
          id: 'handout:' + crypto.randomUUID(),
          name,
          newHandout: target,
          teacherHandout: target === '老师讲义',
        });
      },
    }));
  }
  const additions: FileAction[] = noteFolder ? actions.create(folder) : newHandouts(folder);
  if (destination && !progress) {
    additions.push({
      label: '上传文件…',
      icon: Upload,
      divider: additions.length > 0,
      run: () => fileInput.current?.click(),
    });
    if (noteFolder)
      additions.push({
        label: '上传文件夹…',
        icon: FolderUp,
        run: () => folderInputRef.current?.click(),
      });
  }
  async function upload(files: File[], directory = false, target = destination) {
    if (!target || !files.length || progress || (directory && !isNoteFolder(target))) return;
    setError('');
    setNotice('');
    const errors: string[] = [];
    let skipped = 0;
    for (const [i, file] of files.entries()) {
      setProgress('正在导入 ' + (i + 1) + ' / ' + files.length);
      try {
        const path = directory ? noteDirectoryPath(file.webkitRelativePath) : [];
        const kind = /^image\/(png|jpeg|gif|webp|avif|bmp)$/i.test(file.type)
          ? 'image'
          : chatFileKind(file);
        if (/\.doc$/i.test(file.name)) throw new Error('请先用 Word 另存为 .docx 文件。');
        if (!kind) throw new Error('不支持此格式');
        if (!file.size || file.size > MAX_CHAT_FILE_BYTES)
          throw new Error('请选择非空且不超过 10 MB 的文件');
        if (kind === 'doc' || kind === 'slides') {
          const { officeArchive } = await import('../../data/office');
          await officeArchive(file);
        }
        const imported = await importWorkspaceFile(
          wordScope,
          file,
          isHandoutFolder(target) ? '讲义' : target,
          kind,
          path,
          {
            canManage: !!canManageHandouts,
            destination: isHandoutFolder(target) ? target : undefined,
          },
        );
        if (!imported) skipped++;
        else if (managing && folder === target && files.length === 1 && convertible(imported))
          setChoosing(imported);
      } catch (cause) {
        errors.push(
          (file.webkitRelativePath || file.name) +
            '：' +
            (cause instanceof Error ? cause.message : '保存失败'),
        );
      }
    }
    setProgress('');
    if (files.length > errors.length + skipped) setQuery('');
    const messages = errors.slice(0, 3);
    if (errors.length > 3) messages.push('另有 ' + (errors.length - 3) + ' 个文件未导入');
    if (skipped) messages.push(skipped + ' 个文件内容已存在，已跳过。');
    setError(messages.join('；'));
  }
  const [choosing, setChoosing] = useState<WorkspaceRecord>();
  const { setFileBusy } = preview;
  const fileBusy = Boolean(progress || opening || choosing);
  useLayoutEffect(() => {
    setFileBusy(fileBusy);
    return () => setFileBusy(false);
  }, [fileBusy, setFileBusy]);

  async function convert(item: WorkspaceRecord, mode: ConversionMode) {
    if (!managing || progress || organizing.current || !convertible(item)) return;
    setError('');
    setNotice('');
    if (preview.dirty.has(item.id)) return setError('请先保存修改，再转换讲义。');
    const job = typeof mode === 'object' ? new AbortController() : null;
    organizing.current = job;
    setProgress(job ? '正在读取讲义正文…' : '正在生成 Word 讲义…');
    try {
      const copy = await prepareHandout(wordScope, courseName, item, mode, job, setProgress);
      job?.signal.throwIfAborted();
      await saveCopy(copy.file, copy.preserved, copy.activities, copy.report);
    } catch (cause) {
      if (job?.signal.aborted) return;
      setError('未能转换，已保留原稿。' + (cause instanceof Error ? cause.message : '请重试。'));
    } finally {
      if (organizing.current === job) organizing.current = null;
      setProgress('');
    }
  }
  async function saveCopy(copy: File, preserved = 0, activities?: string, report = '') {
    const created = await importWorkspaceFile(wordScope, copy, '讲义', 'doc', [], {
      canManage: managing,
      activities,
      templated: true,
    });
    if (created) {
      navigate('草稿');
      setNotice(
        '已生成「' +
          copy.name +
          '」。原稿已保留。' +
          report +
          (preserved ? '有 ' + preserved + ' 处未通过校验，沿用原文。' : '') +
          '请检查草稿内容。',
      );
    } else setNotice('已存在相同的副本，请在讲义中查看。');
  }

  function cancel() {
    organizing.current?.abort();
    setProgress('正在停止整理…');
  }
  return {
    fileInput,
    folderInputRef,
    noteFolder,
    destination,
    progress,
    cancel,
    organizing,
    upload,
    choosing,
    setChoosing,
    convert,
    additions,
    newHandouts,
  };
}
