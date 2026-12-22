// A long endless shift with the test pilot: calls arrive, people get home, nothing breaks.
import assert from 'node:assert/strict';
import { Pilot, type Hands } from '../src/sim/autopilot.ts';
import { SHIFT, Shift } from '../src/sim/callouts.ts';
import { DT, newGame, step } from '../src/sim/game.ts';
import type { AircraftId } from '../src/sim/aircraft.ts';
import { loadWorld } from './env.ts';
const w = loadWorld(),
  rows: string[] = [];
for (const [craft, hands, seed] of [
  ['finch', 'clean', 1],
  ['heron', 'keys', 2],
  ['bison', 'clean', 3],
] as [AircraftId, Hands, number][]) {
  const g = newGame(SHIFT, w, { craft, kit: ['light'], seed }),
    s = new Shift(seed * 77),
    p = new Pilot(w, hands, seed);
  g.endless = true;
  let i = 0;
  for (; i < 2400 / DT && g.status === 'fly' && s.lost < 3; i++) {
    step(g, w, p.fly(g), s.plan);
    s.tick(g, w, DT);
    g.events.length = 0;
    if (i % 1200 === 0) assert.ok(Number.isFinite(g.heli.p.x + g.heli.fuel));
  }
  rows.push(
    `${craft}/${hands} ${Math.round((i * DT) / 60)} min, ${s.saved} saved, ${s.lost} lost${g.status === 'failed' ? ` (${g.why})` : ''}`,
  );
  assert.ok(s.saved >= 6, `${rows.at(-1)}`);
  assert.ok(s.score >= s.saved * 100);
}
console.log('call-outs: ' + rows.join('; '));
