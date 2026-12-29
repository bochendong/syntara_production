import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import type { WordSession } from '../word-session';
import type { ReactNode, Ref, RefObject } from 'react';
import type { Mark } from '../../data/paper-ink';
import type { Snapshot } from '../LessonDialog';
import type { SuperDocRef, SuperDocInstance } from '@superdoc/react';
import type { WorkspaceEditorProps } from '../WorkspaceSaveDialog';

export type WordEditorProps = WorkspaceEditorProps & {
  reloadFile?: (file: File) => void;
  resident?: boolean;
  quickReturn?: boolean;
  visible?: boolean;
  session?: WordSession;
  canManageHandouts?: boolean;
  onOpenDocx?: (file: File) => void;
  onBrowse?: () => void;
  courseTitle?: string;
  onQuote: (name: string, text: string) => boolean;
};

export type AnswerProps = Pick<WordEditorProps, 'name' | 'file' | 'active'> & {
  answer: {
    promptParagraphs: number;
    handout?: {
      strip?: HTMLElement;
      preview?: boolean;
      finish: RefObject<(() => Promise<boolean>) | null>;
    };
    response?: ReactNode;
    solution?: ReactNode;
    scratch?: ReactNode;
    answerBox?: boolean;
    table?: NotebookProblemPublicTable;
    tools: HTMLDivElement | null;
    changed: (instance: SuperDocInstance) => void;
    save: () => void;
    draw: () => void;
  };
};

export type DocumentEditorProps = (WordEditorProps | AnswerProps) & {
  lesson?: Snapshot;
  onLesson?: (quote?: string) => void;
  onCommit?: (next?: Snapshot, keepEditing?: boolean) => void;
  readAction?: Ref<() => void>;
  drawLesson?: () => void;
  readLesson?: () => void;
  pendingReviews?: number;
};
export type EditorRefs = {
  editor: RefObject<SuperDocRef | null>;
  canvas: RefObject<HTMLDivElement | null>;
  version: RefObject<number>;
  inkSnapshot: RefObject<{ ready: boolean; marks: Mark[] } | null>;
};
export type EditorFeedback = {
  busy: boolean;
  setBusy: (value: boolean) => void;
  setNotice: (message: string) => void;
};
