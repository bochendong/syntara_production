import { createCanvas } from '@napi-rs/canvas';
import type OpenAI from 'openai';
import type { VideoContext } from './chat-video-plan';
import { directMotion, film } from './motion-director';
import { compose } from './motion-preview';

type Response = Awaited<ReturnType<typeof directMotion>>;

export class MotionGenerationError extends Error {}

export async function makeMotion(
  client: OpenAI,
  input: VideoContext,
  signal: AbortSignal,
  record: (response: Response, label: string) => Promise<unknown>,
) {
  signal.throwIfAborted();
  const response = await directMotion(client, input, signal);
  await record(response, '动画创作');
  signal.throwIfAborted();
  try {
    const plan = film.parse(JSON.parse(response.output_text));
    if (
      plan.shots.reduce((n, s) => n + s.voice.length, 0) > 300 ||
      plan.shots.some((s) => !/[。！？!?]$/u.test(s.voice))
    )
      throw new MotionGenerationError('旁白格式不完整，请重新生成。');

    // Exercise the drawing API locally before paying for narration. No images leave the renderer.
    const draw = await compose(plan, signal);
    const ctx = createCanvas(1280, 720).getContext('2d');
    for (let i = 0; i < plan.shots.length; i++) {
      for (const t of [0, 0.5, 1]) draw(ctx, i, t);
    }
    return { plan, draw };
  } catch (e) {
    signal.throwIfAborted();
    if (e instanceof MotionGenerationError) throw e;
    throw new MotionGenerationError('动画无法渲染，请重新生成。');
  }
}
