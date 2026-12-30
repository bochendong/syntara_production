import { ChatRichText } from '../DeferredPanels';
import { ChatVideo } from '../ChatVideo';
import { StudyContext, type StudyOptions } from '../chat-rich/StudyWorkspace';
import { ChatInteraction, type useInteractionLog } from '../chat-rich/chat-interaction';
import { ArchivedPractice } from '../chat-rich/ArchivedPractice';
import { visibleWorkspace } from '../../ai/workspace';
import { isWorkspaceWrite } from '../../ai/learning-proposals';
import { readCourseLayers } from '../../lib/course-layers';
import { NativeLearningActions } from '../NativeLearningActions';
import { NativeReviewPlanCard } from '../NativeReviewPlanCard';
import { RecallThinking } from '../RecallThinking';
import { GlassLoadMore } from '../GlassLoadMore';
import { formatRelativeTime } from '../ConversationList';
import { ChatMessageContent } from './CourseChatMessage';
import type { Preview } from '../CoursePreview';
import type { PracticeCopy } from '../../data/chat-temporary-files';
import type { ProblemChatCard } from '../../lib/problem-chat';
import type { NativeReviewPlan, NativeTeachingEvidence } from '../../domain/teaching';
import type { CourseReplyContext } from './request-course-reply';
import type { CourseConversation } from './useCourseConversation';
import type { useCourseChatSend } from './useCourseChatSend';
import type { useCourseCalendar } from './useCourseCalendar';
import type { useCourseLearningActions } from './useCourseLearningActions';
import type { useMessageWindow } from './useMessageWindow';

type StreamProps = Pick<
  CourseReplyContext,
  'workspace' | 'wordScope' | 'agentAccess' | 'phoneLayout'
> &
  Pick<ReturnType<typeof useCourseCalendar>, 'scheduleIdSet' | 'toggleReviewPlanCalendar'> & {
    accountId?: string | null;
    courseAvatarUrl: string;
    title: string;
    chatAvailable: boolean;
    conversation: Pick<CourseConversation, 'busy' | 'messages' | 'olderMessageCursor'>;
    chatSend: Pick<
      ReturnType<typeof useCourseChatSend>,
      'send' | 'thinkingRecall' | 'recentFiles' | 'stoppedReply'
    >;
    messageWindow: ReturnType<typeof useMessageWindow>;
    interactionLog: ReturnType<typeof useInteractionLog>;
    learningActions: ReturnType<typeof useCourseLearningActions>;
    reviewPlanStatusRevision: number;
    study: StudyOptions;
    preview: Pick<Preview, 'show' | 'openAttachment'>;
    openPractice: PracticeCopy | null;
    onClosePractice: () => void;
    activeQuestionId: string | null;
    toggleQuestion: (question: ProblemChatCard) => void;
    openMemoryDialog: (memoryId: string) => void;
    openWorkspaceSource: (item: NativeTeachingEvidence) => void;
    openNotebookById: (id: string, chunkId?: string) => void;
    openReviewPlanProblem: (problemId: string, plan: NativeReviewPlan) => void;
    setError: (text: string) => void;
  };

// The window and send hooks belong to CourseWorkspace. They stay mounted while history loads.
export function CourseMessageStream({
  workspace,
  wordScope,
  agentAccess,
  phoneLayout,
  accountId,
  courseAvatarUrl,
  title,
  chatAvailable,
  conversation: { busy, messages, olderMessageCursor },
  chatSend: { send, thinkingRecall, recentFiles, stoppedReply },
  messageWindow: { visibleMessageCount, olderMessagesState, messageWindowStart, loadOlderMessages },
  learningActions: { busyLearningActionId, executeLearningAction },
  interactionLog,
  reviewPlanStatusRevision,
  study,
  preview,
  openPractice,
  onClosePractice,
  activeQuestionId,
  toggleQuestion,
  openMemoryDialog,
  openWorkspaceSource,
  openNotebookById,
  openReviewPlanProblem,
  scheduleIdSet,
  toggleReviewPlanCalendar,
  setError,
}: StreamProps) {
  const visibleMessages = messages.slice(messageWindowStart);
  if (stoppedReply) visibleMessages.push(stoppedReply);
  return (
    <StudyContext.Provider value={study}>
      <div className="message-stream" aria-label={title}>
        {messageWindowStart > 0 || olderMessageCursor ? (
          <GlassLoadMore
            placement="start"
            rootMargin="480px 0px 0px 0px"
            state={messageWindowStart > 0 ? 'idle' : olderMessagesState}
            onLoadMore={loadOlderMessages}
            watchKey={`${messages.length}:${visibleMessageCount}`}
          />
        ) : null}
        {visibleMessages.map((message, offset) => {
          const index = messageWindowStart + offset;
          let askedBy = '';
          for (let back = index - 1; back >= 0 && message.role === 'assistant'; back -= 1) {
            if (messages[back].role === 'user') {
              askedBy = messages[back].text;
              break;
            }
          }
          const nonLectureActions = (message.metadata?.learningActions ?? []).filter(
            (action) =>
              (agentAccess !== 'read' ||
                !isWorkspaceWrite(action.kind) ||
                action.status === 'completed') &&
              action.kind !== 'classroom.propose_temporary_explanation' &&
              action.kind !== 'image.propose_generation' &&
              !(phoneLayout && action.kind === 'practice.propose_generation'),
          );
          return (
            <article
              className={`chat-message chat-message-${message.role}`}
              key={message.id}
              data-message-id={message.id}
            >
              {message.role !== 'user' ? <img src={courseAvatarUrl} alt="" aria-hidden /> : null}
              <div>
                {message === stoppedReply ? (
                  <>
                    {message.text && <ChatRichText text={message.text} />}
                    <small className="chat-stopped" role="status">
                      已停止生成
                    </small>
                  </>
                ) : message.id.startsWith('stream-') && !message.text ? (
                  <RecallThinking
                    recall={thinkingRecall?.messageId === message.id ? thinkingRecall : null}
                  />
                ) : (
                  <ChatInteraction.Provider
                    value={{
                      messageId:
                        message.role === 'assistant' && !message.id.startsWith('stream-')
                          ? message.id
                          : undefined,
                      report: interactionLog.report,
                      ask:
                        !busy && message.role === 'assistant'
                          ? (prompt, image) => void send(undefined, { prompt, image })
                          : undefined,
                    }}
                  >
                    <ChatMessageContent
                      message={message}
                      attachments={
                        recentFiles?.sentAt === message.createdAt ? recentFiles.files : undefined
                      }
                      onPreview={preview.openAttachment}
                      onOpenWorkspace={openWorkspaceSource}
                      onOpenNotebookId={openNotebookById}
                      onOpenMemoryId={openMemoryDialog}
                      activeQuestionId={activeQuestionId}
                      onToggleQuestion={toggleQuestion}
                    />
                  </ChatInteraction.Provider>
                )}
                {message.metadata?.reviewPlan && !phoneLayout ? (
                  <NativeReviewPlanCard
                    courseId={workspace.course.id}
                    plan={message.metadata.reviewPlan}
                    problems={workspace.problems}
                    addedScheduleIds={scheduleIdSet}
                    statusRevision={reviewPlanStatusRevision}
                    onOpenProblem={openReviewPlanProblem}
                    onToggleCalendar={toggleReviewPlanCalendar}
                  />
                ) : null}
                {nonLectureActions.length ? (
                  <NativeLearningActions
                    actions={nonLectureActions}
                    busyActionId={busyLearningActionId}
                    compact
                    onViewMemory={(memoryId) => {
                      const memory = visibleWorkspace(
                        workspace,
                        readCourseLayers(workspace.course.id),
                      ).memories.find((item) => item.id === memoryId);
                      if (!memory) return setError('这条记忆已删除或不可用。');
                      preview.show({
                        kind: 'memory',
                        id: 'memory:' + memoryId,
                        memoryId,
                        name: memory.title || memory.text,
                      });
                    }}
                    onExecute={(action) => void executeLearningAction(message, action)}
                    onUndo={
                      agentAccess === 'confirm'
                        ? (action) => void executeLearningAction(message, action, true)
                        : undefined
                    }
                  />
                ) : null}
                {accountId &&
                message.role === 'assistant' &&
                !message.id.startsWith('stream-') &&
                askedBy.trim() &&
                message.text.trim() ? (
                  <ChatVideo
                    key={JSON.stringify([wordScope, message.id])}
                    scope={wordScope}
                    messageId={message.id}
                    question={askedBy}
                    reply={message.text}
                    available={chatAvailable}
                  />
                ) : null}
                <time>{formatRelativeTime(message.createdAt)}</time>
              </div>
            </article>
          );
        })}
        {openPractice && (
          <ChatInteraction.Provider
            value={{
              messageId: openPractice.id,
              report: (summary) =>
                interactionLog.report(summary + '\n归档练习：' + openPractice.context),
              ask: busy ? undefined : (prompt, image) => void send(undefined, { prompt, image }),
            }}
          >
            <ArchivedPractice
              key={openPractice.id}
              item={openPractice}
              study={study}
              close={onClosePractice}
            />
          </ChatInteraction.Provider>
        )}
      </div>
    </StudyContext.Provider>
  );
}
