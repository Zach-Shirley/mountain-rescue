// Real play: the demonstration pilot flies missions live while the frame rate actually reached is recorded.
// Usage: node tools/pace.ts [url]; env SITE=folder, SIZE=1920x1080, GPU=fast, Q=auto|low|medium|high, SECS=7, ONLY=a,b
import { chromium } from 'playwright';
import { preview } from 'vite';
type Any = any;
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number),
  secs = +(process.env.SECS ?? 7),
  only = process.env.ONLY?.split(','),
  // name: mission, seconds flown before measuring
  RUNS: Record<string, [string, number]> = {
    village: ['supply', 14],
    forest: ['woods', 60],
    lake: ['dinghy', 75],
    snow: ['whiteout', 100],
    night: ['night', 12],
    nightwood: ['night', 110],
    fire: ['fire', 80],
    cliff: ['ledge', 70],
  };
const srv = process.argv[2]
    ? null
    : await preview({ preview: { port: 5331 }, build: { outDir: process.env.SITE ?? 'dist' }, logLevel: 'silent' }),
  b = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'].concat(
      process.env.GPU === 'fast' ? ['--force_high_performance_gpu'] : [],
    ),
  });
try {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  p.on('pageerror', (e) => console.log('PAGE', e.message));
  p.on('console', (m) => m.type() === 'error' && console.log('ERR', m.text().slice(0, 300)));
  await p.addInitScript(
    (q) => q && localStorage.setItem('mountain-rescue:save', JSON.stringify({ v: 1, set: { quality: q } })),
    process.env.Q ?? '',
  );
  const t0 = Date.now();
  await p.goto(process.argv[2] ?? srv!.resolvedUrls!.local[0]);
  await p.waitForFunction(() => (window as Any).__mr?.state === 'menu', undefined, { timeout: 60000 });
  console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await p.waitForTimeout(3000);
  let low = 0;
  for (const [name, [id, s]] of Object.entries(RUNS)) {
    if (only && !only.includes(name)) continue;
    await p.evaluate(
      ([id, s]) => {
        const m = (window as Any).__mr;
        m.start(id, true);
        m.advance(s, 'clean');
        m.stage.snapCam = true;
        const w = window as Any,
          r = m.stage.renderer;
        w.__f = [];
        if (!w.__watch) {
          w.__watch = true;
          let l = performance.now(),
            n = -1;
          const go = () => {
            requestAnimationFrame(go);
            const k = r.info.render.frame;
            if (k === n) return;
            n = k;
            const t = performance.now();
            w.__f.push(t - l);
            l = t;
          };
          go();
        }
      },
      [id, s] as const,
    );
    await p.waitForTimeout(2500);
    await p.evaluate(() => ((window as Any).__f.length = 0));
    await p.waitForTimeout(secs * 1000);
    const q = await p.evaluate(() => {
      const w = window as Any,
        a: number[] = w.__f.slice().sort((x: number, y: number) => x - y),
        g = w.__mr.stage.renderer.getContext();
      return {
        fps: 1000 / (a.reduce((x, c) => x + c, 0) / a.length),
        slow: 1000 / a[(a.length * 0.95) | 0],
        worst: a.at(-1)!,
        size: g.drawingBufferWidth + 'x' + g.drawingBufferHeight,
        state: w.__mr.state + ' ' + w.__mr.game.status,
      };
    });
    if (q.fps < 40) low++;
    console.log(
      `${name.padEnd(10)} ${q.fps.toFixed(0)} fps  slowest 1 in 20: ${q.slow.toFixed(0)} fps  worst frame ${q.worst.toFixed(0)} ms  ${q.size}  ${q.state}`,
    );
  }
  console.log(low ? `${low} under 40` : 'every view at 40 or more');
} catch (e) {
  console.log(String(e).slice(0, 600));
} finally {
  await b.close();
  await srv?.close();
}
process.exit(0);
