import type { WorkspaceRequest, WorkspaceLocation } from '../../../../lib/workspace-read';

/** 和服务端 features/native-ai/server/schema.ts 的请求同形。 */

export type NativeChatSurface = 'phone' | 'tablet' | 'desktop';

export type WorkspaceAgentAccess = 'read' | 'confirm';
export type WorkspaceResult = {
  folder: WorkspaceRequest['folder'];
  location?: WorkspaceLocation;
  title: string;
  text: string;
  unavailable?: boolean;
  document?: { id: string; savedAt: number };
};
// Keep navigation targets on the device. Only the numbered text goes to the model.
export type WorkspaceMatch = WorkspaceResult & {
  target?: {
    paragraph?: string;
    kind:
      | 'notebook'
      | 'file'
      | 'problem'
      | 'memory'
      | 'chat'
      | 'session'
      | 'studentQuestions'
      | 'temporary'
      | 'directory';
    id: string;
  };
};
export type WorkspaceResponse = {
  results: WorkspaceMatch[];
  images: NonNullable<NativeChatPayload['images']>;
};
export interface NativeChatContext {
  workspace?: {
    access: WorkspaceAgentAccess;
    active?: string;
    readsLeft?: number;
    indexed?: boolean;
    profiles?: boolean;
    studentQuestions?: boolean;
    editing?: boolean;
    earlier?: string;
    results?: WorkspaceResult[];
  };
  today?: string;
  progress?: {
    completedNotebooks: number;
    totalNotebooks: number;
    currentNotebook?: string | null;
    /** 学生还没标记学习进度；这时笔记来自整门课。 */
    unset?: boolean;
  };
  notes: Array<{
    id: string;
    notebookId?: string;
    folder?: '讲义';
    notebook: string;
    title: string;
    content: string;
  }>;
  memories: Array<{ id: string; kind: string; title: string; text: string; concepts: string[] }>;
  calendar: Array<{ id: string; title: string; date: string; kind: string; status?: string }>;
  attempts: Array<{
    problemId: string;
    title: string;
    status: string;
    answer?: string;
    feedback?: string;
  }>;
  problems: Array<{
    id: string;
    title: string;
    type?: string;
    difficulty?: string;
    tags: string[];
    excerpt?: string;
    status?: string | null;
  }>;
  /** 学生在聊天里点名的那道题：题面原文 + 参考答案（只给 Agent 判断用）。 */
  focusProblem?: { id: string; title: string; text: string };
  /** 做题页「问 Agent」挂在主聊天上的题（题面、作答、测试结果）；参考答案由服务端按 id 读。 */
  problemCoach?: {
    problemId: string;
    title: string;
    problem: string;
    move: 'hint' | 'next' | 'check' | 'solution' | 'ask';
    /** 接着前几轮问过的题追问（这一轮没挂题）。 */
    carried?: boolean;
  };
}

export interface NativeChatPayload {
  requestId: string;
  surface: NativeChatSurface;
  supportsSelectionSort?: boolean;
  supportsInlineQuiz?: boolean;
  supportsActivities?: boolean;
  interaction?: string;
  scope?: 'course' | 'general';
  course: {
    id?: string;
    name: string;
    code?: string | null;
    description?: string;
    language: 'zh-CN' | 'en-US';
  };
  messages: Array<{ role: 'user' | 'assistant'; text: string }>;
  images?: Array<{
    name: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    dataBase64: string;
  }>;
  /** PDF / Word / PPT / 纯文本，服务端抽字。 */
  files?: Array<{ name: string; mimeType: string; dataBase64: string }>;
  context: NativeChatContext;
}
