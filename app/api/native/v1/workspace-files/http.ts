import type { NextRequest } from 'next/server';
import type { PrismaClient } from '@/lib/server/generated-prisma';
import { maxWorkspaceBody, WorkspaceApiError } from '@/lib/server/native-workspace-files';
import { publicApiSuccess } from '@/lib/server/public-api';

export type WorkspaceRequest = {
  db: PrismaClient;
  userId: string;
  requestId: string;
  signal: AbortSignal;
};

export function workspaceSuccess(requestId: string, data: unknown) {
  return publicApiSuccess(requestId, data, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function readBody(request: NextRequest): Promise<unknown> {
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
