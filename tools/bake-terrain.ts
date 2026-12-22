// Builds public/terrain.bin: shape the map from the layout, erode it with water, then stamp in the places missions need.
import { gzipSync } from 'node:zlib';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { clamp, fbm, hypot2, lerp, noise, ridged, rng, smooth } from '../src/sim/math.ts';
import {
  CELL,
  CREVASSE,
  EAST_VALLEY,
  GLACIER,
  HALF,
  LAKE,
  MAIN_VALLEY,
  N,
  PEAKS,
  RIVER,
  SITES,
  lakeField,
  nearest,
  type Site,
} from '../src/sim/layout.ts';
import { png } from './png.ts';
import { backdropHeight } from '../src/sim/backdrop.ts';

const t0 = Date.now();
const log = (s: string) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's ' + s);
const M = 1024,
  S = 8;
let h: Float32Array = new Float32Array(M * M);

const CACHE = 'node_modules/.cache/eroded.bin',
  quick = process.argv.includes('--stamps') && existsSync(CACHE);
if (quick) h = new Float32Array(new Uint8Array(readFileSync(CACHE)).buffer);
// 1. Broad shape
if (!quick)
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const x0 = -HALF + i * S,
        z0 = -HALF + j * S;
      const wx = x0 + fbm(x0 / 900, z0 / 900 + 40, 3) * 190,
        wz = z0 + fbm(x0 / 900 + 80, z0 / 900, 3) * 190;
      const a = nearest(MAIN_VALLEY, wx, wz),
        b = nearest(EAST_VALLEY, wx, wz);
      const rise = (n: { d: number; y: number; w: number }) => {
        const d = Math.max(0, n.d - n.w);
        return n.y + 600 * (1 - Math.exp(-((d / 780) ** 1.45)));
      };
      const ha = rise(a),
        hb = rise(b),
        k = 70;
      const m = clamp(0.5 + (0.5 * (hb - ha)) / k, 0, 1);
      let y = lerp(hb, ha, m) - k * m * (1 - m);
      const floor = lerp(b.y, a.y, m),
        up = clamp((y - floor) / 420, 0, 1);
      y += (ridged(wx / 1700, wz / 1700, 5) - 0.4) * 760 * up;
      y += fbm(wx / 300, wz / 300, 3) * 38 * up + fbm(x0 / 130, z0 / 130, 3) * 5;
      for (const [, px, pz, ph, pr] of PEAKS) {
        const d = hypot2(wx - px, wz - pz) / pr;
        if (d < 1.6) y += ph * Math.exp(-d * d * 3.2) * (0.75 + 0.5 * ridged(wx / 380 + px, wz / 380, 4));
      }
      // Raven Face: a long cliff on the east side of the east valley
      const along = smooth(-620, -320, z0) * (1 - smooth(840, 1120, z0));
      if (along > 0) {
        const edge = 2120 + noise(z0 / 210, 5) * 60 + noise(z0 / 60, 9) * 14;
        const c = smooth(edge - 42, edge + 42, x0);
        const foot = 640 + noise(z0 / 160, 2) * 25,
          top = 985 + noise(x0 / 200, z0 / 200) * 40 + Math.max(0, x0 - edge) * 0.2;
        const near = smooth(1780, 2060, x0) * (1 - smooth(2600, 3000, x0)) * along;
        y = lerp(y, lerp(Math.min(y, foot), Math.max(top, y * 0.4 + top * 0.6), c), near);
      }
      const e = smooth(HALF - 620, HALF - 40, Math.max(Math.abs(x0), Math.abs(z0)));
      if (e > 0) y = lerp(y, backdropHeight(x0, z0), e);
      h[j * M + i] = y;
    }
log('shape');

// 2. Water erosion
if (!quick) {
  const r = rng(77),
    DROPS = 520000,
    R = 2;
  const brush: [number, number, number][] = [];
  let bs = 0;
  for (let y = -R; y <= R; y++)
    for (let x = -R; x <= R; x++) {
      const w = Math.max(0, R + 0.5 - hypot2(x, y));
      if (w > 0) {
        brush.push([x, y, w]);
        bs += w;
      }
    }
  for (let d = 0; d < DROPS; d++) {
    let px = r() * (M - 8) + 4,
      py = r() * (M - 8) + 4,
      dx = 0,
      dy = 0,
      v = 1,
      water = 1,
      sed = 0;
    for (let s = 0; s < 48; s++) {
      const ix = px | 0,
        iy = py | 0,
        u = px - ix,
        w = py - iy,
        q = iy * M + ix;
      const a = h[q],
        b = h[q + 1],
        c = h[q + M],
        e = h[q + M + 1];
      const gx = ((b - a) * (1 - w) + (e - c) * w) / S,
        gy = ((c - a) * (1 - u) + (e - b) * u) / S;
      const old = a * (1 - u) * (1 - w) + b * u * (1 - w) + c * (1 - u) * w + e * u * w;
      dx = dx * 0.08 - gx * 0.92;
      dy = dy * 0.08 - gy * 0.92;
      const l = Math.sqrt(dx * dx + dy * dy);
      if (l < 1e-5) break;
      dx /= l;
      dy /= l;
      px += dx;
      py += dy;
      if (px < 4 || py < 4 || px > M - 5 || py > M - 5) break;
      const jx = px | 0,
        jy = py | 0,
        uu = px - jx,
        ww = py - jy,
        p = jy * M + jx;
      const nh = h[p] * (1 - uu) * (1 - ww) + h[p + 1] * uu * (1 - ww) + h[p + M] * (1 - uu) * ww + h[p + M + 1] * uu * ww;
      const dh = nh - old,
        cap = Math.max(-dh, 0.06) * v * water * 0.55;
      if (sed > cap || dh > 0) {
        const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.25;
        sed -= dep;
        h[q] += dep * (1 - u) * (1 - w);
        h[q + 1] += dep * u * (1 - w);
        h[q + M] += dep * (1 - u) * w;
        h[q + M + 1] += dep * u * w;
      } else {
        const er = Math.min((cap - sed) * 0.3, -dh);
        sed += er;
        for (const [bx, by, bw] of brush) h[q + by * M + bx] -= (er * bw) / bs;
      }
      v = Math.sqrt(Math.max(0, v * v - dh * 0.35));
      v = Math.min(v, 6);
      water *= 0.982;
    }
  }
}
log('erosion');

// 3. Loose slopes settle, except hard rock
if (!quick)
  for (let it = 0; it < 6; it++)
    for (let j = 1; j < M - 1; j++)
      for (let i = 1; i < M - 1; i++) {
        const q = j * M + i;
        const x = -HALF + i * S,
          z = -HALF + j * S;
        const hard =
          0.95 +
          smooth(850, 1200, h[q]) * 0.75 +
          (x > 1950 && x < 2350 && z > -700 && z < 1150 ? 5 : 0) +
          noise(x / 170, z / 170) * 0.3;
        for (const o of [1, -1, M, -M]) {
          const df = h[q] - h[q + o] - hard * S;
          if (df > 0) {
            h[q] -= df * 0.22;
            h[q + o] += df * 0.22;
          }
        }
      }

if (!quick) {
  mkdirSync('node_modules/.cache', { recursive: true });
  writeFileSync(CACHE, new Uint8Array(h.buffer));
}

// 4. Upsample to 4 m with fine rock detail
const H = new Float32Array(N * N);
const at = (i: number, j: number) => h[clamp(j, 0, M - 1) * M + clamp(i, 0, M - 1)];
const cub = (a: number, b: number, c: number, d: number, t: number) =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
for (let j = 0; j < N; j++)
  for (let i = 0; i < N; i++) {
    const fi = i / 2,
      fj = j / 2,
      a = Math.floor(fi),
      b = Math.floor(fj),
      u = fi - a,
      v = fj - b;
    const row = (k: number) => cub(at(a - 1, b + k), at(a, b + k), at(a + 1, b + k), at(a + 2, b + k), u);
    let y = cub(row(-1), row(0), row(1), row(2), v);
    const sl = hypot2(at(a + 1, b) - at(a - 1, b), at(a, b + 1) - at(a, b - 1)) / (2 * S);
    const x = -HALF + i * CELL,
      z = -HALF + j * CELL;
    y += (ridged(x / 46, z / 46, 3) - 0.5) * 9 * smooth(0.55, 1.5, sl) + fbm(x / 28, z / 28, 2) * 0.7;
    H[j * N + i] = y;
  }
log('upsample');

// 5. Lake, river, glacier, crevasse, pads and ledges
const ICE = new Uint8Array(N * N);
const each = (x0: number, z0: number, x1: number, z1: number, f: (x: number, z: number, q: number) => void) => {
  const a = clamp(Math.floor((x0 + HALF) / CELL), 0, N - 1),
    b = clamp(Math.ceil((x1 + HALF) / CELL), 0, N - 1),
    c = clamp(Math.floor((z0 + HALF) / CELL), 0, N - 1),
    d = clamp(Math.ceil((z1 + HALF) / CELL), 0, N - 1);
  for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) f(-HALF + i * CELL, -HALF + j * CELL, j * N + i);
};
each(-3000, -500, -500, 1800, (x, z, q) => {
  const f = lakeField(x, z);
  if (f < 0) H[q] = LAKE.level - Math.min(26, 0.4 + -f * 60);
  else if (f < 0.5) {
    const y = lerp(LAKE.level + 0.5 + f * 40, H[q], smooth(0.02, 0.32, f));
    H[q] = lerp(Math.max(LAKE.level + 0.5 + f * 14, y), y, smooth(0.12, 0.5, f));
  }
});
each(-1400, 900, 300, HALF, (x, z, q) => {
  const n = nearest(RIVER, x, z);
  if (n.d > 90 || lakeField(x, z) < 0) return;
  const bed = n.y - 2.6 * (1 - smooth(n.w * 0.4, n.w + 5, n.d)) + 0.7;
  H[q] = lerp(bed, lerp(Math.max(H[q], n.y + 0.9), H[q], smooth(45, 90, n.d)), smooth(n.w, 90, n.d));
});
each(-200, -3300, 1900, -600, (x, z, q) => {
  const n = nearest(GLACIER, x, z),
    w = n.w + noise(x / 120, z / 120) * 26;
  if (n.d > w + 120) return;
  const inside = 1 - smooth(w - 20, w + 100, n.d);
  const surf =
    n.y + 16 * (1 - (n.d / (w + 60)) ** 2) + fbm(x / 70, z / 70, 3) * 5 + Math.sin(n.t * 160 + noise(x / 90, z / 90) * 3) * 1.1;
  H[q] = lerp(H[q], n.d < w ? surf : Math.max(surf, H[q] * 0.5 + surf * 0.5), inside);
  ICE[q] = Math.round(255 * (1 - smooth(w - 24, w + 14, n.d)));
  const c = nearest(CREVASSE, x, z);
  const cw = c.w + noise(x / 26, z / 26) * 4;
  if (c.d < cw + 6) H[q] -= 44 * (1 - smooth(cw - 7, cw + 1, c.d));
});
const heightAt = (x: number, z: number) => {
  const fi = (x + HALF) / CELL,
    fj = (z + HALF) / CELL,
    a = fi | 0,
    b = fj | 0,
    u = fi - a,
    v = fj - b,
    q = b * N + a;
  return lerp(lerp(H[q], H[q + 1], u), lerp(H[q + N], H[q + N + 1], u), v);
};
for (const [id, s] of Object.entries(SITES) as [string, Site][]) {
  if (s.r) {
    let sum = 0,
      c = 0;
    each(s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r, (_x, _z, q) => {
      sum += H[q];
      c++;
    });
    const y = sum / c + (s.r > 25 ? 0.5 : 0),
      out = s.r * 2.2 + 14;
    each(s.x - out, s.z - out, s.x + out, s.z + out, (x, z, q) => {
      H[q] = lerp(y, H[q], smooth(s.r!, out, hypot2(x - s.x, z - s.z)));
    });
  } else if (s.shelf) {
    const y = heightAt(s.x, s.z),
      r = s.shelf;
    each(s.x - 40, s.z - 40, s.x + 40, s.z + 40, (x, z, q) => {
      const d = hypot2(x - s.x, (z - s.z) * 0.75);
      if (d < r) H[q] = y;
      else if (H[q] > y) H[q] = lerp(y + (d - r) * 3.2, H[q], smooth(r, r + 26, d));
      else H[q] = lerp(y, H[q], smooth(r, r + 9, d));
    });
  }
  console.log(id.padEnd(13), heightAt(s.x, s.z).toFixed(0));
}
log('stamps');

// 6. Forest cover, 512 x 512
const F = 512,
  forest = new Uint8Array(F * F);
for (let j = 0; j < F; j++)
  for (let i = 0; i < F; i++) {
    const x = -HALF + (i + 0.5) * 16,
      z = -HALF + (j + 0.5) * 16;
    const y = heightAt(clamp(x, -4090, 4080), clamp(z, -4090, 4080));
    const sx = (heightAt(clamp(x + 8, -4090, 4080), z) - heightAt(clamp(x - 8, -4090, 4080), z)) / 16,
      sz = (heightAt(x, clamp(z + 8, -4090, 4080)) - heightAt(x, clamp(z - 8, -4090, 4080))) / 16;
    const sl = hypot2(sx, sz);
    const line = 930 + noise(x / 400, z / 400) * 70 - sz * 60;
    let f =
      smooth(-0.3, 0.05, fbm(x / 420 + 7, z / 420, 3) + 0.06) *
      (1 - smooth(line - 90, line + 20, y)) *
      (1 - smooth(0.95, 1.45, sl));
    const v = nearest(MAIN_VALLEY, x, z),
      e = nearest(EAST_VALLEY, x, z);
    f *= 0.08 + 0.92 * Math.max(0, Math.min(smooth(v.w * 0.55, v.w * 1.1, v.d), smooth(e.w * 0.5, e.w * 1.1, e.d)));
    for (const id of ['forestA', 'forestB', 'forestC', 'camp'] as const) {
      const s = SITES[id],
        d = hypot2(x - s.x, z - s.z);
      f = Math.max(f, 0.95 * (1 - smooth(150, 240, d)));
    }
    f *= smooth(0.03, 0.09, lakeField(x, z)) * smooth(18, 34, nearest(RIVER, x, z).d);
    forest[j * F + i] = Math.round(255 * clamp(f, 0, 1));
  }

// 7. Save: 16-bit heights stored as differences, which squeeze well
const q16 = new Int32Array(N * N);
for (let i = 0; i < N * N; i++) q16[i] = Math.round(H[i] * 10);
const lo = new Uint8Array(N * N),
  hi = new Uint8Array(N * N);
for (let j = 0; j < N; j++)
  for (let i = 0; i < N; i++) {
    const q = j * N + i,
      L = i ? q16[q - 1] : 0,
      U = j ? q16[q - N] : 0,
      D = i && j ? q16[q - N - 1] : 0;
    const pred = i && j ? L + U - D : i ? L : U;
    let d = q16[q] - pred;
    d = d < 0 ? -2 * d - 1 : 2 * d;
    lo[q] = d & 255;
    hi[q] = (d >> 8) & 255;
  }
const ice1 = new Uint8Array(F * F);
for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) ice1[j * F + i] = ICE[(j * 4 + 2) * N + i * 4 + 2];
const out = gzipSync(Buffer.concat([lo, hi, forest, ice1]), { level: 9 });
mkdirSync('public', { recursive: true });
writeFileSync('public/terrain.bin', out);
log(`saved ${(out.length / 1e6).toFixed(2)} MB`);

// 8. Map picture for people and for the in-game map
if (!process.argv.includes('--stamps') || process.argv.includes('--map')) {
  const P = 1024,
    img = new Uint8Array(P * P * 3);
  for (let j = 0; j < P; j++)
    for (let i = 0; i < P; i++) {
      const q = j * 2 * N + i * 2,
        y = H[q],
        gx = (H[q + (i < P - 1 ? 2 : 0)] - y) / 8,
        gz = (H[q + (j < P - 1 ? 2 * N : 0)] - y) / 8;
      const l = 1 / Math.sqrt(1 + gx * gx + gz * gz),
        sun = clamp((gx * 0.6 + gz * 0.55 + 0.62) * l * 1.15, 0.1, 1.15),
        sl = hypot2(gx, gz);
      const x = -HALF + i * 8,
        z = -HALF + j * 8,
        f = forest[(j >> 1) * F + (i >> 1)] / 255;
      let c = [118, 126, 84];
      const mix = (d: number[], t: number) => {
        c = c.map((v, k) => lerp(v, d[k], t));
      };
      mix([52, 76, 54], f);
      mix([122, 114, 108], smooth(0.6, 1, sl));
      mix([236, 240, 246], smooth(960, 1120, y) * (1 - smooth(1, 1.7, sl)));
      mix([190, 216, 232], ICE[q] / 255);
      if (lakeField(x, z) < 0 || nearest(RIVER, x, z).d < 9) c = [44, 84, 104].map((v) => v / sun);
      for (let k = 0; k < 3; k++) img[(j * P + i) * 3 + k] = clamp(c[k] * sun, 0, 255);
    }
  mkdirSync('shots', { recursive: true });
  writeFileSync('shots/map.png', png(P, P, img));
  log('map');
}
