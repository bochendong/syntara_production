import { z } from 'zod';
import { courseProblemDedupeKey } from '../../features/problems/domain/problem-dedupe';
import {
  notebookProblemGradingChoiceSchema,
  notebookProblemImportDraftSchema,
  notebookProblemPublicChoiceSchema,
  notebookProblemPublicContentSchema,
} from '../problem-bank/schema';
import {
  memoryDiagramBlankIds,
  problemMemoryDiagramSchema,
  problemMemoryDiagramViewSchema,
  readProblemMemoryDiagram,
} from '../problem-bank/memory-diagram';
import type { Prisma, PrismaClient } from './generated-prisma';
import { courseProblemRevision } from './admin-course-problem-upload';
import { lockAdmissionCourse } from './course-admissions';
import { problemFingerprintSql } from './store-course-layers';
import { problemContentReadinessErrors } from '../problem-bank/content-readiness';
import { verifyCodePreflight } from './course-code-preflight';

const id = z.string().trim().min(1).max(200);
const identity = { id, expectedRevision: z.string().regex(/^[a-f0-9]{64}$/) };
const display = z
  .object({
    ...identity,
    action: z.literal('display'),
    stem: z.string().min(1).max(16000).optional(),
    sections: z
      .array(
        z
          .object({
            id,
            body: z.string().min(1).max(16000).optional(),
            codeLanguage: z.literal('python').optional(),
          })
          .strict()
          .refine((section) => section.body !== undefined || section.codeLanguage !== undefined),
      )
      .min(1)
      .max(10)
      .optional(),
  })
  .strict();
const choice = z
  .object({
    ...identity,
    action: z.literal('convert-to-choice'),
    publicContent: notebookProblemPublicChoiceSchema,
    grading: notebookProblemGradingChoiceSchema,
  })
  .strict();
const reviewed = z
  .object({
    ...identity,
    action: z.literal('replace-reviewed'),
    chapterId: id,
    draft: notebookProblemImportDraftSchema,
    codePreflight: z.string().min(1).max(4096).optional(),
  })
  .strict();
const presentationEdit = z
  .object({
    path: z
      .array(z.union([z.string().min(1).max(40), z.number().int().min(0).max(1_000)]))
      .min(1)
      .max(9),
    before: z.string().max(16_000),
    after: z.string().min(1).max(16_000).nullable(),
  })
  .strict();
const presentation = z
  .object({
    ...identity,
    action: z.literal('presentation'),
    edits: z.array(presentationEdit).min(1).max(64),
  })
  .strict();
const archive = z.object({ ...identity, action: z.literal('archive') }).strict();
const diagramPresentation = problemMemoryDiagramViewSchema.extend({
  memoryDiagram: problemMemoryDiagramSchema,
});
const memoryDiagram = z
  .object({
    ...identity,
    action: z.literal('memory-diagram'),
    content: diagramPresentation.optional(),
    parts: z
      .array(z.object({ label: id, content: diagramPresentation }).strict())
      .min(1)
      .max(12)
      .optional(),
  })
  .strict();
const schema = z
  .object({
    apply: z.boolean().default(false),
    changes: z
      .array(
        z.discriminatedUnion('action', [
          display,
          presentation,
          choice,
          archive,
          memoryDiagram,
          reviewed,
        ]),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .refine(({ changes }) => new Set(changes.map((change) => change.id)).size === changes.length);

const record = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const stable = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (!value || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  const fields = record(value);
  return `{${Object.keys(fields)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stable(fields[key])}`)
    .join(',')}}`;
};

export class CourseProblemRevisionConflict extends Error {}
function requireMatch(condition: unknown, message: string): asserts condition {
  if (!condition) throw new CourseProblemRevisionConflict(message);
}

function updateDisplay(content: Record<string, unknown>, change: z.infer<typeof display>) {
  requireMatch(
    change.stem !== undefined || change.sections !== undefined,
    'No display fields were supplied.',
  );
  let next = { ...content };
  if (change.stem !== undefined) {
    requireMatch(typeof content.stem === 'string', 'This question has no replaceable stem.');
    next.stem = change.stem;
  }
  if (change.sections) {
    requireMatch(
      content.type === 'code' && Array.isArray(content.statementSections),
      'Only existing code statement sections can be updated.',
    );
    const updates = new Map(change.sections.map(({ id, ...fields }) => [id, fields]));
    requireMatch(updates.size === change.sections.length, 'Section IDs must be unique.');
    const sections = content.statementSections.map(record).map((section) => {
      const fields = updates.get(String(section.id));
      if (!fields) return section;
      requireMatch(
        !fields.codeLanguage || typeof section.code === 'string',
        'The section has no code.',
      );
      updates.delete(String(section.id));
      return { ...section, ...fields };
    });
    requireMatch(updates.size === 0, 'A statement section was not found.');
    next = { ...next, statementSections: sections };
  }
  return next;
}

type PresentationPath = z.infer<typeof presentationEdit>['path'];

function presentationField(path: PresentationPath, isRemoval: boolean) {
  let field = path;
  if (field[0] === 'parts') {
    if (typeof field[1] !== 'number' || field[2] !== 'content') return false;
    field = field.slice(3);
  }
  const translated = field[0] === 'translations';
  if (translated) {
    if (field[1] !== 'en-US' && field[1] !== 'zh-CN') return false;
    field = field.slice(2);
  }
  const [name, index, key, itemIndex] = field;
  if (isRemoval) {
    return (
      !translated &&
      field.length === 3 &&
      name === 'statementSections' &&
      typeof index === 'number' &&
      (key === 'code' || key === 'codeLanguage')
    );
  }
  if (field.length === 1) return name === 'stem' || name === 'stemTemplate';
  if (typeof index !== 'number') return false;
  if (field.length === 2) return name === 'constraints';
  if (field.length === 3) {
    return (
      (name === 'options' && key === 'label') ||
      (name === 'statementSections' && key === 'body') ||
      (name === (translated ? 'sampleExplanations' : 'sampleIO') && key === 'explanation')
    );
  }
  return (
    field.length === 4 &&
    name === 'statementSections' &&
    key === 'items' &&
    typeof itemIndex === 'number'
  );
}

/** Patch reviewed display text without reserializing or replacing the rest of a question. */
function updatePresentation(
  content: Record<string, unknown>,
  change: z.infer<typeof presentation>,
) {
  const next = structuredClone(content);
  const edits = new Map(change.edits.map((edit) => [JSON.stringify(edit.path), edit]));
  requireMatch(edits.size === change.edits.length, 'Presentation paths must be unique.');
  for (const { path, before, after } of change.edits) {
    requireMatch(presentationField(path, after === null), 'This field is not presentation text.');
    if (after === null) {
      const body = edits.get(JSON.stringify([...path.slice(0, -1), 'body']));
      requireMatch(body && body.after !== null, 'Move section code into its display body first.');
    }
    let parent: unknown = next;
    for (const segment of path.slice(0, -1)) {
      parent =
        typeof segment === 'number'
          ? Array.isArray(parent)
            ? parent[segment]
            : undefined
          : record(parent)[segment];
    }
    const key = path[path.length - 1];
    const value =
      typeof key === 'number' && Array.isArray(parent) ? parent[key] : record(parent)[key];
    if (value === (after ?? undefined)) continue;
    requireMatch(value === before, 'The presentation text changed after review.');
    if (after === null) delete record(parent)[key];
    else if (typeof key === 'number' && Array.isArray(parent)) parent[key] = after;
    else record(parent)[key] = after;
  }
  return next;
}

function addDiagram(
  content: Record<string, unknown>,
  grading: Record<string, unknown>,
  change: z.infer<typeof diagramPresentation>,
) {
  const { memoryDiagram, ...view } = change;
  requireMatch(
    (view.stemTemplate === undefined || content.type === 'fill_blank') &&
      (view.stem === undefined || typeof content.stem === 'string'),
    'The replacement prompt does not match the question type.',
  );
  const sections = Array.isArray(content.statementSections)
    ? content.statementSections.map(record)
    : [];
  requireMatch(
    sections
      .filter(({ id }) => view.removeSections?.includes(String(id)))
      .every(
        (section) => !section.code && (!Array.isArray(section.items) || section.items.length === 0),
      ),
    'Code or required statement items cannot be hidden.',
  );
  const next = { ...content, memoryDiagram, memoryDiagramView: view };
  const model = readProblemMemoryDiagram(next);
  requireMatch(model, 'The memory diagram must match the existing answer fields.');
  if (model.editable) {
    const ids = memoryDiagramBlankIds(model.diagram).sort();
    const graded = Array.isArray(grading.blanks)
      ? grading.blanks.map((blank) => record(blank).id).sort()
      : [];
    requireMatch(
      grading.type === 'fill_blank' && stable(ids) === stable(graded),
      'The memory diagram must retain all graded fields.',
    );
  }
  return next;
}

function updateMemoryDiagram(
  content: Record<string, unknown>,
  grading: Record<string, unknown>,
  change: z.infer<typeof memoryDiagram>,
) {
  let next;
  if (content.type === 'multipart') {
    requireMatch(
      !change.content && change.parts && Array.isArray(content.parts),
      'Supply existing multipart labels.',
    );
    const parts = new Map(change.parts.map((part) => [part.label, part.content]));
    requireMatch(parts.size === change.parts.length, 'Multipart labels must be unique.');
    const grades = Array.isArray(grading.parts) ? grading.parts.map(record) : [];
    next = {
      ...content,
      parts: content.parts.map(record).map((part) => {
        const label = String(part.label);
        const fields = parts.get(label);
        if (!fields) return part;
        parts.delete(label);
        return {
          ...part,
          content: addDiagram(
            record(part.content),
            record(grades.find((entry) => entry.label === label)?.grading),
            fields,
          ),
        };
      }),
    };
    requireMatch(parts.size === 0, 'A multipart label was not found.');
  } else {
    requireMatch(change.content && !change.parts, 'Supply a memory diagram for the question.');
    next = addDiagram(content, grading, change.content);
  }
  requireMatch(
    notebookProblemPublicContentSchema.safeParse(next).success,
    'Invalid memory diagram presentation.',
  );
  return next;
}

function validateChoice({
  publicContent,
  grading,
}: Pick<z.infer<typeof choice>, 'publicContent' | 'grading'>) {
  const ids = publicContent.options.map(({ id }) => id);
  const answers = grading.correctOptionIds;
  requireMatch(
    publicContent.selectionMode === 'single' &&
      answers.length === 1 &&
      ids.includes(answers[0]) &&
      new Set(ids).size === ids.length,
    'The replacement must have exactly one valid correct option.',
  );
  for (const locale of ['zh-CN', 'en-US'] as const) {
    const translated = publicContent.translations?.[locale];
    requireMatch(
      translated?.stem &&
        translated.options?.length === ids.length &&
        translated.options.every((option, index) => option.id === ids[index]),
      'Both locales must retain the same option IDs and order.',
    );
  }
}

/** Reviewed public-bank repairs leave question IDs, ownership, placement, and student rows intact. */
export async function reviseCourseProblems(
  db: PrismaClient,
  courseId: string,
  input: unknown,
  actor?: { userId: string; keyId?: string },
) {
  const data = schema.parse(input);
  return db.$transaction(
    async (tx) => {
      const ids = data.changes.map((change) => change.id);
      await lockAdmissionCourse(tx, courseId);
      const pending = await tx.courseContentDraft.findFirst({
        where: { courseId, kind: 'problems', targetId: { in: ids } },
        select: { targetId: true },
      });
      requireMatch(!pending, 'A reviewed question has an unpublished change.');
      const rows = await tx.notebookProblem.findMany({
        where: { courseId, ownerId: null, id: { in: ids } },
        select: {
          id: true,
          courseId: true,
          title: true,
          type: true,
          status: true,
          difficulty: true,
          chapterId: true,
          publicContentJson: true,
          gradingJson: true,
          sourceMeta: true,
          updatedAt: true,
          secret: { select: { secretJudgeJson: true } },
        },
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      const planned = data.changes.map((change) => {
        const row = byId.get(change.id);
        requireMatch(row, 'A question is outside the shared course bank.');
        let patch: Prisma.NotebookProblemUpdateManyMutationInput;
        let unchanged = false;
        if (change.action === 'archive') {
          unchanged = row.status === 'archived';
          patch = { status: 'archived' };
        } else if (change.action === 'convert-to-choice') {
          validateChoice(change);
          unchanged =
            row.type === 'choice' &&
            stable(row.publicContentJson) === stable(change.publicContent) &&
            stable(row.gradingJson) === stable(change.grading);
          requireMatch(
            row.type === 'short_answer' || unchanged,
            'Only a short-answer question can be converted.',
          );
          patch = {
            type: 'choice',
            publicContentJson: change.publicContent as Prisma.InputJsonValue,
            gradingJson: change.grading as Prisma.InputJsonValue,
            dedupeKey: courseProblemDedupeKey({
              title: row.title,
              type: 'choice',
              publicContent: change.publicContent,
            }),
          };
        } else if (change.action === 'replace-reviewed') {
          const { draft } = change;
          requireMatch(
            process.env.SYNTARA_APP_ENV === 'staging' && actor?.keyId,
            'Reviewed replacements require authenticated staging access.',
          );
          requireMatch(
            row.chapterId === change.chapterId &&
              row.status === 'published' &&
              draft.draftId === change.id &&
              draft.status === 'published' &&
              !draft.notebookId,
            'A reviewed replacement must identify the published question in its current chapter.',
          );
          requireMatch(
            (row.type === draft.type ||
              (draft.type === 'fill_blank' &&
                (row.type === 'choice' || row.type === 'short_answer')) ||
              (row.type === 'table' && draft.type === 'multipart')) &&
              draft.type === draft.publicContent.type &&
              draft.type === draft.grading.type &&
              !draft.validationErrors.length,
            'Unsupported reviewed question conversion.',
          );
          const readiness = problemContentReadinessErrors(draft);
          requireMatch(!readiness.length, readiness.join(' '));
          if (draft.publicContent.type === 'multipart' && draft.grading.type === 'multipart') {
            const grades = new Map(draft.grading.parts.map((part) => [part.label, part.grading]));
            requireMatch(
              grades.size === draft.grading.parts.length &&
                grades.size === draft.publicContent.parts.length,
              'Every part must have one matching answer key.',
            );
            for (const part of draft.publicContent.parts) {
              const grading = grades.get(part.label);
              requireMatch(
                part.content.type === 'choice' && grading?.type === 'choice',
                'Only table-to-choice-part conversions are supported.',
              );
              validateChoice({ publicContent: part.content, grading });
            }
          }
          if (draft.type === 'code') {
            requireMatch(
              change.codePreflight &&
                draft.secretJudge &&
                verifyCodePreflight(change.codePreflight, {
                  courseId,
                  userId: actor.userId,
                  keyId: actor.keyId,
                  draft,
                }),
              'A current executable preflight is required for the exact replacement.',
            );
          } else {
            requireMatch(
              !change.codePreflight && !draft.secretJudge,
              'Only code questions can have a private runner.',
            );
          }
          const sourceMeta =
            draft.type === 'code'
              ? { ...record(row.sourceMeta), codeVerification: draft.sourceMeta.codeVerification }
              : row.sourceMeta;
          unchanged =
            row.title === draft.title &&
            row.type === draft.type &&
            row.difficulty === draft.difficulty &&
            stable(row.publicContentJson) === stable(draft.publicContent) &&
            stable(row.gradingJson) === stable(draft.grading) &&
            stable(row.secret?.secretJudgeJson ?? null) === stable(draft.secretJudge ?? null) &&
            stable(row.sourceMeta) === stable(sourceMeta);
          requireMatch(
            row.type !== 'multipart' || unchanged,
            'An existing multipart question can only replay its reviewed conversion.',
          );
          patch = {
            title: draft.title,
            type: draft.type,
            difficulty: draft.difficulty,
            publicContentJson: draft.publicContent as Prisma.InputJsonValue,
            gradingJson: draft.grading as Prisma.InputJsonValue,
            ...(draft.type === 'code' ? { sourceMeta: sourceMeta as Prisma.InputJsonValue } : {}),
            dedupeKey: courseProblemDedupeKey(draft),
          };
        } else {
          const original = record(row.publicContentJson);
          const content =
            change.action === 'memory-diagram'
              ? updateMemoryDiagram(original, record(row.gradingJson), change)
              : change.action === 'presentation'
                ? updatePresentation(original, change)
                : updateDisplay(original, change);
          unchanged = stable(content) === stable(row.publicContentJson);
          patch = { publicContentJson: content as Prisma.InputJsonValue };
        }
        requireMatch(
          unchanged ||
            (row.status === 'published' && courseProblemRevision(row) === change.expectedRevision),
          'A published question changed after review.',
        );
        const secret = change.action === 'replace-reviewed' ? change.draft.secretJudge : undefined;
        return { row, patch, unchanged, secret };
      });
      let updated = 0;
      if (data.apply) {
        for (const { row, patch, unchanged, secret } of planned) {
          if (unchanged) continue;
          const result = await tx.notebookProblem.updateMany({
            where: {
              id: row.id,
              courseId,
              ownerId: null,
              status: 'published',
              updatedAt: row.updatedAt,
            },
            data: { ...patch, contentUpdatedAt: new Date() },
          });
          requireMatch(result.count === 1, 'A question changed during the update.');
          if (secret) {
            const secretJudgeJson = secret as Prisma.InputJsonValue;
            await tx.notebookProblemSecret.upsert({
              where: { problemId: row.id },
              create: { problemId: row.id, secretJudgeJson },
              update: { secretJudgeJson },
            });
          }
          updated++;
        }
        if (updated) {
          const { contentVersion } = await tx.course.update({
            where: { id: courseId },
            data: { contentVersion: { increment: 1 }, lastReleasedAt: new Date() },
            select: { contentVersion: true },
          });
          const updatedIds = planned.filter((item) => !item.unchanged).map((item) => item.row.id);
          await tx.$executeRaw`
            UPDATE "NotebookProblem" SET "releaseUpdatedIn" = ${contentVersion},
              "releaseAddedIn" = COALESCE("releaseAddedIn", 0), "releasedHash" = ${problemFingerprintSql}
            WHERE "courseId" = ${courseId} AND "id" = ANY(${updatedIds}::text[])
              AND "ownerId" IS NULL AND "status"::text = 'published'
          `;
        }
      }
      return {
        courseId,
        mode: data.apply ? 'applied' : 'preview',
        count: planned.length,
        updated,
        unchanged: planned.filter((item) => item.unchanged).length,
      };
    },
    { timeout: 60_000 },
  );
}
