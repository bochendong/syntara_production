import { publicApiError } from '@/lib/server/public-api';
import {
  previewWorkspaceInk,
  submitWordChoice,
  watchWorkspaceInk,
  WorkspaceApiError,
  writeWorkspaceFile,
} from '@/lib/server/native-workspace-files';
import { type WorkspaceRequest, workspaceSuccess } from './http';
import { prepareSlides, chatVideo, planHandout } from './generation';

export async function dispatchCommand(context: WorkspaceRequest, body: unknown) {
  const { db, userId, requestId, signal } = context;
  // Inspect only the discriminator. Each operation validates its complete payload and scope.
  const action = body && typeof body === 'object' && 'action' in body ? body.action : undefined;
  switch (action) {
    case 'gradeWordChoice':
    case 'gradeWordFill':
      return workspaceSuccess(requestId, await submitWordChoice(db, userId, body));
    case 'inkLive': {
      const { inkLive } = await import('@/lib/server/ink-live');
      return workspaceSuccess(requestId, await inkLive(db, userId, body, signal));
    }
    case 'watchLessonInk':
      return watchWorkspaceInk(db, userId, body, signal);
    case 'previewLessonInk':
      return workspaceSuccess(requestId, previewWorkspaceInk(userId, body));
    case 'importProblemPdf':
    case 'listProblemDrafts':
    case 'publishProblemDrafts':
      return problemDraft(context, body, action);
    case 'prepareSlides':
      return prepareSlides(context, body);
    case 'chatVideo':
      return chatVideo(context, body);
    case 'organizeHandout':
    case 'proposePaper':
      return planHandout(context, body, action);
    default:
      return workspaceSuccess(requestId, await writeWorkspaceFile(db, userId, body));
  }
}

async function problemDraft(
  { db, userId, requestId, signal }: WorkspaceRequest,
  body: unknown,
  action: 'importProblemPdf' | 'listProblemDrafts' | 'publishProblemDrafts',
) {
  const { problemDraftCommand } = await import('@/lib/server/problem-pdf-drafts');
  const { CourseAdmissionError } = await import('@/lib/server/course-admissions');
  try {
    const result = await problemDraftCommand(db, userId, body, signal);
    return workspaceSuccess(requestId, result);
  } catch (error) {
    if (error instanceof WorkspaceApiError) throw error;
    if (error instanceof CourseAdmissionError)
      return publicApiError(
        requestId,
        error.status,
        error.status === 403 ? 'unauthorized' : 'invalid_request',
        error.message,
      );
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002')
      throw new WorkspaceApiError(409, '题库中已有相同题目，请核对后重试。');
    console.warn(
      'Question draft operation failed',
      action,
      error instanceof Error ? error.name : 'unknown',
    );
    return publicApiError(
      requestId,
      502,
      'generation_failed',
      action === 'importProblemPdf'
        ? 'PDF 转换未完成，请检查文件或拆分后重试。'
        : '无法处理题目草稿，请刷新后重试。',
    );
  }
}
