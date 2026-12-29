import { skipsPersonalNotes, skipsWorkspace } from '../../../../../lib/chat/context-opt-out';
import type { InteractionTurn } from '../chat-rich/chat-interaction';
import { notebookProgressCount, readableProgressNotebooks } from '../../lib/notebook-translations';
import { problemChatCard, type ProblemChatAttachment } from '../../lib/problem-chat';
import {
  carriedProblemCard,
  type ProblemCoachMove,
} from '../../../../../lib/problem-bank/problem-coach';
import { problemCoachText } from '../problem-bank/ProblemAgentCoach';
import { streamNativeChat, detectChatSurface } from '../../ai/chat';
import { buildNativeChatContext } from '../../ai/context';
import { skipsHandouts } from '../../ai/handout-search';
import { skipsMemory } from '../../ai/memory-recall';
import { readWorkspace, visibleWorkspace } from '../../ai/workspace';
import { organizationCard } from '../../ai/workspace-organize';
import { fileChangeCard } from '../../ai/workspace-edit';
import type { compactHistory } from '../../ai/chat-history';
import { WorkspaceHandles } from '../../ai/workspace-directory';
import type { WorkspaceAgentAccess } from '../../ai/types';
import { readCourseLayers } from '../../lib/course-layers';
import { bankResetTimes } from '../../data/problem-bank-round';
import {
  getNativeNotebook,
  getNativeProblemAttempts,
  getStudentQuestions,
} from '../../data/platform-api-client';
import { mergeSyncedProblemAttempts } from '../../data/problem-sync';
import { studentAnswers } from '../../lib/course-files';
import type { StudentRecords } from '../CourseFiles';
import { getWorkspaceFolder } from '../../data/workspace-files';
import type { SupportedAiModel, ChatResponseStrength } from '../../data/ai-client';
import type { PendingChatImage } from '../../data/chat-images';
import type { PendingChatFile } from '../../data/chat-files';
import { syncedHandoutTopics } from '../../data/handout-catalog';
import { isPlatformCourse } from '../../data/chat-sync';
import type { ThinkingRecall } from '../RecallThinking';
import type {
  LocalCourseWorkspace,
  LocalMessage,
  LocalCourseLearningState,
} from '../../domain/models';

import type { RefObject } from 'react';
import type { LocalRepository } from '../../data/repository';
import type { Source } from '../WorkspaceFrame';
import type { LocalCourseEvent } from '../../domain/learning-experiences';

export type CourseReplyContext = {
  workspace: LocalCourseWorkspace;
  wordScope: string;
  activeScope: RefObject<string | null>;
  currentSource?: Source;
  dirty: ReadonlySet<string>;
  studentRecords?: StudentRecords;
  courseLearningState: LocalCourseLearningState | null;
  scheduleItems: LocalCourseEvent[];
  courseStrength: ChatResponseStrength;
  phoneLayout: boolean;
  aiModel: SupportedAiModel;
  agentAccess: WorkspaceAgentAccess;
  canAskStudents: boolean;
};

// A preview tab can outlive a rename, removal or visibility change.
function visibleTab(tab: Source | undefined, available: LocalCourseWorkspace): Source | undefined {
  if (tab?.kind === 'note') {
    const notebook = available.notebooks.find((n) => n.id === tab.id);
    return notebook ? { ...tab, name: notebook.name } : undefined;
  }
  if (tab?.kind === 'problem') {
    const problem = available.problems.find((p) => p.id === tab.problemId);
    return problem ? { ...tab, name: problem.title } : undefined;
  }
  return tab;
}

export async function requestCourseReply({
  signal,
  context: {
    workspace,
    wordScope,
    activeScope,
    currentSource: tab,
    dirty,
    studentRecords,
    courseLearningState,
    scheduleItems,
    courseStrength,
    phoneLayout,
    aiModel,
    agentAccess,
    canAskStudents,
  },
  repository,
  conversationId,
  history,
  compact,
  problem,
  problemMove,
  turn,
  interaction,
  requestImages,
  requestFiles,
  optimisticAssistantId,
  onText,
  setThinkingRecall,
}: {
  signal?: AbortSignal;
  context: CourseReplyContext;
  repository: LocalRepository;
  conversationId: string;
  history: LocalMessage[];
  compact: ReturnType<typeof compactHistory>;
  problem: ProblemChatAttachment | null;
  problemMove: ProblemCoachMove;
  turn?: InteractionTurn;
  interaction?: string;
  requestImages: PendingChatImage[];
  requestFiles: PendingChatFile[];
  optimisticAssistantId: string;
  onText: (text: string, append?: boolean) => void;
  setThinkingRecall: (recall: ThinkingRecall) => void;
}) {
  const requireCurrentScope = () => {
    signal?.throwIfAborted();
    if (activeScope.current !== wordScope) throw new Error('工作空间已切换，请重新提问。');
  };
  requireCurrentScope();
  const layers = readCourseLayers(workspace.course.id);
  const available = visibleWorkspace(workspace, layers);
  const currentSource = visibleTab(tab, available);
  const completedNotebookCount = notebookProgressCount(workspace.notebooks, courseLearningState);
  const allowedIds = new Set(available.notebooks.map((n) => n.id));
  const resetTimes = bankResetTimes(workspace.course.id);

  const activeProblemId =
    problem?.problemId ?? (currentSource?.kind === 'problem' ? currentSource.problemId : undefined);
  const last = history.at(-1);
  const question = last?.role === 'user' ? last.text : '';
  const skipAll = skipsWorkspace(question);
  const skipPersonalNotes = skipsPersonalNotes(question);
  const skipMemory = skipAll || skipsMemory(question);
  const skipHandouts = skipsHandouts(question);
  const activeMemoryId =
    !skipMemory && currentSource?.kind === 'memory' ? currentSource.memoryId : undefined;
  const surface = detectChatSurface(phoneLayout);
  const context = await buildNativeChatContext({
    repository,
    workspace: available,
    privateNotebookIds: layers.privateNotebookIds,
    handoutTopics:
      skipAll || skipHandouts
        ? undefined
        : syncedHandoutTopics(repository, workspace.course.id, wordScope),
    syncedNotebook: async (id) => {
      if (
        !(await isPlatformCourse(repository, workspace.course.id)) ||
        activeScope.current !== wordScope
      )
        return null;
      return getNativeNotebook(id);
    },
    surface,
    resetTimes,
    activeProblemId,
    activeMemoryId,
    readableNotebooks: readableProgressNotebooks(
      workspace.notebooks,
      completedNotebookCount,
    ).filter((n) => allowedIds.has(n.id)),
    learningState: courseLearningState,
    scheduleItems,
    history,
  });
  requireCurrentScope();
  if (turn?.practice) delete context.focusProblem;
  // Use the refreshed title only, never a deleted or archived tab's stale name.
  const selectedMemory = context.memories.find((m) => m.id === activeMemoryId);
  const activeNote =
    currentSource &&
    ['doc', 'ink', 'note', 'slides', 'pdf', 'image', 'text'].includes(currentSource.kind)
      ? {
          id: currentSource.temporaryId ?? currentSource.id,
          folder:
            currentSource.temporaryId || currentSource.id.startsWith('upload:')
              ? ('临时文件' as const)
              : (
                    currentSource.kind === 'note'
                      ? !layers.privateNotebookIds.includes(currentSource.id)
                      : (await getWorkspaceFolder(wordScope, currentSource.id).catch(
                          () => null,
                        )) === '讲义'
                  )
                ? ('讲义' as const)
                : ('笔记' as const),
        }
      : undefined;
  const handles = new WorkspaceHandles();
  let questions: ReturnType<typeof getStudentQuestions> | undefined;
  context.workspace = skipAll
    ? { access: 'read', readsLeft: 0 }
    : {
        access: agentAccess,
        studentQuestions: canAskStudents && !turn?.practice,
        readsLeft: turn?.practice ? 0 : 5,
        indexed: !turn?.practice,
        profiles: !turn?.practice,
        editing: !turn?.practice,
        earlier: turn?.practice ? undefined : compact.earlier,
        active:
          currentSource &&
          (!skipHandouts || activeNote?.folder !== '讲义') &&
          (!skipPersonalNotes || activeNote?.folder !== '笔记') &&
          (currentSource.kind !== 'memory' || selectedMemory)
            ? (
                (activeNote?.folder ??
                  (currentSource.kind === 'problem' ? '题库' : currentSource.kind)) +
                ' · ' +
                (selectedMemory?.title ?? currentSource.name) +
                (dirty.has(currentSource.id) ? '（只可查阅已保存版本）' : '')
              ).slice(0, 300)
            : undefined,
      };
  // 这一轮没挂题，但前几轮在问某道题（刷新 App 后接着追问）：接着带上那道题。
  const carriedCard =
    skipAll || turn?.practice || problem || surface === 'phone'
      ? null
      : carriedProblemCard(
          history.map((message) => ({
            id: message.id,
            role: message.role,
            problemCard: problemChatCard(message.metadata) ?? undefined,
          })),
          null,
        );
  const carriedProblem = carriedCard
    ? available.problems.find((item) => item.id === carriedCard.id)
    : undefined;
  const carriedText = carriedProblem
    ? problemCoachText({
        problem: carriedProblem,
        answer: null,
        latestAttempt: studentAnswers(
          carriedProblem.id,
          (await repository.loadProblemDocument(carriedProblem.id))?.attempts ?? [],
          resetTimes[carriedProblem.id],
        )[0],
      }).replace('学生还没有作答。', '学生当前作答见之前的对话和最近提交。')
    : '';
  // Folder lookup and a carried problem can both await device storage.
  requireCurrentScope();
  const recall = {
    messageId: optimisticAssistantId,
    hasMemories: context.memories.length > 0,
    hasHandouts: context.notes.length > 0,
  };
  setThinkingRecall(recall);
  const result = await streamNativeChat(
    {
      requestId: optimisticAssistantId,
      supportsSelectionSort: true,
      supportsInlineQuiz: true,
      supportsActivities: true,
      interaction,
      surface,
      course: {
        id: workspace.course.id,
        name: workspace.course.name,
        code: workspace.course.courseCode,
        description: workspace.course.description.slice(0, 4000),
        language: workspace.course.language,
      },
      messages: compact.messages,
      images: requestImages.map(({ name, mimeType, dataBase64 }) => ({
        name,
        mimeType,
        dataBase64,
      })),
      files: requestFiles.map(({ name, mimeType, dataBase64 }) => ({
        name,
        mimeType,
        dataBase64,
      })),
      context: problem
        ? {
            ...context,
            problemCoach: {
              problemId: problem.problemId,
              title: problem.title.slice(0, 300),
              problem: problem.readContext(),
              move: problemMove,
            },
          }
        : carriedProblem && carriedText
          ? {
              ...context,
              problemCoach: {
                problemId: carriedProblem.id,
                title: carriedProblem.title.slice(0, 300),
                problem: carriedText,
                move: 'ask',
                carried: true,
              },
            }
          : context,
    },
    {
      signal,
      responseStrength: courseStrength,
      model: aiModel,
      practiceSource:
        turn?.practice &&
        !skipAll &&
        !(skipPersonalNotes && activeNote?.folder === '笔记') &&
        !(skipHandouts && activeNote?.folder === '讲义')
          ? currentSource?.kind === 'problem'
            ? { id: currentSource.problemId, folder: '题库' }
            : activeNote
          : undefined,

      onReading: () => {
        onText('');
        setThinkingRecall({ ...recall, readingWorkspace: true });
      },
      readWorkspace: async (requests, budget) => {
        requireCurrentScope();
        const fresh = await repository.loadCourseWorkspace(workspace.course.id);
        if (!fresh || fresh.course.id !== workspace.course.id)
          throw new Error('当前课程无法读取。');
        const platform = await isPlatformCourse(repository, workspace.course.id).catch(() => false);
        requireCurrentScope();
        const matches = await readWorkspace(
          {
            repository,
            workspace: fresh,
            question,
            skipMemory,
            activeMemoryId,
            skipHandouts,
            layers: readCourseLayers(workspace.course.id),
            scope: wordScope,
            phone: surface === 'phone',
            resetTimes: bankResetTimes(workspace.course.id),
            activeProblemId: activeProblemId ?? carriedProblem?.id,
            activeNote,
            syncedNotebook: platform ? (id) => getNativeNotebook(id) : undefined,
            currentConversation: conversationId,
            classroom: studentRecords?.state,
            studentQuestions:
              canAskStudents && !turn?.practice
                ? () => (questions ??= getStudentQuestions(workspace.course.id))
                : undefined,
            handles: turn?.practice && activeNote?.folder !== '临时文件' ? undefined : handles,
            ...budget,
            syncedAnswers: async (p, local) => {
              if (!platform) return null;
              const remote = await getNativeProblemAttempts(workspace.course.id, p.id);
              const combined = new Map(local.map((a) => [a.id, a]));
              for (const a of mergeSyncedProblemAttempts(
                local,
                studentAnswers(p.id, remote.attempts, resetTimes[p.id]),
              ))
                combined.set(a.id, a);
              return [...combined.values()];
            },
          },
          requests,
        );
        // Bundled examples and newly opened Word attachments need not be saved yet.
        if (
          !skipAll &&
          !skipPersonalNotes &&
          turn?.practice &&
          currentSource?.kind === 'doc' &&
          currentSource.file &&
          !currentSource.initialFolder &&
          !currentSource.id.startsWith('handout:') &&
          !matches.results.some((row) => row.target?.id === currentSource.id)
        ) {
          const { wordText } = await import('../../ai/workspace-word');
          const text = (await wordText(currentSource.file)).slice(0, 4800);
          if (text)
            matches.results.push({
              folder: '笔记',
              target: { kind: 'file', id: currentSource.id },
              title: currentSource.name.slice(0, 300),
              text,
            });
        }
        requireCurrentScope();
        setThinkingRecall(recall);
        return matches;
      },
    },

    (delta) => onText(delta, true),
  );
  signal?.throwIfAborted();
  if (result.metadata?.workspaceMoves || result.metadata?.workspaceChange) {
    const { workspaceMoves } = result.metadata;
    const { workspaceChange } = result.metadata;
    delete result.metadata.workspaceChange;
    delete result.metadata.workspaceMoves;
    if (agentAccess === 'confirm' && !turn?.practice && activeScope.current === wordScope) {
      try {
        const card = workspaceChange
          ? fileChangeCard(wordScope, handles, workspaceChange)
          : organizationCard(wordScope, handles, workspaceMoves);
        result.metadata.learningActions = [...(result.metadata.learningActions ?? []), card];
      } catch (cause) {
        result.text +=
          '\n\n' +
          (cause instanceof Error && cause.name !== 'ZodError'
            ? cause.message
            : '文件修改建议无效，请重新选择文件。');
      }
    }
  }

  return result;
}
