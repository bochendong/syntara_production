#!/usr/bin/env node
/**
 * Offline technical audit of a Syntara chat MP4 or its workspace-files response.
 * node scripts/course-ai-eval/lecture-audit.mjs clip.json [--frames NEW_PRIVATE_DIR]
 * SYNTARA_FFMPEG_PATH selects the same FFmpeg executable as the app.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const fps = 24;
const rate = 24000;
const frameSize = 160 * 90;
const maxBytes = 9 * 1024 * 1024;
const round = (x) => Math.round(x * 1000) / 1000;

function inputClip(input) {
  if (typeof input === 'string') {
    if (statSync(input).size > 14 * 1024 * 1024) throw Error('input-too-large');
    input = readFileSync(input);
  }
  if (Buffer.isBuffer(input)) {
    if (input.toString('ascii', 4, 8) === 'ftyp') return { bytes: input };
    try {
      input = JSON.parse(input.toString('utf8'));
    } catch {
      throw Error('invalid-mp4-or-json');
    }
  }
  const { dataBase64, seconds, timeline } = input?.data ?? input ?? {};
  if (typeof dataBase64 !== 'string' || dataBase64.length > 13e6) throw Error('missing-video');
  const bytes = Buffer.from(dataBase64, 'base64');
  if (bytes.toString('base64') !== dataBase64 || bytes.toString('ascii', 4, 8) !== 'ftyp')
    throw Error('invalid-video');
  return { bytes, seconds, timeline };
}

// Decode both tracks completely. Require fast-start MP4, no URL or external dependencies.
// The 115 s server limit fits in 40 MB of 160x90 grayscale plus 6 MB of mono PCM.
function ffmpeg(input, args, cwd) {
  const binary = process.env.SYNTARA_FFMPEG_PATH || 'ffmpeg';
  const result = spawnSync(
    /[\\/]/.test(binary) ? resolve(binary) : binary,
    [
      '-nostdin',
      '-hide_banner',
      '-nostats',
      '-xerror',
      '-threads',
      '1',
      '-protocol_whitelist',
      'pipe',
      '-f',
      'mov',
      '-i',
      'pipe:0',
      ...args,
    ],
    {
      input,
      cwd,
      stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
      timeout: 120000,
      maxBuffer: 52 * 1024 * 1024,
    },
  );
  if (result.error?.code === 'ENOENT') throw Error('ffmpeg-not-installed');
  if (result.status !== 0 || result.error) throw Error('media-decode-failed');
  return result;
}

function sound(pcm) {
  let active = 0,
    quiet = 0,
    longest = 0,
    peak = 0,
    energy = 0;
  const block = rate / 10;
  for (let i = 0; i < pcm.length; i += block * 2) {
    let sum = 0,
      square = 0,
      n = 0;
    for (let j = i; j < Math.min(pcm.length, i + block * 2); j += 2) {
      const x = pcm.readInt16LE(j) / 32768;
      peak = Math.max(peak, Math.abs(x));
      sum += x;
      square += x * x;
      n++;
    }
    const ac = Math.max(0, square - (sum * sum) / n);
    energy += ac;
    if (ac / n > 1e-5) {
      active += n;
      quiet = 0;
    } else longest = Math.max(longest, (quiet += n));
  }
  return {
    seconds: round(pcm.length / (2 * rate)),
    activeSeconds: round(active / rate),
    longestQuiet: round(longest / rate),
    rmsDbfs: energy ? round(10 * Math.log10((energy * 2) / pcm.length)) : null,
    peakDbfs: peak ? round(20 * Math.log10(peak)) : null,
  };
}

function pictures(pixels) {
  const frames = pixels.length / frameSize;
  let blankFrames = 0,
    captionFrames = 0,
    movingSamples = 0,
    streak = 0,
    longest = 0;
  // Compare at quarter-second intervals. Exclude the progress bar and captions.
  const stride = fps / 4;
  for (let i = 0; i < frames; i++) {
    const off = i * frameSize;
    let low = 255,
      high = 0,
      changed = 0,
      bright = 0;
    for (let k = off; k < off + 160 * 73; k++) {
      low = Math.min(low, pixels[k]);
      high = Math.max(high, pixels[k]);
      if (i && i % stride === 0 && Math.abs(pixels[k] - pixels[k - stride * frameSize]) >= 14)
        changed++;
    }
    for (let k = off + 160 * 77; k < off + frameSize; k++) if (pixels[k] >= 115) bright++;
    if (high - low < 8) blankFrames++;
    if (bright >= 12 && bright < 160 * 13 * 0.65) captionFrames++;
    if (i && i % stride === 0) {
      if (changed >= 6) {
        movingSamples++;
        longest = Math.max(longest, ++streak);
      } else streak = 0;
    }
  }
  return {
    frames,
    seconds: round(frames / fps),
    blankFrames,
    captionFrames,
    movingSamples,
    longestMotionSamples: longest,
  };
}

function shotWindows(timeline, duration) {
  if (!Array.isArray(timeline) || timeline.length < 4 || timeline.length > 12) return null;
  let previous = timeline[0]?.start;
  if (previous !== 0 && previous !== 2) return null;
  for (const shot of timeline) {
    const { start, speechEnd, end } = shot ?? {};
    if (
      ![start, speechEnd, end].every(Number.isFinite) ||
      Math.abs(start - previous) > 0.001 ||
      speechEnd - start < 0.499 ||
      speechEnd - start > 24.001 ||
      end - speechEnd < 10 / fps - 0.001 ||
      end - speechEnd > 11 / fps + 0.001
    )
      return null;
    previous = end;
  }
  return Math.abs(previous - duration) <= 0.001 ? timeline : null;
}

export function auditLecture(input, { framesDir } = {}) {
  const { bytes, seconds, timeline } = inputClip(input);
  if (bytes.length > maxBytes) throw Error('video-too-large');
  const result = ffmpeg(bytes, [
    '-map',
    '0:v:0',
    '-vf',
    'scale=160:90:flags=area',
    '-vsync',
    '0',
    '-pix_fmt',
    'gray',
    '-f',
    'rawvideo',
    'pipe:1',
    '-map',
    '0:a:0',
    '-ar',
    String(rate),
    '-ac',
    '1',
    '-f',
    's16le',
    'pipe:3',
  ]);
  const header = result.stderr.toString().split('Stream mapping:')[0];
  const pixels = result.stdout,
    pcm = result.output[3];
  if (!pixels.length || pixels.length % frameSize || !pcm.length || pcm.length % 2)
    throw Error('incomplete-tracks');
  const video = pictures(pixels);
  const audio = sound(pcm);
  const issues = [];
  if (!/Video: h264\b.*\byuv420p\b.*\b1280x720\b.*\b24(?:\.0+)? fps/.test(header))
    issues.push('expected-h264-720p-24fps');
  if (!/Audio: aac\b.*\b24000 Hz, mono/.test(header)) issues.push('expected-aac-24khz-mono');
  if (video.seconds < 3.6 || video.seconds > 115) issues.push('duration-out-of-bounds');
  if (
    seconds !== undefined &&
    (!Number.isFinite(seconds) || Math.abs(seconds - video.seconds) > 0.05)
  )
    issues.push('declared-duration-mismatch');
  if (Math.abs(audio.seconds - video.seconds) > 0.1) issues.push('audio-video-duration-mismatch');
  if (audio.activeSeconds < video.seconds * 0.1 || audio.longestQuiet > 6)
    issues.push('missing-narration');
  if (video.blankFrames > fps / 2) issues.push('blank-content');
  if (video.longestMotionSamples < 2) issues.push('no-sustained-motion');
  if (video.captionFrames < video.frames * 0.2) issues.push('missing-caption-band');
  const windows = shotWindows(timeline, video.seconds);
  if (timeline !== undefined && !windows) issues.push('invalid-shot-timing');
  const shots = windows?.map(({ start, speechEnd, end }, i) => {
    const part = sound(
      pcm.subarray(2 * Math.round(start * rate), 2 * Math.round(speechEnd * rate)),
    );
    const area = pictures(
      pixels.subarray(Math.round(start * fps) * frameSize, Math.round(end * fps) * frameSize),
    );
    if (part.activeSeconds < 0.1) issues.push('silent-shot-' + (i + 1));
    if (area.captionFrames < area.frames * 0.5) issues.push('missing-caption-' + (i + 1));
    return {
      start: round(start),
      speechEnd: round(speechEnd),
      end: round(end),
      activeSeconds: part.activeSeconds,
      movingSamples: area.movingSamples,
    };
  });
  if (shots && shots.every((shot) => !shot.movingSamples)) issues.push('static-shots');
  if (framesDir) {
    mkdirSync(framesDir, { mode: 0o700 });
    const picks = windows
      ? windows.map((shot) => Math.floor(((shot.start + shot.speechEnd) * fps) / 2))
      : Array.from({ length: 8 }, (_, i) => Math.floor(((i + 0.5) * video.frames) / 8));
    const select = picks.map((i) => 'eq(n\\,' + i + ')').join('+');
    ffmpeg(
      bytes,
      ['-n', '-map', '0:v:0', '-vf', 'select=' + select, '-vsync', '0', 'frame-%02d.png'],
      framesDir,
    );
  }
  return {
    technicalPass: !issues.length,
    requiresContentReview: true,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.length,
    issues,
    video,
    audio,
    shots: shots ?? null,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [filename, flag, framesDir, ...rest] = process.argv.slice(2);
  try {
    if (!filename || rest.length || (flag !== undefined && (flag !== '--frames' || !framesDir)))
      throw Error('usage: lecture-audit.mjs clip.mp4|response.json [--frames NEW_PRIVATE_DIR]');
    const report = auditLecture(filename, { framesDir });
    console.log(JSON.stringify(report, null, 2));
    if (!report.technicalPass) process.exitCode = 1;
  } catch (error) {
    const issue = error.code || error.message;
    console.log(
      JSON.stringify({ technicalPass: false, requiresContentReview: true, issues: [issue] }),
    );
    process.exitCode = 1;
  }
}
