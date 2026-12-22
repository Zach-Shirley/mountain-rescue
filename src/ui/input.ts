import type { Input } from '../sim/heli.ts';
import { clamp } from '../sim/math.ts';
import { KeyStick } from '../sim/stick.ts';
export type Device = 'keys' | 'pad' | 'touch';
export type Action = 'pause' | 'camera' | 'target' | 'mute' | 'retry' | 'map';
const HOLD: Record<string, [keyof Omit<Input, 'drop'>, number]> = {
  KeyW: ['pitch', 1],
  ArrowUp: ['pitch', 1],
  KeyS: ['pitch', -1],
  ArrowDown: ['pitch', -1],
  KeyD: ['roll', 1],
  ArrowRight: ['roll', 1],
  KeyA: ['roll', -1],
  ArrowLeft: ['roll', -1],
  KeyE: ['yaw', 1],
  KeyQ: ['yaw', -1],
  Space: ['climb', 1],
  ShiftLeft: ['climb', -1],
  ShiftRight: ['climb', -1],
  KeyR: ['winch', 1],
  KeyF: ['winch', -1],
};
const TAP: Record<string, Action> = { Escape: 'pause', KeyP: 'pause', KeyC: 'camera', KeyT: 'target', KeyM: 'mute' };
export class Controls {
  device: Device = 'keys';
  precise = false;
  mapHeld = false;
  private down = new Set<string>();
  private stick = new KeyStick();
  onAction: (a: Action) => void = () => {};
  onNav: (d: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back') => void = () => {};
  onDevice: () => void = () => {};
  playing = false;
  invertY = false;
  private padWas: boolean[] = [];
  touch = { lx: 0, ly: 0, rx: 0, ry: 0, winch: 0, drop: false };
  constructor() {
    addEventListener('keydown', (e) => {
      const typing = (e.target as HTMLElement).closest?.('input,select');
      if (typing && !this.playing) return;
      if (this.playing && (HOLD[e.code] || e.code === 'Tab' || e.code === 'KeyV' || e.code === 'KeyX')) e.preventDefault();
      if (e.repeat) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      this.set('keys');
      this.down.add(e.code);
      const a = TAP[e.code];
      if (a) this.onAction(a);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    document.addEventListener('visibilitychange', () => this.down.clear());
    addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') this.set('touch');
      },
      true,
    );
  }
  private set(d: Device) {
    if (this.device !== d) {
      this.device = d;
      this.onDevice();
    }
  }
  clear() {
    this.down.clear();
    this.stick = new KeyStick();
    this.touch = { lx: 0, ly: 0, rx: 0, ry: 0, winch: 0, drop: false };
  }
  /** Call once per frame. */
  read(dt: number): Input {
    const want: Input = { pitch: 0, roll: 0, yaw: 0, climb: 0, winch: 0, drop: this.down.has('KeyX') };
    for (const k of this.down) {
      const h = HOLD[k];
      if (h) want[h[0]] = clamp(want[h[0]] + h[1], -1, 1);
    }
    this.mapHeld = this.down.has('Tab');
    let precise = this.down.has('KeyV');
    const out = { ...this.stick.update(want, dt, precise) };
    const p = [...(navigator.getGamepads?.() ?? [])].find((g) => g && g.connected && g.mapping === 'standard');
    if (p) {
      const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86),
        b = p.buttons.map((q) => q.pressed),
        hit = (i: number) => b[i] && !this.padWas[i];
      const ax = [0, 1, 2, 3].map((i) => dz(p.axes[i] ?? 0));
      if (ax.some((v) => v) || b.some(Boolean)) this.set('pad');
      if (this.playing) {
        if (ax[0]) out.roll = ax[0];
        if (ax[1]) out.pitch = -ax[1] * (this.invertY ? -1 : 1);
        if (ax[2]) out.yaw = ax[2];
        if (ax[3]) out.climb = -ax[3];
        const w = p.buttons[6].value - p.buttons[7].value;
        if (Math.abs(w) > 0.08) out.winch = w;
        if (b[2]) out.drop = true;
        if (b[4] || b[5]) precise = true;
        if (hit(3)) this.onAction('camera');
        if (hit(1)) this.onAction('target');
        this.mapHeld ||= b[8];
      } else {
        if (hit(12)) this.onNav('up');
        if (hit(13)) this.onNav('down');
        if (hit(14)) this.onNav('left');
        if (hit(15)) this.onNav('right');
        if (hit(0)) this.onNav('ok');
        if (hit(1)) this.onNav('back');
      }
      if (hit(9)) this.onAction('pause');
      this.padWas = b;
    }
    const t = this.touch;
    if (t.lx || t.ly) {
      out.roll = t.lx;
      out.pitch = -t.ly;
    }
    if (t.rx || t.ry) {
      out.yaw = t.rx;
      out.climb = -t.ry;
    }
    if (t.winch) out.winch = t.winch;
    if (t.drop) out.drop = true;
    this.precise = precise;
    return out;
  }
  /** Names for the current device, used in every hint. */
  k(n: string): string {
    const K: Record<string, [string, string, string]> = {
      up: ['Space', 'Right stick up', 'Right stick up'],
      down: ['Shift', 'Right stick down', 'Right stick down'],
      fwd: ['W', 'Left stick', 'Left stick'],
      back: ['S', 'Left stick back', 'Left stick back'],
      move: ['W A S D', 'Left stick', 'Left stick'],
      turn: ['Q E', 'Right stick', 'Right stick'],
      lower: ['F', 'RT', 'Lower'],
      reel: ['R', 'LT', 'Reel in'],
      drop: ['X', 'X', 'Drop'],
      fine: ['V', 'LB', ''],
      cam: ['C', 'Y', 'View'],
    };
    return `<kbd>${K[n][this.device === 'keys' ? 0 : this.device === 'pad' ? 1 : 2]}</kbd>`;
  }
}
