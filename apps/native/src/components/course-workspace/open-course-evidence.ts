import { workspaceCitation } from '../../lib/chat-citation';
import { visibleWorkspace } from '../../ai/workspace';
import { readCourseLayers } from '../../lib/course-layers';
import { questionPath } from '../../../../../lib/student-chat-files';
import {
  bankFolders,
  studentSessions,
  workspaceFolders,
  type WorkspaceFolder,
} from '../../lib/course-files';
import { listChatFiles, type PracticeCopy } from '../../data/chat-temporary-files';
import { listWorkspaceFiles, listWorkspaceFolders } from '../../data/workspace-files';
import type { NativeTeachingEvidence } from '../../domain/teaching';
import { openSavedFile, openTemporaryFile } from '../course-files/useFileOpening';
import type { Preview } from '../CoursePreview';
import type { CourseReplyContext } from './request-course-reply';

type EvidenceNavigation = Pick<
  CourseReplyContext,
  'workspace' | 'wordScope' | 'activeScope' | 'phoneLayout' | 'studentRecords' | 'canAskStudents'
> & {
  preview: Preview;
  openMemoryDialog: (id: string) => void;
  openArchivedPractice: (copy: PracticeCopy) => void;
  openWorkspaceChat: (id: string) => void;
  openFolder: (folder: WorkspaceFolder) => void;
  openMiniLecture: (lecture: { id: string }) => void;
  setError: (message: string | null) => void;
};

// Resolve references against the current course, never against a similarly named file.
export async function openCourseEvidence(
  item: NativeTeachingEvidence,
  {
    workspace,
    wordScope,
    activeScope,
    phoneLayout,
    studentRecords,
    canAskStudents,
    preview,
    openMemoryDialog,
    openArchivedPractice,
    openWorkspaceChat,
    openFolder,
    openMiniLecture,
    setError,
  }: EvidenceNavigation,
) {
  const { workspaceKind: kind, workspaceFolder: folder, courseId } = item.metadata ?? {};
  const citation = workspaceCitation(item.metadata);
  const id = item.sourceId;
  setError(null);
  try {
    if (courseId && courseId !== workspace.course.id) throw Error();
    const current = visibleWorkspace(workspace, readCourseLayers(workspace.course.id));
    if (!kind || kind === 'folder') {
      // Older replies only recorded a folder and a label. Never guess by filename.
      const directory = ([...workspaceFolders, ...bankFolders, '临时文件'] as const).find(
        (name) => name === folder,
      );
      if (
        directory &&
        !(phoneLayout && ['题库', '题目', '错题本', '题库草稿', '课堂'].includes(directory))
      ) {
        openFolder(directory);
        return;
      }
    } else if (id) {
      if (kind === 'studentQuestions' && id === questionPath && canAskStudents) {
        openFolder(questionPath);
        return;
      }
      if (kind === 'directory') {
        const directory = (await listWorkspaceFolders(wordScope)).find((row) => row.id === id);
        if (!directory || activeScope.current !== wordScope) throw Error();
        openFolder(directory.id);
        return;
      }
      if (kind === 'temporary') {
        const row = (await listChatFiles(wordScope)).find((file) => file.id === id);
        if (!row || activeScope.current !== wordScope) throw Error();
        return await openTemporaryFile(
          preview,
          wordScope,
          row,
          (id) => void openMiniLecture({ id }),
          openArchivedPractice,
        );
      }
      if (kind === 'file') {
        const opened = preview.tabs.find(
          (tab) => tab.id === id && (tab.kind === 'doc' || tab.kind === 'ink'),
        );
        if (opened) return preview.show(opened, citation);
        const file = (await listWorkspaceFiles(wordScope)).find((f) => f.id === id);
        if (!file || activeScope.current !== wordScope) throw Error();
        return await openSavedFile(preview, wordScope, file, citation);
      }
      if (kind === 'notebook') {
        const note = current.notebooks.find((n) => n.id === id);
        if (note) return preview.openNote(note, citation);
      }
      if (kind === 'problem' && !phoneLayout) {
        const problem = current.problems.find((p) => p.id === id);
        if (problem) return preview.openQuestion(problem);
      }
      if (kind === 'memory' && current.memories.some((m) => m.id === id))
        return openMemoryDialog(id);
      if (kind === 'chat' && current.conversations.some((c) => c.id === id))
        return openWorkspaceChat(id);
      if (
        kind === 'session' &&
        !phoneLayout &&
        studentRecords &&
        studentSessions(workspace.course.id, studentRecords.state).some((s) => s.id === id)
      )
        return studentRecords.openSession(id);
    }
    throw Error();
  } catch {
    setError('无法打开引用的资料，请在当前课程工作空间确认它仍然可用。');
  }
}
