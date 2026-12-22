import { loadWorld } from '../tests/env.ts'; import { missionById } from '../src/sim/missions.ts'; import { fly } from './fly.ts';
const [id, hands = 'clean', seed = '1', mode = 'assisted'] = process.argv.slice(2); const w = loadWorld(); const t = Date.now();
const r = fly(w, missionById(id)!, hands as never, +seed, { mode: mode as never }, true); void 0; console.log({ ...r, g: undefined }, Date.now() - t, 'ms');
