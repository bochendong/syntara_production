import { NextRequest, NextResponse } from 'next/server';
import { getOptionalPrisma } from '@/lib/server/prisma-safe';
import { nativePlatformApiAuthMode } from '@/lib/server/native-platform-access';
import {
  publicApiError,
  publicApiRequestId,
  publicApiSuccess,
  requireNativePlatformApi,
} from '@/lib/server/public-api';
import {
  submitWordChoice,
  authorizeChatVideo,
  authorizeSlides,
  authorizeHandoutBatch,
  authorizePaperProposal,
  readWorkspaceFiles,
  writeWorkspaceFile,
  watchWorkspaceInk,
  previewWorkspaceInk,
  WorkspaceApiError,
  maxWorkspaceBody,
} from '@/lib/server/native-workspace-files';

export const runtime = 'nodejs';
export const maxDuration = 360;

async function readBody(request: NextRequest) {
  const tooLarge = new WorkspaceApiError(413, '请上传不超过 25 MB 的文件。');
  if (Number(request.headers.get('content-length')) > maxWorkspaceBody) throw tooLarge;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > maxWorkspaceBody) {
      await reader.cancel();
      throw tooLarge;
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

async function handle(request: NextRequest) {
  const requestId = publicApiRequestId(request);
  const principal = await requireNativePlatformApi(request, requestId);
  if (principal instanceof NextResponse) return principal;
  if (nativePlatformApiAuthMode() === 'shared-test')
    return publicApiError(requestId, 403, 'unauthorized', '请先登录个人账号。');
  try {
    const db = getOptionalPrisma();
    if (db) {
      const body = request.method === 'POST' ? await readBody(request) : null;
      if (body?.action === 'gradeWordChoice' || body?.action === 'gradeWordFill')
        return publicApiSuccess(requestId, await submitWordChoice(db, principal.userId, body), {
          headers: { 'Cache-Control': 'private, no-store' },
        });
      if (body?.action === 'watchLessonInk')
        return await watchWorkspaceInk(db, principal.userId, body, request.signal);
      if (body?.action === 'previewLessonInk')
        return publicApiSuccess(requestId, previewWorkspaceInk(principal.userId, body), {
          headers: { 'Cache-Control': 'private, no-store' },
        });
      if (
        ['importProblemPdf', 'listProblemDrafts', 'publishProblemDrafts'].includes(body?.action)
      ) {
        const { problemDraftCommand } = await import('@/lib/server/problem-pdf-drafts');
        const { CourseAdmissionError } = await import('@/lib/server/course-admissions');
        try {
          const result = await problemDraftCommand(db, principal.userId, body, request.signal);
          return publicApiSuccess(requestId, result, {
            headers: { 'Cache-Control': 'private, no-store' },
          });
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
            body.action,
            error instanceof Error ? error.name : 'unknown',
          );
          return publicApiError(
            requestId,
            502,
            'generation_failed',
            body.action === 'importProblemPdf'
              ? 'PDF 转换未完成，请检查文件或拆分后重试。'
              : '无法处理题目草稿，请刷新后重试。',
          );
        }
      }
      if (body?.action === 'prepareSlides') {
        const { courseId, bytes } = await authorizeSlides(db, principal.userId, body);
        const { renderPresentation } = await import('@/lib/server/handout-renderer');
        const { organizeHandoutBatch, HandoutGenerationError } =
          await import('@/lib/server/native-handout');
        let rendered = false;
        try {
          const { pdf, pageCount } = await renderPresentation(bytes, request.signal);
          rendered = true;
          // Longer decks use the existing bounded page-image batches to avoid truncated output.
          const plan =
            pageCount <= 20
              ? await organizeHandoutBatch(
                  { pdf, pageCount },
                  principal.userId,
                  courseId,
                  request.signal,
                )
              : undefined;
          return publicApiSuccess(
            requestId,
            { dataBase64: pdf.toString('base64'), plan },
            { headers: { 'Cache-Control': 'private, no-store' } },
          );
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
      if (body?.action === 'chatVideo') {
        const { courseId, input } = await authorizeChatVideo(db, principal.userId, body);
        const { generateChatVideo, MovieUnavailable } = await import('@/lib/server/chat-video');
        try {
          const result = await generateChatVideo(input, principal.userId, courseId, request.signal);
          return publicApiSuccess(requestId, result, {
            headers: { 'Cache-Control': 'private, no-store' },
          });
        } catch (error) {
          return publicApiError(
            requestId,
            502,
            'generation_failed',
            error instanceof MovieUnavailable ? error.message : '视频讲解未能完成，请稍后重试。',
          );
        }
      }
      if (body?.action === 'organizeHandout' || body?.action === 'proposePaper') {
        const grant =
          body.action === 'proposePaper'
            ? await authorizePaperProposal(db, principal.userId, body)
            : await authorizeHandoutBatch(db, principal.userId, body);
        const { courseId } = grant;
        const { organizeHandoutBatch, HandoutGenerationError } =
          await import('@/lib/server/native-handout');
        try {
          const plan = await organizeHandoutBatch(
            grant.action === 'proposePaper' ? { proposal: grant.request } : grant.batch,
            principal.userId,
            courseId,
            request.signal,
          );
          return publicApiSuccess(requestId, plan, {
            headers: { 'Cache-Control': 'private, no-store' },
          });
        } catch (error) {
          return publicApiError(
            requestId,
            502,
            'generation_failed',
            error instanceof HandoutGenerationError
              ? error.message
              : 'AI 整理暂时不可用，请稍后重试。',
          );
        }
      }
      const result =
        request.method === 'GET'
          ? await readWorkspaceFiles(
              db,
              principal.userId,
              Object.fromEntries(request.nextUrl.searchParams),
            )
          : await writeWorkspaceFile(db, principal.userId, body);
      return publicApiSuccess(requestId, result, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
  } catch (error) {
    if (error instanceof WorkspaceApiError) {
      const code =
        error.status === 403
          ? 'unauthorized'
          : error.status === 404
            ? 'not_found'
            : error.status === 409
              ? 'idempotency_conflict'
              : 'invalid_request';
      return publicApiError(requestId, error.status, code, error.message);
    }
    // A storage outage must never look like an empty workspace to a syncing client.
  }
  return publicApiError(requestId, 503, 'upstream_error', '工作空间同步暂不可用，请稍后重试。');
}

export const GET = handle;
export const POST = handle;
