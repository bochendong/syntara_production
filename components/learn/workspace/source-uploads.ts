import {
  buildCourseReplyProgress,
  dispatchCourseReplyProgress,
} from '@/lib/chat/course-reply-progress';
import type { CourseSourceUploadRecord } from '@/lib/utils/course-source-upload-api';
export const COURSE_SOURCE_PROCESSING_SLOW_MS = 3 * 60_000;
export const COURSE_SOURCE_PROCESSING_HARD_TIMEOUT_MS = 15 * 60_000;
export const COURSE_SOURCE_STATUS_POLL_MS = 3_000;
export const COURSE_SOURCE_STALLED_POLL_MS = 15_000;
export const COURSE_SOURCE_UPLOAD_TIMEOUT_MS = 12 * 60_000;

export type CourseSourceUploadKind =
  | 'pdf'
  | 'markdown'
  | 'plain_text'
  | 'pptx'
  | 'docx'
  | 'image'
  | 'problem_bank'
  | 'other';

export type CourseSourceIngestResponse = {
  ingest: {
    source: {
      title: string;
      kind: CourseSourceUploadKind;
      hash: string;
      rawFileHash: string | null;
      openaiFileId: string | null;
      parser: string;
      textChars: number;
      processedChars: number;
      truncated: boolean;
      courseCode: string | null;
    };
    classification: {
      documentType: string;
      allQuestionUpload: boolean;
      topic: string;
      problemSignalCount: number;
      templateSignalCount: number;
      confidence: number;
      reasons: string[];
    };
    knowledgeGraph: {
      factId: string | null;
      nodeCount: number;
      edgeCount: number;
    };
    problems: {
      extractedCount: number;
      insertedCount: number;
      duplicateCount: number;
      importBatchId: string | null;
      usage: {
        inputTokens: number;
        outputTokens: number;
        cachedInputTokens: number;
        estimatedCostCredits: number | null;
      } | null;
    };
    memory: {
      writtenCount: number;
      templateCount: number;
      publicPlatformMemoryCount?: number;
      publicCourseMemoryCount?: number;
      publicNotebookMemoryCount: number;
      privateMemoryCount: number;
      skippedPublicNotebookMemory: boolean;
      layers?: Array<{
        layer: string;
        status: 'written' | 'skipped' | 'available';
        summary: string;
      }>;
    };
    notebook: {
      id: string;
      name: string;
      created: boolean;
      sectionId: string | null;
      sectionTitle: string | null;
      sections?: Array<{ id: string; title: string; summary: string | null }>;
    } | null;
  };
};

export type LearnSourceUploadStatus =
  | 'ingesting'
  | 'ingesting_slow'
  | 'stored'
  | 'failed'
  | 'indexing'
  | 'indexing_slow'
  | 'index_failed';

export type LearnSourceUploadItem = {
  id: string;
  courseId: string;
  fileName: string;
  sourceKind: CourseSourceUploadKind;
  status: LearnSourceUploadStatus;
  createdAt: number;
  updatedAt: number;
  activityId?: string;
  sourceHash?: string;
  summary?: string;
  error?: string;
};

export type SourceLibraryTextState = {
  status: 'loading' | 'ready' | 'empty' | 'failed';
  text: string;
  error?: string;
};
export type SourceLibraryDetailView = 'image' | 'text';

export function sourceUploadKindLabel(kind: string): string {
  switch (kind) {
    case 'pdf':
      return 'PDF';
    case 'markdown':
      return 'Markdown';
    case 'plain_text':
      return '文本';
    case 'pptx':
      return 'PPTX';
    case 'problem_bank':
      return '题库';
    default:
      return '原始讲义';
  }
}

export function formatLibraryItemDate(value: string | number | null | undefined): string {
  const timestamp = typeof value === 'number' ? value : value ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(timestamp)) return '';
  return new Date(timestamp).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatSourceUploadStatusSummary(result: CourseSourceIngestResponse['ingest']) {
  const sectionCount = result.notebook?.sections?.length ?? (result.notebook?.sectionId ? 1 : 0);
  const sourceTextLine = result.classification.allQuestionUpload
    ? '我识别出这是一份题目文件，已经把能练习的题目整理出来'
    : result.notebook
      ? `我${result.notebook.created ? '新建' : '更新'}了讲义整理正文「${result.notebook.name}」${sectionCount ? `，整理出 ${sectionCount} 个段落` : ''}`
      : '我已经把原始讲义放进可检索的课程理解里';
  return [
    `我读懂了这份关于「${result.classification.topic}」的原始讲义`,
    result.problems.insertedCount
      ? `还整理出 ${result.problems.insertedCount} 道可以之后练习的题`
      : '',
    sourceTextLine,
  ]
    .filter(Boolean)
    .join('。');
}

function sourceUploadLive2DLine(fileName: string, result: CourseSourceIngestResponse['ingest']) {
  if (result.classification.allQuestionUpload) {
    return `《${fileName}》题目入库完成：新增 ${result.problems.insertedCount} 题，跳过 ${result.problems.duplicateCount} 个重复。`;
  }
  const sourceText = result.notebook
    ? `${result.notebook.created ? '新建' : '更新'}了讲义整理正文「${result.notebook.name}」${result.notebook.sections?.length ? `，写入 ${result.notebook.sections.length} 个段落` : ''}`
    : '已更新可检索讲义';
  return `《${fileName}》已入库，${sourceText}，并同步了题库和知识图谱。`;
}

export function notifySourceUploadLive2D(
  fileName: string,
  result: CourseSourceIngestResponse['ingest'],
) {
  const progress = buildCourseReplyProgress({
    phase: 'completed',
    agentName: '原始讲义入库',
  });
  dispatchCourseReplyProgress({
    ...progress,
    title: '原始讲义入库',
    line: sourceUploadLive2DLine(fileName, result),
  });
}

export function notifySourceUploadFailureLive2D(fileName: string, message: string) {
  const progress = buildCourseReplyProgress({
    phase: 'failed',
    agentName: '原始讲义入库',
  });
  dispatchCourseReplyProgress({
    ...progress,
    title: '原始讲义入库',
    line: `《${fileName}》入库失败：${message}`,
  });
}

export function sourceLibraryTextFromBlocks(
  blocks: Array<{
    title: string;
    markdown: string;
  }>,
) {
  return blocks
    .map((block, index) => {
      const markdown = block.markdown.trim();
      if (!markdown) return '';
      const title = block.title || `文本 ${index + 1}`;
      return [`## ${title}`, markdown].join('\n\n');
    })
    .filter(Boolean)
    .join('\n\n')
    .trim();
}

export function sourceUploadStatusLabel(status: LearnSourceUploadStatus) {
  if (status === 'ingesting') return '入库中';
  if (status === 'ingesting_slow') return '入库较慢，仍在处理';
  if (status === 'stored') return '已入库';
  if (status === 'indexing') return 'AI 索引中';
  if (status === 'indexing_slow') return '索引较慢，仍在处理';
  if (status === 'index_failed') return 'AI 索引失败';
  return '入库失败';
}

export function sourceUploadStatusIsProcessing(status: LearnSourceUploadStatus | null | undefined) {
  return (
    status === 'ingesting' ||
    status === 'ingesting_slow' ||
    status === 'indexing' ||
    status === 'indexing_slow'
  );
}

export function persistedSourceUploadTileState(upload: CourseSourceUploadRecord): {
  status: LearnSourceUploadStatus | null;
  error: string | null;
} {
  const updatedAt = Date.parse(upload.updatedAt);
  const ageMs = Number.isFinite(updatedAt) ? Date.now() - updatedAt : 0;

  if (upload.ingestStatus === 'error') {
    return {
      status: 'failed',
      error: upload.errorReason || '原始讲义入库失败，服务端没有返回更多原因。',
    };
  }
  if (upload.ingestStatus === 'uploading' || upload.ingestStatus === 'processing') {
    if (ageMs >= COURSE_SOURCE_PROCESSING_HARD_TIMEOUT_MS) {
      return {
        status: 'failed',
        error: '原始讲义入库超过 15 分钟仍未完成，可以重试上传或查看服务端日志。',
      };
    }
    return {
      status: ageMs >= COURSE_SOURCE_PROCESSING_SLOW_MS ? 'ingesting_slow' : 'ingesting',
      error: null,
    };
  }
  if (upload.ingestStatus === 'uploaded') {
    return { status: 'stored', error: null };
  }
  if (upload.indexStatus === 'error') {
    return {
      status: 'index_failed',
      error: upload.errorReason || 'AI 索引失败，服务端没有返回更多原因。',
    };
  }
  if (upload.indexStatus === 'pending' || upload.indexStatus === 'indexing') {
    if (ageMs >= COURSE_SOURCE_PROCESSING_HARD_TIMEOUT_MS) {
      return {
        status: 'index_failed',
        error: 'AI 索引超过 15 分钟仍未完成，可以点击重试索引。',
      };
    }
    return {
      status: ageMs >= COURSE_SOURCE_PROCESSING_SLOW_MS ? 'indexing_slow' : 'indexing',
      error: null,
    };
  }
  return { status: null, error: null };
}
