import type { ImageGenerationResult, ImageGenerationCostEstimate } from '@/lib/media/types';
import type { TestResultRow } from '@/lib/utils/test-results';
import type {
  CalendarTestEvent,
  NotebookRouteDecision,
  NotebookStudyGuide,
  NotebookAnswerContract,
  PlatformFlowRunPayload,
  CorePlatformScenarioId,
  PlatformFlowOutput,
  PlatformFlowInput,
} from './types';

export const NOTEBOOK_OVERVIEW_IMAGE_PROVIDER_ID = 'openai-image' as const;

export const NOTEBOOK_OVERVIEW_IMAGE_MODEL_ID = 'gpt-image-2';

export type CoverUsageProfile = 'auto' | 'university_course' | 'research' | 'daily_use';

export type SyllabusParseResponse = {
  success?: boolean;
  modelId?: string;
  events?: Array<{
    id?: string;
    title: string;
    date: string;
    kind: CalendarTestEvent['kind'];
    rawText?: string | null;
  }>;
  warnings?: string[];
  error?: string;
};

export type SourceMarkdownNotebookResponse = {
  storage: 'none';
  preview: {
    source: {
      title: string;
      hash: string;
      openaiFileId: string | null;
      aiSynthesisInput: 'openai_file_id' | 'extracted_text' | 'not_used';
    };
    classification: {
      documentType: string;
      usageProfile: string;
      topic: string;
      courseCode: string | null;
    };
    title: string;
    routing: NotebookRouteDecision;
    studyGuide: NotebookStudyGuide;
    sections: Array<{ key: string; title: string; summary: string; markdown: string }>;
    answerContract: NotebookAnswerContract | null;
  };
};

export type SourceCoverPromptResponse = {
  storage: 'none';
  preview: {
    source: {
      title: string;
      hash: string;
      openaiFileId: string | null;
      aiSynthesisInput: 'openai_file_id' | 'extracted_text' | 'not_used';
    };
    classification: {
      documentType: string;
      usageProfile: string;
      topic: string;
    };
    prompt: string;
    summary: string;
    sections: Array<{ title: string; summary: string }>;
  };
};

export type ImageGenerationResponse = {
  result: ImageGenerationResult;
  costEstimate?: ImageGenerationCostEstimate;
};

export function payloadFromRow(
  row: TestResultRow<PlatformFlowRunPayload> | null,
): PlatformFlowRunPayload | null {
  return row?.payload?.kind === 'platform-flow-run' ? row.payload : null;
}

export function isFileScenario(id: CorePlatformScenarioId): boolean {
  return [
    'notebook-overview-image',
    'notebook-summary-content',
    'calendar-natural-language-crud',
  ].includes(id);
}

export function isQuestionScenario(id: CorePlatformScenarioId): boolean {
  return id === 'question-source-routing';
}

export function formatTime(value: string | number): string {
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function runCost(row: TestResultRow<PlatformFlowRunPayload>): number {
  const payload = payloadFromRow(row);
  if (typeof payload?.costUsd === 'number') return payload.costUsd;
  return typeof row.summary?.costUsd === 'number' ? row.summary.costUsd : 0;
}

export function imageResultUrl(result: ImageGenerationResult): string {
  if (result.url) return result.url;
  if (!result.base64) return '';
  return result.base64.startsWith('data:')
    ? result.base64
    : `data:image/png;base64,${result.base64}`;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function outputKindLabel(output: PlatformFlowOutput): string {
  if (output.kind === 'image') return '图片';
  if (output.kind === 'calendar') return '日历';
  if (output.kind === 'questions') return `${output.questions.length} 道题`;
  if (output.kind === 'slides') return 'PPT';
  if (output.kind === 'review-plan') return '复习计划';
  if (output.kind === 'notebook') return '结构化笔记';
  return '文字讲解';
}

export function scenarioActionLabel(id: CorePlatformScenarioId): string {
  if (id === 'notebook-overview-image') return '生成 Cheat Sheet';
  if (id === 'notebook-summary-content') return '生成 Markdown 笔记';
  if (id === 'calendar-natural-language-crud') return '执行日历操作';
  if (isQuestionScenario(id)) return '运行题源路由';
  if (id === 'concept-ppt-explanation') return '生成 2 页 PPT';
  if (id === 'memory-review-plan') return '生成复习计划';
  return '生成讲解';
}

export function inputSummary(payload: PlatformFlowRunPayload): string {
  if (payload.output.kind === 'questions') {
    const sourceCaseLabel = {
      empty_no_notes: '题库空 · 无笔记',
      empty_with_notes: '题库空 · 有笔记',
      sufficient_bank: '题库充足',
      partial_no_notes: '题库不全 · 无笔记',
      partial_with_notes: '题库不全 · 有笔记',
    }[payload.input.questionSourceCase || payload.output.sourceCase || 'sufficient_bank'];
    return `${payload.input.problemBankCourseCode || payload.output.courseCode || '课程'} · ${sourceCaseLabel} · ${payload.input.topic || payload.output.topic}`;
  }
  return (
    payload.input.fileName || payload.input.topic || payload.input.instruction || '未命名测试运行'
  );
}

export type PersistRunInput = {
  resultKey: string;
  input: PlatformFlowInput;
  output: PlatformFlowOutput;
  model?: string;
  usage?: PlatformFlowRunPayload['usage'];
  costEstimate?: PlatformFlowRunPayload['costEstimate'];
  summaryMetadata?: Record<string, unknown>;
};
