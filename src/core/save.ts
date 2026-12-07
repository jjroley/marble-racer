import type { Look, Marble, Pattern, StatLine, TraitId } from './types';
import { cleanStats, STARS_FROM_TRAIT } from './types';
import type { RaceEntry } from '../game/sim';
import { DEFAULT_LOOK } from '../game/marbles';
import type { Notice } from '../league/records';

/** The player's customizable marble. */
export interface PlayerMarble extends Look { stats: StatLine }

/** A race on the calendar. Marbles are listed in grid order. */
export interface Fixture {
  id: number;
  phase: 'regular' | 'final';
  round: number; // 1-3 in the regular season; final race number in the championship
  day: number;   // matchday within the round (1-6); 0 in the championship
  slot: number;  // race within the matchday (1-5)
  track: string;
  seed: number;
  marbles: string[];
}

/** A finished race. Everything needed to rebuild every stat, and to replay the race exactly. */
export interface RaceResult extends Fixture {
  season: number;
  at: number;
  entries: RaceEntry[];
  lc: number;          // lead changes
  ph?: Record<string, StatLine>; // every racer's stars at the time, for exact replays
  pt?: TraitId;        // older races: the player's racing style at the time
  eng?: number;        // replay engine version; races without it were recorded before replays were fixed
}

export interface SeasonState {
  n: number;
  phase: 'regular' | 'final' | 'done';
  trackOrder: string[];
  fixtures: Fixture[];
  next: number;
  finalists: string[];
  finalFixtures: Fixture[];
  finalWins: Record<string, number>;
  champion: string | null;
}

export interface StandingRow { id: string; pts: number; races: number; w: number; p2: number; p3: number; p4: number; p5: number; avg: number }
export interface SeasonArchive {
  n: number;
  champion: string;
  finalists: string[];
  finalWins: Record<string, number>;
  standings: StandingRow[];
  finishedAt: number;
}

export interface SaveData {
  v: 2;
  player: PlayerMarble;
  season: SeasonState | null;
  results: RaceResult[];
  archive: SeasonArchive[];
  notices: Notice[];
  noticeSeq: number;
  /** Star stats the user has set for rival marbles (the player's own live on `player`). */
  tuning: Record<string, StatLine>;
  settings: { view: 'chase' | 'top' };
  /** Shared leagues only (never stored locally): the league's 25 marbles, with yours as 'you'. */
  league?: { ids: string[]; marbles: Record<string, Marble> };
}

export const SCORING = [5, 3, 1, 0, 0];
/** Bump when a change would make stored races replay differently. */
export const ENGINE = 3;
export const FINAL_WINS_NEEDED = 3;

export const defaultSave = (): SaveData => ({
  v: 2,
  player: { ...DEFAULT_LOOK, stats: [3, 3, 3, 3, 3, 3] },
  season: null,
  results: [],
  archive: [],
  notices: [],
  noticeSeq: 0,
  tuning: {},
  settings: { view: 'chase' },
});

// ---------- IndexedDB (falls back to localStorage if unavailable) ----------
const KEY = 'save';
let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  return dbp ??= new Promise((res, rej) => {
    const req = indexedDB.open('marble-racer', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
async function idbGet<T>(key: string): Promise<T | undefined> {
  const d = await db();
  return new Promise((res, rej) => { const r = d.transaction('kv').objectStore('kv').get(key); r.onsuccess = () => res(r.result as T); r.onerror = () => rej(r.error); });
}
async function idbSet(key: string, val: unknown): Promise<void> {
  const d = await db();
  return new Promise((res, rej) => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(val, key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}

const isHex = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
const PATTERNS: Pattern[] = ['swirl', 'stripes', 'dots', 'glass'];

function cleanPlayer(p: (Partial<PlayerMarble> & { trait?: TraitId }) | undefined): PlayerMarble {
  const d = defaultSave().player;
  p ??= {};
  return {
    name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 12) : d.name,
    color: isHex(p.color) ? p.color : d.color,
    accent: isHex(p.accent) ? p.accent : d.accent,
    pattern: PATTERNS.includes(p.pattern as Pattern) ? p.pattern as Pattern : d.pattern,
    // older saves picked a racing style; start their stars from it
    stats: p.stats ? cleanStats(p.stats) : [...(STARS_FROM_TRAIT[p.trait as TraitId] ?? d.stats)],
  };
}

/** Accepts anything (older saves, imported files) and returns a valid save. */
export function sanitize(raw: unknown): SaveData {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<SaveData> & { v?: number };
  d.player = cleanPlayer(r.player);
  if (r.settings?.view === 'top') d.settings.view = 'top';
  if (r.v !== 2) return d; // v1 had no league; keep the marble, start fresh
  if (Array.isArray(r.results)) d.results = r.results.filter(x => x && Array.isArray(x.entries) && typeof x.season === 'number');
  if (Array.isArray(r.archive)) d.archive = r.archive.filter(x => x && typeof x.n === 'number' && typeof x.champion === 'string');
  if (Array.isArray(r.notices)) d.notices = r.notices.filter(x => x && typeof x.title === 'string').slice(-300);
  d.noticeSeq = typeof r.noticeSeq === 'number' ? r.noticeSeq : d.notices.length;
  if (r.tuning && typeof r.tuning === 'object') for (const [k, v] of Object.entries(r.tuning)) d.tuning[k] = cleanStats(v);
  if (r.season && Array.isArray(r.season.fixtures) && typeof r.season.n === 'number') d.season = r.season;
  return d;
}

export async function loadSave(): Promise<SaveData> {
  try { return sanitize(await idbGet(KEY)); }
  catch { try { return sanitize(JSON.parse(localStorage.getItem('marble-racer') ?? 'null')); } catch { return defaultSave(); } }
}

export async function writeSave(data: SaveData): Promise<void> {
  try { await idbSet(KEY, data); }
  catch { try { localStorage.setItem('marble-racer', JSON.stringify(data)); } catch { /* storage unavailable */ } }
}

/** Ask the browser not to evict our data when the phone is low on space. */
export async function requestPersistence() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* not supported */ }
}
