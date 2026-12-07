import type { LeagueRow, MemberRow } from '../net/backend';
import { esc } from './dom';
import { tabBar } from './parts';

export interface LeaguesState {
  leagues: LeagueRow[] | null;   // null while loading or offline
  active: LeagueRow | null;
  members: MemberRow[];
  myUid: string | null;
  name: string;                  // remembered display name
  error: string;
}

/** Solo play, your shared leagues, and forms to create or join one. */
export function leaguesPage(s: LeaguesState): string {
  const list = s.leagues ?? [];
  return `<div class="screen page"><h1 class="num title sm">Leagues</h1>
    <p class="sub dark">Race against friends. Every member builds one marble, everyone watches the same races live, and the history is shared.</p>
    ${s.error ? `<p class="form-err" role="alert">${esc(s.error)}</p>` : ''}

    <section class="card lg-card${s.active ? '' : ' on'}"><div><h3>Solo</h3><p class="sub">Your own league on this device</p></div>
      ${s.active ? '<button type="button" class="pill-btn" data-act="lg-solo">Play solo</button>' : '<span class="badge-on">Playing</span>'}</section>

    ${list.map(l => `<section class="card lg-card${s.active?.id === l.id ? ' on' : ''}"><div><h3>${esc(l.name)}</h3><p class="sub">Code ${esc(l.code)}</p></div>
      ${s.active?.id === l.id ? '<span class="badge-on">Playing</span>' : `<button type="button" class="pill-btn" data-act="lg-open" data-id="${esc(l.id)}">Open</button>`}</section>`).join('')}
    ${s.leagues === null ? '<p class="sub dark">Loading your leagues…</p>' : ''}

    ${s.active ? `<section class="card"><h3>Invite friends</h3>
      <p class="sub">Share this code. New members get a marble in the next season (up to 25).</p>
      <div class="code-row"><b class="num invite">${esc(s.active.code)}</b><button type="button" class="pill-btn" data-act="lg-copy" data-code="${esc(s.active.code)}">Copy</button></div>
      <h4>Members · ${s.members.length}</h4>
      <ol class="mini">${s.members.map(m => `<li class="${m.userId === s.myUid ? 'me' : ''}"><span>${esc(m.displayName)}${m.userId === s.myUid ? ' <small>(you)</small>' : ''}</span>${m.userId === s.active!.createdBy ? '<em>Founder</em>' : '<em></em>'}</li>`).join('')}</ol></section>` : ''}

    <section class="card"><h3>Create a league</h3>
      <form data-form="create" class="lg-form">
        <label class="field-in"><span>League name</span><input name="league" maxlength="40" required autocomplete="off" placeholder="Friday Night Marbles"></label>
        <label class="field-in"><span>Your name</span><input name="you" maxlength="24" required autocomplete="nickname" value="${esc(s.name)}"></label>
        <button type="submit" class="cta">Create league</button>
      </form></section>

    <section class="card"><h3>Join a league</h3>
      <form data-form="join" class="lg-form">
        <label class="field-in"><span>Invite code</span><input name="code" maxlength="6" required autocomplete="off" autocapitalize="characters" placeholder="ABC123" class="code-in"></label>
        <label class="field-in"><span>Your name</span><input name="you" maxlength="24" required autocomplete="nickname" value="${esc(s.name)}"></label>
        <button type="submit" class="cta">Join league</button>
      </form></section>
    <p class="sub dark">Your marble in a league starts as a copy of your solo marble. Customize it any time from its profile.</p>
  </div>${tabBar('season')}`;
}

/** Strip across the top of the Season tab showing which league you are in. */
export function leagueBar(active: LeagueRow | null, members: number) {
  return active
    ? `<a class="league-bar" href="#leagues"><span><small>League</small><b>${esc(active.name)}</b></span><em>${members} member${members === 1 ? '' : 's'} · code ${esc(active.code)}</em><span class="chev">›</span></a>`
    : `<a class="league-bar" href="#leagues"><span><small>Playing</small><b>Solo</b></span><em>Play with friends</em><span class="chev">›</span></a>`;
}
