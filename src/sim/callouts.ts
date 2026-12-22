// Endless shift: calls keep coming, the weather keeps changing, and three losses end it.
import { AIRCRAFT } from './aircraft.ts';
import { makePerson, type Game, type MissionDef, type PersonDef } from './game.ts';
import { SITES } from './layout.ts';
import { clamp, dist2, lerp, rng } from './math.ts';
import { weatherAt, type WeatherPlan } from './weather.ts';
import type { World } from './world.ts';

type Spot = {
  at: PersonDef['at'];
  by: 'land' | 'winch';
  look: PersonDef['look'];
  where: string;
  from: number;
  raft?: boolean;
  high?: number;
};
const SPOTS: Spot[] = [
  { at: { x: -768, z: 1766 }, by: 'land', look: 'hiker', where: 'Lakeside Meadow', from: 0 },
  { at: 'riverside', by: 'land', look: 'worker', where: 'South Bridge', from: 0 },
  { at: 'moor', by: 'winch', look: 'hiker', where: 'South Moor', from: 0 },
  { at: { x: -1500, z: 520 }, by: 'winch', look: 'swimmer', where: 'the lake', from: 1, raft: true },
  { at: 'shore', by: 'land', look: 'worker', where: 'the east shore', from: 0 },
  { at: 'camp', by: 'land', look: 'hiker', where: 'Middle Wood camp', from: 1 },
  { at: 'ravenLow', by: 'winch', look: 'climber', where: 'Raven Face', from: 2 },
  { at: 'forestB', by: 'winch', look: 'hiker', where: 'Middle Wood', from: 2 },
  { at: 'forestA', by: 'winch', look: 'hiker', where: 'West Wood', from: 3 },
  { at: 'forestC', by: 'winch', look: 'hiker', where: 'Pine Bank', from: 3 },
  { at: 'ridge', by: 'winch', look: 'hiker', where: 'Middle Fell', from: 3, high: 1060 },
  { at: 'upperValley', by: 'land', look: 'hiker', where: 'the upper valley', from: 2 },
  { at: 'glacierLow', by: 'land', look: 'skier', where: 'the glacier tongue', from: 3 },
  { at: 'avalancheA', by: 'winch', look: 'skier', where: 'the hut trail', from: 4 },
  { at: 'hornLedge', by: 'winch', look: 'climber', where: 'West Horn', from: 4 },
  { at: { cabin: 1 }, by: 'winch', look: 'skier', where: 'the stopped lift', from: 4 },
  { at: 'glacierHigh', by: 'land', look: 'skier', where: 'the upper glacier', from: 5, high: 1150 },
  { at: { crevasse: 0.5 }, by: 'winch', look: 'climber', where: 'a crevasse', from: 6 },
  { at: { crevasse: 0.75 }, by: 'winch', look: 'climber', where: 'a crevasse', from: 7 },
];
const NAMES =
  'Ana Ben Cleo Dev Edie Femi Gwen Hugo Isla Jack Kai Lola Milo Nina Omar Pia Quinn Remy Suki Tess Uma Vic Will Xan Yara Zed Arlo Bo Cass Dara'.split(
    ' ',
  );
export const SHIFT: MissionDef = {
  id: 'shift',
  title: 'Call-outs',
  idea: 'Endless shift',
  brief: '',
  start: 'base',
  yaw: -30,
  craft: 'finch',
  kit: [],
  par: 1,
  people: [],
  weather: { wind: [3, 3], from: 240, gust: 0.2, cloud: [2400, 2400], snow: [0, 0], haze: [12000, 12000], over: 1, hour: 9 },
};

export class Shift {
  plan: WeatherPlan;
  saved = 0;
  lost = 0;
  score = 0;
  calls = 0;
  private wait = 4;
  private r: () => number;
  private phase = 0;
  private seen = new Set<string>();
  private last = '';
  constructor(seed: number, hour = 9) {
    this.r = rng(seed);
    this.plan = { ...SHIFT.weather, hour };
  }
  /** Runs once per step after the rules. Returns text for the radio when there is news. */
  tick(g: Game, w: World, dt: number): { who: string; text: string; id?: string } | null {
    let news: { who: string; text: string; id?: string } | null = null;
    for (const p of g.people)
      if ((p.state === 'safe' || p.state === 'dead') && !this.seen.has(p.id)) {
        this.seen.add(p.id);
        if (p.state === 'safe') {
          this.saved++;
          const pts = Math.round(100 + p.cond * 2);
          this.score += pts;
          news = { who: 'Control', text: `${p.name} is safe. +${pts}` };
        } else {
          this.lost++;
          news = { who: 'Control', text: `We lost ${p.name}.` };
        }
        this.wait = Math.min(this.wait, 5);
      }
    if (g.people.length > 14) g.people = g.people.filter((p) => p.state !== 'safe' && p.state !== 'dead');
    const level = this.saved,
      open = g.people.filter((p) => ['waiting', 'hidden', 'walking', 'onhook'].includes(p.state)).length,
      max = 1 + Math.min(3, Math.floor(level / 4));
    this.wait -= dt;
    if (this.wait <= 0 && open < max) {
      this.wait = Math.max(28, 75 - level * 2.5);
      news = this.call(g, w, level) ?? news;
    }
    const ph = Math.floor(level / 3);
    if (ph > this.phase) {
      this.phase = ph;
      this.turn(g, level);
      news ??= { who: 'Control', text: 'Weather is changing. Check your wind and cloud.' };
    }
    return news;
  }
  private turn(g: Game, level: number) {
    const c = weatherAt(this.plan, g.t),
      bad = clamp(level / 24, 0, 1),
      k = this.r,
      storm = k() < 0.35 + bad * 0.3;
    const next = {
      wind: lerp(3, 9, k()) + bad * 6 * (storm ? 1 : 0.4),
      cloud: storm ? lerp(1500, 1000, bad * k()) : 2200,
      snow: storm ? k() * (0.3 + bad * 0.6) : 0,
      haze: storm ? lerp(5000, 1600, bad) : 11000,
    };
    const h = c.hour,
      hour = this.phase % 4 === 3 ? 22 : this.phase % 4 === 2 ? 18.4 : [9, 12.5, 15.5][this.phase % 3];
    void h;
    this.plan = {
      wind: [c.wind, next.wind],
      from: k() * 360,
      gust: 0.2 + 0.25 * bad,
      cloud: [c.cloud, next.cloud],
      snow: [c.snow, next.snow],
      haze: [c.haze, next.haze],
      over: 45,
      t0: g.t,
      freezing: storm,
      hour,
    };
  }
  private call(g: Game, w: World, level: number) {
    const c = this.plan.cloud[1],
      busy = g.people.filter((p) => p.state !== 'safe' && p.state !== 'dead');
    const pool = SPOTS.filter(
      (s) =>
        s.from <= level &&
        s.where !== this.last &&
        !(s.high && c < s.high + 40) &&
        !busy.some((b) => {
          const q = typeof s.at === 'string' ? SITES[s.at] : 'x' in s.at ? s.at : null;
          return q && dist2(q, b.home) < 200;
        }) &&
        !(typeof s.at === 'object' && 'cabin' in s.at && busy.some((b) => b.cabin)),
    );
    if (!pool.length) return null;
    const s = pool[Math.floor(this.r() * pool.length)],
      n = Math.min(AIRCRAFT[g.heli.type].seats, s.by === 'land' && this.r() < 0.4 ? 2 : 1);
    this.last = s.where;
    let first = '';
    let name = '';
    for (let i = 0; i < n; i++) {
      const id = `c${this.calls++}`;
      const free = NAMES.filter((q) => !g.people.some((p) => p.name === q));
      name = free[Math.floor(this.r() * free.length)];
      const def: PersonDef = {
        id,
        name,
        look: s.look,
        at: s.at,
        by: s.by,
        raft: s.raft,
        drain: 0.1 + Math.min(0.14, level * 0.006),
      };
      const p = makePerson(w, def);
      if (i) {
        p.p.x += 2;
        p.p.z += 1.5;
        p.home = { ...p.p };
      }
      g.people.push(p);
      g.events.push({ type: 'newcall', id });
      first ||= id;
    }
    return {
      who: 'Control',
      text:
        n > 1
          ? `Two people need picking up at ${s.where}.`
          : `${name} needs help at ${s.where}. ${s.by === 'winch' ? 'Winch job.' : 'You can land there.'}`,
      id: first,
    };
  }
}
