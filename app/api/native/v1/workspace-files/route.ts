import { NextRequest, NextResponse } from 'next/server';
import { getOptionalPrisma } from '@/lib/server/prisma-safe';
import { nativePlatformApiAuthMode } from '@/lib/server/native-platform-access';
import {
  publicApiError,
  publicApiRequestId,
  requireNativePlatformApi,
} from '@/lib/server/public-api';
import { readWorkspaceFiles, WorkspaceApiError } from '@/lib/server/native-workspace-files';
import { readBody, workspaceSuccess } from './http';
import { dispatchCommand } from './commands';

export const runtime = 'nodejs';
export const maxDuration = 360;

async function handle(request: NextRequest) {
  const requestId = publicApiRequestId(request);
  const principal = await requireNativePlatformApi(request, requestId);
  if (principal instanceof NextResponse) return principal;
  if (nativePlatformApiAuthMode() === 'shared-test')
    return publicApiError(requestId, 403, 'unauthorized', '请先登录个人账号。');
  try {
    const db = getOptionalPrisma();
    if (db) {
      const { userId } = principal;
      if (request.method === 'GET') {
        const params = Object.fromEntries(request.nextUrl.searchParams);
        return workspaceSuccess(requestId, await readWorkspaceFiles(db, userId, params));
      }
      const body = await readBody(request);
      // Wait inside the error boundary, including for streaming setup and generation.
      return await dispatchCommand({ db, userId, requestId, signal: request.signal }, body);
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
