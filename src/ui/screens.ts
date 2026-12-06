import type { Look, Pattern } from '../core/types';
import { PATTERNS } from '../core/types';
import type { SaveData } from '../core/save';
import type { Racer } from '../game/sim';
import { ACCENTS, COLORS, marblePreview } from '../game/marbles';
import { $, esc, fmtTime, html, ordinal } from './dom';

// ---------- Home ----------
export function homeScreen(save: SaveData, trackLine: string, h: { race(): void; garage(): void; backup(): void; restore(f: File): void; install?: () => void; iosHint: boolean }) {
  const s = save.stats;
  const el = html(`<div class="screen home">
    <h1 class="num title">Marble<br>Racer</h1>
    <section class="card me">
      <div class="pv"></div>
      <div class="me-text"><p class="lbl">Your marble</p><h2 class="me-name"></h2><button type="button" class="link edit">Customize</button></div>
    </section>
    <button type="button" class="cta race">Race</button>
    <p class="track-line">${esc(trackLine)}</p>
    <section class="stats">
      <div><b class="num">${s.races}</b><span>Races</span></div>
      <div><b class="num">${s.wins}</b><span>Wins</span></div>
      <div><b class="num">${s.podiums}</b><span>Podiums</span></div>
      <div><b class="num">${s.points}</b><span>Points</span></div>
    </section>
    <p class="best">${s.bestTime ? `Best time <b>${fmtTime(s.bestTime)}</b>` : 'Finish a race to set your best time'}</p>
    <section class="recent"><h3>Recent races</h3>
      ${save.history.length ? `<ol>${save.history.slice(0, 6).map(r => `<li><b class="num p${Math.min(r.place, 4)}">${ordinal(r.place)}</b><span>${fmtTime(r.time)}</span><em>+${r.points} pts</em><time>${new Date(r.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time></li>`).join('')}</ol>` : '<p class="empty">No races yet. Your results will show up here.</p>'}
    </section>
    <footer class="foot">
      ${h.install ? '<button type="button" class="pill-btn install">Install app</button>' : ''}
      ${h.iosHint ? '<p class="hint">To install: tap Share, then <b>Add to Home Screen</b>.</p>' : ''}
      <p class="hint">Progress is saved on this device.</p>
      <div class="row"><button type="button" class="pill-btn backup">Back up progress</button><label class="pill-btn restore">Restore<input type="file" accept="application/json,.json" hidden></label></div>
    </footer>
  </div>`);
  $('.me-name', el).textContent = save.player.name;
  $('.pv', el).appendChild(marblePreview(save.player, 84));
  $('.race', el).addEventListener('click', h.race);
  $('.edit', el).addEventListener('click', h.garage);
  $('.me .pv', el).addEventListener('click', h.garage);
  $('.backup', el).addEventListener('click', h.backup);
  $('.restore input', el).addEventListener('change', e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) h.restore(f); });
  if (h.install) $('.install', el).addEventListener('click', h.install);
  return el;
}

// ---------- Garage ----------
export function garageScreen(look: Look, h: { save(l: Look): void; back(): void }) {
  const draft: Look = { ...look };
  const sw = (list: string[], key: 'color' | 'accent') => list.map(c => `<button type="button" class="sw" data-k="${key}" data-v="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('');
  const el = html(`<div class="screen garage">
    <header class="bar"><button type="button" class="pill-btn back">Back</button><h2>Customize</h2><span></span></header>
    <div class="pv big"></div>
    <label class="field"><span>Name</span><input type="text" maxlength="12" autocomplete="off" spellcheck="false"></label>
    <div class="field"><span>Colour</span><div class="swatches">${sw(COLORS, 'color')}</div></div>
    <div class="field"><span>Accent</span><div class="swatches">${sw(ACCENTS, 'accent')}</div></div>
    <div class="field"><span>Pattern</span><div class="seg">${PATTERNS.map(p => `<button type="button" data-p="${p.id}">${p.label}</button>`).join('')}</div></div>
    <button type="button" class="cta save">Save marble</button>
  </div>`);
  const input = $<HTMLInputElement>('input', el);
  input.value = draft.name;
  const refresh = () => {
    $('.pv', el).replaceChildren(marblePreview(draft, 168));
    el.querySelectorAll<HTMLButtonElement>('.sw').forEach(b => b.setAttribute('aria-pressed', String(draft[b.dataset.k as 'color' | 'accent'] === b.dataset.v)));
    el.querySelectorAll<HTMLButtonElement>('.seg button').forEach(b => b.setAttribute('aria-pressed', String(draft.pattern === b.dataset.p)));
  };
  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    if (b.classList.contains('sw')) { draft[b.dataset.k as 'color' | 'accent'] = b.dataset.v!; refresh(); }
    else if (b.dataset.p) { draft.pattern = b.dataset.p as Pattern; refresh(); }
  });
  input.addEventListener('input', () => { draft.name = input.value; });
  $('.back', el).addEventListener('click', h.back);
  $('.save', el).addEventListener('click', () => { draft.name = input.value.trim().slice(0, 12) || 'You'; h.save(draft); });
  refresh();
  return el;
}

// ---------- Results ----------
export function resultsSheet(order: Racer[], player: Racer, points: number, newBest: boolean, h: { again(): void; home(): void }) {
  const w = order[0].time;
  const el = html(`<div class="sheet results">
    <p class="lbl">${esc(player.name)} finished</p>
    <div class="res-head"><h2 class="num place p${Math.min(player.place, 4)}">${ordinal(player.place)}</h2>
      <div><b class="num">+${points}</b><span>points</span>${newBest ? '<em class="badge">New best time</em>' : ''}</div></div>
    <ol>${order.map((r, k) => `<li class="${r.isPlayer ? 'me' : ''}"><b class="num">${k + 1}</b><i style="--c:${r.color}"></i><span>${esc(r.name)}</span><em>${k ? '+' + (r.time - w).toFixed(2) + 's' : fmtTime(r.time)}</em></li>`).join('')}</ol>
    <div class="row"><button type="button" class="pill-btn watch">Watch</button><button type="button" class="cta again">Race again</button></div>
    <button type="button" class="link home">Back to menu</button>
  </div>`);
  $('.again', el).addEventListener('click', h.again);
  $('.home', el).addEventListener('click', h.home);
  $('.watch', el).addEventListener('click', () => el.classList.toggle('peek'));
  return el;
}
