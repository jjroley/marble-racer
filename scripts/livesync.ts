// Two phones watching the same race: one from the start, one joining 17.3 s in (and a third that
// was backgrounded for 9 s). At every checkpoint on the shared clock all marbles must be in exactly
// the same place on every phone, and the final result must match a plain simulation.
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { defaultSave } from '../src/core/save';
import { newSeason, nextFixture } from '../src/league/league';
import { makeSim, simulate } from '../src/league/runner';

await RAPIER.init();
const save = defaultSave(); save.season = newSeason(save);
const fx = nextFixture(save)!;
const pos = (s: ReturnType<typeof makeSim>) => s.racers.map(r => { const p = r.body.translation(); return `${p.x.toFixed(6)},${p.y.toFixed(6)},${p.z.toFixed(6)}`; }).join('|');

const a = makeSim(save, fx); a.start();       // watching from the start, ~60 fps with jitter
let b: ReturnType<typeof makeSim> | null = null; // joins late
const c = makeSim(save, fx); c.start();       // goes to the background for a while
let clock = 0, bad = 0, checks = 0;
while (a.state !== 'done' || (b && b.state !== 'done') || c.state !== 'done') {
  clock += [1 / 60, 1 / 58, 1 / 63, 1 / 30][Math.floor(clock * 7) % 4];
  a.advanceTo(clock);
  if (!b && clock >= 17.3) { b = makeSim(save, fx); b.start(); b.advanceTo(clock); }
  if (b) b.advanceTo(clock);
  if (clock < 30 || clock > 39) c.advanceTo(clock);  // hidden between 30 s and 39 s, then catches up
  if (b && Math.abs(clock % 5) < 0.02 && a.state !== 'done') {
    checks++;
    const same = pos(a) === pos(b) && (clock < 30 || clock > 39 ? pos(a) === pos(c) : true);
    if (!same) { bad++; console.log(`t=${clock.toFixed(2)} MISMATCH`); }
  }
  if (clock > 260) break;
}
const ref = makeSim(save, fx); const sim = await simulate(ref);
const key = (e: { m: string; t: number }[]) => e.map(x => `${x.m}:${x.t}`).join(' ');
const allSame = [a, b!, c].every(s => key(s.results()) === key(sim.entries));
console.log(`${checks} position checks, ${bad} mismatches; results identical across phones and simulation: ${allSame}`);
console.log(key(sim.entries));
if (bad || !allSame) process.exitCode = 1;
