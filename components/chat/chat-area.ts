import type { Action } from '@/lib/types/action';

export interface ChatAreaRef {
  endSession: (sessionId: string) => Promise<void>;
  endActiveSession: () => Promise<void>;
  softPauseActiveSession: () => Promise<void>;
  startLecture: (sceneId: string) => Promise<string>;
  addLectureMessage: (sessionId: string, action: Action, actionIndex: number) => void;
  pauseBuffer: (sessionId: string) => void;
  resumeBuffer: (sessionId: string) => void;
}
