import type { Input } from './heli.ts';
import { clamp, moveTo } from './math.ts';
/** Turns on/off keys into stick movement: a tap nudges, a hold reaches full travel. */
export class KeyStick {
  s: Input = { pitch: 0, roll: 0, yaw: 0, climb: 0, winch: 0, drop: false };
  update(want: Input, dt: number, precise = false): Input {
    const s = this.s;
    for (const k of ['pitch', 'roll', 'yaw', 'climb'] as const) {
      const w = clamp(want[k], -1, 1),
        back = Math.abs(w) < Math.abs(s[k]) || w * s[k] < 0;
      s[k] = moveTo(s[k], w, dt * (back ? 6 : precise ? 1.8 : 2.8));
    }
    s.winch = moveTo(s.winch, want.winch, dt * 5);
    s.drop = want.drop;
    return s;
  }
}
