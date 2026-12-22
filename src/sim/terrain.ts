import { CELL, HALF, N } from './layout.ts';
import { clamp, type V3 } from './math.ts';

export const F = 512;
const C = 128,
  CC = 64; // coarse grid for wind: 128 x 128 cells of 64 m

export class Terrain {
  h: Float32Array;
  forest: Uint8Array;
  ice: Uint8Array;
  coarse = new Float32Array(C * C);
  constructor(raw: Uint8Array) {
    const n = N * N,
      h = new Float32Array(n),
      q = new Int32Array(n);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i,
          z = raw[k] | (raw[n + k] << 8),
          d = z & 1 ? -((z + 1) >> 1) : z >> 1;
        const pred = i && j ? q[k - 1] + q[k - N] - q[k - N - 1] : i ? q[k - 1] : j ? q[k - N] : 0;
        q[k] = pred + d;
        h[k] = q[k] * 0.1;
      }
    this.h = h;
    this.forest = raw.slice(n * 2, n * 2 + F * F);
    this.ice = raw.slice(n * 2 + F * F, n * 2 + 2 * F * F);
    const tmp = new Float32Array(C * C);
    for (let j = 0; j < C; j++)
      for (let i = 0; i < C; i++) {
        let s = 0;
        for (let b = 0; b < 16; b += 4) for (let a = 0; a < 16; a += 4) s += h[(j * 16 + b) * N + i * 16 + a];
        tmp[j * C + i] = s / 16;
      }
    for (let j = 0; j < C; j++)
      for (let i = 0; i < C; i++) {
        let s = 0,
          w = 0;
        for (let b = -2; b <= 2; b++)
          for (let a = -2; a <= 2; a++) {
            const x = i + a,
              z = j + b;
            if (x < 0 || z < 0 || x >= C || z >= C) continue;
            s += tmp[z * C + x];
            w++;
          }
        this.coarse[j * C + i] = s / w;
      }
  }
  height(x: number, z: number): number {
    const fi = clamp((x + HALF) / CELL, 0, N - 1.001),
      fj = clamp((z + HALF) / CELL, 0, N - 1.001);
    const i = fi | 0,
      j = fj | 0,
      u = fi - i,
      v = fj - j,
      k = j * N + i,
      h = this.h;
    // Same diagonal as the drawn triangles, so what you see is what you touch
    if (u + v < 1) return h[k] + (h[k + 1] - h[k]) * u + (h[k + N] - h[k]) * v;
    return h[k + N + 1] + (h[k + N] - h[k + N + 1]) * (1 - u) + (h[k + 1] - h[k + N + 1]) * (1 - v);
  }
  normal(x: number, z: number, e = 4): V3 {
    const dx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e),
      dz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
    const l = 1 / Math.sqrt(1 + dx * dx + dz * dz);
    return { x: -dx * l, y: l, z: -dz * l };
  }
  smoothHeight(x: number, z: number): number {
    const fi = clamp((x + HALF) / CC - 0.5, 0, C - 1.001),
      fj = clamp((z + HALF) / CC - 0.5, 0, C - 1.001);
    const i = fi | 0,
      j = fj | 0,
      u = fi - i,
      v = fj - j,
      k = j * C + i,
      c = this.coarse;
    return (c[k] * (1 - u) + c[k + 1] * u) * (1 - v) + (c[k + C] * (1 - u) + c[k + C + 1] * u) * v;
  }
  private sample(m: Uint8Array, x: number, z: number) {
    const i = clamp(((x + HALF) / 16) | 0, 0, F - 1),
      j = clamp(((z + HALF) / 16) | 0, 0, F - 1);
    return m[j * F + i] / 255;
  }
  forestAt(x: number, z: number) {
    return this.sample(this.forest, x, z);
  }
  iceAt(x: number, z: number) {
    return this.sample(this.ice, x, z);
  }
}
