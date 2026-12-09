// Checks the schedule rules, then plays a whole season + championship headless.
// npx tsx scripts/seasontest.ts [--schedule-only]
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { defaultSave } from '../src/core/save';
import { ALL_IDS, applyResult, newSeason, nextFixture, seasonResults } from '../src/league/league';
import { makeSim, simulate } from '../src/league/runner';
import { standings, trackRecords } from '../src/league/stats';
import { TRACKS } from '../src/game/tracks';

const save = defaultSave();
let ok = true;
const check = (label: string, v: boolean) => { console.log(`${v ? 'ok  ' : 'FAIL'} ${label}`); ok &&= v; };
for (let trial = 0; trial < 20; trial++) {
  const s = newSeason(save);
  const meets = new Map<string, string[]>(), races = new Map<string, number>();
  for (const f of s.fixtures) for (const a of f.marbles) { races.set(a, (races.get(a) ?? 0) + 1); for (const b of f.marbles) if (a < b) meets.set(a + '|' + b, [...(meets.get(a + '|' + b) ?? []), f.track]); }
  const days = [...new Map(s.fixtures.map(f => [`${f.round}-${f.day}`, f])).values()];
  const perRound = [1, 2, 3].map(r => s.trackOrder.map(t => s.fixtures.filter(f => f.round === r && f.track === t).length));
  const results = {
    count: s.fixtures.length === 90 && meets.size === 300,
    pairsPerTrack: [...meets.values()].every(v => v.length === 3 && new Set(v).size === 3),
    racesEach: [...races.values()].every(v => v === 18),
    oneTrackPerDay: days.every(d => s.fixtures.filter(f => f.round === d.round && f.day === d.day).every(f => f.track === d.track)),
    changesDaily: days.every((d, i) => i === 0 || d.track !== days[i - 1].track),
    balanced: perRound.every(r => r.every(c => c === 10)),
  };
  if (trial === 0) {
    Object.entries(results).forEach(([k, v]) => check(k, v));
    console.log('track by matchday:', days.map(d => d.track[0].toUpperCase()).join(''));
  } else if (!Object.values(results).every(Boolean)) { ok = false; console.log('FAIL on trial', trial, results); }
}
console.log(ok ? 'schedule rules hold across 20 generated seasons' : 'SCHEDULE PROBLEM');
if (!ok) process.exitCode = 1;

if (!process.argv.includes('--schedule-only')) {
  await RAPIER.init();
  save.season = newSeason(save);
  const t0 = performance.now();
  let fx;
  while ((fx = nextFixture(save))) {
    const sim = makeSim(save, fx); const res = await simulate(sim); sim.free();
    const ev = applyResult(save, fx, res.entries, res.lc);
    if (ev.finalsStarted) console.log(`regular season done; finalists: ${save.season.finalists.join(', ')}`);
    if (ev.champion) console.log(`CHAMPION: ${ev.champion}; ${JSON.stringify(save.season.finalWins)}`);
  }
  console.log(`${save.results.length} races in ${((performance.now() - t0) / 1000).toFixed(0)}s, ${save.notices.length} record alerts`);
  console.log('top 5:', standings(seasonResults(save, 1, 'regular'), ALL_IDS).slice(0, 5).map(r => `${r.id} ${r.pts}`).join(' | '));
  for (const t of TRACKS) { const tr = trackRecords(save.results, t.id); console.log(`${t.name}: ${tr.races} races, fastest ${tr.fastest?.m} ${tr.fastest?.t}`); }
}
