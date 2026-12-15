import OpenAI from 'openai';
import { assertUserHasCredits } from './credits';
import { recordLLMUsage } from './llm-usage';
import { getSystemLLMRuntimeConfig } from './system-llm-config';
import { proxyFetch } from './proxy-fetch';
import { modelId } from './chat-video-model';
import { directVideo, validateVideoPlan, type VideoContext } from './chat-video-plan';
import { makeMotion, MotionGenerationError } from './motion-studio';
import { encodeFilm, renderVideo, requireVideoEncoder } from './chat-video-render';
import { speakVideo, configuredVoiceModel } from './chat-video-voice';

export class MovieUnavailable extends Error {}
// Bound server CPU and memory even when the same action is requested in several tabs.
const rendering = new Set<string>();
export async function generateChatVideo(
  input: VideoContext & { mode?: 'motion' | 'quick' },
  userId: string,
  courseId: string | null,
  abort: AbortSignal,
) {
  if (rendering.has(userId) || rendering.size >= 2)
    throw new MovieUnavailable('已有视频正在生成，请稍后重试。');
  rendering.add(userId);
  try {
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
    async function record(response: Awaited<ReturnType<typeof directVideo>>, serviceLabel: string) {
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
    const context = { question: input.question, reply: input.reply };
    async function quick() {
      const response = await directVideo(client, context, signal);
      await record(response, '聊天视频分镜');
      return { plan: validateVideoPlan(JSON.parse(response.output_text)), draw: undefined };
    }
    const { plan, draw } =
      input.mode === 'quick' ? await quick() : await makeMotion(client, context, signal, record);
    if (draw) await checkCredits();
    const speechUsage: unknown[] = [];
    let voices: Buffer[] | undefined;
    try {
      voices = await speakVideo(client, plan, signal, speechModel, (tokens) =>
        speechUsage.push(tokens),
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
            seconds: voices && voices.reduce((sum, b) => sum + b.length, 0) / 48000,
            usage: speechUsage,
          },
        });
    }
    if (draw) return await encodeFilm(plan, voices, signal, 0, draw);
    return await renderVideo(plan, voices, signal);
  } catch (e) {
    if (e instanceof MotionGenerationError) throw new MovieUnavailable(e.message);
    throw e;
  } finally {
    rendering.delete(userId);
  }
}
