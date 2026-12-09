import type { Fixture, RaceResult, SaveData, SeasonState, StandingRow } from '../core/save';
import { ENGINE, FINAL_WINS_NEEDED } from '../core/save';
import type { RaceEntry } from '../game/sim';
import { TRACKS } from '../game/tracks';
import { makeRng, newSeed, shuffle } from '../core/rng';
import { PLAYER_ID, ROSTER } from './roster';
import { statsOf } from './runner';
import { standings } from './stats';
import { detectRecords, personalBests, type Notice } from './records';

export const ALL_IDS = [PLAYER_ID, ...ROSTER.map(m => m.id)];
/** The 25 marbles in play: the solo roster, or a shared league's members plus computer marbles. */
export const idsOf = (save: SaveData) => save.league?.ids ?? ALL_IDS;
export const RACES_PER_ROUND = 30, ROUNDS = 3;

/**
 * The 25 marbles are the points of the affine plane over Z5. Its 30 lines hold 5 points each,
 * every pair of points shares exactly one line, and the lines split into 6 parallel classes that
 * each cover all 25 points once. So one round = 30 races in which every pair meets exactly once,
 * grouped into 6 matchdays where every marble races exactly once.
 */
export function affineRound(ids: string[]): string[][][] {
  const pt = (x: number, y: number) => ids[x * 5 + y];
  const days: string[][][] = [];
  for (let m = 0; m < 5; m++) days.push([0, 1, 2, 3, 4].map(b => [0, 1, 2, 3, 4].map(x => pt(x, (m * x + b) % 5))));
  days.push([0, 1, 2, 3, 4].map(c => [0, 1, 2, 3, 4].map(y => pt(c, y))));
  return days;
}

/**
 * A season is 18 matchdays of 5 races. The groups of five come from the affine plane, so across the
 * 6 matchdays of a round every pair of marbles meets exactly once. Each matchday is held on one track,
 * and each group's three meetings (one per round) land on three different tracks, so every pair meets
 * once on each track. Each season uses 3 of the tracks, rotating through all of them. Tracks rotate from matchday to matchday instead of a whole round on one track.
 */
export function newSeason(save: SaveData): SeasonState {
  const n = (save.archive.at(-1)?.n ?? save.season?.n ?? 0) + 1;
  const rng = makeRng(newSeed());
  // 3 of the tracks per season, rotating so each track sits out in turn and every track gets equal time
  const trackOrder = shuffle([0, 1, 2].map(i => TRACKS[((n - 1) * 3 + i) % TRACKS.length].id), rng);
  const classes = affineRound(shuffle(idsOf(save), rng)); // 6 parallel classes x 5 groups
  const fixtures: Fixture[] = [];
  let lastTrack = '';
  for (let r = 0; r < ROUNDS; r++) {
    // class c races on track (c + r) mod 3 this round; order the days so the track changes every day
    const byTrack = [0, 1, 2].map(t => shuffle(classes.map((_, c) => c).filter(c => (c + r) % 3 === t), rng));
    let tOrder = shuffle([0, 1, 2], rng);
    if (trackOrder[tOrder[0]] === lastTrack) tOrder = [tOrder[1], tOrder[0], tOrder[2]];
    const days = [0, 1].flatMap(k => tOrder.map(t => byTrack[t][k]));
    days.forEach((c, d) => {
      const track = trackOrder[(c + r) % 3];
      lastTrack = track;
      shuffle(classes[c], rng).forEach((group, k) => {
        fixtures.push({ id: fixtures.length + 1, phase: 'regular', round: r + 1, day: d + 1, slot: k + 1, track, seed: Math.floor(rng() * 2 ** 32), marbles: shuffle(group, rng) });
      });
    });
  }
  return { n, phase: 'regular', trackOrder, fixtures, next: 0, finalists: [], finalFixtures: [], finalWins: {}, champion: null };
}

/** The race that is up next, creating the next championship race when needed. */
export function nextFixture(save: SaveData): Fixture | null {
  const s = save.season;
  if (!s || s.phase === 'done') return null;
  if (s.phase === 'regular') return s.fixtures[s.next] ?? null;
  const k = s.finalFixtures.length;
  const last = s.finalFixtures.at(-1);
  if (last && !save.results.some(r => r.season === s.n && r.phase === 'final' && r.id === last.id)) return last;
  const f: Fixture = { id: RACES_PER_ROUND * ROUNDS + k + 1, phase: 'final', round: k + 1, day: 0, slot: 0, track: s.trackOrder[k % s.trackOrder.length], seed: newSeed(), marbles: shuffle(s.finalists, makeRng(newSeed())) };
  s.finalFixtures.push(f);
  return f;
}

/** Record a finished race and move the season forward. Returns what changed. */
export interface ApplyOutcome { finalsStarted?: boolean; champion?: string; notices: Notice[]; pbs: { m: string; t: number; prev: number }[] }

export function applyResult(save: SaveData, fx: Fixture, entries: RaceEntry[], lc: number): ApplyOutcome {
  const s = save.season!;
  const res = { ...fx, season: s.n, at: Date.now(), entries, lc, eng: ENGINE, ph: Object.fromEntries(fx.marbles.map(id => [id, statsOf(save, id)])) };
  const notices = detectRecords(save, save.results, res).map(n => ({ ...n, id: ++save.noticeSeq, read: false }));
  const pbs = personalBests(save.results, res);
  save.notices.push(...notices);
  if (save.notices.length > 300) save.notices.splice(0, save.notices.length - 300);
  save.results.push(res);
  const out = (x: { finalsStarted?: boolean; champion?: string }): ApplyOutcome => ({ ...x, notices, pbs });
  if (fx.phase === 'regular') {
    s.next++;
    if (s.next >= s.fixtures.length) {
      s.phase = 'final';
      s.finalists = standings(seasonResults(save, s.n, 'regular')).slice(0, 5).map(r => r.id);
      s.finalWins = Object.fromEntries(s.finalists.map(id => [id, 0]));
      return out({ finalsStarted: true });
    }
    return out({});
  }
  const w = entries[0].m;
  s.finalWins[w] = (s.finalWins[w] ?? 0) + 1;
  if (s.finalWins[w] >= FINAL_WINS_NEEDED) {
    s.phase = 'done'; s.champion = w;
    save.archive.push({ n: s.n, champion: w, finalists: s.finalists, finalWins: { ...s.finalWins }, standings: standings(seasonResults(save, s.n, 'regular')), finishedAt: Date.now() });
    return out({ champion: w });
  }
  return out({});
}

export function seasonResults(save: SaveData, n: number, phase?: 'regular' | 'final'): RaceResult[] {
  return save.results.filter(r => r.season === n && (!phase || r.phase === phase));
}

/** Where the season stands, for headers. */
export function progressLabel(save: SaveData): string {
  const s = save.season;
  if (!s) return '';
  if (s.phase === 'done') return `Season ${s.n} complete`;
  if (s.phase === 'final') return `Season ${s.n} · Championship · race ${s.finalFixtures.length || 1}`;
  const f = s.fixtures[s.next];
  return `Season ${s.n} · Round ${f.round} · Matchday ${f.day} · Race ${f.slot} of 5`;
}

/** Index of the next regular-season race that includes this marble, or -1. */
export function nextRaceFor(save: SaveData, id: string): number {
  const s = save.season;
  if (!s || s.phase !== 'regular') return -1;
  for (let i = s.next; i < s.fixtures.length; i++) if (s.fixtures[i].marbles.includes(id)) return i;
  return -1;
}

/**
 * Regular-season results as they stood when this race's matchday began. Other races on the same
 * matchday are left out, so every race that day is measured against the same table.
 */
export function matchdayBase(save: SaveData, season: number, fx: Pick<Fixture, 'phase' | 'round' | 'day'>): RaceResult[] {
  return save.results.filter(r => r.season === season && r.phase === 'regular' &&
    (fx.phase === 'final' || r.round < fx.round || (r.round === fx.round && r.day < fx.day)));
}

/** Standings at the start of the matchday, optionally with one race added on top. */
export function standingsAt(save: SaveData, season: number, fx: Pick<Fixture, 'phase' | 'round' | 'day'>, plus?: RaceResult): StandingRow[] {
  const base = matchdayBase(save, season, fx);
  return standings(plus && plus.phase === 'regular' ? [...base, plus] : base, idsOf(save));
}
export const ranksOf = (rows: StandingRow[]) => new Map(rows.map((r, i) => [r.id, i + 1]));
