import { loadWorld } from '../tests/env.ts';
import { SITES } from '../src/sim/layout.ts';
import { crevassePoint } from '../src/sim/world.ts';
const t = Date.now();
const w = loadWorld();
console.log('load', Date.now() - t, 'ms trees', w.treeCount, 'boxes', w.boxes.length);
for (const [k, s] of Object.entries(SITES)) {
  let ring = '';
  for (let a = 0; a < 8; a++)
    ring += (
      w.terrain.height(s.x + Math.cos((a * Math.PI) / 4) * 25, s.z + Math.sin((a * Math.PI) / 4) * 25) -
      w.terrain.height(s.x, s.z)
    )
      .toFixed(0)
      .padStart(5);
  console.log(k.padEnd(12), w.terrain.height(s.x, s.z).toFixed(0), ring);
}
for (const q of [0, 0.25, 0.5, 0.75, 1]) {
  const c = crevassePoint(w, q);
  console.log(
    'crev',
    q,
    c.y.toFixed(0),
    'rim',
    [
      [-30, 0],
      [30, 0],
      [0, 30],
      [0, -30],
    ]
      .map(([a, b]) => w.terrain.height(c.x + a, c.z + b).toFixed(0))
      .join(' '),
  );
}
console.log(
  'cabins',
  w.cabins.map((c) => `${c.x | 0},${c.y | 0},${c.z | 0} agl ${(c.y - w.terrain.height(c.x, c.z)).toFixed(0)}`).join(' | '),
);
