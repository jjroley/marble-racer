import '@fontsource/bungee/400.css';
import '@fontsource/rubik/400.css';
import '@fontsource/rubik/600.css';
import '@fontsource/rubik/800.css';
import './styles.css';
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { registerSW } from 'virtual:pwa-register';
import type { Sim } from './game/sim';
import { View } from './game/view';
import { trackById } from './game/tracks';
import { marblePreview } from './game/marbles';
import { Hud } from './ui/hud';
import { garageScreen, raceSheet, simOverlay } from './ui/screens';
import { alertsPage, hubPage, historyPage, profilePage, racePage, standingsPage, statsPage, type UiState } from './ui/pages';
import { leagueBar, leaguesPage, type LeaguesState } from './ui/leagues';
import { $, html } from './ui/dom';
import { ord, setUnread } from './ui/parts';
import { ENGINE, loadSave, writeSave, requestPersistence, sanitize, type Fixture, type PlayerMarble, type RaceResult, type SaveData } from './core/save';
import type { StatLine } from './core/types';
import { newSeed } from './core/rng';
import { applyResult, idsOf, newSeason, nextFixture, ranksOf, standingsAt, type ApplyOutcome } from './league/league';
import { detectRecords, personalBests } from './league/records';
import { PLAYER_ID } from './league/roster';
import { makeSim, marbleOf, simulate, statsOf } from './league/runner';
import type { Backend, LeagueRow, StartRow } from './net/backend';
import { buildView, swapIds, toServer, type SharedView } from './net/shared';
import { ServerClock } from './net/clock';

const ui = $('#ui'), canvas = $<HTMLCanvasElement>('#c');
const params = new URLSearchParams(location.search);
/** Your solo league, stored on this device. */
let solo: SaveData;
/** What every screen shows: the solo league, or the shared league you have open. */
let save: SaveData;
const uiState: UiState = { scope: 'season', h2h: 'season', sort: {} };
let view: View | null = null, hud: Hud | null = null;
let raf = 0, last = 0, skipping = false, lastRoute = '';
let installPrompt: (Event & { prompt(): Promise<void> }) | null = null;

interface Session {
  fx: Fixture; mode: 'live' | 'replay'; sim: Sim; before: Map<string, number>; back: string;
  /** Shared leagues: each marble's stars for this race, and the server time the race started. */
  racers?: Record<string, StatLine>; startAt?: number | null; catching?: boolean;
}
let session: Session | null = null;

interface Shared { backend: Backend; league: LeagueRow; uid: string; view: SharedView; clock: ServerClock; unsub: () => void }
let shared: Shared | null = null;
const lstate: LeaguesState = { leagues: null, active: null, members: [], myUid: null, name: localStorage.getItem('display-name') ?? '', error: '' };

registerSW({ immediate: true });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e as typeof installPrompt; });

const persist = () => { if (!shared) void writeSave(solo); };
function notice(msg: string) {
  const n = html(`<div class="notice" role="status"></div>`); n.textContent = msg;
  document.body.appendChild(n); setTimeout(() => n.remove(), 3200);
}

// ---------- backend ----------
let backendP: Promise<Backend> | null = null;
/** Supabase in production. ?mockserver uses an in-browser stand-in so tabs can test together. */
const getBackend = () => backendP ??= params.has('mockserver')
  ? import('./net/mock').then(m => new m.MockBackend())
  : import('./net/supabase').then(m => new m.SupabaseBackend());

const seenKey = (id: string) => `seen-alerts:${id}`;
function applySeen() {
  if (!shared) return;
  const seen = +(localStorage.getItem(seenKey(shared.league.id)) ?? 0);
  shared.view.vm.notices.forEach((n, i) => { n.read = i < seen; });
}

async function reloadShared() {
  if (!shared) return;
  const data = await shared.backend.load(shared.league.id);
  shared.view = buildView(data, shared.uid, solo.settings);
  save = shared.view.vm;
  lstate.members = data.members;
  applySeen();
}

let reloadTimer = 0;
function onLeagueChange(what: string, row: unknown) {
  if (!shared) return;
  if (what === 'starts' && session && session.mode === 'live' && session.startAt == null) {
    const st = swapIds(row as StartRow, shared.view.myId, PLAYER_ID);
    if (st.season === seasonOf(session.fx) && st.fixtureId === session.fx.id) void beginShared(st);
  }
  clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(async () => { await reloadShared(); if (!session) render(); }, 250);
}

async function openLeague(id: string, quiet = false) {
  try {
    const backend = await getBackend();
    const uid = await backend.signIn();
    const data = await backend.load(id);
    const clock = await new ServerClock(() => backend.serverTime()).sync(5);
    shared?.unsub();
    shared = { backend, league: data.league, uid, view: buildView(data, uid, solo.settings), clock, unsub: () => {} };
    shared.unsub = backend.subscribe(id, onLeagueChange);
    save = shared.view.vm;
    lstate.active = data.league; lstate.members = data.members; lstate.myUid = uid; lstate.error = '';
    applySeen();
    localStorage.setItem('active-league', id);
    if (!quiet) { location.hash = '#season'; render(); }
  } catch (err) {
    if (quiet) { localStorage.removeItem('active-league'); return; }
    lstate.error = (err as Error).message; render();
  }
}

function goSolo() {
  shared?.unsub(); shared = null; save = solo; lstate.active = null; lstate.members = [];
  localStorage.removeItem('active-league');
  location.hash = '#season'; render();
}

async function refreshLeagueList() {
  try {
    const backend = await getBackend();
    lstate.myUid = await backend.userId();
    lstate.leagues = lstate.myUid ? await backend.myLeagues() : [];
  } catch (err) { lstate.leagues = []; lstate.error = (err as Error).message; }
  if (location.hash === '#leagues' && !session) render();
}

async function submitLeagueForm(kind: 'create' | 'join', form: HTMLFormElement) {
  const fd = new FormData(form), name = String(fd.get('you') ?? '').trim();
  if (!name) return;
  localStorage.setItem('display-name', name); lstate.name = name;
  const btn = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  btn.disabled = true; btn.textContent = kind === 'create' ? 'Creating…' : 'Joining…';
  try {
    const backend = await getBackend();
    await backend.signIn();
    const p = solo.player, marble = { name: p.name, color: p.color, accent: p.accent, pattern: p.pattern, stats: p.stats };
    const lg = kind === 'create'
      ? await backend.createLeague(String(fd.get('league')).trim(), name, marble)
      : await backend.joinLeague(String(fd.get('code')).trim(), name, marble);
    lstate.leagues = null; void refreshLeagueList();
    await openLeague(lg.id);
    notice(kind === 'create' ? `League created. Invite code ${lg.code}` : `Joined ${lg.name}`);
  } catch (err) {
    lstate.error = (err as Error).message; render();
  }
}

// ---------- routing ----------
function render() {
  if (session) return;
  stopLoop();
  document.body.classList.add('menu');
  const route = location.hash.slice(1) || 'season';
  const ctx = { save, ui: uiState };
  setUnread(save.notices.filter(n => !n.read).length);
  const [name, ...rest] = route.split('-');
  if (name === 'garage') {
    ui.replaceChildren(garageScreen(save.player, !!save.season && save.season.phase !== 'done', { save: saveMarble, back: goBack }));
    return;
  }
  let markup: string;
  switch (name) {
    case 'leagues': markup = leaguesPage(lstate); if (lstate.leagues === null) void refreshLeagueList(); break;
    case 'standings': markup = standingsPage(ctx, rest[0] ? +rest[0] : undefined); break;
    case 'stats': markup = statsPage(ctx); break;
    case 'history': markup = historyPage(ctx, rest[0] ? +rest[0] : undefined) + (shared ? '' : dataCard()); break;
    case 'marble': markup = profilePage(ctx, rest.join('-')); break;
    case 'race': markup = racePage(ctx, +rest[0], +rest[1]); break;
    case 'alerts': markup = alertsPage(ctx); break;
    default: markup = hubPage(ctx);
  }
  const scroll = route === lastRoute ? ui.querySelector('.page')?.scrollTop ?? 0 : 0;
  ui.innerHTML = markup;
  if (name === 'season' || !name || !['leagues', 'standings', 'stats', 'history', 'marble', 'race', 'alerts'].includes(name)) {
    ui.querySelector('.page')?.prepend(html(leagueBar(shared?.league ?? null, lstate.members.length)));
  }
  if (name === 'history') ui.querySelector('.page')!.append(...[...ui.querySelectorAll('.data-card')]);
  ui.querySelectorAll<HTMLElement>('[data-pv]').forEach(el => el.replaceChildren(marblePreview(marbleOf(save, el.dataset.pv!), +el.dataset.size!, 1)));
  const pg = ui.querySelector('.page'); if (pg) pg.scrollTop = scroll;
  if (name === 'alerts' && save.notices.some(n => !n.read)) {
    save.notices.forEach(n => { n.read = true; });
    if (shared) localStorage.setItem(seenKey(shared.league.id), String(save.notices.length)); else persist();
  }
  lastRoute = route;
}
function goBack() { if (history.length > 1) history.back(); else location.hash = '#season'; }
addEventListener('hashchange', render);

function dataCard() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches;
  return `<section class="card data-card"><h3>Your data</h3>
    <p class="sub">Everything is saved on this device. Back it up to a file to move it or keep it safe.</p>
    ${installPrompt ? '<button type="button" class="pill-btn wide" data-act="install">Install app</button>' : ''}
    ${ios ? '<p class="sub">To install: tap Share, then <b>Add to Home Screen</b>.</p>' : ''}
    <div class="row"><button type="button" class="pill-btn" data-act="backup">Back up progress</button><label class="pill-btn">Restore<input type="file" accept="application/json,.json" data-act="restore" hidden></label></div>
    <button type="button" class="pill-btn wide danger" data-act="clear">Clear history…</button></section>`;
}

/** Your marble's look or stars changed: on this device for solo, on the server for a league. */
async function saveMarble(p: PlayerMarble, quiet = false) {
  if (shared) {
    try {
      await shared.backend.updateMarble(shared.league.id, shared.view.myId, { name: p.name, color: p.color, accent: p.accent, pattern: p.pattern, stats: p.stats });
      await reloadShared();
    } catch (err) { notice((err as Error).message); return; }
  } else { solo.player = p; save = solo; persist(); }
  if (!quiet) { notice('Marble saved'); goBack(); } else render();
}

// ---------- actions ----------
ui.addEventListener('submit', e => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('form[data-form]');
  if (!form) return;
  e.preventDefault();
  void submitLeagueForm(form.dataset.form as 'create' | 'join', form);
});
ui.addEventListener('click', async e => {
  const t = e.target as HTMLElement;
  const th = t.closest<HTMLElement>('th[data-col]');
  if (th) { const id = th.closest<HTMLElement>('table')!.dataset.id!, c = +th.dataset.col!; uiState.sort[id] = uiState.sort[id] === c ? undefined : c; render(); return; }
  const tog = t.closest<HTMLElement>('[data-tog] button');
  if (tog) { const k = tog.parentElement!.dataset.tog as 'scope' | 'h2h'; uiState[k] = tog.dataset.v as 'season' | 'all'; render(); return; }
  const star = t.closest<HTMLElement>('.statlist[data-owner] [data-stat]');
  if (star) {
    const id = star.closest<HTMLElement>('.statlist')!.dataset.owner!, i = +star.dataset.stat!, v = +star.dataset.v!;
    const cur = [...marbleOf(save, id).stats]; cur[i] = v;
    if (id === PLAYER_ID) await saveMarble({ ...save.player, stats: cur }, true);
    else if (!shared) { solo.tuning[id] = cur; persist(); render(); }
    return;
  }
  const b = t.closest<HTMLElement>('[data-act]');
  if (!b || b.tagName === 'INPUT') return;
  switch (b.dataset.act) {
    case 'new-season': await startNewSeason(); break;
    case 'watch': watchNext(); break;
    case 'sim': await simMany(+b.dataset.n!); break;
    case 'replay': replay(+b.dataset.s!, +b.dataset.id!); break;
    case 'backup': backup(); break;
    case 'clear': confirmClear(); break;
    case 'reset-stats': {
      const id = b.dataset.id!;
      if (id === PLAYER_ID) await saveMarble({ ...save.player, stats: [3, 3, 3, 3, 3, 3] }, true);
      else if (!shared) { delete solo.tuning[id]; persist(); render(); }
      break;
    }
    case 'install': if (installPrompt) { await installPrompt.prompt(); installPrompt = null; render(); } break;
    case 'lg-solo': goSolo(); break;
    case 'lg-open': await openLeague(b.dataset.id!); break;
    case 'lg-copy': try { await navigator.clipboard.writeText(b.dataset.code!); notice('Invite code copied'); } catch { notice(`Invite code: ${b.dataset.code}`); } break;
  }
});
ui.addEventListener('change', async e => {
  const inp = e.target as HTMLInputElement;
  if (inp.dataset.act !== 'restore' || !inp.files?.[0]) return;
  try { solo = save = sanitize(JSON.parse(await inp.files[0].text())); persist(); notice('Progress restored'); render(); }
  catch { notice('That file is not a Marble Racer backup'); }
});

async function startNewSeason() {
  if (shared) {
    const s = newSeason(save);
    try {
      await shared.backend.addSeason(shared.league.id, toServer({ n: s.n, seed: newSeed(), trackOrder: s.trackOrder, ids: idsOf(save), fixtures: s.fixtures }, shared.view.myId));
      await reloadShared();
    } catch (err) { notice((err as Error).message); }
  } else { solo.season = newSeason(solo); persist(); }
  location.hash = '#season'; render();
}

/** Wipe seasons, races, records and alerts. Your marble and any star tuning stay unless you choose otherwise. */
function confirmClear() {
  const races = solo.results.length, seasons = solo.archive.length + (solo.season && solo.season.phase !== 'done' ? 1 : 0);
  const m = html(`<div class="overlay" role="dialog" aria-modal="true" aria-labelledby="clr-t"><div class="ov-card">
    <h3 id="clr-t" class="num">Clear history?</h3>
    <p class="sub">This deletes ${races} race${races === 1 ? '' : 's'} across ${seasons} season${seasons === 1 ? '' : 's'}, every record and alert, and the season in progress. It can't be undone, so back up first if you might want it later.</p>
    <label class="chk"><input type="checkbox" class="also-tuning"> Also reset all marbles' physics stars</label>
    <p class="sub">Your marble's name and look are kept. Shared leagues are not affected.</p>
    <div class="row"><button type="button" class="pill-btn cancel">Cancel</button><button type="button" class="pill-btn danger go-clear">Clear history</button></div>
  </div></div>`);
  document.body.appendChild(m);
  $<HTMLButtonElement>('.cancel', m).focus();
  const close = () => m.remove();
  $('.cancel', m).addEventListener('click', close);
  m.addEventListener('click', e => { if (e.target === m) close(); });
  $('.go-clear', m).addEventListener('click', () => {
    solo.results = []; solo.archive = []; solo.notices = []; solo.noticeSeq = 0; solo.season = null;
    if ($<HTMLInputElement>('.also-tuning', m).checked) { solo.tuning = {}; solo.player.stats = [3, 3, 3, 3, 3, 3]; }
    persist(); close(); notice('History cleared');
    location.hash = '#season'; render();
  });
}

function backup() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(solo)], { type: 'application/json' }));
  a.download = `marble-racer-save-${new Date().toLocaleDateString('sv')}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- racing ----------
/** The season a fixture belongs to: stored on past results, otherwise the current season. */
const seasonOf = (fx: Fixture) => (fx as Partial<RaceResult>).season ?? save.season?.n ?? 1;
function fxInfo(fx: Fixture, mode: 'live' | 'replay') {
  const where = fx.phase === 'final' ? `Championship race ${fx.round}` : `R${fx.round} · MD${fx.day} · Race ${fx.slot}/5`;
  return `${mode === 'replay' ? 'Replay · ' : shared ? 'Live · ' : ''}${where} · ${trackById(fx.track).name}`;
}

/** Standing plus best/average time on this race's track, computed once per race. */
function cardInfo(fx: Fixture) {
  const s = save.season, track = trackById(fx.track);
  const table = s ? standingsAt(save, seasonOf(fx), fx) : [];
  const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
  const cache = new Map<string, { season: string; track: string }>();
  return (id: string) => {
    if (cache.has(id)) return cache.get(id)!;
    const i = table.findIndex(r => r.id === id), r = table[i];
    let season = s && r ? `${ord(i + 1)} in Season ${s.n} · ${r.pts} pts · ${r.w}-${r.p2}-${r.p3} (1st-2nd-3rd)` : 'No season in progress';
    if (s && s.phase !== 'regular' && s.finalists.includes(id)) season += ` · ${s.finalWins[id] ?? 0}/3 title wins`;
    const times = save.results.filter(x => x.track === fx.track).flatMap(x => x.entries.filter(e => e.m === id).map(e => e.t));
    const trackLine = times.length
      ? `${track.name}: best ${fmt(Math.min(...times))} · avg ${fmt(times.reduce((a, b) => a + b, 0) / times.length)} · ${times.length} race${times.length === 1 ? '' : 's'}`
      : `First race on ${track.name}`;
    const out = { season, track: trackLine };
    cache.set(id, out);
    return out;
  };
}

/** Every racer's stars as they are right now (locked in for a shared race when it starts). */
const currentRacers = (fx: Fixture) => Object.fromEntries(fx.marbles.map(id => [id, statsOf(save, id)]));
const startFor = (fx: Fixture) => shared?.view.data.starts.find(s => s.season === seasonOf(fx) && s.fixtureId === fx.id) ?? null;
const resultFor = (fx: Fixture) => save.results.find(r => r.season === seasonOf(fx) && r.id === fx.id && r.phase === fx.phase) ?? null;

function watchNext() {
  const fx = nextFixture(save);
  if (!fx) { exitRace(); return; }
  persist();
  if (shared) { const done = resultFor(fx); if (done) { startRace(done, 'replay', done); return; } }
  startRace(fx, 'live');
}

function replay(season: number, id: number) {
  const r = save.results.find(x => x.season === season && x.id === id);
  if (r) startRace(r, 'replay', r);
}

function startRace(fx: Fixture, mode: 'live' | 'replay', past?: RaceResult, racers?: Record<string, StatLine>, autoBegin = true) {
  const old = session?.sim;
  const st = shared && mode === 'live' ? startFor(fx) : null;
  if (shared && mode === 'live') racers ??= st?.racers ?? currentRacers(fx);
  const sim = makeSim(save, fx, past ?? (racers ? { ph: racers } as RaceResult : undefined));
  if (!view) {
    view = new View(canvas, sim);
    hud = new Hud(view);
    hud.onMenu = exitRace;
    hud.onSkip = skip;
    hud.onViewChange = v => { solo.settings.view = v; void writeSave(solo); };
  } else view.bind(sim);
  if (old && old !== sim) old.free();
  hud!.cardFor = cardInfo(fx);
  const table = save.season ? standingsAt(save, seasonOf(fx), fx) : [];
  hud!.rankFor = id => { const i = table.findIndex(r => r.id === id); return i >= 0 && table[i].races ? ord(i + 1) : ''; };
  hud!.bind(sim, fxInfo(fx, mode));
  hud!.setView(solo.settings.view);
  const back = session?.back ?? (location.hash || '#season');
  session = { fx, mode, sim, before: ranksOf(standingsAt(save, seasonOf(fx), fx)), back, racers, startAt: null };
  if (shared && mode === 'live') {
    // Start asks the server; the first tap anywhere wins and starts the race for everyone watching.
    hud!.onGo = async () => {
      hud!.status('Starting…');
      try { await beginShared(await shared!.backend.startRace(shared!.league.id, seasonOf(fx), toServer(fx, shared!.view.myId), toServer(session!.racers!, shared!.view.myId)).then(r => swapIds(r, shared!.view.myId, PLAYER_ID))); }
      catch (err) { hud!.status(null); notice((err as Error).message); }
    };
    if (st && autoBegin) void beginShared(st);
  }
  sim.on('done', () => setTimeout(() => finishRace(sim), skipping ? 300 : 1400));
  document.body.classList.remove('menu');
  ui.replaceChildren(hud!.root); hud!.root.hidden = false;
  startLoop();
}

/** Seconds since this shared race started, on the server's clock. */
const sharedElapsed = () => (shared!.clock.now() - session!.startAt!) / 1000;

/**
 * A shared race has started (by you or anyone else). Run the physics up to the server's "now" as fast
 * as possible, then keep it in step with the server clock: everyone watching sees the same frame.
 */
async function beginShared(st: StartRow) {
  if (!session || session.startAt != null || !shared) return;
  if (JSON.stringify(st.racers) !== JSON.stringify(session.racers)) {
    // someone else started it first with slightly different stars: rebuild with theirs
    startRace(session.fx, 'live', undefined, st.racers, false);
  }
  const s = session!;
  s.startAt = st.startedAt;
  s.sim.start();
  if (sharedElapsed() > 1) {
    s.catching = true;
    hud!.status('Catching up…');
    while (s.sim.state !== 'done' && s.sim.t < sharedElapsed() - 0.05 && session === s) {
      s.sim.advanceTo(sharedElapsed(), 400);
      await new Promise(r => setTimeout(r, 0));
    }
    s.catching = false;
    hud!.hideGo();
    view?.snapCamera();
  } else hud!.hideGo();
}

async function skip() {
  if (!session || skipping || session.sim.state === 'done') return;
  if (shared && session.mode === 'live' && session.startAt == null) { notice('Start the race first'); return; }
  skipping = true; hud!.skipping(true);
  await simulate(session.sim);
  skipping = false; hud!.skipping(false);
}

async function finishRace(sim: Sim) {
  if (!session || session.sim !== sim) return;
  const { fx, mode, before } = session;
  const entries = sim.results();
  let ev: ApplyOutcome;
  let shown = entries, note = '';
  if (mode === 'live' && shared) {
    const res: RaceResult = { ...fx, season: seasonOf(fx), at: shared.clock.now(), entries, lc: sim.leadChanges, ph: session.racers, eng: ENGINE };
    const prev = save.results.filter(r => r.at < res.at);
    ev = { notices: detectRecords(save, prev, res).map((n, i) => ({ ...n, id: i, read: false })), pbs: personalBests(prev, res) };
    try { await shared.backend.submitResult(shared.league.id, toServer(res, shared.view.myId)); await reloadShared(); }
    catch (err) { notice(`Couldn't save the result: ${(err as Error).message}`); }
  } else if (mode === 'live') { ev = applyResult(save, fx, entries, sim.leadChanges); persist(); }
  else {
    // A replay always reports the official result. Flag it if the replay played out differently.
    const official = fx as RaceResult, idx = save.results.indexOf(official);
    const key = (e: { m: string; t: number }[]) => e.map(x => `${x.m}:${x.t}`).join();
    shown = official.entries;
    note = key(entries) === key(official.entries)
      ? 'The replay matched the official result exactly.'
      : official.eng ? 'This replay did not match the official result. Official result shown.'
      : 'Recorded before replays were fixed, so this replay played out differently. Official result shown.';
    ev = { notices: [], pbs: idx >= 0 ? personalBests(save.results.slice(0, idx), official) : [] };
  }
  if (!session || session.sim !== sim) return;
  ui.querySelector('.results')?.remove();
  const n = seasonOf(fx), raced = save.results.find(r => r.season === n && r.id === fx.id && r.phase === fx.phase);
  const after = ranksOf(standingsAt(save, n, fx, raced));
  ui.appendChild(raceSheet(save, fx, shown, before, after, mode, ev, note, {
    next: watchNext,
    hub: () => { const back = session?.mode === 'replay' ? session.back : '#season'; exitRace(); location.hash = back; render(); },
  }));
}

function exitRace() {
  stopLoop(); skipping = false;
  session = null;
  render();
}

async function simMany(n: number) {
  const ov = simOverlay();
  let records = 0;
  document.body.appendChild(ov.el);
  try {
    for (let i = 0; i < n; i++) {
      if (shared) await reloadShared();
      const fx = nextFixture(save);
      if (!fx) break;
      const label = fx.phase === 'final' ? `Championship race ${fx.round}` : `Race ${fx.id} of 90`;
      let entries, lc, ev: Partial<ApplyOutcome> = {};
      if (shared) {
        // a simulated race in a league is still started on the server, so anyone watching sees it live
        const me = shared.view.myId;
        const st = startFor(fx) ?? swapIds(await shared.backend.startRace(shared.league.id, seasonOf(fx), toServer(fx, me), toServer(currentRacers(fx), me)), me, PLAYER_ID);
        const sim = makeSim(save, fx, { ph: st.racers } as RaceResult);
        const res = await simulate(sim, f => ov.set(`Race ${i + 1} of ${n} · ${trackById(fx.track).name}`, label, (i + f) / n));
        sim.free();
        ({ entries, lc } = res);
        const result: RaceResult = { ...fx, season: seasonOf(fx), at: shared.clock.now(), entries, lc, ph: st.racers, eng: ENGINE };
        const notes = detectRecords(save, save.results, result);
        records += notes.length;
        await shared.backend.submitResult(shared.league.id, toServer(result, me));
        ev = { notices: notes.map((x, k) => ({ ...x, id: k, read: false })) };
      } else {
        const sim = makeSim(save, fx);
        const res = await simulate(sim, f => ov.set(`Race ${i + 1} of ${n} · ${trackById(fx.track).name}`, label, (i + f) / n));
        sim.free();
        ({ entries, lc } = res);
        ev = applyResult(save, fx, entries, lc);
        persist();
        records += ev.notices!.length;
      }
      const w = marbleOf(save, entries[0].m), me = entries.find(x => x.m === PLAYER_ID);
      ov.last(ev.notices?.length ? `Record! ${ev.notices[0].title}` : `${label}: ${w.name} won${me ? ` · you were ${ord(me.p)}` : ''}`);
      if (ev.finalsStarted) { notice('Regular season complete. Championship next!'); break; }
      if (ev.champion) { notice(`${marbleOf(save, ev.champion).name} wins the championship!`); break; }
      if (ov.stopped) break;
    }
  } catch (err) {
    notice((err as Error).message);
  } finally {
    if (shared) await reloadShared().catch(() => {});
    ov.el.remove();
    render();
    if (records) setTimeout(() => notice(`${records} new record${records === 1 ? '' : 's'} · see Alerts`), 400);
  }
}

// ---------- loop ----------
function frame(t: number) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  const s = session!;
  if (!skipping && !s.catching) {
    if (shared && s.mode === 'live') { if (s.startAt != null) s.sim.advanceTo(sharedElapsed(), 60); }
    else s.sim.update(dt);
  }
  view!.render(dt); hud!.update(dt);
  raf = requestAnimationFrame(frame);
}
function startLoop() { cancelAnimationFrame(raf); last = performance.now(); view!.snapCamera(); raf = requestAnimationFrame(frame); }
function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
addEventListener('resize', () => view?.resize());
document.addEventListener('visibilitychange', () => { if (!document.hidden && shared) void shared.clock.sync(3); });

// ---------- boot ----------
(async () => {
  await Promise.all([
    RAPIER.init(),
    Promise.race([document.fonts.load('64px Bungee'), new Promise(r => setTimeout(r, 1500))]).catch(() => {}),
  ]);
  solo = save = await loadSave();
  void requestPersistence();
  const active = localStorage.getItem('active-league');
  if (active) await openLeague(active, true);
  render();
  if (params.has('debug')) {
    Object.assign(window, { __mr: { save: () => save, sim: () => session?.sim, session: () => session, shared: () => shared, simMany, watchNext, ff: (s: number) => session?.sim.fastForward(s), render } });
  }
})();
