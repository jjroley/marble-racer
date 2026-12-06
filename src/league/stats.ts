import type { RaceResult, StandingRow } from '../core/save';
import { SCORING } from '../core/save';

const PLACE_KEYS = ['w', 'p2', 'p3', 'p4', 'p5'] as const;

/** Regular-season table. Ties break on wins, then 2nds, then 3rds, then average finish. */
export function standings(results: RaceResult[], ids?: string[]): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  const row = (id: string) => rows.get(id) ?? rows.set(id, { id, pts: 0, races: 0, w: 0, p2: 0, p3: 0, p4: 0, p5: 0, avg: 0 }).get(id)!;
  ids?.forEach(row);
  for (const r of results) for (const e of r.entries) {
    const x = row(e.m);
    x.races++; x.pts += r.phase === 'regular' ? SCORING[e.p - 1] ?? 0 : 0; x.avg += e.p;
    x[PLACE_KEYS[Math.min(e.p, 5) - 1]]++;
  }
  const out = [...rows.values()].map(x => ({ ...x, avg: x.races ? x.avg / x.races : 0 }));
  return out.sort((a, b) => b.pts - a.pts || b.w - a.w || b.p2 - a.p2 || b.p3 - a.p3 || (a.races && b.races ? a.avg - b.avg : b.races - a.races) || a.id.localeCompare(b.id));
}

export interface TrackAgg { races: number; w: number; placeSum: number; best: number; timeSum: number }
export interface Agg {
  id: string; races: number; w: number; p2: number; p3: number; p4: number; p5: number; pts: number;
  placeSum: number; lead: number; top: number; bestGain: number; timeSum: number;
  streak: number; podiumStreak: number; byTrack: Record<string, TrackAgg>;
}

/** Per-marble totals over any set of races (a season, a track, all time). */
export function aggregate(results: RaceResult[]): Map<string, Agg> {
  const m = new Map<string, Agg>();
  const cur = new Map<string, { w: number; pod: number }>();
  for (const r of results) for (const e of r.entries) {
    let a = m.get(e.m);
    if (!a) m.set(e.m, a = { id: e.m, races: 0, w: 0, p2: 0, p3: 0, p4: 0, p5: 0, pts: 0, placeSum: 0, lead: 0, top: 0, bestGain: 0, timeSum: 0, streak: 0, podiumStreak: 0, byTrack: {} });
    a.races++; a.placeSum += e.p; a.lead += e.lead; a.top = Math.max(a.top, e.top); a.timeSum += e.t;
    a.bestGain = Math.max(a.bestGain, e.mid - e.p);
    if (r.phase === 'regular') a.pts += SCORING[e.p - 1] ?? 0;
    if (e.p === 1) a.w++; else if (e.p === 2) a.p2++; else if (e.p === 3) a.p3++; else if (e.p === 4) a.p4++; else a.p5++;
    const t = a.byTrack[r.track] ??= { races: 0, w: 0, placeSum: 0, best: Infinity, timeSum: 0 };
    t.races++; t.placeSum += e.p; t.timeSum += e.t; t.best = Math.min(t.best, e.t); if (e.p === 1) t.w++;
    const c = cur.get(e.m) ?? { w: 0, pod: 0 };
    c.w = e.p === 1 ? c.w + 1 : 0; c.pod = e.p <= 3 ? c.pod + 1 : 0; cur.set(e.m, c);
    a.streak = Math.max(a.streak, c.w); a.podiumStreak = Math.max(a.podiumStreak, c.pod);
  }
  return m;
}

export interface TimeRec { m: string; t: number; season: number; id: number; round: number; phase: RaceResult['phase'] }
export interface TrackRecords { races: number; fastest: TimeRec | null; slowest: TimeRec | null; avgWin: number; top: TimeRec[] }

export function trackRecords(results: RaceResult[], track: string): TrackRecords {
  const rs = results.filter(r => r.track === track);
  const all: TimeRec[] = rs.flatMap(r => r.entries.map(e => ({ m: e.m, t: e.t, season: r.season, id: r.id, round: r.round, phase: r.phase })));
  all.sort((a, b) => a.t - b.t);
  return {
    races: rs.length,
    fastest: all[0] ?? null,
    slowest: all.at(-1) ?? null,
    avgWin: rs.length ? rs.reduce((s, r) => s + r.entries[0].t, 0) / rs.length : 0,
    top: all.slice(0, 5),
  };
}

export interface RaceRec { r: RaceResult; value: number }
/** Single-race records: photo finishes, blowouts, chaos. */
export function raceRecords(results: RaceResult[]) {
  const gap = (r: RaceResult) => (r.entries[1]?.t ?? r.entries[0].t) - r.entries[0].t;
  const best = (f: (r: RaceResult) => number, dir: 1 | -1): RaceRec | null => {
    let out: RaceRec | null = null;
    for (const r of results) { const v = f(r); if (!out || (v - out.value) * dir > 0) out = { r, value: v }; }
    return out;
  };
  return {
    closest: best(gap, -1),
    blowout: best(gap, 1),
    chaos: best(r => r.lc, 1),
    comeback: best(r => r.entries[0].mid - 1, 1),
  };
}

/** Wins and losses against each opponent: a "win" is finishing ahead of them in the same race. */
export function headToHead(results: RaceResult[], id: string): Map<string, { w: number; l: number }> {
  const out = new Map<string, { w: number; l: number }>();
  for (const r of results) {
    const me = r.entries.find(e => e.m === id); if (!me) continue;
    for (const e of r.entries) {
      if (e.m === id) continue;
      const h = out.get(e.m) ?? { w: 0, l: 0 };
      if (me.p < e.p) h.w++; else h.l++;
      out.set(e.m, h);
    }
  }
  return out;
}

export function form(results: RaceResult[], id: string, n = 10): { r: RaceResult; p: number }[] {
  const out: { r: RaceResult; p: number }[] = [];
  for (let i = results.length - 1; i >= 0 && out.length < n; i--) {
    const e = results[i].entries.find(x => x.m === id);
    if (e) out.push({ r: results[i], p: e.p });
  }
  return out;
}

export const fmtSec = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
export const pct = (a: number, b: number) => (b ? Math.round(a / b * 100) : 0);
