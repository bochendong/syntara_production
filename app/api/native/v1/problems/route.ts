import { wordSourceSchema } from '@/lib/problem-bank/word-source';
import { readStoredProblemWord } from '@/lib/server/problem-word';
import { CourseAdmissionError } from '@/lib/server/course-admissions';
import { readManagedCourseProblems } from '@/lib/server/course-content-drafts';
import { NextRequest, NextResponse } from 'next/server';

import {
  nativeProblemAttemptUploadSchema,
  readNativeProblems,
  readNativeBankOverview,
  saveNativeProblemAttempts,
} from '@/lib/server/native-problem-sync';
import { bankResetSchema, resetBankPractice } from '@/lib/server/native-bank-reset';
import { readBankComparison } from '@/lib/server/native-bank-comparison';
import { readClassStanding } from '@/lib/server/native-class-standing';
import { getOptionalPrisma } from '@/lib/server/prisma-safe';
import {
  parseAttemptCursor,
  readNativeProblemAttempts,
} from '@/lib/server/native-problem-attempt-history';
import {
  publicApiError,
  publicApiRequestId,
  publicApiSuccess,
  requireNativePlatformApi,
} from '@/lib/server/public-api';

export const runtime = 'nodejs';

const NO_STORE = { headers: { 'Cache-Control': 'private, no-store' } };

/** managed=1 returns a complete shared-only workspace snapshot, including draft undo; since applies only to learning sync.
 * App 拉取网页题库：since 之后改过的题、当前全部题目 id，以及这个账号的做题进度。 */
async function getContent(request: NextRequest, requestId: string) {
  const principal = await requireNativePlatformApi(request, requestId);
  if (principal instanceof NextResponse) return principal;
  const prisma = getOptionalPrisma();
  if (!prisma) {
    return publicApiError(requestId, 503, 'auth_not_configured', 'Problem storage is unavailable.');
  }
  const courseId = request.nextUrl.searchParams.get('courseId')?.trim();
  if (!courseId || courseId.length > 200) {
    return publicApiError(requestId, 400, 'invalid_request', 'courseId is required.');
  }
  const source = request.nextUrl.searchParams.get('wordSource');
  if (source !== null) {
    const id = request.nextUrl.searchParams.get('problemId')?.trim();
    if (!id || id.length > 200 || !wordSourceSchema.safeParse(source).success)
      throw new CourseAdmissionError(400, '无效的题目原稿。');
    return publicApiSuccess(
      requestId,
      await readStoredProblemWord(prisma, principal.userId, courseId, id, source),
      NO_STORE,
    );
  }
  if (request.nextUrl.searchParams.get('overview') === '1') {
    const data = await readNativeBankOverview(prisma, principal.userId, courseId);
    return data
      ? publicApiSuccess(requestId, data, NO_STORE)
      : publicApiError(requestId, 404, 'not_found', 'Course not found.');
  }
  if (request.nextUrl.searchParams.get('standing') === '1') {
    const group = request.nextUrl.searchParams.get('bankGroup');
    if (group !== null) {
      if (group !== 'chapters' && group !== 'sets' && group !== 'exam' && group !== 'mock')
        return publicApiError(requestId, 400, 'invalid_request', 'Invalid bank group.');
      const data = await readBankComparison(prisma, principal.userId, courseId, group);
      return data
        ? publicApiSuccess(requestId, data, NO_STORE)
        : publicApiError(requestId, 404, 'not_found', 'Course not found.');
    }
    const period = request.nextUrl.searchParams.get('period') === 'all' ? 'all' : 'week';
    const offset = Number(request.nextUrl.searchParams.get('tz'));
    const tz = Number.isFinite(offset) && Math.abs(offset) <= 840 ? Math.round(offset) : 0;
    const data = await readClassStanding(prisma, principal.userId, courseId, period, tz);
    return data
      ? publicApiSuccess(requestId, data, NO_STORE)
      : publicApiError(requestId, 404, 'not_found', 'Course not found.');
  }
  if (request.nextUrl.searchParams.get('attempts') === '1') {
    const problemId = request.nextUrl.searchParams.get('problemId')?.trim();
    if (!problemId || problemId.length > 200)
      return publicApiError(requestId, 400, 'invalid_request', 'problemId is required.');
    let before;
    try {
      before = parseAttemptCursor(request.nextUrl.searchParams.get('before'));
    } catch {
      return publicApiError(requestId, 400, 'invalid_request', 'Invalid attempt cursor.');
    }
    const classSessionId = request.nextUrl.searchParams.get('classSessionId')?.trim() || undefined;
    if (classSessionId && classSessionId.length > 200)
      return publicApiError(requestId, 400, 'invalid_request', 'Invalid class session.');
    const data = await readNativeProblemAttempts(
      prisma,
      principal.userId,
      courseId,
      problemId,
      before,
      classSessionId,
    );
    return data
      ? publicApiSuccess(requestId, data, NO_STORE)
      : publicApiError(requestId, 404, 'not_found', 'Problem not found.');
  }
  const sinceParam = Number(request.nextUrl.searchParams.get('since'));
  const since = Number.isFinite(sinceParam) && sinceParam > 0 ? sinceParam : null;
  const data =
    request.nextUrl.searchParams.get('managed') === '1'
      ? await readManagedCourseProblems(prisma, principal.userId, courseId)
      : await readNativeProblems(prisma, principal.userId, courseId, since);
  if (!data) return publicApiError(requestId, 404, 'not_found', 'Course not found.');
  return publicApiSuccess(requestId, data, NO_STORE);
}

/** App 上的作答传到网页题库；按作答 id 去重，可以放心重传。 */
export async function POST(request: NextRequest) {
  const requestId = publicApiRequestId(request);
  const principal = await requireNativePlatformApi(request, requestId);
  if (principal instanceof NextResponse) return principal;
  const prisma = getOptionalPrisma();
  if (!prisma) {
    return publicApiError(requestId, 503, 'auth_not_configured', 'Problem storage is unavailable.');
  }
  const body = await request.json().catch(() => null);
  if (body?.action === 'resetPractice') {
    const input = bankResetSchema.safeParse(body);
    if (!input.success) return publicApiError(requestId, 400, 'invalid_request', '重置范围无效。');
    const result = await resetBankPractice(prisma, principal.userId, input.data);
    if (!result) return publicApiError(requestId, 404, 'not_found', '题目范围已变化，请重新选择。');
    if ('conflict' in result)
      return publicApiError(requestId, 409, 'invalid_request', '有新的做题记录，请重新确认范围。');
    return publicApiSuccess(requestId, result, NO_STORE);
  }
  const parsed = nativeProblemAttemptUploadSchema.safeParse(body);
  if (!parsed.success) {
    return publicApiError(
      requestId,
      400,
      'invalid_request',
      'Invalid problem attempt upload.',
      parsed.error.flatten(),
    );
  }
  const data = await saveNativeProblemAttempts(prisma, principal.userId, parsed.data);
  if (!data) return publicApiError(requestId, 404, 'not_found', 'Course not found.');
  return publicApiSuccess(requestId, { courseId: parsed.data.courseId, ...data }, NO_STORE);
}

export async function GET(request: NextRequest) {
  const requestId = publicApiRequestId(request);
  try {
    return await getContent(request, requestId);
  } catch (error) {
    if (error instanceof CourseAdmissionError)
      return publicApiError(
        requestId,
        error.status,
        error.status === 403
          ? 'unauthorized'
          : error.status === 404
            ? 'not_found'
            : 'invalid_request',
        error.message,
      );
    throw error;
  }
}
