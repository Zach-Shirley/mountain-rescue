// Frame cost in the heaviest views: draws each one over and over, waiting for the graphics chip each time.
// Usage: node tools/perf.ts [parts] [picture-prefix]; env SITE=folder, SIZE=1920x1080, GPU=fast, Q=auto|low|medium|high, ONLY=a,b
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';
type Any = any;
const parts = ['parts', 'land'].includes(process.argv[2]) ? process.argv[2] : '',
  shot = process.argv[3],
  [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number),
  only = process.env.ONLY?.split(',');
// mission, x, z, height above ground, heading in degrees, camera, seconds of the mission to run first
const VIEWS: Record<string, [string, number, number, number, number, string]> = {
  forest: ['woods', -900, 1500, 22, 300, 'auto'],
  treetops: ['bog', -1300, 1900, 60, 20, 'chase'],
  village: ['supply', 60, 2560, 30, 0, 'chase'],
  hospital: ['supply', 250, 2420, 16, 200, 'chase'],
  lake: ['dinghy', -1560, 560, 12, 60, 'winch'],
  shore: ['dinghy', -1300, 1000, 25, 330, 'chase'],
  valley: ['bog', -100, 2900, 260, 350, 'chase'],
  snow: ['whiteout', 1250, -1240, 20, 140, 'chase'],
  cliff: ['ledge', 1500, 300, 90, 40, 'chase'],
  night: ['night', 60, 2560, 35, 0, 'chase'],
  shoreline: ['dinghy', -1250, 950, 220, 310, 'chase'],
  meadow: ['bog', 420, 2250, 70, 80, 'chase'],
  dusk: ['woods', -700, 1900, 90, 250, 'chase'],
  snowline: ['whiteout', 1100, -900, 160, 200, 'chase'],
  nightwood: ['night', -900, 1500, 18, 300, 'auto'],
};
const srv = await preview({ preview: { port: 5330 }, build: { outDir: process.env.SITE ?? 'dist' }, logLevel: 'silent' }),
  b = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'].concat(
      process.env.GPU === 'fast' ? ['--force_high_performance_gpu'] : [],
    ),
  });
mkdirSync('shots', { recursive: true });
try {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  p.on('pageerror', (e) => console.log('PAGE', e.message));
  p.on('console', (m) => m.type() === 'error' && console.log('ERR', m.text().slice(0, 600)));
  if (process.env.Q)
    await p.addInitScript(
      (q) => localStorage.setItem('mountain-rescue:save', JSON.stringify({ v: 1, set: { quality: q } })),
      process.env.Q,
    );
  await p.goto(srv.resolvedUrls!.local[0]);
  await p.waitForFunction(() => (window as Any).__mr?.state === 'menu', undefined, { timeout: 60000 });
  console.log(
    await p.evaluate(() => {
      const r = (window as Any).__mr.stage.renderer,
        gl = r.getContext(),
        e = gl.getExtension('WEBGL_debug_renderer_info');
      window.requestAnimationFrame = () => 0;
      return gl.getParameter(e.UNMASKED_RENDERER_WEBGL).slice(0, 58) + ' ' + gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight;
    }),
  );
  const all: number[] = [];
  for (const [name, v] of Object.entries(VIEWS)) {
    if (only && !only.includes(name)) continue;
    const r = await p.evaluate(
      async ([v, parts]) => {
        const m = (window as Any).__mr,
          [id, x, z, up, deg, cam] = v as [string, number, number, number, number, string];
        m.start(id);
        m.advance(1, 'clean');
        const g = m.game,
          h = g.heli,
          S = m.stage,
          gl = S.renderer.getContext(),
          px = new Uint8Array(4);
        const y = S.world.surface(x, z);
        const dx = x - h.p.x,
          dy = y + up - h.p.y,
          dz = z - h.p.z;
        h.p.x += dx;
        h.p.y += dy;
        h.p.z += dz;
        for (let i = 0; i < g.winch.pos.length; i += 3) {
          g.winch.pos[i] += dx;
          g.winch.pos[i + 1] += dy;
          g.winch.pos[i + 2] += dz;
        }
        h.yaw = (deg * Math.PI) / 180;
        h.v.x = h.v.y = h.v.z = h.tf = h.tr = 0;
        h.rotor = 1;
        h.power = 0.7;
        h.grounded = false;
        S.snapCam = true;
        S.t = 100;
        {
          let q = 7;
          Math.random = () => (q = (q * 16807) % 2147483647) / 2147483647;
        }
        document.getElementById('ui')!.style.visibility = 'hidden';
        const post = () => S.renderer.setRenderTarget(null),
          one = () => {
            S.draw(g, 1 / 60, cam, false);
            post();
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          },
          time = (n = 14) => {
            one();
            one();
            const a: number[] = [];
            for (let i = 0; i < n; i++) {
              const t = performance.now();
              one();
              a.push(performance.now() - t);
            }
            return a.sort((q, w) => q - w)[n >> 2];
          };
        for (let i = 0; i < 40; i++) one();
        const out: Record<string, number> = { ms: time(24) };
        {
          const t = performance.now();
          for (let i = 0; i < 8; i++) S.draw(g, 1 / 60, cam, false);
          out.cpu = (performance.now() - t) / 8;
          one();
        }
        out.calls = S.renderer.info.render.calls;
        out.tris = S.renderer.info.render.triangles / 1e6;
        if (parts) {
          const off = (n: string, f: () => void, back: () => void) => {
              // Three pairs side by side, so other work on this computer does not decide the answer
              const d: number[] = [];
              for (let i = 0; i < 3; i++) {
                const a = time(8);
                f();
                const q = time(8);
                back();
                d.push(a - q);
              }
              out[n] = d.sort((x, y) => x - y)[1];
              if (n !== 'shadows' && n !== 'halfres' && !n.startsWith('d')) {
                one();
                const t0 = S.renderer.info.render.triangles;
                f();
                one();
                out[n + 'K'] = (t0 - S.renderer.info.render.triangles) / 1e3;
                back();
              }
            },
            hide = (n: string, L: Any[]) =>
              off(
                n,
                () => L.forEach((o) => o.traverse((q: Any) => q.layers.disableAll())),
                () => L.forEach((o) => o.traverse((q: Any) => q.layers.enable(0))),
              );
          const K = S.scene.children,
            F = S.forest;
          if (parts === 'land') {
            const M = S.terrain.mesh.material,
              hook = M.onBeforeCompile,
              key = M.customProgramCacheKey,
              d0 = S.terrain.detail;
            for (const k of Object.keys(out)) if (!['ms', 'cpu', 'calls', 'tris'].includes(k)) delete out[k];
            const swap = (n: string, fn: (s: Any) => void) =>
              off(
                n,
                () => {
                  M.onBeforeCompile = (s: Any) => {
                    hook(s);
                    fn(s);
                  };
                  M.customProgramCacheKey = () => 'x' + n;
                  M.needsUpdate = true;
                },
                () => {
                  M.onBeforeCompile = hook;
                  M.customProgramCacheKey = key;
                  M.needsUpdate = true;
                },
              );
            swap('flat', (s) => {
              s.fragmentShader = s.fragmentShader.replace(
                'void main() {',
                'void main() { gl_FragColor = vec4(0.2, 0.3, 0.1, 1.0); return;',
              );
            });
            swap('nonoise', (s) => {
              s.fragmentShader = s.fragmentShader.replace(/texture2D\(uNoise, /g, 'nono(');
              s.fragmentShader = s.fragmentShader
                .replace('void main() {', 'void main() {')
                .replace('#include <common>', '#include <common>\nvec4 nono(vec2 p) { return vec4(0.5); }');
            });
            off(
              'detail.6',
              () => (S.terrain.detail = d0 * 0.5),
              () => (S.terrain.detail = d0),
            );
            off(
              'noshadow',
              () => {
                S.terrain.mesh.receiveShadow = false;
                M.needsUpdate = true;
              },
              () => {
                S.terrain.mesh.receiveShadow = true;
                M.needsUpdate = true;
              },
            );
            off(
              'last',
              () => (S.terrain.mesh.renderOrder = 1),
              () => (S.terrain.mesh.renderOrder = 0),
            );
            const up = S.terrain.update,
              T0 = S.terrain;
            off(
              'sorted',
              () => {
                T0.update = (c: Any) => {
                  up.call(T0, c);
                  const a = T0.tile.array,
                    n = T0.mesh.count,
                    L: number[][] = [];
                  for (let i = 0; i < n; i++) L.push([a[i * 3], a[i * 3 + 1], a[i * 3 + 2]]);
                  const d = (t: number[]) =>
                    Math.hypot((t[0] + t[2] * 16) * 4 - 4096 - c.position.x, (t[1] + t[2] * 16) * 4 - 4096 - c.position.z);
                  L.sort((p, q) => d(p) - d(q));
                  L.forEach((t, i) => a.set(t, i * 3));
                };
              },
              () => {
                delete T0.update;
              },
            );
            out.tiles = T0.mesh.count;
            one();
            return out;
          }
          off(
            'shadows',
            () => (S.renderer.shadowMap.autoUpdate = false),
            () => (S.renderer.shadowMap.autoUpdate = true),
          );
          hide('land', [S.terrain.mesh, S.terrain.away].filter(Boolean));
          hide('farland', [S.terrain.group.children.at(-1)]);
          hide('hero', [F.hero]);
          hide('near', F.chunks.map((c: Any) => c.near).filter(Boolean));
          hide('far', F.chunks.flatMap((c: Any) => [c.far, c.tiny]).filter(Boolean));
          hide('village', [K[2]]);
          hide('water', [K[3]]);
          hide('sky', [K[4]]);
          hide('puffs', [S.puffs.points, S.snow.points]);
          hide('heli', [S.heli.group]);
          const px = S.px;
          off(
            'halfres',
            () => ((S.px = Math.min(px, innerWidth * innerHeight) / 2), S.resize()),
            () => ((S.px = px), S.resize()),
          );
        }
        one();
        return out;
      },
      [v, parts] as const,
    );
    all.push(r.ms);
    console.log(
      name.padEnd(9),
      Object.entries(r)
        .map(([k, q]) => `${k} ${q.toFixed(k === 'calls' ? 0 : k === 'tris' ? 2 : 1)}`)
        .join('  '),
      ` ${(1000 / r.ms).toFixed(0)} fps`,
    );
    if (shot) {
      await p.evaluate(
        ([v]) => {
          const m = (window as Any).__mr,
            S = m.stage;
          S.snapCam = true;
          S.t = 100;
          S.puffs.clear();
          for (let i = 0; i < 60; i++) S.draw(m.game, 1 / 60, v[5], false);
        },
        [v] as const,
      );
      await p.screenshot({ path: `shots/${shot}-${name}.jpg`, type: 'jpeg', quality: 90 });
    }
  }
  console.log('mean', (all.reduce((a, c) => a + c, 0) / all.length).toFixed(1), 'ms, worst', Math.max(...all).toFixed(1));
} catch (e) {
  console.log(String(e).slice(0, 800));
} finally {
  await b.close();
  await srv.close();
}
process.exit(0);
