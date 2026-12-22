// Flight model. Every mode flies the same machine: rotor thrust along the mast, drag through moving air, gravity.
// The modes differ only in how much of the stick work is done for you.
import { AIRCRAFT, type AircraftId, type KitId } from './aircraft.ts';
import { approach, clamp, hypot2, lerp, moveTo, smooth, v3, wrapAngle, type V3 } from './math.ts';
import type { World } from './world.ts';

export type FlightMode = 'assisted' | 'standard' | 'manual';
/** All sticks are -1..1. pitch + is forward, roll + is right, yaw + is clockwise, climb + is up, winch + is reel in. */
export interface Input {
  pitch: number;
  roll: number;
  yaw: number;
  climb: number;
  winch: number;
  drop: boolean;
}
export const NO_INPUT: Input = { pitch: 0, roll: 0, yaw: 0, climb: 0, winch: 0, drop: false };

export interface Heli {
  type: AircraftId;
  kit: KitId[];
  mode: FlightMode;
  p: V3;
  v: V3;
  yaw: number;
  tf: number;
  tr: number; // heading, forward tilt, right tilt
  wy: number;
  wf: number;
  wr: number;
  coll: number;
  ci: number;
  ix: number;
  iz: number; // collective and the assist's memory
  fuel: number;
  hull: number;
  ice: number;
  vrs: number;
  grounded: boolean;
  settled: number;
  slope: number;
  onWater: boolean;
  thrust: number;
  power: number;
  rotor: number; // rotor speed 0..1
  payload: number; // kg in the cabin
  shake: number;
  g: number;
  dead: string;
}
export const G = 9.81;
const V1: V3 = v3(),
  UP: V3 = v3();
export const forwardOf = (yaw: number) => ({ x: Math.sin(yaw), z: -Math.cos(yaw) });

export function newHeli(type: AircraftId, kit: KitId[], mode: FlightMode, p: V3, yaw: number, fuelFrac = 1): Heli {
  return {
    type,
    kit,
    mode,
    p: { ...p },
    v: v3(),
    yaw,
    tf: 0,
    tr: 0,
    wy: 0,
    wf: 0,
    wr: 0,
    coll: 0,
    ci: 0,
    ix: 0,
    iz: 0,
    fuel: tankOf(type, kit) * fuelFrac,
    hull: 100,
    ice: 0,
    vrs: 0,
    grounded: true,
    settled: 1,
    slope: 0,
    onWater: false,
    thrust: 0,
    power: 0,
    rotor: 0.35,
    payload: 0,
    shake: 0,
    g: 0,
    dead: '',
  };
}
export const tankOf = (type: AircraftId, kit: KitId[]) => AIRCRAFT[type].fuel * (kit.includes('tank') ? 1.6 : 1);
export const SKID = 1.7; // body centre above the skids for the smallest aircraft
export const standHeight = (h: Heli) => SKID * AIRCRAFT[h.type].size;

export function massOf(h: Heli) {
  let m = AIRCRAFT[h.type].mass + h.fuel + h.payload;
  for (const k of h.kit) m += KG[k];
  return m;
}
const KG: Record<KitId, number> = {
  tagline: 15,
  floats: 90,
  tank: 40,
  longline: 25,
  thermal: 30,
  light: 25,
  skis: 40,
  antiice: 45,
};

export function stepHeli(
  h: Heli,
  inp: Input,
  wind: V3,
  world: World,
  pull: V3,
  cableOut: number,
  precise: boolean,
  top: number,
  dt: number,
) {
  const A = AIRCRAFT[h.type],
    m = massOf(h),
    stand = standHeight(h);
  const sinY = Math.sin(h.yaw),
    cosY = Math.cos(h.yaw); // forward (sin,-cos), right (cos,sin)
  const vf = h.v.x * sinY - h.v.z * cosY,
    vr = h.v.x * cosY + h.v.z * sinY;
  const ax = h.v.x - wind.x,
    ay = h.v.y - wind.y,
    az = h.v.z - wind.z,
    air = Math.sqrt(ax * ax + ay * ay + az * az),
    airH = hypot2(ax, az);
  const ground = world.surface(h.p.x, h.p.z),
    agl = h.p.y - ground - stand;
  const out = h.fuel <= 0;
  h.rotor = approach(h.rotor, out ? 0.55 : 1, out ? 0.25 : 0.7, dt);

  // Lift available right now
  const dens = clamp(1 - (h.p.y - 400) / 9500, 0.7, 1);
  const cushion = 1 + 0.13 * (1 - smooth(0, A.rotor * 2, agl));
  const moving = 0.9 + 0.14 * smooth(3, 17, airH);
  const maxT =
    A.lift *
    dens *
    cushion *
    moving *
    (1 - 0.38 * h.ice) *
    (1 - (h.mode === 'manual' ? 0.5 : 0.16) * h.vrs) *
    h.rotor *
    h.rotor *
    (out ? 0.45 : 1) *
    (h.hull < 35 ? 0.93 : 1);

  let wantF = 0,
    wantR = 0,
    wantYaw = inp.yaw * A.yaw,
    coll = h.coll;
  const w2 = A.quick,
    cosT = Math.cos(h.tf) * Math.cos(h.tr);
  const hoverC = (m * G + -pull.y) / Math.max(1, maxT * cosT);

  if (h.mode === 'assisted') {
    // Stick asks for a speed over the ground. Letting go holds the hover, though gusts still push.
    const shape = (s: number) => Math.sign(s) * Math.pow(Math.abs(s), 1.35);
    const fast = smooth(11, 22, vf);
    const wvf = shape(inp.pitch) * (inp.pitch > 0 ? top : Math.min(top, 14)),
      wvr = shape(inp.roll) * Math.min(top, 13) * (1 - fast);
    if (fast > 0) {
      const lim = clamp((G * Math.tan(A.tilt)) / Math.max(12, vf), 0, 0.62);
      wantYaw += inp.roll * lim * fast;
    }
    const ef = wvf - vf,
      er = wvr - vr,
      soft = cableOut > 3 ? 0.62 : 0.8;
    const hold = Math.abs(inp.pitch) + Math.abs(inp.roll) < 0.05 && Math.abs(vf) + Math.abs(vr) < 4;
    h.ix = clamp(moveTo(h.ix + (hold ? ef * 0.35 * dt : 0), 0, hold ? 0 : 0.4 * dt), -2.6, 2.6);
    h.iz = clamp(moveTo(h.iz + (hold ? er * 0.35 * dt : 0), 0, hold ? 0 : 0.4 * dt), -2.6, 2.6);
    const lim = cableOut > 3 ? 2.4 : top < 13 ? 3 : 5;
    const df = A.drag * air * (ax * sinY - az * cosY) * 0.8,
      dr = A.drag * 1.6 * air * (ax * cosY + az * sinY) * 0.8;
    const brake = inp.pitch < -0.3 && vf > 6 && cableOut <= 3 && !precise ? 8 : lim; // pulling back flares hard
    wantF = Math.atan((clamp(ef * soft, -brake, lim) + h.ix + df) / G);
    wantR = Math.atan((clamp(er * soft, -lim, lim) + h.iz + dr + h.wy * vf * fast) / G);
  } else if (h.mode === 'standard') {
    // Stick sets the lean. Letting go levels off and leans gently against the drift, so it stops in the end but slowly.
    const k = precise || cableOut > 3 ? 0.5 : 1;
    wantF = inp.pitch * A.tilt * 1.15 * k;
    wantR = inp.roll * A.tilt * 1.1 * k;
    const rest = 1 - Math.min(1, Math.max(Math.abs(inp.pitch), Math.abs(inp.roll)) * 5),
      slow = 1 - smooth(16, 30, Math.abs(vf));
    wantF += Math.atan(clamp(-vf * 0.3, -1.3, 1.3) / G) * rest * slow;
    wantR += Math.atan(clamp(-vr * 0.3, -1.3, 1.3) / G) * rest;
  } else {
    // Stick changes the lean and it stays there, with only a light tendency to level out.
    const rate = precise ? 0.45 : 0.95;
    wantF = clamp(h.tf + ((inp.pitch * rate) / w2) * 2 - h.tf * 0.05, -0.75, 0.75);
    wantR = clamp(h.tr + ((inp.roll * rate) / w2) * 2 - h.tr * 0.05, -0.85, 0.85);
  }
  if (h.mode !== 'assisted') {
    const fast = smooth(12, 24, vf);
    wantYaw += fast * clamp((G * Math.tan(h.tr)) / Math.max(12, vf), -0.7, 0.7);
  }

  if (h.mode === 'manual') {
    if (h.grounded && inp.climb <= 0) coll = moveTo(coll, 0, 0.9 * dt);
    else coll = clamp(coll + inp.climb * 0.42 * dt * (precise ? 0.5 : 1), 0, 1);
    h.ci = 0;
  } else if (h.grounded && inp.climb <= 0.05) {
    coll = moveTo(coll, 0, 1.1 * dt);
    h.ci = 0;
  } else {
    let down = h.mode === 'assisted' ? Math.min(6.5, Math.max(1.1, 0.8 + agl * 0.42)) : 9;
    if (precise) down = Math.min(down, 3);
    let vy = inp.climb > 0 ? inp.climb * (precise ? 3.5 : 10) : inp.climb * down;
    // Assisted flight pulls up by itself over ground that is rising ahead
    if (h.mode === 'assisted' && vf > 14 && inp.climb > -0.2) {
      let need = -99;
      for (const s of [1.5, 3, 5]) {
        const gx = h.p.x + h.v.x * s,
          gz = h.p.z + h.v.z * s;
        need = Math.max(need, (world.surface(gx, gz) + 24 - h.p.y) / s);
      }
      vy = Math.max(vy, Math.min(need, 9));
    }
    const e = vy - h.v.y;
    h.ci = clamp(h.ci + e * 0.05 * dt, -0.14, 0.14);
    coll = moveTo(coll, clamp(hoverC + clamp(e * 0.09, -0.2, 0.2) + h.ci, 0, 1), 1.6 * dt);
  }
  const dColl = (coll - h.coll) / dt;
  h.coll = coll;

  // Lean and turn like a heavy thing on a spring
  const damp = 1.7 * w2;
  h.wf += ((clamp(wantF, -0.8, 0.8) - h.tf) * w2 * w2 - h.wf * damp) * dt;
  h.wr += ((clamp(wantR, -0.85, 0.85) - h.tr) * w2 * w2 - h.wr * damp) * dt;
  if (h.mode === 'manual') wantYaw += clamp(dColl * 0.22, -0.5, 0.5);
  h.wy = approach(h.wy, h.grounded ? 0 : wantYaw, 3.2, dt);
  const gustRoll = h.vrs * Math.sin(h.p.y * 9 + h.p.x) * 0.9 + h.shake * 0.2 * Math.sin(h.p.x * 31 + h.p.z * 17);
  h.wr += gustRoll * dt * 3;
  if (h.grounded) {
    const n = world.terrain.normal(h.p.x, h.p.z);
    const s = h.onWater ? 0 : 1;
    const gf = Math.atan(-(n.x * -sinY + n.z * cosY) / n.y) * s,
      gr = Math.atan((n.x * cosY + n.z * sinY) / n.y) * s;
    h.tf = approach(h.tf, gf, 8, dt);
    h.tr = approach(h.tr, gr, 8, dt);
    h.wf = h.wr = 0;
  }
  h.tf += h.wf * dt;
  h.tr += h.wr * dt;
  h.yaw = wrapAngle(h.yaw + h.wy * dt);

  // Vortex ring: sinking fast into your own wash with little forward speed
  const sink = -ay;
  const inRing = !h.grounded && sink > 6.4 + (h.mode === 'manual' ? 0 : 0.8) && airH < 9 && h.coll > 0.25;
  h.vrs = clamp(h.vrs + (inRing ? 0.75 : airH > 11 ? -1.6 : -0.5) * dt, 0, 1);

  const tf = Math.tan(h.tf),
    tr = Math.tan(h.tr),
    l = 1 / Math.sqrt(1 + tf * tf + tr * tr);
  UP.x = (sinY * tf + cosY * tr) * l;
  UP.y = l;
  UP.z = (-cosY * tf + sinY * tr) * l;
  const T = h.coll * maxT;
  h.thrust = T;
  const side = 1.6,
    dF = A.drag * air * m,
    axf = ax * sinY - az * cosY,
    axr = ax * cosY + az * sinY;
  const dfx = -(axf * sinY + axr * side * cosY) * dF,
    dfz = -(-axf * cosY + axr * side * sinY) * dF;
  V1.x = (UP.x * T + dfx + pull.x) / m;
  V1.y = (UP.y * T - ay * (dF * 3 + m * 0.05) + pull.y) / m - G;
  V1.z = (UP.z * T + dfz + pull.z) / m;
  if (h.grounded) {
    V1.x = V1.z = 0;
    h.v.x = approach(h.v.x, 0, 5, dt);
    h.v.z = approach(h.v.z, 0, 5, dt);
  }
  h.v.x += V1.x * dt;
  h.v.y += V1.y * dt;
  h.v.z += V1.z * dt;
  h.g = lerp(h.g, h.grounded ? 0 : Math.sqrt(V1.x * V1.x + V1.y * V1.y + V1.z * V1.z), 1 - Math.exp(-4 * dt));
  h.p.x += h.v.x * dt;
  h.p.y += h.v.y * dt;
  h.p.z += h.v.z * dt;
  h.power = lerp(h.power, clamp(T / A.lift, 0, 1.2), 1 - Math.exp(-5 * dt));
  h.fuel = Math.max(0, h.fuel - A.burn * (0.3 + 0.9 * h.power) * (h.grounded && h.coll < 0.05 ? 0.35 : 1) * dt);
  h.shake = approach(h.shake, clamp(h.vrs + h.ice * 0.4 + (h.power > 0.98 ? 0.25 : 0), 0, 1.4), 3, dt);
}

export const slopeLimit = (h: Heli) => (h.kit.includes('skis') ? 0.48 : 0.32);
export interface Bump {
  kind: 'none' | 'land' | 'hit';
  hurt: number;
  what: string;
}
/** Ground, tree, building and wire contact. Returns what was hit and how hard. */
export function collideHeli(h: Heli, world: World, dt: number): Bump {
  const A = AIRCRAFT[h.type],
    stand = standHeight(h),
    T = world.terrain;
  const res: Bump = { kind: 'none', hurt: 0, what: '' };
  const hit = (hurt: number, what: string) => {
    if (hurt > res.hurt) {
      res.hurt = hurt;
      res.what = what;
    }
    res.kind = 'hit';
  };
  const lake = world.isLake(h.p.x, h.p.z),
    gy = world.surface(h.p.x, h.p.z),
    foot = h.p.y - stand;
  if (foot <= gy) {
    const n = lake ? { x: 0, y: 1, z: 0 } : T.normal(h.p.x, h.p.z, 3);
    const vn = -(h.v.x * n.x + h.v.y * n.y + h.v.z * n.z),
      slide = hypot2(h.v.x, h.v.z);
    h.slope = Math.acos(clamp(n.y, -1, 1));
    const okSlope = slopeLimit(h);
    h.p.y = gy + stand;
    if (lake && !h.kit.includes('floats')) {
      hit(100, 'the lake');
      h.dead ||= 'You ditched in the lake.';
    }
    if (!h.grounded) {
      if (vn > 2.6) hit((vn - 2.2) * 11, 'the ground');
      else if (slide > 7) hit((slide - 6) * 4, 'the ground');
      else res.kind = 'land';
    }
    if (h.slope < okSlope && slide < 7) h.grounded = true;
    else {
      // too steep to stand on: slide off
      const k = Math.max(0, vn);
      h.v.x += n.x * k * 1.05 + n.x * 6 * dt;
      h.v.y += n.y * k * 1.05;
      h.v.z += n.z * k * 1.05 + n.z * 6 * dt;
      h.grounded = false;
      if (h.slope > 0.6 && vn > 1) hit(vn * 7, 'the slope');
    }
    if (h.grounded) {
      h.v.y = Math.max(0, h.v.y);
      h.onWater = lake;
    }
  } else if (foot > gy + 0.12) {
    h.grounded = false;
    h.onWater = false;
  }
  h.settled = h.grounded && hypot2(h.v.x, h.v.z) < 0.6 ? h.settled + dt : 0;

  // Blades against the hillside
  const ry = h.p.y + 1.5 * A.size,
    f = Math.sin(h.yaw),
    c = -Math.cos(h.yaw);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2,
      x = Math.cos(a) * A.rotor,
      z = Math.sin(a) * A.rotor,
      dy = -(x * f + z * c) * Math.tan(h.tf) - (x * -c + z * f) * Math.tan(h.tr);
    if (T.height(h.p.x + x, h.p.z + z) > ry + dy) {
      hit(14, 'the rock face');
      h.v.x = -Math.cos(a) * 4;
      h.v.z = -Math.sin(a) * 4;
      h.p.x -= Math.cos(a) * 0.8;
      h.p.z -= Math.sin(a) * 0.8;
      break;
    }
  }
  // Trees are cones: wide low down, thin at the top
  world.forTrees(h.p.x, h.p.z, A.rotor + 3, (i, d) => {
    const top = world.treeY[i] + world.treeH[i],
      y = foot + 0.4;
    if (y > top) return;
    const r = clamp((top - y) / world.treeH[i], 0, 1) * 2.3,
      rr = clamp((top - ry) / world.treeH[i], 0, 1) * 2.3;
    if (d < r + 1.5 || (ry < top && d < rr + A.rotor * 0.92)) {
      const q = Math.max(0.5, d),
        nx = (h.p.x - world.treeX[i]) / q,
        nz = (h.p.z - world.treeZ[i]) / q;
      hit(9 + hypot2(h.v.x, h.v.z) * 0.9, 'a tree');
      h.v.x = nx * 3 + h.v.x * 0.3;
      h.v.z = nz * 3 + h.v.z * 0.3;
      h.v.y = Math.max(h.v.y, 2);
    }
  });
  for (const b of world.boxesNear(h.p.x, h.p.z)) {
    const dx = h.p.x - b.x,
      dz = h.p.z - b.z,
      s = Math.sin(b.yaw),
      k = Math.cos(b.yaw),
      u = dx * k - dz * s,
      w = dx * s + dz * k;
    if (
      Math.abs(h.p.y - b.y) < b.hy + 1.7 + (b.kind === 'house' || b.kind === 'church' ? 1.5 : 0) &&
      Math.abs(u) < b.hx + A.rotor * 0.85 &&
      Math.abs(w) < b.hz + A.rotor * 0.85
    ) {
      const q = Math.max(0.5, hypot2(dx, dz));
      hit(20 + hypot2(h.v.x, h.v.z) * 2, 'a building');
      h.v.x = (dx / q) * 4;
      h.v.z = (dz / q) * 4;
      h.v.y = Math.max(h.v.y, 2.5);
    }
  }
  for (const w of world.wires) {
    const ex = w.b.x - w.a.x,
      ez = w.b.z - w.a.z,
      L = ex * ex + ez * ez,
      t = clamp(((h.p.x - w.a.x) * ex + (h.p.z - w.a.z) * ez) / L, 0, 1);
    const dx = h.p.x - w.a.x - ex * t,
      dz = h.p.z - w.a.z - ez * t,
      d = hypot2(dx, dz);
    if (d > A.rotor) continue;
    const dy = h.p.y - (w.a.y + (w.b.y - w.a.y) * t);
    if (dy > -2.2 * A.size && dy < 2 * A.size + 0.4) {
      hit(45, 'the lift cable');
      h.v.y = dy > 0 ? 4 : -3;
    }
  }
  if (res.kind === 'hit') {
    h.hull = Math.max(0, h.hull - res.hurt);
    h.shake = Math.max(h.shake, clamp(res.hurt / 20, 0.3, 1.2));
    if (h.hull <= 0) h.dead ||= h.fuel <= 0 ? 'You ran out of fuel.' : `You hit ${res.what}.`;
  }
  return res;
}
