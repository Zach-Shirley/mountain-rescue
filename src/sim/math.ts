// Small maths kit shared by the simulation. No rendering code in this folder.
export interface V3 {
  x: number;
  y: number;
  z: number;
}
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const hypot2 = (x: number, z: number) => Math.sqrt(x * x + z * z);
export const dist2 = (a: { x: number; z: number }, b: { x: number; z: number }) => hypot2(a.x - b.x, a.z - b.z);
export const dist3 = (a: V3, b: V3) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
/** Move a value toward a goal, independent of step size. */
export const approach = (v: number, goal: number, rate: number, dt: number) => goal + (v - goal) * Math.exp(-rate * dt);
export const moveTo = (v: number, goal: number, maxStep: number) =>
  Math.abs(goal - v) <= maxStep ? goal : v + Math.sign(goal - v) * maxStep;
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
};

/** Seeded random numbers (mulberry32). */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PERM = new Uint8Array(512);
{
  const r = rng(90210);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const GX = new Float64Array(16),
  GZ = new Float64Array(16);
for (let i = 0; i < 16; i++) {
  GX[i] = Math.cos((i / 16) * Math.PI * 2) * 1.42;
  GZ[i] = Math.sin((i / 16) * Math.PI * 2) * 1.42;
}

/** Gradient noise, roughly -1..1. */
export function noise(x: number, z: number): number {
  const xi = Math.floor(x),
    zi = Math.floor(z);
  const xf = x - xi,
    zf = z - zi;
  const X = xi & 255,
    Z = zi & 255;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = zf * zf * zf * (zf * (zf * 6 - 15) + 10);
  const a = PERM[PERM[X] + Z] & 15,
    b = PERM[PERM[X + 1] + Z] & 15;
  const c = PERM[PERM[X] + Z + 1] & 15,
    d = PERM[PERM[X + 1] + Z + 1] & 15;
  const n00 = GX[a] * xf + GZ[a] * zf,
    n10 = GX[b] * (xf - 1) + GZ[b] * zf;
  const n01 = GX[c] * xf + GZ[c] * (zf - 1),
    n11 = GX[d] * (xf - 1) + GZ[d] * (zf - 1);
  return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v);
}
export function fbm(x: number, z: number, oct: number, gain = 0.5): number {
  let a = 1,
    s = 0,
    n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x, z);
    n += a;
    a *= gain;
    x = x * 2.03 + 17.1;
    z = z * 2.03 - 9.7;
  }
  return s / n;
}
/** Ridged noise 0..1, sharp crests. */
export function ridged(x: number, z: number, oct: number): number {
  let a = 0.5,
    s = 0,
    prev = 1,
    n = 0;
  for (let i = 0; i < oct; i++) {
    let r = 1 - Math.abs(noise(x, z));
    r *= r;
    s += r * a * prev;
    n += a;
    prev = r;
    a *= 0.5;
    x = x * 2.07 + 31.3;
    z = z * 2.07 + 11.9;
  }
  return s / n;
}
