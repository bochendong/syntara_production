import {
  inputHash,
  JobConflictError,
  packResult,
  unpackResult,
} from '@/features/background-jobs/server/store';
import type { PrismaClient } from '@/lib/server/generated-prisma';
import { findCourseAccessRole } from '@/lib/server/repositories/course-enrollment-repository';
import type { NativeMiniLectureManifest, NativeMiniLectureRequest } from '../domain/mini-lecture';

// Local decks use the manifest ID, while course sync uses the job ID. Two
// accounts can generate the same manifest ID without sharing either result.
function nativeJobId(ownerId: string, lectureId: string) {
  return `native-lecture-${inputHash([ownerId, lectureId])}`;
}

type Generation = { manifest: NativeMiniLectureManifest; replayed: boolean };

export async function generateStoredNativeMiniLecture(
  db: PrismaClient,
  ownerId: string,
  input: NativeMiniLectureRequest & { idempotencyKey: string },
  generate: () => Promise<Generation>,
): Promise<Generation | null> {
  const requestedCourse = typeof input.course === 'object' ? input.course.id : undefined;
  // Device-only courses have no FK. Keep those results private to their
  // creator, but never treat an inaccessible platform course as local.
  const course = requestedCourse
    ? await db.course.findUnique({ where: { id: requestedCourse }, select: { id: true } })
    : null;
  const courseId = course?.id ?? null;
  if (courseId && !(await findCourseAccessRole(db, ownerId, courseId))) return null;

  const dedupeKey = `native-mini-lecture:${input.idempotencyKey}`;
  const hash = inputHash(input);
  async function replay(): Promise<Generation | null> {
    const job = await db.backgroundJob.findUnique({
      where: { ownerId_dedupeKey: { ownerId, dedupeKey } },
      select: { kind: true, status: true, courseId: true, inputHash: true, result: true },
    });
    if (!job) return null;
    if (job.inputHash !== hash || job.courseId !== courseId || job.kind !== 'mini-lecture') {
      throw new JobConflictError('这个请求已绑定其他课堂内容，请重新发起。');
    }
    if (job.status !== 'completed' || !job.result) throw new Error('课堂讲解尚未保存完整。');
    return { manifest: unpackResult<NativeMiniLectureManifest>(job.result), replayed: true };
  }

  const previous = await replay();
  if (previous) return previous;
  const generated = await generate();
  const { manifest } = generated;
  // Store the complete image/audio package atomically. No queued job is
  // visible to workers, and concurrent requests cannot overwrite a winner.
  const saved = await db.backgroundJob.createMany({
    data: [
      {
        id: nativeJobId(ownerId, manifest.lectureId),
        ownerId,
        courseId,
        kind: 'mini-lecture',
        dedupeKey,
        inputHash: hash,
        status: 'completed',
        completedAt: new Date(),
        payload: { input, lectureSummary: { title: manifest.title } },
        result: packResult(manifest),
      },
    ],
    skipDuplicates: true,
  });
  if (saved.count) return generated;
  const winner = await replay();
  if (!winner) throw new Error('课堂讲解保存失败，请重试。');
  return winner;
}

export async function loadNativeMiniLectureManifest(db: PrismaClient, ownerId: string, id: string) {
  const job = await db.backgroundJob.findFirst({
    where: {
      id: { in: [id, nativeJobId(ownerId, id)] },
      ownerId,
      kind: 'mini-lecture',
      status: 'completed',
    },
    select: { courseId: true, result: true },
  });
  if (!job?.result || (job.courseId && !(await findCourseAccessRole(db, ownerId, job.courseId)))) {
    return null;
  }
  return unpackResult<NativeMiniLectureManifest>(job.result);
}
