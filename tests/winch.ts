// The winch line must act the same at any frame rate, never stretch and never blow up.
import assert from 'node:assert/strict';
import { AIRCRAFT, type AircraftId } from '../src/sim/aircraft.ts';
import { SHIFT } from '../src/sim/callouts.ts';
import { Clock, DT, newGame, step } from '../src/sim/game.ts';
import { NO_INPUT, type Input } from '../src/sim/heli.ts';
import { dist3, hypot2, rng } from '../src/sim/math.ts';
import { hookPos, winchPoint } from '../src/sim/winch.ts';
import { loadWorld } from './env.ts';
const w = loadWorld(),
  wild = { ...SHIFT.weather, wind: [12, 12] as [number, number], gust: 0.5 },
  calm = { ...SHIFT.weather, wind: [0, 0] as [number, number], gust: 0 };
const make = (craft: AircraftId, weather = wild, kit: 'longline'[] = []) => {
  const g = newGame({ ...SHIFT, weather }, w, { craft, kit, mode: 'assisted', seed: 5 });
  g.endless = true;
  g.heli.p.y += 130;
  g.heli.grounded = false;
  g.heli.rotor = 1;
  g.heli.coll = 0.7;
  return g;
};
/** Rough flying decided by game time, so every frame rate sees the same sticks. */
const rough = (t: number): Input => ({
  pitch: Math.sin(t * 1.7) > 0 ? 1 : -1,
  roll: Math.sin(t * 2.3 + 1) > 0 ? 1 : -1,
  yaw: Math.sin(t * 0.9) > 0.3 ? 1 : 0,
  climb: Math.sin(t * 1.1) * 0.6,
  winch: t < 22 ? -1 : Math.sin(t * 0.7) > 0 ? 1 : -1,
  drop: false,
});
const frames: Record<string, (r: () => number) => number> = {
  '10 fps': () => 0.1,
  '20 fps': () => 0.05,
  '30 fps': () => 1 / 30,
  '60 fps': () => 1 / 60,
  '144 fps': () => 1 / 144,
  uneven: (r) => (r() < 0.08 ? 0.1 : 0.004 + r() * 0.05),
};
let worst = 0;
for (const craft of Object.keys(AIRCRAFT) as AircraftId[])
  for (const kit of [[], ['longline']] as 'longline'[][]) {
    const ends: Record<string, string> = {};
    for (const [name, f] of Object.entries(frames)) {
      const g = make(craft, wild, kit),
        clk = new Clock(),
        r = rng(9);
      let n = 0;
      const total = Math.round(50 / DT);
      while (n < total)
        clk.run(f(r), () => {
          if (n >= total) return;
          step(g, w, rough(n * DT), wild);
          g.events.length = 0;
          g.heli.fuel = 200;
          n++;
          const s = dist3(winchPoint(g.heli), hookPos(g.winch)) / g.winch.len;
          worst = Math.max(worst, s);
          assert.ok(
            g.winch.pos.every(Number.isFinite) && Number.isFinite(g.heli.p.x + g.heli.v.y),
            `${craft} ${name}: not a number at ${n}`,
          );
        });
      ends[name] = JSON.stringify([g.winch.pos, g.heli.p, g.heli.v]);
    }
    for (const n in ends) assert.equal(ends[n], ends['60 fps'], `${craft}: ${n} ended somewhere else`);
  }
assert.ok(worst < 1.03, `line stretched to ${worst.toFixed(3)} of its length`);
// Left alone in still air, the swing must die away rather than grow
const swings: string[] = [];
for (const craft of Object.keys(AIRCRAFT) as AircraftId[]) {
  const g = make(craft, calm);
  const go = (s: number, i: Partial<Input>) => {
    let m = 0;
    for (let k = 0; k < s / DT; k++) {
      step(g, w, { ...NO_INPUT, ...i }, calm);
      g.events.length = 0;
      const a = winchPoint(g.heli),
        h = hookPos(g.winch);
      m = Math.max(m, hypot2(a.x - h.x, a.z - h.z));
    }
    return m;
  };
  go(18, { winch: -1 });
  go(2, { pitch: 1 });
  const first = go(6, {});
  go(14, {});
  const later = go(6, {});
  assert.ok(first > 0.8, `${craft}: no swing at all (${first.toFixed(2)} m)`);
  assert.ok(later < first * 0.35, `${craft}: swing ${first.toFixed(2)} m, still ${later.toFixed(2)} m 20 s later`);
  swings.push(`${craft} ${first.toFixed(1)} to ${later.toFixed(1)} m`);
}
console.log(
  `winch: same result at ${Object.keys(frames).length} frame rates for 6 set-ups; most stretch ${((worst - 1) * 100).toFixed(1)}%; swing after 20 s: ${swings.join(', ')}`,
);
