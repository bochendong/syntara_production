import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { LanguageModel } from 'ai';
import type { Prisma, PrismaClient } from '@/lib/server/generated-prisma';
import { toPrismaNullableJson } from '@/lib/server/prisma-json';
import {
  buildSourcePacket,
  type SourcePacket,
  type SourceUsageProfile,
  type SourceUploadKind,
} from '@/features/memory/server/source-packet';
import { generateImage, IMAGE_PROVIDERS } from '@/lib/media/image-providers';
import { normalizeRequestedImageDimensions } from '@/lib/media/image-result-normalization';
import type { ImageGenerationResult, ImageProviderId } from '@/lib/media/types';
import {
  getServerImageProviders,
  resolveImageApiKey,
  resolveImageBaseUrl,
} from '@/lib/server/provider-config';
import { getSystemLLMRuntimeConfig } from '@/lib/server/system-llm-config';
import { SYSTEM_OPENAI_IMAGE_MODEL } from '@/lib/ai/system-model-policy';
import { proxyFetch } from '@/lib/server/proxy-fetch';
import type { SourceUploadNotebookCoverResult, SourceCoverPromptPreview } from './types';
import { MAX_SOURCE_TEXT_CHARS, compact, sha256 } from './text';
import { problemSignalCount, extractTopic } from './classification';
import { synthesizeSourceCheatSheetWithModel } from './notebook-synthesis';
import { buildStructuredSourceNotes } from './structured-notes';

type CourseForSourceCover = {
  id: string;
  name: string;
  courseCode: string | null;
  language: string | null;
};

const SOURCE_COVER_WIDTH = 1024;

const SOURCE_COVER_HEIGHT = 1448;

const SOURCE_COVER_PUBLIC_PREFIX = '/generated-source-covers';

const SOURCE_COVER_PUBLIC_ROOT = path.join(process.cwd(), 'public', 'generated-source-covers');

function safePathSegment(input: string, fallback: string): string {
  const value = input
    .normalize('NFKC')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return value || fallback;
}

function imageProviderId(value: string): ImageProviderId | null {
  return value in IMAGE_PROVIDERS ? (value as ImageProviderId) : null;
}

async function resolveSourceCoverImageProvider(): Promise<{
  providerId: ImageProviderId;
  apiKey: string;
  baseUrl?: string;
  model?: string;
} | null> {
  const providers = await getServerImageProviders();
  const systemOpenAI = await getSystemLLMRuntimeConfig();
  const orderedProviderIds = Array.from(
    new Set([...(systemOpenAI.apiKey ? ['openai-image'] : []), ...Object.keys(providers)]),
  ).sort((left, right) => {
    if (left === 'openai-image') return -1;
    if (right === 'openai-image') return 1;
    return 0;
  });
  for (const rawProviderId of orderedProviderIds) {
    const providerId = imageProviderId(rawProviderId);
    if (!providerId) continue;
    const serverConfig = providers[rawProviderId];
    const isOpenAI = providerId === 'openai-image';
    const apiKey = (isOpenAI ? systemOpenAI.apiKey : '') || (await resolveImageApiKey(providerId));
    if (!apiKey) continue;
    const model =
      providerId === 'openai-image'
        ? SYSTEM_OPENAI_IMAGE_MODEL
        : serverConfig?.models?.[0] || IMAGE_PROVIDERS[providerId].models[0]?.id;
    return {
      providerId,
      apiKey,
      baseUrl:
        (isOpenAI ? systemOpenAI.baseUrl : undefined) ||
        (await resolveImageBaseUrl(providerId)) ||
        serverConfig?.baseUrl,
      model,
    };
  }
  return null;
}

function sourceCheatSheetComposition(args: {
  course: CourseForSourceCover | null;
  sourceTitle: string;
  topic: string;
  sourcePacket: SourcePacket;
  courseLabelOverride?: string | null;
  focusLabelsOverride?: string[];
}): { prompt: string } {
  const usageProfile = args.sourcePacket.classification.usageProfile;
  const cheatSheet = args.sourcePacket.cheatSheet;
  const requestedFocus = (args.focusLabelsOverride || [])
    .map((item) => item.trim())
    .filter(Boolean);
  const courseLabel = args.courseLabelOverride?.trim() || args.course?.courseCode?.trim() || '';
  const content = {
    title: args.topic.trim(),
    subtitle: courseLabel || args.sourceTitle.trim(),
    usageProfile,
    definition: cheatSheet?.definition || '',
    methods: (cheatSheet?.methods || []).slice(0, 4),
    keyPoints: (cheatSheet?.keyPoints || []).slice(0, 6),
    learningSteps: (cheatSheet?.learningSteps || []).slice(0, 6),
    keywords: (cheatSheet?.keywords || []).slice(0, 10),
    requestedFocus,
    sourceSections: args.sourcePacket.notebookSections.slice(0, 5).map((section) => ({
      title: section.title,
      summary: section.summary,
    })),
  };
  const prompt = [
    'Use case: scientific-educational.',
    'Asset type: final A4 portrait study Cheat Sheet image used directly as a notebook cover; there is no later typography or deterministic overlay.',
    `Primary request: create a polished, dense-but-readable one-page Cheat Sheet for “${args.sourceTitle.trim()}”. It must look like an excellent student's visual study note, not a sparse book cover and not an app dashboard.`,
    '',
    'Build one coherent page with these content regions when the supplied material supports them:',
    '1. 核心定义 / Core definition: the central definition or thesis.',
    '2. 方法怎么选 / Method choice: method panels with trigger, rule, and boundary.',
    '3. 要点对照 / Key comparison: compact distinctions among the main ideas.',
    '4. 学习或解题步骤 / Workflow: a numbered reusable sequence.',
    '5. 提交前检查 / Checklist: short checks derived from method boundaries and key points.',
    '6. 检索词 / Keywords: concise source-grounded terms near the bottom.',
    '',
    'Visual style: refined handwritten study note mixed with crisp textbook typography; warm ivory paper; black and dark navy ink; restrained pastel yellow, sage green, powder blue, and pale lavender highlighter blocks; small source-relevant diagrams and arrows.',
    'Composition: A4 portrait, strong hierarchy, balanced dense layout, readable at full size, no huge empty areas. Put the title at top, the main methods or concepts in the upper-middle, workflow and comparisons in the middle, and checklist plus keywords near the bottom.',
    'Content rules: use only the supplied source-grounded content. Preserve mathematical notation and technical terms. Do not invent facts, theorems, people, dates, course metadata, or claims. If a content region lacks evidence, merge it with a supported region instead of fabricating content.',
    "Text rules: render all visible text legibly in the source material's primary language. Prefer short exact phrases from the structured content. No pseudo-Chinese, gibberish, placeholder copy, logo, watermark, or decorative unrelated formulas.",
    'Avoid: sparse cover, giant decorative title with an empty page, generic “资料总览” cards, UI chrome, photorealistic scene, black background, or advertising poster.',
    '',
    'Source-grounded page content:',
    JSON.stringify(content, null, 2),
  ].join('\n');
  return { prompt };
}

function sourceCheatSheetCompositionFromInputs(
  args: Parameters<typeof sourceCheatSheetComposition>[0] & {
    coverTitle?: string | null;
    coverCourseLabel?: string | null;
    coverFocus?: string | null;
  },
): ReturnType<typeof sourceCheatSheetComposition> & { topic: string } {
  const topic = args.coverTitle?.trim() || args.topic;
  const focusLabels = String(args.coverFocus || '')
    .split(/[\n,，;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return {
    topic,
    ...sourceCheatSheetComposition({
      course: args.course,
      sourceTitle: args.sourceTitle,
      topic,
      sourcePacket: args.sourcePacket,
      courseLabelOverride: args.coverCourseLabel,
      focusLabelsOverride: focusLabels,
    }),
  };
}

export async function prepareCheatSheetPrompt(args: {
  sourceTitle: string;
  sourceKind: SourceUploadKind;
  sourceFileMime?: string | null;
  text: string;
  rawFileHash?: string | null;
  openaiFileId?: string | null;
  parser?: string | null;
  pageCount?: number | null;
  slideCount?: number | null;
  language?: 'zh-CN' | 'en-US';
  usageProfile?: SourceUsageProfile;
  coverTitle?: string | null;
  coverCourseLabel?: string | null;
  coverFocus?: string | null;
  model?: LanguageModel;
  modelProviderId?: string | null;
  usageSource?: string;
}): Promise<SourceCoverPromptPreview> {
  const rawText = args.text.trim();
  if (!rawText) throw new Error('Uploaded source text is empty');
  const processedText = compact(rawText, MAX_SOURCE_TEXT_CHARS);
  const sourceHash =
    args.rawFileHash?.trim() ||
    sha256([args.sourceTitle, args.sourceKind, processedText].join('\n\n'));
  const problemSignals = problemSignalCount(processedText);
  const allQuestionUpload = args.sourceKind === 'problem_bank';
  const topic = extractTopic({
    sourceTitle: args.sourceTitle,
    text: processedText,
    artifacts: [],
    drafts: [],
  });
  let sourcePacket = buildSourcePacket({
    sourceTitle: args.sourceTitle,
    sourceKind: args.sourceKind,
    sourceFileMime: args.sourceFileMime,
    sourceHash,
    rawFileHash: args.rawFileHash,
    openaiFileId: args.openaiFileId,
    parser: args.parser,
    pageCount: args.pageCount,
    slideCount: args.slideCount,
    courseCode: null,
    topic,
    text: processedText,
    allQuestionUpload,
    problemExtractionEligible: false,
    problemSignalCount: problemSignals,
    usageProfile: args.usageProfile,
    artifacts: [],
    drafts: [],
  });
  const synthesis = await synthesizeSourceCheatSheetWithModel({
    model: args.model,
    modelProviderId: args.modelProviderId,
    usageSource: args.usageSource,
    sourceTitle: args.sourceTitle,
    sourceKind: args.sourceKind,
    sourceFileMime: args.sourceFileMime,
    openaiFileId: args.openaiFileId,
    text: processedText,
    language: args.language || 'zh-CN',
  });
  const cheatSheet = synthesis.cheatSheet;
  if (cheatSheet) {
    sourcePacket = {
      ...sourcePacket,
      cheatSheet,
      graph: {
        ...sourcePacket.graph,
        concepts: cheatSheet.keyPoints.map((item) => item.title),
        methods: cheatSheet.methods.map((item) => item.name),
      },
    };
  }
  const sections = sourcePacket.notebookSections.slice(0, 5).map((section, index) => ({
    id: `cover-preview-${sourceHash.slice(0, 12)}-${index + 1}`,
    title: section.title,
    summary: section.summary,
  }));
  const structuredNotes = buildStructuredSourceNotes({
    sourceTitle: args.sourceTitle,
    topic,
    sourcePacket,
    sections,
    templateTitles: [],
  });
  sourcePacket = { ...sourcePacket, structuredNotes };
  const coverComposition = sourceCheatSheetCompositionFromInputs({
    course: null,
    sourceTitle: args.sourceTitle,
    topic,
    sourcePacket,
    coverTitle: args.coverTitle,
    coverCourseLabel: args.coverCourseLabel,
    coverFocus: args.coverFocus,
  });
  return {
    source: {
      title: args.sourceTitle,
      hash: sourceHash,
      openaiFileId: args.openaiFileId || null,
      aiSynthesisInput: synthesis.inputMode,
    },
    classification: {
      documentType: sourcePacket.classification.documentType,
      usageProfile: sourcePacket.classification.usageProfile,
      topic: coverComposition.topic,
    },
    prompt: coverComposition.prompt,
    summary: structuredNotes.notebookKnowledge.summary,
    sections: sections.map(({ title, summary }) => ({ title, summary: summary || '' })),
    usage: synthesis.usage,
  };
}

function mimeExtension(mime: string | null): 'png' | 'jpg' | 'webp' {
  if (mime?.includes('jpeg') || mime?.includes('jpg')) return 'jpg';
  if (mime?.includes('webp')) return 'webp';
  return 'png';
}

async function imageResultBuffer(
  result: ImageGenerationResult,
): Promise<{ buffer: Buffer; extension: 'png' | 'jpg' | 'webp'; mimeType: string }> {
  if (result.base64) {
    const match = result.base64.match(/^data:([^;]+);base64,([\s\S]*)$/);
    const mimeType = match?.[1] || 'image/png';
    const payload = match?.[2] || result.base64;
    return {
      buffer: Buffer.from(payload, 'base64'),
      extension: mimeExtension(mimeType),
      mimeType,
    };
  }

  if (result.url) {
    const response = await fetch(result.url);
    if (!response.ok) {
      throw new Error(`Failed to download generated cover (${response.status})`);
    }
    const mimeType = response.headers.get('content-type') || 'image/png';
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      extension: mimeExtension(mimeType),
      mimeType,
    };
  }

  throw new Error('Image provider returned no image data');
}

function sourceCoverSlideJson(args: {
  sourceTitle: string;
  sourceHash: string;
  topic: string;
  imagePath: string;
  providerId: ImageProviderId;
  model: string | null;
}): Prisma.InputJsonValue {
  return {
    id: `source-cover-${args.sourceHash.slice(0, 12)}`,
    type: 'content',
    theme: {
      fontName: 'Inter',
      fontColor: '#0f172a',
      themeColors: ['#8bbf72', '#f5c84b', '#75b7d8', '#ef9bb6', '#0f172a'],
      backgroundColor: '#fffdf7',
    },
    background: { type: 'solid', color: '#fffdf7' },
    viewportSize: SOURCE_COVER_WIDTH,
    viewportRatio: SOURCE_COVER_WIDTH / SOURCE_COVER_HEIGHT,
    sourceCover: {
      kind: 'source_upload_cover',
      sourceHash: args.sourceHash,
      sourceTitle: args.sourceTitle,
      topic: args.topic,
      providerId: args.providerId,
      model: args.model,
      generatedAt: new Date().toISOString(),
    },
    elements: [
      {
        id: `source-cover-image-${args.sourceHash.slice(0, 12)}`,
        type: 'image',
        src: args.imagePath,
        x: 0,
        y: 0,
        width: SOURCE_COVER_WIDTH,
        height: SOURCE_COVER_HEIGHT,
      },
    ],
  } as Prisma.InputJsonValue;
}

export async function generateNotebookCoverForSource(args: {
  prisma: PrismaClient;
  userId: string;
  course: CourseForSourceCover;
  notebookId: string;
  sourceTitle: string;
  sourceHash: string;
  topic: string;
  sourcePacket: SourcePacket;
  coverTitle?: string | null;
  coverCourseLabel?: string | null;
  coverFocus?: string | null;
}): Promise<SourceUploadNotebookCoverResult> {
  const provider = await resolveSourceCoverImageProvider();
  if (!provider) {
    return {
      status: 'skipped',
      imagePath: null,
      providerId: null,
      model: null,
      prompt: null,
      reason: '没有配置可用的服务端图片生成 provider。',
    };
  }

  const coverComposition = sourceCheatSheetCompositionFromInputs({
    course: args.course,
    sourceTitle: args.sourceTitle,
    topic: args.topic,
    sourcePacket: args.sourcePacket,
    coverTitle: args.coverTitle,
    coverCourseLabel: args.coverCourseLabel,
    coverFocus: args.coverFocus,
  });
  const prompt = coverComposition.prompt;

  try {
    const image = await generateImage(
      {
        providerId: provider.providerId,
        apiKey: provider.apiKey,
        baseUrl: provider.baseUrl,
        model: provider.model,
        fetch: proxyFetch as typeof fetch,
      },
      {
        prompt,
        negativePrompt:
          '乱码、伪汉字、无意义文字、无关公式、写实照片、广告海报、黑色背景、logo、水印、稀疏封面、巨大留白、UI界面',
        width: SOURCE_COVER_WIDTH,
        height: SOURCE_COVER_HEIGHT,
        style: 'detailed A4 portrait study cheat sheet',
        quality: 'medium',
      },
    );
    const normalizedImage = await normalizeRequestedImageDimensions(
      image,
      SOURCE_COVER_WIDTH,
      SOURCE_COVER_HEIGHT,
      proxyFetch as typeof fetch,
    );
    const rendered = await imageResultBuffer(normalizedImage);
    const sharp = (await import('sharp')).default;
    const outputBuffer = await sharp(rendered.buffer).png().toBuffer();
    const metadata = await sharp(outputBuffer).metadata();
    if (metadata.width !== SOURCE_COVER_WIDTH || metadata.height !== SOURCE_COVER_HEIGHT) {
      throw new Error(
        `封面尺寸归一化失败：期望 ${SOURCE_COVER_WIDTH}x${SOURCE_COVER_HEIGHT}，实际 ${metadata.width || 'unknown'}x${metadata.height || 'unknown'}。`,
      );
    }
    const courseSegment = safePathSegment(args.course.id, 'course');
    const notebookSegment = safePathSegment(args.notebookId, 'notebook');
    const hashSegment = safePathSegment(args.sourceHash.slice(0, 24), 'source');
    const fileName = `${hashSegment}.png`;
    const outputDir = path.join(SOURCE_COVER_PUBLIC_ROOT, courseSegment, notebookSegment);
    await fs.mkdir(outputDir, { recursive: true });
    await fs.writeFile(path.join(outputDir, fileName), outputBuffer);
    const imagePath = `${SOURCE_COVER_PUBLIC_PREFIX}/${courseSegment}/${notebookSegment}/${fileName}`;

    await args.prisma.notebook.updateMany({
      where: {
        id: args.notebookId,
        ownerId: args.userId,
        courseId: args.course.id,
      },
      data: {
        coverImagePath: imagePath,
        coverSlideJson: toPrismaNullableJson(
          sourceCoverSlideJson({
            sourceTitle: args.sourceTitle,
            sourceHash: args.sourceHash,
            topic: coverComposition.topic,
            imagePath,
            providerId: provider.providerId,
            model: provider.model ?? null,
          }),
        ),
        contentVersion: { increment: 1 },
        updatedAt: new Date(),
      },
    });

    return {
      status: 'generated',
      imagePath,
      providerId: provider.providerId,
      model: provider.model ?? null,
      prompt,
      reason: null,
    };
  } catch (error) {
    return {
      status: 'failed',
      imagePath: null,
      providerId: provider.providerId,
      model: provider.model ?? null,
      prompt,
      reason: error instanceof Error ? error.message : '封面生成失败。',
    };
  }
}
