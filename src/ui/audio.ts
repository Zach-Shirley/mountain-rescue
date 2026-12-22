import type { Game } from '../sim/game.ts';
import { AIRCRAFT } from '../sim/aircraft.ts';
import { clamp, hypot2 } from '../sim/math.ts';
/** All sound is shaped noise: chopped air, turbine hiss, wind, thumps and a radio click. */
export class Sound {
  private c: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private chop!: GainNode;
  private chopG!: GainNode;
  private lfo!: OscillatorNode;
  private thump!: GainNode;
  private lfo2!: OscillatorNode;
  private turb!: BiquadFilterNode;
  private turbG!: GainNode;
  private wind!: GainNode;
  private windF!: BiquadFilterNode;
  private winch!: GainNode;
  private vol = 0.7;
  private mute = false;
  private live = false;
  start() {
    if (this.c) {
      void this.c.resume();
      return;
    }
    try {
      this.c = new AudioContext();
    } catch {
      return;
    }
    const c = this.c;
    this.out = c.createGain();
    const comp = c.createDynamicsCompressor();
    this.out.connect(comp).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b = b * 0.965 + w * 0.035;
      d[i] = b * 4.2 + w * 0.16;
    }
    const src = (type: BiquadFilterType, f: number, q: number) => {
      const s = c.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const fl = c.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      s.connect(fl).connect(g);
      s.start(0, Math.random() * 2);
      return { fl, g };
    };
    const pulse = (sharp: number) => {
      const w = c.createWaveShaper(),
        k = new Float32Array(257);
      for (let i = 0; i < 257; i++) k[i] = Math.pow(i / 256, sharp);
      w.curve = k;
      const o = c.createOscillator();
      o.frequency.value = 15;
      o.connect(w);
      o.start();
      return { o, w };
    };
    const a = src('bandpass', 420, 0.6),
      p1 = pulse(3.2);
    this.chopG = c.createGain();
    this.chopG.gain.value = 0;
    this.chop = a.g;
    a.g.gain.value = 0;
    p1.w.connect(this.chop.gain);
    this.chop.connect(this.chopG).connect(this.out);
    this.lfo = p1.o;
    const l = src('lowpass', 120, 0.9),
      p2 = pulse(2);
    this.thump = c.createGain();
    this.thump.gain.value = 0;
    p2.w.connect(l.g.gain);
    l.g.connect(this.thump).connect(this.out);
    this.lfo2 = p2.o;
    const t = src('bandpass', 2300, 5);
    this.turb = t.fl;
    this.turbG = t.g;
    t.g.connect(this.out);
    const w = src('bandpass', 600, 0.5);
    this.wind = w.g;
    this.windF = w.fl;
    w.g.connect(this.out);
    const m = src('bandpass', 1150, 7);
    this.winch = m.g;
    m.g.connect(this.out);
    this.level(this.vol, this.mute);
  }
  level(v: number, mute: boolean) {
    this.vol = v;
    this.mute = mute;
    if (this.c) this.out.gain.setTargetAtTime(mute || !this.live ? 0 : v * 0.9, this.c.currentTime, 0.06);
  }
  run(on: boolean) {
    if (this.live !== on) {
      this.live = on;
      this.level(this.vol, this.mute);
    }
  }
  update(g: Game) {
    const c = this.c;
    if (!c) return;
    const t = c.currentTime,
      h = g.heli,
      big = AIRCRAFT[h.type].size,
      r = h.dead ? 0 : h.rotor,
      sp = hypot2(h.v.x, h.v.z),
      S = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.08);
    const f = (15.5 / Math.sqrt(big)) * r + 0.01;
    S(this.lfo.frequency, f);
    S(this.lfo2.frequency, f);
    S(this.chopG.gain, r * r * (0.32 + 0.5 * h.power + h.vrs * 0.5));
    S(this.thump.gain, r * r * (0.6 + 0.9 * h.power) * big ** 0.5);
    S(this.turbG.gain, r * 0.1 * (0.5 + h.power));
    S(this.turb.frequency, 1300 + 1150 * r + 220 * h.power);
    S(this.wind.gain, clamp(sp / 55, 0, 1) ** 1.6 * 0.4 + clamp(hypot2(g.wind.x, g.wind.z) / 22, 0, 1) * 0.16);
    S(this.windF.frequency, 380 + sp * 11);
    S(this.winch.gain, Math.min(0.35, Math.abs(g.winch.speed) * 0.1));
  }
  burst(freq: number, len: number, gain: number, type: BiquadFilterType = 'lowpass', q = 0.8) {
    const c = this.c;
    if (!c || this.mute || !this.live) return;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain(),
      t = c.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 2);
    s.stop(t + len);
  }
  radio() {
    this.burst(1900, 0.07, 0.35, 'bandpass', 2);
    setTimeout(() => this.burst(1500, 0.05, 0.25, 'bandpass', 2), 95);
  }
  hit(n: number) {
    this.burst(190, 0.5, clamp(n / 14, 0.4, 2));
    this.burst(1400, 0.16, clamp(n / 40, 0.1, 0.6), 'bandpass');
  }
  click() {
    this.burst(900, 0.05, 0.6, 'bandpass', 3);
    this.burst(240, 0.09, 0.7);
  }
  splash() {
    this.burst(1100, 1.1, 0.8, 'bandpass', 0.5);
  }
  pause(v: boolean) {
    if (this.c) void (v ? this.c.suspend() : this.c.resume());
  }
}
