import type { ModelMessage } from 'ai';
import type { NotebookProblemPublicContent } from '@/lib/problem-bank';
import { normalizeModelImageContent } from '@/lib/orchestration/model-image-content';

export type ProblemPromptImage = { src: string; mediaType: string };

const MAX_PROBLEM_IMAGES = 4;

function mediaTypeOf(src: string, fallback?: string): string {
  const match = /^data:(image\/[\w.+-]+)[;,]/.exec(src);
  if (match) return match[1];
  if (fallback?.startsWith('image/')) return fallback;
  if (/\.jpe?g(?:$|\?)/i.test(src)) return 'image/jpeg';
  if (/\.webp(?:$|\?)/i.test(src)) return 'image/webp';
  return 'image/png';
}

/**
 * 题目里学生看得到的图（题图、背景图、选项图；不含解析图），大题连同各小问的图。
 * 只取 data URL 和 https 地址：相对路径模型那边读不到。
 */
export function problemPromptImages(content: NotebookProblemPublicContent): ProblemPromptImage[] {
  const assets = [
    ...(content.assets?.images ?? []),
    ...(content.type === 'multipart'
      ? content.parts.flatMap((part) => part.content.assets?.images ?? [])
      : []),
  ];
  const seen = new Set<string>();
  const images: ProblemPromptImage[] = [];
  for (const image of assets) {
    if (images.length >= MAX_PROBLEM_IMAGES) break;
    if (image.role === 'explanation' || seen.has(image.src)) continue;
    if (!image.src.startsWith('data:image/') && !image.src.startsWith('https://')) continue;
    seen.add(image.src);
    images.push({ src: image.src, mediaType: mediaTypeOf(image.src, image.mimeType) });
  }
  return images;
}

/** 把题目里的图接到最后一条学生消息后面，让模型真的看到图，而不是只看图注。 */
export function appendProblemImages(
  messages: ModelMessage[],
  images: ProblemPromptImage[],
): ModelMessage[] {
  if (!images.length) return messages;
  const index = messages.findLastIndex((message) => message.role === 'user');
  if (index < 0) return messages;
  const message = messages[index];
  if (message.role !== 'user') return messages;
  const content =
    typeof message.content === 'string'
      ? [{ type: 'text' as const, text: message.content }]
      : message.content;
  const parts = [] as Array<(typeof content)[number]>;
  for (const image of images) {
    try {
      parts.push({
        type: 'image' as const,
        image: normalizeModelImageContent(image.src),
        mediaType: image.mediaType,
      });
    } catch {
      // 坏掉的图跳过，题面文字照样发。
    }
  }
  const next = [...messages];
  next[index] = { ...message, content: [...content, ...parts] };
  return next;
}
