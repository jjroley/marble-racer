import { cleanStats, legacyPhys, physOf, type Marble, type StatLine } from '../core/types';
import type { Fixture, RaceResult, SaveData } from '../core/save';
import { Sim, type RacerDef, type RaceEntry } from '../game/sim';
import { trackById } from '../game/tracks';
import { LEGACY_TRAIT, PLAYER_ID, ROSTER } from './roster';

/** Current star stats for a marble: the player's own, a user-tuned rival, or the rival's defaults. */
export function statsOf(save: SaveData, id: string): StatLine {
  const shared = save.league?.marbles[id];
  if (shared) return cleanStats(shared.stats);
  if (id === PLAYER_ID) return cleanStats(save.player.stats);
  return cleanStats(save.tuning[id] ?? ROSTER.find(m => m.id === id)?.stats);
}

export function marbleOf(save: SaveData, id: string): Marble {
  const shared = save.league?.marbles[id];
  if (shared) return { ...shared, stats: cleanStats(shared.stats) };
  if (id === PLAYER_ID) return { ...save.player, id, nickname: 'Your marble', hometown: 'Your garage', bio: 'Built, named and painted by you.', stats: statsOf(save, id) };
  const m = ROSTER.find(x => x.id === id);
  if (!m) return { id, name: id, nickname: '', hometown: '', bio: '', color: '#888888', accent: '#ffffff', pattern: 'swirl', stats: statsOf(save, id) };
  return { ...m, stats: statsOf(save, id) };
}

/**
 * Racers for a fixture, in grid order. For a past race, pass its result so it replays with the
 * physics it actually ran with: its stored stars, or the old racing styles for races from before stars.
 */
export function defsFor(save: SaveData, fx: Fixture, past?: RaceResult): RacerDef[] {
  return fx.marbles.map(id => {
    const m = marbleOf(save, id);
    const phys = !past ? physOf(m.stats)
      : past.ph?.[id] ? physOf(cleanStats(past.ph[id]))
      : legacyPhys(id === PLAYER_ID ? past.pt : LEGACY_TRAIT[id]);
    return { id, name: m.name, nickname: m.nickname, color: m.color, accent: m.accent, pattern: m.pattern, isPlayer: id === PLAYER_ID, phys };
  });
}

export function makeSim(save: SaveData, fx: Fixture, past?: RaceResult) {
  return new Sim(trackById(fx.track), defsFor(save, fx, past), fx.seed);
}

/** Run a race to the end without drawing it, yielding to the UI so the page stays responsive. */
export async function simulate(sim: Sim, onProgress?: (f: number) => void): Promise<{ entries: RaceEntry[]; lc: number }> {
  const done = () => sim.state === 'done';
  if (sim.state === 'ready') sim.start();
  let t0 = performance.now();
  while (!done()) {
    for (let i = 0; i < 60 && !done(); i++) sim.step();
    if (performance.now() - t0 > 24) {
      const lead = sim.ranking.find(r => !r.fin);
      onProgress?.(sim.order.length / 5 * 0.15 + (lead ? Math.min(1, lead.s / sim.end) : 1) * 0.85);
      await new Promise(r => setTimeout(r, 0));
      t0 = performance.now();
    }
  }
  return { entries: sim.results(), lc: sim.leadChanges };
}
