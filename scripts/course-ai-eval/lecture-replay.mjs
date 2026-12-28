#!/usr/bin/env node
/**
 * Opt-in local debugging only. captureLecture() wraps the normal paid service for a
 * sanitized example. The CLI ONLY replays a completed capture, offline and at no API cost.
 * node scripts/course-ai-eval/lecture-replay.mjs CAPTURE_DIR NEW_CLIP.mp4
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';

const root = fileURLToPath(new URL('../../', import.meta.url));
const load = createJiti(import.meta.url, { alias: { '@': root } });
const write = (path, data) => writeFileSync(path, data, { flag: 'wx', mode: 0o600 });

export async function captureLecture(directory) {
  if (process.env.DATABASE_URL) throw Error('requires isolated local service');
  const { generateChatVideo } = await load.import('../../lib/server/chat-video.ts');
  const { makeMotion } = await load.import('../../lib/server/motion-studio.ts');
  const { directVideo } = await load.import('../../lib/server/chat-video-plan.ts');
  const { speakVideo } = await load.import('../../lib/server/chat-video-voice.ts');
  function save(mode, response) {
    if (response.output_text)
      write(join(directory, 'plan.json'), JSON.stringify({ mode, source: response.output_text }));
    return response;
  }
  return {
    generateChatVideo(input, userId, courseId, signal) {
      // Exclusive creation before requesting any billable work.
      mkdirSync(directory, { mode: 0o700 });
      return generateChatVideo(input, userId, courseId, signal, {
        directVideo: async (...args) => save('quick', await directVideo(...args)),
        makeMotion: (client, data, abort, record) =>
          makeMotion(client, data, abort, (response, label) =>
            record(save('motion', response), label),
          ),
        speakVideo: async (...args) => {
          const voices = await speakVideo(...args);
          voices.forEach((voice, i) => write(join(directory, i + '.pcm'), voice));
          return voices;
        },
      });
    },
  };
}

export async function replayLecture(directory, signal = AbortSignal.timeout(180000)) {
  const { encodeFilm, graphPainter, renderVideo } = await load.import(
    '../../lib/server/chat-video-render.ts',
  );
  const { validateVideoPlan } = await load.import('../../lib/server/chat-video-plan.ts');
  const { previewVideo } = await load.import('../../lib/server/chat-video-preview.ts');
  const { prepareMotion } = await load.import('../../lib/server/motion-studio.ts');
  const planFile = join(directory, 'plan.json');
  if (statSync(planFile).size > 1024 * 1024) throw Error('oversized storyboard');
  const { mode, source } = JSON.parse(readFileSync(planFile, 'utf8'));
  if (!['motion', 'quick'].includes(mode) || typeof source !== 'string')
    throw Error('invalid storyboard');
  const scene = mode === 'motion' ? await prepareMotion(source, signal) : null;
  const plan = scene?.plan ?? validateVideoPlan(JSON.parse(source));
  const draw = scene?.draw ?? graphPainter(plan);
  if (!scene && !previewVideo(plan.shots.length, draw, signal)) throw Error('static graph');
  const voices = plan.shots.map((_, i) => {
    const name = join(directory, i + '.pcm');
    if (statSync(name).size > 48000 * 24) throw Error('oversized recording');
    return readFileSync(name);
  });
  return scene
    ? encodeFilm(plan, voices, signal, 0, draw)
    : renderVideo(plan, voices, signal, draw);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [directory, out, ...extra] = process.argv.slice(2);
    if (!directory || !out?.endsWith('.mp4') || extra.length) throw Error('invalid arguments');
    const { seconds, dataBase64 } = await replayLecture(directory);
    write(out, Buffer.from(dataBase64, 'base64'));
    console.log(JSON.stringify({ replayed: true, seconds, apiCalls: 0 }));
  } catch (error) {
    console.error(
      JSON.stringify({ replayed: false, error: error.code ?? 'invalid-capture-or-render-failed' }),
    );
    process.exitCode = 1;
  }
}
