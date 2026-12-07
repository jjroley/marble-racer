import type { Fixture, RaceResult, SeasonArchive, SeasonState } from '../core/save';
import { FINAL_WINS_NEEDED } from '../core/save';
import { makeRng, shuffle } from '../core/rng';
import { RACES_PER_ROUND, ROUNDS } from './league';
import { standings } from './stats';

/** A season as stored on the server: only its schedule. Everything else is worked out from results. */
export interface SeasonRow { n: number; seed: number; trackOrder: string[]; fixtures: Fixture[]; ids?: string[] }

/** Championship races are seeded from the season, so every phone creates the same next final. */
function finalFixture(row: SeasonRow, k: number, finalists: string[]): Fixture {
  const rng = makeRng((row.seed ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0);
  return { id: RACES_PER_ROUND * ROUNDS + k + 1, phase: 'final', round: k + 1, day: 0, slot: 0, track: row.trackOrder[k % row.trackOrder.length], seed: Math.floor(rng() * 2 ** 32), marbles: shuffle(finalists, rng) };
}

/**
 * Rebuild league state from the append-only list of results. Nothing here is stored or mutated,
 * so any number of phones reading the same results always agree on what happens next.
 */
export function deriveLeague(rows: SeasonRow[], results: RaceResult[], ids: string[]): { season: SeasonState | null; archive: SeasonArchive[] } {
  const archive: SeasonArchive[] = [];
  let season: SeasonState | null = null;
  for (const row of [...rows].sort((a, b) => a.n - b.n)) {
    const mine = results.filter(r => r.season === row.n);
    const played = new Set(mine.filter(r => r.phase === 'regular').map(r => r.id));
    const next = row.fixtures.findIndex(f => !played.has(f.id));
    const s: SeasonState = { n: row.n, phase: 'regular', trackOrder: row.trackOrder, fixtures: row.fixtures, next: next < 0 ? row.fixtures.length : next, finalists: [], finalFixtures: [], finalWins: {}, champion: null };
    if (next < 0) {
      const table = standings(mine.filter(r => r.phase === 'regular'), row.ids ?? ids);
      s.phase = 'final';
      s.finalists = table.slice(0, 5).map(r => r.id);
      s.finalWins = Object.fromEntries(s.finalists.map(id => [id, 0]));
      const finals = mine.filter(r => r.phase === 'final').sort((a, b) => a.round - b.round);
      for (const r of finals) {
        s.finalFixtures.push(r);
        const w = r.entries[0].m;
        s.finalWins[w] = (s.finalWins[w] ?? 0) + 1;
        if (s.finalWins[w] >= FINAL_WINS_NEEDED) { s.champion = w; s.phase = 'done'; break; }
      }
      if (s.champion) {
        archive.push({ n: row.n, champion: s.champion, finalists: s.finalists, finalWins: { ...s.finalWins }, standings: table, finishedAt: finals.at(-1)!.at });
      } else {
        s.finalFixtures.push(finalFixture(row, finals.length, s.finalists));
      }
    }
    season = s;
  }
  return { season, archive };
}
