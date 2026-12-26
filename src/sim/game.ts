// Mission rules. Plain data in, plain data out: no drawing, no clock, no browser.
import { AIRCRAFT, type AircraftId, type KitId } from './aircraft.ts';
import { collideHeli, newHeli, standHeight, stepHeli, tankOf, type FlightMode, type Heli, type Input } from './heli.ts';
import { LAKE, SITES, lakeField, type SiteId } from './layout.ts';
import { clamp, dist2, dist3, hypot2, v3, type V3 } from './math.ts';
import { isNight, weatherAt, windAt, type Weather, type WeatherPlan } from './weather.ts';
import { HOOK_KG, STOWED, hookPos, newWinch, stepWinch, type Winch } from './winch.ts';
import { crevassePoint, siteV, type World } from './world.ts';

export const DT = 1 / 120;
export type Place = SiteId | { x: number; z: number } | { cabin: number } | { crevasse: number };
export interface PersonDef {
  id: string;
  name: string;
  look: 'hiker' | 'climber' | 'swimmer' | 'skier' | 'crew' | 'team' | 'worker';
  at: Place;
  by: 'land' | 'winch';
  to?: SiteId;
  drain?: number; // condition lost each second until aboard
  cond?: number;
  fragile?: boolean;
  hidden?: boolean; // must be found first
  after?: string; // appears once this job is done
  aboard?: boolean; // starts in the cabin
  raft?: boolean;
  area?: { x: number; z: number; r: number };
}
export interface CargoDef {
  id: string;
  name: string;
  kg: number;
  at: Place;
  to: SiteId;
  after?: string;
}
export interface FireDef {
  id: string;
  x: number;
  z: number;
}
export interface Radio {
  on: string;
  who: string;
  text: string;
}
export interface MissionDef {
  id: string;
  title: string;
  idea: string;
  brief: string;
  start: SiteId;
  yaw?: number;
  craft: AircraftId;
  kit: KitId[];
  fuel?: number;
  weather: WeatherPlan;
  people: PersonDef[];
  cargo?: CargoDef[];
  fires?: FireDef[];
  bucket?: boolean;
  par: number;
  gentle?: number;
  radio?: Radio[];
  needs?: string;
}
export type PState = 'later' | 'hidden' | 'waiting' | 'walking' | 'onhook' | 'aboard' | 'safe' | 'dead';
export interface Person {
  id: string;
  name: string;
  look: PersonDef['look'];
  p: V3;
  v: V3;
  home: V3;
  state: PState;
  by: 'land' | 'winch';
  to: SiteId;
  cond: number;
  drain: number;
  fragile: boolean;
  hook: number;
  after: string;
  hidden: boolean;
  raft: boolean;
  cabin: boolean;
  area: { x: number; z: number; r: number } | null;
}
export interface Cargo {
  id: string;
  name: string;
  kg: number;
  p: V3;
  vy: number;
  state: 'later' | 'ready' | 'hook' | 'falling' | 'placed' | 'broken';
  to: SiteId;
  cond: number;
  hook: number;
  after: string;
}
export interface Fire {
  id: string;
  p: V3;
  hp: number;
}
export interface GameEvent {
  type: string;
  id?: string;
  text?: string;
  n?: number;
  p?: V3;
}
export interface Game {
  mission: string;
  mode: FlightMode;
  seed: number;
  t: number;
  steps: number;
  heli: Heli;
  winch: Winch;
  people: Person[];
  cargo: Cargo[];
  fires: Fire[];
  bucket: { on: boolean; water: number } | null;
  weather: Weather;
  wind: V3;
  dust: number;
  inCloud: number;
  damage: number;
  bumpWait: number;
  unloadWait: number;
  holdOff: number;
  target: string;
  status: 'fly' | 'done' | 'failed';
  why: string;
  wantSnap: boolean;
  retries: number;
  flown: number;
  events: GameEvent[];
  endless: boolean;
  precise: boolean;
  low: boolean;
  dropHeld: boolean;
  doneWait: number;
}
const placeV = (w: World, at: Place): V3 => {
  if (typeof at === 'string') return siteV(w, at);
  if ('cabin' in at) {
    const c = w.cabins[at.cabin];
    return { x: c.x, y: c.y - 2.6, z: c.z };
  }
  if ('crevasse' in at) return crevassePoint(w, at.crevasse);
  return { x: at.x, y: w.surface(at.x, at.z), z: at.z };
};
export function makePerson(w: World, d: PersonDef): Person {
  const p = placeV(w, d.at);
  return {
    id: d.id,
    name: d.name,
    look: d.look,
    p,
    v: v3(),
    home: { ...p },
    state: d.aboard ? 'aboard' : d.after ? 'later' : d.hidden ? 'hidden' : 'waiting',
    by: d.by,
    to: d.to ?? 'hospital',
    cond: d.cond ?? 100,
    drain: d.drain ?? 0,
    fragile: !!d.fragile,
    hook: 0,
    after: d.after ?? '',
    hidden: !!d.hidden,
    raft: !!d.raft,
    cabin: typeof d.at === 'object' && 'cabin' in d.at,
    area: d.area ?? null,
  };
}
export interface Setup {
  craft?: AircraftId;
  kit?: KitId[];
  mode?: FlightMode;
  seed?: number;
}
export function newGame(def: MissionDef, w: World, o: Setup = {}): Game {
  const s = siteV(w, def.start),
    type = o.craft ?? def.craft,
    kit = [...new Set(o.kit ?? def.kit)];
  s.y += 1.7 * AIRCRAFT[type].size;
  const heli = newHeli(type, kit, o.mode ?? 'assisted', s, ((def.yaw ?? 0) * Math.PI) / 180, def.fuel ?? 1);
  const people = def.people.map((p) => makePerson(w, p));
  heli.payload = people.filter((p) => p.state === 'aboard').length * 85;
  return {
    mission: def.id,
    mode: heli.mode,
    seed: o.seed ?? 1,
    t: 0,
    steps: 0,
    heli,
    winch: newWinch(heli),
    people,
    cargo: (def.cargo ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      kg: c.kg,
      p: placeV(w, c.at),
      vy: 0,
      state: c.after ? 'later' : 'ready',
      to: c.to,
      cond: 100,
      hook: 0,
      after: c.after ?? '',
    })),
    fires: (def.fires ?? []).map((f) => ({ id: f.id, p: { x: f.x, y: w.terrain.height(f.x, f.z), z: f.z }, hp: 1 })),
    bucket: def.bucket ? { on: true, water: 0 } : null,
    weather: weatherAt(def.weather, 0),
    wind: v3(),
    dust: 0,
    inCloud: 0,
    damage: 0,
    bumpWait: 0,
    unloadWait: 0,
    holdOff: 0,
    target: '',
    status: 'fly',
    why: '',
    wantSnap: true,
    retries: 0,
    flown: 0,
    events: [{ type: 'start' }],
    endless: false,
    precise: false,
    low: true,
    dropHeld: false,
    doneWait: 0,
  };
}
const FUEL_SITES: SiteId[] = ['base', 'hut'];
export const padOf = (g: Game, extra = 6): SiteId | null => {
  for (const k of [
    'base',
    'hospital',
    'hut',
    'liftTop',
    'liftBase',
    'glacierHigh',
    'glacierLow',
    'avalancheA',
    'upperValley',
    'riverside',
    'meadow',
  ] as SiteId[]) {
    const s = SITES[k] as { x: number; z: number; r?: number };
    if (dist2(g.heli.p, s) < (s.r ?? 8) + extra) return k;
  }
  return null;
};
export const aglOf = (g: Game, w: World) => Math.max(0, g.heli.p.y - w.surface(g.heli.p.x, g.heli.p.z) - standHeight(g.heli));
export const aboard = (g: Game) => g.people.filter((p) => p.state === 'aboard').length;
export const seatsLeft = (g: Game) => AIRCRAFT[g.heli.type].seats - aboard(g);
export const washFloor = (g: Game) => 11 * AIRCRAFT[g.heli.type].wash; // stay above this over people

/** Fastest ground speed the assisted stick asks for. It drops when the line is out so hovering is precise,
 *  and sits in between while carrying a load to somewhere far off. */
export function assistTop(g: Game): number {
  const h = g.heli;
  if (g.winch.len <= 3) return g.precise ? 6 : g.low ? 12 : 52;
  const slung = g.cargo.find((c) => c.state === 'hook');
  if (slung) return g.precise || dist2(h.p, SITES[slung.to]) < 45 ? 4.5 : 26;
  if (g.bucket?.water) return g.precise || g.fires.some((f) => f.hp > 0 && dist2(f.p, h.p) < 45) ? 6 : 26;
  return g.precise || g.people.some((p) => p.state === 'waiting' && p.by === 'winch' && dist2(p.p, h.p) < 16) ? 4.5 : 7;
}

/** How far away someone can be noticed. */
export function spotRange(g: Game, w: World, p: V3): number {
  const k = g.heli.kit,
    night = isNight(g.weather.hour);
  let r = night ? (k.includes('light') ? 230 : 95) : 330;
  if (w.terrain.forestAt(p.x, p.z) > 0.4) r *= 0.55;
  if (k.includes('thermal')) r = Math.max(r * 1.6, 620);
  return Math.min(r, Math.max(70, g.weather.haze * 0.75));
}
function sees(w: World, a: V3, b: V3) {
  for (let i = 1; i < 10; i++) {
    const t = i / 10;
    if (w.terrain.height(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > a.y + (b.y + 2 - a.y) * t) return false;
  }
  return true;
}

export function step(g: Game, w: World, inp: Input, plan: WeatherPlan) {
  if (g.status !== 'fly') return;
  const dt = DT,
    h = g.heli,
    wi = g.winch;
  g.t += dt;
  g.steps++;
  const ev = (type: string, id?: string, n?: number, p?: V3, text?: string) => g.events.push({ type, id, n, p, text });
  if (g.steps % 12 === 1) g.weather = weatherAt(plan, g.t);
  windAt(g.wind, g.weather, w, h.p, g.t + g.seed * 97);
  const held = g.people.find((p) => p.state === 'onhook'),
    slung = g.cargo.find((c) => c.state === 'hook');
  const heavy = !!slung || !!g.bucket?.water;
  wi.load = (held ? 85 : 0) + (slung ? slung.kg : 0) + (g.bucket ? 25 + g.bucket.water * 380 : 0);
  const near = g.people.some((p) => p.state === 'waiting' && p.by === 'winch' && dist2(p.p, h.p) < 16);
  g.low = aglOf(g, w) < 15 && hypot2(h.v.x, h.v.z) < 9;
  const wasGrounded = h.grounded,
    vx = h.v.x,
    vz = h.v.z;
  stepHeli(h, inp, g.wind, w, wi.pull, wi.len, g.precise || (near && wi.len > 3 && h.mode !== 'manual'), assistTop(g), dt);
  const b = collideHeli(h, w, dt);
  g.bumpWait -= dt;
  if (b.kind === 'hit') {
    g.damage += b.hurt;
    ev('hit', b.what, b.hurt, { ...h.p });
  }
  if (!wasGrounded && h.grounded) ev('touchdown', undefined, hypot2(vx, vz));
  if (wasGrounded && !h.grounded) ev('liftoff');

  // Keep inside the map
  const edge = 3930;
  if (Math.abs(h.p.x) > edge) {
    h.v.x -= Math.sign(h.p.x) * 14 * dt;
  }
  if (Math.abs(h.p.z) > edge) {
    h.v.z -= Math.sign(h.p.z) * 14 * dt;
  }

  // Weather on the aircraft
  g.inCloud = clamp((h.p.y - g.weather.cloud) / 35, 0, 1);
  const wet = Math.max(g.inCloud, g.weather.snow > 0.75 ? 0.25 : 0);
  h.ice = clamp(h.ice + (g.weather.freezing && wet > 0.05 && !h.kit.includes('antiice') ? wet / 48 : -1 / 40) * dt, 0, 1);
  const agl = aglOf(g, w),
    size = AIRCRAFT[h.type];
  const dusty =
    !h.grounded && w.snowAt(h.p.x, h.p.z, g.weather.snow > 0.3 ? 0.5 : 0)
      ? clamp(1 - agl / (13 * size.wash), 0, 1) * h.power * 1.4
      : 0;
  g.dust += (clamp(dusty, 0, 1) - g.dust) * dt * 1.5;

  // What the hook is reaching for
  const hook = hookPos(wi),
    free = !held && !slung && !(g.bucket && (g.bucket.water > 0 || (wi.len > STOWED + 0.3 && g.fires.some((f) => f.hp > 0))));
  let reach: V3 | null = null;
  const reachR = h.mode === 'assisted' ? 5.5 : h.mode === 'standard' ? 4.5 : 3.2;
  if (free && wi.len > 5) {
    for (const p of g.people) {
      if (p.by !== 'winch' || p.state !== 'waiting') continue;
      const d = dist2(p.p, hook),
        dy = hook.y - p.p.y - 0.9,
        rel = hypot2(wi.hookV.x - p.v.x, wi.hookV.z - p.v.z);
      if (d < reachR && Math.abs(dy) < 5) reach = p.p;
      if (d < 2.4 && dy > -2.6 && dy < 2.6 && rel < 3) {
        if (seatsLeft(g) <= 0) {
          if (g.bumpWait <= 0) {
            ev('full');
            g.bumpWait = 4;
          }
        } else {
          p.hook += dt / 2;
          if (p.hook >= 1) {
            p.state = 'onhook';
            p.hook = 0;
            ev('hooked', p.id);
          }
        }
      } else p.hook = Math.max(0, p.hook - dt * 0.5);
      if (reach) break;
    }
    if (!reach && !aboardBlocks(g))
      for (const c of g.cargo) {
        if (c.state !== 'ready') continue;
        const d = dist2(c.p, hook),
          dy = hook.y - c.p.y - 1;
        if (d < reachR + 1 && Math.abs(dy) < 5) reach = c.p;
        if (d < 2.6 && Math.abs(dy) < 2.6) {
          c.hook += dt / 1.2;
          if (c.hook >= 1) {
            c.state = 'hook';
            c.hook = 0;
            g.holdOff = 1.5;
            ev('slung', c.id);
          }
        } else c.hook = Math.max(0, c.hook - dt);
      }
  }
  const minLen = slung ? 8 : g.bucket?.water ? 7 : STOWED;
  stepWinch(wi, h, inp.winch, windAt(v3(), g.weather, w, hook, g.t + g.seed * 97), w, reach, minLen, heavy, dt);
  const hk = hookPos(wi);

  if (held) {
    held.p.x = hk.x;
    held.p.y = hk.y - 0.9;
    held.p.z = hk.z;
    if (wi.bang > 3.4 && g.bumpWait <= 0) {
      const n = (wi.bang - 3.4) * 5 + 4;
      held.cond -= n;
      g.bumpWait = 0.7;
      ev('banged', held.id, n, { ...hk }, wi.what);
    }
    if (wi.len <= STOWED + 0.35) {
      held.state = 'aboard';
      h.payload += 85;
      g.wantSnap = true;
      ev('aboard', held.id);
    }
  }
  if (slung) {
    slung.p.x = hk.x;
    slung.p.y = hk.y - 1;
    slung.p.z = hk.z;
    g.holdOff -= dt;
    if (wi.bang > 4.5 && g.bumpWait <= 0) {
      const n = (wi.bang - 4.5) * 7 + 5;
      slung.cond -= n;
      g.bumpWait = 0.7;
      ev('cargohit', slung.id, n, { ...hk });
      if (slung.cond <= 0) slung.state = 'broken';
    }
    const to = SITES[slung.to] as { x: number; z: number; r?: number },
      inZone = dist2(slung.p, to) < (to.r ?? 10);
    if (g.holdOff <= 0 && wi.touching && inZone && hypot2(wi.hookV.x, wi.hookV.z) < 2.5) {
      slung.state = 'placed';
      g.wantSnap = true;
      ev('placed', slung.id);
    } else if (inp.drop && !g.dropHeld) {
      slung.state = 'falling';
      slung.vy = 0;
      ev('dropped', slung.id);
    }
  }
  for (const c of g.cargo)
    if (c.state === 'falling') {
      c.vy -= G9 * dt;
      c.p.y += c.vy * dt;
      const s = w.surface(c.p.x, c.p.z);
      if (c.p.y <= s) {
        c.p.y = s;
        c.cond -= Math.max(0, -c.vy - 5) * 9;
        const to = SITES[c.to] as { x: number; z: number; r?: number };
        c.state = c.cond <= 0 || w.isLake(c.p.x, c.p.z) ? 'broken' : dist2(c.p, to) < (to.r ?? 10) ? 'placed' : 'ready';
        ev(c.state === 'placed' ? 'placed' : 'cargohit', c.id, -c.vy, { ...c.p });
        if (c.state === 'placed') g.wantSnap = true;
      }
    }
  if (g.bucket) {
    const over = w.isLake(hk.x, hk.z);
    if (over && hk.y < LAKE.level + 1.3 && g.bucket.water < 1 && wi.len > 4) {
      g.bucket.water = Math.min(1, g.bucket.water + dt / 1.8);
      if (g.bucket.water === 1) ev('filled');
    }
    if (inp.drop && !g.dropHeld && g.bucket.water > 0.1) {
      const gy = w.surface(hk.x, hk.z),
        hgt = Math.max(0, hk.y - gy),
        fall = Math.sqrt((2 * hgt) / G9),
        lx = hk.x + wi.hookV.x * fall * 0.7 + g.wind.x * fall * 0.15,
        lz = hk.z + wi.hookV.z * fall * 0.7 + g.wind.z * fall * 0.15,
        rad = 14 + hgt * 0.18;
      ev('water', undefined, g.bucket.water, { x: lx, y: gy, z: lz });
      for (const f of g.fires) {
        const d = hypot2(f.p.x - lx, f.p.z - lz);
        if (f.hp > 0 && d < rad) {
          f.hp -= g.bucket.water * clamp(1.35 - d / rad - hgt / 130, 0, 1.1);
          if (f.hp <= 0.05) {
            f.hp = 0;
            g.wantSnap = true;
            ev('fireout', f.id);
          }
        }
      }
      g.bucket.water = 0;
    }
  }
  g.dropHeld = inp.drop;
  for (const f of g.fires)
    if (f.hp > 0) {
      const d = dist2(f.p, h.p),
        up = h.p.y - f.p.y;
      const fan = d < 22 && up < 18 * size.wash ? 0.02 : 0.0012;
      f.hp = Math.min(1, f.hp + fan * dt);
      if (d < 9 && up < 16) {
        h.hull -= 6 * dt;
        g.damage += 6 * dt;
        if (h.hull <= 0) h.dead ||= 'The fire reached the aircraft.';
      }
    }

  // People
  g.unloadWait -= dt;
  const pad = h.settled > 0.6 ? padOf(g) : null;
  let washing = false;
  for (const p of g.people) {
    if (p.state === 'later') {
      if (jobDone(g, p.after)) {
        p.state = p.hidden ? 'hidden' : 'waiting';
        ev('appear', p.id);
      }
      continue;
    }
    if (p.state === 'safe' || p.state === 'dead') continue;
    if (p.state !== 'aboard') p.cond -= p.drain * dt;
    else p.cond -= p.drain * 0.35 * dt;
    if (p.fragile && p.state === 'aboard' && h.g > 5.4) p.cond -= Math.min(0.9, (h.g - 5.4) * 0.25) * dt;
    if (p.state === 'hidden' && g.steps % 20 === 0) {
      const d = dist3(h.p, p.p);
      if (d < spotRange(g, w, p.p) && (d < 60 || sees(w, h.p, p.p))) {
        p.state = 'waiting';
        ev('spotted', p.id);
        g.target = p.id;
      }
    }
    if (p.state === 'waiting' || p.state === 'hidden') {
      const d = dist2(p.p, h.p),
        up = h.p.y - p.p.y;
      if (p.raft) {
        const push =
            d < 26 * size.wash && !h.grounded
              ? clamp(1 - up / (17 * size.wash), 0, 1) * clamp(1 - d / (26 * size.wash), 0, 1) * 7
              : 0,
          q = Math.max(1, d);
        const tx = g.wind.x * 0.045 + ((p.p.x - h.p.x) / q) * push + Math.sin(g.t * 0.2) * 0.3,
          tz = g.wind.z * 0.045 + ((p.p.z - h.p.z) / q) * push + Math.cos(g.t * 0.17) * 0.3;
        p.v.x += (tx - p.v.x) * dt * 0.8;
        p.v.z += (tz - p.v.z) * dt * 0.8;
        const nx = p.p.x + p.v.x * dt,
          nz = p.p.z + p.v.z * dt;
        if (lakeField(nx, nz) < -0.12) {
          p.p.x = nx;
          p.p.z = nz;
        } else p.v.x = p.v.z = 0;
        p.p.y = LAKE.level + 0.15 + Math.sin(g.t * 1.3) * 0.12;
        if (push > 1.5) washing = true;
      } else if (p.cabin) {
        const s = 0.9 + g.weather.wind * 0.11,
          px = p.p.x,
          pz = p.p.z;
        p.p.x = p.home.x + Math.sin(g.t * 0.85) * s;
        p.p.z = p.home.z + Math.sin(g.t * 0.62 + 1) * s * 0.6;
        p.v.x = (p.p.x - px) / dt;
        p.v.z = (p.p.z - pz) / dt;
      }
      if (p.by === 'winch' && p.state === 'waiting' && d < 15 * size.wash && up < washFloor(g) && up > -2 && !h.grounded) {
        p.cond -= 2.2 * dt;
        washing = true;
      }
      if (p.by === 'land' && p.state === 'waiting' && h.settled > 0.5 && d < 45 && Math.abs(up) < 14) {
        if (seatsLeft(g) > g.people.filter((q) => q.state === 'walking').length) {
          p.state = 'walking';
          ev('walking', p.id);
        }
      }
    }
    if (p.state === 'walking') {
      if (!h.grounded) {
        p.state = 'waiting';
        p.v = v3();
        continue;
      }
      const d = dist2(p.p, h.p),
        q = 2.9 / Math.max(0.1, d);
      p.v.x = (h.p.x - p.p.x) * q;
      p.v.z = (h.p.z - p.p.z) * q;
      p.p.x += p.v.x * dt;
      p.p.z += p.v.z * dt;
      p.p.y = w.surface(p.p.x, p.p.z);
      if (d < 3.4 * size.size) {
        p.state = 'aboard';
        p.v = v3();
        h.payload += 85;
        g.wantSnap = true;
        ev('aboard', p.id);
      }
    }
    if (p.state === 'aboard' && pad === p.to && g.unloadWait <= 0) {
      p.state = 'safe';
      h.payload = Math.max(0, h.payload - 85);
      p.p = { ...h.p };
      g.unloadWait = 0.8;
      g.wantSnap = true;
      ev('safe', p.id);
    }
    if (p.cond <= 0) {
      p.cond = 0;
      if (p.state === 'aboard') h.payload = Math.max(0, h.payload - 85);
      p.state = 'dead';
      ev('lost', p.id);
      if (!g.endless) {
        g.status = 'failed';
        g.why = `${p.name} didn't make it.`;
      }
    }
  }
  if (washing && g.bumpWait <= 0) {
    ev('wash');
    g.bumpWait = 5;
  }
  for (const c of g.cargo) {
    if (c.state === 'later' && jobDone(g, c.after)) {
      c.state = 'ready';
      ev('appear', c.id);
    }
    if (c.state === 'broken' && !g.endless) {
      g.status = 'failed';
      g.why = `The ${c.name.toLowerCase()} was destroyed.`;
    }
  }
  if (pad && FUEL_SITES.includes(pad)) {
    const cap = tankOf(h.type, h.kit);
    if (h.fuel < cap) {
      const was = h.fuel;
      h.fuel = Math.min(cap, h.fuel + (cap / 11) * dt);
      if (was < cap * 0.97 && h.fuel >= cap * 0.97) ev('fuelled');
    }
    if (h.hull < 100) h.hull = Math.min(100, h.hull + 7 * dt);
  }
  if (h.dead && g.status === 'fly') {
    g.status = 'failed';
    g.why = h.dead;
    ev('crash', undefined, 0, { ...h.p });
  }
  // Down with dry tanks and nobody left to set down here: there is no way to carry on
  if (
    g.status === 'fly' &&
    !g.endless &&
    h.fuel <= 0 &&
    h.settled > 5 &&
    !(pad && FUEL_SITES.includes(pad)) &&
    !allDone(g) &&
    !g.people.some((p) => p.state === 'aboard' && p.to === pad)
  ) {
    g.status = 'failed';
    g.why = 'You ran out of fuel.';
  }
  if (g.status === 'fly' && !g.endless && allDone(g)) {
    g.doneWait += dt;
    if (g.doneWait > 1.2) {
      g.status = 'done';
      ev('done');
    }
  }
}
const G9 = 9.81;
const aboardBlocks = (g: Game) => !!g.bucket;
export const jobDone = (g: Game, id: string) =>
  g.people.some((p) => p.id === id && p.state === 'safe') ||
  g.cargo.some((c) => c.id === id && c.state === 'placed') ||
  (id === 'fires' && g.fires.every((f) => f.hp <= 0));
export const allDone = (g: Game) =>
  g.people.every((p) => p.state === 'safe') && g.cargo.every((c) => c.state === 'placed') && g.fires.every((f) => f.hp <= 0);

export interface Goal {
  kind: 'winch' | 'land' | 'search' | 'sling' | 'place' | 'water' | 'fire' | 'deliver' | 'home';
  id: string;
  p: V3;
  r: number;
  name: string;
}
/** What to do next. The markers, the coach and the autopilot all read this. */
export function goalOf(g: Game, w: World): Goal {
  const h = g.heli,
    pad = (id: SiteId): Goal => ({
      kind: 'deliver',
      id,
      p: siteV(w, id),
      r: ((SITES[id] as { r?: number }).r ?? 10) + 4,
      name: SITES[id].name,
    });
  const slung = g.cargo.find((c) => c.state === 'hook');
  if (slung) return { ...pad(slung.to), kind: 'place', name: SITES[slung.to].name };
  const held = g.people.find((p) => p.state === 'onhook');
  if (held) return { kind: 'winch', id: held.id, p: held.p, r: 3, name: held.name };
  const live = g.fires.filter((f) => f.hp > 0);
  if (g.bucket && live.length) {
    if (g.bucket.water > 0.5) {
      const f = near(live, h.p);
      return { kind: 'fire', id: f.id, p: f.p, r: 11, name: 'Fire' };
    }
    return { kind: 'water', id: 'lake', p: { x: -1330, y: LAKE.level, z: 640 }, r: 60, name: 'Fill at the lake' };
  }
  const team = g.people.find((p) => p.state === 'aboard' && p.look === 'team');
  if (team) return pad(team.to);
  const open = g.people.filter((p) => p.state === 'waiting' || p.state === 'hidden' || p.state === 'walking'),
    loads = g.cargo.filter((c) => c.state === 'ready' || c.state === 'falling');
  if (open.length && seatsLeft(g) > 0) {
    let p = open.find((q) => q.id === g.target);
    if (!p) {
      p = [...open].sort((a, b) => dist2(a.p, h.p) - a.drain * 900 - dist2(b.p, h.p) + b.drain * 900)[0];
      g.target = p.id;
    }
    if (p.state === 'hidden') {
      const a = p.area ?? { x: p.p.x, z: p.p.z, r: 200 };
      return { kind: 'search', id: p.id, p: { x: a.x, y: w.surface(a.x, a.z), z: a.z }, r: a.r, name: `Search for ${p.name}` };
    }
    return { kind: p.by, id: p.id, p: p.p, r: p.by === 'land' ? 32 : 3, name: p.name };
  }
  const ab = g.people.filter((p) => p.state === 'aboard');
  if (ab.length) return pad(ab.map((p) => p.to).sort((a, b) => dist2(SITES[a], h.p) - dist2(SITES[b], h.p))[0]);
  if (loads.length) return { kind: 'sling', id: loads[0].id, p: loads[0].p, r: 4, name: loads[0].name };
  return { ...pad('base'), kind: 'home' };
}
const near = <T extends { p: V3 }>(l: T[], p: V3) => [...l].sort((a, b) => dist2(a.p, p) - dist2(b.p, p))[0];
export function nextTarget(g: Game) {
  const open = g.people.filter((p) => p.state === 'waiting' || p.state === 'hidden');
  if (open.length < 2) return;
  g.target = open[(open.findIndex((p) => p.id === g.target) + 1) % open.length].id;
}

export interface Score {
  stars: number;
  gentle: boolean;
  swift: boolean;
  care: number;
  time: number;
  damage: number;
}
export const GENTLE = 80;
export function scoreOf(g: Game, def: MissionDef): Score {
  const all = [...g.people.map((p) => p.cond), ...g.cargo.map((c) => c.cond)],
    care = all.length ? Math.min(...all) : 100;
  const gentle = care >= (def.gentle ?? GENTLE) && g.damage < 15,
    swift = g.t <= def.par;
  return { stars: g.status === 'done' ? 1 + +gentle + +swift : 0, gentle, swift, care, time: g.t, damage: g.damage };
}

/** Save a safe moment to come back to. */
export function takeSnap(g: Game, w: World): string | null {
  if (!g.wantSnap || g.status !== 'fly') return null;
  const h = g.heli,
    a = aglOf(g, w);
  if (!(h.settled > 0.3 || (a > 7 && Math.abs(h.v.y) < 3.5 && hypot2(h.v.x, h.v.z) < 16)) || h.hull < 20 || h.vrs > 0.2)
    return null;
  g.wantSnap = false;
  const ev = g.events;
  g.events = [];
  const s = JSON.stringify(g);
  g.events = ev;
  return s;
}

/** Turns uneven frames into even steps. A very long frame slows the game down instead of breaking it. */
export class Clock {
  left = 0;
  run(frame: number, f: () => void): number {
    this.left += Math.min(frame, 0.1);
    let n = 0;
    while (this.left >= DT) {
      f();
      this.left -= DT;
      n++;
    }
    return n;
  }
}
export { HOOK_KG };
