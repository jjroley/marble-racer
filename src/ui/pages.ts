import type { RaceResult, SaveData, StandingRow } from '../core/save';
import { FINAL_WINS_NEEDED, SCORING } from '../core/save';
import { NEUTRAL } from '../core/types';
import { TRACKS, trackById } from '../game/tracks';
import { idsOf, nextFixture, nextRaceFor, progressLabel, seasonResults, standingsAt } from '../league/league';
import { PLAYER_ID } from '../league/roster';
import { marbleOf } from '../league/runner';
import { aggregate, form, headToHead, pct, raceRecords, standings, trackRecords, type Agg } from '../league/stats';
import { esc } from './dom';
import { NOTICE_LABEL } from '../league/records';
import { dot, mlink, n1, ord, pips, placeChip, raceHref, sec, starTotal, statStars, table, tabBar, toggle, type Col } from './parts';

export interface UiState { scope: 'season' | 'all'; h2h: 'season' | 'all'; sort: Record<string, number | undefined> }
export interface Ctx { save: SaveData; ui: UiState }

/** Marble pictures are canvases, so pages leave a placeholder that main.ts fills in. */
export const pv = (id: string, size: number) => `<span class="pv" data-pv="${id}" data-size="${size}" style="width:${size}px;height:${size}px"></span>`;
const page = (tab: string, body: string) => `<div class="screen page">${body}</div>${tabBar(tab)}`;
const card = (title: string, body: string, cls = '') => `<section class="card ${cls}">${title ? `<h3>${title}</h3>` : ''}${body}</section>`;
const fxLabel = (r: { phase: string; round: number; day: number; slot: number }) => r.phase === 'final' ? `Championship race ${r.round}` : `Round ${r.round} · Matchday ${r.day} · Race ${r.slot}`;
const fxShort = (r: { phase: string; round: number; id: number }) => r.phase === 'final' ? `Final ${r.round}` : `Race ${r.id}`;
const trackTag = (id: string) => { const t = trackById(id); return `<span class="tt" style="--c:${t.theme.floor}">${esc(t.name)}</span>`; };
const rankMap = (rows: StandingRow[]) => new Map(rows.map((r, i) => [r.id, i + 1]));

function seasonTable(save: SaveData, n: number) {
  const archived = save.archive.find(a => a.n === n);
  return archived ? archived.standings : standings(seasonResults(save, n, 'regular'), idsOf(save));
}

/** Shared leagues: the player-owned marbles in the field for the season about to start. */
const humansIn = (save: SaveData) => idsOf(save).filter(id => id === PLAYER_ID || save.league?.marbles[id]?.owner);
const playersIn = (save: SaveData) => humansIn(save).map(id => { const m = marbleOf(save, id); return esc(id === PLAYER_ID ? `${m.name} (you)` : `${m.name} (${m.owner})`); }).join(', ');

// ---------- Season hub ----------
export function hubPage({ save }: Ctx): string {
  const s = save.season, me = marbleOf(save, PLAYER_ID);
  const meCard = (extra: string) => `<a class="card me-card" href="#marble-${PLAYER_ID}">${pv(PLAYER_ID, 64)}<div><p class="lbl">Your marble · ${starTotal(save.player.stats)} stars</p><h2 class="me-name">${esc(me.name)}</h2>${extra}</div><span class="chev">›</span></a>`;
  if (!s) {
    return page('season', `<h1 class="num title">Marble<br>League</h1>
      ${card('', `<p class="intro">25 marbles. 3 tracks. Every marble meets every other marble once on each track, five at a time. That is 90 races a season, scored 5–3–1 for the top three.</p>
      <p class="intro">The top 5 go to the championship, where the first to win 3 races takes the title. You build one marble and watch every race.</p>
      ${save.league ? `<p class="intro">Racing this season: ${playersIn(save)}. Anyone who joins after you start races from the next season, so wait until everyone is in.</p>` : ''}
      <button type="button" class="cta" data-act="new-season">Start Season 1${save.league ? ` · ${humansIn(save).length} player${humansIn(save).length === 1 ? '' : 's'}` : ''}</button>`)}
      ${meCard('<p class="sub">Tap to see your marble</p>')}
      <a class="pill-btn wide" href="#garage">Customize your marble</a>`);
  }
  const reg = seasonResults(save, s.n, 'regular');
  const st = standings(reg, idsOf(save)), rank = rankMap(st), row = new Map(st.map(r => [r.id, r]));
  const done = s.phase === 'regular' ? s.next : s.fixtures.length;
  const total = s.fixtures.length;
  let body = `<header class="hub-head"><p class="lbl">${esc(progressLabel(save))}</p><h1 class="num title sm">Season ${s.n}</h1>
    <div class="bar"><i style="width:${s.phase === 'regular' ? (done / total * 100).toFixed(1) : 100}%"></i></div>
    <p class="sub">${s.phase === 'regular' ? `${done} of ${total} regular-season races · Round ${s.fixtures[s.next]?.round ?? 3} of 3` : s.phase === 'final' ? 'Regular season complete · Championship in progress' : 'Season complete'}</p></header>`;

  const fx = nextFixture(save);
  if (s.phase === 'done' && s.champion) {
    const c = marbleOf(save, s.champion);
    body += card('', `<div class="champ">${pv(s.champion, 120)}<p class="lbl">Season ${s.n} champion</p><h2 class="num">${esc(c.name)}</h2><p class="sub">${esc(c.nickname)}</p>
      <ol class="final-line">${[...s.finalists].sort((a, b) => (s.finalWins[b] ?? 0) - (s.finalWins[a] ?? 0)).map(id => `<li>${mlink(save, id)} ${pips(s.finalWins[id] ?? 0, FINAL_WINS_NEEDED)}</li>`).join('')}</ol>
      ${save.league ? `<p class="sub">Racing next season: ${playersIn(save)}.</p>` : ''}
      <button type="button" class="cta" data-act="new-season">Start Season ${s.n + 1}</button>
      <a class="link" href="#standings-${s.n}">Final regular-season standings</a></div>`, 'gold');
  } else if (fx) {
    const t = trackById(fx.track);
    const dayTable = standingsAt(save, s.n, fx), dayRank = rankMap(dayTable), dayRow = new Map(dayTable.map(r => [r.id, r]));
    const lines = fx.marbles.map(id => {
      const r = dayRow.get(id)!;
      const right = fx.phase === 'final' ? pips(s.finalWins[id] ?? 0, FINAL_WINS_NEEDED) : `<em>${ord(dayRank.get(id)!)} · ${r.pts} pts</em>`;
      return `<li class="${id === PLAYER_ID ? 'me' : ''}">${mlink(save, id)}${right}</li>`;
    }).join('');
    const mine = fx.phase === 'regular' && !fx.marbles.includes(PLAYER_ID) ? nextRaceFor(save, PLAYER_ID) : -1;
    body += `<section class="card next" style="--t:${t.theme.floor}">
      <p class="lbl">Up next · ${fxLabel(fx)}${fx.marbles.includes(PLAYER_ID) ? ' · <b class="you">You are racing</b>' : ''}</p>
      <h2 class="num track-name">${esc(t.name)}</h2><p class="sub">${esc(t.blurb)}</p>
      <ol class="lineup">${lines}</ol>
      ${fx.phase === 'regular' ? `<p class="sub">Places as of the start of Matchday ${fx.day}${fx.day === 1 ? ` of Round ${fx.round}` : ''}</p>` : ''}
      <button type="button" class="cta" data-act="watch">Watch race</button>
      <div class="row wrap"><button type="button" class="pill-btn" data-act="sim" data-n="1">Sim this race</button>
      ${mine > 0 ? `<button type="button" class="pill-btn" data-act="sim" data-n="${mine - s.next}">Sim to your race (${mine - s.next})</button>` : ''}
      ${fx.phase === 'regular' ? `<button type="button" class="pill-btn" data-act="sim" data-n="${5 - fx.slot + 1}">Sim rest of matchday</button>` : ''}</div>
    </section>`;
  }

  if (s.phase === 'final' && fx) {
    body += card('Championship · first to 3 wins', `<ol class="final-line">${[...s.finalists].sort((a, b) => (s.finalWins[b] ?? 0) - (s.finalWins[a] ?? 0) || (rank.get(a)! - rank.get(b)!)).map(id => `<li>${mlink(save, id, ` <small>${ord(rank.get(id)!)} in season</small>`)} ${pips(s.finalWins[id] ?? 0, FINAL_WINS_NEEDED)}</li>`).join('')}</ol>`);
  }

  const myRow = row.get(PLAYER_ID), myNext = nextRaceFor(save, PLAYER_ID);
  if (!myRow) body += meCard('<p class="sub">Joined mid-season. Your marble races from next season.</p>');
  else body += meCard(`<p class="sub">${ord(rank.get(PLAYER_ID)!)} · ${myRow.pts} pts · ${myRow.w}W ${myRow.p2}×2nd ${myRow.p3}×3rd</p>
    <p class="sub">${s.phase === 'regular' ? (myNext === s.next ? 'Racing next' : myNext > 0 ? `Next race in ${myNext - s.next} · Race ${myNext + 1}` : 'Regular season races finished') : s.finalists.includes(PLAYER_ID) ? 'In the championship' : 'Did not make the championship'}</p>`);

  const last = save.results.at(-1);
  if (last && last.season === s.n) {
    body += card('Last race', `<p class="sub">${fxLabel(last)} · ${trackTag(last.track)}</p>
      <ol class="mini">${last.entries.slice(0, 3).map(e => `<li>${placeChip(e.p)}${mlink(save, e.m)}<em>${sec(e.t)}${last.phase === 'regular' ? ` · +${SCORING[e.p - 1]}` : ''}</em></li>`).join('')}</ol>
      <a class="link" href="${raceHref(last.season, last.id)}">Full result</a>`);
  }

  body += card('Standings', `<ol class="mini table-mini">${st.slice(0, 8).map((r, i) => `<li class="${i === 4 ? 'cut' : ''}${r.id === PLAYER_ID ? ' me' : ''}"><b class="num">${i + 1}</b>${mlink(save, r.id)}<em>${r.pts} pts</em></li>`).join('')}</ol>
    <p class="sub">Top 5 make the championship.</p><a class="link" href="#standings">Full standings</a>`);
  return page('season', body);
}

// ---------- Standings ----------
export function standingsPage({ save, ui }: Ctx, n?: number): string {
  const seasons = [...save.archive.map(a => a.n), ...(save.season && save.season.phase !== 'done' ? [save.season.n] : [])];
  if (!seasons.length) return page('standings', `<h1 class="num title sm">Standings</h1>${card('', '<p class="empty">Start a season to see the table.</p>')}`);
  n ??= seasons.at(-1)!;
  const rows = seasonTable(save, n);
  const arch = save.archive.find(a => a.n === n), cur = save.season?.n === n ? save.season : null;
  const agg = aggregate(seasonResults(save, n, 'regular'));
  const cols: Col<StandingRow>[] = [
    { h: '#', cell: (_, i) => `<b class="num">${i + 1}</b>` },
    { h: 'Marble', cell: r => mlink(save, r.id) },
    { h: 'Pts', num: true, cell: r => `<b>${r.pts}</b>`, sort: r => r.pts },
    { h: 'R', num: true, cell: r => String(r.races), sort: r => r.races, title: 'Races' },
    { h: '1st', num: true, cell: r => String(r.w), sort: r => r.w },
    { h: '2nd', num: true, cell: r => String(r.p2), sort: r => r.p2 },
    { h: '3rd', num: true, cell: r => String(r.p3), sort: r => r.p3 },
    { h: '4th', num: true, cell: r => String(r.p4), sort: r => r.p4 },
    { h: '5th', num: true, cell: r => String(r.p5), sort: r => r.p5 },
    { h: 'Avg', num: true, cell: r => r.races ? r.avg.toFixed(2) : '–', sort: r => r.races ? -r.avg : -9, title: 'Average finish' },
    { h: 'Lead', num: true, cell: r => n1(agg.get(r.id)?.lead ?? 0) + 's', sort: r => agg.get(r.id)?.lead ?? 0, title: 'Seconds spent leading' },
    { h: 'Top', num: true, cell: r => n1(agg.get(r.id)?.top ?? 0), sort: r => agg.get(r.id)?.top ?? 0, title: 'Top speed (m/s)' },
  ];
  const fin = arch ?? (cur && cur.phase !== 'regular' ? cur : null);
  return page('standings', `<h1 class="num title sm">Standings</h1>
    <div class="chips">${seasons.map(k => `<a href="#standings-${k}" class="chip${k === n ? ' on' : ''}">Season ${k}</a>`).join('')}</div>
    ${fin ? card('Championship', `<ol class="final-line">${[...fin.finalists].sort((a, b) => (fin.finalWins[b] ?? 0) - (fin.finalWins[a] ?? 0)).map(id => `<li>${mlink(save, id, 'champion' in fin && fin.champion === id ? ' <b class="crown">Champion</b>' : '')} ${pips(fin.finalWins[id] ?? 0, FINAL_WINS_NEEDED)}</li>`).join('')}</ol>`) : ''}
    <section class="card flush"><p class="sub pad">Regular season · 5–3–1 scoring · tap a column to sort</p>
    ${table(rows, cols, { id: 'standings', sortBy: ui.sort.standings, cutoff: 5, rowClass: r => r.id === PLAYER_ID ? 'me' : '' })}
    <p class="sub pad">Ties break on wins, then 2nds, then 3rds, then average finish. The line marks the championship cut.</p></section>`);
}

// ---------- Stats ----------
function leaderList(save: SaveData, title: string, aggs: Agg[], val: (a: Agg) => number, fmt: (v: number) => string, opts: { asc?: boolean; min?: number } = {}) {
  const rows = aggs.filter(a => a.races >= (opts.min ?? 1)).map(a => ({ a, v: val(a) })).filter(x => isFinite(x.v));
  rows.sort((x, y) => opts.asc ? x.v - y.v : y.v - x.v);
  return `<div class="lead-list"><h4>${title}</h4><ol>${rows.slice(0, 5).map((x, i) => `<li><b>${i + 1}</b>${mlink(save, x.a.id)}<em>${fmt(x.v)}</em></li>`).join('') || '<li class="empty">No races yet</li>'}</ol></div>`;
}

export function statsPage({ save, ui }: Ctx): string {
  const n = save.season?.n ?? save.archive.at(-1)?.n ?? 0;
  const R = ui.scope === 'season' ? save.results.filter(r => r.season === n) : save.results;
  if (!R.length) return page('stats', `<h1 class="num title sm">Stats</h1>${toggle('scope', [['season', `Season ${n || 1}`], ['all', 'All time']], ui.scope)}${card('', '<p class="empty">No races yet. Every race you watch or simulate feeds these numbers.</p>')}`);
  const aggs = [...aggregate(R).values()];
  const minR = Math.min(5, Math.max(1, ...aggs.map(x => x.races)));
  const reg = aggregate(R.filter(r => r.phase === 'regular'));
  let body = `<h1 class="num title sm">Stats</h1>${toggle('scope', [['season', `Season ${n}`], ['all', 'All time']], ui.scope)}
    <div class="kpis"><div><b class="num">${R.length}</b><span>Races</span></div><div><b class="num">${R.reduce((s, r) => s + r.lc, 0)}</b><span>Lead changes</span></div><div><b class="num">${ui.scope === 'all' ? save.archive.length : n}</b><span>${ui.scope === 'all' ? 'Seasons done' : 'Season'}</span></div></div>`;

  body += `<h2 class="sec">Track records</h2>` + TRACKS.map(t => {
    const tr = trackRecords(R, t.id);
    if (!tr.races) return card(esc(t.name), '<p class="empty">Not raced yet.</p>', 'track-card');
    const rec = (x: NonNullable<typeof tr.fastest>) => `${mlink(save, x.m)}<em><a href="${raceHref(x.season, x.id)}">${sec(x.t)}</a> · S${x.season} ${fxShort(x)}</em>`;
    return `<section class="card track-card" style="--t:${t.theme.floor}"><h3>${esc(t.name)} <small>${tr.races} races</small></h3>
      <dl class="recs"><dt>Fastest</dt><dd>${rec(tr.fastest!)}</dd><dt>Slowest finish</dt><dd>${rec(tr.slowest!)}</dd><dt>Avg winning time</dt><dd><em>${sec(tr.avgWin)}</em></dd></dl>
      <h4>Fastest times</h4><ol class="mini">${tr.top.map((x, i) => `<li><b>${i + 1}</b>${mlink(save, x.m)}<em>${sec(x.t)}</em></li>`).join('')}</ol></section>`;
  }).join('');

  const regAgg = [...reg.values()];
  body += `<h2 class="sec">Leaders</h2><div class="lead-grid">
    ${leaderList(save, 'Wins', aggs, a => a.w, v => String(v))}
    ${leaderList(save, 'Podiums', aggs, a => a.w + a.p2 + a.p3, v => String(v))}
    ${leaderList(save, ui.scope === 'all' ? 'Career points' : 'Points', regAgg, a => a.pts, v => String(v))}
    ${leaderList(save, 'Win rate', aggs, a => a.w / a.races, v => Math.round(v * 100) + '%', { min: minR })}
    ${leaderList(save, 'Average finish', aggs, a => a.placeSum / a.races, v => v.toFixed(2), { asc: true, min: minR })}
    ${leaderList(save, 'Time in the lead', aggs, a => a.lead, v => n1(v) + 's')}
    ${leaderList(save, 'Top speed', aggs, a => a.top, v => n1(v) + ' m/s')}
    ${leaderList(save, 'Longest win streak', aggs, a => a.streak, v => String(v))}
    ${leaderList(save, 'Longest podium streak', aggs, a => a.podiumStreak, v => String(v))}
    ${leaderList(save, 'Biggest comeback', aggs, a => a.bestGain, v => `+${v} places`)}
    ${leaderList(save, 'Most last places', aggs, a => a.p5, v => String(v))}
    ${ui.scope === 'all' ? leaderList(save, 'Titles', idsOf(save).map(id => ({ ...(aggregate(R).get(id) ?? { id }), id, races: 1 } as Agg)), a => save.archive.filter(x => x.champion === a.id).length, v => String(v)) + leaderList(save, 'Championship appearances', idsOf(save).map(id => ({ id, races: 1 } as Agg)), a => save.archive.filter(x => x.finalists.includes(a.id)).length, v => String(v)) : ''}
  </div>`;

  const rr = raceRecords(R);
  const rec = (title: string, x: typeof rr.closest, f: (v: number) => string) => x ? `<li><span>${title}</span>${mlink(save, x.r.entries[0].m)}<em><a href="${raceHref(x.r.season, x.r.id)}">${f(x.value)}</a> · S${x.r.season} ${fxShort(x.r)}</em></li>` : '';
  body += card('Race records', `<ul class="race-recs">
    ${rec('Closest finish', rr.closest, v => `won by ${v.toFixed(3)}s`)}
    ${rec('Biggest blowout', rr.blowout, v => `won by ${v.toFixed(2)}s`)}
    ${rec('Most lead changes', rr.chaos, v => `${v} changes`)}
    ${rec('Comeback win', rr.comeback, v => `from ${ord(v + 1)} at halfway`)}</ul>`);

  return page('stats', body);
}

// ---------- History ----------
export function historyPage({ save }: Ctx, n?: number): string {
  const seasons = [...new Set(save.results.map(r => r.season))];
  let body = `<h1 class="num title sm">History</h1>`;
  if (save.archive.length) {
    body += `<h2 class="sec">Champions</h2>` + [...save.archive].reverse().map(a => {
      const top = a.standings[0];
      return `<section class="card season-card"><div class="sc-top">${pv(a.champion, 56)}<div><p class="lbl">Season ${a.n} champion</p><h3>${mlink(save, a.champion)}</h3>
        <p class="sub">Regular season leader: ${mlink(save, top.id)} · ${top.pts} pts</p></div></div>
        <ol class="final-line">${[...a.finalists].sort((x, y) => (a.finalWins[y] ?? 0) - (a.finalWins[x] ?? 0)).map(id => `<li>${mlink(save, id)} ${pips(a.finalWins[id] ?? 0, FINAL_WINS_NEEDED)}</li>`).join('')}</ol>
        <div class="row"><a class="pill-btn" href="#standings-${a.n}">Standings</a><a class="pill-btn" href="#history-${a.n}">Race log</a></div></section>`;
    }).join('');
  }
  if (!seasons.length) return page('history', body + card('', '<p class="empty">Finished races and past seasons will be listed here.</p>'));
  n ??= seasons.at(-1)!;
  const rs = save.results.filter(r => r.season === n).reverse();
  body += `<h2 class="sec">Race log</h2><div class="chips">${seasons.map(k => `<a href="#history-${k}" class="chip${k === n ? ' on' : ''}">Season ${k}</a>`).join('')}</div>
    <section class="card flush"><ol class="log">${rs.map(r => `<li><a href="${raceHref(r.season, r.id)}"><span class="lg-l"><b>${fxShort(r)}</b><small>${r.phase === 'final' ? 'Championship' : `R${r.round} · MD${r.day}`}</small></span>${trackTag(r.track)}<span class="lg-w">${dot(marbleOf(save, r.entries[0].m).color)}${esc(marbleOf(save, r.entries[0].m).name)}</span>${r.marbles.includes(PLAYER_ID) ? `<em class="you">You ${ord(r.entries.find(e => e.m === PLAYER_ID)!.p)}</em>` : '<em></em>'}</a></li>`).join('')}</ol></section>`;
  return page('history', body);
}

// ---------- Race detail ----------
export function racePage({ save }: Ctx, season: number, id: number): string {
  const r = save.results.find(x => x.season === season && x.id === id);
  if (!r) return page('history', card('', '<p class="empty">Race not found.</p>'));
  const w = r.entries[0].t;
  return page('history', `<p class="lbl">Season ${season} · ${fxLabel(r)}</p><h1 class="num title sm">${esc(trackById(r.track).name)}</h1>
    <section class="card flush">${table(r.entries, [
      { h: 'Pos', cell: e => placeChip(e.p) },
      { h: 'Marble', cell: e => mlink(save, e.m) },
      { h: 'Time', num: true, cell: e => sec(e.t) },
      { h: 'Gap', num: true, cell: e => e.p === 1 ? '–' : '+' + (e.t - w).toFixed(2) },
      { h: 'Pts', num: true, cell: e => r.phase === 'regular' ? String(SCORING[e.p - 1]) : e.p === 1 ? 'Win' : '–' },
      { h: 'Halfway', num: true, cell: e => `${ord(e.mid)} <small class="${e.mid > e.p ? 'up' : e.mid < e.p ? 'down' : ''}">${e.mid > e.p ? '▲' + (e.mid - e.p) : e.mid < e.p ? '▼' + (e.p - e.mid) : '='}</small>` },
      { h: 'Lead', num: true, cell: e => n1(e.lead) + 's' },
      { h: 'Top', num: true, cell: e => n1(e.top) },
    ], { rowClass: e => e.m === PLAYER_ID ? 'me' : '' })}
    <p class="sub pad">${r.lc} lead changes · Grid: ${r.marbles.map(m => esc(marbleOf(save, m).name)).join(', ')}</p></section>
    <button type="button" class="cta" data-act="replay" data-s="${season}" data-id="${id}">Watch replay</button>
    <p class="sub center">${r.eng ? 'Replays are exact: same seed, same physics, same result.' : 'Recorded before replays were fixed. The replay may play out differently; the official result above stands.'}</p>`);
}

// ---------- Marble profile ----------
export function profilePage({ save, ui }: Ctx, id: string): string {
  const m = marbleOf(save, id), all = save.results, n = save.season?.n ?? 0;
  const mine = all.filter(r => r.entries.some(e => e.m === id));
  const a = aggregate(mine).get(id);
  let body = `<section class="hero">${pv(id, 112)}<div><h1 class="num">${esc(m.name)}</h1><p class="nick">“${esc(m.nickname)}”</p>
    <p class="sub"><span class="trait">${starTotal(m.stats)} stars</span> physics rating</p>${m.hometown ? `<p class="sub">From ${esc(m.hometown)}</p>` : ''}</div></section>
    <p class="bio">${esc(m.bio)}</p>${id === PLAYER_ID ? '<a class="pill-btn wide" href="#garage">Customize your marble</a>' : ''}`;
  body += `<section class="card"><h3>Physics</h3><p class="sub">Each star is a very small change. Tap to tune. Changes apply from the next race; past races keep the settings they ran with.</p>
    ${statStars(m.stats, !save.league || id === PLAYER_ID, !save.league || id === PLAYER_ID ? id : '')}
    ${save.league && id !== PLAYER_ID ? `<p class="sub">Only ${esc(m.name)}'s owner can tune it.</p>` : ''}
    ${!save.league && id !== PLAYER_ID && save.tuning[id] ? `<button type="button" class="link" data-act="reset-stats" data-id="${id}">Reset to ${esc(m.name)}’s defaults</button>` : ''}
    ${id === PLAYER_ID && m.stats.join() !== NEUTRAL.join() ? `<button type="button" class="link" data-act="reset-stats" data-id="${id}">Reset to 3 stars each</button>` : ''}</section>`;

  if (save.season) {
    const st = standings(seasonResults(save, n, 'regular'), idsOf(save)), i = st.findIndex(r => r.id === id), r = st[i] ?? { pts: 0, w: 0, p2: 0, p3: 0 };
    if (i < 0) body += card(`Season ${n}`, '<p class="sub">Not in this season. Races from next season.</p>'); else {
    const nx = nextRaceFor(save, id), s = save.season;
    const status = s.phase === 'regular' ? (nx >= 0 ? (nx === s.next ? 'Racing next' : `Next race in ${nx - s.next} · Race ${nx + 1} on ${esc(trackById(s.fixtures[nx].track).name)}`) : 'Regular season races finished')
      : s.finalists.includes(id) ? `Championship: ${s.finalWins[id] ?? 0} of ${FINAL_WINS_NEEDED} wins${s.champion === id ? ' · Champion' : ''}` : 'Missed the championship';
    body += card(`Season ${n}`, `<div class="kpis"><div><b class="num">${ord(i + 1)}</b><span>Place</span></div><div><b class="num">${r.pts}</b><span>Points</span></div><div><b class="num">${r.w}-${r.p2}-${r.p3}</b><span>1st-2nd-3rd</span></div></div><p class="sub">${status}</p>`); }
  }
  if (!a) return page('', body + card('', '<p class="empty">No races yet.</p>'));

  const titles = save.archive.filter(x => x.champion === id).length, finals = save.archive.filter(x => x.finalists.includes(id)).length;
  const seasonsRaced = new Set(mine.map(r => r.season)).size;
  body += card('Career', `<div class="kpis k4">
    <div><b class="num">${a.races}</b><span>Races</span></div><div><b class="num">${a.w}</b><span>Wins</span></div><div><b class="num">${pct(a.w, a.races)}%</b><span>Win rate</span></div><div><b class="num">${a.w + a.p2 + a.p3}</b><span>Podiums</span></div>
    <div><b class="num">${a.pts}</b><span>Points</span></div><div><b class="num">${(a.placeSum / a.races).toFixed(2)}</b><span>Avg finish</span></div><div><b class="num">${titles}</b><span>Titles</span></div><div><b class="num">${finals}</b><span>Finals</span></div>
  </div><p class="sub">${seasonsRaced} season${seasonsRaced === 1 ? '' : 's'} · ${n1(a.lead)}s spent leading · top speed ${n1(a.top)} m/s</p>`);

  const f = form(all, id, 10);
  body += card('Recent form', `<div class="form">${f.map(x => placeChip(x.p, raceHref(x.r.season, x.r.id))).join('')}</div><p class="sub">Most recent first</p>`);
  const dist = [a.w, a.p2, a.p3, a.p4, a.p5];
  body += card('Finishing positions', `<div class="dist">${dist.map((v, i) => `<div><span>${ord(i + 1)}</span><div class="track"><i class="p${Math.min(i + 1, 4)}" style="width:${pct(v, a.races)}%"></i></div><em>${v} · ${pct(v, a.races)}%</em></div>`).join('')}</div>`);

  body += `<section class="card flush"><h3 class="pad">By track</h3>${table(TRACKS.map(t => ({ t, x: a.byTrack[t.id] })), [
    { h: 'Track', cell: r => `<span class="tdot" style="--c:${r.t.theme.floor}"></span>${esc(r.t.name)}` },
    { h: 'R', num: true, cell: r => String(r.x?.races ?? 0) },
    { h: 'W', num: true, cell: r => String(r.x?.w ?? 0) },
    { h: 'Avg', num: true, cell: r => r.x ? (r.x.placeSum / r.x.races).toFixed(2) : '–' },
    { h: 'Best', num: true, cell: r => r.x ? sec(r.x.best) : '–' },
    { h: 'Avg time', num: true, cell: r => r.x ? sec(r.x.timeSum / r.x.races) : '–' },
  ])}</section>`;

  const maxLead = mine.reduce((b, r) => { const e = r.entries.find(x => x.m === id)!; return e.lead > b.v ? { v: e.lead, r } : b; }, { v: 0, r: null as RaceResult | null });
  body += card('Personal records', `<dl class="recs">
    ${TRACKS.map(t => a.byTrack[t.id] ? `<dt>Fastest · ${esc(t.name)}</dt><dd><em>${sec(a.byTrack[t.id].best)}</em></dd>` : '').join('')}
    <dt>Top speed</dt><dd><em>${n1(a.top)} m/s</em></dd>
    <dt>Most time leading a race</dt><dd><em>${maxLead.r ? `<a href="${raceHref(maxLead.r.season, maxLead.r.id)}">${n1(maxLead.v)}s</a>` : '–'}</em></dd>
    <dt>Biggest comeback</dt><dd><em>${a.bestGain > 0 ? `+${a.bestGain} places after halfway` : '–'}</em></dd>
    <dt>Longest win streak</dt><dd><em>${a.streak}</em></dd><dt>Longest podium streak</dt><dd><em>${a.podiumStreak}</em></dd></dl>`);

  const h2hSet = ui.h2h === 'season' ? mine.filter(r => r.season === n) : mine;
  const h = [...headToHead(h2hSet, id)].map(([o, v]) => ({ o, ...v, p: v.w / (v.w + v.l) })).sort((x, y) => y.p - x.p || y.w - x.w);
  const best = h.filter(x => x.w + x.l >= 2)[0], worst = h.filter(x => x.w + x.l >= 2).at(-1);
  body += `<section class="card"><h3>Head to head</h3>${toggle('h2h', [['season', `Season ${n}`], ['all', 'All time']], ui.h2h)}
    <p class="sub">A win means finishing ahead of that marble in the same race.</p>
    ${best && worst && best !== worst ? `<p class="sub">Owns ${mlink(save, best.o)} ${best.w}–${best.l} · Nemesis ${mlink(save, worst.o)} ${worst.w}–${worst.l}</p>` : ''}
    <ol class="h2h">${h.map(x => `<li>${mlink(save, x.o)}<em>${x.w}–${x.l}</em><div class="track"><i style="width:${Math.round(x.p * 100)}%"></i></div></li>`).join('') || '<li class="empty">No meetings yet</li>'}</ol></section>`;

  const seasons = [...new Set(mine.map(r => r.season))].sort((x, y) => x - y);
  body += `<section class="card flush"><h3 class="pad">Season by season</h3>${table(seasons.map(sn => {
    const st = seasonTable(save, sn), i = st.findIndex(r => r.id === id), arch = save.archive.find(x => x.n === sn);
    const fin = arch ?? (save.season?.n === sn && save.season.phase !== 'regular' ? save.season : null);
    return { sn, i, r: st[i], fin };
  }), [
    { h: 'Season', cell: x => `<a href="#standings-${x.sn}">S${x.sn}</a>` },
    { h: 'Place', num: true, cell: x => ord(x.i + 1) },
    { h: 'Pts', num: true, cell: x => String(x.r.pts) },
    { h: '1-2-3', num: true, cell: x => `${x.r.w}-${x.r.p2}-${x.r.p3}` },
    { h: 'Championship', cell: x => !x.fin ? '<span class="sub">In progress</span>' : x.fin.finalists.includes(id) ? (('champion' in x.fin && x.fin.champion === id) ? '<b class="crown">Champion</b>' : `Finalist · ${x.fin.finalWins[id] ?? 0} wins`) : '–' },
  ])}</section>`;
  return page('', body);
}

// ---------- Alerts ----------
export function alertsPage({ save }: Ctx): string {
  const list = [...save.notices].reverse();
  const unread = list.filter(n => !n.read).length;
  return page('alerts', `<h1 class="num title sm">Alerts</h1>
    <p class="sub dark">Records broken anywhere in the league, plus your marble's personal bests.</p>
    ${unread ? `<p class="sub dark">${unread} new since you last looked.</p>` : ''}
    ${list.length ? `<section class="card flush"><ol class="alerts">${list.map(n => `<li class="${n.read ? '' : 'unread'} k-${n.kind}"><a href="${raceHref(n.season, n.race)}">
      <small>${NOTICE_LABEL[n.kind]} · S${n.season} ${n.race > 90 ? `Final ${n.race - 90}` : `Race ${n.race}`}</small><b>${esc(n.title)}</b><span>${esc(n.body)}</span></a></li>`).join('')}</ol></section>`
      : card('', '<p class="empty">No records broken yet. They start falling once each track has a few races on the books.</p>')}`);
}
