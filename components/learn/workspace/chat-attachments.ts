import type { ProviderId } from '@/lib/ai/providers';
import { useSettingsStore } from '@/lib/store/settings';
import type { LearnImageAttachment } from './chat-types';
import { makeClientId } from './client-id';

type LearnModelOption = {
  value: string;
  providerId: ProviderId;
  modelId: string;
  providerName: string;
  modelName: string;
  vision: boolean | null;
};

const MODEL_VALUE_SEPARATOR = '\u001e';
export const MAX_LEARN_CHAT_ATTACHMENTS = 6;

const MAX_LEARN_CHAT_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_LEARN_CHAT_DOCUMENT_BYTES = 50 * 1024 * 1024;

const LEARN_CHAT_IMAGE_MAX_DIMENSION = 1280;

export function modelOptionValue(providerId: ProviderId, modelId: string): string {
  return `${providerId}${MODEL_VALUE_SEPARATOR}${modelId}`;
}

function compactBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('附件读取失败'));
    reader.onerror = () => reject(reader.error ?? new Error('附件读取失败'));
    reader.readAsDataURL(file);
  });
}

function normalizedLearnChatAttachmentMime(file: Pick<File, 'name' | 'type'>): string {
  const declared = file.type.trim().toLowerCase();
  if (declared) return declared;
  const extension = file.name.split('.').pop()?.trim().toLowerCase();
  if (extension === 'pdf') return 'application/pdf';
  if (extension === 'pptx') {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  if (extension === 'docx') {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (extension === 'md' || extension === 'markdown') return 'text/markdown';
  if (extension === 'txt') return 'text/plain';
  return 'application/octet-stream';
}

export function isSupportedLearnChatAttachmentMime(mimeType: string): boolean {
  const normalized = mimeType.trim().toLowerCase();
  return (
    normalized.startsWith('image/') ||
    normalized === 'text/plain' ||
    normalized === 'text/markdown' ||
    normalized === 'application/pdf' ||
    normalized === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    normalized === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

export function learnChatAttachmentTypeLabel(
  attachment: Pick<LearnImageAttachment, 'mimeType'>,
): string {
  const mimeType = attachment.mimeType.toLowerCase();
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.includes('presentationml')) return 'PPTX';
  if (mimeType.includes('wordprocessingml')) return 'DOCX';
  if (mimeType.startsWith('image/')) return '图片';
  if (mimeType === 'text/markdown') return 'Markdown';
  return '文本';
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片解析失败'));
    image.src = src;
  });
}

async function prepareLearnImageAttachment(file: File): Promise<LearnImageAttachment> {
  if (!file.type.startsWith('image/')) {
    throw new Error('请选择图片文件。');
  }
  if (file.size > MAX_LEARN_CHAT_IMAGE_BYTES) {
    throw new Error(`图片不能超过 ${compactBytes(MAX_LEARN_CHAT_IMAGE_BYTES)}。`);
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  let dataUrl = rawDataUrl;
  let mimeType = file.type || 'image/png';
  let width: number | undefined;
  let height: number | undefined;

  if (!/image\/(?:gif|svg\+xml)/.test(mimeType)) {
    const image = await loadImageElement(rawDataUrl);
    width = image.naturalWidth;
    height = image.naturalHeight;
    const longestEdge = Math.max(width, height);
    if (longestEdge > LEARN_CHAT_IMAGE_MAX_DIMENSION) {
      const scale = LEARN_CHAT_IMAGE_MAX_DIMENSION / longestEdge;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('图片压缩失败');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      mimeType = 'image/jpeg';
      dataUrl = canvas.toDataURL(mimeType, 0.86);
      width = canvas.width;
      height = canvas.height;
    }
  }

  const id = makeClientId('learn-image');
  return {
    id,
    name: file.name.trim() || '图片',
    mimeType,
    size: file.size,
    dataUrl,
    objectUrl: dataUrl,
    width,
    height,
  };
}

export async function prepareLearnChatAttachment(file: File): Promise<LearnImageAttachment> {
  const mimeType = normalizedLearnChatAttachmentMime(file);
  if (mimeType.startsWith('image/')) {
    return prepareLearnImageAttachment(
      file.type === mimeType ? file : new File([file], file.name, { type: mimeType }),
    );
  }
  if (!isSupportedLearnChatAttachmentMime(mimeType)) {
    throw new Error(`${file.name} 暂不支持。聊天附件支持 PDF、PPTX、DOCX、MD、TXT 和常见图片。`);
  }
  const maxBytes = MAX_LEARN_CHAT_DOCUMENT_BYTES;
  if (file.size > maxBytes) {
    throw new Error(`${file.name} 不能超过 ${compactBytes(maxBytes)}。`);
  }
  const dataUrl = await readFileAsDataUrl(file);
  return {
    id: makeClientId('learn-file'),
    name: file.name.trim() || '附件',
    mimeType,
    size: file.size,
    browserFile: file,
    dataUrl,
    objectUrl: dataUrl,
  };
}

export function buildLearnModelOptions(
  providersConfig: ReturnType<typeof useSettingsStore.getState>['providersConfig'],
): LearnModelOption[] {
  const options: LearnModelOption[] = [];
  for (const [rawProviderId, config] of Object.entries(providersConfig)) {
    const providerId = rawProviderId as ProviderId;
    if (
      !config ||
      (config.requiresApiKey && !config.apiKey && !config.isServerConfigured) ||
      !(config.baseUrl || config.defaultBaseUrl || config.serverBaseUrl)
    ) {
      continue;
    }

    let models = config.models || [];
    if (config.isServerConfigured && !config.apiKey && config.serverModels?.length) {
      const allowed = new Set(config.serverModels);
      models = models.filter((model) => allowed.has(model.id));
    }

    for (const model of models) {
      options.push({
        value: modelOptionValue(providerId, model.id),
        providerId,
        modelId: model.id,
        providerName: config.name || providerId,
        modelName: model.name || model.id,
        vision: model.capabilities?.vision ?? null,
      });
    }
  }
  return options;
}
