import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { Terrain } from '../src/sim/terrain.ts';
import { World } from '../src/sim/world.ts';
export const loadWorld = () =>
  new World(new Terrain(gunzipSync(readFileSync(new URL('../public/terrain.bin', import.meta.url)))));
