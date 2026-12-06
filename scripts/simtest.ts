// Headless race runner: npx tsx scripts/simtest.ts [races]
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { Sim, type RacerDef } from '../src/game/sim';
import { SUNSET_SPEEDWAY } from '../src/game/tracks';

const defs: RacerDef[] = ['Ruby', 'Cobalt', 'Lime', 'Amber', 'Onyx'].map((name, i) => ({ name, color: '#fff', accent: '#000', pattern: 'swirl', isPlayer: i === 0 }));
await RAPIER.init();
const n = +(process.argv[2] ?? 5);
let failed = 0;
for (let k = 0; k < n; k++) {
  const seed = 1000 + k, t0 = performance.now();
  const sim = new Sim(SUNSET_SPEEDWAY, defs, seed);
  let leads = 0, lead: unknown = null, vmax = 0;
  sim.start();
  while (sim.state !== 'done' && sim.t < 200) {
    sim.step();
    const r0 = sim.ranking[0];
    if (sim.state === 'racing' && lead && r0 !== lead && sim.raceT > 2) leads++;
    lead = r0;
    for (const r of sim.racers) { const v = r.body.linvel(); vmax = Math.max(vmax, Math.hypot(v.x, v.y, v.z)); }
  }
  const o = sim.order.map(r => `${r.name}:${r.time.toFixed(1)}`).join(' ');
  const stuck = sim.racers.filter(r => !r.fin).map(r => `${r.name}@${r.s.toFixed(1)}`).join(' ');
  console.log(`seed ${seed} ${sim.state} ${(performance.now() - t0).toFixed(0)}ms len=${sim.end.toFixed(0)} | ${o} ${stuck ? '| STUCK ' + stuck : ''} | leads=${leads} respawn=${sim.stats.respawns} unjam=${sim.stats.unjams} vmax=${vmax.toFixed(1)}`);
  if (sim.state !== 'done') failed++;
  sim.free();
}
if (failed) { console.error(`${failed} race(s) did not finish`); process.exitCode = 1; }
