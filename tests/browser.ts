// Plays the built game in one muted, hidden Chrome. Needs `npm run build` first. URL=... tests a live site instead.
// Usage: node tests/browser.ts [keys] [menus] [touch] [away]
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';
const live = process.env.URL,
  srv = live ? null : await preview({ preview: { port: 5319, strictPort: true }, logLevel: 'silent' }),
  url = live ?? 'http://localhost:5319/',
  parts = process.argv.slice(2).length ? process.argv.slice(2) : ['keys', 'menus', 'touch', 'away'];
mkdirSync('shots', { recursive: true });
const b = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
// On a shared computer, QUIET can name a helper that keeps the browser at the lowest priority
if (process.env.QUIET) await (await import(process.env.QUIET)).quiet(b);
type W = { __mr: any; pad: any };
const st = (p: Page) => p.evaluate(() => (window as unknown as W).__mr.state as string),
  until = (p: Page, s: string, ms = 20000) =>
    p.waitForFunction((q) => (window as unknown as W).__mr?.state === q, s, { timeout: ms });
async function open(o: Parameters<typeof b.newContext>[0] = {}, save?: unknown) {
  const c = await b.newContext({ viewport: { width: 1280, height: 720 }, ...o }),
    p = await c.newPage(),
    errs: string[] = [];
  p.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text().slice(0, 300));
  });
  p.on('pageerror', (e) => errs.push(e.message));
  if (save)
    await p.addInitScript((s) => {
      if (!localStorage.getItem('mountain-rescue:save')) localStorage.setItem('mountain-rescue:save', s);
    }, JSON.stringify(save));
  await p.goto(url, { timeout: 180000 }); // a busy computer can be very slow to start
  await until(p, 'menu', 180000);
  return { c, p, errs };
}
const tap = (p: Page, t: string) => p.getByRole('button', { name: t }).first().click();
const full = {
  v: 1,
  best: Object.fromEntries(
    'ankle bog dinghy cablecar ledge supply night whiteout fell woods fire avalanche crevasse transfer longnight'
      .split(' ')
      .map((i) => [i, { stars: 2, time: 400, care: 90, gentle: true, swift: false }]),
  ),
};

// What each part is doing now, so a failure can say where it happened
const now: Record<string, { step: string; page?: Page }> = {};
const doing = (part: string, page?: Page) => {
  now[part] = { step: 'opening the page', page };
  return (step: string) => {
    now[part].step = step;
  };
};
/** The longest hint and radio message must stay on the screen and off the sticks, buttons and panels. */
async function boxesClear(p: Page, size: string) {
  const bad = await p.evaluate(() => {
    const out: string[] = [],
      pause = document.createElement('style');
    pause.textContent = '.tip, .radio { transition: none !important }';
    document.head.append(pause);
    for (const kind of ['tip', 'radio']) {
      const real = document.querySelector<HTMLElement>(`.${kind}`)!,
        e = document.createElement('div');
      e.className = `${kind} on${kind === 'tip' ? ' warnt' : ''}`;
      e.textContent =
        'Hold the button on the right to lower the winch until the hook touches the ground beside them, then keep still.';
      real.after(e);
      const q = e.getBoundingClientRect();
      if (q.left < 0 || q.top < 0 || q.right > innerWidth || q.bottom > innerHeight) out.push(`${kind} leaves the screen`);
      if (q.height > 130) out.push(`${kind} is ${Math.round(q.height)} px tall`);
      for (const o of document.querySelectorAll('.left, .gauges, .nub, .tb, .top button')) {
        const t = o.getBoundingClientRect();
        if (t.width && q.left < t.right && t.left < q.right && q.top < t.bottom && t.top < q.bottom)
          out.push(`${kind} covers ${o.className || o.textContent}`);
      }
      e.remove();
    }
    pause.remove();
    return out;
  });
  assert.deepEqual(bad, [], size);
}

/** Another window takes over. A hidden tab sends two signals at once. */
const goAway = (p: Page, hidden = false) =>
    p.evaluate((h) => {
      document.hasFocus = () => false;
      const seen = (v: boolean) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      dispatchEvent(new Event('blur'));
      if (h) {
        seen(true);
        seen(false);
      }
    }, hidden),
  middle = async (p: Page, sel: string) => {
    const r = (await p.locator(sel).first().boundingBox())!;
    return [r.x + r.width / 2, r.y + r.height / 2] as const;
  };

const T: Record<string, () => Promise<string>> = {
  async away() {
    for (const touch of process.env.TOUCH ? [true] : [false, true]) {
      const { c, p, errs } = await open(
          touch ? { viewport: { width: 812, height: 375 }, hasTouch: true, isMobile: true } : {},
          full,
        ),
        at = doing('away', p),
        press = (x: number, y: number) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y)),
        time = () => p.evaluate(() => (window as unknown as W).__mr.game.t as number);
      p.setDefaultTimeout(180000);
      at('leaving the window in the menu changes nothing');
      await goAway(p);
      assert.equal(await st(p), 'menu');
      await p.evaluate(() => (window as unknown as W).__mr.start('ankle'));
      for (const hidden of [false, true]) {
        at(`pause when the window loses the player, tab hidden: ${hidden}`);
        await goAway(p, hidden);
        assert.equal(await st(p), 'pause');
        const t = await time();
        await p.waitForTimeout(700);
        assert.equal(await time(), t, 'time stands still');
        at('a click on Leave that brings the player back only resumes');
        const spot = await p.getByRole('button', { name: 'Leave' }).boundingBox();
        await press(spot!.x + spot!.width / 2, spot!.y + spot!.height / 2);
        assert.equal(await st(p), 'fly');
      }
      at('a tap where the sticks and buttons are only resumes');
      await goAway(p);
      const [x, y] = touch ? await middle(p, '.tb') : [200, 500];
      await press(x, y);
      assert.equal(await st(p), 'fly');
      const i = await p.evaluate(() => (window as unknown as W).__mr.input);
      assert.ok(!i || Object.values(i).every((v) => !v), `nothing is steered: ${JSON.stringify(i)}`);
      at('once the player is back, the pause menu works as before');
      await goAway(p);
      await p.evaluate(() => (document.hasFocus = () => true));
      await tap(p, 'Settings');
      assert.equal(await p.locator('select, input').count().then(Boolean), true);
      assert.notEqual(await st(p), 'fly');
      assert.deepEqual(errs, []);
      await c.close();
    }
    return 'pauses for another window, and the click back only resumes';
  },
  async keys() {
    // first mission from a fresh save, flown only with real key presses
    const { c, p, errs } = await open(),
      at = doing('keys', p);
    at('start from the title with Enter');
    await p.keyboard.press('Enter');
    await until(p, 'fly');
    at('fly the first mission');
    const map: [string, string, string][] = [
        ['pitch', 'w', 's'],
        ['roll', 'd', 'a'],
        ['yaw', 'e', 'q'],
        ['climb', ' ', 'Shift'],
        ['winch', 'r', 'f'],
      ],
      held = new Set<string>(),
      t0 = Date.now();
    let tip = '',
      tips: string[] = [];
    while ((await st(p)) === 'fly' && Date.now() - t0 < 230000) {
      const w = await p.evaluate(() => (window as unknown as W).__mr.want());
      for (const [k, up, dn] of map)
        for (const [key, on] of [
          [up, w[k] > 0.3],
          [dn, w[k] < -0.3],
        ] as [string, boolean][])
          if (on !== held.has(key)) {
            await (on ? p.keyboard.down(key) : p.keyboard.up(key));
            if (on) held.add(key);
            else held.delete(key);
          }
      const q = (await p.locator('.tip').textContent()) ?? '';
      if (q && q !== tip) {
        tip = q;
        tips.push(q);
      }
      await p.waitForTimeout(40);
    }
    assert.equal(await st(p), 'end');
    await p.screenshot({ path: 'shots/t-result.png' });
    const txt = await p.locator('.modal').innerText();
    assert.match(txt, /Everyone is safe/);
    at('reload and look for the kept stars');
    await p.reload();
    await until(p, 'menu', 180000);
    const s = await p.evaluate(() => JSON.parse(localStorage.getItem('mountain-rescue:save')!));
    assert.ok(s.best.ankle.stars >= 1);
    await tap(p, 'Missions');
    assert.equal(await p.locator('.card:not([disabled])').count(), 2);
    assert.deepEqual(errs, []);
    await c.close();
    return `first mission flown with keys in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${s.best.ankle.stars} stars kept after reload, mission 2 unlocked\n   hints seen: ${tips.join(' | ')}`;
  },
  async menus() {
    const { c, p, errs } = await open({}, full),
      ev = <R>(f: (m: any) => R) => p.evaluate(`(${f})(window.__mr)`) as Promise<R>,
      notes: string[] = [],
      at = doing('menus', p);
    at('open mission 3 from the list');
    // Checkpoint: pick Lena up, get a snapshot, crash, go back
    await tap(p, 'Missions');
    await p.locator('.card').nth(2).click();
    await p.screenshot({ path: 'shots/t-brief.png' });
    await tap(p, 'Take off');
    await until(p, 'fly');
    at('pick Lena up');
    await ev((m) => m.advance(125, 'keys'));
    assert.equal(await ev((m) => m.game.people[0].state), 'aboard');
    const saved = await ev((m) => m.game.t);
    at('crash');
    await ev((m) => {
      m.game.heli.hull = 0;
      m.game.heli.dead = 'You hit the ground.';
    });
    await until(p, 'end');
    await p.screenshot({ path: 'shots/t-crash.png' });
    at('go back to the checkpoint');
    await tap(p, 'Back to checkpoint');
    await until(p, 'fly');
    assert.equal(await ev((m) => m.game.people[0].state), 'aboard');
    assert.ok((await ev((m) => m.game.t)) <= saved && !(await ev((m) => m.game.heli.dead)));
    notes.push('checkpoint');
    // Pause really stops time; restart; settings from the pause menu
    at('pause stops the clock');
    await p.keyboard.press('p');
    await until(p, 'pause');
    const t1 = await ev((m) => m.game.t);
    await p.waitForTimeout(500);
    assert.equal(await ev((m) => m.game.t), t1);
    await p.screenshot({ path: 'shots/t-pause.png' });
    at('change the flight mode from the pause menu');
    await tap(p, 'Settings');
    await p.locator('select').first().selectOption('standard');
    await p.screenshot({ path: 'shots/t-settings.png' });
    await tap(p, 'Back');
    await until(p, 'pause');
    assert.equal(await ev((m) => m.game.heli.mode), 'standard');
    at('restart the mission');
    await tap(p, 'Restart mission');
    await until(p, 'fly');
    assert.ok((await ev((m) => m.game.t)) < 1);
    notes.push('pause, settings, restart');
    // Mute, camera, map
    at('mute, views and map keys');
    await p.keyboard.press('m');
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('mountain-rescue:save')!).set.mute), true);
    for (let i = 0; i < 4; i++) {
      await p.keyboard.press('c');
      await p.waitForTimeout(120);
    }
    await p.keyboard.down('Tab');
    await p.waitForTimeout(400);
    assert.ok(await p.locator('.map.on').isVisible());
    await p.screenshot({ path: 'shots/t-map.png' });
    await p.keyboard.up('Tab');
    notes.push('mute, views, map');
    // Lost graphics context
    at('lose the graphics context');
    await ev((m) => {
      m.x = m.stage.renderer.getContext().getExtension('WEBGL_lose_context');
      m.x.loseContext();
    });
    await until(p, 'lost');
    const t2 = await ev((m) => m.game.t);
    await p.waitForTimeout(400);
    await ev((m) => m.x.restoreContext());
    await p.waitForFunction(() => !(document.querySelector('.modal button.main') as HTMLButtonElement).disabled);
    at('resume after the graphics loss');
    await tap(p, 'Resume');
    await until(p, 'fly');
    await p.waitForFunction((t) => (window as unknown as W).__mr.game.t > t + 1, t2, { timeout: 25000 });
    await p.screenshot({ path: 'shots/t-context.png' });
    notes.push('graphics loss and return');
    // Hidden tab pauses
    at('hide the tab, then leave');
    await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await st(p), 'pause');
    await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await tap(p, 'Leave');
    await until(p, 'menu');
    notes.push('hidden tab pauses');
    // Free flight, call-outs, the test pilot
    at('free flight at night in snow');
    await tap(p, 'Free flight');
    await tap(p, 'Night');
    await tap(p, 'Snow');
    await p.screenshot({ path: 'shots/t-free.png' });
    await tap(p, 'Take off');
    await until(p, 'fly');
    await p.waitForTimeout(800);
    assert.equal(await ev((m) => m.game.weather.snow > 0.5 && m.game.weather.hour > 20), true);
    await p.keyboard.press('Escape');
    await tap(p, 'Leave');
    at('a call-out shift');
    await tap(p, 'Call-outs');
    await tap(p, 'Take off');
    await until(p, 'fly');
    await ev((m) => m.advance(200, 'keys'));
    await p.waitForTimeout(500);
    assert.ok((await ev((m) => m.shift.calls)) >= 1);
    await p.screenshot({ path: 'shots/t-shift.png' });
    await p.keyboard.press('Escape');
    at('end the shift');
    await tap(p, 'End shift');
    await until(p, 'end');
    await tap(p, 'Menu');
    await tap(p, 'Missions');
    await p.locator('.card').first().click();
    at('watch the test pilot');
    await tap(p, 'Watch the test pilot');
    await until(p, 'fly');
    await ev((m) => m.advance(130));
    await until(p, 'end', 30000);
    assert.match(await p.locator('.modal').innerText(), /how it is done/);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('mountain-rescue:save')!).best.ankle.time), 400);
    notes.push('free flight, call-outs, test pilot gives no stars');
    await tap(p, 'Menu');
    // A standard gamepad
    at('start a flight with the gamepad');
    await p.evaluate(() => {
      const w = window as unknown as W;
      w.pad = {
        connected: true,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      };
      navigator.getGamepads = () => [w.pad];
    });
    const press = async (i: number) => {
      await p.evaluate((k) => {
        (window as unknown as W).pad.buttons[k] = { pressed: true, value: 1 };
      }, i);
      await p.waitForTimeout(150);
      await p.evaluate((k) => {
        (window as unknown as W).pad.buttons[k] = { pressed: false, value: 0 };
      }, i);
      await p.waitForTimeout(150);
    };
    await press(13);
    await press(12);
    await press(0);
    await p.waitForTimeout(300);
    if ((await st(p)) === 'menu') await press(0);
    await until(p, 'fly');
    at('fly with the gamepad');
    await p.evaluate(() => {
      (window as unknown as W).pad.axes = [0.5, -1, 0.4, -1];
      (window as unknown as W).pad.buttons[7] = { pressed: true, value: 1 };
    });
    await p.waitForTimeout(400);
    const i = await ev((m) => m.input);
    assert.ok(i.pitch > 0.9 && i.climb > 0.9 && i.roll > 0.3 && i.yaw > 0.2 && i.winch < -0.9, JSON.stringify(i));
    assert.match((await p.locator('.tip').textContent()) ?? 'Right stick', /stick|^$/i);
    await p.evaluate(() => {
      (window as unknown as W).pad.axes = [0, 0, 0, 0];
      (window as unknown as W).pad.buttons[7] = { pressed: false, value: 0 };
    });
    at('pause with the gamepad');
    await press(9);
    assert.equal(await st(p), 'pause');
    notes.push('gamepad menus and flight');
    assert.deepEqual(
      errs.filter((e) => !/CONTEXT_LOST|context lost/i.test(e)),
      [],
    );
    await c.close();
    return notes.join('; ');
  },
  async touch() {
    const out: string[] = [];
    // Hints, radio and the title menu on phones and tablets
    for (const [width, height] of [
      [390, 844],
      [360, 640],
      [844, 390],
      [667, 375],
      [820, 1180],
      [1180, 820],
    ]) {
      const { c, p, errs } = await open({ viewport: { width, height }, hasTouch: true, isMobile: true }),
        at = doing('touch', p);
      at(`title at ${width}x${height}`);
      const menu = await p.evaluate(() => {
        const s = document.querySelector('.home')!;
        return [document.querySelector('.home h1')!.getBoundingClientRect().top, s.scrollHeight - s.clientHeight];
      });
      assert.ok(menu[0] >= 0 && menu[1] <= 0, `title top ${menu[0]}, menu too tall by ${menu[1]}`);
      at(`hint and radio boxes at ${width}x${height}`);
      await p.locator('button.main').tap();
      await until(p, 'fly');
      await boxesClear(p, `${width}x${height}`);
      assert.deepEqual(errs, []);
      await c.close();
    }
    for (const [name, width, height] of [
      ['tall', 375, 812],
      ['wide', 812, 375],
    ] as const) {
      const { c, p, errs } = await open(
          { viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
          name === 'wide' ? full : undefined,
        ),
        at = doing('touch', p);
      at(`menus at ${width}x${height}`);
      await p.screenshot({ path: `shots/t-${name}-home.png` });
      const over = () =>
        p.evaluate(
          () =>
            document.documentElement.scrollWidth > innerWidth ||
            [...document.querySelectorAll('.screen button')].some((e) => {
              const r = e.getBoundingClientRect();
              return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1);
            }),
        );
      assert.equal(await over(), false);
      if (name === 'wide') {
        await p.getByRole('button', { name: 'Missions' }).tap();
        await p.waitForTimeout(250);
        assert.equal(await over(), false);
        await p.locator('.card').nth(1).tap();
        await p.waitForTimeout(250);
        assert.equal(await over(), false);
        await p.screenshot({ path: 'shots/t-wide-brief.png' });
        await p.getByRole('button', { name: 'Take off' }).tap();
      } else await p.locator('button.main').tap();
      await until(p, 'fly');
      await p.waitForTimeout(300);
      at(`two thumbs at ${width}x${height}`);
      const cdp = await c.newCDPSession(p),
        R = { x: width * 0.8, y: height * 0.8 },
        L = { x: width * 0.2, y: height * 0.8 };
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [
          { ...R, id: 1 },
          { ...L, id: 2 },
        ],
      });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          { x: R.x, y: R.y - 60, id: 1 },
          { x: L.x, y: L.y - 40, id: 2 },
        ],
      });
      await p.waitForTimeout(3500);
      const s = await p.evaluate(() => {
        const m = (window as unknown as W).__mr;
        return { a: m.game.heli.grounded, i: m.input };
      });
      assert.ok(!s.a && s.i.climb > 0.9 && s.i.pitch > 0.6, JSON.stringify(s));
      await p.screenshot({ path: `shots/t-${name}-fly.png` });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      at(`winch view at ${width}x${height}`);
      if (name === 'wide') {
        await p.evaluate(() => (window as unknown as W).__mr.advance(55, 'keys'));
        await p.waitForTimeout(1800);
        await p.screenshot({ path: 'shots/t-wide-winch.png' });
      } else {
        await p.evaluate(() => (window as unknown as W).__mr.start('bog'));
        await p.evaluate(() => (window as unknown as W).__mr.advance(66, 'keys'));
        await p.waitForTimeout(1800);
        await p.screenshot({ path: 'shots/t-tall-winch.png' });
      }
      assert.deepEqual(errs, []);
      out.push(`${width}x${height}`);
      await c.close();
    }
    return `hints, radio and title clear at six sizes; both thumbs work and nothing overflows at ${out.join(' and ')}`;
  },
};
let bad = 0;
await Promise.all(
  parts.map(async (n) => {
    const t = Date.now();
    try {
      console.log(`ok   ${n} (${await T[n]().then((r) => `${((Date.now() - t) / 1000).toFixed(0)}s) ${r}`)}`);
    } catch (e) {
      bad++;
      const w = now[n],
        state = await w?.page?.evaluate(() => (window as unknown as W).__mr?.state).catch(() => 'no answer');
      await w?.page?.screenshot({ path: `shots/fail-${n}.png`, timeout: 5000 }).catch(() => {});
      const line = `FAIL ${n} at step "${w?.step}", game state "${state}", after ${((Date.now() - t) / 1000).toFixed(0)}s: ${(e as Error).stack?.slice(0, 1800)}`;
      console.log(line);
      appendFileSync('shots/failures.txt', `${new Date().toISOString()} ${url}\n${line}\n\n`);
    }
  }),
);
await b.close();
await srv?.close();
process.exit(bad ? 1 : 0);
