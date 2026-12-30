import { useCallback, useState } from 'react';
import type { LocalMessage } from '../../domain/models';
import type { NativeLearningAction } from '../../domain/teaching';
import type { Preview } from '../CoursePreview';
import type { ProblemBankLaunch } from '../ProblemBankPage';
import type { CourseReplyContext } from './request-course-reply';
import type { CourseConversation } from './useCourseConversation';
import type { useCourseCalendar } from './useCourseCalendar';
import { visibleWorkspace } from '../../ai/workspace';
import { confirmOrganization } from '../../ai/workspace-organize';
import { confirmFileChange } from '../../ai/workspace-edit';
import { undoChange } from '../../data/workspace-history';
import { readCourseLayers } from '../../lib/course-layers';
import { pushConversation } from '../../data/chat-sync';
import { syncAppMemories } from '../../data/course-sync';
import { getLocalRepository } from '../../data/repository';
import {
  recommendedPracticeIds,
  practiceLaunchForResults,
} from '../../data/problem-practice-scope';
import { markMemoryReviewed } from '../../lib/memory-freshness';
import { errorMessage } from '../../lib/error-message';
import {
  isWorkspaceWrite,
  payloadRecord,
  payloadText,
  payloadStringList,
  memoryProposal,
} from '../../ai/learning-proposals';

type LearningActionContext = Pick<
  CourseReplyContext,
  'workspace' | 'agentAccess' | 'activeScope' | 'wordScope'
> &
  Pick<ReturnType<typeof useCourseCalendar>, 'applyCalendarProposal' | 'openCalendarDialog'> & {
    tabs: Preview['tabs'];
    setMessages: CourseConversation['setMessages'];
    setError: (text: string | null) => void;
    setNotice: (text: string) => void;
    setDraft: (text: string) => void;
    onOpenPractice: (launch: ProblemBankLaunch, onReturn?: () => void) => void;
    onWorkspaceChanged: () => Promise<void>;
    openMemoryDialog: () => void;
    refreshReviewPracticeStatus: () => void;
  };

// Keep the pending action in the workspace even when its message leaves the rendered window.
export function useCourseLearningActions({
  workspace,
  agentAccess,
  wordScope,
  activeScope,
  tabs,
  setMessages,
  setError,
  setNotice,
  setDraft,
  onOpenPractice,
  onWorkspaceChanged,
  openMemoryDialog,
  refreshReviewPracticeStatus,
  applyCalendarProposal,
  openCalendarDialog,
}: LearningActionContext) {
  const [busyLearningActionId, setBusyLearningActionId] = useState<string | null>(null);
  const executeLearningAction = useCallback(
    async (message: LocalMessage, action: NativeLearningAction, undo = false) => {
      if (busyLearningActionId) return;
      if (
        undo &&
        (action.status !== 'completed' ||
          !action.result?.output?.undoable ||
          action.result.output.undone)
      )
        return;
      if (
        isWorkspaceWrite(action.kind) &&
        (agentAccess === 'read' ||
          (!undo && action.status === 'completed') ||
          action.status === 'cancelled')
      ) {
        setError('Agent 当前无法执行此更改，请检查工作空间权限和建议状态。');
        return;
      }
      if (action.kind === 'practice.propose_generation') {
        const requested = payloadStringList(payloadRecord(action.payload).problemIds);
        const selected =
          message.metadata?.problemSelection?.problems.map((item) => item.problemId) ?? [];
        const saved = payloadStringList(payloadRecord(action.result?.output).problemIds);
        const problemIds = recommendedPracticeIds(
          requested.length ? requested : saved,
          selected,
          workspace.problems,
        );
        const launch = practiceLaunchForResults(
          problemIds.map((id) => ({ id })),
          problemIds[0],
          action.label,
        );
        if (!launch) {
          setError('本次推荐的题目在当前课程题库中不可用，请重新选择。');
          return;
        }
        setError(null);
        onOpenPractice(launch, refreshReviewPracticeStatus);
        return;
      }
      setBusyLearningActionId(action.id);
      setError(null);
      const payload = payloadRecord(action.payload);
      let summary = '';
      let output: Record<string, unknown> | undefined;
      try {
        const repository = await getLocalRepository();
        if (activeScope.current !== wordScope) throw new Error('课程已切换，请重新打开聊天。');
        if (undo) {
          summary =
            '已撤销' +
            (await undoChange(
              wordScope,
              action.id,
              tabs.map((tab) => tab.id),
            ));
          output = { ...action.result?.output, undone: true, undoable: false };
        } else if (action.kind === 'workspace.propose_edit') {
          summary = await confirmFileChange(
            wordScope,
            action.id,
            payload,
            tabs.map((tab) => tab.id),
          );
          output = { undoable: true };
        } else if (action.kind === 'workspace.propose_move') {
          if (activeScope.current !== wordScope) throw new Error('工作空间已切换，请重新整理。');
          const count = await confirmOrganization(
            wordScope,
            payload,
            tabs.map((tab) => tab.id),
            action.id,
          );
          summary = '已移动 ' + count + ' 份个人文件';
          output = { count, undoable: true };
        } else if (action.kind === 'note.propose_write') {
          const { confirmWorkspaceNote } = await import('../../ai/workspace-word');
          const name = await confirmWorkspaceNote(
            wordScope,
            workspace.course.id,
            message.id,
            payload,
            tabs.map((tab) => tab.id),
            action.id,
          );
          summary = '已保存到个人笔记 · ' + name;
          output = { name, undoable: true };
        } else if (
          action.kind === 'calendar.propose_add' ||
          action.kind === 'calendar.propose_update' ||
          action.kind === 'calendar.propose_delete'
        ) {
          const change = await applyCalendarProposal(repository, message.id, action);
          summary =
            change.type === 'delete'
              ? '已从本机日历删除指定事项。'
              : '已写入本机日历：' + change.event.title;
          output = { eventId: change.event.id };
        } else if (action.kind === 'calendar.search' || action.kind === 'calendar.start_recent') {
          openCalendarDialog();
          summary = '已打开本机课程日历。';
        } else if (action.kind === 'memory.search') {
          openMemoryDialog();
          summary = '已打开本机学习记忆。';
        } else if (action.kind === 'memory.propose_write') {
          const visible = visibleWorkspace(workspace, readCourseLayers(workspace.course.id));
          const proposal = memoryProposal(visible, message.conversationId, action);
          const memory = await repository.upsertStudyMemory(proposal.memory);
          if (proposal.existingId)
            markMemoryReviewed(proposal.existingId, proposal.memory.updatedAt);
          await onWorkspaceChanged();
          void syncAppMemories(repository, workspace.course.id).catch((cause) =>
            console.warn('[memory-sync] push failed', cause),
          );
          summary = `已写入本机学习记忆：${memory.title}`;
          output = { memoryId: memory.id };
        } else if (action.kind === 'review_mode.request_choice') {
          setDraft('我想要讲解后再练题，请按这个方式继续。');
          summary = '已把复习方式带回输入框，仍由你确认发送。';
        } else if (action.kind === 'learner_progress.request_confirmation') {
          setDraft(
            payloadText(payload, 'question', 'prompt') || '请根据我的本机记录确认学习进度。',
          );
          summary = '已把进度确认问题带回输入框。';
        } else if (action.kind === 'web.search') {
          summary = '联网检索必须由平台在教学回合中完成；当前只展示已返回的检索证据。';
          setNotice(summary);
        } else {
          throw new Error('这个教学动作尚没有原生执行器。');
        }

        const nextAction: NativeLearningAction = {
          ...action,
          status: 'completed',
          result: {
            status: 'completed',
            executor: 'native-client',
            executedAt: Date.now(),
            summary,
            input: payload,
            output,
          },
        };
        const nextMetadata = {
          ...(message.metadata ?? {}),
          schemaVersion: 1 as const,
          learningActions: (message.metadata?.learningActions ?? []).map((item) =>
            item.id === action.id ? nextAction : item,
          ),
        };
        await repository.updateMessageMetadata(message.id, nextMetadata);
        const conversation = workspace.conversations.find(
          (item) => item.id === message.conversationId,
        );
        if (conversation)
          void pushConversation(repository, conversation).catch((cause) =>
            console.warn('[chat-sync] card update queued', cause),
          );
        setMessages((current) =>
          current.map((item) =>
            item.id === message.id ? { ...item, metadata: nextMetadata } : item,
          ),
        );
        if (action.kind !== 'memory.propose_write') setNotice(summary);
      } catch (cause) {
        const failure = errorMessage(cause);
        if (undo) {
          setError(failure);
          return;
        }
        const nextMetadata = {
          ...(message.metadata ?? {}),
          schemaVersion: 1 as const,
          learningActions: (message.metadata?.learningActions ?? []).map((item) =>
            item.id === action.id
              ? {
                  ...item,
                  status: 'failed' as const,
                  result: {
                    status: 'failed' as const,
                    executor: 'native-client' as const,
                    executedAt: Date.now(),
                    summary: failure,
                    input: payload,
                    error: failure,
                  },
                }
              : item,
          ),
        };
        const repository = await getLocalRepository();
        await repository.updateMessageMetadata(message.id, nextMetadata).catch(() => undefined);
        setMessages((current) =>
          current.map((item) =>
            item.id === message.id ? { ...item, metadata: nextMetadata } : item,
          ),
        );
        setError(failure);
      } finally {
        setBusyLearningActionId(null);
      }
    },
    [
      setMessages,
      activeScope,
      setError,
      setNotice,
      setDraft,
      busyLearningActionId,
      agentAccess,
      wordScope,
      tabs,
      workspace,
      onOpenPractice,
      onWorkspaceChanged,
      openMemoryDialog,
      refreshReviewPracticeStatus,
      applyCalendarProposal,
      openCalendarDialog,
    ],
  );
  return { busyLearningActionId, executeLearningAction };
}
