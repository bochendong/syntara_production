import { useMemo } from 'react';
import { compareHandouts } from '../../../../../lib/handout-order';
import { attachmentName } from '../FileVisual';
import { visibleBankProblems } from '../../data/problem-bank-filters';
import { isPrivateProblem, useCourseLayers } from '../../lib/course-layers';
import { classSessionLabel } from '../../lib/class-session-label';
import {
  matchingDocuments,
  type WorkspaceFolder,
  handoutFolder,
  isBankGroupFolder,
  isHandoutFolder,
  splitCourseNotebooks,
  isLocalFolder,
  courseChats,
  courseQuestions,
  visibleBankFolders,
  courseRootFolders,
  studentFolder,
  studentSessions,
} from '../../lib/course-files';
import { useListWindow } from '../GlassLoadMore';
import { useHandoutActions } from '../useHandoutActions';
import type { CourseFilesProps } from './types';
import type { CourseDirectory } from './useCourseDirectory';

const folderUnits = { 题库: '题', 记忆: '条', 课堂: '节' } as const;

export type FileListing = ReturnType<typeof useFileListing>;

export function useFileListing(
  {
    workspace,
    preview,
    chat,
    wordScope,
    questions,
    studentRecords,
    attachments,
    canBrowseStudents,
  }: CourseFilesProps,
  directory: CourseDirectory,
) {
  const {
    saved,
    temporary,
    canManageHandouts,
    visible,
    local,
    folder,
    actions,
    setNotice,
    handoutDirectories,
  } = directory;
  const { query } = preview;
  const { course, notebooks, problems, memories } = workspace;
  const layers = useCourseLayers(course.id);
  const bank = useMemo(
    () =>
      courseQuestions(
        visibleBankProblems(problems, (p) => isPrivateProblem(layers, p.id)),
        questions,
      ),
    [problems, layers, questions],
  );
  const sessions = useMemo(
    () => studentSessions(course.id, studentRecords?.state),
    [course.id, studentRecords?.state],
  );
  const originals = new Set(temporary.map((row) => row.id));
  const files = attachments.filter((entry) => !originals.has('upload:' + entry.digest));
  // Chat-created Word notes stay in their chosen location. Reference the same document here.
  const chatNotes = saved.filter((row) => row.id.startsWith('agent-'));
  const library = useMemo(
    () =>
      splitCourseNotebooks(
        course.id,
        [...notebooks].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true })),
        layers.privateNotebookIds,
      ),
    [course.id, notebooks, layers.privateNotebookIds],
  );
  const handoutActions = useHandoutActions(
    wordScope,
    library.handouts,
    saved,
    preview,
    canManageHandouts,
    visible,
    actions,
    setNotice,
  );
  const counts = {
    讲义: handoutActions.notes.length,
    笔记: library.notes.length,
    题库: bank.length,
    记忆: memories.length,
    课堂: sessions.length,
  };
  function folderDetail(name: WorkspaceFolder) {
    if (isBankGroupFolder(name)) return; // Progress is rendered by the bank itself.
    const nested = local.filter((row) => row.parent === name).length;
    if (isLocalFolder(name))
      return nested + saved.filter((row) => row.folder === name).length + ' 项';
    if (isHandoutFolder(name)) {
      const count = saved.filter(
        (row) => row.folder === '讲义' && handoutFolder(row) === name,
      ).length;
      return count + handoutActions.notes.filter((n) => n.folder === name).length + ' 项';
    }
    if (studentFolder(name)) return '按学期 · 只读';
    if (name === '临时文件') return temporary.length + files.length + chatNotes.length + ' 项';
    if (name === '设置') return '课程设置';
    if (name === '题目') return bank.length + ' 题';
    if (name === '题库草稿') return '上传 PDF · 审核题目';
    if (name === '错题本') return '复习错题';
    if (name === '聊天')
      return Math.max(workspace.conversations.length, chat.totalCount) + ' 个会话';
    const docs = saved.filter((item) => item.folder === name).length;
    if (name === '讲义' || name === '笔记') return counts[name] + docs + nested + ' 项';
    const native =
      name === '课堂' && !studentRecords ? 'Agent 讲解' : counts[name] + ' ' + folderUnits[name];
    return [native, nested && nested + ' 个文件夹', docs && docs + ' 份文档']
      .filter(Boolean)
      .join(' · ');
  }
  const needle = query.trim().toLowerCase();
  const root = !folder && !needle;
  const filesOnly = !!preview.split.picker;
  const roots = courseRootFolders(canBrowseStudents, filesOnly);
  const matches = (text: string) => text.toLowerCase().includes(needle);
  const show = (key: WorkspaceFolder) => !root && (folder ? folder === key : roots.includes(key));
  const chats = useMatchingChats(show('聊天'), course.id, workspace.conversations, query);
  const moreChats = folder === '聊天' && !needle && chat.hasMore;

  const docs = matchingDocuments(directory, needle, filesOnly);
  const notes = show('笔记') ? library.notes.filter((item) => matches(item.name)) : [];
  const notebookHandouts =
    isHandoutFolder(folder) || folder === '讲义' || (!!needle && !folder)
      ? handoutActions.notes.filter(
          (item) =>
            (isHandoutFolder(folder)
              ? item.folder === folder
              : !!needle || item.folder !== '草稿') && matches(item.name),
        )
      : [];
  // Resolve the visible names first. A Word upload and a notebook share the
  // same course sequence, even when the results span several pages.
  const handouts = [...docs.filter((item) => item.folder === '讲义'), ...notebookHandouts].sort(
    compareHandouts,
  );
  const archived = show('临时文件') ? temporary.filter((row) => matches(row.name)) : [];
  const generated = folder === '临时文件' ? chatNotes.filter((row) => matches(row.name)) : [];
  const uploads = show('临时文件') ? files.filter(({ item }) => matches(attachmentName(item))) : [];
  const exercises =
    !filesOnly && !folder && needle ? bank.filter((item) => matches(item.title)) : [];
  const directories =
    root || (filesOnly && !folder)
      ? roots.filter(matches)
      : folder === '讲义'
        ? handoutDirectories.filter(matches)
        : folder === '题库'
          ? visibleBankFolders(canManageHandouts).filter(matches)
          : [];
  const recall = show('记忆')
    ? memories.filter((item) => matches(item.title + ' ' + item.text))
    : [];
  const records = show('课堂')
    ? sessions.filter((item) =>
        matches(
          [
            classSessionLabel(item),
            item.className,
            item.teacherName,
            ...item.items.map((row) => row.title),
          ].join(' '),
        ),
      )
    : [];
  const children = local.filter(
    (row) => (row.parent === folder || (!!needle && !folder)) && matches(row.name),
  );
  const groups = {
    children,
    otherDocs: docs.filter((item) => item.folder !== '讲义'),
    handouts,
    notes,
    uploads,
    archived,
    generated,
    exercises,
    recall,
    records,
    chats,
  };
  const lists = Object.values(groups);
  const {
    count: limit,
    hasHidden,
    showMore,
  } = useListWindow(
    Math.max(...lists.map((list) => list.length)),
    JSON.stringify([folder, query]),
    40,
  );
  const total = lists.reduce((sum, items) => sum + items.length, directories.length);

  return {
    docs,
    handoutActions,
    folderDetail,
    needle,
    root,
    filesOnly,
    moreChats,
    ...groups,
    directories,
    limit,
    hasHidden,
    showMore,
    total,
  };
}

function useMatchingChats(
  include: boolean,
  courseId: string,
  conversations: CourseFilesProps['workspace']['conversations'],
  query: string,
) {
  return useMemo(
    () => (include ? courseChats(courseId, conversations, query) : []),
    [include, courseId, conversations, query],
  );
}
