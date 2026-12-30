import type { MiniLectureDeck, MiniLecturePrompt } from '@/features/learn-core/client-mini-lecture';
import type {
  LearnPendingCourseAction as PendingCourseAction,
  LearnProgressProposal as ProgressProposal,
} from '@/features/learn-core/client-progress';
import type { CourseChatImageAttachment } from '@/lib/chat/ask-course-orchestrator';
import type { PracticePlan } from '@/lib/learning/course-learner-state';
import type { ChatContextCompression, LearnArtifact, LearningAction } from '@/lib/types/chat';

export type LearnMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  attachments?: LearnImageAttachment[];
  plan?: PracticePlan;
  progressProposal?: ProgressProposal;
  pendingAction?: PendingCourseAction;
  lecturePrompt?: MiniLecturePrompt;
  lectureDeck?: MiniLectureDeck;
  learningActions?: LearningAction[];
  artifacts?: LearnArtifact[];
  publicTrace?: LearnPublicTraceStep[];
  contextCompression?: ChatContextCompression;
  /** 做题页「问 Agent」带来的题目小卡，显示在用户消息上方。 */
  problemCard?: { id: string; title: string };
  transient?: boolean;
};

export type LearnPublicTraceStep = {
  id: string;
  title: string;
  detail: string;
  status: 'done' | 'waiting' | 'blocked';
  evidence?: string[];
};
export const LEARN_TURN_TIMEOUT_MS = 90_000;
export type LearnImageAttachment = Omit<
  CourseChatImageAttachment,
  'dataUrl' | 'modelUrl' | 'textContent'
> & {
  dataUrl?: string;
  objectUrl?: string;
  width?: number;
  height?: number;
};

export type LearnRetryTurn = {
  text: string;
  attachments: LearnImageAttachment[];
};

export const studentCourseQuickPrompts = [
  '当前向我开放了几本笔记本？',
  '总结一下已开放笔记本的重点',
  '根据课程笔记解释一个核心概念',
  '查看我这周的学习日历',
];

export const teacherQuickPrompts = [
  '这门课现在有几个笔记本？',
  '总结一下 Python 基础讲义的章节',
  '当前课程有哪些 Hard Rule？',
  '根据课程笔记解释条件控制',
];
export const LEARN_TEACHING_MODE_STORAGE_PREFIX = 'syntara-learn-teaching-mode:v1';
export const LEARN_RESPONSE_STRENGTH_STORAGE_PREFIX = 'syntara-learn-response-strength:v1';
