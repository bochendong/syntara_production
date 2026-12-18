import type { ChatResponseStrength } from '../data/ai-client';
import type { NativeDeviceUser } from '../data/platform-api-contracts';
import type { PlatformCourseMeta } from './platform-course-meta';
import type { ProblemContentLanguage } from './problem-language';

export function courseSettingsRole(
  role: NativeDeviceUser['role'] | null,
  meta?: PlatformCourseMeta,
) {
  if (role === 'TEACHING_ASSISTANT' && meta?.assistant) return 'assistant';
  if ((role === 'TEACHER' || role === 'ADMIN') && meta?.accessRole === 'owner') return 'teacher';
  return 'student';
}

export type CourseLearningPreferences = {
  language?: ProblemContentLanguage;
  strength?: ChatResponseStrength;
};

function preferenceKey(accountId: string | null, courseId: string) {
  return 'syntara.course-learning.v1:' + JSON.stringify([accountId, courseId]);
}

export function readCoursePreferences(
  accountId: string | null,
  courseId: string,
): CourseLearningPreferences {
  try {
    const { language, strength } = JSON.parse(
      localStorage.getItem(preferenceKey(accountId, courseId)) ?? '{}',
    );
    return {
      language: language === 'zh-CN' || language === 'en-US' ? language : undefined,
      strength:
        strength === 'low' || strength === 'medium' || strength === 'high' ? strength : undefined,
    };
  } catch {
    return {};
  }
}

export function saveCoursePreferences(
  accountId: string | null,
  courseId: string,
  preferences: CourseLearningPreferences,
) {
  localStorage.setItem(preferenceKey(accountId, courseId), JSON.stringify(preferences));
}
