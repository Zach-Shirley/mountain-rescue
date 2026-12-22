// The winch line: a chain of points with real length limits. It always runs in small fixed steps,
// so it behaves the same whatever the frame rate.
import { AIRCRAFT } from './aircraft.ts';
import type { Heli } from './heli.ts';
import { clamp, dist3, hypot2, v3, type V3 } from './math.ts';
import type { World } from './world.ts';

export const NODES = 11; // the last one is the hook
export const STOWED = 1.2;
export interface Winch {
  len: number;
  speed: number;
  pos: number[];
  prev: number[]; // x,y,z for each point
  load: number; // kg on the hook
  touching: boolean;
  tension: number;
  pull: V3;
  hookV: V3;
  bang: number;
  what: string;
}
export const HOOK_KG = 95; // hook and winch paramedic
export function winchPoint(h: Heli): V3 {
  const s = AIRCRAFT[h.type].size,
    r = 1.45 * s,
    u = 0.35 * s,
    sy = Math.sin(h.yaw),
    cy = Math.cos(h.yaw);
  return {
    x: h.p.x + cy * (r * Math.cos(h.tr) + u * h.tr) + sy * u * h.tf,
    y: h.p.y + u - r * Math.sin(h.tr),
    z: h.p.z + sy * (r * Math.cos(h.tr) + u * h.tr) - cy * u * h.tf,
  };
}
export function newWinch(h: Heli): Winch {
  const p = winchPoint(h),
    pos: number[] = [];
  for (let i = 0; i < NODES; i++) pos.push(p.x, p.y - (STOWED * i) / (NODES - 1), p.z);
  return {
    len: STOWED,
    speed: 0,
    pos,
    prev: pos.slice(),
    load: 0,
    touching: false,
    tension: 0,
    pull: v3(),
    hookV: v3(),
    bang: 0,
    what: '',
  };
}
export const hookPos = (w: Winch): V3 => ({
  x: w.pos[(NODES - 1) * 3],
  y: w.pos[(NODES - 1) * 3 + 1],
  z: w.pos[(NODES - 1) * 3 + 2],
});
export const cableMax = (h: Heli) => AIRCRAFT[h.type].cable + (h.kit.includes('longline') ? 35 : 0);

/** `reach` pulls the hook gently toward someone close by: the paramedic walking over to them. */
export function stepWinch(
  w: Winch,
  h: Heli,
  cmd: number,
  wind: V3,
  world: World,
  reach: V3 | null,
  minLen: number,
  heavy: boolean,
  dt: number,
) {
  const A = AIRCRAFT[h.type],
    top = cableMax(h),
    n = NODES,
    P = w.pos,
    Q = w.prev,
    a = winchPoint(h),
    e = (n - 1) * 3;
  const near = clamp((w.len - minLen) / 4, 0.25, 1),
    slow = heavy ? 0.6 : 1;
  const want = cmd > 0 ? -A.reel * cmd * near * slow : -A.reel * 1.15 * cmd * (w.len < 3 ? 0.6 : 1);
  w.speed += clamp(want - w.speed, -5 * dt, 5 * dt);
  const slack = dist3(a, hookPos(w));
  if (!(w.speed > 0 && w.touching && slack < w.len - 3)) w.len = clamp(w.len + w.speed * dt, Math.min(minLen, w.len), top);
  if (w.len <= minLen + 0.01 && w.speed < 0) w.speed = 0;
  const seg = w.len / (n - 1),
    stowed = w.len <= STOWED + 0.3;
  const mEnd = HOOK_KG + w.load,
    dragEnd = (heavy ? 1.1 : 0.55) * (80 / mEnd),
    damp = h.kit.includes('tagline') ? 0.95 : heavy ? 0.22 : 0.3;
  const agl = Math.max(0, h.p.y - world.surface(h.p.x, h.p.z));
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    let vx = (P[k] - Q[k]) / dt,
      vy = (P[k + 1] - Q[k + 1]) / dt,
      vz = (P[k + 2] - Q[k + 2]) / dt;
    const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (sp > 70) {
      const c = 70 / sp;
      vx *= c;
      vy *= c;
      vz *= c;
    }
    Q[k] = P[k];
    Q[k + 1] = P[k + 1];
    Q[k + 2] = P[k + 2];
    if (i === 0) continue;
    // Air: line and load are pushed by wind; the assist damps swing relative to the aircraft
    const f = i === n - 1 ? dragEnd * 0.035 : 0.045,
      rx = wind.x - vx,
      rz = wind.z - vz,
      r = hypot2(rx, rz),
      ad = Math.min(0.9, f * r * dt);
    vx += rx * ad;
    vz += rz * ad;
    vy -= 9.81 * dt;
    const c = Math.exp(-(stowed ? 6 : damp) * dt);
    vx = h.v.x + (vx - h.v.x) * c;
    vz = h.v.z + (vz - h.v.z) * c;
    if (i === n - 1 && reach) {
      const dx = reach.x - P[k],
        dz = reach.z - P[k + 2];
      vx += clamp(dx * 1.7 - vx * 1.4, -4.5, 4.5) * dt;
      vz += clamp(dz * 1.7 - vz * 1.4, -4.5, 4.5) * dt;
    }
    P[k] += vx * dt;
    P[k + 1] += vy * dt;
    P[k + 2] += vz * dt;
  }
  w.touching = false;
  w.bang = 0;
  w.what = '';
  for (let it = 0; it < 9; it++) {
    P[0] = a.x;
    P[1] = a.y;
    P[2] = a.z;
    for (let i = 1; i < n; i++) {
      const k = i * 3,
        b = k - 3,
        dx = P[k] - P[b],
        dy = P[k + 1] - P[b + 1],
        dz = P[k + 2] - P[b + 2],
        d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      if (d <= seg) continue;
      const wa = i === 1 ? 0 : 1,
        wb = i === n - 1 ? 0.06 : 1,
        q = (d - seg) / d / (wa + wb);
      P[b] += dx * q * wa;
      P[b + 1] += dy * q * wa;
      P[b + 2] += dz * q * wa;
      P[k] -= dx * q * wb;
      P[k + 1] -= dy * q * wb;
      P[k + 2] -= dz * q * wb;
    }
    // No point may be further from the aircraft than the line paid out to it. This is what keeps it from stretching.
    for (let i = 1; i < n; i++) {
      const k = i * 3,
        L = seg * i,
        dx = P[k] - a.x,
        dy = P[k + 1] - a.y,
        dz = P[k + 2] - a.z,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > L) {
        const q = L / d;
        P[k] = a.x + dx * q;
        P[k + 1] = a.y + dy * q;
        P[k + 2] = a.z + dz * q;
      }
    }
  }
  if (!stowed)
    for (let i = 2; i < n; i++) {
      const k = i * 3,
        end = i === n - 1,
        g = world.surface(P[k], P[k + 2]) + (end ? (heavy ? 1 : 0.9) : 0.05);
      if (P[k + 1] < g) {
        if (end) {
          const vy = w.hookV.y,
            vh = hypot2(w.hookV.x, w.hookV.z);
          w.touching = true;
          w.bang = Math.max(w.bang, -vy, vh * 0.75);
          w.what = 'the ground';
        }
        P[k + 1] = Math.min(g, P[k + 1] + 1.2);
        if (Q[k + 1] > P[k + 1]) Q[k + 1] = P[k + 1];
        const fr = Math.exp(-7 * dt);
        Q[k] = P[k] - (P[k] - Q[k]) * fr;
        Q[k + 2] = P[k + 2] - (P[k + 2] - Q[k + 2]) * fr;
      }
    }
  if (!stowed) {
    const y = P[e + 1]; // hook against trees
    world.forTrees(P[e], P[e + 2], 2.6, (i, d) => {
      const t = world.treeY[i] + world.treeH[i];
      if (y > t) return;
      const r = clamp((t - y) / world.treeH[i], 0, 0.9) * 1.7 + 0.3;
      if (d >= r) return;
      const q = Math.max(0.05, d),
        nx = (P[e] - world.treeX[i]) / q,
        nz = (P[e + 2] - world.treeZ[i]) / q,
        vn = -((P[e] - Q[e]) * nx + (P[e + 2] - Q[e + 2]) * nz) / dt;
      if (vn > w.bang) {
        w.bang = vn;
        w.what = 'a tree';
      }
      P[e] += nx * (r - d);
      P[e + 2] += nz * (r - d);
      Q[e] = P[e] - (P[e] - Q[e]) * 0.6;
      Q[e + 2] = P[e + 2] - (P[e + 2] - Q[e + 2]) * 0.6;
    });
  }
  const nvx = (P[e] - Q[e]) / dt,
    nvy = (P[e + 1] - Q[e + 1]) / dt,
    nvz = (P[e + 2] - Q[e + 2]) / dt;
  const dx = P[e] - a.x,
    dy = P[e + 1] - a.y,
    dz = P[e + 2] - a.z,
    d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  // Pull on the aircraft: weight along the line plus the outward pull of the swing
  let T = 0;
  if (!w.touching && !stowed && d > w.len * 0.96) {
    const rel = Math.sqrt((nvx - h.v.x) ** 2 + (nvy - h.v.y) ** 2 + (nvz - h.v.z) ** 2);
    T = clamp(mEnd * (9.81 * Math.max(0, -dy / d) + (rel * rel) / Math.max(3, w.len)), 0, mEnd * 9.81 * 2.2);
  }
  const s = 1 - Math.exp(-7 * dt);
  w.tension += (T - w.tension) * s;
  w.pull.x += ((dx / d) * T - w.pull.x) * s;
  w.pull.y += ((dy / d) * T - w.pull.y) * s;
  w.pull.z += ((dz / d) * T - w.pull.z) * s;
  w.hookV.x = nvx;
  w.hookV.y = nvy;
  w.hookV.z = nvz;
  void agl;
}
