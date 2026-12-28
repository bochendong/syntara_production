import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';

// Compare the teaching area within each shot. Cuts, captions and the graph's timeline
// can all change while the actual explanation stays frozen.
function moved(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let changes = 0;
  for (let y = 0; y < 590; y += 4) {
    for (let i = y * 1280 * 4; i < (y + 1) * 1280 * 4; i += 16) {
      const delta =
        Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
      if (delta >= 36 && ++changes >= 8) return true;
    }
  }
  return false;
}

/** Render before requesting speech. Still exercise the later shots after detecting motion. */
export function previewVideo(
  shotCount: number,
  draw: (c: SKRSContext2D, i: number, t: number) => void,
  signal: AbortSignal,
) {
  const ctx = createCanvas(1280, 720).getContext('2d');
  let animated = false;
  for (let i = 0; i < shotCount; i++) {
    let previous: Uint8ClampedArray | undefined;
    let changes = 0;
    for (const t of [0, 0.22, 0.5, 0.78, 1]) {
      signal.throwIfAborted();
      draw(ctx, i, t);
      if (animated) continue;
      const pixels = ctx.getImageData(0, 0, 1280, 590).data;
      // A single change at t=1 can just be a cut to the next shot.
      if (previous && moved(previous, pixels) && ++changes >= 2) animated = true;
      previous = pixels;
    }
  }
  return animated;
}
