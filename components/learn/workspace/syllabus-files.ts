import { aiFetch } from '@/lib/ai-progress/ai-fetch';
import type { ParsedPdfContent } from '@/lib/types/pdf';
import { courseSourceFileKind } from '@/lib/uploads/course-source-policy';
import type { ParsedSyllabusFileEvent } from './calendar';
import type { CourseSourceUploadKind } from './source-uploads';
export const MAX_SYLLABUS_TEXT_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_SYLLABUS_DOCUMENT_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_SYLLABUS_IMAGE_FILE_BYTES = 12 * 1024 * 1024;

export function isSyllabusPdfFile(file: File) {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

export function isSyllabusImageFile(file: File) {
  return (
    ['image/gif', 'image/jpeg', 'image/png', 'image/webp'].includes(
      (file.type || '').toLowerCase(),
    ) || /\.(gif|jpe?g|png|webp)$/i.test(file.name)
  );
}

export function learnSourceKindForFile(file: File): CourseSourceUploadKind {
  const lowerName = file.name.toLowerCase();
  const kind = courseSourceFileKind(file);
  if (
    kind === 'plain_text' &&
    (lowerName.includes('problem') || lowerName.includes('question') || lowerName.includes('题'))
  ) {
    return 'problem_bank';
  }
  return kind || 'other';
}

export function isLearnSourceDocumentFile(file: File) {
  return courseSourceFileKind(file) !== null;
}

function pdfParseApiError(data: unknown, fallback: string) {
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
    return data.error;
  }
  return fallback;
}

export async function parseSyllabusFileWithOpenAI(
  file: File,
  options: {
    courseName?: string;
    courseDescription?: string;
  },
): Promise<{
  events: ParsedSyllabusFileEvent[];
  warnings: string[];
}> {
  const formData = new FormData();
  formData.append('file', file);
  if (options.courseName) formData.append('courseName', options.courseName);
  if (options.courseDescription) formData.append('courseDescription', options.courseDescription);

  const response = await aiFetch('/api/syllabus/parse', {
    method: 'POST',
    body: formData,
  });
  const data = (await response.json().catch(() => ({}))) as {
    success?: boolean;
    events?: ParsedSyllabusFileEvent[];
    warnings?: string[];
    error?: string;
  };
  if (!response.ok || data.success === false || !Array.isArray(data.events)) {
    throw new Error(pdfParseApiError(data, `AI 读取 syllabus 失败：HTTP ${response.status}`));
  }
  return {
    events: data.events,
    warnings: Array.isArray(data.warnings) ? data.warnings.filter(Boolean) : [],
  };
}

export async function readSyllabusFileText(
  file: File,
  options: {
    pdfProviderId: string;
    pdfProviderConfig?: { apiKey?: string; baseUrl?: string };
  },
) {
  if (!isSyllabusPdfFile(file)) {
    return file.text();
  }

  const formData = new FormData();
  formData.append('providerId', options.pdfProviderId || 'unpdf');
  if (options.pdfProviderConfig?.apiKey)
    formData.append('apiKey', options.pdfProviderConfig.apiKey);
  if (options.pdfProviderConfig?.baseUrl) {
    formData.append('baseUrl', options.pdfProviderConfig.baseUrl);
  }
  formData.append('pdf', file);

  const response = await aiFetch('/api/parse-pdf', {
    method: 'POST',
    body: formData,
  });
  const data = (await response.json().catch(() => ({}))) as {
    success?: boolean;
    data?: ParsedPdfContent;
    error?: string;
  };
  if (!response.ok || data.success === false || !data.data) {
    throw new Error(pdfParseApiError(data, `PDF 读取失败：HTTP ${response.status}`));
  }
  const text = (data.data.text || '').trim();
  if (!text) throw new Error('PDF 读取完成，但没有提取到可用文字。');
  return text;
}
