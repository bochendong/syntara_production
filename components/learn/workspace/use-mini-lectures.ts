import { useCallback, useEffect, useRef, useState } from 'react';
import {
  generatedManifestToMiniLectureDeck,
  type MiniLectureDeck,
} from '@/features/learn-core/client-mini-lecture';
import {
  waitForMiniLectureJob,
  type MiniLectureJob,
} from '@/features/learn-core/client-mini-lecture-jobs';
import { useReportAiActivity } from '@/lib/ai-progress/use-ai-activity';
import type { ProviderId } from '@/lib/ai/providers';
import { toast } from '@/lib/notifications/client-toast';
import { useAiActivityStore } from '@/lib/store/ai-activity';
import { backendJson } from '@/lib/utils/backend-api';
import type { CourseSourceUploadRecord } from '@/lib/utils/course-source-upload-api';
import type { CourseRecord } from '@/lib/utils/database';
import {
  miniLectureDeckAssetsAreHydrated,
  saveMiniLectureDeckLocally,
} from '@/lib/utils/mini-lecture-storage';
import { miniLecturePromptForMessage } from './mini-lecture';
import type { ConversationState } from './use-conversation-state';

type MiniLecturesOptions = {
  conversation: Pick<
    ConversationState,
    | 'sending'
    | 'activeMessageStoreKeyRef'
    | 'localConversationReadyKey'
    | 'messages'
    | 'setMessages'
  >;
  sourceUploadingCourseId: string | null;
  courseSourceUploads: CourseSourceUploadRecord[];
  activeCourse: CourseRecord | null;
  providerId: ProviderId;
  modelId: string;
  localUserId: string;
  activeSessionId: string;
  activeCourseId: string | null;
  activeMessageStoreKey: string;
};

export function useMiniLectures({
  conversation,
  sourceUploadingCourseId,
  courseSourceUploads,
  activeCourse,
  providerId,
  modelId,
  localUserId,
  activeSessionId,
  activeCourseId,
  activeMessageStoreKey,
}: MiniLecturesOptions) {
  const { sending, activeMessageStoreKeyRef, localConversationReadyKey, messages, setMessages } =
    conversation;
  const [miniLectureOpen, setMiniLectureOpen] = useState(false);
  const [activeMiniLectureDeck, setActiveMiniLectureDeck] = useState<MiniLectureDeck | null>(null);
  const [generatingMiniLectureMessageId, setGeneratingMiniLectureMessageId] = useState<
    string | null
  >(null);

  const openMiniLectureDeck = useCallback((deck: MiniLectureDeck) => {
    setActiveMiniLectureDeck(deck);
    setMiniLectureOpen(true);
  }, []);
  const [miniLectureJobStates, setMiniLectureJobStates] = useState<Record<string, MiniLectureJob>>(
    {},
  );
  const miniLectureWaitsRef = useRef(new Map<string, AbortController>());
  const [recoveringMiniLectureIds, setRecoveringMiniLectureIds] = useState<Set<string>>(
    () => new Set(),
  );

  useReportAiActivity(
    sending ||
      Boolean(sourceUploadingCourseId) ||
      courseSourceUploads.some(
        (upload) => upload.ingestStatus === 'uploading' || upload.ingestStatus === 'processing',
      ) ||
      Boolean(generatingMiniLectureMessageId) ||
      recoveringMiniLectureIds.size > 0,
  );

  useEffect(
    () => () => {
      for (const controller of miniLectureWaitsRef.current.values()) controller.abort();
    },
    [],
  );

  const generateMiniLectureForMessage = useCallback(
    async (messageId: string) => {
      const messageStoreKey = activeMessageStoreKeyRef.current;
      if (!messageStoreKey || localConversationReadyKey !== messageStoreKey) {
        toast.info('会话仍在本地恢复，请稍后再操作。');
        return;
      }
      const message = messages.find((item) => item.id === messageId);
      if (!message) return;
      if (message.lectureDeck && miniLectureDeckAssetsAreHydrated(message.lectureDeck)) {
        openMiniLectureDeck(message.lectureDeck);
        return message.lectureDeck;
      }
      const messageIndex = messages.findIndex((item) => item.id === messageId);
      const prompt = miniLecturePromptForMessage({
        messages,
        messageIndex,
        course: activeCourse,
      });
      if (!prompt) return;
      const sourceMessage = messages
        .slice(0, messageIndex)
        .reverse()
        .find((item) => item.role === 'user');
      if (miniLectureWaitsRef.current.has(messageId)) return;
      const controller = new AbortController();
      miniLectureWaitsRef.current.set(messageId, controller);
      setMiniLectureJobStates((current) => ({
        ...current,
        [messageId]: { id: messageId, status: 'queued' },
      }));
      setGeneratingMiniLectureMessageId(messageId);
      try {
        const restoredJobs = message.lectureDeck
          ? await backendJson<{ jobs: MiniLectureJob[] }>(
              `/api/learn/mini-lectures?keys=${encodeURIComponent(`learn-${messageId}`)}`,
              { signal: controller.signal },
            )
          : null;
        const restored = restoredJobs?.jobs.find((job) => job.status !== 'failed');
        const response = restored
          ? { job: restored }
          : await backendJson<{
              ok: true;
              job: MiniLectureJob;
            }>('/api/learn/mini-lectures', {
              method: 'POST',
              signal: controller.signal,
              headers: {
                'Content-Type': 'application/json',
                ...(providerId === 'openai' && modelId ? { 'x-model': `openai:${modelId}` } : {}),
              },
              body: JSON.stringify({
                course: activeCourse
                  ? {
                      id: activeCourse.id,
                      name: activeCourse.name,
                      courseCode: activeCourse.courseCode || undefined,
                      purpose: activeCourse.purpose,
                    }
                  : prompt.courseName,
                message: {
                  id: sourceMessage?.id || messageId,
                  text: prompt.question,
                },
                answer: {
                  id: messageId,
                  title: prompt.title,
                  text: prompt.answer,
                },
                pageCount: prompt.answer.length > 520 ? 2 : 1,
                language: activeCourse?.language === 'en-US' ? 'en-US' : 'zh-CN',
                ttsVoice: 'marin',
                idempotencyKey: `learn-${messageId}`,
              }),
              timeoutMs: 30_000,
            });
        useAiActivityStore.getState().miniLecture(response.job.id, localUserId, true);
        const completed = await waitForMiniLectureJob(response.job.id, controller.signal, (job) => {
          useAiActivityStore
            .getState()
            .miniLecture(job.id, localUserId, job.status === 'queued' || job.status === 'running');
          if (!controller.signal.aborted)
            setMiniLectureJobStates((current) => ({ ...current, [messageId]: job }));
        });
        const deck = generatedManifestToMiniLectureDeck(completed.manifest, completed.prompt);
        await saveMiniLectureDeckLocally({
          context: {
            ownerId: localUserId,
            courseId: activeCourse?.id || 'unknown-course',
            sessionId: activeSessionId,
            messageId,
          },
          deck,
        });
        if (activeMessageStoreKeyRef.current !== messageStoreKey) return deck;
        setMessages((current) =>
          current.map((item) =>
            item.id === messageId
              ? {
                  ...item,
                  lectureDeck: deck,
                }
              : item,
          ),
        );
        setActiveMiniLectureDeck(deck);
        setMiniLectureOpen(true);
        return deck;
      } catch (error) {
        if (controller.signal.aborted) return;
        toast.error(error instanceof Error ? error.message : '图片课堂讲解生成失败，请重试。');
      } finally {
        miniLectureWaitsRef.current.delete(messageId);
        setGeneratingMiniLectureMessageId((current) => (current === messageId ? null : current));
      }
    },
    [
      activeCourse,
      activeSessionId,
      localConversationReadyKey,
      localUserId,
      messages,
      modelId,
      openMiniLectureDeck,
      providerId,
      setMessages,
      activeMessageStoreKeyRef,
    ],
  );

  const miniLectureRecoveryKeys = messages
    .filter(
      (message) =>
        message.role === 'assistant' && !miniLectureDeckAssetsAreHydrated(message.lectureDeck),
    )
    .slice(-40)
    .map((message) => `learn-${message.id}`)
    .join(',');

  useEffect(() => {
    if (
      !miniLectureRecoveryKeys ||
      !activeCourseId ||
      localConversationReadyKey !== activeMessageStoreKey
    )
      return;
    const controller = new AbortController();
    const storeKey = activeMessageStoreKey;
    void (async () => {
      const result = await backendJson<{ jobs: Array<MiniLectureJob & { key: string }> }>(
        `/api/learn/mini-lectures?keys=${encodeURIComponent(miniLectureRecoveryKeys)}`,
        { signal: controller.signal },
      );
      const failedIds = new Set(
        result.jobs
          .filter((job) => job.status === 'failed')
          .map((job) => job.key.slice('learn-'.length)),
      );
      if (!controller.signal.aborted && activeMessageStoreKeyRef.current === storeKey) {
        setRecoveringMiniLectureIds(
          new Set(
            result.jobs
              .filter((job) => job.status !== 'failed')
              .map((job) => job.key.slice('learn-'.length)),
          ),
        );
        if (failedIds.size)
          setMessages((current) =>
            current.map((message) =>
              failedIds.has(message.id)
                ? {
                    ...message,
                    learningActions: message.learningActions?.map((action) =>
                      action.kind === 'classroom.propose_temporary_explanation' &&
                      action.status === 'confirmed'
                        ? { ...action, status: 'failed' as const }
                        : action,
                    ),
                  }
                : message,
            ),
          );
      }
      await Promise.allSettled(
        result.jobs
          .filter((job) => job.status !== 'failed')
          .map(async (job) => {
            const messageId = job.key.slice('learn-'.length);
            try {
              const completed = await waitForMiniLectureJob(
                job.id,
                controller.signal,
                (snapshot) => {
                  useAiActivityStore
                    .getState()
                    .miniLecture(
                      snapshot.id,
                      localUserId,
                      snapshot.status === 'queued' || snapshot.status === 'running',
                    );
                  if (!controller.signal.aborted)
                    setMiniLectureJobStates((current) => ({ ...current, [messageId]: snapshot }));
                },
              );
              const deck = generatedManifestToMiniLectureDeck(completed.manifest, completed.prompt);
              await saveMiniLectureDeckLocally({
                context: {
                  ownerId: localUserId,
                  courseId: activeCourseId,
                  sessionId: activeSessionId,
                  messageId,
                },
                deck,
              });
              if (controller.signal.aborted || activeMessageStoreKeyRef.current !== storeKey)
                return;
              setRecoveringMiniLectureIds((current) => {
                const next = new Set(current);
                next.delete(messageId);
                return next;
              });
              setMessages((current) =>
                current.map((message) =>
                  message.id === messageId
                    ? {
                        ...message,
                        lecturePrompt: completed.prompt,
                        lectureDeck: deck,
                        learningActions: message.learningActions?.map((action) =>
                          action.kind === 'classroom.propose_temporary_explanation' &&
                          action.status === 'confirmed'
                            ? { ...action, status: 'completed' as const }
                            : action,
                        ),
                      }
                    : message,
                ),
              );
            } catch (error) {
              if (
                !controller.signal.aborted &&
                activeMessageStoreKeyRef.current === storeKey &&
                error instanceof Error &&
                error.name === 'MiniLectureJobFailed'
              ) {
                setMessages((current) =>
                  current.map((message) =>
                    message.id === messageId
                      ? {
                          ...message,
                          learningActions: message.learningActions?.map((action) =>
                            action.kind === 'classroom.propose_temporary_explanation' &&
                            action.status === 'confirmed'
                              ? { ...action, status: 'failed' as const }
                              : action,
                          ),
                        }
                      : message,
                  ),
                );
              }
            } finally {
              if (!controller.signal.aborted && activeMessageStoreKeyRef.current === storeKey)
                setRecoveringMiniLectureIds((current) => {
                  const next = new Set(current);
                  next.delete(messageId);
                  return next;
                });
            }
          }),
      );
    })().catch((error) => {
      if (!controller.signal.aborted)
        console.warn(
          '[mini-lecture] recovery unavailable',
          error instanceof Error ? error.message : error,
        );
    });
    return () => controller.abort();
  }, [
    miniLectureRecoveryKeys,
    activeCourseId,
    activeSessionId,
    activeMessageStoreKey,
    localConversationReadyKey,
    localUserId,
    setMessages,
    activeMessageStoreKeyRef,
  ]);
  return {
    generateMiniLectureForMessage,
    miniLectureJobStates,
    generatingMiniLectureMessageId,
    recoveringMiniLectureIds,
    openMiniLectureDeck,
    activeMiniLectureDeck,
    miniLectureOpen,
    setMiniLectureOpen,
  };
}
