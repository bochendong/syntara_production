import type OpenAI from 'openai';
import type { SKRSContext2D } from '@napi-rs/canvas';
import type { VideoContext } from './chat-video-plan';
import { previewVideo } from './chat-video-preview';
import { directMotion, film } from './motion-director';
import { compose } from './motion-preview';
import { watchLabels } from './motion-labels';
import type { ObserveLabel } from './motion-canvas';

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
  return prepareMotion(response.output_text, signal);
}

export async function prepareMotion(source: string, signal: AbortSignal) {
  signal.throwIfAborted();
  try {
    const plan = film.parse(JSON.parse(source));
    if (
      plan.shots.reduce((n, s) => n + s.voice.length, 0) > 300 ||
      plan.shots.some((s) => !/[。！？!?]$/u.test(s.voice))
    )
      throw new MotionGenerationError('旁白格式不完整，请重新生成。');

    // Exercise the drawing API locally before paying for narration. No images leave the renderer.
    const render = await compose(plan, signal);
    const watch = watchLabels();
    let previous = 0;
    const animated = previewVideo(
      plan.shots.length,
      (ctx, i, t) => {
        // Sample between the ordinary checks for brief transitions. Only the
        // original samples count toward rejection for repeated obstruction.
        if (t > 0) {
          const mid = (previous + t) / 2;
          render(ctx, i, mid, watch.sample(ctx, i, mid).observe);
        }
        previous = t;
        const labels = watch.sample(ctx, i, t);
        render(ctx, i, t, labels.observe);
        if (labels.overlaps())
          throw new MotionGenerationError('画面中的文字互相遮挡，请减少同屏标注再试。');
      },
      signal,
    );
    if (!animated)
      throw new MotionGenerationError('未生成可见的动画变化，请说明想观察的步骤再试。');
    const opacity = watch.finish();
    const draw = (ctx: SKRSContext2D, i: number, t: number, observe?: ObserveLabel) =>
      render(ctx, i, t, observe, opacity(ctx, i, t));
    return { plan, draw };
  } catch (e) {
    signal.throwIfAborted();
    if (e instanceof MotionGenerationError) throw e;
    throw new MotionGenerationError('动画无法渲染，请重新生成。');
  }
}
