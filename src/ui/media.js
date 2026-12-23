// Media: the chosen speaker or TV large, with transport, volume and power; every player in a list beside it.
import {icon} from './icons.js';
import {esc} from './html.js';
import {mediaProgress, MP, browseSources, volumeControl} from '../core/actions.js';
import {volumeRow, isOff, volumeChoices} from './player.js';
import {arranged} from '../core/arrange.js';
import {playerOn, playersOn} from '../core/players.js';
import {groupable} from '../core/groups.js';
import {groupNote} from './player.js';
import {itemBits, sectionAttr, settingsLink} from './arrange.js';
import {padColumns, isStacked} from '../core/pagelayout.js';
import {pageGrid} from './pagegrid.js';

const ACTIVITY = {playing: 0, paused: 1, on: 2, idle: 2, buffering: 0, standby: 3, off: 4, unavailable: 5, unknown: 5};
export const mmss = s => (s == null ? '' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);

/**
 * Players in list order. Until this display has its own order: playing, paused, on, then off, by name.
 * Once arranged, the saved order holds (so the list doesn't jump around when something starts playing).
 */
export function playerOrder(m, p) {
  const natural = (p ? playersOn(p, m) : m.players).map(id => m.entities[id])
    .sort((a, b) => ((ACTIVITY[a.state] ?? 2) - (ACTIVITY[b.state] ?? 2)) || a.name.localeCompare(b.name)).map(e => e.id);
  return (p ? arranged(p, 'players', natural) : natural).map(id => m.entities[id]);
}

/** The player to show large: the one picked, else something playing in this display's room, else anything playing. */
export function pickPlayer(m, selected, roomId, p) {
  const list = playerOrder(m, p), picked = list.find(e => e.id === selected);
  if (picked) return picked;
  return list.find(e => e.room === roomId && e.state === 'playing') || list.find(e => e.state === 'playing')
    || list.find(e => e.room === roomId && e.available && !isOff(e)) || list[0] || null;
}

function artOf(e, hassUrl, interactive = false, detected = false) {
  if (!e.picture) return `<div class="art ph">${icon(e.deviceClass === 'tv' ? 'tv' : 'speaker')}</div>`;
  const style = `style="background-image:url('${esc(hassUrl(e.picture))}')"`;
  if (interactive) return `<button class="art artwork-open" ${style} data-act="artwork-open" data-id="${esc(e.id)}"${detected ? ' data-v="detected"' : ''} aria-label="View artwork full screen" title="View artwork full screen"><span>${icon('expand')}</span></button>`;
  return `<div class="art" ${style}></div>`;
}

export function artworkSheet({src, title, artist}) {
  return `<button class="iconbtn artwork-close" data-act="close-sheet" aria-label="Close full-screen artwork" title="Close">${icon('x')}</button>
    <img class="artwork-image" src="${esc(src)}" alt="${esc(title ? `Artwork for ${title}` : 'Now playing artwork')}">
    ${title || artist ? `<div class="artwork-caption"><b>${esc(title)}</b>${artist ? `<span>${esc(artist)}</span>` : ''}</div>` : ''}`;
}

/** Shuffle or Repeat: lit while it's on, with what it's set to written underneath. */
const modeButton = (act, e, on, ic, label) => `<button class="mode ${on ? 'on' : ''}" data-act="media-${act}" data-id="${esc(e.id)}" data-key="md-${act}" aria-pressed="${on}" aria-label="${label}"><span class="iconbtn">${icon(ic)}</span><small>${label}</small></button>`;
/** The player's input, app or sound mode, as a chip that opens the list. */
const pickChip = (e, kind) => (e.ctl[kind] ? `<button class="chip ghost" data-act="media-pick-open" data-id="${esc(e.id)}" data-k="${kind}">${icon(kind === 'sound' ? 'speaker' : 'input')}<span class="pc">${esc(e.ctl[kind].now || (kind === 'sound' ? 'Sound mode' : 'Source'))}</span></button>` : '');

/** Opens the list of speakers to play together with. Not shown when there's nothing it could group with. */
const groupChip = (m, p, e) => (e.group.length || groupable(m, e, playerOrder(m, p)).length ? `<button class="chip ghost ${e.group.length ? 'lit' : ''}" data-act="group-open" data-id="${esc(e.id)}">${icon('group')}${e.group.length ? `${e.group.length} together` : 'Group'}</button>` : '');

/** For a TV without a volume slider of its own: whose volume to show here. Once chosen, it says whose. */
const volumeChip = (m, p, e) => (!p.locked && (e.volumeFrom || volumeControl(e).kind !== 'level') && volumeChoices(m, e).length ? `<button class="chip ghost" data-act="volume-from-open" data-id="${esc(e.id)}">${icon('vol')}<span class="pc">${esc(e.volumeFrom ? `Volume: ${m.entities[e.volumeFrom].name}` : 'Volume from')}</span></button>` : '');

function playerStage(track, hassUrl, release, label, actions = '', detected = false) {
  return `<div class="bp-top">${artOf(track, hassUrl, true, detected)}
    <div class="meta"><div class="eyebrow" style="color:var(--accent)">${esc(label)}</div>
      <h2>${esc(track.title || track.app || (track.state === 'playing' ? 'Playing' : 'Nothing playing'))}</h2><div class="artist">${esc(track.title ? track.artist || '' : '')}</div>
      ${release && (release.album || release.label || release.year) ? `<div class="release-details">
        ${release.album ? `<div class="release-album">${esc(release.album)}</div>` : ''}
        ${release.label ? `<div>${esc(release.label)}</div>` : ''}
        ${release.year ? `<div>${esc(release.year)}</div>` : ''}
      </div>` : ''}
      ${actions}</div></div>`;
}

const playerBackdrop = (track, hassUrl) => track.picture
  ? `<div class="bg" style="background-image:url('${esc(hassUrl(track.picture))}')"></div>` : '';

function detectedStage(track, hassUrl, actions = '') {
  return playerBackdrop(track, hassUrl) + playerStage(track, hassUrl, track.release,
    track.source ? `Listener detected · ${track.source}` : 'Listener detected', actions, true);
}

function bigPlayer(e, {hassUrl, now, m, p, release = e.release, detectedTrack}) {
  const room = m.rooms[e.room]?.name;
  const head = `<div class="eyebrow">${esc([room, e.name].filter(Boolean).join(' · '))}</div>`;
  if (detectedTrack && (!e.available || isOff(e))) return detectedStage(detectedTrack, hassUrl);
  if (!e.available) return `${head}<div class="bp-empty">${icon('alert')}<div>${esc(e.name)} isn't responding</div></div>`;
  if (isOff(e)) return `${head}<div class="bp-empty">${icon(e.deviceClass === 'tv' ? 'tv' : 'speaker')}<div>${esc(e.name)} is off</div>
    ${e.features & MP.on ? `<button class="btn primary" data-act="mpower" data-id="${esc(e.id)}" data-v="on">${icon('power')}Turn on</button>` : ''}</div>`;
  const prog = mediaProgress(e, now);
  const pos = prog != null ? prog * e.duration : null;
  const ctl = e.ctl, can = bit => !!(ctl.play.features & bit), active = ['playing', 'paused', 'buffering'].includes(e.state);
  const actions = `<div class="groups">${e.features & MP.off ? `<button class="chip ghost" data-act="mpower" data-id="${esc(e.id)}" data-v="off">${icon('power')}Turn off</button>` : ''}${active && ctl.stop ? `<button class="chip ghost" data-act="media-stop" data-id="${esc(e.id)}">${icon('stop')}Stop</button>` : ''}${groupChip(m, p, e)}${pickChip(e, 'source')}${pickChip(e, 'sound')}${volumeChip(m, p, e)}${browseSources(e).length ? `<button class="chip ghost" data-act="browse" data-id="${esc(e.id)}">${icon('library')}Browse</button>` : ''}<button class="chip ghost" data-act="more" data-id="${esc(e.id)}">More</button></div>`;
  const status = e.state === 'playing' ? 'Now playing' : e.state === 'paused' ? 'Paused' : 'On';
  const stage = detectedTrack ? detectedStage(detectedTrack, hassUrl, actions)
    : playerBackdrop(e, hassUrl) + playerStage(e, hassUrl, release, [status, e.station].filter(Boolean).join(' · '), actions);
  return `${head}${stage}
    ${!detectedTrack && prog != null ? `<div class="scrub num"><span>${mmss(pos)}</span>${ctl.seek ? `<div class="hslider seek" data-seek="${esc(e.id)}" data-dur="${e.duration}" style="--v:${prog.toFixed(4)}" role="slider" aria-label="Position" aria-valuemin="0" aria-valuemax="${Math.round(e.duration)}" aria-valuenow="${Math.round(pos)}" aria-valuetext="${mmss(pos)} of ${mmss(e.duration)}"><i></i></div>` : `<div class="prog"><i style="--p:${(prog * 100).toFixed(1)}%"></i></div>`}<span>${mmss(e.duration)}</span></div>` : ''}
    <div class="transport">
      ${ctl.shuffle ? modeButton('shuffle', e, ctl.shuffle.on, 'shuffle', ctl.shuffle.on ? 'Shuffle on' : 'Shuffle off') : ''}
      <button class="iconbtn" data-act="media" data-cmd="prev" data-id="${esc(e.id)}" aria-label="Previous" ${can(MP.prev) ? '' : 'disabled'}>${icon('prev')}</button>
      <button class="playbtn" data-act="media" data-cmd="toggle" data-id="${esc(e.id)}" aria-label="${e.state === 'playing' ? 'Pause' : 'Play'}" ${can(MP.pause) || can(MP.play) ? '' : 'disabled'}>${icon(e.state === 'playing' ? 'pause' : 'play')}</button>
      <button class="iconbtn" data-act="media" data-cmd="next" data-id="${esc(e.id)}" aria-label="Next" ${can(MP.next) ? '' : 'disabled'}>${icon('next')}</button>
      ${ctl.repeat ? modeButton('repeat', e, ctl.repeat.mode !== 'off', ctl.repeat.mode === 'one' ? 'repeat1' : 'repeat', {off: 'Repeat off', all: 'Repeat all', one: 'Repeat one'}[ctl.repeat.mode]) : ''}</div>
    <div class="vol">${volumeRow(e, {tapSet: true, big: true, m})}</div>`;
}

/** The full player for one speaker or TV, as a popup: opened from its card on Home or in a room. The same controls as Media's large player. */
export function playerSheet(e, ctx) {
  return `<div class="sheet-h"><span class="iconbtn" style="background:var(--track)">${icon(e.deviceClass === 'tv' ? 'tv' : 'speaker')}</span><div><h2>${esc(e.name)}</h2><span>${esc(ctx.m.rooms[e.room]?.name || 'Speakers & TVs')}</span></div><span class="end"><button class="iconbtn" data-act="close-sheet" aria-label="Close">${icon('x')}</button></span></div>
    <div class="bigplayer sheet-player" data-key="sp-${esc(e.id)}">${bigPlayer(e, ctx)}</div>`;
}

/** Media's blocks: the large player, and the list of speakers and TVs. */
export function mediaBlocks({layout}) {
  const ids = ['card.player', 'card.players'];
  return {items: {'card.player': {name: 'Large player', icon: 'music', weight: layout?.name === 'wide' ? 2.5 : 1.35}, 'card.players': {name: 'Speakers & TVs', icon: 'speaker'}},
    std: isStacked(layout?.name) ? [ids] : padColumns(ids.map(id => [id]), layout?.name === 'wide' ? 3 : 2)};
}

export function renderMedia(ctx) {
  const {m, p, selPlayer, hassUrl} = ctx;
  const list = playerOrder(m, p);
  if (!list.length && ctx.detectedTrack) return `<div class="view media-detected-only" data-key="media"><div class="page-h"><h1>Media</h1></div><section class="card bigplayer">${detectedStage(ctx.detectedTrack, hassUrl)}</section></div>`;
  if (!list.length) return `<div class="view" data-key="media"><div class="page-h"><h1>Media</h1></div><div class="empty">${m.players.length ? `No speakers or TVs are on for this display, or their rooms are off. ${settingsLink('media', 'Media')}` : 'No speakers or TVs found in Home Assistant.'}</div></div>`;
  const sel = pickPlayer(m, selPlayer, p.room, p);
  const offline = m.offlinePlayers.filter(id => playerOn(p, m, m.entities[id]) && !list.includes(m.entities[id])).length;
  const playing = list.filter(e => e.state === 'playing').length, on = list.filter(e => e.available && !isOff(e)).length;
  const player = `<section class="card bigplayer" data-key="bp-${esc(sel.id)}">${bigPlayer(sel, ctx)}</section>`;
  const players = `<section class="card scroll" data-key="players"><div class="card-h"><h3>Speakers &amp; TVs</h3></div><div class="players" ${sectionAttr('players')}>
      ${list.map(e => { const b = itemBits(ctx, 'players', e.id, {grip: true}); return `<div role="button" tabindex="0" class="player ${e.id === sel.id ? 'picked' : ''}${b.cls}" ${b.on ? '' : `data-act="sel-player" data-id="${esc(e.id)}"`} ${b.attrs} data-key="pl-${esc(e.id)}${b.on ? '-mv' : ''}">${b.badge}
        ${isOff(e) || !e.available ? `<div class="art off">${icon(e.deviceClass === 'tv' ? 'tv' : 'speaker')}</div>` : artOf(e, hassUrl)}
        <div style="min-width:0"><b>${esc(e.name)}</b><span>${e.state === 'playing' ? '<span class="eq"><i></i><i></i><i></i></span>' : ''}${esc([m.rooms[e.room]?.name, ...(!e.available ? ["Isn't responding"] : isOff(e) ? ['Off'] : [e.title || e.app || (e.state === 'playing' ? 'Playing' : 'On'), e.title ? e.artist : '', e.state === 'paused' ? 'Paused' : '', groupNote(m, e)])].filter(Boolean).join(' · '))}</span></div>
        ${b.on ? b.grip : e.available && !isOff(e) && e.ctl.play.features & (MP.pause | MP.play) ? `<span class="iconbtn sm" data-act="media" data-cmd="toggle" data-id="${esc(e.id)}" role="button" tabindex="0" aria-label="${esc(`${e.state === 'playing' ? 'Pause' : 'Play'} ${e.name}`)}">${icon(e.state === 'playing' ? 'pause' : 'play')}</span>` : ''}${!b.on && (e.state === 'playing' || e.state === 'buffering') ? volumeRow(e, {labels: true, m}) : ''}</div>`; }).join('')}
    </div></section>`;
  return `<div class="view" data-key="media"><div class="page-h"><h1>Media</h1><span class="sub">${playing} playing · ${on} on · ${list.length} speakers &amp; TVs${offline ? ` · ${offline} offline` : ''}</span></div>
  ${pageGrid(ctx, 'media', mediaBlocks(ctx), 'media', ids => ids.map(id => (id === 'card.player' ? player : players)).join('')) || `<div class="media">${player}${players}</div>`}</div>`;
}
