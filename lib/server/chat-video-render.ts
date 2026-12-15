import { videoMath } from './video-math';
import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { VideoPlan } from './chat-video-plan';

const fps = 24,
  width = 1280,
  height = 720;
const palette = { blue: '#73cbff', jade: '#5ee6ca', amber: '#ffcf74', red: '#ff8d84' };
const white = '#f9f8ee',
  muted = '#a2b7cb';
type Track = VideoPlan['tracks'][number];
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const ease = (u: number) => u * u * (3 - 2 * u);
export function interpolate(track: Track, x: number) {
  const pts = track.points;
  if (x <= pts[0].x) return pts[0].y;
  const i = pts.findIndex((p) => p.x >= x);
  if (i < 0) return pts[pts.length - 1].y;
  const a = pts[i - 1],
    b = pts[i],
    dx = b.x - a.x,
    t = (x - a.x) / dx;
  if (!track.smooth) return mix(a.y, b.y, t);
  const secant = (j: number) => (pts[j + 1].y - pts[j].y) / (pts[j + 1].x - pts[j].x);
  function slope(j: number) {
    if (j === 0 || j === pts.length - 1) return secant(i - 1);
    const u = secant(j - 1),
      v = secant(j);
    return u * v <= 0 ? 0 : (2 * u * v) / (u + v);
  }
  return mix(a.y, b.y, ease(t)) + dx * t * (1 - t) * ((1 - t) * slope(i - 1) - t * slope(i));
}
function ticks(min: number, max: number) {
  const base = 10 ** Math.floor(Math.log10((max - min) / 5));
  const d = ([1, 2, 2.5, 5, 10].find((m) => m * base >= (max - min) / 6) ?? 10) * base;
  return Array.from({ length: 7 }, (_, i) =>
    Number(((Math.ceil(min / d) + i) * d).toPrecision(7)),
  ).filter((x) => x <= max);
}
export function drawScene(
  c: SKRSContext2D,
  v: VideoPlan,
  index: number,
  progress: number,
  typeset = videoMath(),
) {
  const s = v.shots[index],
    opening = index === 0 && progress < 0;
  const t = ease(Math.min(1, Math.max(0, progress)));
  const X = (x: number) => 616 + (562 * (x - v.left)) / (v.right - v.left);
  const Y = (y: number) => 509 - (330 * (y - v.bottom)) / (v.top - v.bottom);
  const sky = c.createRadialGradient(965, 265, 15, 965, 265, 990);
  sky.addColorStop(0, '#13384b');
  sky.addColorStop(0.56, '#0c1b31');
  sky.addColorStop(1, '#0a1322');
  c.fillStyle = sky;
  c.fillRect(0, 0, width, height);
  const family =
    '"PingFang SC","Heiti SC","Noto Sans CJK SC","Noto Sans CJK JP","Arial Unicode MS",sans-serif';
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    col: string,
    max: number,
    align: CanvasTextAlign = 'left',
    serif = false,
  ) {
    c.font =
      (serif ? 'bold ' : '') +
      size +
      'px ' +
      (serif ? '"Songti SC","Noto Serif CJK SC",' : '') +
      family;
    c.textAlign = align;
    c.fillStyle = col;
    c.fillText(value, x, y, max);
  }
  function line(x: number, y: number, u: number, w: number, h: string, b = 1) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, w);
    c.strokeStyle = h;
    c.lineWidth = b;
    c.stroke();
  }
  function dot(x: number, y: number, r: number, h: string) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fillStyle = h;
    c.fill();
  }
  c.lineCap = 'round';
  for (let j = 0; j < 3; j++) line(70 + 13 * j, 81, 80 + 13 * j, 70, Object.values(palette)[j], 3);
  text('Syntara   /   视频讲解', 132, 85, 23, muted, 330);
  text(
    String(index + 1).padStart(2, '0') + '    /    ' + String(v.shots.length).padStart(2, '0'),
    1200,
    84,
    22,
    muted,
    135,
    'right',
  );
  const heading = opening ? v.title : s.heading;
  const chunks: string[] = [];
  let remaining = heading;
  while (remaining.length > 10) {
    const pivot = Math.round(remaining.length / Math.ceil(remaining.length / 10));
    const split = remaining.slice(0, 10).search(/[，。！？、]/u) + 1;
    const cut = split >= 3 ? split : pivot;
    chunks.push(remaining.slice(0, cut));
    remaining = remaining.slice(cut);
  }
  chunks.push(remaining);
  for (const [i, chunk] of chunks.entries()) {
    text(
      chunk,
      65,
      (opening ? 313 : 247) + (i - (chunks.length - 1) / 2) * 57,
      53,
      white,
      462,
      'left',
      true,
    );
  }
  if (!opening) {
    line(69, 359, 161, 359, palette.amber, 3);
    if (s.equation.startsWith('$') && s.equation.endsWith('$')) {
      typeset(c, s.equation.slice(1, -1), 66, 430, 43, palette.amber, 'left', 464, 126);
    } else text(s.equation, 66, 438, 45, palette.amber, 464);
  }
  const x0 = X(Math.min(v.right, Math.max(0, v.left))),
    y0 = Y(Math.min(v.top, Math.max(0, v.bottom)));
  for (const x of ticks(v.left, v.right)) {
    line(X(x), 170, X(x), 514, '#ffffff18');
    text(String(x), X(x), 548, 20, muted, 79, 'center');
  }
  for (const y of ticks(v.bottom, v.top)) {
    line(610, Y(y), 1187, Y(y), '#ffffff18');
    text(String(y), 598, Y(y) + 7, 20, muted, 64, 'right');
  }
  line(609, y0, 1196, y0, '#abbfd3b0', 1.8);
  line(x0, 516, x0, 164, '#abbfd3b0', 1.8);
  text(v.xLabel, 1186, 578, 21, muted, 218, 'right');
  text(v.yLabel, 612, 137, 21, muted, 175);
  const tracks = v.tracks.slice(0, s.visible);
  const colWidth = 388 / tracks.length;
  tracks.forEach((tr, i) => {
    const color = palette[tr.color];
    const start = tr.points[0].x,
      end = tr.points[tr.points.length - 1].x;
    dot(809 + i * colWidth, 129, 5, color);
    text(tr.label, 821 + i * colWidth, 136, 21, color, colWidth - 22);
    c.beginPath();
    const xs = tr.smooth
      ? Array.from({ length: 301 }, (_, n) => mix(start, end, n / 300))
      : tr.points.map((p) => p.x);
    xs.forEach((x, j) => {
      const y = Y(interpolate(tr, x));
      if (j) c.lineTo(X(x), y);
      else c.moveTo(X(x), y);
    });
    c.strokeStyle = color + '22';
    c.lineWidth = 11;
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 3.7;
    c.stroke();
  });
  const pts = s.dots.map((d) => {
    const tr = tracks[d.track];
    const x = mix(tr.points[0].x, tr.points[tr.points.length - 1].x, mix(d.from, d.to, t));
    return { x: X(x), y: Y(interpolate(tr, x)), color: palette[d.color], label: d.label };
  });
  if (s.connect) {
    const [a, b] = pts,
      dx = b.x - a.x,
      dy = b.y - a.y;
    if (s.dots[0].track === s.dots[1].track && Math.abs(dx) > 0.01) {
      const scale = 240 / Math.hypot(dx, dy);
      c.save();
      c.beginPath();
      c.rect(609, 164, 587, 352);
      c.clip();
      line(
        a.x - scale * dx,
        a.y - scale * dy,
        b.x + scale * dx,
        b.y + scale * dy,
        palette.amber + 'b0',
        2.5,
      );
      c.restore();
    }
    line(a.x, a.y, b.x, b.y, palette.amber, 3.6);
  }
  pts.forEach(({ x, y, color, label }, j) => {
    c.setLineDash([5, 7]);
    line(x, y, x, y0, color + '80', 1.7);
    c.setLineDash([]);
    const halo = c.createRadialGradient(x, y, 0, x, y, 40);
    halo.addColorStop(0, color + '85');
    halo.addColorStop(1, color + '00');
    c.fillStyle = halo;
    c.fillRect(x - 40, y - 40, 80, 80);
    dot(x, y, 11, '#08172d');
    dot(x, y, 8, color);
    dot(x - 2, y - 2, 2.6, white);
    if (label) {
      const right = x > 1000,
        up = y > 462 || (y > 221 && j % 2 === 0);
      const l = right ? x - 18 : x + 18,
        h = y + (up ? -13 : 29);
      c.font = '21px ' + family;
      const size = Math.min(145, c.measureText(label).width);
      c.fillStyle = '#08172ded';
      c.fillRect(l - (right ? size : 0) - 5, h - 23, size + 10, 31);
      text(label, l, h, 21, color, 145, right ? 'right' : 'left');
    }
  });
  line(68, 599, 1212, 599, '#53718b', 1);
  line(68, 599, 68 + (1144 * (index + t)) / v.shots.length, 599, palette.jade, 2);
  if (!opening) {
    const rows = s.voice.length <= 34 ? [s.voice] : splitCaption(s.voice);
    rows.forEach((row, i) =>
      text(row, 640, 665 + (i - (rows.length - 1) / 2) * 43, 33, white, 1135, 'center'),
    );
  }
}
function splitCaption(value: string) {
  const breaks = Array.from(value.matchAll(/[，。？！；、]/gu), (m) => m.index + 1).filter(
    (i) => i >= value.length - 34 && i <= 34,
  );
  const pivot =
    breaks.sort((a, b) => Math.abs(value.length / 2 - a) - Math.abs(value.length / 2 - b))[0] ??
    Math.ceil(value.length / 2);
  return [value.slice(0, pivot), value.slice(pivot)];
}

const ffmpeg = () => process.env.SYNTARA_FFMPEG_PATH || 'ffmpeg';
export async function requireVideoEncoder(signal: AbortSignal) {
  const { stdout } = await promisify(execFile)(ffmpeg(), ['-hide_banner', '-encoders'], {
    signal,
    timeout: 5000,
  });
  if (!/\blibx264\b/.test(stdout) || !/\baac\b/.test(stdout)) throw Error('缺少视频编码器');
}

export function renderVideo(v: VideoPlan, voices: Buffer[], signal: AbortSignal) {
  const typeset = videoMath();
  return encodeFilm(v, voices, signal, 2 * fps, (ctx, i, t) =>
    drawScene(ctx, v, Math.max(i, 0), t, typeset),
  );
}

export async function encodeFilm(
  v: { title: string; shots: unknown[] },
  voices: Buffer[],
  signal: AbortSignal,
  intro: number,
  draw: (ctx: SKRSContext2D, i: number, t: number) => void,
) {
  if (
    voices.length !== v.shots.length ||
    voices.some((b) => b.length < 24000 || b.length > 48000 * 24 || b.length % 2)
  )
    throw Error('旁白不完整');
  const samples = 48000 / fps;
  const durations = voices.map((b) => Math.ceil(b.length / samples) + 10);
  const pcm = Buffer.concat([
    Buffer.alloc(intro * samples),
    ...voices.map((b, i) => Buffer.concat([b, Buffer.alloc(durations[i] * samples - b.length)])),
  ]);
  if (pcm.length > 48000 * 115) throw Error('旁白过长');
  const dir = await mkdtemp(join(tmpdir(), 'syntara-movie-'));
  try {
    const target = join(dir, 'movie.mp4'),
      audio = join(dir, 'speech.pcm');
    await writeFile(audio, pcm);
    const canvas = createCanvas(width, height),
      ctx = canvas.getContext('2d');
    async function* frames() {
      for (let i = intro ? -1 : 0; i < v.shots.length; i++) {
        const length = i < 0 ? intro : durations[i];
        for (let frame = 0; frame < length; frame++) {
          signal.throwIfAborted();
          draw(ctx, i, i < 0 ? -1 : Math.min(1, frame / (length - 10)));
          yield canvas.data();
        }
      }
    }
    const child = spawn(
      ffmpeg(),
      [
        '-nostdin',
        '-loglevel',
        'error',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgba',
        '-s',
        '1280x720',
        '-r',
        String(fps),
        '-i',
        'pipe:0',
        '-f',
        's16le',
        '-ar',
        '24000',
        '-ac',
        '1',
        '-i',
        audio,
        '-c:v',
        'libx264',
        '-threads',
        '2',
        '-preset',
        'veryfast',
        '-crf',
        '18',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-movflags',
        '+faststart',
        target,
      ],
      { signal, stdio: ['pipe', 'ignore', 'ignore'] },
    );
    const done = new Promise<void>((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(Error('视频编码失败'))));
    });
    try {
      await Promise.all([
        done,
        pipeline(Readable.from(frames(), { highWaterMark: 1 }), child.stdin, { signal }),
      ]);
    } finally {
      if (child.exitCode === null) child.kill();
    }
    const video = await readFile(target);
    if (video.length > 9 * 1024 * 1024) throw Error('视频过大');
    return { title: v.title, seconds: pcm.length / 48000, dataBase64: video.toString('base64') };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
