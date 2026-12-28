import { publicApiError } from '@/lib/server/public-api';
import {
  authorizeSlides,
  authorizeChatVideo,
  authorizeHandoutBatch,
  authorizePaperProposal,
  WorkspaceApiError,
} from '@/lib/server/native-workspace-files';
import { type WorkspaceRequest, workspaceSuccess } from './http';

export async function prepareSlides(
  { db, userId, requestId, signal }: WorkspaceRequest,
  body: unknown,
) {
  const { courseId, bytes } = await authorizeSlides(db, userId, body);
  const { renderPresentation } = await import('@/lib/server/handout-renderer');
  const { organizeHandoutBatch, HandoutGenerationError } =
    await import('@/lib/server/native-handout');
  let rendered = false;
  try {
    const { pdf, pageCount } = await renderPresentation(bytes, signal);
    rendered = true;
    // Longer decks use the existing bounded page-image batches to avoid truncated output.
    const plan =
      pageCount <= 20
        ? await organizeHandoutBatch({ pdf, pageCount }, userId, courseId, signal)
        : undefined;
    return workspaceSuccess(requestId, { dataBase64: pdf.toString('base64'), plan });
  } catch (error) {
    if (error instanceof WorkspaceApiError) throw error;
    console.warn(
      'PPTX conversion failed',
      rendered ? 'plan' : 'render',
      error instanceof Error ? error.name : 'unknown',
      error instanceof Error && 'status' in error ? error.status : undefined,
    );
    return publicApiError(
      requestId,
      502,
      'generation_failed',
      error instanceof HandoutGenerationError
        ? error.message
        : rendered
          ? 'AI 未能完整读取课件，请按章拆分或重试。'
          : 'PPTX 渲染失败，请检查课件或稍后重试。',
    );
  }
}

export async function chatVideo(
  { db, userId, requestId, signal }: WorkspaceRequest,
  body: unknown,
) {
  const { courseId, input } = await authorizeChatVideo(db, userId, body);
  const { generateChatVideo, MovieUnavailable } = await import('@/lib/server/chat-video');
  try {
    const result = await generateChatVideo(input, userId, courseId, signal);
    return workspaceSuccess(requestId, result);
  } catch (error) {
    return publicApiError(
      requestId,
      502,
      'generation_failed',
      error instanceof MovieUnavailable ? error.message : '视频讲解未能完成，请稍后重试。',
      error instanceof MovieUnavailable && error.usage ? { usage: error.usage } : undefined,
    );
  }
}

export async function planHandout(
  { db, userId, requestId, signal }: WorkspaceRequest,
  body: unknown,
  action: 'organizeHandout' | 'proposePaper',
) {
  const grant =
    action === 'proposePaper'
      ? await authorizePaperProposal(db, userId, body)
      : await authorizeHandoutBatch(db, userId, body);
  const { courseId } = grant;
  const { organizeHandoutBatch, HandoutGenerationError } =
    await import('@/lib/server/native-handout');
  try {
    const plan = await organizeHandoutBatch(
      grant.action === 'proposePaper' ? { proposal: grant.request } : grant.batch,
      userId,
      courseId,
      signal,
    );
    return workspaceSuccess(requestId, plan);
  } catch (error) {
    return publicApiError(
      requestId,
      502,
      'generation_failed',
      error instanceof HandoutGenerationError ? error.message : 'AI 整理暂时不可用，请稍后重试。',
    );
  }
}
