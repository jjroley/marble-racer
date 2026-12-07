import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Fixture, RaceResult } from '../core/save';
import type { StatLine } from '../core/types';
import type { Backend, Change, LeagueData, LeagueRow, NewMarble, StartRow } from './backend';

// Public project URL and publishable key: safe to ship in the app. Row-level security does the guarding.
const URL = 'https://bammwgeogdhtwscwfkay.supabase.co';
const KEY = 'sb_publishable__G4ZdRB_M460cR_9p-sjRg_Fhu387KH';

type Row = Record<string, unknown>;
const league = (r: Row): LeagueRow => ({ id: r.id as string, name: r.name as string, code: r.code as string, createdBy: r.created_by as string, engine: r.engine as number });
const start = (r: Row): StartRow => ({ season: r.season as number, fixtureId: r.fixture_id as number, startedAt: Date.parse(r.started_at as string), startedBy: r.started_by as string, racers: r.racers as Record<string, StatLine> });
const result = (r: Row): RaceResult => ({
  season: r.season as number, id: r.fixture_id as number, phase: r.phase as RaceResult['phase'], round: r.round as number, day: r.day as number, slot: r.slot as number,
  track: r.track as string, seed: Number(r.seed), marbles: r.marbles as string[], entries: r.entries as RaceResult['entries'], lc: r.lc as number,
  ph: r.ph as RaceResult['ph'], eng: r.eng as number, at: Date.parse(r.at as string),
});

export class SupabaseBackend implements Backend {
  readonly sb: SupabaseClient = createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } });

  private async ok<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
    const { data, error } = await p;
    if (error) throw new Error(error.message);
    return data;
  }

  async userId() { return (await this.sb.auth.getSession()).data.session?.user.id ?? null; }

  async signIn() {
    const existing = await this.userId();
    if (existing) return existing;
    const { data, error } = await this.sb.auth.signInAnonymously();
    if (error) throw new Error(/anonymous/i.test(error.message) ? 'Guest sign-in is turned off for this league server.' : error.message);
    return data.user!.id;
  }

  async serverTime() { return Number(await this.ok(this.sb.rpc('server_time'))); }

  async myLeagues() {
    const uid = await this.userId();
    if (!uid) return [];
    const rows = await this.ok(this.sb.from('members').select('leagues(*)').eq('user_id', uid));
    return (rows as unknown as { leagues: Row }[]).map(r => league(r.leagues));
  }

  async createLeague(name: string, displayName: string, marble: NewMarble) {
    return league(await this.ok(this.sb.rpc('create_league', { league_name: name, display_name: displayName, marble })) as Row);
  }

  async joinLeague(code: string, displayName: string, marble: NewMarble) {
    return league(await this.ok(this.sb.rpc('join_league', { league_code: code, display_name: displayName, marble })) as Row);
  }

  async load(id: string): Promise<LeagueData> {
    const [lg, members, marbles, seasons, starts, results] = await Promise.all([
      this.ok(this.sb.from('leagues').select('*').eq('id', id).single()),
      this.ok(this.sb.from('members').select('*').eq('league_id', id).order('joined_at')),
      this.ok(this.sb.from('marbles').select('*').eq('league_id', id)),
      this.ok(this.sb.from('seasons').select('*').eq('league_id', id).order('n')),
      this.ok(this.sb.from('race_starts').select('*').eq('league_id', id)),
      this.ok(this.sb.from('results').select('*').eq('league_id', id).order('at').limit(10000)),
    ]);
    return {
      league: league(lg as Row),
      members: (members as Row[]).map(m => ({ userId: m.user_id as string, displayName: m.display_name as string, marbleId: m.marble_id as string, joinedAt: m.joined_at as string })),
      marbles: (marbles as Row[]).map(m => ({ marbleId: m.marble_id as string, owner: m.owner as string, name: m.name as string, color: m.color as string, accent: m.accent as string, pattern: m.pattern as never, stats: m.stats as number[] })),
      seasons: (seasons as Row[]).map(s => ({ n: s.n as number, seed: Number(s.seed), trackOrder: s.track_order as string[], ids: s.ids as string[], fixtures: s.fixtures as Fixture[] })),
      starts: (starts as Row[]).map(start),
      results: (results as Row[]).map(result),
    };
  }

  async addSeason(id: string, s: { n: number; seed: number; trackOrder: string[]; ids: string[]; fixtures: Fixture[] }) {
    const { error } = await this.sb.from('seasons').insert({ league_id: id, n: s.n, seed: s.seed, track_order: s.trackOrder, ids: s.ids, fixtures: s.fixtures });
    if (error && error.code !== '23505') throw new Error(error.message); // someone else created it first: fine
  }

  async startRace(id: string, season: number, fx: Fixture, racers: Record<string, StatLine>) {
    return start(await this.ok(this.sb.rpc('start_race', { l: id, season_n: season, fixture: fx.id, racers })) as Row);
  }

  async submitResult(id: string, r: RaceResult) {
    const { error } = await this.sb.from('results').insert({
      league_id: id, season: r.season, fixture_id: r.id, phase: r.phase, round: r.round, day: r.day, slot: r.slot, track: r.track,
      seed: r.seed, marbles: r.marbles, entries: r.entries, lc: r.lc, ph: r.ph, eng: r.eng, submitted_by: await this.userId(),
    });
    if (error && error.code !== '23505') throw new Error(error.message); // another phone got there first with the same result
  }

  async updateMarble(id: string, marbleId: string, m: NewMarble) {
    await this.ok(this.sb.from('marbles').update({ name: m.name, color: m.color, accent: m.accent, pattern: m.pattern, stats: m.stats, updated_at: new Date().toISOString() }).eq('league_id', id).eq('marble_id', marbleId));
  }

  subscribe(id: string, onChange: (what: Change, row: unknown) => void) {
    const ch = this.sb.channel(`league:${id}`);
    const tables: [string, Change][] = [['race_starts', 'starts'], ['results', 'results'], ['seasons', 'seasons'], ['marbles', 'marbles'], ['members', 'members']];
    for (const [table, what] of tables) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `league_id=eq.${id}` },
        p => onChange(what, what === 'starts' ? start(p.new as Row) : what === 'results' ? result(p.new as Row) : p.new));
    }
    ch.subscribe();
    return () => { void this.sb.removeChannel(ch); };
  }
}
