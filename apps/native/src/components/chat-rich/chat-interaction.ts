import { createContext, useContext, useMemo } from 'react';
import type { PendingChatImage } from '../../data/chat-images';

export interface InteractionTurn {
  prompt: string;
  practice?: boolean;
  image?: PendingChatImage;
  answerImages?: PendingChatImage[];
}

export interface ChatInteractionActions {
  messageId?: string;
  insertLesson?: (activity: import('../../data/teaching').TeachingActivity) => void;
  archiveInk?: (page: import('../../data/handwriting-draft').HandwritingPage) => void;
  report: (summary: string) => void;
  ask?: (prompt: string, image?: PendingChatImage) => void;
}

export const ChatInteraction = createContext<ChatInteractionActions>({ report: () => {} });
export const useChatInteraction = () => useContext(ChatInteraction);

// Only the latest deliberate action is attached to a turn. Never store this globally or
// mix it into the student's persisted message, search query or workspace tool arguments.
export function createInteractionLog(scope: string | null) {
  let latest = '';
  return {
    scope,
    report(summary: string) {
      latest = summary.trim().slice(0, 3000);
    },
    read() {
      return latest || undefined;
    },
    clear() {
      latest = '';
    },
  };
}
export function useInteractionLog(scope: string | null) {
  return useMemo(() => createInteractionLog(scope), [scope]);
}
