import { fbm, ridged } from './math.ts';
/** Far mountains beyond the playable map. The map edge blends into this same shape. */
export function backdropHeight(x: number, z: number): number {
  const south = Math.max(0, 1 - Math.abs(x + 230) / 900) * (z > 0 ? 1 : 0);
  const y = 640 + ridged(x / 2600 + 3, z / 2600, 5) * 900 + fbm(x / 700, z / 700, 3) * 90;
  return y * (1 - south) + 400 * south;
}
