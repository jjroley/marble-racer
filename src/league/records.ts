import type { RaceResult, SaveData } from '../core/save';
import { SCORING } from '../core/save';
import { trackById } from '../game/tracks';
import { PLAYER_ID } from './roster';
import { marbleOf } from './runner';

export type NoticeKind = 'track' | 'speed' | 'closest' | 'blowout' | 'chaos' | 'streak' | 'season-pts' | 'season-wins' | 'pb';
export interface Notice { id: number; at: number; season: number; race: number; kind: NoticeKind; title: string; body: string; read: boolean }

export const NOTICE_LABEL: Record<NoticeKind, string> = {
  track: 'Track record', speed: 'Speed record', closest: 'Photo finish', blowout: 'Blowout', chaos: 'Chaos record',
  streak: 'Win streak record', 'season-pts': 'Season points record', 'season-wins': 'Season wins record', pb: 'Your personal best',
};

const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const gap = (r: RaceResult) => (r.entries[1]?.t ?? r.entries[0].t) - r.entries[0].t;

/** Each marble's best time on a track before this race, and the improvement if it beat it. */
export function personalBests(prev: RaceResult[], r: RaceResult) {
  const out: { m: string; t: number; prev: number }[] = [];
  for (const e of r.entries) {
    let best = Infinity;
    for (const x of prev) if (x.track === r.track) for (const y of x.entries) if (y.m === e.m && y.t < best) best = y.t;
    if (isFinite(best) && e.t < best) out.push({ m: e.m, t: e.t, prev: best });
  }
  return out;
}

/** Compare a finished race against everything before it. Only beats of existing records count. */
export function detectRecords(save: SaveData, prev: RaceResult[], r: RaceResult): Omit<Notice, 'id' | 'read'>[] {
  const out: Omit<Notice, 'id' | 'read'>[] = [];
  const name = (id: string) => marbleOf(save, id).name;
  const base = { at: Date.now(), season: r.season, race: r.id };
  const track = trackById(r.track).name;
  const any = prev.length >= 20; // league-wide records need some history first
  const trackRaces = prev.filter(x => x.track === r.track).length;

  // fastest time on this track
  let tBest = Infinity, tWho = '';
  for (const x of prev) if (x.track === r.track) for (const e of x.entries) if (e.t < tBest) { tBest = e.t; tWho = e.m; }
  const win = r.entries[0];
  if (trackRaces >= 8 && win.t < tBest) out.push({ ...base, kind: 'track', title: `${name(win.m)} sets the ${track} record`, body: `${fmt(win.t)}, ${(tBest - win.t).toFixed(2)}s faster than ${name(tWho)}'s ${fmt(tBest)}.` });

  if (any) {
    // top speed
    let vBest = 0; for (const x of prev) for (const e of x.entries) vBest = Math.max(vBest, e.top);
    const fast = r.entries.reduce((a, b) => (b.top > a.top ? b : a));
    if (fast.top > vBest + 0.05) out.push({ ...base, kind: 'speed', title: `${name(fast.m)} hits a record top speed`, body: `${fast.top.toFixed(1)} m/s on ${track}, beating ${vBest.toFixed(1)} m/s.` });
    // closest finish / biggest blowout
    const g = gap(r);
    const gaps = prev.map(gap);
    const gMin = Math.min(...gaps), gMax = Math.max(...gaps);
    if (g < gMin) out.push({ ...base, kind: 'closest', title: `Closest finish ever`, body: `${name(win.m)} edged ${name(r.entries[1].m)} by ${g.toFixed(3)}s on ${track} (old record ${gMin.toFixed(3)}s).` });
    if (g > gMax) out.push({ ...base, kind: 'blowout', title: `Biggest winning margin ever`, body: `${name(win.m)} won by ${g.toFixed(2)}s on ${track} (old record ${gMax.toFixed(2)}s).` });
    // lead changes
    const lcMax = Math.max(...prev.map(x => x.lc));
    if (r.lc > lcMax) out.push({ ...base, kind: 'chaos', title: `Most lead changes in a race`, body: `${r.lc} lead changes on ${track}, beating ${lcMax}. ${name(win.m)} survived it.` });
    // league win streak
    const streakOf = (list: RaceResult[], id: string) => { let s = 0; for (let i = list.length - 1; i >= 0; i--) { const e = list[i].entries.find(x => x.m === id); if (!e) continue; if (e.p === 1) s++; else break; } return s; };
    let sMax = 0;
    const run = new Map<string, number>();
    for (const x of prev) for (const e of x.entries) { const s = e.p === 1 ? (run.get(e.m) ?? 0) + 1 : 0; run.set(e.m, s); sMax = Math.max(sMax, s); }
    const cur = streakOf([...prev, r], win.m);
    if (sMax >= 2 && cur > sMax) out.push({ ...base, kind: 'streak', title: `${name(win.m)}: ${cur} wins in a row`, body: `A new league record for consecutive wins (old record ${sMax}).` });
  }

  // single-season points and wins, against finished seasons
  if (r.phase === 'regular' && save.archive.length) {
    const ptsMax = Math.max(...save.archive.map(a => a.standings[0]?.pts ?? 0));
    const winsMax = Math.max(...save.archive.flatMap(a => a.standings.map(s => s.w)));
    const season = prev.filter(x => x.season === r.season && x.phase === 'regular');
    for (const e of r.entries) {
      let pts = 0, w = 0;
      for (const x of season) { const y = x.entries.find(z => z.m === e.m); if (y) { pts += SCORING[y.p - 1] ?? 0; if (y.p === 1) w++; } }
      const pts2 = pts + (SCORING[e.p - 1] ?? 0), w2 = w + (e.p === 1 ? 1 : 0);
      if (pts <= ptsMax && pts2 > ptsMax) out.push({ ...base, kind: 'season-pts', title: `${name(e.m)} breaks the season points record`, body: `${pts2} points in Season ${r.season}, passing the old record of ${ptsMax}.` });
      if (w <= winsMax && w2 > winsMax) out.push({ ...base, kind: 'season-wins', title: `${name(e.m)} breaks the season wins record`, body: `${w2} wins in Season ${r.season}, passing the old record of ${winsMax}.` });
    }
  }

  // the player's own marble
  const pb = personalBests(prev, r).find(x => x.m === PLAYER_ID);
  if (pb && !out.some(n => n.kind === 'track' && win.m === PLAYER_ID)) out.push({ ...base, kind: 'pb', title: `New personal best on ${track}`, body: `${name(PLAYER_ID)} ran ${fmt(pb.t)}, ${(pb.prev - pb.t).toFixed(2)}s faster than before.` });
  return out;
}
