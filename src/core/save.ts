import type { Look, Pattern } from './types';
import { DEFAULT_LOOK } from '../game/marbles';

/** Everything that survives between sessions. Bump `v` and add a migration when this changes. */
export interface RaceRecord { at: number; track: string; place: number; time: number; points: number; seed: number }
export interface SaveData {
  v: 1;
  player: Look;
  stats: { races: number; wins: number; podiums: number; points: number; bestTime: number | null };
  history: RaceRecord[];
  settings: { view: 'chase' | 'top' };
}

export const POINTS = [10, 6, 4, 2, 1];
const KEY = 'save';
const HISTORY_MAX = 50;

export const defaultSave = (): SaveData => ({
  v: 1,
  player: { ...DEFAULT_LOOK },
  stats: { races: 0, wins: 0, podiums: 0, points: 0, bestTime: null },
  history: [],
  settings: { view: 'chase' },
});

// ---------- IndexedDB (falls back to localStorage if unavailable) ----------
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

/** Accepts anything (old saves, imported files) and returns a valid save. */
export function sanitize(raw: unknown): SaveData {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<SaveData>;
  const p = (r.player ?? {}) as Partial<Look>;
  d.player = {
    name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 12) : d.player.name,
    color: isHex(p.color) ? p.color : d.player.color,
    accent: isHex(p.accent) ? p.accent : d.player.accent,
    pattern: PATTERNS.includes(p.pattern as Pattern) ? p.pattern as Pattern : d.player.pattern,
  };
  const s = (r.stats ?? {}) as Partial<SaveData['stats']>;
  const n = (x: unknown) => (typeof x === 'number' && isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  d.stats = { races: n(s.races), wins: n(s.wins), podiums: n(s.podiums), points: n(s.points), bestTime: typeof s.bestTime === 'number' && s.bestTime > 0 ? s.bestTime : null };
  d.history = Array.isArray(r.history) ? r.history.filter(h => h && typeof h.place === 'number' && typeof h.time === 'number').slice(0, HISTORY_MAX).map(h => ({
    at: n(h.at), track: String(h.track ?? ''), place: n(h.place), time: +h.time, points: n(h.points), seed: n(h.seed),
  })) : [];
  d.settings.view = r.settings?.view === 'top' ? 'top' : 'chase';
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

export function recordRace(data: SaveData, rec: RaceRecord) {
  const s = data.stats;
  s.races++; s.points += rec.points;
  if (rec.place === 1) s.wins++;
  if (rec.place <= 3) s.podiums++;
  if (s.bestTime === null || rec.time < s.bestTime) s.bestTime = rec.time;
  data.history.unshift(rec);
  data.history.length = Math.min(data.history.length, HISTORY_MAX);
}
