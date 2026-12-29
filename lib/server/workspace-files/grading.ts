import { z } from 'zod';
import type { PrismaClient } from '../generated-prisma';
import { readBook } from '@/lib/teaching-activity';
import { memorySubmissionSchema } from '@/lib/problem-bank/memory-grading';
import { gradeFill } from '@/lib/word-question';
import { gradeChoice } from '@/lib/word-choice';
import { identifier, metadata, scope, time } from './schema';
import { forbidden, invalid, WorkspaceApiError } from './errors';
import { requireWorkspaceAccess, isDraft, isTeacherHandout, teacherFolderVisible } from './access';
import { identity, select } from './records';

export async function submitWordChoice(db: PrismaClient, userId: string, body: unknown) {
  const parsed = scope
    .extend({
      action: z.enum(['gradeWordChoice', 'gradeWordFill']),
      id: identifier,
      savedAt: time,
      stem: z.string().min(1).max(128),
      selected: z.array(z.string().max(1024)).max(100),
      drawing: memorySubmissionSchema.optional(),
    })
    .strict()
    .safeParse(body);
  if (!parsed.success) invalid();
  const input = { ...parsed.data, bucket: 'handout' as const };
  if (
    input.drawing
      ? input.action !== 'gradeWordFill' || input.selected.length !== 0
      : !input.selected.length
  )
    invalid();
  const manage = await requireWorkspaceAccess(db, userId, input);
  const row = await db.nativeWorkspaceFile.findUnique({
    where: { ...identity(input), deleted: false },
    select,
  });
  if (!row || isDraft(row)) throw new WorkspaceApiError(404, '讲义尚未发布。');

  if (!manage && isTeacherHandout(row) && !(await teacherFolderVisible(db, input.courseId)))
    forbidden();
  const meta = metadata.handout.parse(row.metadata);
  const book = readBook(meta.activities);
  if (input.action === 'gradeWordFill') {
    const row = book.fills?.find((q) => q.stem === input.stem);
    if (!row || meta.savedAt !== input.savedAt)
      throw new WorkspaceApiError(409, '讲义已更新，请同步后重新打开。');
    const result = gradeFill(row, input.selected, input.drawing);
    if (!result) throw new WorkspaceApiError(400, '请检查填写内容或联系老师设置答案。');
    return result;
  }
  if (input.selected.length > 12 || input.selected.some((s) => s.length > 128)) invalid();
  const q = book.choices?.find((q) => q.stem === input.stem);
  if (!q || meta.savedAt !== input.savedAt)
    throw new WorkspaceApiError(409, '讲义已更新，请同步后重新打开。');
  const grade = gradeChoice(q, input.selected);
  if (!grade) throw new WorkspaceApiError(400, '请检查选项或联系老师设置答案。');
  return grade;
}
