import {
  pickStableCourseAvatarUrl,
  resolveCourseAvatarDisplayUrl,
} from '@/lib/constants/course-avatars';

export const COURSE_ORCHESTRATOR_ID = 'course-orchestrator';
export { AGENT_NAME as COURSE_ORCHESTRATOR_NAME } from '../chat/agent-identity';

export function createNotebookHref(courseId: string | null | undefined): string {
  const cid = courseId?.trim();
  return cid ? `/course/${encodeURIComponent(cid)}/create-notebook` : '/my-courses';
}

export function learnCourseHref(courseId: string | null | undefined): string {
  const cid = courseId?.trim();
  return cid ? `/learn?courseId=${encodeURIComponent(cid)}` : '/learn';
}

/** 无课程上下文时的占位（与历史 assist 解耦，仍为稳定本地图） */
export const COURSE_ORCHESTRATOR_AVATAR = pickStableCourseAvatarUrl(
  'course-orchestrator-legacy-fallback',
);

/** 课程总控在 UI 中使用的头像：优先课程已保存的 `avatarUrl`，否则按课程 id 稳定映射。 */
export function resolveCourseOrchestratorAvatar(
  courseId: string | null | undefined,
  courseAvatarUrl: string | null | undefined,
): string {
  return resolveCourseAvatarDisplayUrl(courseId, courseAvatarUrl);
}
