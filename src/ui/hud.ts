import type { Sim } from '../game/sim';
import type { View, CamView } from '../game/view';
import { $, esc, fmtTime, html, ordinal } from './dom';

/** In-race overlay: clock, standings, countdown, toasts, camera controls. */
export class Hud {
  /** Show a message in place of the Start button ("Starting…", "Catching up…"), or put Start back. */
  status(text: string | null) {
    const go = $<HTMLButtonElement>('.go', this.root);
    if (text === null) { go.disabled = false; go.textContent = 'Start race'; return; }
    go.hidden = false; go.disabled = true; go.textContent = text;
  }
  hideGo() { $('.go', this.root).hidden = true; }
  skipping(on: boolean) { const b = $<HTMLButtonElement>('.skip-btn', this.root); b.disabled = on; b.textContent = on ? 'Skipping…' : 'Skip'; }
  readonly root: HTMLElement;
  private sim!: Sim;
  private uiT = 0;
  private toastT = 0;
  onMenu = () => {};
  onSkip = () => {};
  /** What Start does. Shared leagues ask the server first. */
  onGo = () => this.sim.start();
  onViewChange = (_v: CamView) => {};
  /** Season standing and track times for a marble, shown while its camera is open. */
  cardFor: (id: string) => { season: string; track: string } | null = () => null;
  /** Short season standing shown next to each name, e.g. "7th". */
  rankFor: (id: string) => string = () => '';

  constructor(private view: View) {
    this.root = html(`<div class="race-ui" hidden>
      <section class="hud" aria-label="Standings">
        <div class="hud-top"><span class="num clock">0:00.0</span><span class="hud-btns"><button type="button" class="pill-btn skip-btn">Skip</button><button type="button" class="pill-btn menu-btn">Exit</button></span></div>
        <p class="fx-info"></p>
        <ol class="rows"></ol>
      </section>
      <div class="view" role="group" aria-label="Camera angle">
        <button type="button" data-v="chase"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3 18l9-12 9 12"/><path d="M8 18h8"/></svg>Chase</button>
        <button type="button" data-v="top"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="12" cy="12" r="3"/></svg>Top</button>
      </div>
      <div class="toast" role="status"><i></i><span></span></div>
      <div class="mid"><button type="button" class="go">Start race</button><div class="count num" hidden></div></div>
      <section class="mcard" hidden aria-live="polite"><div class="mc-head"><i></i><b></b><small></small></div><p class="mc-season"></p><p class="mc-track"></p></section>
      <nav class="cams" aria-label="Follow"></nav>
    </div>`);
    $('.menu-btn', this.root).addEventListener('click', () => this.onMenu());
    $('.skip-btn', this.root).addEventListener('click', () => this.onSkip());
    $('.view', this.root).addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      this.setView(b.dataset.v as CamView); this.onViewChange(this.view.view);
    });
    $('.cams', this.root).addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (b) this.follow(b.dataset.cam === 'leader' ? 'leader' : +b.dataset.cam!);
    });
    $('.rows', this.root).addEventListener('click', e => {
      const li = (e.target as HTMLElement).closest('li'); if (li) this.follow(+li.dataset.i!);
    });
    $('.go', this.root).addEventListener('click', () => this.onGo());
  }

  setView(v: CamView) {
    this.view.view = v;
    this.root.querySelectorAll<HTMLButtonElement>('.view button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  }

  follow(t: 'leader' | number) {
    this.view.target = t;
    this.root.querySelectorAll<HTMLButtonElement>('.cams button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cam === String(t))));
    const card = $('.mcard', this.root), r = typeof t === 'number' ? this.sim?.racers[t] : null, info = r ? this.cardFor(r.id) : null;
    card.hidden = !r || !info;
    if (!r || !info) return;
    $('.mc-head i', card).style.setProperty('--c', r.color);
    $('.mc-head b', card).textContent = r.name;
    $('.mc-head small', card).textContent = r.nickname ? `“${r.nickname}”` : '';
    $('.mc-season', card).textContent = info.season;
    $('.mc-track', card).textContent = info.track;
  }


  bind(sim: Sim, info: string) {
    this.sim = sim;
    $('.fx-info', this.root).textContent = info;
    $<HTMLButtonElement>('.skip-btn', this.root).disabled = false;
    const order = [...sim.racers].sort((a, b) => +b.isPlayer - +a.isPlayer);
    $('.rows', this.root).innerHTML = sim.racers.map(r => `<li data-i="${r.i}" class="${r.isPlayer ? 'me' : ''}"><b></b><i style="--c:${r.color}"></i><span>${esc(r.name)}<small class="sr">${esc(this.rankFor(r.id))}</small></span><em></em></li>`).join('');
    $('.cams', this.root).innerHTML = `<button type="button" data-cam="leader"><svg viewBox="0 0 24 24" fill="none" stroke="#ffd23f" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>Leader</button>` +
      order.map(r => `<button type="button" data-cam="${r.i}" class="${r.isPlayer ? 'me' : ''}"><i style="--c:${r.color}"></i>${esc(r.name)}${r.isPlayer && r.name.toLowerCase() !== 'you' ? '<small>you</small>' : ''}</button>`).join('');
    const go = $('.go', this.root), count = $('.count', this.root);
    go.hidden = false; count.hidden = true; this.status(null); this.onGo = () => sim.start();
    $('.toast', this.root).classList.remove('show');
    sim.on('count', label => {
      go.hidden = true; count.hidden = false; count.textContent = label;
      count.style.animation = 'none'; void count.offsetWidth; count.style.animation = '';
      if (label === 'GO') setTimeout(() => { count.hidden = true; }, 700);
    });
    sim.on('done', () => { $('.mcard', this.root).hidden = true; });
    sim.on('finish', r => this.toast(r.color, r.place === 1 ? `${r.name} wins!` : `${r.name} finishes ${ordinal(r.place)}`));
    this.follow('leader');
    this.uiT = 0;
  }

  private toast(color: string, text: string) {
    const t = $('.toast', this.root);
    ($('i', t)).style.setProperty('--c', color); $('span', t).textContent = text;
    t.classList.add('show'); this.toastT = 2.6;
  }

  update(dt: number) {
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) $('.toast', this.root).classList.remove('show');
    if ((this.uiT -= dt) > 0) return;
    this.uiT = 0.15;
    const sim = this.sim;
    $('.clock', this.root).textContent = fmtTime(sim.raceT);
    const rows = $('.rows', this.root), lis = [...rows.children] as HTMLElement[];
    const leadS = sim.ranking.find(r => !r.fin)?.s ?? 0, w = sim.order[0]?.time ?? 0;
    sim.ranking.forEach((r, k) => {
      const li = lis.find(l => +l.dataset.i! === r.i)!; rows.appendChild(li);
      $('b', li).textContent = String(k + 1);
      li.classList.toggle('fin', r.fin); li.classList.toggle('on', this.view.target === r.i);
      $('em', li).textContent = r.fin ? (r.place === 1 ? fmtTime(r.time) : '+' + (r.time - w).toFixed(2) + 's')
        : sim.state === 'racing' && (sim.order.length || r.s < leadS - 0.05) ? (g => `−${g < 10 ? g.toFixed(1) : Math.round(g)} m`)(Math.max(0, sim.order.length ? sim.end - r.s : leadS - r.s)) : '';
    });
  }
}
