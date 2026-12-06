import type { Marble, TraitId } from '../core/types';
import type { Fixture, SaveData } from '../core/save';
import { Sim, type RacerDef, type RaceEntry } from '../game/sim';
import { trackById } from '../game/tracks';
import { PLAYER_ID, ROSTER } from './roster';

export const MAX_RACE_SECONDS = 240;

export function marbleOf(save: SaveData, id: string): Marble {
  if (id === PLAYER_ID) return { ...save.player, id, nickname: 'Your marble', hometown: 'Your garage', bio: 'Built, named and painted by you.' };
  return ROSTER.find(m => m.id === id) ?? { id, name: id, nickname: '', hometown: '', bio: '', color: '#888888', accent: '#ffffff', pattern: 'swirl', trait: 'balanced' };
}

/** Racers for a fixture, in grid order. Pass the trait recorded with a past race to replay it exactly. */
export function defsFor(save: SaveData, fx: Fixture, playerTrait?: TraitId): RacerDef[] {
  return fx.marbles.map(id => {
    const m = marbleOf(save, id);
    return { ...m, trait: id === PLAYER_ID && playerTrait ? playerTrait : m.trait, isPlayer: id === PLAYER_ID };
  });
}

export function makeSim(save: SaveData, fx: Fixture, playerTrait?: TraitId) {
  return new Sim(trackById(fx.track), defsFor(save, fx, playerTrait), fx.seed);
}

/** Run a race to the end without drawing it, yielding to the UI so the page stays responsive. */
export async function simulate(sim: Sim, onProgress?: (f: number) => void): Promise<{ entries: RaceEntry[]; lc: number }> {
  const done = () => sim.state === 'done';
  if (sim.state === 'ready') sim.start();
  let t0 = performance.now();
  while (!done()) {
    for (let i = 0; i < 60 && !done(); i++) sim.step();
    if (sim.raceT > MAX_RACE_SECONDS) sim.forceFinish();
    if (performance.now() - t0 > 24) {
      const lead = sim.ranking.find(r => !r.fin);
      onProgress?.(sim.order.length / 5 * 0.15 + (lead ? Math.min(1, lead.s / sim.end) : 1) * 0.85);
      await new Promise(r => setTimeout(r, 0));
      t0 = performance.now();
    }
  }
  return { entries: sim.results(), lc: sim.leadChanges };
}
