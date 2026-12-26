import './style.css';
import { U, noiseTexture } from './render/shared.ts';
import { Stage, type CamMode, type Quality } from './render/stage.ts';
import { AIRCRAFT, KIT, type AircraftId, type KitId } from './sim/aircraft.ts';
import { Pilot } from './sim/autopilot.ts';
import { SHIFT, Shift } from './sim/callouts.ts';
import { Clock, DT, GENTLE, newGame, nextTarget, scoreOf, step, takeSnap, type Game, type MissionDef } from './sim/game.ts';
import { NO_INPUT, tankOf, type FlightMode, type Input } from './sim/heli.ts';
import { MISSIONS } from './sim/missions.ts';
import { Terrain } from './sim/terrain.ts';
import { isNight, type WeatherPlan } from './sim/weather.ts';
import { World } from './sim/world.ts';
import { coach } from './ui/coach.ts';
import { Hud, clock, el } from './ui/hud.ts';
import { Controls } from './ui/input.ts';
import { Sound } from './ui/audio.ts';
import { onReturn } from './ui/back.ts';
import { doneOf, load, record, starsOf, store, unlocked, wipe, type Best } from './ui/save.ts';

const ui = document.getElementById('ui')!,
  canvas = document.getElementById('view') as HTMLCanvasElement,
  save = load(),
  sound = new Sound(),
  ctl = new Controls(),
  hud = new Hud();
type State = 'load' | 'menu' | 'fly' | 'pause' | 'end' | 'lost';
let world: World,
  stage: Stage,
  game: Game,
  def: MissionDef = MISSIONS[0],
  state: State = 'load',
  screen: HTMLElement | null = null,
  snap = '',
  shift: Shift | null = null,
  demo: Pilot | null = null,
  free = false,
  cam: CamMode = 'auto',
  endWait = 0,
  over = false,
  last = 0,
  shown = '',
  lastInput: Input = NO_INPUT,
  forced: Input | null = null,
  back: () => void = () => home();
const clk = new Clock();
const tick = () => new Promise((r) => setTimeout(r, 16)),
  bar = (n: number, t: string) => {
    document.getElementById('loadBar')!.style.width = n + '%';
    document.getElementById('loadText')!.textContent = t;
    return tick();
  };
const stars = (n: number) =>
  `<span class="stars" aria-label="${n} of 3 stars">${'★'.repeat(n)}<u>${'★'.repeat(3 - n)}</u></span>`;

async function boot() {
  try {
    const get = fetch('terrain.bin');
    get.catch(() => {}); // reported below
    await bar(12, 'Raising the mountains');
    U.uNoise.value = noiseTexture(); // while the map is on its way
    const res = await get;
    if (!res.ok || !res.body) throw new Error('terrain');
    const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    await bar(40, 'Planting the forest');
    const T = new Terrain(raw);
    await bar(55, 'Building the village');
    world = new World(T);
    await bar(72, 'Fuelling the aircraft');
    try {
      stage = new Stage(canvas, world);
    } catch {
      document.getElementById('loadText')!.innerHTML =
        'This browser could not start 3D graphics. Try turning on hardware acceleration, or use another browser.';
      return;
    }
  } catch {
    document.getElementById('loadText')!.innerHTML = 'The map did not download. Check your connection and reload the page.';
    return;
  }
  applySettings();
  void stage.prepare();
  await tick();
  stage.addVillage();
  ui.append(hud.root, topBar, touchBox);
  hud.root.classList.add('off');
  setGame(MISSIONS[0], {});
  await bar(94, 'Ready');
  // Old browsers may never report that shaders are done; the first picture then simply waits for them
  await Promise.race([stage.prepare(), new Promise((r) => setTimeout(r, 6000))]);
  home();
  // The first picture is the slowest one, so it is drawn while the loading screen still covers it
  stage.hero = HERO;
  stage.draw(game, 0.016, 'chase', false);
  stage.hero = null;
  document.getElementById('load')!.classList.add('gone');
  requestAnimationFrame(frame);
}
function applySettings() {
  const q = save.set.quality;
  if (q !== shown) stage.setQuality(q);
  shown = q;
  stage.reducedMotion = save.set.calm;
  ctl.invertY = save.set.invertY;
  sound.level(save.set.volume, save.set.mute);
  store(save);
  muteBtn.textContent = save.set.mute ? 'Sound off' : 'Sound on';
}

// ---- Flying ----
function setGame(d: MissionDef, o: { craft?: AircraftId; kit?: KitId[]; mode?: FlightMode }) {
  def = d;
  game = newGame(d, world, { mode: save.set.mode, seed: 1 + Math.floor(Math.random() * 1000), ...o });
  snap = '';
  stage.load(game);
  hud.reset();
  ctl.clear();
  endWait = 0;
}
function fly(d: MissionDef, o: { craft?: AircraftId; kit?: KitId[]; demo?: boolean; shift?: boolean; free?: boolean }) {
  sound.start();
  demo = o.demo ? new Pilot(world, 'clean', 3) : null;
  free = !!o.free;
  shift = o.shift ? new Shift(Date.now() % 1e6) : null;
  setGame(d, { craft: o.craft, kit: o.kit, ...(o.demo ? { mode: 'assisted' as const } : {}) });
  if (shift || free) game.endless = true;
  cam = save.set.lead;
  go();
}
function go() {
  show(null);
  state = 'fly';
  ctl.playing = true;
  ctl.clear();
  hud.root.classList.remove('off');
  topBar.style.display = '';
  dropBtn.style.display = game.bucket || game.cargo.length ? '' : 'none';
  topBar.style.display = '';
  touchBox.classList.toggle('on', ctl.device === 'touch' && !demo);
  document.body.classList.toggle('istouch', ctl.device === 'touch');
  sound.run(true);
  (document.activeElement as HTMLElement)?.blur();
  clk.left = 0;
}
/** The game paused because the player went to another window. */
let away = false;
function pause() {
  if (state !== 'fly') return;
  away = false;
  state = 'pause';
  ctl.playing = false;
  sound.run(false);
  const m = modal(`<h2>Paused</h2><p>${free ? 'Free flight' : shift ? 'Call-outs' : def.title}</p>`);
  const a = el('div', 'actions');
  a.append(btn('Resume', go, 'main'));
  if (!shift && !free && !demo) {
    if (snap) a.append(btn('Back to checkpoint', retry));
    a.append(btn('Restart mission', restart));
  }
  if (shift) a.append(btn('End shift', () => finish()));
  a.append(
    btn('Controls', () => {
      over = true;
      controls(unpage);
    }),
    btn('Settings', () => {
      over = true;
      settings(unpage);
    }),
    btn('Leave', () => {
      bankShift();
      home();
    }),
  );
  m.append(a);
  focusFirst();
}
const unpage = () => {
  over = false;
  hud.root.classList.remove('off');
  topBar.style.display = '';
  state = 'fly';
  pause();
};
function retry() {
  if (!snap) return restart();
  const r = game.retries + 1;
  game = JSON.parse(snap);
  game.retries = r;
  game.events = [];
  game.heli.mode = game.mode = save.set.mode;
  stage.load(game);
  endWait = 0;
  go();
}
function restart() {
  const { type, kit } = game.heli;
  if (shift) return fly(SHIFT, { craft: type, kit, shift: true });
  setGame(def, { craft: type, kit });
  go();
}
function events() {
  for (const e of game.events) {
    stage.event(e, game);
    const say = (t: string, w = 'Winch') => hud.say(w, t);
    for (const r of def.radio ?? [])
      if (r.on === e.type + (e.id ? ':' + e.id : '') || (r.on === e.type && !e.id)) hud.say(r.who, r.text);
    const nm = game.people.find((p) => p.id === e.id)?.name ?? '',
      said = def.radio?.some((r) => r.on === `${e.type}:${e.id}`);
    if (e.type === 'hit') sound.hit(e.n ?? 5);
    else if (e.type === 'touchdown') sound.hit(3);
    else if (e.type === 'hooked' || e.type === 'slung' || e.type === 'aboard' || e.type === 'placed') sound.click();
    else if (e.type === 'water' || e.type === 'filled') sound.splash();
    else if (e.type === 'crash') sound.hit(60);
    if (e.type === 'spotted' && !said) say(`I see ${nm}!`);
    if (e.type === 'full') say('No seats left. Drop these people off first.');
    if (e.type === 'banged') say(`${nm} hit ${e.text}. Keep it steady!`);
    if (e.type === 'cargohit') say('Easy! That load took a knock.');
    if (e.type === 'wash') say('Too low. Our wash is hammering them.');
    if (e.type === 'fuelled') say('Tanks full.', 'Ground');
    if (e.type === 'fireout') say('That one is out.');
    if (e.type === 'aboard' && !said && !shift) say(`${nm} is aboard.`);
    if (e.type === 'newcall') {
      const p = game.people.find((q) => q.id === e.id);
      if (p) stage.addPerson(p.id, p.look, p.raft);
    }
  }
  game.events.length = 0;
}
function oneStep(inp: Input) {
  const i = demo ? demo.fly(game) : inp;
  step(game, world, i, shift ? shift.plan : def.weather);
  if (shift) {
    const n = shift.tick(game, world, DT);
    if (n) hud.say(n.who, n.text);
  }
  const s = takeSnap(game, world);
  if (s && !shift && !free) snap = s;
}
/** Saves the call-out score if it is the best yet. */
function bankShift() {
  if (!shift) return false;
  const hi = shift.score > save.shift.score;
  if (hi) save.shift = { score: shift.score, saved: shift.saved };
  store(save);
  return hi;
}
function finish() {
  if (state === 'end') return;
  state = 'end';
  menuMode();
  ctl.playing = false;
  if (shift) {
    const s = shift,
      hi = bankShift();
    const m = modal(
        `<h2>Shift over</h2><p>${game.why || (s.lost >= 3 ? 'Three people were lost.' : 'You called it a night.')}</p><div class="big">${s.score}</div><p>${s.saved} saved, ${s.lost} lost. ${hi ? 'Your best shift yet.' : `Best: ${save.shift.score}.`}</p>`,
      ),
      a = el('div', 'actions');
    a.append(
      btn('New shift', () => fly(SHIFT, { craft: game.heli.type, kit: game.heli.kit, shift: true }), 'main'),
      btn('Menu', home),
    );
    m.append(a);
    return focusFirst();
  }
  if (game.status === 'failed') {
    const m = modal(`<h2>${game.heli.dead ? 'Aircraft down' : 'Mission failed'}</h2><p>${game.why}</p>`),
      a = el('div', 'actions');
    if (free) a.append(btn('Fly again', () => freeFly(def.weather), 'main'));
    else if (demo) a.append(btn('Back', () => briefing(def), 'main'));
    else {
      if (snap && JSON.parse(snap).t > 12) a.append(btn(`Back to checkpoint (${clock(JSON.parse(snap).t)})`, retry, 'main'));
      a.append(btn('Restart mission', restart, a.children.length ? '' : 'main'));
    }
    a.append(btn('Menu', home));
    m.append(a);
    return focusFirst();
  }
  const s = scoreOf(game, def),
    i = MISSIONS.indexOf(def),
    was = { stars: starsOf(save), done: doneOf(save) };
  if (demo) {
    const m = modal(
        `<h2>That is how it is done</h2><p>The test pilot finished in ${clock(s.time)}. It flies with the same controls you have.</p>`,
      ),
      a = el('div', 'actions');
    a.append(
      btn('Fly it yourself', () => briefing(def), 'main'),
      btn('Menu', home),
    );
    m.append(a);
    return focusFirst();
  }
  const b: Best = { stars: s.stars, time: s.time, care: s.care, gentle: s.gentle, swift: s.swift },
    old = save.best[def.id];
  record(save, def.id, b);
  const now = { stars: starsOf(save), done: doneOf(save) },
    news = [
      ...Object.values(AIRCRAFT)
        .filter((a) => a.unlock > was.stars && a.unlock <= now.stars)
        .map((a) => `New aircraft: ${a.name}`),
      ...Object.values(KIT)
        .filter((k) => k.after > was.done && k.after <= now.done)
        .map((k) => `New kit: ${k.name}`),
    ];
  const g = def.gentle ?? GENTLE;
  const m = modal(
      `<h2>Everyone is safe</h2><p>${def.title}</p><div class="big">${stars(s.stars)}</div><div class="goals"><div class="yes"><span>Bring everyone home</span><b>★</b></div><div class="${s.gentle ? 'yes' : ''}"><span>Gentle hands: lowest condition ${Math.round(s.care)}% (need ${g}%), aircraft damage ${Math.round(s.damage)} (under 15)</span><b>★</b></div><div class="${s.swift ? 'yes' : ''}"><span>Swift: ${clock(s.time)} (target ${clock(def.par)})</span><b>★</b></div></div>${old ? `<p>Best time ${clock(Math.min(old.time, s.time))}</p>` : ''}${news.map((n) => `<p><b>${n}</b></p>`).join('')}`,
    ),
    a = el('div', 'actions');
  const nx = MISSIONS[i + 1];
  if (nx) a.append(btn(`Next: ${nx.title}`, () => briefing(nx), 'main'));
  a.append(btn('Fly again', restart), btn('Missions', missions));
  m.append(a);
  focusFirst();
}

// ---- Screens ----
const btn = (t: string, f: () => void, c = '') => {
  const b = el('button', c, t);
  b.onclick = () => {
    sound.start();
    f();
  };
  return b;
};
function show(e: HTMLElement | null) {
  screen?.remove();
  screen = e;
  if (e) ui.append(e);
}
function modal(html: string) {
  const s = el('div', 'screen modal'),
    b = el('div', 'box', html);
  s.append(b);
  show(s);
  return b;
}
function page(title: string, b: () => void, right = '') {
  state = 'menu';
  ctl.playing = false;
  back = b;
  if (over) menuMode();
  const s = el('div', 'screen page'),
    d = el('div'),
    h = el('div', 'bar0', `<h2>${title}</h2>`),
    r = el('div');
  r.innerHTML = right;
  h.append(r, btn('Back', b));
  d.append(h);
  s.append(d);
  show(s);
  return d;
}
const focusFirst = () => (screen?.querySelector('button.main') as HTMLElement | null)?.focus({ preventScroll: true });
function menuMode() {
  hud.root.classList.add('off');
  topBar.style.display = 'none';
  touchBox.classList.remove('on');
  sound.run(false);
}
const TOUR: MissionDef = {
  ...MISSIONS[0],
  id: 'tour',
  people: [],
  radio: [],
  weather: { ...MISSIONS[0].weather, hour: 16.2, cloud: [2300, 2300] },
};
function home() {
  over = false;
  menuMode();
  state = 'menu';
  demo = null;
  shift = null;
  free = false;
  ctl.playing = false;
  back = home;
  if (game.mission !== 'tour') {
    setGame(TOUR, { craft: save.craft });
    game.endless = true;
  }
  const n = MISSIONS.findIndex((m) => !save.best[m.id]),
    next = MISSIONS[n < 0 ? MISSIONS.length - 1 : n],
    s = el('div', 'screen home', `<h1>Mountain <br>Rescue</h1><p>Find them, hold the hover, bring them home.</p>`),
    v = el('nav');
  v.append(
    btn(
      `${n === 0 ? 'Start flying' : n < 0 ? 'Fly the finale again' : 'Next mission'}<small>${next.title}</small>`,
      () => (n === 0 ? fly(next, {}) : briefing(next)),
      'main',
    ),
    btn(`Missions<small>${starsOf(save)} of ${MISSIONS.length * 3} stars</small>`, missions),
    btn(`Call-outs<small>${save.shift.score ? `Best ${save.shift.score}` : 'Endless shift'}</small>`, () =>
      loadout(
        'Call-outs',
        'Calls keep coming and the weather keeps changing. Fuel up at Rescue Base or High Hut. Lose three people and the shift is over.',
        (o) => fly(SHIFT, { ...o, shift: true }),
      ),
    ),
    btn(`Free flight<small>Pick the weather</small>`, freeMenu),
    btn('Controls and settings', () => settings(home)),
  );
  s.append(v);
  show(s);
  focusFirst();
}
function missions() {
  menuMode();
  const d = page('Missions', home, `<span class="stars">★ ${starsOf(save)}</span>`),
    g = el('div', 'grid');
  MISSIONS.forEach((m, i) => {
    const ok = unlocked(save, i),
      b = save.best[m.id],
      c = btn(
        `<div class="row"><span>${i + 1}</span>${b ? stars(b.stars) : ok ? '<span>New</span>' : '<span>Locked</span>'}</div><b>${m.title}</b><small>${m.idea}</small>`,
        () => briefing(m),
        'card',
      );
    c.disabled = !ok;
    g.append(c);
  });
  d.append(g);
}
const sky = (w: WeatherPlan) => {
  const a = w.wind[1],
    dir = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(w.from / 45) % 8];
  return `${isNight(w.hour) ? 'Night' : w.hour < 9 ? 'Early morning' : w.hour > 17 ? 'Evening' : 'Day'}, wind ${Math.round(w.wind[0] * 3.6)}${a - w.wind[0] > 1 ? ` rising to ${Math.round(a * 3.6)}` : ''} km/h from the ${dir}${w.cloud[1] < 2000 ? `, cloud at ${w.cloud[1]} m${w.cloud[1] < w.cloud[0] ? ' and falling' : ''}` : ''}${w.snow[1] > 0.15 ? ', snow' : ''}`;
};
function pickers(box: HTMLElement, st: { craft: AircraftId; kit: KitId[] }, loan: AircraftId[], fitted: KitId[]) {
  const total = starsOf(save),
    done = doneOf(save),
    a = el('div', 'pick'),
    k = el('div', 'pick'),
    draw = () => {
      a.innerHTML = '';
      k.innerHTML = '';
      const C = AIRCRAFT[st.craft];
      for (const c of Object.values(AIRCRAFT)) {
        const ok = c.unlock <= total || loan.includes(c.id),
          b = btn(
            ok ? c.name : `${c.name} (${c.unlock} stars)`,
            () => {
              st.craft = c.id;
              st.kit = [...fitted, ...st.kit.filter((x) => !fitted.includes(x)).slice(0, c.slots)];
              draw();
            },
            c.id === st.craft ? 'on' : '',
          );
        b.disabled = !ok;
        a.append(b);
      }
      a.append(
        el(
          'div',
          'info',
          `${C.blurb} ${C.seats} seats, ${C.cable} m of line, about ${Math.round(tankOf(C.id, st.kit) / C.burn / 60)} minutes of fuel.`,
        ),
      );
      let info = 'Choose kit to fit.';
      const free0 = C.slots - st.kit.filter((x) => !fitted.includes(x)).length;
      for (const q of Object.values(KIT)) {
        const fit = fitted.includes(q.id),
          own = q.after <= done,
          on = st.kit.includes(q.id);
        if (!fit && !own) continue;
        const b = btn(
          q.name + (fit ? ' (fitted)' : ''),
          () => {
            if (fit) return;
            st.kit = on ? st.kit.filter((x) => x !== q.id) : [...st.kit, q.id];
            draw();
            k.querySelector('.info')!.textContent = q.blurb;
          },
          on ? 'on' : '',
        );
        b.disabled = !fit && !on && free0 <= 0;
        b.title = q.blurb;
        b.onfocus = b.onmouseenter = () => {
          const i = k.querySelector('.info');
          if (i) i.textContent = q.blurb;
        };
        k.append(b);
      }
      if (!k.children.length) info = 'Finish missions to earn kit such as floats, a long line or a thermal camera.';
      else info = `${Math.max(0, free0)} of ${C.slots} slots free. ${info}`;
      k.append(el('div', 'info', info));
    };
  draw();
  box.append(el('h3', '', 'Aircraft'), a, el('h3', '', 'Kit'), k);
}
function briefing(m: MissionDef) {
  menuMode();
  const i = MISSIONS.indexOf(m),
    d = page(`${i + 1}. ${m.title}`, missions, save.best[m.id] ? stars(save.best[m.id].stars) : ''),
    g = el('div', 'brief'),
    l = el(
      'div',
      'box',
      `<p>${m.brief}</p><dl class="facts"><dt>New idea</dt><dd>${m.idea}</dd><dt>Conditions</dt><dd>${sky(m.weather)}</dd><dt>Target time</dt><dd>${clock(m.par)}</dd>${save.best[m.id] ? `<dt>Your best</dt><dd>${clock(save.best[m.id].time)}</dd>` : ''}</dl>`,
    ),
    r = el('div', 'box'),
    st = { craft: m.craft, kit: [...m.kit] };
  pickers(r, st, [m.craft], m.kit);
  const a = el('div', 'actions');
  a.append(
    btn('Take off', () => fly(m, st), 'main'),
    btn('Watch the test pilot', () => fly(m, { demo: true })),
  );
  l.append(a);
  g.append(l, r);
  d.append(g);
  focusFirst();
}
function loadout(t: string, text: string, f: (o: { craft: AircraftId; kit: KitId[] }) => void) {
  menuMode();
  const d = page(t, home),
    g = el('div', 'brief'),
    l = el('div', 'box', `<p>${text}</p>`),
    r = el('div', 'box'),
    st = {
      craft: AIRCRAFT[save.craft].unlock <= starsOf(save) ? save.craft : ('finch' as AircraftId),
      kit: save.kit.filter((k) => KIT[k].after <= doneOf(save)),
    };
  pickers(r, st, [], []);
  const a = el('div', 'actions');
  a.append(
    btn(
      'Take off',
      () => {
        save.craft = st.craft;
        save.kit = st.kit;
        store(save);
        f(st);
      },
      'main',
    ),
  );
  l.append(a);
  g.append(l, r);
  d.append(g);
  focusFirst();
  return l;
}
let freeSky = { hour: 17.4, weather: 'Clear' };
const SKIES: Record<string, Partial<WeatherPlan>> = {
  Clear: { wind: [3, 3], gust: 0.2, cloud: [2500, 2500], haze: [14000, 14000] },
  Windy: { wind: [13, 13], gust: 0.45, cloud: [1900, 1900], haze: [10000, 10000] },
  Snow: { wind: [6, 6], gust: 0.3, cloud: [1500, 1500], snow: [0.7, 0.7], haze: [3000, 3000], freezing: true },
  Storm: { wind: [14, 14], gust: 0.5, cloud: [1100, 1100], snow: [0.9, 0.9], haze: [1500, 1500], freezing: true },
};
const freeFly = (w: WeatherPlan, o: { craft?: AircraftId; kit?: KitId[] } = { craft: save.craft, kit: save.kit }) =>
  fly({ ...SHIFT, id: 'free', title: 'Free flight', weather: w }, { ...o, free: true });
function freeMenu() {
  const l = loadout(
    'Free flight',
    'No calls and no clock. Explore the valleys, practise landings, or see what the weather does.',
    (o) =>
      freeFly(
        { ...SHIFT.weather, from: 260, over: 1, snow: [0, 0], ...SKIES[freeSky.weather], hour: freeSky.hour } as WeatherPlan,
        o,
      ),
  );
  const mk = (n: string, opts: [string, unknown][], cur: () => unknown, set: (v: never) => void) => {
    const p = el('div', 'pick');
    for (const [t, v] of opts) {
      const b = btn(
        t,
        () => {
          set(v as never);
          p.querySelectorAll('button').forEach((q) => q.classList.toggle('on', q === b));
        },
        cur() === v ? 'on' : '',
      );
      p.append(b);
    }
    const a = l.querySelector('.actions')!;
    l.insertBefore(el('h3', '', n), a);
    l.insertBefore(p, a);
  };
  mk(
    'Time of day',
    [
      ['Dawn', 7],
      ['Midday', 12],
      ['Evening', 17.4],
      ['Dusk', 19],
      ['Night', 23],
    ],
    () => freeSky.hour,
    (v) => (freeSky.hour = v),
  );
  mk(
    'Weather',
    Object.keys(SKIES).map((k) => [k, k]),
    () => freeSky.weather,
    (v) => (freeSky.weather = v),
  );
}
function keyList() {
  return `<div class="keys"><span><kbd>W</kbd><kbd>S</kbd></span><span>Forward and back</span><span><kbd>A</kbd><kbd>D</kbd></span><span>Slide sideways in a hover, turn at speed</span><span><kbd>Q</kbd><kbd>E</kbd></span><span>Turn on the spot</span><span><kbd>Space</kbd></span><span>Up</span><span><kbd>Shift</kbd></span><span>Down</span><span><kbd>F</kbd> <kbd>R</kbd></span><span>Lower the winch, reel it in</span><span><kbd>X</kbd></span><span>Drop water or a load</span><span><kbd>V</kbd></span><span>Hold for fine control</span><span><kbd>C</kbd></span><span>Change view (drag the mouse to look around)</span><span><kbd>Tab</kbd></span><span>Hold for the map</span><span><kbd>T</kbd></span><span>Next person</span><span><kbd>M</kbd> <kbd>P</kbd></span><span>Mute, pause</span></div><h3>Gamepad</h3><p>Left stick flies, right stick climbs and turns. RT lowers the winch, LT reels in. X drops, LB is fine control, Y changes view, B picks the next person.</p><h3>Touch</h3><p>Left thumb flies. Right thumb climbs and turns.</p>`;
}
function controls(b: () => void) {
  const d = page('Controls', b),
    x = el('div', 'box', keyList());
  d.append(x);
}
function settings(b: () => void) {
  if (b === home) menuMode();
  const d = page('Settings', b),
    x = el('div', 'box'),
    s = el('div', 'set'),
    S = save.set;
  const row = (n: string, h: string, e: HTMLElement) => {
      s.append(el('label', '', `${n}<small>${h}</small>`), e);
    },
    sel = (o: [string, string][], v: string, f: (v: string) => void) => {
      const q = el('select');
      for (const [a, t] of o) {
        const p = el('option', '', t);
        p.value = a;
        p.selected = a === v;
        q.append(p);
      }
      q.onchange = () => {
        f(q.value);
        applySettings();
      };
      return q;
    },
    tog = (k: 'mute' | 'hints' | 'radio' | 'invertY' | 'calm') => {
      const q = btn(
        S[k] ? 'On' : 'Off',
        () => {
          S[k] = !S[k];
          q.textContent = S[k] ? 'On' : 'Off';
          q.classList.toggle('on', S[k]);
          applySettings();
        },
        S[k] ? 'on' : '',
      );
      return q;
    };
  row(
    'Flight mode',
    'Assisted holds the hover for you. Standard: you set the lean and it drifts on after you let go, settling slowly. Manual: no help, and you work the lift lever.',
    sel(
      [
        ['assisted', 'Assisted'],
        ['standard', 'Standard'],
        ['manual', 'Manual'],
      ],
      S.mode,
      (v) => {
        S.mode = v as FlightMode;
        if (game.mission !== 'tour') game.heli.mode = game.mode = S.mode;
      },
    ),
  );
  row(
    'Graphics',
    'Auto lowers detail if the game runs slowly.',
    sel(
      [
        ['auto', 'Auto'],
        ['low', 'Low'],
        ['medium', 'Medium'],
        ['high', 'High'],
      ],
      S.quality,
      (v) => {
        S.quality = v as Quality;
      },
    ),
  );
  const vol = el('input');
  vol.type = 'range';
  vol.min = '0';
  vol.max = '1';
  vol.step = '0.05';
  vol.value = String(S.volume);
  vol.oninput = () => {
    S.volume = +vol.value;
    applySettings();
  };
  row('Volume', '', vol);
  row('Mute', '', tog('mute'));
  row('Hints', 'One line of advice for what to do next.', tog('hints'));
  row('Radio messages', '', tog('radio'));
  row(
    'Camera',
    'Auto moves to a winch view when the line is out.',
    sel(
      [
        ['auto', 'Auto'],
        ['chase', 'Always behind'],
      ],
      S.lead,
      (v) => {
        S.lead = v as 'auto' | 'chase';
        cam = S.lead;
      },
    ),
  );
  row(
    'Units',
    '',
    sel(
      [
        ['metric', 'km/h and metres'],
        ['aviation', 'Knots and feet'],
      ],
      S.units,
      (v) => {
        S.units = v as 'metric' | 'aviation';
      },
    ),
  );
  row('Invert forward and back on the gamepad', '', tog('invertY'));
  row('Reduce camera motion', '', tog('calm'));
  let sure = false;
  const w = btn('Erase', () => {
    if (!sure) {
      sure = true;
      w.textContent = 'Sure?';
      return;
    }
    wipe();
    location.reload();
  });
  row('Erase progress', 'Removes stars and settings from this browser.', w);
  x.append(s);
  const y = el('div', 'box', keyList());
  y.style.marginTop = '14px';
  d.append(x, y);
}

// ---- Buttons on screen ----
const muteBtn = btn('Sound on', () => {
    save.set.mute = !save.set.mute;
    applySettings();
  }),
  topBar = el('div', 'top'),
  touchBox = el('div', 'touch');
{
  const c = btn('View', nextCam),
    p = btn('Pause', () => (state === 'fly' ? pause() : 0));
  for (const b of [muteBtn, c, p]) {
    b.tabIndex = -1;
    topBar.append(b);
  }
}
for (const side of ['l', 'r'] as const) {
  const p = el('div', 'pad ' + side),
    n = el('div', 'nub', '<i></i>');
  n.style.left = side === 'l' ? '42%' : '58%';
  n.style.top = '62%';
  p.append(n);
  let id = -1,
    ox = 0,
    oy = 0;
  const k = n.firstElementChild as HTMLElement,
    T = ctl.touch,
    set = (x: number, y: number) => {
      const c = (v: number) => Math.max(-1, Math.min(1, v / 46)),
        dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
      const a = dz(c(x)),
        b = dz(c(y));
      const t = ctl.touch ?? T;
      if (side === 'l') {
        t.lx = a;
        t.ly = b;
      } else {
        t.rx = a;
        t.ry = b;
      }
      k.style.transform = `translate(calc(-50% + ${c(x) * 34}px),calc(-50% + ${c(y) * 34}px))`;
    };
  p.onpointerdown = (e) => {
    id = e.pointerId;
    try {
      p.setPointerCapture(id);
    } catch {
      /* fine */
    }
    const r = p.getBoundingClientRect();
    ox = e.clientX;
    oy = e.clientY;
    n.style.left = e.clientX - r.left + 'px';
    n.style.top = e.clientY - r.top + 'px';
    set(0, 0);
  };
  p.onpointermove = (e) => {
    if (e.pointerId === id) set(e.clientX - ox, e.clientY - oy);
  };
  p.onpointerup = p.onpointercancel = (e) => {
    if (e.pointerId === id) {
      id = -1;
      set(0, 0);
    }
  };
  touchBox.append(p);
}
let dropBtn: HTMLElement;
for (const [t, st, v, cl] of [
  ['Reel in', 'right:10px;bottom:54%', 1, 'reel'],
  ['Lower', 'right:88px;bottom:54%', -1, 'low'],
  ['Drop', 'left:10px;bottom:54%', 0, 'drop'],
] as const) {
  const b = el('button', 'tb ' + cl, t);
  b.style.cssText = st;
  b.onpointerdown = (e) => {
    e.preventDefault();
    if (v) ctl.touch.winch = v;
    else ctl.touch.drop = true;
  };
  b.onpointerup =
    b.onpointercancel =
    b.onpointerleave =
      () => {
        if (v) ctl.touch.winch = 0;
        else ctl.touch.drop = false;
      };
  if (cl === 'drop') dropBtn = b;
  touchBox.append(b);
}
function nextCam() {
  const o: CamMode[] = ['auto', 'chase', 'winch', 'nose'];
  cam = o[(o.indexOf(cam) + 1) % 4];
  hud.say('View', { auto: 'Automatic', chase: 'Behind', winch: 'Winch', nose: 'Cockpit' }[cam]);
}
ctl.onAction = (a) => {
  if (a === 'pause') {
    if (state === 'fly') pause();
    else if (state === 'pause') go();
    else if (state === 'menu') back();
  }
  if (a === 'mute') {
    save.set.mute = !save.set.mute;
    applySettings();
  }
  if (state !== 'fly') return;
  if (a === 'camera') nextCam();
  if (a === 'target') nextTarget(game);
};
ctl.onDevice = () => {
  document.body.classList.toggle('istouch', ctl.device === 'touch');
  touchBox.classList.toggle('on', ctl.device === 'touch' && state === 'fly' && !demo);
};
ctl.onNav = (d) => {
  const l = [...(screen?.querySelectorAll('button:not([disabled]),select,input') ?? [])] as HTMLElement[];
  if (!l.length) return;
  let i = l.indexOf(document.activeElement as HTMLElement);
  if (d === 'ok') {
    l[Math.max(0, i)].click();
    return;
  }
  if (d === 'back') {
    if (state === 'menu') back();
    else if (state === 'pause') go();
    return;
  }
  i = (i + (d === 'up' || d === 'left' ? -1 : 1) + l.length) % l.length;
  l[i].focus();
};
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && e.buttons && state === 'fly') {
    stage.orbit.x += e.movementX * 0.005;
    stage.orbit.y = Math.max(-0.7, Math.min(1.1, stage.orbit.y + e.movementY * 0.004));
    stage.orbit.hold = 2.5;
  }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('resize', () => stage?.resize());
const leave = () => {
  if (state !== 'fly') return;
  pause();
  away = true;
};
addEventListener('blur', leave);
onReturn(() => away && state === 'pause' && !over, go);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    leave();
    sound.run(false);
  } else last = 0;
});
/** What was on when the graphics went, kept if they go again before Resume. */
let was: State = 'menu';
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  if (state !== 'lost') was = state;
  stage.setLost(true);
  if (state === 'fly') sound.run(false);
  state = 'lost';
  ctl.playing = false;
  const m = modal('<h2>Graphics paused</h2><p>The browser took the graphics card back for a moment. Your flight is safe.</p>'),
    a = el('div', 'actions'),
    b = btn(
      'Resume',
      () => {
        stage.setLost(false);
        if (was === 'fly') go();
        else if (was === 'pause' || over) unpage();
        else home();
      },
      'main',
    );
  b.disabled = true;
  a.append(
    b,
    btn('Reload', () => location.reload()),
  );
  m.append(a);
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      b.disabled = false;
    },
    { once: true },
  );
});

let spin = 0;
const HERO = Number(new URLSearchParams(location.search).get('hero') ?? -0.42);
function frame(now: number) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  if (!last) {
    last = now;
    return;
  }
  const raw = (now - last) / 1000;
  if (raw < 0.0125) return; // fast screens get every second frame; a 60 Hz frame that comes a little early still counts
  last = now;
  const dt = Math.min(raw, 0.1);
  if (state === 'lost') return;
  if (state === 'fly' || state === 'end') {
    if (state === 'fly') {
      const inp = forced ?? ctl.read(dt);
      lastInput = inp;
      game.precise = ctl.precise;
      clk.run(dt, () => {
        if (game.status === 'fly') oneStep(inp);
      });
      events();
      if (shift && shift.lost >= 3 && game.status === 'fly') {
        endWait += dt;
        if (endWait > 2) finish();
      }
      if (game.status !== 'fly') {
        endWait += dt;
        if (endWait > (game.status === 'done' ? 1.4 : 2.2)) finish();
      }
    }
    const { goal } = stage.draw(game, dt, cam, !free);
    if (state === 'fly') {
      hud.update(game, world, stage, goal, dt, {
        tip: free || game.status !== 'fly' ? { text: '' } : coach(game, world, (n) => ctl.k(n)),
        set: save.set,
        title: free ? 'Free flight' : shift ? 'Call-outs' : def.title,
        map: ctl.mapHeld,
        shift: shift ?? undefined,
        onRadio: () => sound.radio(),
        demo: !!demo,
      });
      sound.update(game);
    }
    stage.pace(raw * 1000);
  } else if (state === 'menu' && !over) {
    spin += dt;
    stage.hero = HERO + Math.sin(spin * 0.09) * 0.24;
    stage.draw(game, dt, 'chase', false);
    stage.hero = null;
    stage.pace(raw * 1000);
  } else ctl.read(dt);
  if (state !== 'fly' && state !== 'pause') ctl.read(dt);
}
// Used by the automated checks: read the state, or run the game forward without drawing.
let coPilot: { g: Game; p: Pilot } | null = null;
Object.assign(window, {
  __mr: {
    get game() {
      return game;
    },
    get state() {
      return state;
    },
    get stage() {
      return stage;
    },
    get shift() {
      return shift;
    },
    get input() {
      return lastInput;
    },
    force: (i: Input | null) => {
      forced = i;
    },
    cam: (c: CamMode) => {
      cam = c;
    },
    start: (id: string, demoOn = false) =>
      fly(
        MISSIONS.find((m) => m.id === id)!,
        { demo: demoOn },
      ),
    freeFly,
    want: () => {
      if (coPilot?.g !== game) coPilot = { g: game, p: new Pilot(world, 'keys', 2) };
      coPilot.p.fly(game);
      return coPilot.p.raw;
    },
    advance: (s: number, hands?: 'clean' | 'keys') => {
      const p = hands ? new Pilot(world, hands, 2) : null;
      for (let i = 0; i < s / DT && game.status === 'fly'; i++) oneStep(p ? p.fly(game) : NO_INPUT);
      events();
    },
  },
});
void boot();
