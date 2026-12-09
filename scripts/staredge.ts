// One tuned marble against four neutral (3-star) marbles, over many races on all tracks.
// Average finish 3.00 means no edge; lower is better.  npx tsx scripts/staredge.ts "5,3,3,3,3,3" [races]
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { Sim, type RacerDef } from '../src/game/sim';
import { TRACKS } from '../src/game/tracks';
import { physOf, NEUTRAL } from '../src/core/types';
import { ROSTER } from '../src/league/roster';

await RAPIER.init();
const stars = process.argv[2].split(',').map(Number), n = +(process.argv[3] ?? 90);
let sum = 0, wins = 0, top5 = 0;
for (let k = 0; k < n; k++) {
  const lane = k % 5; // the tuned marble rotates through every grid slot
  const defs: RacerDef[] = ROSTER.slice(0, 5).map((m, i) => ({ ...m, isPlayer: false, phys: physOf(i === lane ? stars : NEUTRAL) }));
  const sim = new Sim(TRACKS[k % 3], defs, 30000 + k); sim.start(); sim.fastForward(260);
  const p = sim.results().find(e => e.m === defs[lane].id)!.p;
  sum += p; if (p === 1) wins++; if (p <= 3) top5++;
  sim.free();
}
const avg = sum / n;
console.log(`${stars.join('')}  avg finish ${avg.toFixed(2)}  wins ${wins}/${n} (${Math.round(wins / n * 100)}%)  podiums ${Math.round(top5 / n * 100)}%`);
