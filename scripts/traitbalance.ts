// Races marbles of different traits head to head and reports average finish by trait.
// npx tsx scripts/traitbalance.ts [races]
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { Sim, type RacerDef } from '../src/game/sim';
import { TRACKS } from '../src/game/tracks';
import { TRAIT_IDS, type TraitId } from '../src/core/types';
import { ROSTER } from '../src/league/roster';
import { makeRng, shuffle } from '../src/core/rng';

await RAPIER.init();
const n = +(process.argv[2] ?? 36), rng = makeRng(7);
const sum: Record<string, number> = {}, cnt: Record<string, number> = {}, wins: Record<string, number> = {};
for (let k = 0; k < n; k++) {
  const traits = shuffle(TRAIT_IDS, rng).slice(0, 5) as TraitId[];
  const defs: RacerDef[] = traits.map((t, i) => ({ ...ROSTER[i], trait: t, isPlayer: false }));
  const sim = new Sim(TRACKS[k % 3], defs, 9000 + k);
  sim.start(); sim.fastForward(240);
  for (const e of sim.results()) { const t = defs.find(d => d.id === e.m)!.trait; sum[t] = (sum[t] ?? 0) + e.p; cnt[t] = (cnt[t] ?? 0) + 1; if (e.p === 1) wins[t] = (wins[t] ?? 0) + 1; }
  sim.free();
}
console.log(TRAIT_IDS.map(t => `${t} avg ${(sum[t] / cnt[t]).toFixed(2)} wins ${wins[t] ?? 0}/${cnt[t]}`).join('\n'));
