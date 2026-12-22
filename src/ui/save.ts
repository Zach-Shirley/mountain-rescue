import { AIRCRAFT, KIT, type AircraftId, type KitId } from '../sim/aircraft.ts';
import type { FlightMode } from '../sim/heli.ts';
import { MISSIONS } from '../sim/missions.ts';
export interface Settings {
  mode: FlightMode;
  quality: 'auto' | 'low' | 'medium' | 'high';
  volume: number;
  mute: boolean;
  hints: boolean;
  radio: boolean;
  units: 'metric' | 'aviation';
  invertY: boolean;
  calm: boolean;
  lead: 'auto' | 'chase';
}
export interface Best {
  stars: number;
  time: number;
  care: number;
  gentle: boolean;
  swift: boolean;
}
export interface Save {
  v: 1;
  best: Record<string, Best>;
  shift: { score: number; saved: number };
  craft: AircraftId;
  kit: KitId[];
  set: Settings;
  intro: boolean;
}
const KEY = 'mountain-rescue:save';
const fresh = (): Save => ({
  v: 1,
  best: {},
  shift: { score: 0, saved: 0 },
  craft: 'finch',
  kit: [],
  intro: false,
  set: {
    mode: 'assisted',
    quality: 'auto',
    volume: 0.7,
    mute: false,
    hints: true,
    radio: true,
    units: 'metric',
    invertY: false,
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
    lead: 'auto',
  },
});
export function load(): Save {
  const f = fresh();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Save> | null;
    if (!s || typeof s !== 'object') return f;
    const num = (v: unknown, d: number) => (Number.isFinite(v) ? (v as number) : d),
      out: Save = {
        ...f,
        ...s,
        v: 1,
        best: {},
        shift: { score: num(s.shift?.score, 0), saved: num(s.shift?.saved, 0) },
        craft: s.craft && s.craft in AIRCRAFT ? s.craft : 'finch',
        kit: Array.isArray(s.kit) ? s.kit.filter((k) => k in KIT) : [],
        set: { ...f.set },
      };
    for (const [id, b] of Object.entries(s.best ?? {}))
      if (b && typeof b === 'object')
        out.best[id] = {
          stars: Math.max(1, Math.min(3, Math.round(num(b.stars, 1)))),
          time: num(b.time, 1e9),
          care: num(b.care, 0),
          gentle: !!b.gentle,
          swift: !!b.swift,
        };
    const given = (s.set ?? {}) as Record<string, unknown>,
      set = out.set as unknown as Record<string, unknown>,
      pick: Record<string, string[]> = {
        mode: ['assisted', 'standard', 'manual'],
        quality: ['auto', 'low', 'medium', 'high'],
        units: ['metric', 'aviation'],
        lead: ['auto', 'chase'],
      };
    for (const k in set) {
      const v = given[k];
      if (
        typeof v === typeof set[k] &&
        (!pick[k] || pick[k].includes(v as string)) &&
        (k !== 'volume' || ((v as number) >= 0 && (v as number) <= 1))
      )
        set[k] = v;
    }
    return out;
  } catch {
    return f;
  }
}
export function store(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage is off: play on without saving */
  }
}
export const wipe = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
};
export const starsOf = (s: Save) => MISSIONS.reduce((a, m) => a + (s.best[m.id]?.stars ?? 0), 0);
export const doneOf = (s: Save) => MISSIONS.filter((m) => s.best[m.id]).length;
export const unlocked = (s: Save, i: number) => i === 0 || !!s.best[MISSIONS[i - 1].id] || !!s.best[MISSIONS[i].id];
/** Keep the better of each result, so replaying never loses a star. */
export function record(s: Save, id: string, b: Best) {
  const o = s.best[id];
  const gentle = b.gentle || !!o?.gentle,
    swift = b.swift || !!o?.swift;
  s.best[id] = {
    stars: 1 + +gentle + +swift,
    gentle,
    swift,
    time: Math.min(b.time, o?.time ?? 1e9),
    care: Math.max(b.care, o?.care ?? 0),
  };
  store(s);
}
