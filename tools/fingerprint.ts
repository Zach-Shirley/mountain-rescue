// Prints one hash per flight of the complete final state, and one for the map. Drawing or loading work must not change any of them. Usage: node tools/fingerprint.ts [out.txt]
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { MISSIONS } from '../src/sim/missions.ts';
import { loadWorld } from '../tests/env.ts';
import { fly } from './fly.ts';
const w = loadWorld(),
  hash = (...v: (string | ArrayBufferView)[]) => {
    const h = createHash('sha256');
    for (const q of v) h.update(q as string);
    return h.digest('hex').slice(0, 20);
  };
const T = w.terrain as unknown as Record<string, unknown>,
  W = w as unknown as Record<string, unknown>,
  arrays = (o: Record<string, unknown>) =>
    Object.keys(o)
      .sort()
      .filter((k) => ArrayBuffer.isView(o[k]))
      .map((k) => o[k] as ArrayBufferView);
const out = [`map ${hash(...arrays(T))}`, `trees ${w.treeCount} ${hash(...arrays(W))}`, `boxes ${hash(JSON.stringify(w.boxes))}`];
for (const m of MISSIONS)
  for (const [mode, hands] of [
    ['assisted', 'clean'],
    ['assisted', 'keys'],
    ['standard', 'sloppy'],
    ['manual', 'keys'],
  ] as const) {
    const r = fly(w, m, hands, 1, { mode });
    out.push(`${m.id} ${mode} ${hands} ${r.ok ? 'done' : 'failed'} ${r.t.toFixed(4)} ${hash(JSON.stringify(r.g))}`);
  }
if (process.argv[2]) writeFileSync(process.argv[2], out.join('\n') + '\n');
else console.log(out.join('\n'));
