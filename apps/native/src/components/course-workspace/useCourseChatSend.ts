import type { useInteractionLog, InteractionTurn } from '../chat-rich/chat-interaction';
import type { useChatAttachments } from '../useChatAttachments';
import { useRef, useState, type FormEvent } from 'react';
import type { ProblemChatAttachment } from '../../lib/problem-chat';
import type { ProblemCoachMove } from '../../../../../lib/problem-bank/problem-coach';
import { untilStopped } from '../../lib/chat-cancellation';
import { compactHistory } from '../../ai/chat-history';
import { savePractice, saveSubmittedFiles } from '../../data/chat-temporary-files';
import type { PendingChatImage } from '../../data/chat-images';
import type { PendingChatFile } from '../../data/chat-files';
import { pushConversation } from '../../data/chat-sync';
import { getLocalRepository } from '../../data/repository';
import type { ThinkingRecall } from '../RecallThinking';
import type { LocalMessage } from '../../domain/models';
import { completeOnboardingStep, PLATFORM_TUTORIAL_COURSE_ID } from '../../lib/onboarding';
import { errorMessage } from '../../lib/error-message';
import { requestCourseReply, type CourseReplyContext } from './request-course-reply';
import type { CourseConversation } from './useCourseConversation';
import { finishReply } from './conversation-messages';

export function useCourseChatSend({
  context,
  conversation,
  attachments,
  draft,
  setDraft,
  chatAvailable,
  unavailableMessage,
  attachedProblem,
  interactionLog,
  setNotice,
  setError,
  onWorkspaceChanged,
}: {
  context: CourseReplyContext;
  conversation: CourseConversation;
  attachments: ReturnType<typeof useChatAttachments>;
  draft: string;
  setDraft: (text: string) => void;
  chatAvailable: boolean;
  unavailableMessage: string;
  attachedProblem: ProblemChatAttachment | null;
  interactionLog: ReturnType<typeof useInteractionLog>;
  setNotice: (text: string) => void;
  setError: (text: string | null) => void;
  onWorkspaceChanged: () => Promise<void>;
}) {
  const { workspace, wordScope, activeScope } = context;
  const {
    selectedConversationId,
    selection,
    changeConversation,
    busyRef,
    setBusy,
    messages,
    setMessages,
  } = conversation;
  const {
    pending: pendingAttachments,
    images: pendingImages,
    files: pendingFiles,
    reset: resetAttachments,
    preparing: preparingAttachments,
  } = attachments;
  const [generation, setGeneration] = useState<{
    controller: AbortController;
    id: string;
    questionId: string;
  }>();
  const [stopped, setStopped] = useState<{ questionId: string; message: LocalMessage }>();
  const last = messages.at(-1);
  // Keep a partial answer visible only under its own question, outside saved/model history.
  const stoppedReply = stopped && last?.id === stopped.questionId ? stopped.message : undefined;
  const stopReply =
    generation && last?.id === generation.id
      ? () => {
          generation.controller.abort();
          setStopped({ questionId: generation.questionId, message: last });
        }
      : undefined;
  const [thinkingRecall, setThinkingRecall] = useState<ThinkingRecall | null>(null);
  /**
   * 每段对话最近一次发过的图片和文件（只在内存里，不落盘）。服务端每轮只看得到这一轮的附件，
   * 学生接着问“第 5 题呢”时 PDF 已经不在了；这里在之后几轮自动再带上。
   */
  const recentAttachmentsRef = useRef(
    new Map<string, { images: PendingChatImage[]; files: PendingChatFile[]; sentAt: number }>(),
  );
  const recentFiles = selectedConversationId
    ? recentAttachmentsRef.current.get(selectedConversationId)
    : undefined;
  // 下一次发送用的提问方式（快捷提问）；手动打字发送就是 ask。
  const problemMoveRef = useRef<ProblemCoachMove>('ask');

  async function send(event?: FormEvent, turn?: InteractionTurn) {
    let origin = selection.current;
    const current = () => selection.current === origin && activeScope.current === wordScope;
    if (
      origin.id !== selectedConversationId ||
      conversation.scopeReady === false ||
      conversation.historyError
    ) {
      event?.preventDefault();
      return;
    }
    const notify = (text: string) => {
      if (current()) setNotice(text);
    };
    event?.preventDefault();
    const images = turn ? (turn.answerImages ?? (turn.image ? [turn.image] : [])) : pendingImages;
    const attachedFiles = turn ? [] : pendingFiles;
    const interaction = turn?.practice ? undefined : interactionLog.read();
    const text =
      turn?.prompt ||
      draft.trim() ||
      (images.length
        ? '请看图片里的题目，帮我讲解。'
        : attachedFiles.length
          ? '帮我看看这个文件。'
          : '');
    if (!text || busyRef.current || preparingAttachments) return;
    if (!chatAvailable) {
      setError(unavailableMessage);
      return;
    }
    const problem =
      !turn && attachedProblem?.courseId === workspace.course.id ? attachedProblem : null;
    const problemMove = problemMoveRef.current;
    problemMoveRef.current = 'ask';
    setBusy(true);
    setStopped(undefined);
    setError(null);
    if (!turn) {
      setDraft('');
      resetAttachments();
    }
    if (workspace.course.id === PLATFORM_TUTORIAL_COURSE_ID) {
      completeOnboardingStep('ask');
    }
    const controller = new AbortController();
    const { signal } = controller;
    let userMessage: LocalMessage | null = null;
    let optimisticAssistantId: string | null = null;
    try {
      const repository = await getLocalRepository();
      let conversationId = selectedConversationId;
      if (!conversationId) {
        const conversation = await repository.createConversation(
          workspace.course.id,
          text.slice(0, 24),
        );
        conversationId = conversation.id;

        if (current()) {
          changeConversation(conversation.id, true);
          origin = selection.current;
        }
      }
      userMessage = await repository.appendMessage({
        conversationId,
        role: 'user',
        text,
        ...(images.length || attachedFiles.length || problem
          ? {
              metadata: {
                ...(problem
                  ? { problemCard: { id: problem.problemId, title: problem.title } }
                  : {}),
                ...(images.length
                  ? {
                      images: images.map(({ name, thumbnailDataUrl }) => ({
                        name,
                        thumbnailDataUrl,
                      })),
                    }
                  : {}),
                // 聊天历史只同步元数据，原件由工作空间独立同步。
                ...(attachedFiles.length
                  ? {
                      files: attachedFiles.map(({ name, kind, size, mimeType }) => ({
                        name,
                        kind,
                        size,
                        mimeType,
                      })),
                    }
                  : {}),
              },
            }
          : {}),
      });
      await saveSubmittedFiles(
        wordScope,
        conversationId,
        turn ? [] : pendingAttachments,
        turn?.answerImages ?? turn?.image,
      ).catch(() => notify('消息已保存，本机空间不足或无法写入临时文件。'));

      const push = (time: number) =>
        pushConversation(repository, {
          id: conversationId,
          courseId: workspace.course.id,
          notebookId: null,
          title:
            workspace.conversations.find((item) => item.id === conversationId)?.title ??
            text.slice(0, 24),
          createdAt: time,
          updatedAt: time,
        }).catch((cause) => console.warn('[chat-sync] push failed', cause));
      void push(userMessage.createdAt);
      const history = [
        ...messages.filter((m) => m.conversationId === conversationId),
        userMessage,
      ].slice(-12);
      const compact = compactHistory(messages, userMessage);
      // 这一轮没附东西时，沿用这段对话最近 6 条消息内发过的附件；这一轮有附件就换成新的。
      const recentAttachments = recentAttachmentsRef.current;
      if (turn?.image || turn?.answerImages?.length) recentAttachments.delete(conversationId);
      else if (images.length || attachedFiles.length) {
        recentAttachments.set(conversationId, {
          images,
          files: attachedFiles,
          sentAt: userMessage.createdAt,
        });
      }
      const carried = recentAttachments.get(conversationId);
      const carryOver =
        !turn &&
        !images.length &&
        !attachedFiles.length &&
        carried &&
        history.slice(-6).some((message) => message.createdAt <= carried.sentAt)
          ? carried
          : null;
      const requestImages = carryOver ? carryOver.images : images;
      const requestFiles = carryOver ? carryOver.files : attachedFiles;
      optimisticAssistantId = `stream-${crypto.randomUUID()}`;
      const optimisticAssistant: LocalMessage = {
        id: optimisticAssistantId,
        conversationId,
        role: 'assistant',
        text: '',
        createdAt: Date.now(),
      };

      if (current()) {
        setMessages((previous) => [...previous, userMessage!, optimisticAssistant]);
        setGeneration({ controller, id: optimisticAssistantId, questionId: userMessage.id });
      }
      await untilStopped(signal, onWorkspaceChanged());
      const result = await untilStopped(
        signal,
        requestCourseReply({
          signal,
          context,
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
          setThinkingRecall: (recall) => {
            if (current() && !signal.aborted) setThinkingRecall(recall);
          },
          onText: (text, append) => {
            if (!current() || signal.aborted) return;
            setMessages((previous) =>
              previous.map((message) =>
                message.id === optimisticAssistant.id
                  ? { ...message, text: append ? message.text + text : text }
                  : message,
              ),
            );
          },
        }),
      );
      setGeneration(undefined);
      signal.throwIfAborted();
      if (interactionLog.read() === interaction) interactionLog.clear();
      const assistantMessage = await repository.appendMessage({
        conversationId,
        role: 'assistant',
        text: result.text,
        metadata: result.metadata,
      });
      await savePractice(wordScope, conversationId, assistantMessage).catch(() =>
        notify('练习仍在聊天中，未能写入工作空间。'),
      );

      // A student may have left and reopened the same conversation during generation.
      // Only the final persisted reply can be reconciled with that fresh history.
      if (activeScope.current === wordScope && selection.current.id === conversationId)
        setMessages((previous) => finishReply(previous, optimisticAssistant.id, assistantMessage));
      if (workspace.course.id === PLATFORM_TUTORIAL_COURSE_ID)
        window.dispatchEvent(new Event('syntara:onboarding-question-sent'));
      if (problem && problemMove === 'solution') problem.onSolutionDelivered?.();

      void push(Date.now());
      await onWorkspaceChanged();
    } catch (cause) {
      setGeneration(undefined);
      if (!current()) return;
      if (!userMessage && !turn) {
        setDraft(draft);
        resetAttachments(pendingAttachments);
      }
      if (optimisticAssistantId) {
        setMessages((current) => current.filter((message) => message.id !== optimisticAssistantId));
      }
      if (!signal.aborted) setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return { send, stopReply, stoppedReply, problemMoveRef, thinkingRecall, recentFiles };
}
