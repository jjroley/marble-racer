// How much do stars matter? Races all-1, all-2, all-3, all-4 and all-5 marbles against each other.
// npx tsx scripts/statbalance.ts [races]
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { Sim, type RacerDef } from '../src/game/sim';
import { TRACKS } from '../src/game/tracks';
import { physOf } from '../src/core/types';
import { ROSTER } from '../src/league/roster';
import { makeRng, shuffle } from '../src/core/rng';

await RAPIER.init();
const n = +(process.argv[2] ?? 45), rng = makeRng(3);
const sum = [0, 0, 0, 0, 0], wins = [0, 0, 0, 0, 0];
for (let k = 0; k < n; k++) {
  const order = shuffle([1, 2, 3, 4, 5], rng);
  const defs: RacerDef[] = order.map((s, i) => ({ ...ROSTER[i], isPlayer: false, phys: physOf([s, s, s, s, s, s]) }));
  const sim = new Sim(TRACKS[k % 3], defs, 7000 + k); sim.start(); sim.fastForward(260);
  for (const e of sim.results()) { const s = order[defs.findIndex(d => d.id === e.m)] - 1; sum[s] += e.p; if (e.p === 1) wins[s]++; }
  sim.free();
}
console.log([1, 2, 3, 4, 5].map(s => `all ${s}★: avg finish ${(sum[s - 1] / n).toFixed(2)}, wins ${wins[s - 1]}/${n}`).join('\n'));
