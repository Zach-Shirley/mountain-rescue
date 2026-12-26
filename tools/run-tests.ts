// Runs every check. Independent parts run side by side, a few at a time so the PC stays usable.
import { spawn } from 'node:child_process';
const jobs: [string, string[]][] = [
  ['winch', ['tests/winch.ts']],
  ['saves', ['tests/saves.ts']],
  ['call-outs', ['tests/shift.ts']],
  ['fuel', ['tests/fuel.ts']],
  ['missions, assisted', ['tools/run-missions.ts', '4', 'assisted']],
  ['missions, standard', ['tools/run-missions.ts', '4', 'standard', '', 'clean,keys,sloppy']],
  ['missions, manual', ['tools/run-missions.ts', '2', 'manual', '', 'clean,keys']],
];
const run = ([name, args]: [string, string[]]) =>
  new Promise<boolean>((done) => {
    const t = Date.now(),
      p = spawn(process.execPath, args);
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (c) => {
      console.log(`\n${c ? 'FAIL' : 'ok  '} ${name} (${((Date.now() - t) / 1000).toFixed(0)}s)\n${out.trim()}`);
      done(!c);
    });
  });
const light = await Promise.all(jobs.slice(0, 4).map(run)),
  heavy: boolean[] = [];
for (const j of jobs.slice(4)) heavy.push(await run(j));
const bad = [...light, ...heavy].filter((v) => !v).length;
console.log(bad ? `\n${bad} part(s) failed` : '\nAll parts passed');
process.exit(bad ? 1 : 0);
