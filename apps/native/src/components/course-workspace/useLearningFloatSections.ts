import { useMemo } from 'react';
import {
  BookOpen,
  Brain,
  CalendarDays,
  FileText,
  FileQuestion,
  Presentation,
  Target,
} from 'lucide-react';
import { problemChatTitle, type ProblemChatCard } from '../../lib/problem-chat';
import { STALE_FRESHNESS, memoryFreshness, readReviewedMap } from '../../lib/memory-freshness';
import type { LocalCourseWorkspace, LocalProblem } from '../../domain/models';
import type { PersistedMiniLectureDeck } from '../../domain/learning-experiences';
import type { PendingChatFile } from '../../data/chat-files';
import type { ProblemBankLaunch } from '../ProblemBankPage';
import type { Preview } from '../CoursePreview';
import { citedEvidence } from '../chat-rich/chat-segments';
import type { LearningFloatSection } from './LearningFloatCard';
import type { CourseConversation } from './useCourseConversation';
import type { useCourseChatSend } from './useCourseChatSend';
import type { useCourseCalendar } from './useCourseCalendar';

/** 日程离今天几天，卡片里只说“今天 / 明天 / N 天后”。 */
function daysUntilLabel(date: string, today: string) {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  return days <= 0 ? '今天' : days === 1 ? '明天' : `${days} 天后`;
}

const FLOAT_SOURCE_TYPES = new Set([
  'notebook',
  'course_material',
  'source',
  'memory',
  'problem_bank',
]);

type FloatContext = Pick<
  ReturnType<typeof useCourseCalendar>,
  'scheduleItems' | 'openCalendarDialog'
> & {
  phoneLayout: boolean;
  conversation: Pick<
    CourseConversation,
    'messages' | 'selectedConversationId' | 'miniLectureDecksByMessageId'
  >;
  workspace: Pick<LocalCourseWorkspace, 'memories' | 'notebooks' | 'problems'>;
  preview: Pick<Preview, 'openNote' | 'openAttachment' | 'openQuestion'>;
  recentFiles: ReturnType<typeof useCourseChatSend>['recentFiles'];
  pendingFiles: PendingChatFile[];
  chatQuestions: ProblemChatCard[];
  openMemoryDialog: (memoryId: string) => void;
  openProblem: (problem: LocalProblem) => void;
  openMiniLecture: (deck: Pick<PersistedMiniLectureDeck, 'id'>) => void;
  onOpenPractice: (launch: ProblemBankLaunch) => void;
};

export function useLearningFloatSections({
  phoneLayout,
  workspace,
  scheduleItems,
  openCalendarDialog,
  pendingFiles,
  recentFiles,
  chatQuestions,
  openMemoryDialog,
  openProblem,
  openMiniLecture,
  onOpenPractice,
  conversation: { messages, selectedConversationId, miniLectureDecksByMessageId },
  preview: { openNote, openAttachment, openQuestion },
}: FloatContext) {
  return useMemo<LearningFloatSection[]>(() => {
    if (phoneLayout) return [];
    const sections: LearningFloatSection[] = [];
    const now = new Date();
    const today = now.toLocaleDateString('en-CA');
    const horizon = new Date(now.getTime() + 14 * 86_400_000).toLocaleDateString('en-CA');
    const upcoming = scheduleItems
      .filter((item) => item.status === 'active' && item.date >= today && item.date <= horizon)
      .sort((left, right) => left.date.localeCompare(right.date))
      .slice(0, 2);
    if (upcoming.length) {
      sections.push({
        id: 'upcoming',
        title: '接下来',
        rows: upcoming.map((item) => ({
          id: item.id,
          tool: 'calendar',
          icon: CalendarDays,
          label: item.title,
          hint: daysUntilLabel(item.date, today),
          open: openCalendarDialog,
        })),
      });
    }

    // 这次聊天产出的：推荐的题、复习计划、课堂、记下的记忆，各取最新一份。
    const outputs: LearningFloatSection['rows'] = [];
    const scrollTo = (messageId: string) =>
      document
        .querySelector(`[data-message-id="${CSS.escape(messageId)}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const assistantMessages = messages.filter((message) => message.role === 'assistant').reverse();
    const selection = assistantMessages.find(
      (message) => message.metadata?.problemSelection?.problems.length,
    )?.metadata?.problemSelection;
    const selectedIds = (selection?.problems ?? [])
      .map(({ problemId }) => problemId)
      .filter((id) => workspace.problems.some((problem) => problem.id === id));
    if (selectedIds.length) {
      outputs.push({
        id: 'problems',
        tool: 'problems',
        icon: FileQuestion,
        label: selection?.title || '推荐的题',
        hint: `${selectedIds.length} 道`,
        open: () => onOpenPractice({ problemIds: selectedIds, initialProblemId: selectedIds[0] }),
      });
    }
    const planMessage = assistantMessages.find((message) => message.metadata?.reviewPlan);
    const plan = planMessage?.metadata?.reviewPlan;
    if (planMessage && plan) {
      outputs.push({
        id: 'plan',
        tool: 'progress',
        icon: Target,
        label: plan.title || '复习计划',
        hint: plan.tasks.length ? `${plan.tasks.length} 项` : undefined,
        open: () => scrollTo(planMessage.id),
      });
    }
    const lectureDeck = assistantMessages
      .map((message) => miniLectureDecksByMessageId.get(message.id))
      .find(Boolean);
    if (lectureDeck) {
      outputs.push({
        id: 'lecture',
        tool: 'classroom',
        icon: Presentation,
        label: lectureDeck.title || '这次的课堂',
        open: () => void openMiniLecture(lectureDeck),
      });
    }
    const caught = selectedConversationId
      ? workspace.memories.filter((memory) => memory.conversationId === selectedConversationId)
      : [];
    if (caught.length) {
      outputs.push({
        id: 'caught',
        tool: 'memory',
        icon: Brain,
        label: '记下的记忆',
        hint: `${caught.length} 颗`,
        open: () => openMemoryDialog(caught[0].id),
      });
    }
    if (outputs.length) sections.push({ id: 'outputs', title: '这次聊天', rows: outputs });

    // 回答引用到的笔记、资料、记忆和题，能在本机打开的才列出来。
    const sources: LearningFloatSection['rows'] = chatQuestions.map((question) => ({
      id: 'problem_bank:' + question.id,
      tool: 'problems',
      icon: FileQuestion,
      label: problemChatTitle(question.title).name,
      open: () => openQuestion(question),
    }));
    for (const file of [...pendingFiles, ...(recentFiles?.files ?? [])]) {
      sources.push({
        id: file.id,
        tool: 'notes',
        icon: FileText,
        label: file.name,
        open: () => openAttachment(file),
      });
    }
    const seen = new Set(sources.map((row) => row.id));
    for (const message of assistantMessages) {
      const candidates = message.metadata?.evidence ?? [];
      const references =
        message.metadata?.aiVersion === 'native-v2'
          ? citedEvidence(message.text, candidates)
          : candidates;
      for (const evidence of references) {
        const sourceId =
          evidence.sourceType === 'notebook' && typeof evidence.metadata?.notebookId === 'string'
            ? evidence.metadata.notebookId
            : evidence.sourceId;
        if (!FLOAT_SOURCE_TYPES.has(evidence.sourceType) || !sourceId) continue;
        const key = `${evidence.sourceType}:${sourceId}`;
        if (seen.has(key)) continue;
        seen.add(key);

        if (evidence.sourceType === 'memory') {
          const memory = workspace.memories.find(({ id }) => id === sourceId);
          if (memory)
            sources.push({
              id: key,
              tool: 'memory',
              icon: Brain,
              label: memory.title,
              open: () => openMemoryDialog(memory.id),
            });
        } else if (evidence.sourceType === 'problem_bank') {
          const problem = workspace.problems.find(({ id }) => id === sourceId);
          if (problem)
            sources.push({
              id: key,
              tool: 'problems',
              icon: FileQuestion,
              label: problem.title,
              open: () => openProblem(problem),
            });
        } else {
          const notebook = workspace.notebooks.find(({ id }) => id === sourceId);
          if (notebook)
            sources.push({
              id: key,
              tool: 'notes',
              icon: BookOpen,
              label: notebook.name,
              open: () => openNote(notebook),
            });
        }
      }
    }
    if (sources.length) {
      sections.push({
        id: 'sources',
        title: '来源',
        count: sources.length > 3 ? sources.length : undefined,
        rows: sources,
      });
    }

    // 好几天没复习、已经起雾的记忆。
    const reviewed = readReviewedMap();
    const stale = workspace.memories
      .map((memory) => ({ memory, freshness: memoryFreshness(memory, reviewed) }))
      .filter(({ freshness }) => freshness < STALE_FRESHNESS)
      .sort((left, right) => left.freshness - right.freshness);
    if (stale.length) {
      sections.push({
        id: 'review',
        title: '该复习',
        count: stale.length,
        rows: stale.slice(0, 2).map(({ memory }) => ({
          id: memory.id,
          tool: 'memory',
          icon: Brain,
          label: memory.title,
          open: () => openMemoryDialog(memory.id),
        })),
      });
    }
    return sections;
  }, [
    messages,
    miniLectureDecksByMessageId,
    onOpenPractice,
    openCalendarDialog,
    openMemoryDialog,
    openMiniLecture,
    openNote,
    openQuestion,
    chatQuestions,
    openAttachment,
    pendingFiles,
    recentFiles,
    openProblem,
    phoneLayout,
    scheduleItems,
    selectedConversationId,
    workspace.memories,
    workspace.notebooks,
    workspace.problems,
  ]);
}
