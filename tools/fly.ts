// Shared by the mission checks: flies one mission start to finish without drawing.
import { DT, newGame, scoreOf, step, takeSnap, type MissionDef, type Setup } from '../src/sim/game.ts';
import { Pilot, type Hands } from '../src/sim/autopilot.ts';
import type { World } from '../src/sim/world.ts';
export function fly(w: World, def: MissionDef, hands: Hands, seed: number, o: Setup = {}, log = false, tries = 1) {
  let g = newGame(def, w, { seed, ...o }); let pilot = new Pilot(w, hands, seed), snap = '', used = 0, last = '', flown = 0; const whys: string[] = [];
  const limit = Math.max(900, def.par * 3); let minFuel = 1, worst = 0;
  while (flown < limit) {
    step(g, w, pilot.fly(g), def.weather); flown += DT; const s = takeSnap(g, w); if (s) snap = s;
    minFuel = Math.min(minFuel, g.heli.fuel); worst = Math.max(worst, Math.abs(g.heli.tf));
    if (log && pilot.note !== last) { last = pilot.note; console.log(g.t.toFixed(0) + 's', last, 'at', g.heli.p.x | 0, g.heli.p.y | 0, g.heli.p.z | 0); }
    if (log) for (const e of g.events) if (e.type !== 'start') console.log('   ', g.t.toFixed(1), e.type, e.id ?? '', e.n?.toFixed(1) ?? '', e.text ?? '');
    g.events.length = 0;
    if (g.status === 'done') break;
    if (g.status === 'failed') { whys.push(g.why); used++; if (used >= tries) break; g = JSON.parse(snap); pilot = new Pilot(w, hands, seed + used * 31); }
  }
  if (g.status === 'fly') whys.push('ran out of time on ' + pilot.note);
  const sc = scoreOf(g, def); return { ok: g.status === 'done', t: g.t, stars: sc.stars, care: sc.care, damage: g.damage, minFuel, tries: used, why: whys.join(' / '), g };
}
