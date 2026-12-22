// The hand-made map: valleys, peaks, lake, glacier and every place a mission uses.
// x is east, z is south, heights are metres above sea level. The map is 8192 m square, centred on 0,0.
import { clamp, hypot2, noise } from './math.ts';

export const MAP = 8192,
  HALF = 4096,
  N = 2048,
  CELL = 4;
export const LAKE = { x: -1700, z: 620, level: 470, rx: 820, rz: 390, rot: 0.9 };

export interface PathPt {
  x: number;
  z: number;
  y: number;
  w: number;
}
type Raw = [number, number, number, number]; // x, z, floor height, half width
export function curve(raw: Raw[], per = 24): PathPt[] {
  const out: PathPt[] = [];
  for (let i = 0; i < raw.length - 1; i++) {
    const p0 = raw[Math.max(0, i - 1)],
      p1 = raw[i],
      p2 = raw[i + 1],
      p3 = raw[Math.min(raw.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per,
        t2 = t * t,
        t3 = t2 * t;
      const c = (a: number, b: number, d: number, e: number) =>
        0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (3 * b - a - 3 * d + e) * t3);
      out.push({
        x: c(p0[0], p1[0], p2[0], p3[0]),
        z: c(p0[1], p1[1], p2[1], p3[1]),
        y: p1[2] + (p2[2] - p1[2]) * t,
        w: p1[3] + (p2[3] - p1[3]) * t,
      });
    }
  }
  const l = raw[raw.length - 1];
  out.push({ x: l[0], z: l[1], y: l[2], w: l[3] });
  return out;
}
export function nearest(path: PathPt[], x: number, z: number): { d: number; y: number; w: number; t: number } {
  let best = 1e18,
    y = 0,
    w = 0,
    tt = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      b = path[i + 1];
    const ex = b.x - a.x,
      ez = b.z - a.z;
    const t = clamp(((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez), 0, 1);
    const dx = x - a.x - ex * t,
      dz = z - a.z - ez * t,
      d = dx * dx + dz * dz;
    if (d < best) {
      best = d;
      y = a.y + (b.y - a.y) * t;
      w = a.w + (b.w - a.w) * t;
      tt = (i + t) / (path.length - 1);
    }
  }
  return { d: Math.sqrt(best), y, w, t: tt };
}

export const MAIN_VALLEY = curve([
  [-250, 4400, 372, 230],
  [-150, 3200, 396, 250],
  [50, 2300, 420, 330],
  [-650, 1500, 446, 250],
  [-1600, 700, 470, 330],
  [-2300, -200, 500, 210],
  [-2500, -1300, 590, 170],
  [-1900, -2200, 860, 110],
  [-1350, -2650, 1010, 90],
]);
export const EAST_VALLEY = curve([
  [50, 2300, 420, 250],
  [900, 1650, 465, 170],
  [1600, 800, 520, 170],
  [1750, -200, 590, 170],
  [1500, -950, 680, 160],
  [1150, -1500, 800, 190],
  [750, -2100, 990, 230],
  [500, -2550, 1130, 260],
]);
export const GLACIER = curve([
  [1480, -1000, 690, 90],
  [1150, -1500, 830, 190],
  [750, -2100, 1010, 250],
  [520, -2520, 1130, 270],
  [380, -2720, 1230, 190],
]);
export const RIVER = curve([
  [-1420, 760, 469.6, 9],
  [-1190, 1010, 468.6, 9],
  [-920, 1330, 456, 10],
  [-560, 1560, 442, 11],
  [-330, 1930, 428, 11],
  [-330, 2350, 416, 12],
  [-60, 2800, 402, 12],
  [-230, 3300, 390, 13],
  [-230, 4300, 372, 14],
]);
export const CREVASSE = curve([
  [1130, -1660, 0, 13],
  [1030, -1740, 0, 17],
  [900, -1770, 0, 17],
  [790, -1850, 0, 12],
]);

export const PEAKS: [string, number, number, number, number][] = [
  // name, x, z, height added, radius
  ['The Warden', 40, -2900, 620, 900],
  ['Sister', 1500, -2700, 430, 700],
  ['Middle Fell', -500, -400, 210, 900],
  ['West Horn', -3350, -900, 380, 800],
  ['Lake Head', -2900, 1700, 260, 700],
  ['Raven Top', 2900, 300, 300, 800],
  ['South Tor', 1700, 2800, 160, 700],
];

/** Places used by missions. `r` flattens a pad; `shelf` cuts a ledge into a steep face. */
export interface Site {
  x: number;
  z: number;
  r?: number;
  shelf?: number;
  name: string;
}
export const SITES = {
  base: { x: 120, z: 2420, r: 46, name: 'Rescue Base' },
  hospital: { x: -150, z: 2010, r: 30, name: 'Valley Hospital' },
  hut: { x: -1330, z: -2560, r: 36, name: 'High Hut' },
  liftTop: { x: 2310, z: 250, r: 26, name: 'Lift Top Station' },
  liftBase: { x: 1330, z: 1020, r: 24, name: 'Lift Base Station' },
  meadow: { x: -780, z: 1780, r: 26, name: 'Lakeside Meadow' },
  shore: { x: -920, z: 760, r: 14, name: 'East Shore' },
  moor: { x: 1000, z: 1950, r: 12, name: 'South Moor' },
  ravenLow: { x: 2090, z: 560, shelf: 7, name: 'Raven Face, lower ledge' },
  ravenHigh: { x: 2150, z: -120, shelf: 6, name: 'Raven Face, upper ledge' },
  ridge: { x: -560, z: -520, r: 9, name: 'Middle Fell ridge' },
  forestA: { x: -2220, z: 1500, r: 8, name: 'West Wood clearing' },
  forestB: { x: 620, z: 1080, r: 7, name: 'Middle Wood clearing' },
  forestC: { x: -2850, z: 560, r: 7, name: 'Pine Bank clearing' },
  glacierLow: { x: 1290, z: -1290, r: 22, name: 'Glacier tongue' },
  glacierHigh: { x: 610, z: -2330, r: 24, name: 'Upper glacier' },
  hornLedge: { x: -2990, z: -1050, shelf: 7, name: 'West Horn ledge' },
  wardenLedge: { x: 330, z: -2930, shelf: 7, name: 'Warden ledge' },
  upperValley: { x: -2480, z: -1150, r: 20, name: 'Upper valley' },
  avalancheA: { x: -1960, z: -2010, r: 9, name: 'Hut trail, lower' },
  avalancheB: { x: -1800, z: -2180, r: 9, name: 'Hut trail, upper' },
  camp: { x: -520, z: 1010, r: 16, name: 'Middle Wood camp' },
  riverside: { x: -150, z: 3130, r: 12, name: 'South Bridge meadow' },
} satisfies Record<string, Site>;
export type SiteId = keyof typeof SITES;

/** 0 on the shoreline, negative in the lake. */
export function lakeField(x: number, z: number): number {
  const dx = x - LAKE.x,
    dz = z - LAKE.z,
    c = Math.cos(LAKE.rot),
    s = Math.sin(LAKE.rot);
  const u = (dx * c - dz * s) / LAKE.rx,
    v = (dx * s + dz * c) / LAKE.rz;
  return hypot2(u, v) - 1 + noise(x / 330, z / 330) * 0.16 + noise(x / 90, z / 90) * 0.04;
}
