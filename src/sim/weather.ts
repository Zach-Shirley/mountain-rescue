import { clamp, hypot2, lerp, noise, smooth, type V3 } from './math.ts';
import type { World } from './world.ts';

/** Each pair is [value at the start, value once `over` seconds have passed]. */
export interface WeatherPlan {
  wind: [number, number];
  from: number; // m/s, compass degrees the wind blows from
  gust: number; // 0..1
  cloud: [number, number]; // height of the cloud base, m
  snow: [number, number]; // 0..1
  rain?: [number, number];
  haze: [number, number]; // how far you can see, m
  over: number;
  t0?: number;
  freezing?: boolean;
  hour: number; // 0..24, sets the sun
}
export interface Weather {
  wind: number;
  wx: number;
  wz: number;
  gust: number;
  cloud: number;
  snow: number;
  rain: number;
  haze: number;
  freezing: boolean;
  hour: number;
}
export function weatherAt(p: WeatherPlan, t: number): Weather {
  const k = smooth(0, 1, clamp((t - (p.t0 ?? 0)) / Math.max(1, p.over), 0, 1)),
    a = (p.from * Math.PI) / 180,
    w = lerp(p.wind[0], p.wind[1], k);
  const rain = p.rain ?? [0, 0];
  return {
    wind: w,
    wx: -Math.sin(a) * w,
    wz: Math.cos(a) * w,
    gust: p.gust,
    cloud: lerp(p.cloud[0], p.cloud[1], k),
    snow: lerp(p.snow[0], p.snow[1], k),
    rain: lerp(rain[0], rain[1], k),
    haze: lerp(p.haze[0], p.haze[1], k),
    freezing: !!p.freezing,
    hour: p.hour,
  };
}
export const isNight = (hour: number) => hour < 6 || hour > 19.5;

/** Wind at a point: stronger over ridges, rising on windward slopes, sinking behind them, and gusting. */
export function windAt(out: V3, w: Weather, world: World, p: V3, t: number): V3 {
  const T = world.terrain,
    base = T.smoothHeight(p.x, p.z),
    e = 90;
  const wide =
    (T.smoothHeight(p.x + 500, p.z) +
      T.smoothHeight(p.x - 500, p.z) +
      T.smoothHeight(p.x, p.z + 500) +
      T.smoothHeight(p.x, p.z - 500)) /
    4;
  const exposed = clamp(1 + (base - wide) / 320, 0.55, 1.5) * lerp(1, 1.25, smooth(100, 500, p.y - base));
  const agl = Math.max(0, p.y - T.height(p.x, p.z)),
    low = 0.45 + 0.55 * smooth(0, 30, agl);
  const g = w.gust,
    s = w.wind * exposed * low;
  const g1 = noise(t * 0.33 + p.x / 260, p.z / 260 + 7) * 0.75 + noise(t * 0.9 + p.z / 90, p.x / 90 + 21) * 0.4;
  const g2 = noise(t * 0.4 + p.z / 210 + 50, p.x / 210) * 0.7 + noise(t * 1.1 + p.x / 80, p.z / 80 + 90) * 0.35;
  const l = Math.max(0.01, w.wind),
    dx = w.wx / l,
    dz = w.wz / l;
  const along = s * (1 + g * g1),
    side = s * g * g2 * 0.6;
  const slope =
    ((T.smoothHeight(p.x + e, p.z) - T.smoothHeight(p.x - e, p.z)) * dx +
      (T.smoothHeight(p.x, p.z + e) - T.smoothHeight(p.x, p.z - e)) * dz) /
    (2 * e);
  out.x = dx * along - dz * side;
  out.z = dz * along + dx * side;
  out.y = clamp(slope * s * 0.55, -5, 5) * (1 - smooth(150, 600, agl)) + g * g1 * w.wind * 0.08;
  return out;
}
export const windSpeed = (v: V3) => hypot2(v.x, v.z);
