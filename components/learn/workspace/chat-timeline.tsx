import type { RefObject, Dispatch, SetStateAction } from 'react';
import { ChevronUp, Copy, FileText, Loader2, MessageSquarePlus, Trash2 } from 'lucide-react';
import { MessageResponse } from '@/components/ai-elements/message';
import { ChatContextCompressionNotice } from '@/components/learn/chat-context-compression-notice';
import { ProblemChatCard } from '@/components/problem-bank/problem-agent-coach';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { visibleLearningActionsForArtifacts } from '@/features/learn-core/client-artifacts';
import { cn } from '@/lib/utils';
import type { CourseRecord } from '@/lib/utils/database';
import type { StageListItem } from '@/lib/utils/stage-storage';
import { LearnArtifactCards, LearnPublicTraceCard } from './artifact-cards';
import { learnChatAttachmentTypeLabel } from './chat-attachments';
import { normalizeAssistantMarkdown } from './chat-response';
import { shouldDisplayPublicTrace } from './conversation';
import type { ResourceLoadState } from './course-resources';
import { LearnLearningActionCards } from './learning-action-cards';
import { MiniLectureInviteCard, miniLecturePromptForMessage } from './mini-lecture';
import { PlanActionCard, ProgressConfirmationCard } from './plan-cards';
import {
  isProblemSelectionPlan,
  repairStalePracticeSelectionMessageText,
  selectedPracticeIntro,
} from './practice-plans';
import type { ChatComposer } from './use-chat-composer';
import type { ConversationState } from './use-conversation-state';
import type { useCourseProgress } from './use-course-progress';
import type { useLearningActions } from './use-learning-actions';
import type { useMiniLectures } from './use-mini-lectures';
import type { Practice } from './use-practice';
import type { useSendMessage } from './use-send-message';
import type { SessionNavigation } from './use-session-navigation';
import type { Syllabus } from './use-syllabus';
import { CourseAvatar } from './workspace-rail';
import { courseMarkdownClassName } from './workspace-styles';

type ChatTimelineProps = {
  conversationScrollContainerRef: RefObject<HTMLDivElement | null>;
  handleConversationScroll: () => void;
  conversation: Pick<
    ConversationState,
    | 'visibleMessages'
    | 'sending'
    | 'conversationInteractive'
    | 'messages'
    | 'remoteConversationMessagePage'
    | 'remoteConversationSummary'
  >;
  navigation: Pick<
    SessionNavigation,
    'loadOlderLearnMessages' | 'copyLearnMessage' | 'deleteLearnMessage'
  >;
  activeCourse: CourseRecord | null;
  isTeacherCourseChat: boolean;
  activeQuickPrompts: string[];
  setCreateCourseOpen: Dispatch<SetStateAction<boolean>>;
  composer: Pick<ChatComposer, 'updateComposerDraft' | 'draftTextareaRef'>;
  problemsLoadState: ResourceLoadState;
  practice: Pick<Practice, 'practiceSessionSummaryByPlanId'>;
  progress: Pick<
    ReturnType<typeof useCourseProgress>,
    | 'startPlan'
    | 'updateMessageProgressProposal'
    | 'confirmMessageProgressProposal'
    | 'dismissMessageProgressProposal'
  >;
  syllabus: Pick<Syllabus, 'isResearchCourse'>;
  learningActions: Pick<
    ReturnType<typeof useLearningActions>,
    | 'handleLearningActionConfirm'
    | 'handleLearningActionCancel'
    | 'markLearningActionStatus'
    | 'actionResult'
  >;
  notebooks: StageListItem[];
  miniLectures: Pick<
    ReturnType<typeof useMiniLectures>,
    | 'generateMiniLectureForMessage'
    | 'miniLectureJobStates'
    | 'generatingMiniLectureMessageId'
    | 'recoveringMiniLectureIds'
    | 'openMiniLectureDeck'
  >;
  chat: Pick<ReturnType<typeof useSendMessage>, 'sendMessage'>;
  sourceUploading: boolean;
};

export function ChatTimeline({
  conversationScrollContainerRef,
  handleConversationScroll,
  conversation,
  navigation,
  activeCourse,
  isTeacherCourseChat,
  activeQuickPrompts,
  setCreateCourseOpen,
  composer,
  problemsLoadState,
  practice,
  progress,
  syllabus,
  learningActions,
  notebooks,
  miniLectures,
  chat,
  sourceUploading,
}: ChatTimelineProps) {
  const {
    visibleMessages,
    sending,
    conversationInteractive,
    messages,
    remoteConversationMessagePage,
    remoteConversationSummary,
  } = conversation;
  const { loadOlderLearnMessages, copyLearnMessage, deleteLearnMessage } = navigation;
  const { updateComposerDraft, draftTextareaRef } = composer;
  const { practiceSessionSummaryByPlanId } = practice;
  const {
    startPlan,
    updateMessageProgressProposal,
    confirmMessageProgressProposal,
    dismissMessageProgressProposal,
  } = progress;
  const { isResearchCourse } = syllabus;
  const {
    handleLearningActionConfirm,
    handleLearningActionCancel,
    markLearningActionStatus,
    actionResult,
  } = learningActions;
  const {
    generateMiniLectureForMessage,
    miniLectureJobStates,
    generatingMiniLectureMessageId,
    recoveringMiniLectureIds,
    openMiniLectureDeck,
  } = miniLectures;
  const { sendMessage } = chat;

  return (
    <div
      ref={conversationScrollContainerRef}
      onScroll={handleConversationScroll}
      className="min-h-0 flex-1 overflow-y-auto bg-white/62 px-6 py-5 pb-32 dark:bg-slate-950/62"
    >
      <div className="flex min-h-full w-full flex-col gap-4">
        {remoteConversationMessagePage?.hasMore || remoteConversationMessagePage?.error ? (
          <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadOlderLearnMessages()}
              disabled={remoteConversationMessagePage.loading}
              className="h-8 rounded-full px-3 text-xs"
            >
              {remoteConversationMessagePage.loading ? (
                <Loader2
                  className="size-3.5 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <ChevronUp className="size-3.5" aria-hidden="true" />
              )}
              {remoteConversationMessagePage.loading
                ? '正在加载更早消息…'
                : remoteConversationMessagePage.error
                  ? '重试加载更早消息'
                  : '加载更早消息'}
            </Button>
            {remoteConversationMessagePage.error ? (
              <p
                className="text-center text-[11px] text-amber-700 dark:text-amber-200"
                role="status"
              >
                {remoteConversationMessagePage.error}
              </p>
            ) : null}
          </div>
        ) : null}
        {remoteConversationSummary?.text.trim() ? (
          <section
            className="mx-auto w-full max-w-3xl rounded-[12px] border border-slate-200/80 bg-slate-50/80 px-4 py-3 text-xs leading-5 text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300"
            aria-label="较早对话摘要"
          >
            <p className="font-semibold text-slate-800 dark:text-slate-100">较早对话摘要</p>
            <p className="mt-1 whitespace-pre-wrap">{remoteConversationSummary.text}</p>
          </section>
        ) : null}
        {visibleMessages.length === 0 && !sending ? (
          <div className="learn-empty-ambient relative isolate flex min-h-[420px] flex-1 items-center justify-center overflow-hidden">
            <span className="learn-empty-spotlight learn-empty-spotlight-main" aria-hidden />
            <span className="learn-empty-spotlight learn-empty-spotlight-accent" aria-hidden />
            <div
              className="learn-empty-center relative z-10 flex max-w-2xl flex-col items-center gap-4 px-3 text-center"
              style={{
                background: 'transparent',
                borderColor: 'transparent',
                boxShadow: 'none',
                backdropFilter: 'none',
              }}
            >
              <div className="learn-empty-avatar relative">
                {activeCourse ? (
                  <CourseAvatar course={activeCourse} className="size-14 rounded-[18px]" />
                ) : (
                  <div className="grid size-14 place-items-center rounded-[18px] bg-sky-50 text-sky-700 ring-1 ring-sky-100 dark:bg-sky-400/10 dark:text-sky-100 dark:ring-sky-300/15">
                    <MessageSquarePlus className="size-6" strokeWidth={1.8} />
                  </div>
                )}
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  {activeCourse?.courseCode ||
                    (activeCourse
                      ? isTeacherCourseChat
                        ? 'Teacher assistant'
                        : 'Student assistant'
                      : 'General chat')}
                </p>
                <p className="mt-1 text-lg font-semibold tracking-normal text-slate-950 dark:text-slate-50">
                  {!activeCourse
                    ? '添加课程后开始聊天'
                    : isTeacherCourseChat
                      ? '想核对哪份课程资料？'
                      : '想查哪一本课程笔记？'}
                </p>
                <p className="mt-1 text-sm leading-6 text-slate-500 dark:text-slate-400">
                  {!activeCourse
                    ? '添加课程后，我会把聊天、复习、题库和记忆都绑定到对应课程。'
                    : isTeacherCourseChat
                      ? '回答前会先核对笔记本正文与 Hard Rule，不读取题库，也不会改写学生学习状态。'
                      : '回答前会核对已开放的笔记本与 Hard Rule；不加载题库，也不记录薄弱点。日历变更会先请你确认。'}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2" aria-label="快捷入口">
                {(activeCourse ? activeQuickPrompts : ['添加一门课程']).map((prompt) => (
                  <Button
                    key={prompt}
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (prompt === '添加一门课程') {
                        setCreateCourseOpen(true);
                        return;
                      }
                      updateComposerDraft(prompt);
                      window.requestAnimationFrame(() => draftTextareaRef.current?.focus());
                    }}
                    className="h-8 rounded-full border-slate-200/80 bg-white/76 px-3 text-xs shadow-sm backdrop-blur-sm hover:bg-white dark:border-white/10 dark:bg-white/8 dark:hover:bg-white/12"
                  >
                    {prompt}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
        {visibleMessages.map((message, messageIndex) => {
          const displayText =
            message.role === 'assistant' && message.plan && isProblemSelectionPlan(message.plan)
              ? selectedPracticeIntro(message.plan)
              : repairStalePracticeSelectionMessageText(message.text);
          const miniLecturePrompt = miniLecturePromptForMessage({
            messages: visibleMessages,
            messageIndex,
            course: activeCourse,
          });

          return (
            <ContextMenu key={message.id}>
              <ContextMenuTrigger asChild>
                <div
                  className={cn(
                    message.role === 'user'
                      ? 'ml-auto max-w-[82%] rounded-[15px_6px_15px_15px] bg-[#4d4a43] px-3 py-2.5 text-[12px] leading-[1.65] text-[#f8f5ee] shadow-[0_7px_20px_rgba(70,61,48,0.05)] dark:bg-slate-100 dark:text-slate-950'
                      : 'flex w-full items-start gap-[9px]',
                  )}
                >
                  {message.role === 'user' ? (
                    <>
                      {message.problemCard ? (
                        <ProblemChatCard
                          title={message.problemCard.title}
                          className="mb-2"
                          courseId={activeCourse?.id}
                          problemId={message.problemCard.id}
                        />
                      ) : null}
                      {message.attachments?.length ? (
                        <div className="mb-2 grid max-w-full grid-cols-2 gap-2">
                          {message.attachments.map((attachment) =>
                            attachment.mimeType.startsWith('image/') && attachment.objectUrl ? (
                              <img
                                key={attachment.id}
                                src={attachment.objectUrl}
                                alt={attachment.name}
                                className="max-h-40 w-full rounded-lg border border-white/15 object-cover"
                              />
                            ) : attachment.objectUrl ? (
                              <div
                                key={attachment.id}
                                className="flex min-h-16 min-w-0 items-center gap-2.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2.5"
                              >
                                <span
                                  className={cn(
                                    'grid size-9 shrink-0 place-items-center rounded-lg bg-white/10',
                                    attachment.mimeType === 'application/pdf'
                                      ? 'text-rose-300'
                                      : 'text-white/70',
                                  )}
                                >
                                  <FileText className="size-5" />
                                </span>
                                <span className="min-w-0 text-left">
                                  <span className="block truncate text-xs font-medium text-white">
                                    {attachment.name}
                                  </span>
                                  <span className="mt-0.5 block text-[10px] text-white/55">
                                    {learnChatAttachmentTypeLabel(attachment)} · 仅当前设备
                                  </span>
                                </span>
                              </div>
                            ) : (
                              <div
                                key={attachment.id}
                                className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/10 px-3 text-center text-xs text-white/75"
                                title="附件原件只保存在上传设备；当前浏览器未找到本地副本。"
                              >
                                <FileText className="size-5" />
                                <span className="max-w-full truncate">{attachment.name}</span>
                                <span className="text-[10px] text-white/55">
                                  当前设备未找到附件
                                </span>
                              </div>
                            ),
                          )}
                        </div>
                      ) : null}
                      <p className="select-text whitespace-pre-wrap">{message.text}</p>
                    </>
                  ) : (
                    <>
                      {activeCourse ? (
                        <CourseAvatar course={activeCourse} className="size-7 rounded-[9px]" />
                      ) : (
                        <div className="grid size-7 shrink-0 place-items-center rounded-[9px] bg-sky-50 text-sky-700 ring-1 ring-sky-100 dark:bg-sky-400/10 dark:text-sky-100 dark:ring-sky-300/15">
                          <MessageSquarePlus className="size-4" strokeWidth={1.8} />
                        </div>
                      )}
                      <div className="min-w-0 w-full flex-1 select-text bg-transparent px-0 py-0.5">
                        {message.contextCompression ? (
                          <ChatContextCompressionNotice compression={message.contextCompression} />
                        ) : null}
                        {shouldDisplayPublicTrace(message) ? (
                          <LearnPublicTraceCard
                            steps={message.publicTrace}
                            transient={message.transient}
                          />
                        ) : null}
                        {displayText ? (
                          <MessageResponse
                            className={courseMarkdownClassName}
                            mode={message.transient ? 'streaming' : 'static'}
                          >
                            {normalizeAssistantMarkdown(displayText)}
                          </MessageResponse>
                        ) : null}
                        {message.plan ? (
                          <PlanActionCard
                            plan={message.plan}
                            problemsState={problemsLoadState}
                            disabled={!conversationInteractive}
                            sessionSummary={practiceSessionSummaryByPlanId.get(message.plan.id)}
                            onStart={startPlan}
                          />
                        ) : null}
                        {message.artifacts?.length ? (
                          <LearnArtifactCards
                            artifacts={message.artifacts}
                            actions={message.learningActions}
                            courseId={activeCourse?.id}
                            disabled={!conversationInteractive}
                            isResearchCourse={isResearchCourse}
                            onConfirmCalendarAction={handleLearningActionConfirm}
                          />
                        ) : null}
                        {message.progressProposal ? (
                          <ProgressConfirmationCard
                            proposal={message.progressProposal}
                            notebooks={notebooks}
                            disabled={!conversationInteractive}
                            onSelectionChange={(selection) =>
                              updateMessageProgressProposal(message.id, selection)
                            }
                            onConfirm={() =>
                              confirmMessageProgressProposal(
                                message.id,
                                message.progressProposal?.selection || '',
                              )
                            }
                            onDismiss={() => dismissMessageProgressProposal(message.id)}
                          />
                        ) : null}
                        {miniLecturePrompt || message.lectureDeck ? (
                          <MiniLectureInviteCard
                            prompt={miniLecturePrompt}
                            job={miniLectureJobStates[message.id]}
                            deck={message.lectureDeck}
                            generating={
                              generatingMiniLectureMessageId === message.id ||
                              recoveringMiniLectureIds.has(message.id)
                            }
                            disabled={!conversationInteractive}
                            onGenerate={() => generateMiniLectureForMessage(message.id)}
                            onOpen={openMiniLectureDeck}
                          />
                        ) : null}
                        {message.learningActions?.length ? (
                          <LearnLearningActionCards
                            actions={visibleLearningActionsForArtifacts(
                              message.learningActions,
                              message.artifacts,
                            )?.filter(
                              (action) =>
                                !(miniLecturePrompt || message.lectureDeck) ||
                                action.kind !== 'classroom.propose_temporary_explanation',
                            )}
                            disabled={!conversationInteractive}
                            onConfirm={handleLearningActionConfirm}
                            onCancel={handleLearningActionCancel}
                            onReviewModeChoice={(action, choice) => {
                              if (!conversationInteractive) return;
                              markLearningActionStatus(
                                action.id,
                                'completed',
                                actionResult(action, {
                                  status: 'completed',
                                  summary: `已选择复习方式：${choice.label}`,
                                  input: { payload: action.payload || {}, choice },
                                  output: { followupText: choice.followupText },
                                }),
                              );
                              void sendMessage(choice.followupText);
                            }}
                          />
                        ) : null}
                      </div>
                    </>
                  )}
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent className="w-40">
                <ContextMenuItem onSelect={() => void copyLearnMessage(message)}>
                  <Copy className="size-4" />
                  复制消息
                </ContextMenuItem>
                <ContextMenuItem
                  variant="destructive"
                  onSelect={() => deleteLearnMessage(message.id)}
                >
                  <Trash2 className="size-4" />
                  删除消息
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          );
        })}
        {sending &&
        !messages.some((message) => message.transient && message.publicTrace?.length) ? (
          <div className="mr-auto flex items-center gap-2 rounded-full bg-slate-50 px-3 py-2 text-sm text-slate-500 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10">
            <Loader2 className="size-4 animate-spin" />
            课程正在整理回答…
          </div>
        ) : null}
        {sourceUploading ? (
          <div className="mr-auto flex items-center gap-2 rounded-full bg-sky-50 px-3 py-2 text-sm text-sky-700 ring-1 ring-sky-100 dark:bg-sky-400/10 dark:text-sky-100 dark:ring-sky-300/15">
            <Loader2 className="size-4 animate-spin" />
            正在摄取原始讲义…
          </div>
        ) : null}
      </div>
    </div>
  );
}
