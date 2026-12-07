import type { StatLine, Pattern } from '../core/types';
import type { Fixture, RaceResult } from '../core/save';
import type { SeasonRow } from '../league/derive';

/** What a shared league looks like on the server. Ids here are real marble ids (never 'you'). */
export interface LeagueRow { id: string; name: string; code: string; createdBy: string; engine: number }
export interface MemberRow { userId: string; displayName: string; marbleId: string; joinedAt: string }
export interface MarbleRow { marbleId: string; owner: string; name: string; color: string; accent: string; pattern: Pattern; stats: StatLine }
export interface StartRow { season: number; fixtureId: number; startedAt: number; startedBy: string; racers: Record<string, StatLine> }
export interface LeagueData {
  league: LeagueRow; members: MemberRow[]; marbles: MarbleRow[];
  seasons: (SeasonRow & { ids: string[] })[]; starts: StartRow[]; results: RaceResult[];
}
export interface NewMarble { name: string; color: string; accent: string; pattern: Pattern; stats: StatLine }
export type Change = 'starts' | 'results' | 'seasons' | 'marbles' | 'members';

/** Everything the game needs from a server. Supabase in production; an in-browser stand-in for tests. */
export interface Backend {
  userId(): Promise<string | null>;
  signIn(): Promise<string>;
  serverTime(): Promise<number>;
  myLeagues(): Promise<LeagueRow[]>;
  createLeague(name: string, displayName: string, marble: NewMarble): Promise<LeagueRow>;
  joinLeague(code: string, displayName: string, marble: NewMarble): Promise<LeagueRow>;
  load(leagueId: string): Promise<LeagueData>;
  addSeason(leagueId: string, row: SeasonRow & { ids: string[] }): Promise<void>;
  startRace(leagueId: string, season: number, fixture: Fixture, racers: Record<string, StatLine>): Promise<StartRow>;
  submitResult(leagueId: string, r: RaceResult): Promise<void>;
  updateMarble(leagueId: string, marbleId: string, m: NewMarble): Promise<void>;
  subscribe(leagueId: string, onChange: (what: Change, row: unknown) => void): () => void;
}
