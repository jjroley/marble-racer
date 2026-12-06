import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { Sim, type RacerDef } from '../src/game/sim';
import { SUNSET_SPEEDWAY } from '../src/game/tracks';
const defs: RacerDef[] = ['Ruby', 'Cobalt', 'Lime', 'Amber', 'Onyx'].map((name, i) => ({ name, color: '#fff', accent: '#000', pattern: 'swirl', isPlayer: i === 0 }));
await RAPIER.init();
const run = (seed: number) => { const s = new Sim(SUNSET_SPEEDWAY, defs, seed); s.start(); s.fastForward(200); const out = s.order.map(r => `${r.name}:${r.time.toFixed(4)}`).join(' '); s.free(); return out; };
const a = run(42), b = run(42), c = run(43);
console.log(a); console.log(b); console.log('identical:', a === b, '| different seed differs:', a !== c);
