import { createHash } from 'node:crypto';
import type { z } from 'zod';
import type { NativeWorkspaceFile } from '../generated-prisma';
import { generalChat, metadata, maxBytes, maxMetadata, type command, type target } from './schema';
import { invalid } from './errors';

export function identity({ bucket, courseId: scopeId, accountId, id }: z.infer<typeof target>) {
  const courseId = scopeId === generalChat ? null : scopeId;
  if (
    (bucket === 'handout') !== id.startsWith('handout:') ||
    (bucket === 'folder' && !id.startsWith('local:'))
  )
    invalid();
  const ownerId = bucket === 'handout' ? null : accountId;
  const key = createHash('sha256')
    .update(JSON.stringify([courseId, ownerId, bucket, id]))
    .digest('hex');
  return { key, ownerId, courseId, bucket, id };
}
export const select = {
  bucket: true,
  id: true,
  metadata: true,
  size: true,
  sha256: true,
  deleted: true,
  revision: true,
  updatedAt: true,
} as const;
export function item(row: Pick<NativeWorkspaceFile, keyof typeof select>) {
  return { ...row, updatedAt: row.updatedAt.getTime() };
}

export function contents(input: z.infer<typeof command>) {
  if (input.deleted) {
    if (input.expectedRevision === 0) invalid();
    return { metadata: {}, data: null, deleted: true, sha256: '', size: 0 };
  }
  const parsed = metadata[input.bucket].safeParse(input.metadata);
  if (!parsed.success || Buffer.byteLength(JSON.stringify(parsed.data)) > maxMetadata) invalid();
  const meta = parsed.data;
  const data = Buffer.from(input.dataBase64, 'base64');
  if (data.length > maxBytes || data.toString('base64') !== input.dataBase64) invalid();
  if (input.bucket === 'folder') {
    if (data.length || ('parent' in meta && meta.parent === input.id)) invalid();
  } else if (!data.length && !('kind' in meta && meta.kind === 'lecture')) invalid();
  if ('byteLength' in meta && meta.byteLength !== undefined && meta.byteLength !== data.length)
    invalid();
  return {
    metadata: meta,
    data,
    size: data.length,
    sha256: createHash('sha256').update(data).digest('hex'),
    deleted: false,
  };
}
