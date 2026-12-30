import { useCallback, useEffect, type SetStateAction, type Dispatch, type RefObject } from 'react';
import {
  takeProblemChatHandoff,
  type AttachedChatProblem,
  type ProblemChatHandoff,
} from '@/components/problem-bank/problem-agent-coach';
import type { ChatResponseStrength } from '@/lib/ai/chat-response-strength';
import { askCourseOrchestrator } from '@/lib/chat/ask-course-orchestrator';
import {
  cleanupCourseChatAttachments,
  prepareCourseChatAttachmentsForModel,
} from '@/lib/chat/ephemeral-course-chat-attachments';
import { dispatchWeeklyUsageUpdated } from '@/lib/cloud-usage-events';
import { PLATFORM_TUTORIAL_COURSE_ID } from '@/lib/onboarding/spotlight';
import { completeWebOnboardingStep } from '@/lib/onboarding/web-store';
import {
  carriedProblemCard,
  problemCoachUserText,
  type ProblemCoachMove,
} from '@/lib/problem-bank/problem-coach';
import type { CourseChatContextUsage, CourseChatTeachingMode } from '@/lib/types/chat';
import type { CourseRecord } from '@/lib/utils/database';
import { saveLearnChatAttachmentDataUrl } from '@/lib/utils/learn-chat-attachment-storage';
import { recordCourseProblemEvent } from '@/lib/utils/notebook-problem-api';
import {
  finalizePublicTraceSteps,
  learnMessagesForCourseAnswerer,
  makePublicTraceStep,
  normalizeCourseAssistantAnswer,
  pendingPublicTraceForQuestion,
  pendingTeacherPublicTrace,
  publicTraceForBlockedQuestion,
  streamedCourseAnswerFromMessages,
} from './chat-response';
import {
  LEARN_TURN_TIMEOUT_MS,
  type LearnImageAttachment,
  type LearnMessage,
  type LearnPublicTraceStep,
} from './chat-types';
import { makeClientId } from './client-id';
import { learnAttachmentReference, replaceLearnMessage } from './conversation';
import type { ChatComposer } from './use-chat-composer';
import type { ConversationState } from './use-conversation-state';
import type { Practice } from './use-practice';

type SendMessageOptions = {
  conversation: ConversationState;
  composer: Pick<
    ChatComposer,
    | 'draft'
    | 'attachments'
    | 'updateComposerDraft'
    | 'updateComposerAttachments'
    | 'draftTextareaRef'
  >;
  attachedProblem: AttachedChatProblem | null;
  activeCourse: CourseRecord | null;
  problemCarryFloorRef: RefObject<string | null>;
  sourceUploading: boolean;
  activeMessageStoreKey: string;
  setError: Dispatch<SetStateAction<string | null>>;
  uiPreviewMode: boolean;
  selectedKnownNoVision: boolean;
  activeCourseIdRef: RefObject<string | null>;
  isTeacherCourseChat: boolean;
  localUserId: string;
  activeSessionId: string;
  userName: string;
  chatTeachingMode: CourseChatTeachingMode;
  chatResponseStrength: ChatResponseStrength;
  setChatContextUsageState: Dispatch<
    SetStateAction<{ key: string; usage: CourseChatContextUsage } | null>
  >;
  practice: Pick<Practice, 'practicePopupSessionId' | 'handlePracticePopupOpenChange'>;
  setAttachedProblem: Dispatch<SetStateAction<AttachedChatProblem | null>>;
};

export function useSendMessage({
  conversation,
  composer,
  attachedProblem,
  activeCourse,
  problemCarryFloorRef,
  sourceUploading,
  activeMessageStoreKey,
  setError,
  uiPreviewMode,
  selectedKnownNoVision,
  activeCourseIdRef,
  isTeacherCourseChat,
  localUserId,
  activeSessionId,
  userName,
  chatTeachingMode,
  chatResponseStrength,
  setChatContextUsageState,
  practice,
  setAttachedProblem,
}: SendMessageOptions) {
  const {
    sendRequestRef,
    messages,
    sending,
    messageStoreKey,
    localConversationReadyKey,
    setMessages,
    activeMessageStoreKeyRef,
    setSending,
    setRetryTurn,
    activeMessagesRef,
  } = conversation;
  const { draft, attachments, updateComposerDraft, updateComposerAttachments, draftTextareaRef } =
    composer;
  const { practicePopupSessionId, handlePracticePopupOpenChange } = practice;
  const stopSending = useCallback(() => {
    const request = sendRequestRef.current;
    if (!request) return;
    request.stoppedByUser = true;
    request.controller.abort(new DOMException('用户停止生成', 'AbortError'));
  }, [sendRequestRef]);

  const sendMessage = useCallback(
    async (
      textOverride?: string,
      attachmentOverride?: LearnImageAttachment[],
      problemOverride?: { problem: AttachedChatProblem; move: ProblemCoachMove },
    ) => {
      const text = (textOverride ?? draft).trim();
      // 做题页「问 Agent」挂着的题：这一轮带上题面和作答，服务端读参考答案、按提示梯子引导。
      const chatProblem =
        problemOverride?.problem ??
        (attachedProblem?.courseId === activeCourse?.id ? attachedProblem : null);
      const problemMove: ProblemCoachMove = problemOverride?.move ?? 'ask';
      // 输入框上没挂题，但前几轮在问某道题（刷新后、移除卡片前问过）：接着带上那道题。
      const carriedProblem = chatProblem
        ? null
        : carriedProblemCard(messages, problemCarryFloorRef.current);
      const outgoingAttachments = attachmentOverride ?? attachments;
      const hasAttachments = outgoingAttachments.length > 0;
      const hasImageAttachments = outgoingAttachments.some((attachment) =>
        attachment.mimeType.startsWith('image/'),
      );
      if (
        (!text && !hasAttachments) ||
        !activeCourse ||
        sending ||
        sendRequestRef.current ||
        sourceUploading
      ) {
        return;
      }
      const turnStoreKey = activeMessageStoreKey;
      if (
        !turnStoreKey ||
        messageStoreKey !== turnStoreKey ||
        localConversationReadyKey !== turnStoreKey
      ) {
        setError('会话仍在本地恢复，请稍后再发送。');
        return;
      }
      if (uiPreviewMode) {
        const questionText = text || '请阅读我上传的附件，结合课程内容帮我分析。';
        const now = Date.now();
        updateComposerDraft('');
        updateComposerAttachments([]);
        setError(null);
        setMessages((current) => [
          ...current,
          {
            id: makeClientId('preview-user'),
            role: 'user',
            text: questionText,
            attachments: outgoingAttachments,
            createdAt: now,
          },
          {
            id: makeClientId('preview-assistant'),
            role: 'assistant',
            text: '这是免登录前端测试模式的本地演示回复。上面已经放了全部确认卡片和动作卡片；继续发送只会追加这条示意文字，不会调用 AI，也不会写入真实课程数据库。',
            createdAt: now + 1,
          },
        ]);
        return;
      }
      if (hasImageAttachments && selectedKnownNoVision) {
        setError('当前模型不支持图片，请先切换到带视觉能力的模型。');
        return;
      }
      const outgoingAttachmentPayloads = outgoingAttachments.flatMap((attachment) =>
        attachment.dataUrl
          ? [
              {
                id: attachment.id,
                name: attachment.name,
                mimeType: attachment.mimeType,
                size: attachment.size,
                dataUrl: attachment.dataUrl,
                browserFile: attachment.browserFile,
              },
            ]
          : [],
      );
      if (outgoingAttachmentPayloads.length !== outgoingAttachments.length) {
        setError('有附件内容尚未从当前浏览器恢复，请重新选择附件后再发送。');
        return;
      }
      const questionText = text || '请阅读我上传的附件，结合课程内容帮我分析。';
      const controller = new AbortController();
      let didTimeout = false;
      const turnRequest = {
        key: turnStoreKey,
        controller,
        timeoutId: 0,
        stoppedByUser: false,
      };
      turnRequest.timeoutId = window.setTimeout(() => {
        didTimeout = true;
        controller.abort(new DOMException('学习回复超时', 'TimeoutError'));
      }, LEARN_TURN_TIMEOUT_MS);
      sendRequestRef.current = turnRequest;
      if (activeCourseIdRef.current === PLATFORM_TUTORIAL_COURSE_ID)
        completeWebOnboardingStep('ask');
      const canCommitTurn = () =>
        sendRequestRef.current === turnRequest && activeMessageStoreKeyRef.current === turnStoreKey;
      const finishTurn = () => {
        window.clearTimeout(turnRequest.timeoutId);
        if (sendRequestRef.current === turnRequest) sendRequestRef.current = null;
        if (activeMessageStoreKeyRef.current === turnStoreKey) setSending(false);
      };
      const pendingWorkflowMessageId = makeClientId('assistant-workflow');
      const pendingWorkflowMessage: LearnMessage | null = pendingWorkflowMessageId
        ? {
            id: pendingWorkflowMessageId,
            role: 'assistant',
            text: '',
            createdAt: Date.now(),
            publicTrace: isTeacherCourseChat
              ? pendingTeacherPublicTrace()
              : pendingPublicTraceForQuestion(questionText),
            transient: true,
          }
        : null;
      const userMessage: LearnMessage = {
        id: makeClientId('user'),
        role: 'user',
        text: questionText,
        attachments: outgoingAttachments,
        ...(chatProblem
          ? { problemCard: { id: chatProblem.problemId, title: chatProblem.title } }
          : {}),
        createdAt: Date.now(),
      };
      updateComposerDraft('');
      updateComposerAttachments([]);
      setError(null);
      setRetryTurn(null);
      setSending(true);
      setMessages((current) => {
        const nextMessages: LearnMessage[] = [...current, userMessage];
        if (pendingWorkflowMessage) nextMessages.push(pendingWorkflowMessage);
        return nextMessages;
      });
      if (outgoingAttachments.length > 0) {
        const attachmentSaveResults = await Promise.allSettled(
          outgoingAttachments.map((attachment) =>
            saveLearnChatAttachmentDataUrl({
              context: {
                ownerId: localUserId,
                courseId: activeCourse.id,
                sessionId: activeSessionId,
                messageId: userMessage.id,
              },
              attachment: learnAttachmentReference(attachment),
              dataUrl: attachment.dataUrl as string,
            }),
          ),
        );
        if (!canCommitTurn()) return;
        const attachmentSaveFailures = attachmentSaveResults.filter(
          (result): result is PromiseRejectedResult => result.status === 'rejected',
        );
        if (attachmentSaveFailures.length) {
          console.warn(
            '[learn] failed to persist chat attachments:',
            attachmentSaveFailures.map((result) =>
              result.reason instanceof Error ? result.reason.message : String(result.reason),
            ),
          );
          setError('附件可用于当前回答，但浏览器未能保存副本；刷新后可能需要重新上传。');
        }
      }

      {
        const answererConversation = learnMessagesForCourseAnswerer(messages);
        const historicalAnswererMessageIds = new Set(
          answererConversation.map((message) => message.id),
        );
        let latestTeacherPublicTrace: LearnPublicTraceStep[] | undefined;
        let ephemeralCleanupTokens: string[] = [];
        try {
          const preparedAttachments = await prepareCourseChatAttachmentsForModel(
            outgoingAttachmentPayloads,
            { signal: controller.signal },
          );
          ephemeralCleanupTokens = preparedAttachments.cleanupTokens;
          const result = await askCourseOrchestrator({
            courseId: activeCourse.id,
            courseName: activeCourse.name,
            question: questionText,
            conversation: answererConversation,
            attachments: preparedAttachments.attachments,
            orchestratorAvatarUrl: activeCourse.avatarUrl,
            userProfile: { nickname: userName },
            surface: isTeacherCourseChat ? 'teacher-course-chat' : 'student-course-chat',
            teachingMode: chatProblem
              ? problemMove === 'solution'
                ? 'reply'
                : 'guided'
              : chatTeachingMode,
            responseStrength: chatResponseStrength,
            problemCoach: chatProblem
              ? {
                  problemId: chatProblem.problemId,
                  problem: chatProblem.problem,
                  move: problemMove,
                  withImages: !selectedKnownNoVision,
                }
              : carriedProblem
                ? {
                    problemId: carriedProblem.id,
                    problem: '',
                    move: 'ask',
                    carried: true,
                    withImages: !selectedKnownNoVision,
                  }
                : undefined,
            signal: controller.signal,
            onContextUsage: (usage) => {
              if (!canCommitTurn()) return;
              setChatContextUsageState({ key: turnStoreKey, usage });
            },
            onMessages: (nextMessages) => {
              if (!canCommitTurn()) return;
              const streamedAnswer = streamedCourseAnswerFromMessages(
                nextMessages,
                historicalAnswererMessageIds,
              );
              if (!streamedAnswer) return;
              if (streamedAnswer.publicTrace?.length) {
                latestTeacherPublicTrace = streamedAnswer.publicTrace;
              }
              setMessages((current) => {
                const existing = current.find((message) => message.id === pendingWorkflowMessageId);
                if (!existing) return current;
                return replaceLearnMessage(current, pendingWorkflowMessageId, {
                  id: pendingWorkflowMessageId,
                  role: 'assistant',
                  text: streamedAnswer.text || existing.text,
                  learningActions: streamedAnswer.learningActions || existing.learningActions,
                  plan: streamedAnswer.plan || existing.plan,
                  createdAt: existing.createdAt,
                  publicTrace:
                    streamedAnswer.publicTrace || latestTeacherPublicTrace || existing.publicTrace,
                  contextCompression:
                    streamedAnswer.contextCompression || existing.contextCompression,
                  transient: true,
                });
              });
            },
          });
          if (!canCommitTurn()) return;
          if (controller.signal.aborted) {
            throw controller.signal.reason instanceof Error
              ? controller.signal.reason
              : new DOMException('教师课程回复已中止', 'AbortError');
          }
          const currentTurnAnswer = streamedCourseAnswerFromMessages(
            result.messages,
            historicalAnswererMessageIds,
          );
          if (
            !currentTurnAnswer?.text.trim() &&
            !currentTurnAnswer?.learningActions?.length &&
            !currentTurnAnswer?.plan
          ) {
            throw new Error('Agent 没有返回新的内容');
          }
          const answerMessage: LearnMessage = {
            id: pendingWorkflowMessageId,
            role: 'assistant',
            text: normalizeCourseAssistantAnswer(currentTurnAnswer.text),
            learningActions: currentTurnAnswer.learningActions,
            plan: currentTurnAnswer.plan,
            createdAt: Date.now(),
            publicTrace: finalizePublicTraceSteps(
              currentTurnAnswer.publicTrace || latestTeacherPublicTrace,
            ),
            contextCompression: currentTurnAnswer.contextCompression,
          };
          setMessages((current) =>
            replaceLearnMessage(current, pendingWorkflowMessageId, answerMessage),
          );
          setRetryTurn(null);
          // 只有「完整解答」和看参考答案一样记一次求助。
          if (chatProblem?.recordSolution && problemMove === 'solution')
            void recordCourseProblemEvent({
              courseId: chatProblem.courseId,
              problemId: chatProblem.problemId,
              event: 'solution_viewed',
            }).catch(() => undefined);
        } catch (error) {
          if (!canCommitTurn()) return;
          const stoppedByUser = turnRequest.stoppedByUser;
          const errorText = error instanceof Error ? error.message : '教师课程回复失败';
          const databaseUnavailable =
            /课程数据库暂时不可用|数据库连接暂时繁忙|无法可靠读取已持久化的课程资料/.test(
              errorText,
            );
          const partialMessage =
            activeMessagesRef.current?.key === turnStoreKey
              ? activeMessagesRef.current.messages.find(
                  (message) => message.id === pendingWorkflowMessageId,
                )
              : undefined;
          const partialAnswer = partialMessage?.text.trim() || '';
          const interruptionNotice = stoppedByUser
            ? '已停止继续生成。上方是停止前已经收到的内容。'
            : didTimeout
              ? `回复在 ${Math.round(LEARN_TURN_TIMEOUT_MS / 1000)} 秒内没有完成。上方是超时前已经收到的内容，可点击重新发送继续。`
              : databaseUnavailable
                ? '课程数据库暂时不可用，本次回复没有完成，请稍后重试。'
                : `${errorText}。请稍后重试或换一个模型。`;
          const errorMessage: LearnMessage = {
            id: pendingWorkflowMessageId,
            role: 'assistant',
            text: partialAnswer
              ? `${partialAnswer}\n\n> ${interruptionNotice}`
              : interruptionNotice,
            learningActions: partialMessage?.learningActions,
            plan: partialMessage?.plan,
            createdAt: Date.now(),
            publicTrace: publicTraceForBlockedQuestion(
              questionText,
              makePublicTraceStep(
                'teacher-answer-blocked',
                stoppedByUser ? '已由你停止' : '教师课程回复没有完成',
                stoppedByUser
                  ? '回答流已取消，已经传输的内容会保留在当前对话中。'
                  : databaseUnavailable
                    ? '课程资料库当前不可连接。本次没有读取旧缓存或生成未经课程资料核对的回答。'
                    : didTimeout
                      ? '回答超时中断，已经传输的内容会保留在当前对话中。'
                      : '课程权限、资料工具或模型回复链路未能成功完成。',
                undefined,
                'blocked',
              ),
            ),
          };
          setRetryTurn({ text: questionText, attachments: outgoingAttachments });
          setMessages((current) =>
            replaceLearnMessage(current, pendingWorkflowMessageId, errorMessage),
          );
        } finally {
          await cleanupCourseChatAttachments(ephemeralCleanupTokens);
          dispatchWeeklyUsageUpdated();
          finishTurn();
        }
        return;
      }
    },
    [
      activeCourse,
      activeMessageStoreKey,
      activeSessionId,
      attachedProblem,
      attachments,
      chatTeachingMode,
      chatResponseStrength,
      draft,
      isTeacherCourseChat,
      localUserId,
      messages,
      messageStoreKey,
      setMessages,
      localConversationReadyKey,
      selectedKnownNoVision,
      sending,
      sourceUploading,
      updateComposerAttachments,
      updateComposerDraft,
      uiPreviewMode,
      userName,
      activeCourseIdRef,
      activeMessageStoreKeyRef,
      activeMessagesRef,
      problemCarryFloorRef,
      sendRequestRef,
      setChatContextUsageState,
      setError,
      setRetryTurn,
      setSending,
    ],
  );

  // 做题「问 Agent」交过来的题：关掉做题弹窗（进度保留，可继续），题目卡片挂到输入框上方；
  // 快捷提问立刻发出，「在聊天里问」只聚焦输入框。
  const handleProblemChatHandoff = useCallback(
    (handoff: ProblemChatHandoff) => {
      const { move, ...problem } = handoff;
      if (practicePopupSessionId) handlePracticePopupOpenChange(false);
      setAttachedProblem(problem);
      if (move === 'ask' || sending) {
        if (move !== 'ask') updateComposerDraft(problemCoachUserText(move, 'zh-CN'));
        window.requestAnimationFrame(() => draftTextareaRef.current?.focus());
        return;
      }
      void sendMessage(problemCoachUserText(move, 'zh-CN'), undefined, { problem, move });
    },
    [
      handlePracticePopupOpenChange,
      practicePopupSessionId,
      sendMessage,
      sending,
      updateComposerDraft,
      draftTextareaRef,
      setAttachedProblem,
    ],
  );

  // 独立题库页点「问 Agent」会先跳到这里：会话恢复好后取走那道题。
  useEffect(() => {
    if (!activeCourse || !activeMessageStoreKey) return;
    if (localConversationReadyKey !== activeMessageStoreKey) return;
    const handoff = takeProblemChatHandoff(activeCourse.id);
    if (handoff) handleProblemChatHandoff(handoff);
  }, [activeCourse, activeMessageStoreKey, handleProblemChatHandoff, localConversationReadyKey]);
  return { handleProblemChatHandoff, sendMessage, stopSending };
}
