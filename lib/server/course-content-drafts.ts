import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { DbClient } from './repositories/types';
import type { CourseUpdateSummary } from '@/lib/course-space/course-update-summary';
import {
  canManageCourseContent,
  CourseAdmissionError,
  lockAdmissionCourse,
  requireCourseManagement,
  requireCourseMaterialWriter,
} from './course-admissions';
import {
  notebookProblemImportDraftSchema,
  notebookProblemPublicContentSchema,
} from '@/lib/problem-bank/schema';
import {
  normalizeDraftForPersistence,
  withCodeReferenceVerification,
} from './notebook-problems/service';
import { draftHasCompleteAnswer } from './notebook-problems/import.core.llm';
import { courseProblemDedupeKey } from '@/features/problems/domain/problem-dedupe';
import { toPrismaJson } from './prisma-json';
import { refreshCourseSummaryFields } from './repositories/notebook-repository';

export const examFigureReviewWarning =
  '请核对自动截取的原卷题图，确认无缺边、批注、答案或个人信息后保存。';

type Section = { id: string; title: string; order: number; markdown: string };
type DraftPayload = {
  name: string;
  title: string;
  markdownSections: Section[];
  publicContentJson: Record<string, unknown>;
  gradingJson: Record<string, unknown>;
  chapterId?: string | null;
  notebookId?: string | null;
  type: import('@/lib/server/generated-prisma').NotebookProblemType;
  status: import('@/lib/server/generated-prisma').NotebookProblemStatus;
  difficulty: import('@/lib/server/generated-prisma').NotebookProblemDifficulty;
  points: number;
  tags: string[];
  order: number;
  source?: string;
  sourceMeta?: unknown;
  secretJudge?: unknown;
  baseSecretFingerprint?: string;
  importWarnings?: string[];
  dedupeKey: string;
};
const secretFingerprint = (value: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(value ?? null))
    .digest('hex');
type Kind = 'notes' | 'problems';
export type ContentDraft = {
  courseId: string;
  kind: Kind;
  targetId: string;
  operation: 'save' | 'delete';
  payload: DraftPayload;
  baseUpdatedAt: Date | null;
  updatedAt: Date;
};
/** Only independent, unapplied drafts can contain changes that students cannot see yet. */
export function summarizeContentDrafts(drafts: ContentDraft[]) {
  const summary: CourseUpdateSummary & { deletions: number; draftCount: number } = {
    addedProblems: 0,
    updatedProblems: 0,
    addedNotebooks: 0,
    updatedNotebooks: 0,
    deletions: 0,
    draftCount: 0,
  };
  for (const draft of drafts) {
    if (draft.operation === 'delete') {
      summary.deletions += 1;
    } else if (draft.kind === 'problems' && draft.payload.status === 'draft') {
      summary.draftCount += 1;
    } else {
      const key =
        draft.kind === 'notes'
          ? draft.baseUpdatedAt
            ? 'updatedNotebooks'
            : 'addedNotebooks'
          : draft.baseUpdatedAt
            ? 'updatedProblems'
            : 'addedProblems';
      summary[key] += 1;
    }
  }
  return summary;
}

export async function draftAuthority(db: DbClient, userId: string, courseId: string) {
  const course = await requireCourseManagement(db, userId, courseId);
  if (!(await canManageCourseContent(db, userId, course)))
    throw new CourseAdmissionError(403, '没有课程内容管理权限。');
  return course;
}
export async function contentDrafts(db: DbClient, courseId: string) {
  return db.$queryRaw<
    ContentDraft[]
  >`SELECT * FROM "CourseContentDraft" WHERE "courseId" = ${courseId} ORDER BY "updatedAt", "targetId"`;
}
async function put(db: DbClient, draft: Omit<ContentDraft, 'updatedAt'>) {
  await db.$executeRaw`INSERT INTO "CourseContentDraft" ("courseId", "kind", "targetId", "operation", "payload", "baseUpdatedAt") VALUES (${draft.courseId}, ${draft.kind}, ${draft.targetId}, ${draft.operation}, ${JSON.stringify(draft.payload)}::jsonb, ${draft.baseUpdatedAt?.toISOString() ?? null}::timestamp) ON CONFLICT ("courseId", "kind", "targetId") DO UPDATE SET "operation" = EXCLUDED."operation", "payload" = EXCLUDED."payload", "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)`;
}
// Build the allowed edit from the stored draft, not from the client's other
// fields. Comparing the whole result also catches reordered parts, changes to
// images, and attempts to drop a previously saved size.
function resizedExamContent(original: Record<string, unknown>, input: unknown) {
  const parsed = notebookProblemPublicContentSchema.safeParse(input);
  if (!parsed.success) return;
  const content = parsed.data;
  const resized = { ...original };
  if (content.handoutAnswerSize) resized.handoutAnswerSize = content.handoutAnswerSize;
  if (content.type === 'multipart' && Array.isArray(original.parts)) {
    resized.parts = original.parts.map((part, index) => {
      const size = content.parts[index]?.content.handoutAnswerSize;
      return size ? { ...part, content: { ...part.content, handoutAnswerSize: size } } : part;
    });
  }
  if (isDeepStrictEqual(resized, input) && !isDeepStrictEqual(resized, original)) return resized;
}

export async function stageContent(
  db: DbClient,
  userId: string,
  courseId: string,
  kind: Kind,
  id: string | null,
  patch: Record<string, unknown>,
  deleting = false,
  expectedUpdatedAt?: number,
) {
  await lockAdmissionCourse(db, courseId);
  const course = await requireCourseMaterialWriter(db, userId, courseId);
  const previous = id
    ? (await contentDrafts(db, courseId)).find((row) => row.kind === kind && row.targetId === id)
    : undefined;
  const live = id
    ? kind === 'notes'
      ? await db.notebook.findFirst({
          where: { id, courseId, ownerId: course.ownerId, removedAt: null },
          include: { markdownSections: true },
        })
      : await db.notebookProblem.findFirst({
          where: { id, courseId, ownerId: null, status: { not: 'archived' } },
          include: { secret: true },
        })
    : null;
  if (
    patch.draftRevision !== undefined &&
    (!previous || previous.baseUpdatedAt || previous.updatedAt.getTime() !== patch.draftRevision)
  )
    throw new CourseAdmissionError(409, '草稿已更新，请重新打开再编辑。');
  if (id && !live && !previous) throw new CourseAdmissionError(404, '内容不存在。');
  if (
    expectedUpdatedAt !== undefined &&
    (previous || live?.updatedAt.getTime() !== expectedUpdatedAt)
  )
    throw new CourseAdmissionError(409, '原题或草稿已更新，请重新读取后再修改。');
  if (
    patch.type !== undefined &&
    (kind !== 'problems' ||
      !live ||
      !('type' in live) ||
      live.type !== 'table' ||
      patch.type !== 'multipart' ||
      expectedUpdatedAt === undefined ||
      !patch.publicContent ||
      !patch.grading)
  )
    throw new CourseAdmissionError(400, '只支持将当前版本的表格题转换为分小问题。');
  if (previous?.operation === 'delete' && !deleting)
    throw new CourseAdmissionError(409, '请先撤销待删除操作。');
  const targetId = id || randomUUID();
  if (deleting && !live) {
    await db.$executeRaw`DELETE FROM "CourseContentDraft" WHERE "courseId"=${courseId} AND "kind"=${kind} AND "targetId"=${targetId}`;
    return;
  }
  const { draftRevision, confirmFigures, ...fields } = patch;
  // Confirm only the exact revision that was displayed. The ordinary editor
  // posts both content and grading even when the teacher only changed a title.
  if (confirmFigures === true) {
    if (
      kind !== 'problems' ||
      live ||
      deleting ||
      !previous ||
      draftRevision === undefined ||
      previous.payload.source !== 'pdf' ||
      Object.keys(fields).length ||
      !previous.payload.importWarnings?.includes(examFigureReviewWarning)
    )
      throw new CourseAdmissionError(400, '请重新打开原卷题图，单独确认当前版本。');
    const importWarnings = previous.payload.importWarnings.filter(
      (warning) => warning !== examFigureReviewWarning,
    );
    await put(db, {
      courseId,
      kind,
      targetId,
      operation: 'save',
      baseUpdatedAt: null,
      payload: { ...previous.payload, importWarnings },
    });
    return;
  }
  // The size control posts public content alone. Keep the original grading,
  // verification results and review warnings byte-for-byte until publication.
  // A new draft can already be marked for the next release without going live.
  if (
    kind === 'problems' &&
    !live &&
    previous?.operation === 'save' &&
    (previous.payload.source === 'pdf' || draftRevision !== undefined) &&
    fields.publicContent !== undefined &&
    fields.grading === undefined
  ) {
    const publicContentJson =
      draftRevision !== undefined &&
      (previous.payload.status === 'draft' || previous.payload.status === 'published') &&
      Object.keys(fields).length === 1 &&
      resizedExamContent(previous.payload.publicContentJson, fields.publicContent);
    if (!publicContentJson)
      throw new CourseAdmissionError(400, '请重新打开草稿，单独修改作答区大小。');
    await put(db, {
      courseId,
      kind,
      targetId,
      operation: 'save',
      baseUpdatedAt: null,
      payload: { ...previous.payload, publicContentJson },
    });
    return;
  }
  let payload = { ...(previous?.payload ?? live ?? {}), ...fields } as unknown as DraftPayload;
  if (kind === 'notes') {
    payload.name = typeof patch.title === 'string' ? patch.title : payload.name;
    payload.markdownSections = previous?.payload.markdownSections ??
      (live && 'markdownSections' in live ? live.markdownSections : undefined) ?? [
        {
          id: randomUUID(),
          title: payload.name,
          order: 0,
          markdown: typeof patch.text === 'string' ? patch.text : '',
        },
      ];
    for (const section of (patch.sections as Section[] | undefined) ?? []) {
      const found = payload.markdownSections.find((row: Section) => row.id === section.id);
      if (!found) throw new CourseAdmissionError(400, '笔记小节不存在。');
      found.markdown = section.markdown;
    }
  } else if (!deleting) {
    const publicContent = patch.publicContent ??
      payload.publicContentJson ?? { type: 'short_answer', stem: patch.text };
    const grading = patch.grading ?? payload.gradingJson ?? { type: 'short_answer' };
    const parsed = notebookProblemImportDraftSchema.parse({
      draftId: targetId,
      notebookId: payload.notebookId ?? null,
      title: payload.title,
      type: payload.type ?? (publicContent as { type: string }).type,
      status: payload.status ?? 'draft',
      source: payload.source ?? 'manual',
      difficulty: payload.difficulty ?? 'medium',
      tags: payload.tags ?? [],
      publicContent,
      grading,
      secretJudge:
        payload.secretJudge ??
        (live && 'secret' in live ? live.secret?.secretJudgeJson : undefined),
      sourceMeta: payload.sourceMeta ?? {},
      validationErrors: [],
    });
    if (parsed.type !== parsed.publicContent.type || parsed.type !== parsed.grading.type)
      throw new CourseAdmissionError(400, '题型、题面和答案类型不一致。');
    const normalized = normalizeDraftForPersistence(
      await withCodeReferenceVerification(parsed),
      payload.order ?? 0,
    );
    if (payload.source === 'pdf' && !live) {
      if (patch.publicContent && patch.grading) {
        const warnings = new Set(normalized.validationErrors);
        if (!draftHasCompleteAnswer(normalized)) warnings.add('请核对并补全参考答案。');
        if (previous?.payload.importWarnings?.includes(examFigureReviewWarning))
          warnings.add(examFigureReviewWarning);
        payload.importWarnings = [...warnings];
      }
      if (
        parsed.status === 'published' &&
        (payload.importWarnings?.length || !draftHasCompleteAnswer(normalized))
      )
        throw new CourseAdmissionError(400, '请核对题面和参考答案，修正后再发布。');
    }
    if (parsed.status === 'published' && normalized.status !== 'published')
      throw new CourseAdmissionError(
        400,
        `题目还不能发布：${normalized.validationErrors.join('；')}`,
      );
    payload = {
      ...payload,
      title: normalized.title,
      type: normalized.type,
      status: normalized.status,
      difficulty: normalized.difficulty,
      publicContentJson: normalized.publicContent,
      gradingJson: normalized.grading,
      points: patch.type === undefined ? normalized.points : payload.points,
      tags: normalized.tags,
      dedupeKey: courseProblemDedupeKey(normalized),
      sourceMeta: normalized.sourceMeta,
      secretJudge: normalized.secretJudge,
      baseSecretFingerprint:
        previous?.payload.baseSecretFingerprint ??
        secretFingerprint(live && 'secret' in live ? live.secret?.secretJudgeJson : null),
    };
    await validateProblemTargets(
      db,
      courseId,
      course.ownerId,
      payload,
      await contentDrafts(db, courseId),
    );
  }
  await put(db, {
    courseId,
    kind,
    targetId,
    operation: deleting ? 'delete' : 'save',
    payload,
    baseUpdatedAt: previous?.baseUpdatedAt ?? live?.updatedAt ?? null,
  });
}
export type DraftSelection = { id: string; updatedAt: number }[];

function changesForRelease(allChanges: ContentDraft[], selection?: DraftSelection) {
  // A folder release is limited to reviewed additions. Never include pending edits or deletions.
  const selected = new Map(selection?.map((item) => [item.id, item.updatedAt]));
  const changes = allChanges
    .filter((row) =>
      selection
        ? row.kind === 'problems' &&
          row.operation === 'save' &&
          !row.baseUpdatedAt &&
          selected.get(row.targetId) === row.updatedAt.getTime()
        : !(row.kind === 'problems' && row.operation === 'save' && row.payload.status === 'draft'),
    )
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'notes' ? -1 : 1));
  if (selection && (!selection.length || changes.length !== selection.length))
    throw new CourseAdmissionError(409, '选中的草稿已变化，请刷新并重新核对。');
  return changes;
}

async function checkedProblem(draft: ContentDraft, selected: boolean) {
  const p = draft.payload;
  const candidate = notebookProblemImportDraftSchema.parse({
    draftId: draft.targetId,
    title: p.title,
    type: p.type,
    status: selected ? 'published' : p.status,
    source: p.source ?? 'manual',
    difficulty: p.difficulty,
    tags: p.tags,
    publicContent: p.publicContentJson,
    grading: p.gradingJson,
    secretJudge: p.secretJudge,
    sourceMeta: p.sourceMeta ?? {},
    validationErrors: p.importWarnings ?? [],
  });
  const verified = normalizeDraftForPersistence(
    selected ? await withCodeReferenceVerification(candidate) : candidate,
    p.order ?? 0,
  );
  if (selected && (!draftHasCompleteAnswer(verified) || verified.status !== 'published'))
    throw new CourseAdmissionError(
      409,
      '「' + p.title + '」尚不能发布，请检查题面、参考答案和评分设置。',
    );
  if (verified.type !== verified.publicContent.type || verified.type !== verified.grading.type)
    throw new CourseAdmissionError(409, '草稿的题型、题面和答案类型不一致。');
  if (verified.status !== 'published')
    throw new CourseAdmissionError(409, '题目尚未通过发布校验，请打开编辑并重新保存。');

  return verified;
}

type PreparedProblemRelease = (allChanges: ContentDraft[]) => ContentDraft[];

export async function requireProblemDraftTeacher(
  db: DbClient,
  actorId: string | undefined,
  courseId: string,
) {
  const user = actorId
    ? await db.user.findUnique({ where: { id: actorId }, select: { role: true } })
    : null;
  if (!actorId || (user?.role !== 'TEACHER' && user?.role !== 'ADMIN'))
    throw new CourseAdmissionError(403, '只有课程老师和管理员可以管理题目草稿。');
  await requireCourseMaterialWriter(db, actorId, courseId);
}

// Python reference tests can take longer than a transaction. Run them without
// holding the course lock, then bind the results to the complete reviewed rows.
export async function prepareProblemRelease(
  db: DbClient,
  courseId: string,
  actorId: string | undefined,
  selection: DraftSelection,
): Promise<PreparedProblemRelease> {
  await requireProblemDraftTeacher(db, actorId, courseId);
  const ids = selection.map(({ id }) => id);
  const rows = await db.$queryRaw<ContentDraft[]>`
    SELECT * FROM "CourseContentDraft" WHERE "courseId" = ${courseId}
      AND "kind" = 'problems' AND "targetId" = ANY(${ids}::text[])
    ORDER BY "updatedAt", "targetId"`;
  const snapshot = changesForRelease(rows, selection);
  const prepared: ContentDraft[] = [];
  for (const draft of snapshot) {
    const verified = await checkedProblem(draft, true);
    prepared.push({
      ...draft,
      payload: {
        ...draft.payload,
        status: verified.status,
        publicContentJson: verified.publicContent,
        gradingJson: verified.grading,
        sourceMeta: verified.sourceMeta,
        dedupeKey: courseProblemDedupeKey(verified),
      },
    });
  }
  return (allChanges) => {
    // A same-millisecond edit can change the layout or the private judge
    // without changing the revision returned by the client.
    if (!isDeepStrictEqual(snapshot, changesForRelease(allChanges, selection)))
      throw new CourseAdmissionError(409, '选中的草稿已变化，请刷新并重新核对。');
    return prepared;
  };
}

export async function applyContentDrafts(
  db: DbClient,
  courseId: string,
  expectedProblemIds?: string[],
  prepared?: PreparedProblemRelease,
) {
  const course = await db.course.findUniqueOrThrow({ where: { id: courseId } });
  const allChanges = await contentDrafts(db, courseId);
  const changes = prepared ? prepared(allChanges) : changesForRelease(allChanges);
  if (expectedProblemIds) {
    const expected = new Set(expectedProblemIds);
    if (
      changes.length !== expected.size ||
      changes.some(
        (change) =>
          change.kind !== 'problems' ||
          change.operation !== 'save' ||
          !change.baseUpdatedAt ||
          !expected.has(change.targetId),
      )
    )
      throw new CourseAdmissionError(409, '待发布的题目范围已改变，请重新核对。');
  }
  const touchedNotebooks = new Set<string>();
  for (const change of changes)
    if (change.kind === 'problems' && change.operation === 'save')
      await validateProblemTargets(db, courseId, course.ownerId, change.payload, allChanges, true);
  for (const draft of changes) {
    if (draft.kind === 'notes')
      await db.$queryRaw`SELECT id FROM "Notebook" WHERE id = ${draft.targetId} FOR UPDATE`;
    else
      await db.$queryRaw`SELECT id FROM "NotebookProblem" WHERE id = ${draft.targetId} FOR UPDATE`;
    const live =
      draft.kind === 'notes'
        ? await db.notebook.findUnique({ where: { id: draft.targetId } })
        : await db.notebookProblem.findUnique({
            where: { id: draft.targetId },
            include: { secret: true },
          });
    if (!draft.baseUpdatedAt && live)
      throw new CourseAdmissionError(409, '新增内容的标识已存在，请重新核对。');
    if (
      draft.baseUpdatedAt &&
      (!live || live.updatedAt.getTime() !== draft.baseUpdatedAt.getTime())
    )
      throw new CourseAdmissionError(409, '内容已在其他入口修改，请重新核对后再发布。');
    if (
      draft.kind === 'problems' &&
      draft.operation === 'save' &&
      draft.payload.baseSecretFingerprint &&
      'secret' in (live || {}) &&
      secretFingerprint(live && 'secret' in live ? live.secret?.secretJudgeJson : null) !==
        draft.payload.baseSecretFingerprint
    )
      throw new CourseAdmissionError(409, '题目的判分配置已修改，请重新核对草稿。');
    if (
      live &&
      (live.courseId !== courseId ||
        ('ownerId' in live && live.ownerId !== (draft.kind === 'notes' ? course.ownerId : null)))
    )
      throw new CourseAdmissionError(409, '内容已移出当前课程。');
    const p = draft.payload;
    if (draft.kind === 'problems' && draft.operation === 'save') {
      if (
        prepared &&
        p.notebookId &&
        allChanges.some(
          (change) =>
            change.kind === 'notes' && !change.baseUpdatedAt && change.targetId === p.notebookId,
        )
      )
        throw new CourseAdmissionError(409, '关联的笔记尚未发布，请先发布笔记或更换分组。');
      if (!prepared) await checkedProblem(draft, false);
    }
    if (draft.kind === 'problems') {
      if (live && 'notebookId' in live && live.notebookId) touchedNotebooks.add(live.notebookId);
      if (p.notebookId) touchedNotebooks.add(p.notebookId);
    }
    if (draft.operation === 'delete') {
      if (draft.kind === 'notes')
        await db.notebook.update({
          where: { id: draft.targetId },
          data: { removedAt: new Date() },
        });
      else
        await db.notebookProblem.update({
          where: { id: draft.targetId },
          data: { status: 'archived' },
        });
    } else if (draft.kind === 'notes') {
      if (live) {
        const sections = await db.markdownNotebookSection.findMany({
          where: { notebookId: draft.targetId, courseId },
          select: { id: true },
        });
        const currentIds = new Set(sections.map((section) => section.id));
        if (p.markdownSections.some((section) => !currentIds.has(section.id)))
          throw new CourseAdmissionError(409, '笔记小节已变更，请重新核对草稿。');
      }
      await db.notebook.upsert({
        where: { id: draft.targetId },
        create: {
          id: draft.targetId,
          ownerId: course.ownerId,
          courseId,
          name: p.name,
          tags: [],
          notebookKind: 'markdown',
          sectionCount: p.markdownSections.length,
        },
        update: { name: p.name, contentVersion: { increment: 1 } },
      });
      for (const section of p.markdownSections)
        await db.markdownNotebookSection.upsert({
          where: { id: section.id },
          create: {
            id: section.id,
            notebookId: draft.targetId,
            courseId,
            title: section.title,
            order: section.order,
            markdown: section.markdown,
            summary: section.markdown.slice(0, 240),
          },
          update: { markdown: section.markdown, summary: section.markdown.slice(0, 240) },
        });
    } else {
      const data = {
        title: p.title,
        type: p.type,
        status: p.status,
        difficulty: p.difficulty,
        points: p.points,
        tags: p.tags,
        publicContentJson: toPrismaJson(p.publicContentJson),
        gradingJson: toPrismaJson(p.gradingJson),
        notebookId: p.notebookId ?? null,
        chapterId: p.chapterId ?? null,
        dedupeKey: p.dedupeKey,
        sourceMeta: toPrismaJson(p.sourceMeta ?? {}),
      };
      await db.notebookProblem.upsert({
        where: { id: draft.targetId },
        create: {
          ...data,
          ...(p.source === 'pdf' ? { source: 'pdf' as const } : {}),
          id: draft.targetId,
          courseId,
          ownerId: null,
          order: p.order ?? 0,
        },
        update: data,
      });
      if (p.secretJudge)
        await db.notebookProblemSecret.upsert({
          where: { problemId: draft.targetId },
          create: { problemId: draft.targetId, secretJudgeJson: toPrismaJson(p.secretJudge) },
          update: { secretJudgeJson: toPrismaJson(p.secretJudge) },
        });
    }
    await db.$executeRaw`DELETE FROM "CourseContentDraft" WHERE "courseId"=${courseId} AND "kind"=${draft.kind} AND "targetId"=${draft.targetId}`;
  }
  for (const notebookId of touchedNotebooks) {
    const problemCount = await db.notebookProblem.count({
      where: { notebookId, status: { not: 'archived' } },
    });
    const publishedProblemCount = await db.notebookProblem.count({
      where: { notebookId, status: 'published' },
    });
    await db.notebook.updateMany({
      where: { id: notebookId },
      data: { problemCount, publishedProblemCount },
    });
  }
  if (changes.length) await refreshCourseSummaryFields(db, courseId);
  return changes;
}

export async function undoContentDraft(
  db: DbClient,
  userId: string,
  courseId: string,
  kind: Kind,
  id: string,
  draftRevision?: number,
) {
  await lockAdmissionCourse(db, courseId);
  await requireCourseMaterialWriter(db, userId, courseId);
  if (draftRevision !== undefined) {
    const removed = await db.courseContentDraft.deleteMany({
      where: {
        courseId,
        kind,
        targetId: id,
        operation: 'save',
        baseUpdatedAt: null,
        updatedAt: new Date(draftRevision),
      },
    });
    if (!removed.count) throw new CourseAdmissionError(409, '草稿已更新，请刷新后再删除。');
    return;
  }
  await db.$executeRaw`DELETE FROM "CourseContentDraft" WHERE "courseId"=${courseId} AND "kind"=${kind} AND "targetId"=${id}`;
}

async function validateProblemTargets(
  db: DbClient,
  courseId: string,
  ownerId: string,
  payload: DraftPayload,
  changes: ContentDraft[],
  lockTargets = false,
) {
  if (lockTargets && payload.chapterId)
    await db.$queryRaw`SELECT id FROM "CourseProblemChapter" WHERE id = ${payload.chapterId} FOR UPDATE`;
  if (lockTargets && payload.notebookId)
    await db.$queryRaw`SELECT id FROM "Notebook" WHERE id = ${payload.notebookId} FOR UPDATE`;
  if (
    payload.chapterId &&
    !(await db.courseProblemChapter.findFirst({ where: { id: payload.chapterId, courseId } }))
  )
    throw new CourseAdmissionError(409, '题目章节已不存在或不属于当前课程。');
  if (!payload.notebookId) return;
  const draft = changes.find((row) => row.kind === 'notes' && row.targetId === payload.notebookId);
  if (draft?.operation === 'delete')
    throw new CourseAdmissionError(409, '题目关联的笔记待删除，请先移动题目或撤销笔记删除。');
  const notebook = await db.notebook.findFirst({
    where: { id: payload.notebookId, courseId, ownerId, removedAt: null },
    select: { id: true },
  });
  if (!notebook && draft?.operation !== 'save')
    throw new CourseAdmissionError(409, '题目关联的笔记已不存在或不属于当前课程。');
}

/** Management previews are complete shared-content snapshots, never another user's learning sync. */
export async function readManagedCourseProblems(db: DbClient, userId: string, courseId: string) {
  await draftAuthority(db, userId, courseId);
  const limit = 3000;
  const rows = await db.notebookProblem.findMany({
    where: { courseId, ownerId: null, status: { not: 'archived' } },
    include: { chapter: { select: { name: true } } },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
    take: limit,
  });
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const problems = new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        courseId,
        title: row.title,
        type: row.type,
        status: row.status,
        difficulty: row.difficulty,
        tags: row.tags,
        notebookId: row.notebookId,
        chapterId: row.chapterId,
        chapterName: row.chapter?.name ?? null,
        publicContent: record(row.publicContentJson),
        grading: record(row.gradingJson),
        layer: 'public' as const,
        releaseAddedIn: row.releaseAddedIn,
        contentUpdatedAt: row.contentUpdatedAt?.getTime() ?? null,
        createdAt: row.createdAt.getTime(),
        updatedAt: row.updatedAt.getTime(),
      },
    ]),
  );
  for (const row of (await contentDrafts(db, courseId)).filter(
    (draft) => draft.kind === 'problems',
  )) {
    const p = row.payload;
    problems.set(row.targetId, {
      id: row.targetId,
      courseId,
      title: p.title,
      type: p.type,
      status: p.status,
      difficulty: p.difficulty,
      tags: p.tags,
      notebookId: p.notebookId ?? null,
      chapterId: p.chapterId ?? null,
      chapterName: null,
      publicContent: p.publicContentJson,
      grading: p.gradingJson,
      layer: 'public',
      releaseAddedIn: null,
      contentUpdatedAt: null,
      createdAt: row.updatedAt.getTime(),
      updatedAt: row.updatedAt.getTime(),
    });
  }
  return {
    courseId,
    serverTime: Date.now(),
    newSinceVersion: null,
    problemIds: [...problems.keys()],
    complete: rows.length < limit,
    problems: [...problems.values()],
    progress: [],
  };
}
