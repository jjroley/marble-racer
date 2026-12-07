import type { RaceResult, SaveData } from '../core/save';
import { defaultSave } from '../core/save';
import type { Marble } from '../core/types';
import { cleanStats } from '../core/types';
import { deriveLeague } from '../league/derive';
import { detectRecords, type Notice } from '../league/records';
import { PLAYER_ID, ROSTER } from '../league/roster';
import type { LeagueData } from './backend';

/** Swap two ids everywhere in a value (strings and object keys), e.g. your marble id <-> 'you'. */
export function swapIds<T>(v: T, a: string, b: string): T {
  const f = (x: unknown): unknown => {
    if (typeof x === 'string') return x === a ? b : x === b ? a : x;
    if (Array.isArray(x)) return x.map(f);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k === a ? b : k === b ? a : k, f(y)]));
    return x;
  };
  return f(v) as T;
}

/** Who races next season: members in join order (up to 25), then computer marbles to fill the field. */
export function nextRoster(data: LeagueData): string[] {
  const humans = data.members.map(m => m.marbleId).slice(0, 25);
  return [...humans, ...ROSTER.map(m => m.id).slice(0, 25 - humans.length)];
}

export interface SharedView { vm: SaveData; myId: string; data: LeagueData; noticeCount: number }

/**
 * Turn server rows into the same SaveData shape the solo game uses, with your marble renamed to
 * 'you', so every existing screen (hub, standings, stats, history, profiles) works unchanged.
 */
export function buildView(raw: LeagueData, myUid: string, settings: SaveData['settings']): SharedView {
  const me = raw.members.find(m => m.userId === myUid);
  if (!me) throw new Error('You are not in this league');
  const myId = me.marbleId;
  const data = swapIds(raw, myId, PLAYER_ID);
  const names = new Map(data.members.map(m => [m.marbleId, m.displayName]));
  const marbles: Record<string, Marble> = {};
  for (const m of ROSTER) marbles[m.id] = m;
  for (const m of data.marbles) {
    const owner = names.get(m.marbleId) ?? 'a former member';
    marbles[m.marbleId] = { id: m.marbleId, name: m.name, color: m.color, accent: m.accent, pattern: m.pattern, stats: cleanStats(m.stats),
      nickname: m.marbleId === PLAYER_ID ? 'Your marble' : `${owner}'s marble`, hometown: m.marbleId === PLAYER_ID ? 'Your garage' : `${owner}'s garage`,
      bio: m.marbleId === PLAYER_ID ? 'Built, named and painted by you.' : `Built, named and tuned by ${owner}.`,
      owner: m.marbleId === PLAYER_ID ? undefined : owner };
  }
  const results = [...data.results].sort((a, b) => a.at - b.at);
  const latest = data.seasons.at(-1);
  const { season, archive } = deriveLeague(data.seasons, results, latest?.ids ?? nextRoster(data));
  const ids = season && season.phase !== 'done' ? latest!.ids : nextRoster(data);
  const mine = marbles[PLAYER_ID];
  const vm: SaveData = {
    ...defaultSave(),
    player: { name: mine.name, color: mine.color, accent: mine.accent, pattern: mine.pattern, stats: mine.stats },
    season, results, archive, settings,
    league: { ids, marbles },
  };
  // alerts are worked out from the shared results, the same way solo play records them
  const notices: Notice[] = [];
  for (let i = 0; i < results.length; i++) {
    const before = { ...vm, archive: archive.filter(a => a.finishedAt < results[i].at) };
    for (const n of detectRecords(before, results.slice(0, i), results[i])) notices.push({ ...n, at: results[i].at, id: notices.length + 1, read: false });
  }
  vm.notices = notices;
  vm.noticeSeq = notices.length;
  return { vm, myId, data, noticeCount: notices.length };
}

/** A result or fixture as the server stores it: 'you' turned back into your real marble id. */
export const toServer = <T>(v: T, myId: string): T => swapIds(v, PLAYER_ID, myId);
export type { RaceResult };
