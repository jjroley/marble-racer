// A race must come out identical whether it is watched (any wait before Start, any frame rate),
// simulated, skipped half way, or replayed later. npx tsx scripts/determinism.ts
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { defaultSave } from '../src/core/save';
import { applyResult, newSeason, nextFixture } from '../src/league/league';
import { makeSim, simulate } from '../src/league/runner';

await RAPIER.init();
const save = defaultSave(); save.season = newSeason(save);
const key = (e: { m: string; t: number }[]) => e.map(x => `${x.m}:${x.t}`).join(' ');
let bad = 0;
for (let k = 0; k < 4; k++) {
  const fx = nextFixture(save)!;
  if (k < 2) fx.track = ['hammer-falls', 'clockwork-canyon'][k]; // cover the moving hammers and turntables too
  // 1. watched: idle frames before Start, then uneven frame times
  const w = makeSim(save, fx);
  for (let i = 0; i < 37 + k * 50; i++) w.update(1 / 60);
  w.start();
  let f = 0;
  while (w.state !== 'done') w.update([1 / 60, 1 / 144, 1 / 30, 0.05][f++ % 4]);
  // 2. watched, then skipped half way
  const s = makeSim(save, fx); s.start();
  for (let i = 0; i < 1500; i++) s.update(1 / 90);
  const skipped = await simulate(s);
  // 3. simulated
  const sim = makeSim(save, fx); const simmed = await simulate(sim);
  const ev = applyResult(save, fx, simmed.entries, simmed.lc);
  // 4. replay from the stored result, after the user re-tunes everyone
  save.player.stats = [5, 5, 5, 5, 5, 5];
  const past = save.results.at(-1)!;
  const rp = makeSim(save, past, past); const replayed = await simulate(rp);
  const same = [key(w.results()), key(skipped.entries), key(replayed.entries)].every(x => x === key(simmed.entries));
  console.log(`race ${fx.id} ${fx.track}: ${same ? 'identical' : 'MISMATCH'} | ${key(simmed.entries)}`);
  if (!same) { bad++; console.log(' watched ', key(w.results()), '\n skipped ', key(skipped.entries), '\n replayed', key(replayed.entries)); }
  save.player.stats = [3, 3, 3, 3, 3, 3];
  [w, s, sim, rp].forEach(x => x.free()); void ev;
}
if (bad) process.exitCode = 1;
