import { AIRCRAFT } from '../sim/aircraft.ts';
import { aboard, aglOf, seatsLeft, washFloor, type Game, type Goal } from '../sim/game.ts';
import { tankOf } from '../sim/heli.ts';
import { RIVER, SITES } from '../sim/layout.ts';
import { clamp, dist2, hypot2, wrapAngle } from '../sim/math.ts';
import { cableMax, hookPos, winchPoint } from '../sim/winch.ts';
import type { World } from '../sim/world.ts';
import type { Stage } from '../render/stage.ts';
import type { Settings } from './save.ts';

export const el = <K extends keyof HTMLElementTagNameMap>(t: K, c = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (html) e.innerHTML = html;
  return e;
};
export const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const dist = (m: number) => (m > 995 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 5) * 5 + ' m');
export class Hud {
  root = el('div', 'hud');
  private tape = el('canvas', 'tape');
  private scope = el('canvas', 'scope');
  private list = el('div', 'list');
  private title = el('div', 'goal');
  private tip = el('div', 'tip');
  private radio = el('div', 'radio');
  private marker = el('div', 'marker', '<i></i><b></b>');
  private time = el('div', 'time');
  private wx = el('div', 'wx');
  private gauges = el('div', 'gauges');
  private big: Record<string, HTMLElement> = {};
  private bars: Record<string, HTMLElement> = {};
  private warn = el('div', 'warn');
  private scopeBox = el('div', 'scopebox');
  private scopeText = el('div', 'scopetext');
  private map = el('canvas', 'map');
  private hist: { x: number; y: number }[] = [];
  private radioT = 0;
  private queue: { who: string; text: string }[] = [];
  private last: Record<string, string> = {};
  private base: HTMLCanvasElement | null = null;
  private white = el('div', 'white');
  private n = 0;
  constructor() {
    for (const [k, n] of [
      ['spd', 'Speed'],
      ['alt', 'Above ground'],
      ['vs', 'Climb'],
    ]) {
      const b = el('div', 'num', `<span>${n}</span><b></b>`);
      this.big[k] = b.querySelector('b')!;
      this.gauges.append(b);
    }
    const bars = el('div', 'bars');
    for (const [k, n] of [
      ['pow', 'Power'],
      ['fuel', 'Fuel'],
      ['hull', 'Aircraft'],
    ]) {
      const b = el('div', 'bar', `<span>${n}</span><i><em></em></i>`);
      this.bars[k] = b;
      bars.append(b);
    }
    this.gauges.append(bars);
    this.scopeBox.append(this.scope, this.scopeText);
    const left = el('div', 'left');
    left.append(this.title, this.list);
    const right = el('div', 'right');
    right.append(this.time, this.wx);
    this.root.append(
      this.white,
      this.tape,
      left,
      right,
      this.gauges,
      this.scopeBox,
      this.marker,
      this.warn,
      this.radio,
      this.tip,
      this.map,
    );
  }
  reset() {
    this.queue = [];
    this.radioT = 0;
    this.radio.classList.remove('on');
    this.last = {};
    this.hist = [];
  }
  say(who: string, text: string) {
    this.queue.push({ who, text });
    if (this.queue.length > 4) this.queue.shift();
  }
  private put(k: string, e: HTMLElement, html: string) {
    if (this.last[k] !== html) {
      this.last[k] = html;
      e.innerHTML = html;
    }
  }
  update(
    g: Game,
    w: World,
    s: Stage,
    goal: Goal,
    dt: number,
    o: {
      tip: { text: string; warn?: boolean };
      set: Settings;
      title: string;
      map: boolean;
      shift?: { score: number; saved: number; lost: number };
      onRadio: () => void;
      demo: boolean;
    },
  ) {
    const h = g.heli,
      A = AIRCRAFT[h.type],
      sp = hypot2(h.v.x, h.v.z),
      agl = aglOf(g, w),
      av = o.set.units === 'aviation';
    this.n++;
    const over = goal.kind === 'home' && !g.endless;
    this.put(
      'spd',
      this.big.spd,
      av ? `${Math.round(sp * 1.944)}<small>kt</small>` : `${Math.round(sp * 3.6)}<small>km/h</small>`,
    );
    this.put('alt', this.big.alt, av ? `${Math.round(agl * 3.281)}<small>ft</small>` : `${Math.round(agl)}<small>m</small>`);
    const vs = h.v.y;
    this.put('vs', this.big.vs, `${vs > 0.25 ? '▲' : vs < -0.25 ? '▼' : ''}${Math.abs(vs).toFixed(1)}<small>m/s</small>`);
    this.big.vs.classList.toggle('bad', vs < -4 && agl < 40 && agl < -vs * 6);
    const cap = tankOf(h.type, h.kit),
      bar = (k: string, v: number, bad: boolean) => {
        const b = this.bars[k],
          q = `${Math.round(clamp(v, 0, 1) * 100)}%`;
        if (this.last['b' + k] !== q) {
          this.last['b' + k] = q;
          (b.querySelector('em') as HTMLElement).style.width = q;
        }
        b.classList.toggle('bad', bad);
      };
    bar('pow', h.power / 1.05, h.power > 0.97);
    bar('fuel', h.fuel / cap, h.fuel < A.fuel * 0.18);
    bar('hull', h.hull / 100, h.hull < 45);
    this.put(
      'time',
      this.time,
      o.shift ? `${o.shift.score}<small>${o.shift.saved} saved, ${o.shift.lost}/3 lost</small>` : clock(g.t),
    );
    const from = Math.atan2(-g.weather.wx, g.weather.wz) - h.yaw;
    const ws = Math.round(hypot2(g.wind.x, g.wind.z) * (av ? 1.944 : 3.6));
    const cb = Math.round((g.weather.cloud - h.p.y) / 10) * 10;
    if (this.n % 6 === 0)
      this.put(
        'wx',
        this.wx,
        `<svg viewBox="-12 -12 24 24" style="transform:rotate(${((from * 180) / Math.PI + 180).toFixed(0)}deg)"><path d="M0-10 6 6 0 2-6 6Z"/></svg>Wind ${ws} ${av ? 'kt' : 'km/h'}${g.weather.cloud < 2000 ? `<br>Cloud ${cb > 0 ? cb + ' m above you' : 'around you'}` : ''}${h.ice > 0.05 ? `<br><u>Ice ${Math.round(h.ice * 100)}%</u>` : ''}`,
      );
    if (this.n % 6 === 0) {
      const verb = {
        winch: 'Winch up',
        land: 'Pick up',
        search: 'Search',
        sling: 'Hook on',
        place: 'Set down at',
        water: 'Fill bucket',
        fire: 'Put out',
        deliver: 'Take to',
        home: 'Return to',
      }[goal.kind];
      const nm =
        goal.kind === 'search'
          ? goal.name.replace('Search for ', 'for ')
          : goal.kind === 'water'
            ? 'at the lake'
            : goal.kind === 'fire'
              ? 'the fire'
              : goal.name;
      this.put(
        'goal',
        this.title,
        `<span>${o.demo ? 'Test pilot: ' : ''}${o.title}</span><b>${over ? 'Everyone is safe' : `${verb} ${nm}`}</b>`,
      );
      const icon: Record<string, string> = {
        hidden: 'missing',
        waiting: 'waiting',
        walking: 'boarding',
        onhook: 'on the line',
        aboard: 'aboard',
        safe: 'safe',
        dead: 'lost',
      };
      const rows = g.people
          .filter((p) => p.state !== 'later' && !(o.shift && (p.state === 'safe' || p.state === 'dead')))
          .map(
            (p) =>
              `<div class="p ${p.state}${p.id === goal.id ? ' now' : ''}"><i style="--c:${Math.round(p.cond)}%" class="${p.cond < 45 ? 'low' : ''}"></i>${p.name}<span>${icon[p.state]}</span></div>`,
          ),
        load = g.cargo
          .filter((c) => c.state !== 'later')
          .map(
            (c) =>
              `<div class="p ${c.state === 'placed' ? 'safe' : ''}"><i style="--c:${Math.round(Math.max(0, c.cond))}%"></i>${c.name}<span>${c.state === 'placed' ? 'delivered' : c.state === 'hook' ? 'on the line' : 'waiting'}</span></div>`,
          ),
        fire = g.fires.length
          ? [
              `<div class="p"><i class="low" style="--c:${Math.round((g.fires.reduce((a, f) => a + f.hp, 0) / g.fires.length) * 100)}%"></i>Fires<span>${g.fires.filter((f) => f.hp > 0).length} burning</span></div>`,
            ]
          : [];
      this.put(
        'list',
        this.list,
        [...fire, ...load, ...rows].join('') +
          `<div class="seats">${'●'.repeat(aboard(g))}${'○'.repeat(seatsLeft(g))} seats</div>`,
      );
    }
    // Marker
    const P = s.project({ x: goal.p.x, y: goal.p.y + (goal.kind === 'search' ? 40 : 6), z: goal.p.z }),
      W = innerWidth,
      H = innerHeight,
      m = 46;
    let { x, y } = P;
    const d = dist2(goal.p, h.p);
    let edge = P.behind || x < m || x > W - m || y < 90 || y > H - 120;
    if (edge) {
      let dx = x - W / 2,
        dy = y - H / 2;
      if (P.behind) {
        dx = -dx;
        dy = Math.abs(dy) + 60;
      }
      const q = Math.min((W / 2 - m) / Math.max(1, Math.abs(dx)), (H / 2 - 130) / Math.max(1, Math.abs(dy)));
      x = W / 2 + dx * q;
      y = H / 2 + dy * q;
      this.marker.style.setProperty('--r', `${Math.atan2(dy, dx) + Math.PI / 2}rad`);
    }
    edge = edge && d > 30;
    this.marker.classList.toggle('edge', edge);
    this.marker.classList.toggle('pad', goal.kind === 'deliver' || goal.kind === 'home' || goal.kind === 'place');
    this.marker.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    this.marker.style.opacity = d < 28 || over ? '0' : '1';
    if (this.n % 5 === 0) this.put('mk', this.marker.querySelector('b')!, dist(d));
    this.put('tip', this.tip, o.set.hints || o.tip.warn || o.demo ? (o.demo ? '' : o.tip.text) : '');
    this.tip.classList.toggle('on', !!this.last.tip);
    this.tip.classList.toggle('warnt', !!o.tip.warn);
    // Danger call: ground coming up
    const pull =
      agl > 4 &&
      !h.grounded &&
      ((vs < -5 && agl / -vs < (h.mode === 'assisted' ? 1.2 : 3)) ||
        (sp > 18 && w.surface(h.p.x + h.v.x * 2.6, h.p.z + h.v.z * 2.6) > h.p.y + vs * 2.6 - 3));
    let wire = false;
    if (!h.grounded && sp > 4)
      for (const s of [1, 2, 3.2]) {
        const y = w.wireTop(h.p.x + h.v.x * s, h.p.z + h.v.z * s, 9);
        if (Math.abs(y - h.p.y - vs * s) < 11 + g.winch.len * 0.5) wire = true;
      }
    this.warn.classList.toggle('on', pull || wire);
    if (pull || wire) this.put('warn', this.warn, wire ? 'Cable ahead' : 'Pull up');
    this.white.style.opacity = String(clamp(g.dust * 0.42, 0, 0.42));
    this.radioT -= dt;
    if (this.radioT < 0) {
      const q = this.queue.shift();
      if (q && o.set.radio) {
        this.radio.innerHTML = `<b>${q.who}</b>${q.text}`;
        this.radio.classList.add('on');
        this.radioT = 3 + q.text.length * 0.045;
        o.onRadio();
      } else if (this.radioT < 0) this.radio.classList.remove('on');
    }
    if (this.n % 2 === 0) this.drawTape(h.yaw, goal, h.p);
    const close = (goal.kind !== 'search' && d < 75) || g.winch.len > 3;
    this.scopeBox.classList.toggle('on', close);
    if (close) this.drawScope(g, w, goal);
    this.map.classList.toggle('on', o.map);
    if (o.map && this.n % 4 === 0) this.drawMap(g, w, goal);
  }
  private fit(c: HTMLCanvasElement, w: number, h: number) {
    const r = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * r)) {
      c.width = Math.round(w * r);
      c.height = Math.round(h * r);
      c.style.width = w + 'px';
      c.style.height = h + 'px';
    }
    const x = c.getContext('2d')!;
    x.setTransform(r, 0, 0, r, 0, 0);
    x.clearRect(0, 0, w, h);
    return x;
  }
  private drawTape(yaw: number, goal: Goal, p: { x: number; z: number }) {
    const W = Math.min(360, innerWidth * 0.36),
      H = 38,
      x = this.fit(this.tape, W, H),
      per = W / 110;
    x.font = '600 12px Bahnschrift, "Segoe UI", system-ui';
    x.textAlign = 'center';
    const deg = (yaw * 180) / Math.PI;
    for (let a = -180; a < 180; a += 10) {
      const d = wrapAngle(((a - deg) * Math.PI) / 180) * 57.2958;
      if (Math.abs(d) > 54) continue;
      const X = W / 2 + d * per;
      x.globalAlpha = 1 - Math.abs(d) / 58;
      x.fillStyle = '#f3e9e6';
      const card = a % 45 === 0;
      x.fillRect(X - 0.75, card ? 21 : 25, 1.5, card ? 10 : 6);
      if (card)
        x.fillText(
          (
            { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', '-180': 'S', '-135': 'SW', '-90': 'W', '-45': 'NW' } as Record<string, string>
          )[String(a)],
          X,
          15,
        );
    }
    x.globalAlpha = 1;
    const b = clamp(wrapAngle(Math.atan2(goal.p.x - p.x, -(goal.p.z - p.z)) - yaw) * 57.2958, -53, 53),
      X = W / 2 + b * per;
    x.fillStyle = '#ff6a55';
    x.beginPath();
    x.moveTo(X, 20);
    x.lineTo(X - 6, 33);
    x.lineTo(X + 6, 33);
    x.fill();
    x.fillStyle = '#fff';
    x.fillRect(W / 2 - 1, 33, 2, 5);
  }
  /** Looking straight down: the target in the middle, you and the hook around it. */
  private drawScope(g: Game, w: World, goal: Goal) {
    const S = innerWidth < 700 || innerHeight < 480 ? 116 : 164,
      x = this.fit(this.scope, S + 26, S),
      h = g.heli,
      c = Math.cos(-h.yaw),
      s = Math.sin(-h.yaw),
      R = S / 2 - 4,
      winchy =
        goal.kind === 'winch' || goal.kind === 'sling' || goal.kind === 'place' || goal.kind === 'fire' || goal.kind === 'water',
      a = winchy ? winchPoint(h) : h.p,
      d = dist2(goal.p, a),
      range = d < 9 && winchy ? 12 : d < 26 ? 30 : 80,
      k = R / range;
    const to = (p: { x: number; z: number }) => {
      const dx = p.x - goal.p.x,
        dz = p.z - goal.p.z;
      return { x: S / 2 + clamp((dx * c - dz * s) * k, -R, R), y: S / 2 + clamp((dx * s + dz * c) * k, -R, R) };
    };
    x.fillStyle = 'rgba(16,7,9,.72)';
    x.beginPath();
    x.arc(S / 2, S / 2, R, 0, 7);
    x.fill();
    x.strokeStyle = 'rgba(255,255,255,.14)';
    x.lineWidth = 1;
    for (const r of [range / 3, (range * 2) / 3, range]) {
      x.beginPath();
      x.arc(S / 2, S / 2, Math.min(R, r * k), 0, 7);
      x.stroke();
    }
    const zone = goal.kind === 'winch' || goal.kind === 'sling' ? 2.6 : goal.kind === 'land' ? 14 : goal.r;
    x.fillStyle = 'rgba(255,106,85,.2)';
    x.strokeStyle = '#ff6a55';
    x.lineWidth = 2;
    x.beginPath();
    x.arc(S / 2, S / 2, clamp(zone * k, 4, R), 0, 7);
    x.fill();
    x.stroke();
    const A = to(a),
      hk = hookPos(g.winch),
      out = g.winch.len > 3;
    this.hist.push(A);
    if (this.hist.length > 26) this.hist.shift();
    const vx = h.v.x * c - h.v.z * s,
      vy = h.v.x * s + h.v.z * c;
    x.strokeStyle = 'rgba(255,255,255,.75)';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(A.x, A.y);
    x.lineTo(A.x + clamp(vx * 2 * k, -R, R), A.y + clamp(vy * 2 * k, -R, R));
    x.stroke();
    x.save();
    x.translate(A.x, A.y);
    x.fillStyle = '#fff';
    x.beginPath();
    x.moveTo(0, -8);
    x.lineTo(5.5, 6);
    x.lineTo(0, 3);
    x.lineTo(-5.5, 6);
    x.fill();
    x.restore();
    if (out) {
      const K = to(hk);
      x.strokeStyle = 'rgba(255,200,120,.6)';
      x.lineWidth = 1.5;
      x.beginPath();
      x.moveTo(A.x, A.y);
      x.lineTo(K.x, K.y);
      x.stroke();
      x.fillStyle = '#ffc266';
      x.beginPath();
      x.arc(K.x, K.y, 4.5, 0, 7);
      x.fill();
    }
    const p = g.people.find((q) => q.id === goal.id),
      prog = p?.hook ?? g.cargo.find((q) => q.id === goal.id)?.hook ?? 0;
    if (prog > 0) {
      x.strokeStyle = '#7dffb0';
      x.lineWidth = 5;
      x.beginPath();
      x.arc(S / 2, S / 2, R - 2, -Math.PI / 2, -Math.PI / 2 + prog * 6.283);
      x.stroke();
    }
    if (winchy) {
      // side bar: height above the target, with the unsafe band and the hook
      const top = cableMax(h) + 8,
        X = S + 12,
        Y = (m: number) => S - 6 - clamp(m / top, 0, 1) * (S - 12);
      x.fillStyle = 'rgba(16,7,9,.72)';
      x.fillRect(X - 5, 6, 10, S - 12);
      if (goal.kind === 'winch') {
        x.fillStyle = 'rgba(255,80,60,.65)';
        x.fillRect(X - 5, Y(washFloor(g)), 10, S - 6 - Y(washFloor(g)));
        x.fillStyle = 'rgba(125,255,176,.35)';
        x.fillRect(X - 5, Y(cableMax(h) - 2), 10, Y(washFloor(g) + 2) - Y(cableMax(h) - 2));
      }
      const uy = Y(h.p.y - goal.p.y),
        hy = Y(hk.y - goal.p.y - 0.9);
      x.strokeStyle = '#ffc266';
      x.lineWidth = 2;
      if (out) {
        x.beginPath();
        x.moveTo(X, uy);
        x.lineTo(X, hy);
        x.stroke();
        x.fillStyle = '#ffc266';
        x.beginPath();
        x.arc(X, hy, 4, 0, 7);
        x.fill();
      }
      x.fillStyle = '#fff';
      x.fillRect(X - 9, uy - 1.5, 18, 3);
    }
    if (this.n % 5 === 0) {
      const gap = hk.y - goal.p.y - 0.9;
      this.put(
        'st',
        this.scopeText,
        winchy
          ? `Line <b>${Math.max(0, g.winch.len - 1.2).toFixed(0)}</b>/${cableMax(h)} m${out && goal.kind === 'winch' ? ` &nbsp; Hook <b>${Math.abs(gap) < 2 ? 'at them' : gap > 0 ? gap.toFixed(0) + ' m up' : 'too low'}</b>` : ''}`
          : `<b>${d.toFixed(0)}</b> m away`,
      );
    }
    void w;
  }
  private drawMap(g: Game, w: World, goal: Goal) {
    const S = Math.min(560, innerWidth - 40, innerHeight - 150),
      x = this.fit(this.map, S, S);
    if (!this.base) {
      const n = 512,
        c = document.createElement('canvas');
      c.width = c.height = n;
      const q = c.getContext('2d')!,
        im = q.createImageData(n, n);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const X = -4096 + i * 16,
            Z = -4096 + j * 16,
            y = w.terrain.height(X, Z),
            l = clamp(0.62 + (y - w.terrain.height(X - 14, Z - 14)) * 0.02, 0.4, 1.12),
            lake = w.isLake(X, Z),
            t = clamp((y - 400) / 1000, 0, 1),
            f = w.terrain.forestAt(X, Z);
          let r = 66 + t * 110,
            gg = 58 + t * 108,
            b = 52 + t * 112;
          if (f > 0.4) {
            r *= 0.72;
            gg *= 0.95;
            b *= 0.72;
          }
          if (w.terrain.iceAt(X, Z) > 0.5) {
            r = 150;
            gg = 190;
            b = 215;
          }
          if (lake) {
            r = 38;
            gg = 74;
            b = 100;
          }
          im.data.set([r * (lake ? 1 : l), gg * (lake ? 1 : l), b * (lake ? 1 : l), 255], (j * n + i) * 4);
        }
      q.putImageData(im, 0, 0);
      this.base = c;
    }
    const T = (v: number) => ((v + 4096) / 8192) * S;
    x.save();
    x.beginPath();
    x.roundRect(0, 0, S, S, 22);
    x.clip();
    x.drawImage(this.base, 0, 0, S, S);
    x.strokeStyle = '#4b86a8';
    x.lineWidth = 2;
    x.beginPath();
    RIVER.forEach((p, i) => (i ? x.lineTo(T(p.x), T(p.z)) : x.moveTo(T(p.x), T(p.z))));
    x.stroke();
    x.font = '600 12px Bahnschrift, "Segoe UI", system-ui';
    x.textAlign = 'center';
    for (const k of ['base', 'hospital', 'hut', 'liftTop'] as const) {
      const s = SITES[k];
      x.fillStyle = k === 'base' || k === 'hut' ? '#ffd08a' : '#fff';
      x.beginPath();
      x.arc(T(s.x), T(s.z), 4, 0, 7);
      x.fill();
      x.shadowColor = '#000';
      x.shadowBlur = 4;
      x.fillText(s.name + (k === 'base' || k === 'hut' ? ' (fuel)' : ''), T(s.x), T(s.z) + (k === 'hospital' ? -9 : 18));
      x.shadowBlur = 0;
    }
    for (const p of g.people)
      if (p.state === 'waiting') {
        x.fillStyle = '#ff6a55';
        x.beginPath();
        x.arc(T(p.p.x), T(p.p.z), 6, 0, 7);
        x.fill();
        x.fillStyle = '#fff';
        x.shadowColor = '#000';
        x.shadowBlur = 4;
        x.fillText(p.name, T(p.p.x), T(p.p.z) - 10);
        x.shadowBlur = 0;
      }
    if (goal.kind === 'search') {
      x.strokeStyle = '#ff6a55';
      x.beginPath();
      x.arc(T(goal.p.x), T(goal.p.z), (goal.r / 8192) * S, 0, 7);
      x.stroke();
    }
    x.translate(T(g.heli.p.x), T(g.heli.p.z));
    x.rotate(g.heli.yaw);
    x.fillStyle = '#fff';
    x.strokeStyle = '#000';
    x.beginPath();
    x.moveTo(0, -11);
    x.lineTo(7, 8);
    x.lineTo(0, 4);
    x.lineTo(-7, 8);
    x.closePath();
    x.fill();
    x.stroke();
    x.restore();
  }
}
