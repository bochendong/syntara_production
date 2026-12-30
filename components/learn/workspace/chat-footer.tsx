import type { RefObject, Dispatch, SetStateAction } from 'react';
import { FileText, Plus, RefreshCw, SendHorizontal, Square, X } from 'lucide-react';
import {
  ProblemChatCard,
  type AttachedChatProblem,
} from '@/components/problem-bank/problem-agent-coach';
import { Button } from '@/components/ui/button';
import { composerInputShellClassName } from '@/components/ui/composer-input-shell';
import { Textarea } from '@/components/ui/textarea';
import { COURSE_SOURCE_ACCEPT } from '@/lib/uploads/course-source-policy';
import { cn } from '@/lib/utils';
import type { CourseRecord } from '@/lib/utils/database';
import { learnChatAttachmentTypeLabel } from './chat-attachments';
import type { ChatComposer } from './use-chat-composer';
import type { ConversationState } from './use-conversation-state';
import type { useSendMessage } from './use-send-message';

type ChatFooterProps = {
  activeCourseId: string | null;
  conversation: Pick<
    ConversationState,
    'sending' | 'conversationInteractive' | 'messages' | 'retryTurn'
  >;
  imageInputRef: RefObject<HTMLInputElement | null>;
  composer: Pick<
    ChatComposer,
    | 'draft'
    | 'attachments'
    | 'updateComposerDraft'
    | 'draftTextareaRef'
    | 'handleChatAttachmentFiles'
    | 'removeAttachment'
  >;
  canUploadCourseContentFromChat: boolean;
  sourceDocumentInputRef: RefObject<HTMLInputElement | null>;
  handleLearnUploadFiles: (fileList: FileList | null) => Promise<void>;
  attachedProblem: AttachedChatProblem | null;
  activeCourse: CourseRecord | null;
  problemCarryFloorRef: RefObject<string | null>;
  setAttachedProblem: Dispatch<SetStateAction<AttachedChatProblem | null>>;
  conversationFallbackActive: boolean;
  isTeacherCourseChat: boolean;
  chat: Pick<ReturnType<typeof useSendMessage>, 'sendMessage' | 'stopSending'>;
  sourceUploading: boolean;
  selectedKnownNoVision: boolean;
  error: string | null;
};

export function ChatFooter({
  activeCourseId,
  conversation,
  imageInputRef,
  composer,
  canUploadCourseContentFromChat,
  sourceDocumentInputRef,
  handleLearnUploadFiles,
  attachedProblem,
  activeCourse,
  problemCarryFloorRef,
  setAttachedProblem,
  conversationFallbackActive,
  isTeacherCourseChat,
  chat,
  sourceUploading,
  selectedKnownNoVision,
  error,
}: ChatFooterProps) {
  const { sending, conversationInteractive, messages, retryTurn } = conversation;
  const {
    draft,
    attachments,
    updateComposerDraft,
    draftTextareaRef,
    handleChatAttachmentFiles,
    removeAttachment,
  } = composer;
  const { sendMessage, stopSending } = chat;

  return (
    <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-white/55 via-white/20 to-transparent px-6 pb-4 pt-10 dark:from-slate-950/55 dark:via-slate-950/20">
      <div className="pointer-events-auto w-full">
        <div
          data-onboarding="composer"
          data-onboarding-course={activeCourseId ?? undefined}
          data-onboarding-busy={sending || undefined}
          className={cn(
            composerInputShellClassName,
            'rounded-[24px] border-slate-200/90 bg-white/95 px-2.5 py-2 shadow-[0_12px_36px_rgba(15,23,42,0.08)] focus-within:border-slate-300 focus-within:shadow-[0_16px_44px_rgba(15,23,42,0.12)] dark:border-white/12 dark:bg-slate-900/95',
          )}
        >
          <input
            ref={imageInputRef}
            type="file"
            accept={COURSE_SOURCE_ACCEPT}
            multiple
            className="hidden"
            onChange={(event) => {
              void handleChatAttachmentFiles(event.currentTarget.files);
              event.currentTarget.value = '';
            }}
          />
          {canUploadCourseContentFromChat ? (
            <input
              ref={sourceDocumentInputRef}
              type="file"
              accept={COURSE_SOURCE_ACCEPT}
              multiple
              className="hidden"
              onChange={(event) => {
                void handleLearnUploadFiles(event.currentTarget.files);
                event.currentTarget.value = '';
              }}
            />
          ) : null}
          {attachedProblem && attachedProblem.courseId === activeCourse?.id ? (
            <div className="mb-2 flex px-1">
              <ProblemChatCard
                title={attachedProblem.title}
                key={attachedProblem.problemId}
                courseId={attachedProblem.courseId}
                problemId={attachedProblem.problemId}
                onRemove={() => {
                  problemCarryFloorRef.current = messages.at(-1)?.id ?? null;
                  setAttachedProblem(null);
                }}
              />
            </div>
          ) : null}
          {attachments.length > 0 ? (
            <div className="mb-2 flex gap-2 overflow-x-auto px-1 pb-2">
              {attachments.map((attachment) => (
                <div
                  key={attachment.id}
                  className="group relative flex h-[74px] min-w-[240px] basis-[calc(50%-0.25rem)] items-center gap-3 rounded-[18px] border border-slate-200 bg-white px-3.5 pr-10 shadow-[0_3px_12px_rgba(15,23,42,0.035)] dark:border-white/10 dark:bg-white/5"
                >
                  {attachment.mimeType.startsWith('image/') && attachment.objectUrl ? (
                    <img
                      src={attachment.objectUrl}
                      alt={attachment.name}
                      className="size-11 shrink-0 rounded-[10px] border border-slate-200 object-cover dark:border-white/10"
                    />
                  ) : (
                    <span
                      className={cn(
                        'grid size-11 shrink-0 place-items-center rounded-[11px] bg-slate-50 dark:bg-white/5',
                        attachment.mimeType === 'application/pdf'
                          ? 'text-rose-500'
                          : 'text-slate-500 dark:text-slate-300',
                      )}
                    >
                      <FileText className="size-6" strokeWidth={1.8} />
                    </span>
                  )}
                  <span className="min-w-0 text-left">
                    <span className="block truncate text-sm font-semibold text-slate-950 dark:text-white">
                      {attachment.name}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
                      {learnChatAttachmentTypeLabel(attachment)} · 仅本次聊天
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(attachment.id)}
                    className="absolute right-2 top-2 grid size-6 place-items-center rounded-full text-slate-400 opacity-80 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/10 dark:hover:text-white"
                    title="移除附件"
                    aria-label={`移除附件 ${attachment.name}`}
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <div className="flex min-h-10 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => imageInputRef.current?.click()}
              disabled={!conversationInteractive}
              title="添加到本次聊天"
              aria-label="添加到本次聊天"
              className="relative size-9 shrink-0 rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-950 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <Plus className="size-4" />
            </Button>
            <Textarea
              ref={draftTextareaRef}
              rows={1}
              value={draft}
              onChange={(event) => updateComposerDraft(event.target.value)}
              disabled={!conversationInteractive}
              placeholder={
                conversationFallbackActive
                  ? '云端同步暂时异常，恢复后会自动同步…'
                  : !conversationInteractive
                    ? '正在加载课程会话…'
                    : activeCourse
                      ? isTeacherCourseChat
                        ? `询问 ${activeCourse.courseCode || activeCourse.name} 的课程资料`
                        : `问 ${activeCourse.courseCode || activeCourse.name} 一个问题`
                      : '添加课程后开始提问'
              }
              className="max-h-32 min-h-9 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-0 py-1.5 text-sm leading-6 shadow-none [field-sizing:fixed] focus-visible:ring-0"
            />
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                size="icon"
                onClick={sending ? stopSending : () => void sendMessage()}
                disabled={
                  sending
                    ? false
                    : (!draft.trim() && attachments.length === 0) ||
                      !activeCourse ||
                      !conversationInteractive ||
                      sourceUploading ||
                      (attachments.some((attachment) => attachment.mimeType.startsWith('image/')) &&
                        selectedKnownNoVision)
                }
                className={cn(
                  'size-9 rounded-full text-white shadow-[0_10px_22px_rgba(15,23,42,0.18)] disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none dark:disabled:bg-white/10 dark:disabled:text-white/35',
                  sending
                    ? 'bg-rose-600 hover:bg-rose-500 dark:bg-rose-500 dark:text-white dark:hover:bg-rose-400'
                    : 'bg-slate-950 hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200',
                )}
                aria-label={sending ? '停止生成' : '发送'}
                title={sending ? '停止生成' : '发送'}
              >
                {sending ? (
                  <Square className="size-3.5 fill-current" />
                ) : (
                  <SendHorizontal className="size-4" />
                )}
              </Button>
            </div>
          </div>
          {conversationFallbackActive ? (
            <p
              role="status"
              aria-live="polite"
              className="mt-2 px-1 text-[11px] leading-5 text-amber-700 dark:text-amber-200"
            >
              云端会话同步暂时异常；系统会自动重试，也可以点击页头立即重试。
            </p>
          ) : null}
          {attachments.some((attachment) => attachment.mimeType.startsWith('image/')) &&
          selectedKnownNoVision ? (
            <p className="mt-2 px-1 text-xs text-destructive">当前模型不支持图片</p>
          ) : null}
        </div>
        {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
        {retryTurn && !sending ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void sendMessage(retryTurn.text, retryTurn.attachments)}
            className="mt-1.5 h-8 gap-1.5 rounded-full px-3 text-xs text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
          >
            <RefreshCw className="size-3.5" />
            重新发送上一条
          </Button>
        ) : null}
      </div>
    </footer>
  );
}
