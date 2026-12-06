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
import { $, html } from './ui/dom';
import { ord, setUnread } from './ui/parts';
import { loadSave, writeSave, requestPersistence, sanitize, type Fixture, type RaceResult, type SaveData } from './core/save';
import { applyResult, newSeason, nextFixture, ranksOf, standingsAt, type ApplyOutcome } from './league/league';
import { personalBests } from './league/records';
import { makeSim, marbleOf, simulate } from './league/runner';

const ui = $('#ui'), canvas = $<HTMLCanvasElement>('#c');
let save: SaveData;
const uiState: UiState = { scope: 'season', h2h: 'season', sort: {} };
let view: View | null = null, hud: Hud | null = null;
let raf = 0, last = 0, skipping = false, lastRoute = '';
let session: { fx: Fixture; mode: 'live' | 'replay'; sim: Sim; before: Map<string, number>; back: string } | null = null;
let installPrompt: (Event & { prompt(): Promise<void> }) | null = null;

registerSW({ immediate: true });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e as typeof installPrompt; });

const persist = () => void writeSave(save);
function notice(msg: string) {
  const n = html(`<div class="notice" role="status"></div>`); n.textContent = msg;
  document.body.appendChild(n); setTimeout(() => n.remove(), 3200);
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
    ui.replaceChildren(garageScreen(save.player, !!save.season && save.season.phase !== 'done', {
      save: p => { save.player = p; persist(); notice('Marble saved'); goBack(); },
      back: goBack,
    }));
    return;
  }
  let markup: string;
  switch (name) {
    case 'standings': markup = standingsPage(ctx, rest[0] ? +rest[0] : undefined); break;
    case 'stats': markup = statsPage(ctx); break;
    case 'history': markup = historyPage(ctx, rest[0] ? +rest[0] : undefined) + dataCard(); break;
    case 'marble': markup = profilePage(ctx, rest.join('-')); break;
    case 'race': markup = racePage(ctx, +rest[0], +rest[1]); break;
    case 'alerts': markup = alertsPage(ctx); break;
    default: markup = hubPage(ctx);
  }
  const scroll = route === lastRoute ? ui.querySelector('.page')?.scrollTop ?? 0 : 0;
  ui.innerHTML = markup;
  if (name === 'history') ui.querySelector('.page')!.append(...[...ui.querySelectorAll('.data-card')]);
  ui.querySelectorAll<HTMLElement>('[data-pv]').forEach(el => el.replaceChildren(marblePreview(marbleOf(save, el.dataset.pv!), +el.dataset.size!, 1)));
  const pg = ui.querySelector('.page'); if (pg) pg.scrollTop = scroll;
  if (name === 'alerts' && save.notices.some(n => !n.read)) { save.notices.forEach(n => { n.read = true; }); persist(); }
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

// ---------- actions ----------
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
    if (id === 'you') save.player.stats = cur; else save.tuning[id] = cur;
    persist(); render(); return;
  }
  const b = t.closest<HTMLElement>('[data-act]');
  if (!b || b.tagName === 'INPUT') return;
  switch (b.dataset.act) {
    case 'new-season': save.season = newSeason(save); persist(); location.hash = '#season'; render(); break;
    case 'watch': watchNext(); break;
    case 'sim': await simMany(+b.dataset.n!); break;
    case 'replay': replay(+b.dataset.s!, +b.dataset.id!); break;
    case 'backup': backup(); break;
    case 'clear': confirmClear(); break;
    case 'reset-stats': { const id = b.dataset.id!; if (id === 'you') save.player.stats = [3, 3, 3, 3, 3, 3]; else delete save.tuning[id]; persist(); render(); break; }
    case 'install': if (installPrompt) { await installPrompt.prompt(); installPrompt = null; render(); } break;
  }
});
ui.addEventListener('change', async e => {
  const inp = e.target as HTMLInputElement;
  if (inp.dataset.act !== 'restore' || !inp.files?.[0]) return;
  try { save = sanitize(JSON.parse(await inp.files[0].text())); persist(); notice('Progress restored'); render(); }
  catch { notice('That file is not a Marble Racer backup'); }
});

/** Wipe seasons, races, records and alerts. Your marble and any star tuning stay unless you choose otherwise. */
function confirmClear() {
  const races = save.results.length, seasons = save.archive.length + (save.season && save.season.phase !== 'done' ? 1 : 0);
  const m = html(`<div class="overlay" role="dialog" aria-modal="true" aria-labelledby="clr-t"><div class="ov-card">
    <h3 id="clr-t" class="num">Clear history?</h3>
    <p class="sub">This deletes ${races} race${races === 1 ? '' : 's'} across ${seasons} season${seasons === 1 ? '' : 's'}, every record and alert, and the season in progress. It can't be undone, so back up first if you might want it later.</p>
    <label class="chk"><input type="checkbox" class="also-tuning"> Also reset all marbles' physics stars</label>
    <p class="sub">Your marble's name and look are kept.</p>
    <div class="row"><button type="button" class="pill-btn cancel">Cancel</button><button type="button" class="pill-btn danger go-clear">Clear history</button></div>
  </div></div>`);
  document.body.appendChild(m);
  $<HTMLButtonElement>('.cancel', m).focus();
  const close = () => m.remove();
  $('.cancel', m).addEventListener('click', close);
  m.addEventListener('click', e => { if (e.target === m) close(); });
  $('.go-clear', m).addEventListener('click', () => {
    save.results = []; save.archive = []; save.notices = []; save.noticeSeq = 0; save.season = null;
    if ($<HTMLInputElement>('.also-tuning', m).checked) { save.tuning = {}; save.player.stats = [3, 3, 3, 3, 3, 3]; }
    persist(); close(); notice('History cleared');
    location.hash = '#season'; render();
  });
}

function backup() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(save)], { type: 'application/json' }));
  a.download = `marble-racer-save-${new Date().toLocaleDateString('sv')}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- racing ----------
/** The season a fixture belongs to: stored on past results, otherwise the current season. */
const seasonOf = (fx: Fixture) => (fx as Partial<RaceResult>).season ?? save.season?.n ?? 1;
function fxInfo(fx: Fixture, mode: 'live' | 'replay') {
  const where = fx.phase === 'final' ? `Championship race ${fx.round}` : `R${fx.round} · MD${fx.day} · Race ${fx.slot}/5`;
  return `${mode === 'replay' ? 'Replay · ' : ''}${where} · ${trackById(fx.track).name}`;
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

function watchNext() {
  const fx = nextFixture(save);
  if (!fx) { exitRace(); return; }
  persist();
  startRace(fx, 'live');
}

function replay(season: number, id: number) {
  const r = save.results.find(x => x.season === season && x.id === id);
  if (r) startRace(r, 'replay', r);
}

function startRace(fx: Fixture, mode: 'live' | 'replay', past?: RaceResult) {
  const old = session?.sim;
  const sim = makeSim(save, fx, past);
  if (!view) {
    view = new View(canvas, sim);
    hud = new Hud(view);
    hud.onMenu = exitRace;
    hud.onSkip = skip;
    hud.onViewChange = v => { save.settings.view = v; persist(); };
  } else view.bind(sim);
  old?.free();
  hud!.cardFor = cardInfo(fx);
  const table = save.season ? standingsAt(save, seasonOf(fx), fx) : [];
  hud!.rankFor = id => { const i = table.findIndex(r => r.id === id); return i >= 0 && table[i].races ? ord(i + 1) : ''; };
  hud!.bind(sim, fxInfo(fx, mode));
  hud!.setView(save.settings.view);
  const back = location.hash || '#season';
  session = { fx, mode, sim, before: ranksOf(standingsAt(save, seasonOf(fx), fx)), back };
  sim.on('done', () => setTimeout(() => finishRace(sim), skipping ? 300 : 1400));
  document.body.classList.remove('menu');
  ui.replaceChildren(hud!.root); hud!.root.hidden = false;
  startLoop();
}

async function skip() {
  if (!session || skipping || session.sim.state === 'done') return;
  skipping = true; hud!.skipping(true);
  await simulate(session.sim);
  skipping = false; hud!.skipping(false);
}

function finishRace(sim: Sim) {
  if (!session || session.sim !== sim) return;
  const { fx, mode, before } = session;
  const entries = sim.results();
  let ev: ApplyOutcome;
  let shown = entries, note = '';
  if (mode === 'live') { ev = applyResult(save, fx, entries, sim.leadChanges); persist(); }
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
      const fx = nextFixture(save);
      if (!fx) break;
      const label = fx.phase === 'final' ? `Championship race ${fx.round}` : `Race ${fx.id} of 90`;
      const sim = makeSim(save, fx);
      const res = await simulate(sim, f => ov.set(`Race ${i + 1} of ${n} · ${trackById(fx.track).name}`, label, (i + f) / n));
      sim.free();
      const ev = applyResult(save, fx, res.entries, res.lc);
      persist();
      const w = marbleOf(save, res.entries[0].m), me = res.entries.find(x => x.m === 'you');
      records += ev.notices.length;
      ov.last(ev.notices.length ? `Record! ${ev.notices[0].title}` : `${label}: ${w.name} won${me ? ` · you were ${ord(me.p)}` : ''}`);
      if (ev.finalsStarted) { notice('Regular season complete. Championship next!'); break; }
      if (ev.champion) { notice(`${marbleOf(save, ev.champion).name} wins the championship!`); break; }
      if (ov.stopped) break;
    }
  } finally {
    ov.el.remove();
    render();
    if (records) setTimeout(() => notice(`${records} new record${records === 1 ? '' : 's'} · see Alerts`), 400);
  }
}

// ---------- loop ----------
function frame(t: number) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  const sim = session!.sim;
  if (!skipping) sim.update(dt);
  view!.render(dt); hud!.update(dt);
  raf = requestAnimationFrame(frame);
}
function startLoop() { cancelAnimationFrame(raf); last = performance.now(); view!.snapCamera(); raf = requestAnimationFrame(frame); }
function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
addEventListener('resize', () => view?.resize());

// ---------- boot ----------
(async () => {
  await Promise.all([
    RAPIER.init(),
    Promise.race([document.fonts.load('64px Bungee'), new Promise(r => setTimeout(r, 1500))]).catch(() => {}),
  ]);
  save = await loadSave();
  void requestPersistence();
  render();
  if (new URLSearchParams(location.search).has('debug')) {
    Object.assign(window, { __mr: { save: () => save, sim: () => session?.sim, simMany, watchNext, ff: (s: number) => session?.sim.fastForward(s), render } });
  }
})();
