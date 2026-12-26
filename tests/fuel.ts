// Landing with dry tanks ends a mission, unless there is fuel here, someone to set down, or nothing to fail.
import assert from 'node:assert/strict';
import { DT, newGame, step, type Game } from '../src/sim/game.ts';
import { NO_INPUT } from '../src/sim/heli.ts';
import { MISSIONS } from '../src/sim/missions.ts';
import type { SiteId } from '../src/sim/layout.ts';
import { loadWorld } from './env.ts';
const w = loadWorld(),
  def = MISSIONS.find((m) => m.id === 'ankle')!;
/** Sitting on this pad with no fuel. */
const dry = (start: SiteId, set: (g: Game) => void = () => {}) => {
  const g = newGame({ ...def, start }, w, { seed: 4 });
  g.heli.fuel = 0;
  g.heli.settled = 0;
  set(g);
  return g;
};
const wait = (g: Game, s: number) => {
  for (let i = 0; i < s / DT && g.status === 'fly'; i++) {
    step(g, w, NO_INPUT, def.weather);
    g.events.length = 0;
  }
  return g;
};
const ride = (g: Game) => {
  g.people[0].state = 'aboard';
  g.heli.payload = 85;
};
let g = wait(dry('riverside'), 4);
assert.equal(g.status, 'fly', 'failed before the aircraft had settled');
wait(g, 4);
assert.equal(g.status, 'failed', 'stranded without fuel but the mission went on');
assert.equal(g.why, 'You ran out of fuel.');
g = wait(dry('riverside', ride), 8);
assert.equal(g.status, 'failed', 'a passenger for somewhere else kept a stranded mission going');
g = wait(dry('base'), 8);
assert.ok(g.status === 'fly' && g.heli.fuel > 0, 'the base did not refuel an empty aircraft');
g = wait(
  dry('riverside', (q) => (q.endless = true)),
  8,
);
assert.equal(g.status, 'fly', 'free flight and shifts do not end this way');
g = wait(dry('hospital', ride), 8);
assert.equal(g.status, 'done', 'gliding in to the hospital on the last drop still counts');
g = wait(
  dry('hospital', (q) => {
    ride(q);
    q.people.push({ ...structuredClone(q.people[0]), id: 'far', state: 'waiting' });
    q.people[1].p.x += 900;
    q.heli.settled = 9;
    q.unloadWait = 2;
  }),
  9,
);
assert.equal(g.people[0].state, 'safe', 'failed before the passenger got out');
assert.equal(g.status, 'failed');
console.log('fuel: stranded fails after 5 s; base, hospital and endless flying do not');
