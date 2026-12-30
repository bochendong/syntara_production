import { useCallback, type SetStateAction, type Dispatch } from 'react';
import type { ProviderId } from '@/lib/ai/providers';
import { toast } from '@/lib/notifications/client-toast';
import { addMemoryActivity, updateMemoryActivity } from '@/lib/store/memory-activity';
import { courseSourceFileValidationError } from '@/lib/uploads/course-source-policy';
import { uploadFileToOpenAI } from '@/lib/uploads/openai-file-upload-client';
import { BackendApiError, backendJson } from '@/lib/utils/backend-api';
import type { CourseSourceUploadRecord } from '@/lib/utils/course-source-upload-api';
import type { CourseRecord } from '@/lib/utils/database';
import { makeClientId } from './client-id';
import {
  COURSE_SOURCE_UPLOAD_TIMEOUT_MS,
  formatSourceUploadStatusSummary,
  notifySourceUploadFailureLive2D,
  notifySourceUploadLive2D,
  persistedSourceUploadTileState,
  sourceUploadStatusIsProcessing,
  type CourseSourceIngestResponse,
  type LearnSourceUploadItem,
} from './source-uploads';
import { isLearnSourceDocumentFile, learnSourceKindForFile } from './syllabus-files';
import type { ConversationState } from './use-conversation-state';
import type { CourseRequests } from './use-course-requests';

type SourceUploadsOptions = {
  setSourceUploadItems: Dispatch<SetStateAction<LearnSourceUploadItem[]>>;
  canUploadCourseContentFromChat: boolean;
  setError: Dispatch<SetStateAction<string | null>>;
  activeCourse: CourseRecord | null;
  conversation: Pick<ConversationState, 'activeMessageStoreKeyRef' | 'setMessages'>;
  sourceUploadingCourseId: string | null;
  openSourceUploadPanel: () => void;
  activeSourceUploadItems: LearnSourceUploadItem[];
  activeCourseSourceUploads: CourseSourceUploadRecord[];
  setSourceUploadingCourseId: Dispatch<SetStateAction<string | null>>;
  providerId: ProviderId;
  modelId: string;
  requests: Pick<CourseRequests, 'setResourceLoadAttempts' | 'markCourseContentMutation'>;
};

export function useSourceUploads({
  setSourceUploadItems,
  canUploadCourseContentFromChat,
  setError,
  activeCourse,
  conversation,
  sourceUploadingCourseId,
  openSourceUploadPanel,
  activeSourceUploadItems,
  activeCourseSourceUploads,
  setSourceUploadingCourseId,
  providerId,
  modelId,
  requests,
}: SourceUploadsOptions) {
  const { activeMessageStoreKeyRef, setMessages } = conversation;
  const { setResourceLoadAttempts, markCourseContentMutation } = requests;
  const updateSourceUploadItem = useCallback(
    (itemId: string, patch: Partial<Omit<LearnSourceUploadItem, 'id' | 'createdAt'>>) => {
      setSourceUploadItems((current) =>
        current.map((item) =>
          item.id === itemId
            ? {
                ...item,
                ...patch,
                updatedAt: Date.now(),
              }
            : item,
        ),
      );
    },
    [setSourceUploadItems],
  );

  const handleLearnUploadFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!canUploadCourseContentFromChat) return;
      const files = Array.from(fileList || []);
      if (!files.length) return;

      const sourceFiles = files.filter(isLearnSourceDocumentFile);
      const unsupportedFiles = files.filter((file) => !isLearnSourceDocumentFile(file));

      if (unsupportedFiles.length) {
        setError(courseSourceFileValidationError(unsupportedFiles[0]));
      }
      if (!sourceFiles.length) return;
      if (!activeCourse) {
        setError('请先选择课程，再上传原始讲义。');
        return;
      }
      const uploadStoreKey = activeMessageStoreKeyRef.current;
      if (sourceUploadingCourseId) {
        if (sourceUploadingCourseId === activeCourse.id) openSourceUploadPanel();
        else setError('另一门课程的原始讲义仍在入库，请等待完成后再上传。');
        return;
      }
      const courseHasUnconfirmedUpload =
        activeSourceUploadItems.some((item) => sourceUploadStatusIsProcessing(item.status)) ||
        activeCourseSourceUploads.some((upload) => {
          const status = persistedSourceUploadTileState(upload).status;
          return status === 'ingesting' || status === 'ingesting_slow';
        });
      if (courseHasUnconfirmedUpload) {
        openSourceUploadPanel();
        setError('这门课仍有原始讲义在服务端处理中，请等待状态确认后再上传，避免重复任务。');
        return;
      }

      const queuedSourceFiles = sourceFiles.slice(0, 3);
      if (sourceFiles.length > queuedSourceFiles.length) {
        setError('一次最多入库 3 个原始讲义文件，已处理前 3 个。');
      }

      openSourceUploadPanel();
      const uploadCourseId = activeCourse.id;
      setSourceUploadingCourseId(uploadCourseId);
      if (sourceFiles.length <= queuedSourceFiles.length) setError(null);
      let didIngestAnyFile = false;
      try {
        for (const file of queuedSourceFiles) {
          const sourceKind = learnSourceKindForFile(file);
          const itemId = makeClientId('source-upload');
          const now = Date.now();
          setSourceUploadItems((current) => [
            {
              id: itemId,
              courseId: uploadCourseId,
              fileName: file.name,
              sourceKind,
              status: 'ingesting',
              createdAt: now,
              updatedAt: now,
            },
            ...current,
          ]);
          const activityId = addMemoryActivity({
            courseId: uploadCourseId,
            title: '原始讲义入库中',
            description: `正在入库：${file.name}`,
            status: 'indexing_source',
            layer: 'knowledge_index',
            chips: [activeCourse.courseCode || '课程', '原始讲义'],
          });
          updateSourceUploadItem(itemId, { activityId });

          try {
            const validationError = courseSourceFileValidationError(file);
            if (validationError) throw new Error(validationError);

            const staged = await uploadFileToOpenAI({
              file,
              intent: sourceKind === 'problem_bank' ? 'problem_bank_source' : 'course_source',
            });
            const response = await backendJson<CourseSourceIngestResponse>(
              `/api/courses/${encodeURIComponent(activeCourse.id)}/source-ingest`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(providerId === 'openai' && modelId ? { 'x-model': `openai:${modelId}` } : {}),
                },
                body: JSON.stringify({
                  stagedFileToken: staged.fileToken,
                  sourceTitle: file.name,
                  sourceKind,
                  language: activeCourse.language === 'en-US' ? 'en-US' : 'zh-CN',
                }),
                timeoutMs: COURSE_SOURCE_UPLOAD_TIMEOUT_MS,
              },
            );
            const summary = formatSourceUploadStatusSummary(response.ingest);
            updateSourceUploadItem(itemId, {
              status: 'stored',
              summary,
              error: undefined,
            });
            updateMemoryActivity(activityId, {
              title: '原始讲义已入库',
              description: summary,
              status: 'completed',
              layer: 'knowledge_index',
              chips: [activeCourse.courseCode || '课程', '原始讲义'],
            });
            notifySourceUploadLive2D(file.name, response.ingest);
            didIngestAnyFile = true;
          } catch (err) {
            const message = err instanceof Error ? err.message : '原始讲义上传失败';
            if (err instanceof BackendApiError && err.kind === 'timeout') {
              updateSourceUploadItem(itemId, {
                status: 'ingesting_slow',
                summary: '上传响应较慢，服务端可能仍在处理；正在继续查询真实状态。',
                error: undefined,
              });
              updateMemoryActivity(activityId, {
                title: '原始讲义仍在处理中',
                description: `${file.name} 的上传请求已等待 12 分钟，正在继续查询服务端状态。`,
                status: 'indexing_source',
                layer: 'knowledge_index',
                chips: [activeCourse.courseCode || '课程', '原始讲义'],
              });
              setResourceLoadAttempts((current) => ({
                notebooks: current.notebooks + 1,
                problems: current.problems + 1,
                sources: current.sources + 1,
              }));
              markCourseContentMutation(uploadCourseId);
              toast.info('上传响应较慢，已继续查询服务端状态；请勿重复上传。');
              break;
            }
            updateSourceUploadItem(itemId, {
              status: 'failed',
              error: message,
            });
            updateMemoryActivity(activityId, {
              title: '原始讲义入库失败',
              description: file.name,
              status: 'failed',
              layer: 'knowledge_index',
              chips: [activeCourse.courseCode || '课程', '原始讲义'],
              error: message,
            });
            notifySourceUploadFailureLive2D(file.name, message);
            setError(message);
            if (uploadStoreKey && activeMessageStoreKeyRef.current === uploadStoreKey) {
              setMessages((current) => [
                ...current,
                {
                  id: makeClientId('assistant-source-upload-error'),
                  role: 'assistant',
                  text: `${message}。`,
                  createdAt: Date.now(),
                },
              ]);
            }
          }
        }

        if (didIngestAnyFile && activeMessageStoreKeyRef.current === uploadStoreKey) {
          setResourceLoadAttempts((current) => ({
            notebooks: current.notebooks + 1,
            problems: current.problems + 1,
            sources: current.sources + 1,
          }));
          markCourseContentMutation(uploadCourseId);
        }
      } finally {
        setSourceUploadingCourseId((current) => (current === uploadCourseId ? null : current));
      }
    },
    [
      activeCourse,
      activeCourseSourceUploads,
      activeSourceUploadItems,
      canUploadCourseContentFromChat,
      markCourseContentMutation,
      modelId,
      openSourceUploadPanel,
      providerId,
      setMessages,
      sourceUploadingCourseId,
      updateSourceUploadItem,
      activeMessageStoreKeyRef,
      setError,
      setResourceLoadAttempts,
      setSourceUploadItems,
      setSourceUploadingCourseId,
    ],
  );
  return { handleLearnUploadFiles };
}
