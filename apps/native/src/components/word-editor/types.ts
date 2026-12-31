import type { BankFields } from '../problem-bank/word-fill-bindings';
import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import type { WordQuestion } from '../../../../../lib/word-question';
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
  onOpenRevision?: (id: string, file: File) => void;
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

export type BankAuthoring = {
  rows: WordQuestion[];
  tableEnds?: string[];
  bindings: Map<string, BankFields>;
  tools: ReactNode;
  modeSwitch: ReactNode;
  path: string;
  dirty: boolean;
  saved: boolean;
  changed: () => void;
  save: (document: Blob, rows: WordQuestion[]) => Promise<void>;
};
type ProblemProps = Pick<WordEditorProps, 'name' | 'active'> & { file: File; bank: BankAuthoring };
export type DocumentEditorProps = (WordEditorProps | AnswerProps | ProblemProps) & {
  lesson?: Snapshot;
  onCommit?: (next?: Snapshot, keepEditing?: boolean) => void;
  readAction?: Ref<() => void>;
  readLesson?: () => void;
  pendingReview?: { count: number; open: () => void };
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
