import OpenAI from 'openai';
import { assertUserHasCredits } from './credits';
import { recordLLMUsage } from './llm-usage';
import { getSystemLLMRuntimeConfig } from './system-llm-config';
import { proxyFetch } from './proxy-fetch';
import { modelId } from './chat-video-model';
import {
  directVideo,
  validateVideoPlan,
  visibleVideoReply,
  type VideoContext,
} from './chat-video-plan';
import { previewVideo } from './chat-video-preview';
import { videoUsage } from './chat-video-usage';
import { makeMotion, MotionGenerationError } from './motion-studio';
import { encodeFilm, graphPainter, renderVideo, requireVideoEncoder } from './chat-video-render';
import { speakVideo, configuredVoiceModel } from './chat-video-voice';

export class MovieUnavailable extends Error {
  constructor(
    message: string,
    readonly usage?: ReturnType<typeof videoUsage>,
  ) {
    super(message);
  }
}
// Bound server CPU and memory even when the same action is requested in several tabs.
const rendering = new Set<string>();
export async function generateChatVideo(
  input: VideoContext & { mode?: 'motion' | 'quick' },
  userId: string,
  courseId: string | null,
  abort: AbortSignal,
  services = { directVideo, makeMotion, speakVideo },
) {
  if (rendering.has(userId) || rendering.size >= 2)
    throw new MovieUnavailable('已有视频正在生成，请稍后重试。');
  rendering.add(userId);
  let counters: (() => ReturnType<typeof videoUsage>) | undefined;
  try {
    const context = { question: input.question, reply: visibleVideoReply(input.reply) };
    if (!context.reply) throw new MovieUnavailable('请先让助教解释这道题，再用讲解生成视频。');
    const signal = AbortSignal.any([
      abort,
      AbortSignal.timeout(input.mode === 'quick' ? 155000 : 345000),
    ]);
    const speechModel = configuredVoiceModel();
    const config = await getSystemLLMRuntimeConfig();
    if (!config.apiKey) throw new MovieUnavailable('平台还没有配置视频讲解服务。');
    async function checkCredits() {
      try {
        await assertUserHasCredits(userId);
      } catch {
        throw new MovieUnavailable('请检查账号额度或稍后重试。');
      }
    }
    await checkCredits();
    try {
      await requireVideoEncoder(signal);
    } catch {
      throw new MovieUnavailable('服务端未配置视频编码器，暂时无法制作短片。');
    }
    const client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseUrl,
      fetch: proxyFetch as typeof fetch,
      timeout: 90000,
      maxRetries: 0,
    });
    const usage = {
      userId,
      courseId,
      route: '/api/native/v1/workspace-files',
      source: 'native-chat-video',
      providerId: config.providerId,
      operationCode: 'native_chat_video',
    };
    let storyboardUsage: unknown;
    let speechAttempts = 0;
    const speechUsage: unknown[] = [];
    async function record(response: Awaited<ReturnType<typeof directVideo>>, serviceLabel: string) {
      storyboardUsage = response.usage;
      if (response.usage)
        await recordLLMUsage({
          ...usage,
          serviceLabel,
          modelId,
          modelString: 'openai:' + modelId,
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          cachedInputTokens: response.usage.input_tokens_details?.cached_tokens,
          requestContent: { task: 'chat-video' },
          responseContent: {
            status: response.status,
            inputDetails: response.usage.input_tokens_details,
          },
          skipCreditCharge: !response.output_text?.trim(),
        });
      if (response.status !== 'completed' || !response.output_text)
        throw new MovieUnavailable('分镜未完成，请缩小问题范围再试。');
    }
    async function quick() {
      const response = await services.directVideo(client, context, signal);
      await record(response, '聊天视频分镜');
      try {
        const plan = validateVideoPlan(JSON.parse(response.output_text));
        const draw = graphPainter(plan);
        if (!previewVideo(plan.shots.length, draw, signal)) throw Error('缺少可见变化');
        return { plan, draw, kind: 'quick' as const };
      } catch {
        signal.throwIfAborted();
        throw new MovieUnavailable('坐标图、公式或动画不完整，请简化图形再试。');
      }
    }
    signal.throwIfAborted();
    counters = () => videoUsage(storyboardUsage, speechModel, speechAttempts, speechUsage);
    const scene =
      input.mode === 'quick'
        ? await quick()
        : {
            ...(await services.makeMotion(client, context, signal, record)),
            kind: 'motion' as const,
          };
    const { plan } = scene;
    if (scene.kind === 'motion') await checkCredits();
    let voices: Buffer[] | undefined;
    try {
      voices = await services.speakVideo(
        client,
        plan,
        signal,
        speechModel,
        (tokens) => speechUsage.push(tokens),
        () => speechAttempts++,
      );
    } finally {
      // Include charged attempts even if a recording fails validation.
      // Only provider counters are retained, never scripts or recordings.
      if (voices || speechUsage.length)
        await recordLLMUsage({
          ...usage,
          serviceLabel: '聊天视频旁白',
          modelId: speechModel,
          modelString: 'openai:' + speechModel,
          skipCreditCharge: true,
          requestContent: { shots: plan.shots.length },
          responseContent: {
            completed: !!voices,
            attempts: speechAttempts,
            seconds: voices && voices.reduce((sum, b) => sum + b.length, 0) / 48000,
            usage: speechUsage,
          },
        });
    }
    const clip =
      scene.kind === 'motion'
        ? await encodeFilm(scene.plan, voices, signal, 0, scene.draw)
        : await renderVideo(scene.plan, voices, signal, scene.draw);
    return { ...clip, usage: counters() };
  } catch (e) {
    if (counters) {
      const message =
        e instanceof MovieUnavailable || e instanceof MotionGenerationError
          ? e.message
          : '视频讲解未能完成，请稍后重试。';
      throw new MovieUnavailable(message, counters());
    }
    throw e;
  } finally {
    rendering.delete(userId);
  }
}
