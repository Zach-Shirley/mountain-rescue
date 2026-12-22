// Lets a tester play turn by turn: time only runs while keys are held. GET http://localhost:5321/do?keys=w,Space&s=2 (or click=Text). Saves shots/play.png.
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { preview } from 'vite';
const srv = await preview({ preview: { port: 5320, strictPort: true }, logLevel: 'silent' }),
  b = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  }),
  p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window),
    w = window as unknown as { frozen: boolean; wait: FrameRequestCallback[] };
  w.wait = [];
  window.requestAnimationFrame = (f) => raf((t) => (w.frozen ? w.wait.push(f) : f(t)));
});
await p.goto('http://localhost:5320/');
await p.waitForFunction(() => (window as unknown as { __mr: { state: string } }).__mr?.state === 'menu', undefined, {
  timeout: 60000,
});
const freeze = (v: boolean) =>
  p.evaluate((v) => {
    const w = window as unknown as { frozen: boolean; wait: FrameRequestCallback[] };
    w.frozen = v;
    if (!v) for (const f of w.wait.splice(0)) requestAnimationFrame(f);
  }, v);
createServer(async (q, r) => {
  const u = new URL(q.url!, 'http://x');
  if (u.pathname === '/quit') {
    r.end('bye');
    await b.close();
    await srv.close();
    process.exit(0);
  }
  try {
    await freeze(false);
    const c = u.searchParams.get('click'),
      keys = (u.searchParams.get('keys') ?? '').split(',').filter(Boolean),
      s = Math.min(20, +(u.searchParams.get('s') ?? 0.5));
    if (c) await p.getByRole('button', { name: c }).first().click({ timeout: 4000 });
    for (const k of keys) await p.keyboard.down(k);
    await p.waitForTimeout(s * 1000);
    for (const k of keys) await p.keyboard.up(k);
    await freeze(true);
    await p.screenshot({ path: 'shots/play.png' });
    r.end(
      await p.evaluate(() =>
        [...document.querySelectorAll('.screen,.goal,.list,.time,.wx,.gauges,.tip.on,.radio.on,.warn.on,.scopebox.on .scopetext')]
          .map((e) => (e as HTMLElement).innerText.replace(/\n+/g, ' / '))
          .join('\n'),
      ),
    );
  } catch (e) {
    r.end('ERROR ' + (e as Error).message);
  }
}).listen(5321, () => console.log('ready'));
setTimeout(() => process.exit(0), 40 * 60000).unref();
