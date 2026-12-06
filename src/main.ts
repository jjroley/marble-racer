import '@fontsource/bungee/400.css';
import '@fontsource/rubik/400.css';
import '@fontsource/rubik/600.css';
import '@fontsource/rubik/800.css';
import './styles.css';
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { registerSW } from 'virtual:pwa-register';
import { Sim, type RacerDef } from './game/sim';
import { View } from './game/view';
import { SUNSET_SPEEDWAY } from './game/tracks';
import { RIVALS } from './game/marbles';
import { Hud } from './ui/hud';
import { garageScreen, homeScreen, resultsSheet } from './ui/screens';
import { $, html } from './ui/dom';
import { loadSave, writeSave, recordRace, requestPersistence, sanitize, POINTS, type SaveData } from './core/save';
import { makeRng, newSeed, shuffle } from './core/rng';

const TRACK = SUNSET_SPEEDWAY;
const ui = $('#ui'), canvas = $<HTMLCanvasElement>('#c');
let save: SaveData;
let sim: Sim | null = null, view: View | null = null, hud: Hud | null = null;
let raf = 0, last = 0;
let installPrompt: (Event & { prompt(): Promise<void> }) | null = null;

registerSW({ immediate: true });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e as typeof installPrompt; if (document.body.classList.contains('menu')) showHome(); });

function notice(msg: string) {
  const n = html(`<div class="notice" role="status"></div>`); n.textContent = msg;
  document.body.appendChild(n); setTimeout(() => n.remove(), 3200);
}

// ---------- screens ----------
function showHome() {
  stopLoop();
  document.body.classList.add('menu');
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches && !(navigator as { standalone?: boolean }).standalone;
  const trackLen = Math.round(sim?.end ?? 356);
  ui.replaceChildren(homeScreen(save, `${TRACK.name} · ${trackLen} m · 5 marbles`, {
    race: startRace,
    garage: showGarage,
    backup,
    restore,
    install: installPrompt ? async () => { await installPrompt!.prompt(); installPrompt = null; showHome(); } : undefined,
    iosHint: ios,
  }));
}

function showGarage() {
  ui.replaceChildren(garageScreen(save.player, {
    back: showHome,
    save: look => { save.player = look; void writeSave(save); notice('Marble saved'); showHome(); },
  }));
}

function startRace() {
  const seed = newSeed(), rng = makeRng(seed), me = save.player;
  const rivals = shuffle(RIVALS.filter(r => r.name.toLowerCase() !== me.name.toLowerCase() && r.color !== me.color), rng).slice(0, 4);
  const defs: RacerDef[] = [{ ...me, isPlayer: true }, ...rivals.map(r => ({ ...r, isPlayer: false }))];
  const old = sim;
  const current = sim = new Sim(TRACK, defs, seed);
  if (!view) {
    view = new View(canvas, current);
    hud = new Hud(view);
    hud.onMenu = showHome;
    hud.onViewChange = v => { save.settings.view = v; void writeSave(save); };
  } else view.bind(current);
  old?.free();
  hud!.bind(current);
  hud!.setView(save.settings.view);
  current.on('done', () => setTimeout(() => finishRace(current), 1600));
  document.body.classList.remove('menu');
  ui.replaceChildren(hud!.root); hud!.root.hidden = false;
  startLoop();
}

function finishRace(s: Sim) {
  if (s !== sim) return;
  const me = s.racers.find(r => r.isPlayer)!;
  const points = POINTS[me.place - 1] ?? 0;
  const newBest = save.stats.bestTime === null || me.time < save.stats.bestTime;
  recordRace(save, { at: Date.now(), track: TRACK.id, place: me.place, time: me.time, points, seed: s.seed });
  void writeSave(save);
  ui.querySelector('.results')?.remove();
  ui.appendChild(resultsSheet(s.order, me, points, newBest, { again: startRace, home: showHome }));
}

// ---------- backup ----------
function backup() {
  const blob = new Blob([JSON.stringify(save, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `marble-racer-save-${new Date().toLocaleDateString('sv')}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function restore(f: File) {
  try {
    const data = sanitize(JSON.parse(await f.text()));
    save = data; await writeSave(save); notice('Progress restored'); showHome();
  } catch { notice('That file is not a Marble Racer backup'); }
}

// ---------- loop ----------
function frame(t: number) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  sim!.update(dt); view!.render(dt); hud!.update(dt);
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
  showHome();
  if (new URLSearchParams(location.search).has('debug')) {
    Object.assign(window, { __mr: { sim: () => sim, race: startRace, home: showHome, ff: (sec: number) => sim?.fastForward(sec), go: () => sim?.start(), view: () => view, hud: () => hud, save: () => save } });
  }
})();
