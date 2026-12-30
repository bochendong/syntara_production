import type { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type SetStateAction,
  type Dispatch,
} from 'react';
import {
  readLearnSessionComposerDraft,
  writeLearnSessionComposerDraft,
} from '@/features/learn-conversations/client/local-session-cache';
import { ONBOARDING_PREFILL_EVENT } from '@/lib/onboarding/spotlight';
import {
  MAX_LEARN_CHAT_ATTACHMENTS,
  MAX_LEARN_CHAT_DOCUMENT_BYTES,
  prepareLearnChatAttachment,
} from './chat-attachments';
import type { LearnImageAttachment } from './chat-types';

type ChatComposerOptions = {
  searchParams: ReturnType<typeof useSearchParams>;
  activeCourseId: string | null;
  localUserId: string;
  activeSessionId: string;
  activeMessageStoreKey: string;
  isTeacherCourseChat: boolean;
  setError: Dispatch<SetStateAction<string | null>>;
};

export function useChatComposer({
  searchParams,
  activeCourseId,
  localUserId,
  activeSessionId,
  activeMessageStoreKey,
  isTeacherCourseChat,
  setError,
}: ChatComposerOptions) {
  const teacherContextStudentId = searchParams.get('studentId')?.trim() || '';
  const teacherContextProblemId = searchParams.get('problemId')?.trim() || '';
  const teacherContextRange = searchParams.get('range')?.trim() || '';
  const draftTextareaRef = useRef<HTMLTextAreaElement>(null);
  const composerSessionKeyRef = useRef<{
    key: string;
    userId: string;
    courseId: string;
    sessionId: string;
  } | null>(null);
  const composerDraftRef = useRef('');
  const appliedTeacherContextRef = useRef('');
  const composerAttachmentsRef = useRef<LearnImageAttachment[]>([]);
  const composerAttachmentsBySessionRef = useRef(new Map<string, LearnImageAttachment[]>());
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<LearnImageAttachment[]>([]);

  const updateComposerDraft = useCallback(
    (value: string) => {
      setDraft(value);
      composerDraftRef.current = value;
      if (activeCourseId) {
        writeLearnSessionComposerDraft(localUserId, activeCourseId, activeSessionId, value);
      }
    },
    [activeCourseId, activeSessionId, localUserId],
  );

  useEffect(() => {
    // 新手引导圈住输入框时，帮用户先填好一句；用户自己写了就不动。
    const onPrefill = (event: Event) => {
      const text = (event as CustomEvent<{ text?: string }>).detail?.text;
      if (!text || composerDraftRef.current.trim()) return;
      updateComposerDraft(text);
      draftTextareaRef.current?.focus();
    };
    window.addEventListener(ONBOARDING_PREFILL_EVENT, onPrefill);
    return () => window.removeEventListener(ONBOARDING_PREFILL_EVENT, onPrefill);
  }, [updateComposerDraft]);

  const updateComposerAttachments = useCallback(
    (
      action:
        | LearnImageAttachment[]
        | ((current: LearnImageAttachment[]) => LearnImageAttachment[]),
    ) => {
      setAttachments((current) => {
        const next = typeof action === 'function' ? action(current) : action;
        composerAttachmentsRef.current = next;
        if (activeMessageStoreKey) {
          composerAttachmentsBySessionRef.current.set(activeMessageStoreKey, next);
        }
        return next;
      });
    },
    [activeMessageStoreKey],
  );

  useEffect(() => {
    const previous = composerSessionKeyRef.current;
    if (previous?.key === activeMessageStoreKey) return;

    if (previous) {
      writeLearnSessionComposerDraft(
        previous.userId,
        previous.courseId,
        previous.sessionId,
        composerDraftRef.current,
      );
      composerAttachmentsBySessionRef.current.set(previous.key, composerAttachmentsRef.current);
    }

    if (!activeCourseId || !activeMessageStoreKey) {
      composerSessionKeyRef.current = null;
      composerDraftRef.current = '';
      composerAttachmentsRef.current = [];
      setDraft('');
      setAttachments([]);
      return;
    }

    const nextDraft = readLearnSessionComposerDraft(localUserId, activeCourseId, activeSessionId);
    const nextAttachments =
      composerAttachmentsBySessionRef.current.get(activeMessageStoreKey) ?? [];
    composerSessionKeyRef.current = {
      key: activeMessageStoreKey,
      userId: localUserId,
      courseId: activeCourseId,
      sessionId: activeSessionId,
    };
    composerDraftRef.current = nextDraft;
    composerAttachmentsRef.current = nextAttachments;
    setDraft(nextDraft);
    setAttachments(nextAttachments);
  }, [activeCourseId, activeMessageStoreKey, activeSessionId, localUserId]);

  useEffect(() => {
    if (!isTeacherCourseChat || !activeMessageStoreKey || !teacherContextRange) return;
    const contextKey = [
      activeMessageStoreKey,
      teacherContextStudentId,
      teacherContextProblemId,
      teacherContextRange,
    ].join(':');
    if (appliedTeacherContextRef.current === contextKey || composerDraftRef.current.trim()) return;
    const rangeLabel =
      teacherContextRange === '30d'
        ? '最近 30 天'
        : teacherContextRange === 'term'
          ? '本学期'
          : teacherContextRange === 'all'
            ? '全部时间'
            : '最近 7 天';
    const contextPrompt = teacherContextStudentId
      ? `请分析本课程学生 ID ${teacherContextStudentId} 在${rangeLabel}的做题情况、平均有效做题时间、薄弱知识点和遇到问题的证据。`
      : teacherContextProblemId
        ? `请分析本课程题目 ID ${teacherContextProblemId} 在${rangeLabel}的作答困难、受影响学生、平均有效用时和论坛提问。`
        : `请分析本班在${rangeLabel}的整体做题情况、困难题排行和薄弱知识点。`;
    appliedTeacherContextRef.current = contextKey;
    updateComposerDraft(contextPrompt);
  }, [
    activeMessageStoreKey,
    isTeacherCourseChat,
    teacherContextProblemId,
    teacherContextRange,
    teacherContextStudentId,
    updateComposerDraft,
  ]);

  useEffect(() => {
    const textarea = draftTextareaRef.current;
    if (!textarea) return;

    textarea.style.height = '24px';
    textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 24), 128)}px`;
  }, [draft]);

  const handleChatAttachmentFiles = useCallback(
    async (fileList: FileList | File[] | null) => {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      const remainingSlots = Math.max(0, MAX_LEARN_CHAT_ATTACHMENTS - attachments.length);
      if (remainingSlots <= 0) {
        setError(`一次最多添加 ${MAX_LEARN_CHAT_ATTACHMENTS} 个聊天附件。`);
        return;
      }
      const prepared: LearnImageAttachment[] = [];
      let firstError: string | null = null;
      let remainingBytes = Math.max(
        0,
        MAX_LEARN_CHAT_DOCUMENT_BYTES - attachments.reduce((total, item) => total + item.size, 0),
      );
      for (const file of files.slice(0, remainingSlots)) {
        try {
          if (file.size > remainingBytes) {
            throw new Error('单次提问的全部附件合计不能超过 50 MB。');
          }
          prepared.push(await prepareLearnChatAttachment(file));
          remainingBytes -= file.size;
        } catch (error) {
          firstError ||= error instanceof Error ? error.message : `${file.name} 添加失败`;
        }
      }
      if (prepared.length) {
        updateComposerAttachments((current) =>
          [...current, ...prepared].slice(0, MAX_LEARN_CHAT_ATTACHMENTS),
        );
      }
      if (!firstError && files.length > remainingSlots) {
        firstError = `一次最多添加 ${MAX_LEARN_CHAT_ATTACHMENTS} 个聊天附件，已保留前 ${remainingSlots} 个。`;
      }
      setError(firstError);
    },
    [attachments, updateComposerAttachments, setError],
  );

  const removeAttachment = useCallback(
    (id: string) => {
      updateComposerAttachments((current) => current.filter((attachment) => attachment.id !== id));
    },
    [updateComposerAttachments],
  );
  return {
    composerAttachmentsBySessionRef,
    draft,
    attachments,
    updateComposerDraft,
    updateComposerAttachments,
    draftTextareaRef,
    handleChatAttachmentFiles,
    removeAttachment,
  };
}

export type ChatComposer = ReturnType<typeof useChatComposer>;
