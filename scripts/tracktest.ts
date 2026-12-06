// Checks every track: layout never runs into itself, and every marble can finish.
// npx tsx scripts/tracktest.ts [racesPerTrack]
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { Sim, type RacerDef } from '../src/game/sim';
import { TRACKS } from '../src/game/tracks';
import { TrackPath } from '../src/game/path';
import { ROSTER } from '../src/league/roster';

await RAPIER.init();
const n = +(process.argv[2] ?? 3);
const only = process.argv[3];
let failed = 0;
for (const spec of TRACKS.filter(t => !only || t.id === only)) {
  const T = new TrackPath(spec.sections, spec.startWidth), S = T.samples, clashes: string[] = [];
  for (let i = 0; i < S.length; i += 2) for (let j = i + 30; j < S.length; j += 2) {
    const a = S[i], b = S[j];
    if (Math.abs(a.p.y - b.p.y) < 2.6 && Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) < (a.w + b.w) / 2 + 0.6) clashes.push(`${a.s.toFixed(0)}~${b.s.toFixed(0)}`);
  }
  console.log(`\n${spec.name}: ${T.length.toFixed(0)} m, drop ${(S[0].p.y - S.at(-1)!.p.y).toFixed(0)} m, ${spec.obstacles.length} obstacles, overlaps: ${clashes.length ? clashes.slice(0, 8).join(' ') : 'none'}`);
  if (clashes.length) failed++;
  for (let k = 0; k < n; k++) {
    const defs: RacerDef[] = ROSTER.slice((k * 5) % 20, (k * 5) % 20 + 5).map(m => ({ ...m, isPlayer: false }));
    const sim = new Sim(spec, defs, 500 + k), t0 = performance.now();
    sim.start(); sim.fastForward(220);
    const res = sim.results().map(e => `${e.m}:${e.t.toFixed(1)}`).join(' ');
    const stuck = sim.racers.filter(r => !r.fin).map(r => `${r.name}@${r.s.toFixed(1)}`).join(' ');
    console.log(`  seed ${500 + k} ${sim.state} ${(performance.now() - t0).toFixed(0)}ms | ${res}${stuck ? ' | STUCK ' + stuck : ''} | leads=${sim.leadChanges} respawn=${sim.stats.respawns} unjam=${sim.stats.unjams}`);
    if (sim.state !== 'done') failed++;
    sim.free();
  }
}
if (failed) { console.error(`\n${failed} problem(s)`); process.exitCode = 1; }
