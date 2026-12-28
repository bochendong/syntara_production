import type { SKRSContext2D } from '@napi-rs/canvas';
import { motionPainter, family, type ObserveLabel, type LabelOpacity } from './motion-canvas';
import type { Film } from './motion-director';

export async function compose(v: Film, signal: AbortSignal) {
  const render = await motionPainter(v, signal);
  return (
    c: SKRSContext2D,
    i: number,
    t: number,
    observe?: ObserveLabel,
    opacity?: LabelOpacity,
  ) => {
    render(c, i, t, observe, opacity);
    const voice = v.shots[i].voice;
    const fade = c.createLinearGradient(0, 594, 0, 720);
    fade.addColorStop(0, 'rgba(4,13,26,0)');
    fade.addColorStop(0.38, 'rgba(4,13,26,.87)');
    fade.addColorStop(1, '#040d1a');
    c.fillStyle = fade;
    c.fillRect(0, 594, 1280, 126);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#f9fafb';
    c.font = '34px ' + family;
    let rows = [voice];
    if (voice.length > 34) {
      const middle = voice.length / 2;
      const cuts = Array.from(voice.matchAll(/[，。？！、]/gu), (m) => m.index + 1).filter(
        (x) => Math.max(x, voice.length - x) <= 34,
      );
      const at =
        cuts.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0] ?? Math.ceil(middle);
      rows = [voice.slice(0, at), voice.slice(at)];
    }
    rows.forEach((s, j) => c.fillText(s, 640, 664 + 44 * (j - (rows.length - 1) / 2), 1170));
  };
}
