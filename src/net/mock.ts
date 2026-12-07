import type { Fixture, RaceResult } from '../core/save';
import type { StatLine } from '../core/types';
import type { Backend, Change, LeagueData, LeagueRow, NewMarble, StartRow } from './backend';
import type { SeasonRow } from '../league/derive';

/**
 * Test-only stand-in for the server, shared by every tab of one browser through localStorage and a
 * BroadcastChannel. Same rules as the real database: first Start wins, first result wins. Its clock
 * runs 5 s ahead of the device so clock syncing is exercised. Enabled with ?mockserver in the URL.
 */
interface DB { leagues: LeagueRow[]; members: (LeagueData['members'][number] & { leagueId: string })[]; marbles: (LeagueData['marbles'][number] & { leagueId: string })[];
  seasons: (SeasonRow & { ids: string[]; leagueId: string })[]; starts: (StartRow & { leagueId: string })[]; results: (RaceResult & { leagueId: string })[] }
const KEY = 'mock-league-db', SKEW = 5000;
const read = (): DB => JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? { leagues: [], members: [], marbles: [], seasons: [], starts: [], results: [] };
const write = (db: DB) => localStorage.setItem(KEY, JSON.stringify(db));
const bc = new BroadcastChannel('mock-league');
const listeners = new Set<(what: Change, row: unknown, league: string) => void>();
bc.onmessage = e => listeners.forEach(l => l(e.data.what, e.data.row, e.data.league));
const emit = (what: Change, row: unknown, league: string) => { bc.postMessage({ what, row, league }); listeners.forEach(l => l(what, row, league)); };
const strip = <T extends { leagueId: string }>(x: T) => { const { leagueId: _l, ...rest } = x; return rest; };

export class MockBackend implements Backend {
  private uid = sessionStorage.getItem('mock-uid');
  async userId() { return this.uid; }
  async signIn() { if (!this.uid) { this.uid = crypto.randomUUID(); sessionStorage.setItem('mock-uid', this.uid); } return this.uid; }
  async serverTime() { await new Promise(r => setTimeout(r, 15 + Math.random() * 30)); return Date.now() + SKEW; }
  async myLeagues() { const db = read(); return db.leagues.filter(l => db.members.some(m => m.leagueId === l.id && m.userId === this.uid)); }
  private addMember(db: DB, lg: LeagueRow, displayName: string, marble: NewMarble) {
    const marbleId = 'm_' + this.uid!.replace(/-/g, '');
    db.members.push({ leagueId: lg.id, userId: this.uid!, displayName, marbleId, joinedAt: new Date().toISOString() });
    db.marbles.push({ leagueId: lg.id, marbleId, owner: this.uid!, ...marble });
  }
  async createLeague(name: string, displayName: string, marble: NewMarble) {
    const db = read(), lg: LeagueRow = { id: crypto.randomUUID(), name, code: Math.random().toString(36).slice(2, 8).toUpperCase(), createdBy: this.uid!, engine: 3 };
    db.leagues.push(lg); this.addMember(db, lg, displayName, marble); write(db); return lg;
  }
  async joinLeague(code: string, displayName: string, marble: NewMarble) {
    const db = read(), lg = db.leagues.find(l => l.code === code.trim().toUpperCase());
    if (!lg) throw new Error('No league with that code');
    if (!db.members.some(m => m.leagueId === lg.id && m.userId === this.uid)) { this.addMember(db, lg, displayName, marble); write(db); emit('members', {}, lg.id); }
    return lg;
  }
  async load(id: string): Promise<LeagueData> {
    const db = read(), mine = <T extends { leagueId: string }>(a: T[]) => a.filter(x => x.leagueId === id).map(strip);
    return { league: db.leagues.find(l => l.id === id)!, members: mine(db.members), marbles: mine(db.marbles), seasons: mine(db.seasons) as LeagueData['seasons'], starts: mine(db.starts), results: mine(db.results) as RaceResult[] };
  }
  async addSeason(id: string, row: SeasonRow & { ids: string[] }) {
    const db = read();
    if (!db.seasons.some(s => s.leagueId === id && s.n === row.n)) { db.seasons.push({ ...row, leagueId: id }); write(db); emit('seasons', row, id); }
  }
  async startRace(id: string, season: number, fx: Fixture, racers: Record<string, StatLine>) {
    await new Promise(r => setTimeout(r, 40));
    const db = read();
    let s = db.starts.find(x => x.leagueId === id && x.season === season && x.fixtureId === fx.id);
    if (!s) { s = { leagueId: id, season, fixtureId: fx.id, startedAt: Date.now() + SKEW, startedBy: this.uid!, racers }; db.starts.push(s); write(db); emit('starts', strip(s), id); }
    return strip(s);
  }
  async submitResult(id: string, r: RaceResult) {
    const db = read();
    if (!db.results.some(x => x.leagueId === id && x.season === r.season && x.id === r.id)) { db.results.push({ ...r, leagueId: id }); write(db); emit('results', r, id); }
  }
  async updateMarble(id: string, marbleId: string, m: NewMarble) {
    const db = read(), row = db.marbles.find(x => x.leagueId === id && x.marbleId === marbleId);
    if (row) { Object.assign(row, m); write(db); emit('marbles', row, id); }
  }
  subscribe(id: string, onChange: (what: Change, row: unknown) => void) {
    const fn = (what: Change, row: unknown, league: string) => { if (league === id) onChange(what, row); };
    listeners.add(fn); return () => { listeners.delete(fn); };
  }
}
