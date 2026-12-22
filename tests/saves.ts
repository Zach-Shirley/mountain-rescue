// Saves survive bad data and old versions; checkpoints put you back exactly where you were.
import assert from 'node:assert/strict';
const box = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => box.get(k) ?? null,
    setItem: (k: string, v: string) => void box.set(k, v),
    removeItem: (k: string) => void box.delete(k),
  },
  matchMedia: () => ({ matches: false }),
});
const S = await import('../src/ui/save.ts'),
  { MISSIONS } = await import('../src/sim/missions.ts'),
  { newGame, step, takeSnap, DT } = await import('../src/sim/game.ts'),
  { Pilot } = await import('../src/sim/autopilot.ts'),
  { loadWorld } = await import('./env.ts');
const KEY = 'mountain-rescue:save';
let s = S.load();
assert.equal(S.starsOf(s), 0);
assert.ok(S.unlocked(s, 0) && !S.unlocked(s, 1));
S.record(s, 'ankle', { stars: 2, gentle: true, swift: false, time: 200, care: 100 });
S.record(s, 'ankle', { stars: 2, gentle: false, swift: true, time: 100, care: 60 });
s = S.load();
assert.deepEqual(s.best.ankle, { stars: 3, gentle: true, swift: true, time: 100, care: 100 });
assert.ok(S.unlocked(s, 1));
for (const bad of [
  '{broken',
  'null',
  '5',
  '"text"',
  '[]',
  '{}',
  '{"best":null,"set":null,"shift":null}',
  '{"set":{"mode":"hover"}}',
  '{"craft":"ufo","kit":"x"}',
  '{"best":{"ankle":{"stars":"NaN"}}}',
]) {
  box.set(KEY, bad);
  const q = S.load();
  assert.ok(
    q.set.mode === 'assisted' && q.set.quality && q.shift.score >= 0 && q.craft === 'finch' && Array.isArray(q.kit),
    `bad save not repaired: ${bad}`,
  );
  assert.ok(Number.isFinite(S.starsOf(q)), `stars broken by ${bad}`);
}
box.set(
  KEY,
  JSON.stringify({
    v: 1,
    best: { ankle: { stars: 2, time: 120, care: 90, gentle: true, swift: false }, gone: { stars: 3 } },
    set: { volume: 0.2 },
  }),
);
s = S.load();
assert.equal(S.starsOf(s), 2);
assert.equal(s.set.volume, 0.2);
assert.equal(s.set.hints, true);
assert.deepEqual(
  MISSIONS.map((m) => m.id),
  [
    'ankle',
    'bog',
    'dinghy',
    'cablecar',
    'ledge',
    'supply',
    'night',
    'whiteout',
    'fell',
    'woods',
    'fire',
    'avalanche',
    'crevasse',
    'transfer',
    'longnight',
  ],
  'mission ids are saved, so they must never change',
);
// Checkpoints: carry on from the snapshot with the same sticks and end in the same place
const w = loadWorld();
let shots = 0;
for (const id of ['ankle', 'cablecar', 'supply', 'fire', 'fell']) {
  const def = MISSIONS.find((m) => m.id === id)!,
    g = newGame(def, w, { seed: 4 }),
    p = new Pilot(w, 'clean', 4);
  let snap = '',
    at = 0;
  const log: string[] = [],
    end = 200 / DT;
  for (let i = 0; i < end; i++) {
    const inp = { ...p.fly(g) };
    log.push(JSON.stringify(inp));
    step(g, w, inp, def.weather);
    g.events.length = 0;
    const q = takeSnap(g, w);
    if (q) {
      snap = q;
      at = i + 1;
      shots++;
    }
    if (g.status !== 'fly') break;
  }
  assert.ok(snap, `${id} never made a checkpoint`);
  const b = JSON.parse(snap);
  b.events = [];
  for (let i = at; i < log.length; i++) {
    step(b, w, JSON.parse(log[i]), def.weather);
    b.events.length = 0;
  }
  assert.deepEqual(
    [b.heli.p, b.people, b.winch.pos, b.fires, b.cargo],
    JSON.parse(JSON.stringify([g.heli.p, g.people, g.winch.pos, g.fires, g.cargo])),
    `${id}: restored flight went differently`,
  );
}
console.log(`saves: 10 damaged saves and 1 old save load safely; ${shots} checkpoints made, 5 restored and matched exactly`);
