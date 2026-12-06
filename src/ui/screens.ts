import type { Pattern, TraitId } from '../core/types';
import { PATTERNS, TRAITS, TRAIT_IDS } from '../core/types';
import type { Fixture, PlayerMarble, SaveData } from '../core/save';
import { FINAL_WINS_NEEDED, SCORING } from '../core/save';
import type { RaceEntry } from '../game/sim';
import { ACCENTS, COLORS, marblePreview } from '../game/marbles';
import { trackById } from '../game/tracks';
import { PLAYER_ID } from '../league/roster';
import { marbleOf } from '../league/runner';
import { NOTICE_LABEL, type Notice } from '../league/records';
import { $, esc, html } from './dom';
import { dot, ord, pips, sec } from './parts';

// ---------- Garage ----------
export function garageScreen(look: PlayerMarble, seasonActive: boolean, h: { save(l: PlayerMarble): void; back(): void }) {
  const draft: PlayerMarble = { ...look };
  const sw = (list: string[], key: 'color' | 'accent') => list.map(c => `<button type="button" class="sw" data-k="${key}" data-v="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('');
  const el = html(`<div class="screen garage">
    <header class="bar"><button type="button" class="pill-btn back">Back</button><h2>Your marble</h2><span></span></header>
    <div class="pv big"></div>
    <label class="field"><span>Name</span><input type="text" maxlength="12" autocomplete="off" spellcheck="false"></label>
    <div class="field"><span>Colour</span><div class="swatches">${sw(COLORS, 'color')}</div></div>
    <div class="field"><span>Accent</span><div class="swatches">${sw(ACCENTS, 'accent')}</div></div>
    <div class="field"><span>Pattern</span><div class="seg">${PATTERNS.map(p => `<button type="button" data-p="${p.id}">${p.label}</button>`).join('')}</div></div>
    <div class="field"><span>Racing style</span><div class="traits">${TRAIT_IDS.map(t => `<button type="button" data-t="${t}"><b>${TRAITS[t].label}</b><small>${TRAITS[t].desc}</small></button>`).join('')}</div>
      ${seasonActive ? '<small class="note">Changing style mid-season affects your remaining races. Past results stay as they were.</small>' : ''}</div>
    <button type="button" class="cta save">Save marble</button>
  </div>`);
  const input = $<HTMLInputElement>('input', el);
  input.value = draft.name;
  const refresh = () => {
    $('.pv', el).replaceChildren(marblePreview(draft, 160));
    el.querySelectorAll<HTMLButtonElement>('.sw').forEach(b => b.setAttribute('aria-pressed', String(draft[b.dataset.k as 'color' | 'accent'] === b.dataset.v)));
    el.querySelectorAll<HTMLButtonElement>('[data-p]').forEach(b => b.setAttribute('aria-pressed', String(draft.pattern === b.dataset.p)));
    el.querySelectorAll<HTMLButtonElement>('[data-t]').forEach(b => b.setAttribute('aria-pressed', String(draft.trait === b.dataset.t)));
  };
  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    if (b.classList.contains('sw')) draft[b.dataset.k as 'color' | 'accent'] = b.dataset.v!;
    else if (b.dataset.p) draft.pattern = b.dataset.p as Pattern;
    else if (b.dataset.t) draft.trait = b.dataset.t as TraitId;
    else return;
    refresh();
  });
  input.addEventListener('input', () => { draft.name = input.value; });
  $('.back', el).addEventListener('click', h.back);
  $('.save', el).addEventListener('click', () => { draft.name = input.value.trim().slice(0, 12) || 'You'; h.save(draft); });
  refresh();
  return el;
}

// ---------- After a race ----------
export function raceSheet(save: SaveData, fx: Fixture, entries: RaceEntry[], before: Map<string, number>, after: Map<string, number>,
  mode: 'live' | 'replay', ev: { champion?: string; finalsStarted?: boolean; notices: Notice[]; pbs: { m: string; t: number; prev: number }[] }, h: { next(): void; hub(): void }) {
  const w = entries[0].t, s = save.season;
  const me = entries.find(e => e.m === PLAYER_ID);
  let head = `<p class="lbl">${mode === 'replay' ? 'Replay · ' : ''}${esc(trackById(fx.track).name)} · ${fx.phase === 'final' ? `Championship race ${fx.round}` : `Race ${fx.id} of 90`}</p>`;
  if (ev.champion) head += `<h2 class="num big-win">${esc(marbleOf(save, ev.champion).name)} wins the title!</h2>`;
  else if (me) head += `<h2 class="num big-win p${Math.min(me.p, 4)}">You finished ${ord(me.p)}</h2>`;
  else head += `<h2 class="num big-win">${esc(marbleOf(save, entries[0].m).name)} wins</h2>`;
  const rows = entries.map(e => {
    const m = marbleOf(save, e.m), b = before.get(e.m) ?? 0, a = after.get(e.m) ?? 0, mv = b - a;
    const right = fx.phase === 'regular'
      ? `<em>+${SCORING[e.p - 1]}</em><small class="mv ${mv > 0 ? 'up' : mv < 0 ? 'down' : ''}">${ord(a)}${mv > 0 ? ' ▲' + mv : mv < 0 ? ' ▼' + -mv : ''}</small>`
      : `<span>${pips(s?.finalWins[e.m] ?? 0, FINAL_WINS_NEEDED)}</span>`;
    return `<li class="${e.m === PLAYER_ID ? 'me' : ''}"><b class="num">${e.p}</b>${dot(m.color)}<span class="nm">${esc(m.name)}</span><span class="tm">${e.p === 1 ? sec(e.t) : '+' + (e.t - w).toFixed(2)}</span>${mode === 'live' ? right : ''}</li>`;
  }).join('');
  const note = ev.finalsStarted ? '<p class="sub hl">Regular season over. The top 5 head to the championship.</p>' : '';
  const pbs = ev.pbs.length ? `<div class="pbs"><h4>New personal bests</h4><ul>${ev.pbs.map(b => { const m = marbleOf(save, b.m); return `<li class="${b.m === PLAYER_ID ? 'me' : ''}">${dot(m.color)}<span>${esc(m.name)}</span><b>${sec(b.t)}</b><em>−${(b.prev - b.t).toFixed(2)}s</em></li>`; }).join('')}</ul></div>` : '';
  const recs = ev.notices.filter(n => n.kind !== 'pb');
  const recHtml = recs.length ? `<div class="recs-broken"><h4>Records broken</h4><ul>${recs.map(n => `<li><small>${NOTICE_LABEL[n.kind]}</small><b>${esc(n.title)}</b><span>${esc(n.body)}</span></li>`).join('')}</ul></div>` : '';
  const el = html(`<div class="sheet results">${head}<ol>${rows}</ol>${note}${recHtml}${pbs}
    <div class="row">${mode === 'live' && !ev.champion && s?.phase !== 'done' ? '<button type="button" class="pill-btn watch">Watch</button><button type="button" class="cta next">Next race</button>' : '<button type="button" class="cta next">Continue</button>'}</div>
    <button type="button" class="link hub">${mode === 'live' ? 'Season hub' : 'Back'}</button></div>`);
  el.querySelector('.watch')?.addEventListener('click', () => el.classList.toggle('peek'));
  $('.next', el).addEventListener('click', mode === 'live' && !ev.champion && s?.phase !== 'done' ? h.next : h.hub);
  $('.hub', el).addEventListener('click', h.hub);
  return el;
}

// ---------- Simulating several races ----------
export function simOverlay() {
  const el = html(`<div class="overlay" role="dialog" aria-label="Simulating races"><div class="ov-card">
    <p class="lbl ov-what">Simulating…</p><h3 class="ov-title num"></h3>
    <div class="bar"><i></i></div><p class="sub ov-last"></p>
    <button type="button" class="pill-btn ov-stop">Stop after this race</button></div></div>`);
  let stopped = false;
  $('.ov-stop', el).addEventListener('click', () => { stopped = true; $('.ov-stop', el).textContent = 'Stopping…'; });
  return {
    el,
    get stopped() { return stopped; },
    set(what: string, title: string, frac: number) { $('.ov-what', el).textContent = what; $('.ov-title', el).textContent = title; ($('.bar i', el)).style.width = (frac * 100).toFixed(1) + '%'; },
    last(text: string) { $('.ov-last', el).textContent = text; },
  };
}
