import type { PrismaClient } from '../generated-prisma';
import { z } from 'zod';
import { readBook } from '@/lib/teaching-activity';
import { blankStatementMessage, hasBlankStatement, incomplete } from '@/lib/word-question';
import { command, directory, metadata, publish, setVisibility, transfer } from './schema';
import { conflict, forbidden, invalid, WorkspaceApiError } from './errors';
import { requireWorkspaceAccess, isDraft, isTeacherHandout } from './access';
import { contents, identity, item, select } from './records';
import { changeTeacherVisibility, writeHandoutDirectory } from './handout-directory';
import { syncLessonInk } from './ink';
import { syncWordBody } from './word-body';

const fileMutation = z.union([command, publish, transfer]);

export async function writeWorkspaceFile(db: PrismaClient, userId: string, body: unknown) {
  if (body && typeof body === 'object' && 'action' in body) {
    if (body.action === 'syncWordBody') return syncWordBody(db, userId, body);
    if (body.action === 'syncLessonInk') return syncLessonInk(db, userId, body);
  }
  const edit = directory.safeParse(body);
  if (edit.success) return writeHandoutDirectory(db, userId, edit.data);
  const change = setVisibility.safeParse(body);
  if (change.success) return changeTeacherVisibility(db, userId, change.data);

  const parsed = fileMutation.safeParse(body);
  if (!parsed.success) invalid();
  const input = parsed.data;
  const canManageHandouts = await requireWorkspaceAccess(db, userId, input);
  if (input.bucket === 'handout' && !canManageHandouts) forbidden();
  const key = identity(input);
  const where = { ...key, revision: input.expectedRevision, deleted: false };

  if ('action' in input) {
    return input.action === 'transferHandout'
      ? transferHandout(db, input, where)
      : publishHandout(db, input, where);
  }
  // A normal save (including from an older client) cannot change visibility.
  // Existing handouts without the draft marker remain published.
  let draft = input.bucket === 'handout';
  let teacherHandout = false;
  if (draft && input.expectedRevision > 0) {
    const prior = await db.nativeWorkspaceFile.findUnique({ where, select });
    if (!prior) conflict();
    draft = isDraft(prior);
    teacherHandout = isTeacherHandout(prior);
    if (
      !draft &&
      !input.deleted &&
      (metadata.handout.parse(prior.metadata).activities || input.metadata.activities)
    )
      conflict();
  }
  const data = contents(input);
  // Only a new upload can specify a folder. Legacy writes default to drafts.
  if (!input.deleted && input.destination) {
    if (input.bucket !== 'handout' || input.expectedRevision !== 0 || input.metadata.draft)
      invalid();
    if (input.metadata.activities) {
      const book = readBook(metadata.handout.parse(input.metadata).activities);
      if (book.fills?.some(hasBlankStatement))
        throw new WorkspaceApiError(400, blankStatementMessage);
      if (
        input.metadata.kind !== 'doc' ||
        book.items.length ||
        book.report ||
        (!book.choices?.length && !book.fills?.length && !book.cells?.length) ||
        book.choices?.some(incomplete) ||
        book.fills?.some(incomplete)
      )
        invalid();
    }
    draft = false;
    teacherHandout = input.destination === 'teacher';
  }
  if ('teacherHandout' in data.metadata && !teacherHandout) conflict();
  if (teacherHandout && !input.deleted) data.metadata = { ...data.metadata, teacherHandout: true };
  if (draft) data.metadata = { ...data.metadata, draft: true };
  else if ('draft' in data.metadata) conflict();
  if (input.expectedRevision === 0) {
    try {
      const row = await db.nativeWorkspaceFile.create({ data: { ...key, ...data }, select });
      return { item: item(row) };
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002')
        conflict();
      throw error;
    }
  }
  // One SQL compare-and-swap. Tombstones survive sync so an old offline copy cannot
  // resurrect a deleted file, and missing rows never authorize deletion of other files.
  const [row] = await db.nativeWorkspaceFile.updateManyAndReturn({
    where,
    data: { ...data, revision: { increment: 1 } },
    select,
  });
  if (!row) conflict();
  return { item: item(row) };
}

// These operations are private to the authorized handout branch above.
type CurrentFile = ReturnType<typeof identity> & { revision: number; deleted: boolean };

function pendingQuestions(raw: string) {
  const book = readBook(raw);
  if (book.fills?.some(hasBlankStatement)) throw new WorkspaceApiError(409, blankStatementMessage);
  return (
    book.items.some((s) => s.review && s.activity.kind === 'scene') ||
    book.choices?.some(incomplete) ||
    book.fills?.some(incomplete)
  );
}

async function publishHandout(
  db: PrismaClient,
  input: z.infer<typeof publish>,
  where: CurrentFile,
) {
  if (!input.expectedRevision) invalid();
  const prior = await db.nativeWorkspaceFile.findUnique({ where, select });
  if (!prior || !isDraft(prior)) conflict();
  const { draft: _draft, ...published } = metadata.handout.parse(prior.metadata);
  if (published.activities && pendingQuestions(published.activities))
    throw new WorkspaceApiError(409, '请先核对互动并设置每道题的答案。');
  const [row] = await db.nativeWorkspaceFile.updateManyAndReturn({
    where,
    data: {
      metadata:
        input.destination === 'teacher' ? { ...published, teacherHandout: true } : published,
      revision: { increment: 1 },
    },
    select,
  });
  if (!row) conflict();
  return { item: item(row) };
}

async function transferHandout(
  db: PrismaClient,
  input: z.infer<typeof transfer>,
  where: CurrentFile,
) {
  const prior = await db.nativeWorkspaceFile.findUnique({
    where,
    select: { ...select, data: true },
  });
  if (!prior || !prior.data) conflict();
  const sourceFolder = isDraft(prior) ? 'draft' : isTeacherHandout(prior) ? 'teacher' : 'student';
  // Rename in place. A different destination always requires a new file.
  if (!input.copyId && input.destination !== sourceFolder) conflict();
  const {
    draft: _draft,
    teacherHandout: _teacher,
    ...source
  } = metadata.handout.parse(prior.metadata);
  if (input.destination !== 'draft' && source.activities && pendingQuestions(source.activities))
    conflict();
  const next = {
    ...source,
    name: input.name,
    savedAt: Math.max(Date.now(), source.savedAt + 1),
    ...(input.destination === 'draft'
      ? { draft: true }
      : input.destination === 'teacher'
        ? { teacherHandout: true }
        : {}),
  };
  if (input.copyId) {
    const copy = identity({ ...input, id: input.copyId });
    const row = await db.nativeWorkspaceFile.create({
      data: {
        ...copy,
        metadata: next,
        data: prior.data,
        size: prior.size,
        sha256: prior.sha256,
        deleted: false,
      },
      select,
    });
    return { item: item(row) };
  }
  const [row] = await db.nativeWorkspaceFile.updateManyAndReturn({
    where,
    data: { metadata: next, revision: { increment: 1 } },
    select,
  });
  if (!row) conflict();
  return { item: item(row) };
}
