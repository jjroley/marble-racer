// A shared league keeps only the schedule and an append-only list of results. Play a season where
// the state is rebuilt from scratch before every race, and check it ends exactly where it should.
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { defaultSave, type RaceResult } from '../src/core/save';
import { ALL_IDS, newSeason, nextFixture } from '../src/league/league';
import { deriveLeague, type SeasonRow } from '../src/league/derive';
import { makeSim, simulate } from '../src/league/runner';

await RAPIER.init();
const save = defaultSave();
const s0 = newSeason(save);
const row: SeasonRow = { n: 1, seed: 12345, trackOrder: s0.trackOrder, fixtures: s0.fixtures };
const results: RaceResult[] = [];
let races = 0, finalsAt = -1;
for (;;) {
  const d = deriveLeague([row], results, ALL_IDS);
  save.season = d.season; save.archive = d.archive; save.results = results;
  // a second phone deriving at the same moment must agree on what is next
  const again = deriveLeague([row], [...results], ALL_IDS);
  const fx = nextFixture(save);
  if (JSON.stringify(nextFixture({ ...save, season: again.season }) ?? null) !== JSON.stringify(fx ?? null)) { console.log('DISAGREE at race', races); process.exitCode = 1; break; }
  if (!fx) break;
  if (fx.phase === 'final' && finalsAt < 0) { finalsAt = races; console.log(`regular season done after ${races}; finalists ${d.season!.finalists.join(', ')}`); }
  const sim = makeSim(save, fx); const r = await simulate(sim); sim.free();
  results.push({ ...fx, season: 1, at: Date.now(), entries: r.entries, lc: r.lc });
  races++;
}
const d = deriveLeague([row], results, ALL_IDS);
console.log(`${races} races; phase ${d.season?.phase}; champion ${d.season?.champion}; wins ${JSON.stringify(d.season?.finalWins)}; archived ${d.archive.length}`);
if (d.season?.phase !== 'done' || d.archive.length !== 1) process.exitCode = 1;
