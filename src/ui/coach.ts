// One line of advice for the moment you are in. Read from the game state, so it is never a step behind.
import { AIRCRAFT } from '../sim/aircraft.ts';
import { aglOf, goalOf, washFloor, type Game } from '../sim/game.ts';
import { slopeLimit } from '../sim/heli.ts';
import { dist2, hypot2, wrapAngle } from '../sim/math.ts';
import { cableMax, hookPos } from '../sim/winch.ts';
import type { World } from '../sim/world.ts';
export function coach(g: Game, w: World, k: (n: string) => string): { text: string; warn?: boolean } {
  const h = g.heli,
    goal = goalOf(g, w),
    agl = aglOf(g, w),
    d = dist2(goal.p, h.p),
    sp = hypot2(h.v.x, h.v.z),
    off = Math.abs(wrapAngle(Math.atan2(goal.p.x - h.p.x, -(goal.p.z - h.p.z)) - h.yaw)),
    held = g.people.find((p) => p.state === 'onhook'),
    walking = g.people.some((p) => p.state === 'walking'),
    man = h.mode === 'manual';
  if (h.vrs > 0.3) return { text: `Sinking into your own rotor wash. Fly forward with ${k('fwd')} to escape.`, warn: true };
  if (h.fuel < AIRCRAFT[h.type].fuel * 0.13)
    return { text: 'Fuel is low. Land at Rescue Base or High Hut to fill up.', warn: true };
  if (h.ice > 0.45) return { text: 'Ice is building on the blades. Get out of the cloud.', warn: true };
  if (g.inCloud > 0.6) return { text: `You are in cloud. Watch your height and come down gently with ${k('down')}.`, warn: true };
  if (h.grounded) {
    if (walking) return { text: 'Stay down. They are climbing in.' };
    if (goal.kind === 'land' && d < 45) return { text: 'Stay down. They are coming over.' };
    if (goal.kind === 'deliver' && d < goal.r + 4) return { text: 'Stay on the pad while everyone gets out.' };
    if (goal.kind === 'home' && d < goal.r) return { text: 'Standing by.' };
    return { text: `Hold ${k('up')} to lift off.` };
  }
  if (held) {
    const need = g.winch.len > 6;
    return {
      text: need ? `Got them. Hold ${k('reel')} to reel in, and hold the hover.` : `Nearly in. Keep holding ${k('reel')}.`,
    };
  }
  if (goal.kind === 'winch' && d < 60) {
    const up = h.p.y - goal.p.y,
      lo = washFloor(g) + 2,
      hi = cableMax(h) - 2,
      hk = hookPos(g.winch);
    if (up < lo)
      return {
        text: `Too low: your rotor wash is hitting them. Climb with ${k('up')} to about ${Math.round(lo + 6)} m above.`,
        warn: true,
      };
    if (up > hi) return { text: `Too high for the line. Come down with ${k('down')}.` };
    if (d > 9 || sp > 4)
      return {
        text:
          sp > 9
            ? `Slow down: let go of ${k('fwd')}.`
            : `Get right above them with small taps on ${k('move')}. The round dial shows where they are.`,
      };
    const gap = hk.y - goal.p.y - 0.9;
    if (gap > 2.4) return { text: `Hold ${k('lower')} to send the hook down. ${Math.round(gap)} m to go.` };
    if (gap < -2.4) return { text: `Hook is too low. Reel in a little with ${k('reel')}.` };
    return { text: 'Hook is there. Hold still over the ring while they clip on.' };
  }
  if (
    g.winch.len > 6 &&
    (goal.kind === 'deliver' || goal.kind === 'land' || goal.kind === 'home' || d > 120) &&
    !g.bucket?.water &&
    goal.kind !== 'place'
  )
    return { text: `Reel the hook in with ${k('reel')} before you fly on.` };
  if (goal.kind === 'sling' && d < 40) {
    const gap = hookPos(g.winch).y - goal.p.y - 1;
    return {
      text:
        d > 7
          ? `Hover above the load with ${k('move')}.`
          : h.p.y - goal.p.y < 11
            ? `Climb a little with ${k('up')} so the line hangs clear.`
            : gap > 2.5
              ? `Hold ${k('lower')} to lower the hook onto the load.`
              : 'Hold still while it hooks on.',
    };
  }
  if (goal.kind === 'place') {
    if (agl < g.winch.len + 4 && d > 40) return { text: `Climb with ${k('up')}: the load needs to clear the ground.` };
    if (d < 40)
      return {
        text:
          d > 8
            ? 'Ease the load over the pad and let the swing settle.'
            : `Lower it gently with ${k('down')} until it touches. It unhooks by itself.`,
      };
  }
  if (goal.kind === 'water' && d < 90)
    return {
      text:
        g.winch.len < 12
          ? `Hover over the water and hold ${k('lower')} to lower the bucket.`
          : `Lower the bucket into the lake with ${k('lower')} or come down with ${k('down')}.`,
    };
  if (goal.kind === 'fire' && d < 70)
    return { text: d > 11 ? 'Line the bucket up over the flames.' : `Drop the water with ${k('drop')}.` };
  if (goal.kind === 'search' && d < goal.r * 1.2)
    return {
      text: `Search the circled area. Fly slowly, and stay under ${h.kit.includes('thermal') ? 400 : 200} m above the ground.`,
    };
  if ((goal.kind === 'land' || goal.kind === 'deliver' || goal.kind === 'home') && d < 70) {
    if (sp > 12) return { text: `Too fast. Hold ${k('back')} to brake.`, warn: true };
    if (agl < 16 && !w.isLake(h.p.x, h.p.z) && Math.acos(w.terrain.normal(h.p.x, h.p.z, 3).y) > slopeLimit(h))
      return { text: `Too steep to land here. Move to flatter ground with ${k('move')}.`, warn: true };
    const near = goal.kind === 'land' ? 34 : goal.r;
    if (d > near) return { text: `Move over the marker with ${k('move')}.` };
    if (sp > 6) return { text: 'Let go of the controls to stop.' };
    return {
      text: `${goal.kind === 'land' ? 'Land beside them' : 'Land on the pad'}: hold ${k('down')}${agl < 8 ? ' gently' : ''}.`,
    };
  }
  if (agl < 14) return { text: `Keep holding ${k('up')} until you are clear of the ground.` };
  if (off > 0.35 && d > 80) return { text: `Turn toward the marker with ${k('turn')}.` };
  if (sp > 12 && d < (sp * sp) / 10 + sp * 1.3 + 30)
    return { text: `Getting close. Let go of ${k('fwd')}, and hold ${k('back')} to brake.` };
  if (sp < 22 && d > 160)
    return {
      text: man
        ? `Lean forward with ${k('fwd')} and hold your height with ${k('up')}.`
        : `Hold ${k('fwd')} to fly to the marker.`,
    };
  return { text: '' };
}
