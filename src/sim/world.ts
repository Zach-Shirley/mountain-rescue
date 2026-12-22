// Fixed things in the world that you can hit: trees, buildings, the cable car. Same list is used for drawing.
import { CREVASSE, EAST_VALLEY, HALF, LAKE, MAIN_VALLEY, RIVER, SITES, lakeField, nearest, type SiteId } from './layout.ts';
import { clamp, hypot2, noise, rng, type V3 } from './math.ts';
import type { Terrain } from './terrain.ts';

export interface Box {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  yaw: number;
  kind: 'house' | 'barn' | 'church' | 'hospital' | 'hangar' | 'hut' | 'station' | 'pylon' | 'tower';
  tint: number;
}
export interface Wire {
  a: V3;
  b: V3;
}
const TC = 32,
  TN = 256;

export class World {
  terrain: Terrain;
  treeX: Float32Array;
  treeY: Float32Array;
  treeZ: Float32Array;
  treeH: Float32Array;
  treeCount = 0;
  private cellStart: Uint32Array;
  boxes: Box[] = [];
  private boxGrid = new Map<number, Box[]>();
  wires: Wire[] = [];
  /** Highest wire passing within `r` of this spot, or a very low number. */
  wireTop(x: number, z: number, r: number): number {
    let m = -999;
    for (const { a, b } of this.wires) {
      const ex = b.x - a.x,
        ez = b.z - a.z,
        t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
      if ((a.x + ex * t - x) ** 2 + (a.z + ez * t - z) ** 2 < r * r) m = Math.max(m, a.y + (b.y - a.y) * t);
    }
    return m;
  }
  /** Where cable-car cabins hang. */
  cabins: V3[] = [];
  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.placeBuildings();
    const cap = 130000,
      tx = new Float32Array(cap),
      tz = new Float32Array(cap),
      th = new Float32Array(cap);
    const r = rng(4411),
      step = 13;
    let n = 0;
    const keep = Object.values(SITES) as { x: number; z: number; r?: number; shelf?: number }[];
    for (let z = -HALF + 40; z < HALF - 40; z += step)
      for (let x = -HALF + 40; x < HALF - 40; x += step) {
        const a = r(),
          b = r(),
          c = r(),
          d = r();
        const px = x + a * step,
          pz = z + b * step;
        let f = terrain.forestAt(px, pz);
        if (f > 0.4) f = 0.55 + f * 0.45;
        if (c > f * 0.92 || n >= cap) continue;
        if (keep.some((s) => hypot2(px - s.x, pz - s.z) < (s.r ?? s.shelf ?? 0) + 5)) continue;
        if (this.boxesNear(px, pz).some((q) => hypot2(px - q.x, pz - q.z) < q.hx + q.hz + 4)) continue;
        tx[n] = px;
        tz[n] = pz;
        th[n] = 9 + d * 11 * (0.6 + 0.4 * f) + noise(px / 90, pz / 90) * 3;
        n++;
      }
    // bucket trees by cell
    const count = new Uint32Array(TN * TN + 1),
      cell = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      cell[i] = this.cell(tx[i], tz[i]);
      count[cell[i] + 1]++;
    }
    for (let i = 0; i < TN * TN; i++) count[i + 1] += count[i];
    this.cellStart = count.slice();
    this.treeX = new Float32Array(n);
    this.treeY = new Float32Array(n);
    this.treeZ = new Float32Array(n);
    this.treeH = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = count[cell[i]]++;
      this.treeX[k] = tx[i];
      this.treeZ[k] = tz[i];
      this.treeH[k] = th[i];
      this.treeY[k] = terrain.height(tx[i], tz[i]) - 0.4;
    }
    this.treeCount = n;
  }
  private cell(x: number, z: number) {
    return clamp(((z + HALF) / TC) | 0, 0, TN - 1) * TN + clamp(((x + HALF) / TC) | 0, 0, TN - 1);
  }
  forTrees(x: number, z: number, rad: number, f: (i: number, d: number) => void) {
    const a = clamp(((x - rad + HALF) / TC) | 0, 0, TN - 1),
      b = clamp(((x + rad + HALF) / TC) | 0, 0, TN - 1),
      c = clamp(((z - rad + HALF) / TC) | 0, 0, TN - 1),
      d = clamp(((z + rad + HALF) / TC) | 0, 0, TN - 1);
    for (let j = c; j <= d; j++)
      for (let i = a; i <= b; i++)
        for (let k = this.cellStart[j * TN + i]; k < this.cellStart[j * TN + i + 1]; k++) {
          const q = hypot2(this.treeX[k] - x, this.treeZ[k] - z);
          if (q <= rad) f(k, q);
        }
  }
  private boxKey(x: number, z: number) {
    return Math.floor((x + HALF) / 64) * 200 + Math.floor((z + HALF) / 64);
  }
  boxesNear(x: number, z: number): Box[] {
    return this.boxGrid.get(this.boxKey(x, z)) ?? [];
  }
  private add(kind: Box['kind'], x: number, z: number, hx: number, hy: number, hz: number, yaw: number, tint = 0, y?: number) {
    const b: Box = { kind, x, z, hx, hy, hz, yaw, tint, y: (y ?? this.terrain.height(x, z)) + hy };
    this.boxes.push(b);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const k = this.boxKey(x + i * 64, z + j * 64);
        let l = this.boxGrid.get(k);
        if (!l) this.boxGrid.set(k, (l = []));
        l.push(b);
      }
  }
  private placeBuildings() {
    const t = this.terrain,
      S = SITES;
    this.add('hangar', S.base.x + 34, S.base.z + 6, 11, 4.5, 15, 0.12);
    this.add('tower', S.base.x + 30, S.base.z - 24, 3.4, 5.5, 3.4, 0.12);
    this.add('hospital', S.hospital.x - 36, S.hospital.z - 4, 13, 7, 21, 0);
    this.add('hut', S.hut.x - 27, S.hut.z - 8, 7, 4, 10, 0.5);
    this.add('station', S.liftTop.x + 22, S.liftTop.z - 14, 9, 5, 9, -0.7);
    this.add('station', S.liftBase.x + 19, S.liftBase.z + 12, 9, 5, 9, -0.7);
    this.add('church', -20, 2215, 5, 5, 10, 0.4);
    // Village houses follow three lanes
    const r = rng(318);
    const taken: [number, number, number][] = [
      [S.base.x, S.base.z, 74],
      [S.hospital.x, S.hospital.z, 62],
      [-20, 2215, 22],
      [S.riverside.x, S.riverside.z, 40],
      [S.moor.x, S.moor.z, 40],
    ];
    const lanes: [number, number, number, number, number][] = [
      [-210, 2240, 250, 2130, 26],
      [40, 2010, 330, 2330, 20],
      [-120, 2620, 260, 2740, 16],
      [-560, 1760, -300, 2140, 12],
      [60, 1900, 760, 1720, 16],
      [-90, 3040, -20, 3420, 10],
    ];
    for (const [x0, z0, x1, z1, n] of lanes) {
      const a = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i < n; i++) {
        const k = (i + r() * 0.5) / n,
          side = i % 2 ? 1 : -1,
          off = 15 + r() * 12;
        const x = x0 + (x1 - x0) * k + Math.cos(a) * off * side,
          z = z0 + (z1 - z0) * k - Math.sin(a) * off * side;
        const w = r(),
          yaw = a + (r() - 0.5) * 0.3 + (r() > 0.6 ? Math.PI / 2 : 0);
        const nr = nearest(RIVER, x, z);
        if (nr.d < nr.w + 16 || taken.some((q) => hypot2(q[0] - x, q[1] - z) < q[2])) continue;
        taken.push([x, z, 19]);
        this.add(w > 0.85 ? 'barn' : 'house', x, z, 4 + r() * 1.6, 3.2 + r() * 1.3, 5 + r() * 2.4, yaw, r());
      }
    }
    // Cable car: two stations, pylons between, and a wire
    const A = S.liftBase,
      B = S.liftTop,
      pts: V3[] = [];
    for (const k of [0, 0.24, 0.5, 0.88, 1]) {
      const x = A.x + 19 + (B.x + 22 - A.x - 19) * k,
        z = A.z + 12 + (B.z - 14 - A.z - 12) * k,
        g = t.height(x, z),
        h = k === 0 || k === 1 ? 9 : 30;
      if (h === 30) this.add('pylon', x, z, 1, 15, 1, 0.9);
      pts.push({ x, y: g + h, z });
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i],
        b = pts[i + 1],
        L = hypot2(b.x - a.x, b.z - a.z),
        sag = L * 0.025;
      let prev = a;
      for (let k = 1; k <= 8; k++) {
        const q = k / 8,
          p = { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q - 4 * sag * q * (1 - q), z: a.z + (b.z - a.z) * q };
        this.wires.push({ a: prev, b: p });
        if (k === 4) this.cabins.push({ x: p.x, y: p.y, z: p.z });
        prev = p;
      }
    }
  }
  /** Ground or water surface. */
  surface(x: number, z: number): number {
    const h = this.terrain.height(x, z);
    return this.isLake(x, z) ? Math.max(h, LAKE.level) : h;
  }
  isLake(x: number, z: number) {
    return (
      this.terrain.height(x, z) < LAKE.level &&
      Math.abs(x - LAKE.x) < 1000 &&
      Math.abs(z - LAKE.z) < 1000 &&
      lakeField(x, z) < 0.02
    );
  }
  snowAt(x: number, z: number, extra = 0) {
    return this.terrain.iceAt(x, z) > 0.4 || this.terrain.height(x, z) > 1010 - extra * 700;
  }
}
export function siteV(w: World, id: SiteId): V3 {
  const s = SITES[id];
  return { x: s.x, y: w.surface(s.x, s.z), z: s.z };
}
export function crevassePoint(w: World, t: number): V3 {
  const p = CREVASSE[Math.round(t * (CREVASSE.length - 1))];
  return { x: p.x, y: w.terrain.height(p.x, p.z), z: p.z };
}
export { MAIN_VALLEY, EAST_VALLEY };
