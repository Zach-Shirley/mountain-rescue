// Takes pictures of the built game. Usage: node tools/shoot.ts name=scene:seconds[:cam][:clean] ...   scenes are mission ids, or home / missions / brief
import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';
const url = process.env.URL,
  srv = url ? null : await preview({ preview: { port: 5318, strictPort: true }, logLevel: 'silent' });
mkdirSync('shots', { recursive: true });
const b = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
try {
  const [W, H] = (process.env.SIZE ?? '1440x810').split('x').map(Number),
    p = await b.newPage({ viewport: { width: W, height: H }, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH });
  const seen = new Set<string>();
  p.on('console', (m) => {
    const q = m.text().slice(0, 60);
    if (seen.has(q)) return;
    seen.add(q);
    if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 900));
  });
  p.on('pageerror', (e) => console.log('PAGE', e.message));
  await p.goto(url ?? 'http://localhost:5318/');
  const t0 = Date.now();
  await p.waitForFunction(() => (window as any).__mr?.state === 'menu', undefined, { timeout: 60000 });
  console.log('ready in', Date.now() - t0, 'ms');
  for (const a of process.argv.slice(2)) {
    const [name, spec] = a.split('='),
      [scene, sec, cam, eye] = spec.split(':'); // eye = x,y,z of the camera and of what it looks at, from the helicopter
    if (scene === 'home') await p.waitForTimeout(1500);
    else if (scene === 'click') {
      await p.getByText(sec).first().click();
      await p.waitForTimeout(700);
    } else {
      await p.evaluate(
        ([id, s, c, eye]) => {
          const m = (window as any).__mr;
          m.start(id);
          m.advance(+s!, 'clean');
          m.cam(c || 'auto');
          const st = m.stage;
          st.mv ??= st.moveCamera;
          const e = eye?.split(',').map(Number);
          st.moveCamera = e
            ? (g: any) => {
                const p = g.heli.p,
                  y = g.heli.yaw,
                  c = Math.cos(y),
                  s = Math.sin(y),
                  at = (x: number, z: number) => [p.x + x * c - z * s, p.z + x * s + z * c];
                const [ex, ez] = at(e[0], e[2]),
                  [tx, tz] = at(e[3] ?? 0, e[5] ?? 0);
                st.camera.position.set(ex, Math.max(p.y + e[1], st.world.surface(ex, ez) + 1), ez);
                st.camera.lookAt(tx, p.y + (e[4] ?? 0), tz);
              }
            : st.mv;
          if (e) document.querySelector<HTMLElement>('.hud')?.style.setProperty('opacity', '0');
        },
        [scene, sec ?? '0', cam, eye],
      );
      await p.waitForTimeout(Number(process.env.WAIT ?? 1300));
    }
    const fps = await p.evaluate(
      () =>
        new Promise<number>((r) => {
          let n = 0;
          const t = performance.now(),
            f = () => {
              n++;
              performance.now() - t < 700 ? requestAnimationFrame(f) : r(n / 0.7);
            };
          f();
        }),
    );
    const inf = await p.evaluate(() => {
      const i = (window as any).__mr.stage.renderer.info.render;
      return `${i.calls} calls ${(i.triangles / 1e6).toFixed(2)}M tris`;
    });
    await p.screenshot({ path: `shots/${name}.png` });
    console.log(name, Math.round(fps), 'fps', inf);
  }
} finally {
  await b.close();
  await srv?.close();
}
process.exit(0);
