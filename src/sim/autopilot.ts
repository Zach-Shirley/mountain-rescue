// A test pilot that flies whole missions through the same sticks a player uses.
// "clean" has steady hands. "keys" presses keyboard keys with a normal reaction time.
// "sloppy" reacts late, misjudges position, and sometimes keeps holding a key too long.
import { AIRCRAFT } from './aircraft.ts';
import { DT, aglOf, assistTop, goalOf, washFloor, type Game, type Goal } from './game.ts';
import { G, massOf, type Input } from './heli.ts';
import { HALF, SITES } from './layout.ts';
import { clamp, dist2, hypot2, noise, rng, wrapAngle, type V3 } from './math.ts';
import { KeyStick } from './stick.ts';
import { cableMax, hookPos, winchPoint } from './winch.ts';
import type { World } from './world.ts';

export type Hands = 'clean' | 'keys' | 'sloppy';
const RC = 128,
  RN = 64;
let topCache: Float32Array | null = null;
function tops(w: World) {
  if (topCache) return topCache;
  const t = new Float32Array(RN * RN);
  for (let j = 0; j < RN; j++)
    for (let i = 0; i < RN; i++) {
      let m = 0;
      for (let b = -16; b <= RC + 16; b += 16)
        for (let a = -16; a <= RC + 16; a += 16) m = Math.max(m, w.terrain.height(-HALF + i * RC + a, -HALF + j * RC + b));
      t[j * RN + i] = m;
    }
  return (topCache = t);
}
/** Cheapest way there that stays under the cloud, preferring low ground. */
export function route(w: World, from: V3, to: V3, ceil: number): { x: number; z: number }[] {
  const T = tops(w),
    c = (v: number) => clamp(Math.floor((v + HALF) / RC), 0, RN - 1),
    s = c(from.z) * RN + c(from.x),
    e = c(to.z) * RN + c(to.x);
  const cost = new Float32Array(RN * RN).fill(1e9),
    prev = new Int32Array(RN * RN).fill(-1),
    done = new Uint8Array(RN * RN);
  cost[s] = 0;
  const open = [s];
  while (open.length) {
    let bi = 0,
      bf = 1e18;
    for (let i = 0; i < open.length; i++) {
      const k = open[i],
        f = cost[k] + Math.hypot((k % RN) - (e % RN), ((k / RN) | 0) - ((e / RN) | 0));
      if (f < bf) {
        bf = f;
        bi = i;
      }
    }
    const k = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    if (k === e) break;
    if (done[k]) continue;
    done[k] = 1;
    const i = k % RN,
      j = (k / RN) | 0;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        if (!a && !b) continue;
        const x = i + a,
          z = j + b;
        if (x < 1 || z < 1 || x > RN - 2 || z > RN - 2) continue;
        const q = z * RN + x;
        if (done[q]) continue;
        const over = T[q] + 60 - ceil,
          up = Math.max(0, T[q] - T[k]);
        const n = cost[k] + Math.hypot(a, b) * (1 + (over > 0 ? 6 + over * 0.05 : 0)) + up * 0.006;
        if (n < cost[q]) {
          cost[q] = n;
          prev[q] = k;
          open.push(q);
        }
      }
  }
  const out: { x: number; z: number }[] = [];
  let k = e;
  while (k !== s && k >= 0) {
    out.push({ x: -HALF + (k % RN) * RC + RC / 2, z: -HALF + ((k / RN) | 0) * RC + RC / 2 });
    k = prev[k];
  }
  out.reverse();
  if (out.length) out[out.length - 1] = { x: to.x, z: to.z };
  else out.push({ x: to.x, z: to.z });
  return out;
}

export class Pilot {
  hands: Hands;
  w: World;
  r: () => number;
  private key = new KeyStick();
  private next = 0;
  private queue: { t: number; i: Input }[] = [];
  /** What it is pressing right now. */ raw: Input = { pitch: 0, roll: 0, yaw: 0, climb: 0, winch: 0, drop: false };
  private cur: Input = { ...this.raw };
  private path: { x: number; z: number }[] = [];
  private pathFor = '';
  private pathAt = -99;
  private seed: number;
  private spot: V3 | null = null;
  private spotFor = '';
  private refuel = false;
  private lean = { x: 0, z: 0 };
  private sweep = 0;
  private high = 0;
  note = '';
  constructor(w: World, hands: Hands, seed = 1) {
    this.w = w;
    this.hands = hands;
    this.seed = seed;
    this.r = rng(seed * 7919 + 13);
  }

  /** Call once per step. */
  fly(g: Game): Input {
    const H = this.hands;
    if (g.t >= this.next) {
      const gap = H === 'clean' ? 0.05 : H === 'keys' ? 0.16 : 0.24 + this.r() * 0.12;
      this.next = g.t + gap;
      if (H === 'sloppy' && this.r() < 0.012) this.next += 0.9; // looked away
      const want = this.decide(g);
      this.queue.push({ t: g.t + (H === 'clean' ? 0 : H === 'keys' ? 0.14 : 0.3), i: want });
    }
    while (this.queue.length && this.queue[0].t <= g.t) this.raw = this.queue.shift()!.i;
    if (H === 'clean') {
      this.cur = this.raw;
      return this.cur;
    }
    return this.key.update(this.raw, DT, g.precise);
  }

  private clear(x: number, z: number, r: number) {
    let m = this.w.surface(x, z);
    for (let a = 0; a < 8; a++) m = Math.max(m, this.w.surface(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r));
    this.w.forTrees(x, z, r, (i) => {
      m = Math.max(m, this.w.treeY[i] + this.w.treeH[i]);
    });
    for (const b of this.w.boxesNear(x, z)) if (hypot2(b.x - x, b.z - z) < r + b.hx + b.hz) m = Math.max(m, b.y + b.hy + 2);
    return Math.max(m, this.w.wireTop(x, z, r + 6) + 3);
  }
  private landing(p: V3, r: number, rotor: number): V3 {
    let best: V3 | null = null,
      bs = 1e9;
    for (const d of [11, 16, 22, 28])
      for (let a = 0; a < 12; a++) {
        const x = p.x + Math.cos(a * 0.5236) * d,
          z = p.z + Math.sin(a * 0.5236) * d;
        if (d > r + 12) continue;
        const n = this.w.terrain.normal(x, z, 5);
        if (this.w.isLake(x, z)) continue;
        let s = (1 - n.y) * 900 + d * 0.15;
        s += Math.max(0, this.clear(x, z, rotor + 4) - this.w.surface(x, z) - 1) * 3;
        if (s < bs) {
          bs = s;
          best = { x, y: this.w.surface(x, z), z };
        }
      }
    return best ?? p;
  }

  private decide(g: Game): Input {
    const h = g.heli,
      w = this.w,
      A = AIRCRAFT[h.type],
      out: Input = { pitch: 0, roll: 0, yaw: 0, climb: 0, winch: 0, drop: false };
    let goal: Goal = goalOf(g, w);
    const wi = g.winch,
      agl = aglOf(g, w),
      slop = this.hands === 'sloppy' ? 1.5 : this.hands === 'keys' ? 0.5 : 0;
    const ex = noise(g.t * 0.21, this.seed * 9.1) * slop,
      ez = noise(this.seed * 5.3, g.t * 0.21) * slop;
    const busy = goal.kind === 'winch' && g.people.some((p) => p.state === 'onhook');
    // Fuel sense
    const fb = dist2(h.p, SITES.base) < dist2(h.p, SITES.hut) || g.weather.cloud < 1100 ? ('base' as const) : ('hut' as const),
      rate = A.burn * 0.95,
      need = rate * ((dist2(h.p, SITES[fb]) * 1.35) / 32 + 110);
    if (h.fuel < need && !busy) this.refuel = true;
    if (this.refuel && h.settled > 0.5 && h.fuel > A.fuel * 0.92) this.refuel = false;
    if (this.refuel && !busy)
      goal = {
        kind: 'deliver',
        id: fb,
        p: { x: SITES[fb].x, y: w.surface(SITES[fb].x, SITES[fb].z), z: SITES[fb].z },
        r: 40,
        name: 'Refuel',
      };
    this.note = goal.kind + ' ' + goal.id;

    let tx = goal.p.x,
      tz = goal.p.z,
      hover = 0,
      land = false,
      cable = 0,
      useHook = false;
    const gy = goal.p.y;
    if (goal.kind === 'home' && h.grounded) return out;
    if (goal.kind === 'deliver' || goal.kind === 'home') {
      land = true;
    } else if (goal.kind === 'land') {
      const k = goal.id;
      if (this.spotFor !== k) {
        this.spot = this.landing(goal.p, 14, A.rotor);
        this.spotFor = k;
      }
      const pp = g.people.find((p) => p.id === goal.id)!;
      if (pp.state === 'walking') return out;
      tx = this.spot!.x;
      tz = this.spot!.z;
      land = true;
    } else if (goal.kind === 'winch' || goal.kind === 'sling') {
      useHook = true;
      const p = g.people.find((q) => q.id === goal.id);
      if (p?.cabin) {
        tx = p.home.x;
        tz = p.home.z;
      } else if (p) {
        tx += p.v.x * 1.2;
        tz += p.v.z * 1.2;
      }
      let c = this.clear(goal.p.x, goal.p.z, A.rotor + 4);
      for (const l of w.wires) if (dist2(l.a, goal.p) < 60) c = Math.max(c, Math.max(l.a.y, l.b.y));
      const lo = goal.kind === 'winch' ? washFloor(g) + 6 + slop * 1.5 : 14,
        raft = p?.raft ? 17 * A.wash + 5 : 0;
      hover = Math.min(Math.max(lo, raft, c - gy + 9 + slop), cableMax(h) - 3);
      cable = 1;
    } else if (goal.kind === 'place') {
      useHook = true;
      hover = Math.max(wi.len + 10, 20);
      cable = 2;
    } else if (goal.kind === 'water') {
      useHook = true;
      hover = 22;
      cable = 1;
    } else if (goal.kind === 'fire') {
      useHook = true;
      hover = 34 * Math.max(1, A.wash * 0.8);
      cable = 3;
    } else if (goal.kind === 'search') {
      this.sweep += this.hands === 'clean' ? 0.0032 : 0.008;
      const rr = goal.r * (0.35 + 0.45 * Math.abs(Math.sin(this.sweep * 0.31)));
      tx += Math.cos(this.sweep) * rr;
      tz += Math.sin(this.sweep) * rr;
      hover = 75;
    }

    if (busy) {
      // someone on the line: stay put and reel in
      out.winch = 1;
      const p = g.people.find((q) => q.state === 'onhook')!;
      const c = this.clear(h.p.x, h.p.z, A.rotor + 3);
      const vy = clamp((Math.max(c + 8, p.home.y + hover) - h.p.y) * 0.4, -1, 2);
      this.drive(
        g,
        out,
        clamp((p.home.x - winchPoint(h).x) * (p.cabin || p.raft ? 0 : 0.25), -2, 2),
        clamp((p.home.z - winchPoint(h).z) * (p.cabin || p.raft ? 0 : 0.25), -2, 2),
        vy,
        null,
      );
      return out;
    }
    if (useHook && wi.len > 8) {
      const a = winchPoint(h),
        k = hookPos(wi);
      this.lean.x += (clamp(k.x - a.x, -9, 9) - this.lean.x) * 0.04;
      this.lean.z += (clamp(k.z - a.z, -9, 9) - this.lean.z) * 0.04;
      tx -= this.lean.x;
      tz -= this.lean.z;
    } else this.lean.x = this.lean.z = 0;
    const wp = useHook ? winchPoint(h) : h.p,
      px = wp.x + ex,
      pz = wp.z + ez,
      far = hypot2(tx - px, tz - pz);
    if (goal.kind === 'search') {
      // fly the circle
      const c = this.clear(h.p.x + h.v.x * 3, h.p.z + h.v.z * 3, 40),
        ceil = g.weather.cloud - 20;
      const vy = clamp((Math.min(c + 70, Math.max(ceil, c + 30)) - h.p.y) * 0.4, -5, 8);
      if (dist2(h.p, goal.p) < goal.r * 1.3) {
        const q = Math.max(1, far),
          sp = Math.min(16, far * 0.3);
        this.drive(g, out, ((tx - px) / q) * sp, ((tz - pz) / q) * sp, vy, Math.atan2(tx - px, -(tz - pz)));
        if (wi.len > 2) out.winch = 1;
        return out;
      }
      tx = goal.p.x;
      tz = goal.p.z;
    }
    const d = hypot2(tx - px, tz - pz);
    // Get the line in before travelling
    const carrying = goal.kind === 'place' || goal.kind === 'fire';
    let hold = false;
    if (d > 30 && !carrying && wi.len > 2.9) {
      out.winch = 1;
      if (wi.len > 9) hold = true;
    }
    if (carrying && wi.len > 13 && d > 25) out.winch = 1;
    if (d > 60 || hold) {
      {
        const c = this.clear(h.p.x, h.p.z, A.rotor + 6),
          up = h.p.y - c - (carrying ? wi.len : 0);
        this.high = h.grounded || up < 3 ? 1 : up > 9 ? 0 : this.high;
        if (this.high) {
          this.drive(g, out, 0, 0, 5, null);
          return out;
        }
      }
      if (hold) {
        this.drive(g, out, 0, 0, this.clear(h.p.x, h.p.z, A.rotor + 5) + 8 > h.p.y ? 2 : 0, null);
        return out;
      }
      const key = goal.kind + goal.id;
      if (this.pathFor !== key || g.t - this.pathAt > 12) {
        this.path = route(w, h.p, { x: tx, y: 0, z: tz }, g.weather.cloud);
        this.pathFor = key;
        this.pathAt = g.t;
      }
      while (this.path.length > 1 && dist2(this.path[0], h.p) < 150) this.path.shift();
      const n = this.path[0] ?? { x: tx, z: tz },
        want = Math.atan2(n.x - h.p.x, -(n.z - h.p.z)),
        off = Math.abs(wrapAngle(want - h.yaw));
      const frail = g.people.some((p) => p.fragile && p.state === 'aboard');
      const sp0 = hypot2(h.v.x, h.v.z);
      let c = 0;
      for (let s = 0; s <= 11; s += 1) {
        const k = Math.min(d, sp0 * s + 12),
          dx = Math.sin(h.yaw),
          dz = -Math.cos(h.yaw),
          mix = Math.min(1, s / 5),
          ux = dx * (1 - mix) + Math.sin(want) * mix,
          uz = dz * (1 - mix) - Math.cos(want) * mix;
        c = Math.max(c, this.clear(h.p.x + ux * k, h.p.z + uz * k, 22) - Math.max(0, s - 3) * 5);
      }
      if (d < 260) c = Math.max(c, gy + hover - 30);
      const alt = Math.max(
        c + 32 + slop * 4 + (carrying ? wi.len : 0),
        Math.min(c + 60 + (carrying ? wi.len : 0), g.weather.cloud - 25),
      );
      const alt2 = land && d < 700 ? Math.min(alt, Math.max(c + 14, gy + d * 0.25 + 24)) : alt;
      let vy = clamp((alt2 - h.p.y) * 0.35, -5, 9);
      if (frail) vy = clamp(vy, h.v.y - 1.5, h.v.y + 1.5);
      let sp = Math.min(
        carrying ? 24 : this.hands !== 'clean' ? 60 : 44,
        Math.sqrt(2 * (carrying ? 1.1 : frail ? 1.2 : 1.7) * Math.max(0, d - 18)) + 2,
        g.weather.haze / 6 + 8,
      );
      if (frail) sp = Math.min(sp, sp0 + 4.5);
      if (off > 0.5) sp = Math.min(sp, 14);
      if (off > 1.2) sp = 4;
      if (alt - h.p.y > 25) sp = Math.min(sp, 15);
      if (alt - h.p.y > 60) sp = Math.min(sp, 6);
      this.drive(g, out, Math.sin(want) * sp, -Math.cos(want) * sp, vy, want);
      return out;
    }
    // Close in
    const vmax = d > 25 ? 7 : d > 8 ? 3.5 : 1.8,
      k = 0.42;
    const vx = clamp((tx - px) * k, -vmax, vmax),
      vz = clamp((tz - pz) * k, -vmax, vmax);
    const here = this.clear(h.p.x, h.p.z, A.rotor + 3);
    let vy: number;
    if (land) {
      if (h.grounded) {
        return out;
      }
      const ok = d < (goal.kind === 'land' ? 3.5 : 6) + slop && hypot2(h.v.x, h.v.z) < 2.2;
      const top = this.w.surface(tx, tz) + (d > 25 ? 26 : d > 12 ? 18 : 12);
      vy = ok ? -clamp(0.7 + agl * 0.28, 0.9, 4.5) : clamp((Math.max(top, d > 12 ? here + 10 : 0) - h.p.y) * 0.4, -3.5, 5);
      if (wi.len > 2 && !g.bucket) {
        out.winch = 1;
        if (wi.len > 4) vy = Math.max(0, vy);
      }
      if (ok && agl < 3) {
        this.drive(g, out, 0, 0, vy, null);
        return out;
      }
    } else {
      const slow = hypot2(h.v.x, h.v.z) < 3,
        hk = hookPos(wi);
      let y = gy + hover;
      if (goal.kind === 'place') {
        const low = d < 5 && slow;
        y = low ? gy + wi.len - 1 : gy + wi.len + 8;
        vy = clamp((Math.max(y, 0) - h.p.y) * 0.35, -1.6, 4);
        if (low && h.p.y - gy < wi.len + 3) vy = Math.max(vy, -1);
        if (d > 5) vy = Math.max(vy, Math.min(4, gy + wi.len + 5 - h.p.y));
      } else vy = clamp((Math.max(y, here + 5) - h.p.y) * 0.4, -3, 5);
      if (cable === 1 && d < 7 && slow && Math.abs(h.p.y - y) < 12) {
        const need =
            h.p.y - gy + (goal.kind === 'water' ? 3 : g.people.some((q) => q.id === goal.id && (q.cabin || q.raft)) ? -0.4 : 0.6),
          e = need - wi.len;
        out.winch = Math.abs(e) < 0.7 ? 0 : e > 0 ? -1 : 0.5;
        if (hk.y < gy - 1.5 && goal.kind !== 'water') out.winch = 0.5;
      }
      if (cable === 3) {
        if (d < 7 && Math.abs(h.p.y - y) < 8 && dist2(hk, { x: tx, z: tz }) < 7) out.drop = !g.dropHeld;
      }
    }
    this.drive(g, out, vx, vz, vy, null);
    return out;
  }

  /** Turn "go this fast over the ground" into stick movement for the current flight mode. */
  private drive(g: Game, o: Input, vx: number, vz: number, vy: number, face: number | null) {
    const h = g.heli,
      A = AIRCRAFT[h.type],
      s = Math.sin(h.yaw),
      c = -Math.cos(h.yaw),
      wf = vx * s + vz * c,
      wr = vx * -c + vz * s,
      vf = h.v.x * s + h.v.z * c,
      vr = h.v.x * -c + h.v.z * s;
    const inv = (v: number, top: number) => Math.sign(v) * Math.pow(clamp(Math.abs(v) / top, 0, 1), 1 / 1.35);
    const digital = this.hands !== 'clean',
      near = g.people.some((p) => p.state === 'waiting' && p.by === 'winch' && dist2(p.p, h.p) < 16) && g.winch.len > 3,
      top = assistTop(g);
    if (h.mode === 'assisted') {
      if (digital) {
        const band = near || g.winch.len > 3 ? 0.55 : Math.max(0.8, Math.abs(wf) * 0.06);
        o.pitch = wf - vf > band && wf > 0.3 ? 1 : wf - vf < -band && wf < -0.3 ? -1 : 0;
        o.roll = wr - vr > band && wr > 0.3 ? 1 : wr - vr < -band && wr < -0.3 ? -1 : 0;
        if (vf > 14) o.roll = 0;
      } else {
        o.pitch = inv(wf, wf > 0 ? top : Math.min(top, 14));
        o.roll = vf > 11 ? 0 : inv(wr, Math.min(top, 13));
      }
    } else {
      const k = near || g.winch.len > 3 ? 0.5 : 1,
        look = digital ? (this.hands === 'sloppy' ? 0.55 : 0.2) : 0,
        ef = wf - vf - G * Math.tan(h.tf) * look,
        er = wr - vr - G * Math.tan(h.tr) * look,
        gx = 0.75,
        af = clamp(ef * gx, -3.6, 3.6) + A.drag * vf * Math.abs(vf),
        ar = clamp(er * gx, -3, 3);
      const lf = clamp(Math.atan(af / G), -0.42, 0.42),
        lr = clamp(Math.atan(ar / G), -0.35, 0.35);
      if (h.mode === 'standard') {
        o.pitch = clamp(lf / (A.tilt * 1.15 * k), -1, 1);
        o.roll = clamp(lr / (A.tilt * 1.1 * k), -1, 1);
      } else {
        o.pitch = clamp((lf - h.tf) * 2.6 - h.wf * 0.4 + h.tf * 0.1, -1, 1);
        o.roll = clamp((lr - h.tr) * 2.6 - h.wr * 0.4 + h.tr * 0.1, -1, 1);
      }
      if (digital) {
        // lets go once the drift is small: standard mode settles by itself
        const calm = h.mode === 'standard' && this.hands === 'sloppy' ? Math.max(1.3, Math.abs(wf) * 0.08) : 0;
        const still = h.mode === 'standard' && k === 1 && hypot2(h.v.x, h.v.z) < 0.4,
          press = still ? 0.08 : 0.3; // stopped short: tap the key rather than wait
        o.pitch = Math.abs(o.pitch) > press && Math.abs(ef) > calm * (still ? 0.3 : 1) ? Math.sign(o.pitch) : 0;
        o.roll = Math.abs(o.roll) > press && Math.abs(er) > calm * (still ? 0.3 : 1) ? Math.sign(o.roll) : 0;
      }
    }
    if (face !== null) {
      const e = wrapAngle(face - h.yaw - (digital ? h.wy * 0.42 : 0));
      o.yaw = digital ? (Math.abs(e) > 0.12 ? Math.sign(e) : 0) : clamp(e * 1.6, -1, 1);
    }
    if (h.mode === 'manual') {
      const e = clamp(vy - h.v.y, -3, 3),
        m = massOf(h),
        want = h.thrust > 0 ? (h.coll * (m * (G + e * 0.8) - g.winch.pull.y)) / (h.thrust * Math.cos(h.tf) * Math.cos(h.tr)) : 1;
      o.climb = clamp((clamp(want, 0.1, 1) - h.coll) * 7, -1, 1);
      if (h.grounded) o.climb = vy > 0 ? 1 : -1;
      if (digital) o.climb = Math.abs(o.climb) > 0.3 ? Math.sign(o.climb) : 0;
    } else if (digital) {
      const e = vy - h.v.y;
      o.climb = vy > 0.4 && e > 0.5 ? 1 : vy < -0.4 && e < -0.4 ? -1 : 0;
    } else {
      const dn = h.mode === 'assisted' ? Math.min(6.5, Math.max(1.1, 0.8 + aglOf(g, this.w) * 0.42)) : 9;
      o.climb = clamp(vy > 0 ? vy / 10 : vy / dn, -1, 1);
    }
  }
}
