// Flies every mission with every pilot, spread over a few worker threads. Usage: node tools/run-missions.ts [seeds] [mode] [ids,comma]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { MISSIONS } from '../src/sim/missions.ts';
if (isMainThread) {
  const seeds = +(process.argv[2] ?? 3),
    mode = process.argv[3] ?? 'assisted',
    ids = (process.argv[4] || undefined)?.split(',') ?? MISSIONS.map((m) => m.id),
    hands = process.argv[5]?.split(',') ?? ['clean', 'keys', 'sloppy'];
  const jobs: [string, string, number][] = [];
  for (const h of hands)
    for (const id of ids) for (let s = 1; s <= (h === 'clean' ? Math.min(2, seeds) : seeds); s++) jobs.push([id, h, s]);
  const rows: {
    id: string;
    hands: string;
    ok: boolean;
    t: number;
    stars: number;
    care: number;
    damage: number;
    minFuel: number;
    why: string;
  }[] = [];
  let next = 0,
    live = 0;
  const t0 = Date.now();
  const W = +(process.env.WORKERS ?? 2);
  for (let i = 0; i < W; i++) {
    const k = new Worker(new URL(import.meta.url), { workerData: { mode } });
    live++;
    const feed = () => {
      if (next < jobs.length) k.postMessage(jobs[next++]);
      else {
        void k.terminate();
        if (--live === 0) report();
      }
    };
    k.on('message', (m) => {
      if (m !== 'ready') rows.push(m);
      feed();
    });
    k.on('error', (e) => {
      console.error(e);
      process.exit(1);
    });
  }
  const report = () => {
    console.log('mission'.padEnd(11) + hands.map((h) => h.padEnd(34)).join(''));
    let bad = 0;
    for (const id of ids) {
      let l = id.padEnd(11);
      for (const h of hands) {
        const q = rows.filter((r) => r.id === id && r.hands === h),
          ok = q.filter((r) => r.ok),
          av = (f: (r: (typeof q)[0]) => number) => (ok.length ? (ok.reduce((a, r) => a + f(r), 0) / ok.length).toFixed(0) : '-');
        if (ok.length < q.length) bad++;
        l +=
          `${ok.length}/${q.length} ${av((r) => r.t)}s care ${av((r) => r.care)} hit ${av((r) => r.damage)} *${ok.length ? (ok.reduce((a, r) => a + r.stars, 0) / ok.length).toFixed(1) : '-'}`.padEnd(
            34,
          );
      }
      console.log(l);
    }
    if (hands.includes('sloppy')) {
      const D = ids.map((id) => {
        const q = rows.filter((r) => r.id === id && r.hands === 'sloppy'),
          a = (f: (r: (typeof q)[0]) => number) => q.reduce((x, r) => x + f(r), 0) / q.length;
        return { id, d: a((r) => r.t) / 60 + a((r) => (r.ok ? 0 : 12)) + a((r) => (100 - r.care) / 6) + a((r) => r.damage / 5) };
      });
      console.log(
        'difficulty (sloppy hands):',
        D.sort((x, y) => x.d - y.d)
          .map((x) => `${x.id} ${x.d.toFixed(1)}`)
          .join(', '),
      );
    }
    const w = new Map<string, number>();
    for (const r of rows)
      if (!r.ok) {
        const k = `${r.id} ${r.hands}: ${r.why}`;
        w.set(k, (w.get(k) ?? 0) + 1);
      }
    for (const [k, n] of w) console.log('  FAIL x' + n, k);
    console.log(
      `${mode}: ${rows.length} flights in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${bad} mission/pilot pairs with a failure`,
    ); // Sloppy hands may lose one flight in four outside assisted mode; everyone else must always finish
    const poor = new Set(
      rows
        .filter((r) => !r.ok)
        .filter((r) => {
          const all = rows.filter((q) => q.id === r.id && q.hands === r.hands),
            lost = all.filter((q) => !q.ok).length;
          return mode === 'assisted' || r.hands !== 'sloppy' || lost / all.length > 0.25;
        })
        .map((r) => r.id + r.hands),
    );
    process.exitCode = poor.size ? 1 : 0;
  };
} else {
  const { loadWorld } = await import('../tests/env.ts'),
    { fly } = await import('./fly.ts');
  const w = loadWorld();
  parentPort!.on('message', ([id, hands, s]: [string, 'clean', number]) => {
    const r = fly(
      w,
      MISSIONS.find((m) => m.id === id)!,
      hands,
      s,
      { mode: workerData.mode },
    );
    parentPort!.postMessage({
      id,
      hands,
      ok: r.ok,
      t: r.t,
      stars: r.stars,
      care: r.care,
      damage: r.damage,
      minFuel: r.minFuel,
      why: r.why,
    });
  });
  parentPort!.postMessage('ready');
}
