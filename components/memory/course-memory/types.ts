import type { NotebookMemorySourceReference } from '@/lib/learning/study-memory';
import type { StudyMemoryApiRecord } from '@/lib/utils/study-memory-api';
import type { StageListItem } from '@/lib/utils/stage-storage';

export type PublicMemoryView = {
  id: string;
  title: string;
  text: string;
  sourceLabel: string;
  sourceReferences: NotebookMemorySourceReference[];
  notebookId?: string;
  notebookName?: string;
  updatedAt?: number;
};

export type PrivateMemoryView = {
  id: string;
  title: string;
  text: string;
  sourceLabel: string;
  kindLabel: string;
  sourceReferences: NotebookMemorySourceReference[];
  notebookId?: string;
  notebookName?: string;
  updatedAt?: number;
};

export type CourseFactView = {
  id: string;
  label: string;
  value: string;
  scope: string;
};

export type CourseTemplateView = {
  id: string;
  title: string;
  category: string;
  sourceLabel: string;
  sourceTitle: string;
  notebookName?: string;
  summary: string;
  templateText: string;
  exampleText: string;
  sourceMemoryId: string;
  updatedAt?: number;
};

export type NotebookMemoryRecordBundle = {
  notebookId: string;
  memories: StudyMemoryApiRecord[];
};

export type NotebookIndexView = {
  notebook: StageListItem;
  publicCount: number;
  privateCount: number;
  weakCount: number;
  sourceCount: number;
  latestTitle?: string;
  updatedAt?: number;
};

export type SourceReferenceView = {
  id: string;
  title: string;
  subtitle: string;
  why?: string;
  count: number;
};

export type RecallPreviewSection = {
  id: string;
  title: string;
  subtitle: string;
  items: Array<{ id: string; title: string; text: string }>;
};

export type MemorySearchIntentView = {
  kind:
    | 'concept'
    | 'problem'
    | 'unattempted_problem'
    | 'weakness_review'
    | 'learner_understanding'
    | 'learning_status'
    | 'learner_questions'
    | 'general';
  originalQuery: string;
  rewrittenQuery: string;
  progressFilter: 'unattempted' | 'wrong_or_partial' | 'attempted' | null;
  knowledgeTypes: string[];
  matchedSignals: string[];
  notes: string[];
  source?: 'ai' | 'fallback';
  plan?: {
    summary: string;
    answerMode: 'explain' | 'list_results' | 'review_weakness' | 'mixed';
    primarySources: string[];
    secondarySources: string[];
    searchQueries: string[];
    filters: {
      progress: 'unattempted' | 'wrong_or_partial' | 'attempted' | null;
      tags: string[];
      notebookHints: string[];
      courseHints: string[];
    };
  };
};

type MemorySearchFact = {
  id: string;
  namespace: string;
  key: string;
  valueJson: unknown;
  scopeType: string;
  scopeId?: string | null;
  source: string;
  validFrom: string;
};

type MemorySearchMemory = {
  id: string;
  title: string;
  text: string;
  scope: 'public' | 'private' | string;
  kind: string;
  source: string;
  targetType: 'course' | 'notebook' | string;
  notebookId?: string | null;
  courseId?: string | null;
  reason?: string | null;
};

export type MemorySearchKnowledgeMatch = {
  id: string;
  sourceType: 'problem_bank' | string;
  title: string;
  text: string;
  score: number;
  metadata: {
    courseId: string | null;
    notebookId: string | null;
    problemType: string;
    difficulty: string;
    tags: string[];
    status: string;
    notebookName: string | null;
    attemptStatus: string | null;
    attemptScore: number | null;
    attemptedCount: number;
    lastAttemptAt: string | null;
  };
};

export type MemorySearchSourceEvidence = {
  id: string;
  sourceType: 'markdown_section' | 'problem' | 'student_message' | 'problem_attempt' | string;
  title: string;
  originalText: string;
  renderedText: string;
  score: number;
  courseId: string | null;
  notebookId: string | null;
  sourceId: string;
  metadata: Record<string, unknown>;
};

export type MemorySearchScope = {
  requestedMode: 'notebook_local' | 'course_wide' | 'auto_expand';
  effectiveMode: 'notebook_local' | 'course_wide';
  expanded: boolean;
  reason: string;
  originalTargetType: 'course' | 'notebook';
  originalTargetId: string;
  effectiveTargetType: 'course' | 'notebook';
  effectiveTargetId: string;
  courseId: string | null;
  notebookId: string | null;
  localEvidenceCount: number;
  courseEvidenceCount: number;
};

export type MemorySearchLearnerAnalytics = {
  targetType: 'course' | 'notebook';
  targetId: string;
  timeScope: 'week' | 'month' | 'term' | 'all';
  since: string | null;
  until: string;
  summary: {
    questionCount: number;
    attemptCount: number;
    attemptedProblemCount: number;
    passedCount: number;
    failedCount: number;
    partialCount: number;
    privateMemoryCount: number;
    activeNotebookCount: number;
  };
  messages: Array<{
    id: string;
    notebookName: string | null;
    text: string;
    createdAt: string;
  }>;
  attempts: Array<{
    id: string;
    problemTitle: string;
    notebookName: string | null;
    status: string;
    score: number | null;
    tags: string[];
    createdAt: string;
  }>;
  privateMemories: Array<{
    id: string;
    title: string;
    text: string;
    notebookName: string | null;
    updatedAt: string;
  }>;
  weakTags: Array<{ tag: string; count: number }>;
  activeNotebooks: Array<{ notebookId: string; notebookName: string; count: number }>;
};

export type MemorySearchResponse = {
  storage: 'database' | 'unavailable';
  answer: string;
  scope: MemorySearchScope;
  intent: MemorySearchIntentView;
  prompt: string;
  staticFacts: MemorySearchFact[];
  directMemories: MemorySearchMemory[];
  semanticMatches: MemorySearchMemory[];
  knowledgeMatches: MemorySearchKnowledgeMatch[];
  sourceEvidence: MemorySearchSourceEvidence[];
  learnerAnalytics: MemorySearchLearnerAnalytics | null;
  conflicts: unknown[];
  filteredStaleMemoryIds: string[];
  counts: {
    direct: number;
    semantic: number;
    knowledge: number;
    sourceEvidence: number;
    learnerAnalytics: number;
  };
  vectorUsed: boolean;
};

export type MemorySearchRunState =
  | { status: 'idle'; query: string; data?: undefined; error?: undefined }
  | { status: 'loading'; query: string; data?: MemorySearchResponse; error?: undefined }
  | { status: 'success'; query: string; data: MemorySearchResponse; error?: undefined }
  | { status: 'error'; query: string; data?: MemorySearchResponse; error: string };
