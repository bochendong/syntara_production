import { NextRequest, NextResponse } from 'next/server';
import { JobConflictError } from '@/features/background-jobs/server/store';
import {
  nativeMiniLectureRequestSchema,
  type NativeMiniLectureErrorBody,
  type NativeMiniLectureSuccessBody,
} from '@/features/native-api/domain/mini-lecture';
import {
  generateNativeMiniLecture,
  NativeMiniLectureServiceError,
} from '@/features/native-api/server/mini-lecture-service';
import {
  generateStoredNativeMiniLecture,
  loadNativeMiniLectureManifest,
} from '@/features/native-api/server/mini-lecture-store';
import { markInternalRequestHeaders } from '@/lib/server/internal-request';
import { nativePlatformApiAuthMode } from '@/lib/server/native-platform-access';
import { getOptionalPrisma } from '@/lib/server/prisma-safe';
import {
  publicApiError,
  publicApiRequestId,
  publicApiSuccess,
  requireNativePlatformApi,
} from '@/lib/server/public-api';
import { withRequestContext } from '@/lib/server/request-context';

export const runtime = 'nodejs';
export const maxDuration = 300;

function errorResponse(
  error: NativeMiniLectureErrorBody['error'],
  status: number,
  requestId: string,
): Response {
  const body: NativeMiniLectureErrorBody = { ok: false, error };
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Request-Id': requestId,
    },
  });
}

async function lectureAccount(request: NextRequest, requestId: string) {
  const principal = await requireNativePlatformApi(request, requestId);
  if (principal instanceof NextResponse) return principal;
  if (nativePlatformApiAuthMode() === 'shared-test') {
    return publicApiError(requestId, 401, 'unauthorized', '请登录个人账号使用课堂讲解。');
  }
  const db = getOptionalPrisma();
  if (!db) return publicApiError(requestId, 503, 'auth_not_configured', '课堂存储服务暂不可用。');
  return { db, userId: principal.userId };
}

export async function GET(request: NextRequest): Promise<Response> {
  const requestId = publicApiRequestId(request);
  const account = await lectureAccount(request, requestId);
  if (account instanceof NextResponse) return account;
  const id = request.nextUrl.searchParams.get('id')?.trim();
  if (!id || id.length > 200)
    return publicApiError(requestId, 400, 'invalid_request', '缺少课堂编号。');
  const manifest = await loadNativeMiniLectureManifest(account.db, account.userId, id);
  if (!manifest) return publicApiError(requestId, 404, 'not_found', '找不到这个课堂讲解。');
  return publicApiSuccess(requestId, manifest);
}

export async function POST(request: NextRequest): Promise<Response> {
  const requestId = publicApiRequestId(request);
  const principal = await lectureAccount(request, requestId);
  if (principal instanceof NextResponse) return principal;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorResponse(
      {
        code: 'INVALID_REQUEST',
        stage: 'validation',
        message: 'Request body must be valid JSON.',
        retryable: false,
      },
      400,
      requestId,
    );
  }

  const bodyRecord =
    rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : null;
  const headerIdempotencyKey = request.headers.get('idempotency-key')?.trim() || undefined;
  const bodyIdempotencyKey =
    typeof bodyRecord?.idempotencyKey === 'string' ? bodyRecord.idempotencyKey.trim() : undefined;
  if (headerIdempotencyKey && bodyIdempotencyKey && headerIdempotencyKey !== bodyIdempotencyKey) {
    return errorResponse(
      {
        code: 'INVALID_REQUEST',
        stage: 'validation',
        message: 'Idempotency-Key header must match body.idempotencyKey.',
        retryable: false,
      },
      400,
      requestId,
    );
  }
  if (bodyRecord && !bodyIdempotencyKey && headerIdempotencyKey) {
    bodyRecord.idempotencyKey = headerIdempotencyKey;
  }

  const parsed = nativeMiniLectureRequestSchema.safeParse(bodyRecord);
  if (!parsed.success || !parsed.data.idempotencyKey) {
    return errorResponse(
      {
        code: 'INVALID_REQUEST',
        stage: 'validation',
        message: parsed.success
          ? 'idempotencyKey or Idempotency-Key header is required.'
          : 'Mini-lecture request validation failed.',
        retryable: false,
        details: parsed.success
          ? undefined
          : {
              issues: parsed.error.issues.map((issue) => ({
                path: issue.path.join('.'),
                code: issue.code,
                message: issue.message,
              })),
            },
      },
      400,
      requestId,
    );
  }
  const idempotencyKey = parsed.data.idempotencyKey;

  try {
    const serviceHeaders = new Headers(request.headers);
    serviceHeaders.set('x-user-id', principal.userId);
    markInternalRequestHeaders(serviceHeaders);
    const input = { ...parsed.data, idempotencyKey };
    const result = await generateStoredNativeMiniLecture(
      principal.db,
      principal.userId,
      input,
      async () =>
        withRequestContext(
          {
            userId: principal.userId,
            route: '/api/native/v1/mini-lectures',
            operationCode: 'native_mini_lecture_generation',
            chargeReason: '生成原生端图片课堂讲解',
          },
          () =>
            generateNativeMiniLecture({
              context: {
                requestUrl: request.url,
                headers: serviceHeaders,
              },
              input,
            }),
        ),
    );
    if (!result) return publicApiError(requestId, 404, 'not_found', '找不到这个课程。');
    const body: NativeMiniLectureSuccessBody = {
      ok: true,
      data: result.manifest,
      meta: {
        idempotency: {
          key: idempotencyKey,
          replayed: result.replayed,
          scope: 'account',
        },
      },
    };
    return Response.json(body, {
      status: result.replayed ? 200 : 201,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Idempotent-Replay': result.replayed ? 'true' : 'false',
        'X-Request-Id': requestId,
      },
    });
  } catch (error) {
    if (error instanceof JobConflictError) {
      return errorResponse(
        {
          code: 'IDEMPOTENCY_CONFLICT',
          stage: 'idempotency',
          message: error.message,
          retryable: false,
        },
        409,
        requestId,
      );
    }
    if (error instanceof NativeMiniLectureServiceError) {
      return errorResponse(
        {
          code: error.code,
          stage: error.stage,
          message: error.message,
          retryable: error.retryable,
          details: error.details,
        },
        error.status,
        requestId,
      );
    }
    return errorResponse(
      {
        code: 'INTERNAL_ERROR',
        stage: 'internal',
        message: '课堂讲解生成或保存失败，请重试。',
        retryable: true,
      },
      500,
      requestId,
    );
  }
}
