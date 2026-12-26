import type { PrismaClient } from '../generated-prisma';
import { z } from 'zod';
import { paperRequest } from '@/lib/paper-plan';
import { handoutBatch } from '@/lib/handout-plan';
import { generalChat, scope } from './schema';
import { forbidden, invalid } from './errors';
import { requireWorkspaceAccess } from './access';

const chatVideo = scope
  .extend({
    action: z.literal('chatVideo'),
    mode: z.enum(['quick', 'motion']).optional(),
    question: z.string().trim().min(1).max(4000),
    reply: z.string().trim().min(1).max(20000),
  })
  .strict();

export async function authorizeChatVideo(db: PrismaClient, userId: string, body: unknown) {
  const parsed = chatVideo.safeParse(body);
  if (!parsed.success) invalid();
  // General chat is account-scoped. Course chat additionally requires active course access.
  await requireWorkspaceAccess(db, userId, parsed.data);
  const { courseId, question, reply, mode } = parsed.data;
  return {
    courseId: courseId === generalChat ? null : courseId,
    input: { question, reply, ...(mode ? { mode } : {}) },
  };
}

const prepareSlides = scope
  .extend({
    action: z.literal('prepareSlides'),
    dataBase64: z
      .string()
      .min(4)
      .max(Math.ceil((10 * 1024 * 1024) / 3) * 4),
  })
  .strict();

export async function authorizeSlides(db: PrismaClient, userId: string, body: unknown) {
  const parsed = prepareSlides.safeParse(body);
  if (!parsed.success) invalid();
  if (!(await requireWorkspaceAccess(db, userId, parsed.data))) forbidden();
  const bytes = Buffer.from(parsed.data.dataBase64, 'base64');
  if (
    bytes.length > 10 * 1024 * 1024 ||
    bytes.toString('base64') !== parsed.data.dataBase64 ||
    bytes.length < 4 ||
    bytes.readUInt16LE(0) !== 0x4b50
  )
    invalid();
  return { courseId: parsed.data.courseId, bytes };
}

const organize = scope
  .extend({
    action: z.literal('organizeHandout'),
    batch: handoutBatch,
  })
  .strict();

export async function authorizeHandoutBatch(db: PrismaClient, userId: string, body: unknown) {
  const parsed = organize.safeParse(body);
  if (!parsed.success) invalid();
  if (!(await requireWorkspaceAccess(db, userId, parsed.data))) forbidden();
  return parsed.data;
}

const proposal = scope
  .extend({ action: z.literal('proposePaper'), request: paperRequest })
  .strict();
export async function authorizePaperProposal(db: PrismaClient, userId: string, body: unknown) {
  const parsed = proposal.safeParse(body);
  if (!parsed.success) invalid();
  if (!(await requireWorkspaceAccess(db, userId, parsed.data))) forbidden();
  return parsed.data;
}
