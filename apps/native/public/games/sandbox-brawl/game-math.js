const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PI = Math.PI, HP_ = PI / 2, TAU = PI * 2;

export { clamp, HP_, PI, TAU, rnd };
