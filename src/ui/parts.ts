import { STATS } from '../core/types';
import type { SaveData } from '../core/save';
import { PLAYER_ID } from '../league/roster';
import { marbleOf } from '../league/runner';
import { esc } from './dom';

export const dot = (color: string, cls = 'dot') => `<i class="${cls}" style="--c:${color}"></i>`;

/** A tappable marble name that opens its profile. */
export function mlink(save: SaveData, id: string, extra = '') {
  const m = marbleOf(save, id);
  return `<a class="mk${id === PLAYER_ID ? ' me' : ''}${m.owner ? ' friend' : ''}" href="#marble-${id}">${dot(m.color)}<span>${esc(m.name)}</span>${m.owner ? `<small class="own">${esc(m.owner)}</small>` : ''}${extra}</a>`;
}

export const ord = (n: number) => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] ?? 'th');
export const sec = (t: number) => t >= 60 ? `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}` : `${t.toFixed(2)}s`;
export const n1 = (x: number) => x.toFixed(1);

export interface Col<T> { h: string; cell: (r: T, i: number) => string; num?: boolean; sort?: (r: T) => number; title?: string }

/** Scrollable data table. Columns with `sort` can be tapped to re-sort. */
export function table<T>(rows: T[], cols: Col<T>[], opts: { id?: string; sortBy?: number; rowClass?: (r: T, i: number) => string; cutoff?: number } = {}) {
  let sorted = rows;
  const sb = opts.sortBy;
  if (sb !== undefined && sb >= 0 && cols[sb]?.sort) { const f = cols[sb].sort!; sorted = [...rows].sort((a, b) => f(b) - f(a)); }
  return `<div class="tw"><table class="data"${opts.id ? ` data-id="${opts.id}"` : ''}>
    <thead><tr>${cols.map((c, i) => `<th class="${c.num ? 'n' : ''}${c.sort ? ' s' : ''}${sb === i ? ' on' : ''}"${c.sort ? ` data-col="${i}"` : ''}${c.title ? ` title="${esc(c.title)}"` : ''}>${c.h}</th>`).join('')}</tr></thead>
    <tbody>${sorted.map((r, i) => `<tr class="${opts.rowClass?.(r, i) ?? ''}${opts.cutoff !== undefined && sb === undefined && i === opts.cutoff - 1 ? ' cut' : ''}">${cols.map(c => `<td class="${c.num ? 'n' : ''}">${c.cell(r, i)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

export const placeChip = (p: number, href?: string) => href ? `<a class="pc p${Math.min(p, 4)}" href="${href}">${p}</a>` : `<span class="pc p${Math.min(p, 4)}">${p}</span>`;
export const pips = (won: number, need: number) => `<span class="pips">${Array.from({ length: need }, (_, i) => `<b class="${i < won ? 'on' : ''}"></b>`).join('')}</span>`;
export const raceHref = (season: number, id: number) => `#race-${season}-${id}`;

export const TABS = [
  { id: 'season', label: 'Season', icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
  { id: 'standings', label: 'Standings', icon: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>' },
  { id: 'stats', label: 'Stats', icon: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>' },
  { id: 'history', label: 'History', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
  { id: 'alerts', label: 'Alerts', icon: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>' },
];
let unread = 0;
export const setUnread = (n: number) => { unread = n; };
export function tabBar(active: string) {
  return `<nav class="tabs" aria-label="Sections">${TABS.map(t => `<a href="#${t.id}" class="${t.id === active ? 'on' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${t.icon}</svg>${t.label}${t.id === 'alerts' && unread ? `<b class="badge-n">${unread > 99 ? '99+' : unread}</b>` : ''}</a>`).join('')}</nav>`;
}

/** Two-way toggle (e.g. This season / All time). */
export const toggle = (name: string, opts: [string, string][], val: string) =>
  `<div class="seg tog" data-tog="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === val}">${l}</button>`).join('')}</div>`;

/** Star ratings for the six physics stats. Editable versions carry data-stat for taps. */
export function statStars(stats: number[], editable: boolean, owner = '') {
  return `<div class="statlist"${owner ? ` data-owner="${owner}"` : ''}>${STATS.map((s, i) => `<div class="st-row">
    <span class="st-l"><b>${s.label}</b><small>${s.desc}</small></span>
    <span class="stars" role="${editable ? 'radiogroup' : 'img'}" aria-label="${s.label} ${stats[i]} of 5">${[1, 2, 3, 4, 5].map(k => editable
      ? `<button type="button" data-stat="${i}" data-v="${k}" class="${k <= stats[i] ? 'on' : ''}" aria-label="${s.label} ${k} of 5" aria-pressed="${k === stats[i]}">★</button>`
      : `<i class="${k <= stats[i] ? 'on' : ''}">★</i>`).join('')}</span></div>`).join('')}</div>`;
}
export const starTotal = (stats: number[]) => stats.reduce((a, b) => a + b, 0);
