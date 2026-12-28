import type { SKRSContext2D } from '@napi-rs/canvas';
import type { LabelOpacity, ObserveLabel } from './motion-canvas';

function measure(
  ctx: SKRSContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number | undefined,
  runs: boolean,
) {
  const { a, b, c, d, e, f } = ctx.getTransform();
  if (b || c || a <= 0 || d <= 0 || !text.trim()) return;
  const m = ctx.measureText(text);
  const width = Math.min(m.width, maxWidth ?? Infinity) * a;
  const left =
    a * x +
    e -
    width * (ctx.textAlign === 'center' ? 0.5 : ['right', 'end'].includes(ctx.textAlign) ? 1 : 0);
  const right = left + width;
  const top = (y - m.actualBoundingBoxAscent) * d + f;
  const bottom = (y + m.actualBoundingBoxDescent) * d + f;
  const height = bottom - top;
  if (width < 14 || height < 14 || right < 0 || left > 1280 || bottom < 0 || top > 600) return;
  return {
    text,
    runs,
    alpha: ctx.globalAlpha,
    mono: ctx.font.includes('monospace'),
    left,
    right,
    top,
    bottom,
    width,
    height,
    x: (left + right) / 2,
    y: (top + bottom) / 2,
  };
}

type Label = NonNullable<ReturnType<typeof measure>>;
type Frame = { t: number; labels: Label[] };
type Fade = { label: Label; from: number; to: number; crossing?: number; entering?: boolean };

function same(a: Label, b: Label, yTolerance = 3) {
  return (
    a.text === b.text &&
    a.runs === b.runs &&
    a.mono === b.mono &&
    Math.abs(a.x - b.x) < 3 &&
    Math.abs(a.y - b.y) < yTolerance &&
    Math.abs(a.width - b.width) < 3 &&
    Math.abs(a.height - b.height) < 3
  );
}

function overlaps(a: Label, b: Label, horizontal: number, vertical: number) {
  return (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) >=
      horizontal * Math.min(a.width, b.width) &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >= vertical * Math.min(a.height, b.height)
  );
}

const held = (frame: Frame, a: Label) => frame.labels.some((b) => b.alpha === 1 && same(a, b));

// Only retime overlapping fades when both lines were also seen independently
// at full opacity. Independent highlights, shadows and stable text stay intact.
function transitions(frames: Frame[]) {
  const fades: Fade[] = [];
  const settled = frames.filter((f) => f.t >= 0.5);
  for (const [index, frame] of frames.entries()) {
    if (!index || index === frames.length - 1) continue;
    const fading = frame.labels
      .filter((a) => a.alpha > 0 && a.alpha < 1 && a.text.trim().length > 1)
      .map((label) => ({
        label,
        before: frames.findLast((f) => f.t < frame.t && held(f, label)),
        after: frames.find((f) => f.t > frame.t && held(f, label)),
      }))
      .filter(({ before, after }) => !!before !== !!after);
    for (const { label, before, after } of fading) {
      const other = fading.find(
        (b) =>
          !!before !== !!b.before &&
          label.text !== b.label.text &&
          Math.abs(label.alpha + b.label.alpha - 1) <= 0.01 &&
          overlaps(label, b.label, 0.1, 0.7),
      );
      const from = before ?? other?.before,
        to = after ?? other?.after;
      if (from && to) fades.push({ label, from: from.t, to: to.t });
    }
    // A large numeral may travel over a short annotation on its way to a
    // second row. Change only short plain labels held for the whole second
    // half of the shot. Never hide the moving numeral or a code run.
    if (frame.t >= 0.5) continue;
    const before = frames[index - 1],
      after = frames[index + 1];
    for (const label of frame.labels) {
      if (
        label.runs ||
        label.mono ||
        label.alpha < 0.9 ||
        !/^\p{L}[\p{L} ]{1,15}$/u.test(label.text) ||
        !settled.every((f) => held(f, label))
      )
        continue;
      for (const n of frame.labels) {
        if (
          n.runs ||
          n.alpha < 0.7 ||
          !/^\d{1,3}$/u.test(n.text) ||
          n.height < label.height ||
          Math.abs(n.y - label.y) > n.height / 2 ||
          Math.abs(n.x - label.x) > label.width / 2 + n.height * 0.85
        )
          continue;
        const near = (b: Label) =>
          b.text === n.text && b.alpha > 0 && Math.abs(n.x - b.x) < n.height;
        const stationary = (b: Label) => near(b) && Math.abs(n.y - b.y) < n.height;
        if (
          before.labels.some(stationary) ||
          after.labels.some(stationary) ||
          !before.labels.some((b) => near(b) && b.bottom < label.top) ||
          !after.labels.some((b) => near(b) && b.top > label.bottom)
        )
          continue;
        const entering = !frames[0].labels.some((a) => same(a, label));
        fades.push({
          label,
          from: entering ? 0 : before.t,
          to: after.t,
          crossing: frame.t,
          entering,
        });
        break;
      }
    }
  }
  return fades;
}

export function watchLabels() {
  const seen = new Set<string>();
  const shots = new Map<number, Frame[]>();
  const sample = (ctx: SKRSContext2D, shot: number, t: number) => {
    const labels: Label[] = [];
    const frames = shots.get(shot) ?? [];
    frames.push({ t, labels });
    shots.set(shot, frames);
    const observe: ObserveLabel = (...args) => {
      const label = measure(ctx, ...args);
      if (label) labels.push(label);
    };
    return {
      observe,
      overlaps: () => {
        if (!t || t === 1) return false;
        const readable = labels.filter(
          (a) => a.width >= 24 && a.text.trim().length >= 2 && a.alpha >= 0.75,
        );
        const collisions = new Set<string>();
        for (const [i, a] of readable.entries()) {
          for (const b of readable.slice(0, i)) {
            if (a.text !== b.text && overlaps(a, b, 0.28, 0.32))
              collisions.add(JSON.stringify([shot, ...[a.text, b.text].sort()]));
          }
        }
        for (const key of collisions) {
          if (seen.has(key)) return true;
          seen.add(key);
        }
        return false;
      },
    };
  };
  function finish() {
    const rules = new Map(Array.from(shots, ([i, frames]) => [i, transitions(frames)]));
    return (ctx: SKRSContext2D, shot: number, t: number): LabelOpacity | undefined => {
      const active = rules.get(shot)?.filter((f) => f.from < t && t < f.to);
      if (!active?.length) return;
      return (...args) => {
        if (!active.some((f) => f.label.text === args[0])) return;
        const label = measure(ctx, ...args);
        if (!label) return;
        for (const f of active) {
          if (!same(f.label, label, f.entering ? label.height : 3)) continue;
          if (!f.crossing) {
            if (label.alpha === 1) return;
            // Use the upper half of each complementary opacity ramp. The
            // outgoing text clears before any incoming glyphs become visible.
            return Math.max(0, 2 * label.alpha - 1);
          }
          // Leave the middle of the crossing clear for the tile. A new label
          // waits until the tile passes instead of flashing up beforehand.
          const edge =
            t < f.crossing
              ? f.entering
                ? 0
                : (f.crossing - t) / (f.crossing - f.from)
              : (t - f.crossing) / (f.to - f.crossing);
          return label.alpha * Math.min(1, Math.max(0, 3 * edge - 2));
        }
      };
    };
  }
  return { sample, finish };
}
