// Every synthesised effect, as layers that play together.
// tone(from Hz, to Hz, seconds, gain, options) and noise(from Hz, to Hz, seconds, gain, options);
// options: at (delay), wave, type / q (noise filter), attack.
// level balances short sounds against long ones (measured, 50 ms RMS); interval keeps a fast weapon from stacking on itself; vary spreads the pitch a little.
const tone = (from, to, dur, gain, o = {}) => ({
  kind: 'tone',
  from,
  to,
  dur,
  gain,
  at: 0,
  wave: 'sine',
  attack: 0.005,
  ...o,
});
const noise = (from, to, dur, gain, o = {}) => ({
  kind: 'noise',
  from,
  to,
  dur,
  gain,
  at: 0,
  type: 'bandpass',
  q: 1,
  attack: 0.004,
  ...o,
});
const notes = (list, gap, dur, gain, o = {}) =>
  list.map((hz, i) => tone(hz, hz, dur, gain, { at: i * gap, wave: 'triangle', ...o }));

export const SOUNDS = {
  // Hits (layered over hit.wav)
  crit: {
    interval: 0.06,
    buffer: 'hit',
    rate: 1.45,
    gain: 0.3,
    layers: [tone(1400, 2600, 0.08, 0.06, { wave: 'triangle' })],
  },
  kill: {
    interval: 0.05,
    layers: [tone(620, 180, 0.09, 0.09), noise(2200, 1200, 0.05, 0.05, { type: 'lowpass' })],
  },
  bigKill: {
    interval: 0.12,
    buffer: 'hit',
    rate: 0.7,
    gain: 0.32,
    layers: [tone(260, 60, 0.22, 0.2), noise(900, 400, 0.16, 0.12, { type: 'lowpass' })],
  },
  hurt: {
    interval: 0.15,
    layers: [
      tone(180, 70, 0.16, 0.22, { wave: 'square' }),
      noise(700, 400, 0.08, 0.1, { type: 'lowpass' }),
    ],
  },
  down: {
    interval: 1,
    layers: [
      tone(420, 90, 0.6, 0.2, { wave: 'triangle' }),
      noise(500, 200, 0.3, 0.12, { type: 'lowpass' }),
    ],
  },

  // Skills. Each one imitates the object being used.
  sweep: {
    level: 2.5,
    interval: 0.12,
    vary: 0.1,
    layers: [
      noise(500, 2400, 0.16, 0.2, { attack: 0.05, q: 1.4 }),
      tone(210, 150, 0.07, 0.05, { at: 0.1, wave: 'triangle' }),
    ],
  },
  spin: {
    level: 2.7,
    interval: 0.5,
    vary: 0.12,
    layers: [
      noise(900, 2600, 0.12, 0.085, { attack: 0.05, q: 2 }),
      noise(2600, 900, 0.12, 0.06, { at: 0.11, attack: 0.04, q: 2 }),
    ],
  },
  mop: {
    level: 1.5,
    interval: 0.3,
    vary: 0.12,
    layers: [
      noise(420, 1300, 0.26, 0.2, { attack: 0.08, q: 0.8 }),
      tone(330, 560, 0.09, 0.05, { at: 0.12 }),
      tone(420, 760, 0.07, 0.04, { at: 0.2 }),
    ],
  },
  pencil: {
    level: 4.4,
    interval: 0.1,
    vary: 0.12,
    layers: [
      noise(3200, 1500, 0.07, 0.13, { q: 1.6 }),
      tone(1250, 720, 0.05, 0.05, { wave: 'triangle' }),
    ],
  },
  plane: {
    level: 3.1,
    interval: 0.2,
    vary: 0.1,
    layers: [
      noise(5200, 3600, 0.04, 0.09, { type: 'highpass' }),
      noise(1000, 2800, 0.24, 0.08, { at: 0.03, attack: 0.08, q: 2.4 }),
    ],
  },
  slipper: {
    level: 2.8,
    interval: 0.2,
    vary: 0.1,
    layers: [
      noise(380, 900, 0.18, 0.18, { attack: 0.06, q: 1.6 }),
      tone(170, 110, 0.08, 0.1),
      noise(1500, 800, 0.03, 0.12),
    ],
  },
  stapler: {
    level: 3.0,
    interval: 0.09,
    vary: 0.08,
    layers: [
      noise(4200, 3000, 0.018, 0.13, { type: 'highpass' }),
      tone(1900, 900, 0.03, 0.035, { wave: 'square' }),
      noise(1600, 1200, 0.03, 0.08, { at: 0.03 }),
    ],
  },
  staplerHeavy: {
    level: 1.2,
    interval: 0.25,
    layers: [
      noise(1800, 500, 0.12, 0.24),
      tone(240, 60, 0.18, 0.2),
      tone(2400, 1500, 0.12, 0.03, { at: 0.02, wave: 'triangle' }),
    ],
  },
  shotgun: {
    level: 1.8,
    interval: 0.2,
    vary: 0.08,
    layers: [
      noise(1500, 260, 0.14, 0.26, { type: 'lowpass' }),
      tone(190, 65, 0.12, 0.18),
      ...[620, 760, 540].map((hz, i) => tone(hz, hz * 1.5, 0.05, 0.045, { at: 0.05 + i * 0.03 })),
    ],
  },
  bolt: {
    level: 2.1,
    interval: 0.2,
    vary: 0.1,
    layers: [
      noise(6000, 1800, 0.05, 0.16, { type: 'highpass' }),
      tone(1700, 240, 0.16, 0.05, { wave: 'sawtooth' }),
      tone(1130, 180, 0.22, 0.035, { at: 0.03, wave: 'square' }),
      noise(3400, 1400, 0.16, 0.06, { at: 0.06, q: 3 }),
    ],
  },
  coffee: {
    level: 2.8,
    interval: 0.3,
    vary: 0.08,
    layers: [noise(500, 1500, 0.22, 0.11, { attack: 0.09, q: 2 }), tone(300, 520, 0.14, 0.05)],
  },
  coffeeLand: {
    level: 2.1,
    interval: 0.15,
    vary: 0.1,
    layers: [
      noise(2200, 500, 0.24, 0.17, { type: 'lowpass' }),
      tone(380, 130, 0.1, 0.1),
      noise(400, 1200, 0.5, 0.07, { at: 0.1, attack: 0.2, q: 3 }),
    ],
  },
  sock: {
    level: 0.9,
    interval: 1.6,
    vary: 0.14,
    layers: [
      tone(130, 88, 0.2, 0.09, { wave: 'triangle' }),
      tone(155, 235, 0.09, 0.06, { at: 0.17 }),
      noise(300, 220, 0.26, 0.09, { type: 'lowpass' }),
    ],
  },
  rollcall: {
    level: 1.1,
    interval: 0.4,
    layers: [
      noise(3000, 5200, 0.09, 0.1, { q: 1.4 }),
      ...notes([988, 784], 0.09, 0.14, 0.06, { wave: 'sine' }),
    ],
  },
  bookSlam: {
    interval: 0.1,
    vary: 0.08,
    layers: [
      tone(150, 48, 0.2, 0.26),
      noise(1200, 260, 0.13, 0.22, { type: 'lowpass' }),
      noise(3200, 2400, 0.03, 0.08),
    ],
  },
  minion: {
    level: 1.7,
    interval: 0.4,
    vary: 0.05,
    layers: [
      noise(4600, 3000, 0.03, 0.07, { type: 'highpass' }),
      ...notes([659, 784, 1047], 0.055, 0.08, 0.055),
    ],
  },
  lamp: {
    level: 1.0,
    interval: 0.4,
    layers: [
      noise(2600, 2000, 0.02, 0.16),
      tone(1500, 1500, 0.02, 0.05, { wave: 'square' }),
      tone(220, 440, 0.3, 0.05, { at: 0.03, attack: 0.1, wave: 'triangle' }),
    ],
  },
  lampShot: {
    level: 3.2,
    interval: 0.14,
    vary: 0.08,
    layers: [tone(1500, 620, 0.09, 0.035, { wave: 'triangle' }), noise(4200, 2600, 0.04, 0.03)],
  },
  duck: {
    level: 1.8,
    interval: 0.3,
    vary: 0.1,
    layers: [
      tone(620, 400, 0.11, 0.055, { wave: 'sawtooth' }),
      tone(940, 600, 0.11, 0.045, { wave: 'square' }),
      tone(660, 430, 0.13, 0.05, { at: 0.15, wave: 'sawtooth' }),
    ],
  },
  duckPop: {
    level: 1.3,
    interval: 0.12,
    vary: 0.1,
    layers: [
      tone(300, 90, 0.16, 0.2),
      noise(2400, 600, 0.16, 0.18, { type: 'lowpass' }),
      ...notes([1047, 1319, 1568], 0.04, 0.09, 0.04, { at: 0.05 }),
    ],
  },
  boom: {
    interval: 0.12,
    vary: 0.08,
    layers: [tone(170, 40, 0.3, 0.28), noise(1100, 180, 0.32, 0.26, { type: 'lowpass' })],
  },

  // Pickups. gem rises in pitch while a streak lasts (see game.js).
  gem: {
    level: 2.3,
    interval: 0.035,
    layers: [tone(880, 1175, 0.07, 0.05), tone(1760, 2350, 0.05, 0.018, { at: 0.015 })],
  },
  magnet: {
    interval: 0.3,
    layers: [
      tone(300, 1300, 0.42, 0.08, { attack: 0.05 }),
      noise(700, 3600, 0.42, 0.08, { attack: 0.15, q: 2 }),
    ],
  },
  heal: {
    level: 0.9,
    interval: 0.25,
    layers: notes([659, 988], 0.07, 0.14, 0.05, { wave: 'sine' }),
  },
  chest: {
    interval: 0.4,
    layers: [
      noise(900, 400, 0.08, 0.16),
      tone(200, 120, 0.08, 0.1),
      ...notes([523, 659, 784, 1047], 0.075, 0.2, 0.075).map((n) => ({ ...n, at: n.at + 0.09 })),
    ],
  },

  // Menus and progress
  levelUp: {
    interval: 0.4,
    layers: [
      ...notes([523, 659, 784], 0.07, 0.13, 0.09),
      tone(1047, 1047, 0.4, 0.1, { at: 0.21, wave: 'triangle' }),
      tone(1319, 1319, 0.4, 0.05, { at: 0.21 }),
    ],
  },
  cardDeal: {
    level: 2.9,
    interval: 0.1,
    layers: [0, 0.07, 0.14].map((at) => noise(1700, 3400, 0.06, 0.1, { at, attack: 0.02, q: 1.6 })),
  },
  cardHover: {
    level: 4.5,
    interval: 0.05,
    layers: [tone(900, 960, 0.03, 0.022, { wave: 'triangle' })],
  },
  cardPick: {
    level: 1.5,
    interval: 0.15,
    layers: [
      tone(140, 90, 0.09, 0.2),
      noise(1500, 700, 0.05, 0.16),
      ...notes([784, 1175], 0.07, 0.2, 0.06).map((n) => ({ ...n, at: n.at + 0.05 })),
    ],
  },
  ultimate: {
    interval: 0.5,
    layers: [
      tone(110, 55, 0.5, 0.22),
      noise(400, 5000, 0.4, 0.1, { attack: 0.3, q: 1.2 }),
      ...notes([523, 784, 1047, 1568], 0.08, 0.4, 0.08).map((n) => ({ ...n, at: n.at + 0.32 })),
    ],
  },
  tap: {
    level: 3.5,
    interval: 0.04,
    layers: [tone(520, 380, 0.04, 0.06, { wave: 'triangle' }), noise(2400, 1800, 0.015, 0.05)],
  },
  achievement: { interval: 0.5, layers: notes([784, 988, 1175, 1568], 0.07, 0.24, 0.055) },
  taskDone: {
    interval: 0.5,
    layers: [
      tone(130, 70, 0.12, 0.2),
      ...notes([659, 831, 988], 0.08, 0.24, 0.075).map((n) => ({ ...n, at: n.at + 0.06 })),
    ],
  },
  taskFail: { interval: 0.5, layers: notes([392, 330, 262], 0.12, 0.18, 0.07) },
  revive: {
    interval: 0.5,
    layers: [
      noise(500, 3800, 0.5, 0.07, { attack: 0.3, q: 1.5 }),
      ...notes([392, 523, 659, 1047], 0.1, 0.3, 0.08),
    ],
  },
  win: {
    interval: 1,
    layers: [
      ...notes([523, 523, 523, 698], 0.13, 0.16, 0.1),
      ...notes([880, 784, 1047], 0.18, 0.5, 0.1).map((n) => ({ ...n, at: n.at + 0.56 })),
    ],
  },

  // Boss. The rising warning always means "leave the red area"; the strike lands with weight.
  event: {
    interval: 1,
    layers: [
      tone(196, 196, 0.16, 0.09, { wave: 'triangle' }),
      tone(294, 294, 0.28, 0.09, { at: 0.15, wave: 'triangle' }),
    ],
  },
  bossArrive: {
    level: 0.7,
    interval: 1,
    layers: [
      tone(70, 46, 1.1, 0.3, { attack: 0.02 }),
      noise(240, 90, 0.9, 0.24, { type: 'lowpass' }),
      tone(147, 139, 0.9, 0.07, { at: 0.12, attack: 0.05, wave: 'sawtooth' }),
      tone(208, 196, 0.9, 0.05, { at: 0.12, attack: 0.05, wave: 'sawtooth' }),
    ],
  },
  bossCast: {
    interval: 0.35,
    vary: 0.05,
    layers: [
      tone(150, 210, 0.2, 0.1, { attack: 0.05, wave: 'sawtooth' }),
      noise(300, 700, 0.2, 0.08, { attack: 0.08 }),
    ],
  },
  warning: {
    interval: 0.35,
    layers: [
      tone(440, 660, 0.12, 0.06, { wave: 'square' }),
      tone(520, 780, 0.14, 0.06, { at: 0.15, wave: 'square' }),
    ],
  },
  strike: {
    interval: 0.09,
    vary: 0.08,
    layers: [tone(130, 42, 0.26, 0.26), noise(1500, 200, 0.24, 0.24, { type: 'lowpass' })],
  },
  rush: {
    interval: 0.3,
    layers: [noise(200, 1200, 0.5, 0.24, { attack: 0.1, q: 0.8 }), tone(90, 60, 0.4, 0.16)],
  },
  bossDown: {
    interval: 1,
    layers: [
      tone(220, 36, 1.0, 0.3),
      noise(1600, 120, 0.9, 0.28, { type: 'lowpass' }),
      ...notes([523, 659, 784, 1047, 1319], 0.09, 0.5, 0.07).map((n) => ({
        ...n,
        at: n.at + 0.45,
      })),
    ],
  },
  heartbeat: {
    level: 0.5,
    interval: 1.1,
    layers: [tone(66, 44, 0.12, 0.24), tone(60, 40, 0.14, 0.18, { at: 0.2 })],
  },
};

// Loudness of all layers together must leave room for the music and for other effects.
// Filtered noise never reaches its nominal gain.
export function peakGain({ layers, gain = 0, level = 1 }) {
  let peak = 0;
  for (const a of layers) {
    let sum = gain;
    for (const b of layers) if (a.at >= b.at && a.at < b.at + b.dur) sum += b.gain * level * (b.kind === 'noise' ? 0.6 : 1);
    peak = Math.max(peak, sum);
  }
  return peak;
}
