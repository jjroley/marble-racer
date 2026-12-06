// Plays a whole season headless and checks the schedule, scoring and championship.
// npx tsx scripts/seasontest.ts
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { defaultSave } from '../src/core/save';
import { ALL_IDS, applyResult, newSeason, nextFixture, seasonResults } from '../src/league/league';
import { makeSim, simulate } from '../src/league/runner';
import { aggregate, headToHead, raceRecords, standings, trackRecords } from '../src/league/stats';
import { TRACKS } from '../src/game/tracks';

await RAPIER.init();
const save = defaultSave();
save.season = newSeason(save);
const s = save.season;
// schedule checks
const meet = new Map<string, number>(), races = new Map<string, number>();
for (const f of s.fixtures) {
  for (const a of f.marbles) { races.set(a, (races.get(a) ?? 0) + 1); for (const b of f.marbles) if (a < b) meet.set(a + b, (meet.get(a + b) ?? 0) + 1); }
}
const pairs = ALL_IDS.length * (ALL_IDS.length - 1) / 2;
console.log(`fixtures=${s.fixtures.length} pairs=${meet.size}/${pairs} meetings all 3: ${[...meet.values()].every(v => v === 3)} races each 18: ${[...races.values()].every(v => v === 18)}`);
const perTrack = (a: string, b: string) => new Set(s.fixtures.filter(f => f.marbles.includes(a) && f.marbles.includes(b)).map(f => f.track)).size;
console.log('each pair once per track:', ALL_IDS.every(a => ALL_IDS.every(b => a === b || perTrack(a, b) === 3)));
const t0 = performance.now();
let fx, stuck = 0, n = 0;
while ((fx = nextFixture(save))) {
  const sim = makeSim(save, fx);
  const res = await simulate(sim);
  if (sim.raceT > 239) stuck++;
  const ev = applyResult(save, fx, res.entries, res.lc);
  sim.free(); n++;
  if (ev.finalsStarted) console.log(`regular season done in ${((performance.now() - t0) / 1000).toFixed(0)}s; finalists: ${s.finalists.join(', ')}`);
  if (ev.champion) console.log(`CHAMPION: ${ev.champion} after ${s.finalFixtures.length} final races; wins ${JSON.stringify(s.finalWins)}`);
}
console.log(`${n} races, forced finishes: ${stuck}, total ${((performance.now() - t0) / 1000).toFixed(0)}s`);
const st = standings(seasonResults(save, 1, 'regular'), ALL_IDS);
console.log('top 8:', st.slice(0, 8).map(r => `${r.id} ${r.pts}pts ${r.w}-${r.p2}-${r.p3} avg${r.avg.toFixed(2)}`).join(' | '));
console.log('bottom 3:', st.slice(-3).map(r => `${r.id} ${r.pts}`).join(' | '));
for (const t of TRACKS) { const tr = trackRecords(save.results, t.id); console.log(`${t.name}: ${tr.races} races, fastest ${tr.fastest?.m} ${tr.fastest?.t}, slowest ${tr.slowest?.m} ${tr.slowest?.t}, avg win ${tr.avgWin.toFixed(1)}`); }
const rr = raceRecords(save.results);
console.log(`closest ${rr.closest?.value.toFixed(3)}s, blowout ${rr.blowout?.value.toFixed(1)}s, most lead changes ${rr.chaos?.value}, best winning comeback from ${(rr.comeback?.value ?? 0) + 1}th`);
const ag = aggregate(save.results);
const traitWins: Record<string, number[]> = {};
const { ROSTER } = await import('../src/league/roster');
for (const m of ROSTER) { const a = ag.get(m.id)!; (traitWins[m.trait] ??= []).push(a.placeSum / a.races); }
console.log('avg place by trait:', Object.entries(traitWins).map(([k, v]) => `${k} ${(v.reduce((x, y) => x + y) / v.length).toFixed(2)}`).join(', '));
console.log('h2h ruby:', [...headToHead(save.results, 'ruby')].slice(0, 4).map(([k, v]) => `${k} ${v.w}-${v.l}`).join(', '));
console.log('archive:', JSON.stringify(save.archive.map(a => ({ n: a.n, champion: a.champion, finalists: a.finalists }))));
console.log('save size KB:', (JSON.stringify(save).length / 1024).toFixed(0));
