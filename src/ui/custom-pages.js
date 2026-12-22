// Keep Lovelace elements mounted while PG Dash updates the surrounding page.
import {esc} from './html.js';
import {icon} from './icons.js';
import {cardHold, foldHead} from './cards.js';
import {itemBits} from './arrange.js';
import {sportsSelection} from '../core/sports.js';
import {isHidden} from '../core/arrange.js';

export function parseCustomPages(pages) {
  const result = new Map();
  for (const [slug, page] of Object.entries(pages || {})) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || typeof page?.title !== 'string' || !page.title.trim() || !Array.isArray(page.cards) || !page.cards.length) continue;
    result.set(`custom-${slug}`, page);
  }
  return result;
}

export const sportsTeamIds = (profile, page, onPage = false) =>
  (onPage ? profile?.sportsPageTeams : null) ?? profile?.sportsTeams
    ?? page.cards.filter(card => card?.type === 'custom:teamtracker-card').map(card => card.entity);

export function sportsCards(page, teamIds) {
  if (!page || !teamIds) return page?.cards || [];
  const defaults = new Map(page.cards.filter(card => card?.type === 'custom:teamtracker-card').map(card => [card.entity, card]));
  return [...teamIds.map(entity => defaults.get(entity) || {type: 'custom:teamtracker-card', entity}),
    ...page.cards.filter(card => card?.type !== 'custom:teamtracker-card')];
}

export function sportsTeamOptions(states, page, selected) {
  const ids = new Set([...selected, ...page.cards.filter(card => card?.type === 'custom:teamtracker-card').map(card => card.entity)]);
  for (const [id, state] of Object.entries(states)) {
    if (id.startsWith('sensor.') && (id.startsWith('sensor.team_tracker_') || (state.attributes?.sport && state.attributes?.team_abbr && state.attributes?.opponent_abbr))) ids.add(id);
  }
  return [...ids].filter(id => typeof id === 'string').map(id => [id, states[id]?.attributes?.friendly_name || id]).sort((a, b) => a[1].localeCompare(b[1]));
}

const sportsCardId = card => card?.type === 'custom:teamtracker-card' && /^sensor\.[\w]+$/.test(card.entity) ? card.entity : null;
const embeddedGridStyle = columns => columns ? ` style="--card-min:calc((100% - var(--gap) * ${columns - 1}) / ${columns})"` : '';

export function visibleSportsCards(cards, profile) {
  return cards.filter(card => !sportsCardId(card) || !isHidden(profile, 'sports-teams', card.entity));
}

export function renderCustomPage(id, page, revision, ctx) {
  const sports = id === 'custom-sports';
  if (sports && ctx?.arrange === 'sports-teams') return renderSportsArrangement(page, ctx);
  return `<div class="view custom-page" data-key="${id}-${revision}">
    <div class="page-h"><h1>${esc(page.title)}</h1></div>
    ${page.cards.length || !sports ? renderEmbeddedCards(page.cards, id, revision, page.columns)
      : '<button class="chip" data-act="set-open" data-v="sports">Manage teams in Sports settings</button>'}
  </div>`;
}

export function renderEmbeddedCards(cards, id, revision, columns) {
  return `<div class="custom-page-grid" data-embedded-cards="${id}" data-key="embedded-${id}-${revision}"${embeddedGridStyle(columns)}>
    ${cards.map((card, index) => {
      const team = id === 'custom-sports' && sportsCardId(card);
      const hold = team ? ` ${itemBits({}, 'sports-teams', team).attrs}` : '';
      return `<div class="card custom-page-card" data-custom-card="${index}" data-keep${hold}></div>`;
    }).join('')}
  </div>`;
}

function renderSportsArrangement(page, ctx) {
  const teams = [...new Set(page.cards.map(sportsCardId).filter(Boolean))];
  const tiles = teams.map(id => {
    const bits = itemBits(ctx, 'sports-teams', id);
    const name = ctx.states[id]?.attributes?.friendly_name || id;
    return `<div class="hcard${bits.cls}" ${bits.attrs} data-key="sport-${esc(id)}">${bits.badge}<span class="ic">${icon('trophy')}</span><b>${esc(name)}</b><span class="gp">${icon('grip')}</span></div>`;
  }).join('');
  return `<div class="view custom-page" data-key="arrange-sports"><div class="page-h"><h1>Arrange Sports</h1></div>
    <div class="custom-page-grid" data-section="sports-teams"${embeddedGridStyle(page.columns)}>${tiles}</div></div>`;
}

export function renderNativeSportsArrangement(ctx) {
  const ids = sportsSelection(ctx.states, ctx.p, true, ctx.legacySports);
  const tiles = ids.map(id => {
    const bits = itemBits(ctx, 'sports-teams', id), name = ctx.states[id]?.attributes?.friendly_name || id;
    return `<div class="hcard${bits.cls}" ${bits.attrs} data-key="sport-${esc(id)}">${bits.badge}<span class="ic">${icon('trophy')}</span><b>${esc(name)}</b><span class="gp">${icon('grip')}</span></div>`;
  }).join('');
  return `<div class="view custom-page" data-key="arrange-sports"><div class="page-h"><h1>Arrange Sports</h1></div>
    <div class="custom-page-grid" data-section="sports-teams">${tiles}</div></div>`;
}

export function sportsMenuSheet(ctx, id) {
  const name = id ? ctx.states[id]?.attributes?.friendly_name || id : 'Sports';
  const row = (attrs, glyph, label, note) => `<button class="gn" ${attrs}><span class="st" style="background:var(--track)">${icon(glyph)}</span>${label}<span>${note}</span></button>`;
  return `<div class="sheet-h"><span class="iconbtn">${icon('trophy')}</span><div><h2>${esc(name)}</h2><span>Sports page on this display</span></div>
    <span class="end"><button class="iconbtn" data-act="close-sheet" aria-label="Close">${icon('x')}</button></span></div>
    <div class="actions-list">
      ${row('data-act="page-arrange" data-v="sports"', 'grip', 'Move', 'Drag teams into order')}
      ${id ? row(`data-act="hide-item" data-sec="sports-teams" data-id="${esc(id)}"`, 'eyeoff', 'Hide', 'Show it again in Sports settings') : ''}
      ${row('data-act="set-open" data-v="sports"', 'settings', 'Sports settings', 'Teams and cards per row')}
    </div>`;
}

export function renderHomeCarousel(page, revision, index, paused, ctx) {
  const phone = ctx.layout?.name === 'phone';
  const open = !phone || ctx.p.sportsOpen !== false;
  const control = (action, label, glyph) => `<button class="iconbtn sm" data-act="carousel-${action}" aria-label="${label}" title="${label}">${icon(glyph)}</button>`;
  const controls = page.cards.length > 1 ? `<div class="end">
    ${control('prev', 'Previous score', 'chev')}
    <span class="sub">${index + 1} / ${page.cards.length}</span>
    ${control('next', 'Next score', 'chev')}
    ${control('pause', paused ? 'Resume rotation' : 'Pause rotation', paused ? 'play' : 'pause')}
  </div>` : '';
  return `<section class="home-carousel${phone ? ' card' : ''}${open ? '' : ' folded'}" data-key="home-carousel"${cardHold(ctx, 'sports')} aria-label="${esc(page.title)}">
    ${phone ? foldHead(ctx.p, 'sportsOpen', esc(page.title), {count: page.cards.length, counted: n => `${n} game${n === 1 ? '' : 's'}`}) : `<div class="page-h"><h2>${esc(page.title)}</h2>${controls}</div>`}
    ${open ? `<div class="home-carousel-slides" data-key="embedded-carousel-${revision}">
      ${page.cards.map((_, i) => `<div class="card custom-page-card" data-custom-card="${i}" data-keep ${i === index ? '' : 'inert aria-hidden="true"'}></div>`).join('')}
    </div>` : ''}
  </section>`;
}

export async function mountCustomCard(host, config, getHass) {
  const fail = (err) => {
    const message = document.createElement('p');
    message.className = 'tile custom-card-error';
    message.textContent = `Could not load ${config?.type || 'card'}: ${err.message || err}`;
    host.replaceChildren(message);
    host.updateHass = null;
  };
  if (host.updateHass) {
    try { host.updateHass(getHass()); } catch (err) { fail(err); }
    return;
  }
  if (host.cardRequested) return;
  host.cardRequested = true;
  try {
    if (typeof config?.type !== 'string' || !config.type) throw new Error('a Lovelace card type is required');
    if (/^custom:pg-dash(?:-next|-solace)?$/.test(config.type)) throw new Error('PG Dash cannot embed itself');
    const helpers = await window.loadCardHelpers?.();
    if (!helpers?.createCardElement) throw new Error('Home Assistant card helpers are unavailable');
    if (!host.isConnected) return;
    const card = await helpers.createCardElement(structuredClone(config));
    if (!host.isConnected) return;
    const nowPlaying = card.localName === 'lh-now-playing-card' && host.parentElement?.dataset.embeddedCards === 'nowplaying';
    if (nowPlaying) {
      // PG Dash supplies the widget's states through hass, including artwork fallback.
      // A second HA context subscription would overwrite that snapshot.
      card.addEventListener('context-request', event => {
        if (event.target === card && event.context === 'states') event.stopPropagation();
      });
    }
    host.updateHass = hass => { card.hass = hass; };
    host.updateHass(getHass());
    host.appendChild(card);
    if (nowPlaying) {
      const style = document.createElement('style');
      style.textContent = `
        ha-card {
          background: transparent;
          border: 0;
          box-shadow: none;
          backdrop-filter: none;
          -webkit-backdrop-filter: none;
        }
        ha-card:focus-visible { outline-offset: -3px; }
      `;
      style.textContent += `
        :host([compact]) ha-card {
          min-height: var(--np-height, 180px);
          aspect-ratio: var(--np-ratio, 8/3);
          grid-template-columns: var(--np-art-column, 52%) minmax(0, 1fr);
        }
        :host([compact]) .scene { min-height: var(--np-scene-height, 0px); }
        :host([compact]) .scene:not(.vinyl) .sleeve {
          width: var(--np-art-width, 65%);
          border-radius: var(--np-art-radius, 0px);
          overflow: hidden;
        }
        :host([compact]) .details { padding: var(--np-details-padding, 16px 20px 32px 8px); }
        :host([compact]) .title { font-size: var(--np-title-size, 20px); }
        :host([compact]) .artist { font-size: var(--np-artist-size, 16px); }
        :host([compact]) .album { font-size: var(--np-album-size, 13px); }
        @container (max-width: 420px) {
          :host([compact]) .details { padding: var(--np-details-padding, 16px 12px 32px 8px); }
          :host([compact]) .title { font-size: var(--np-title-size, 17px); }
          :host([compact]) .artist { font-size: var(--np-artist-size, 14px); }
          :host([compact]) .album { font-size: var(--np-album-size, 12px); }
        }
      `;
      card.shadowRoot?.append(style);
    }
    if (card.localName === 'teamtracker-card') {
      await card.updateComplete;
      if (card.shadowRoot) {
        const style = document.createElement('style');
        style.textContent = `
          .team-bg, .opponent-bg { display: none; }
          ha-card {
            background: transparent;
            border: 0;
            border-radius: var(--ha-card-border-radius);
            box-shadow: none;
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
          }
          ha-card > .card { border-radius: inherit; box-shadow: none; }
          ha-card > .card { padding: var(--sports-padding, 16px 16px 20px); font-size: var(--sports-font, inherit); }
          .team { min-width: 0; }
          .team img { max-width: min(100%, var(--sports-logo-width, 90px)); }
          .logo { max-height: var(--sports-logo-height, 6.5em); object-fit: contain; }
          .name { font-size: var(--sports-name-size, 1.4em); line-height: 1.2; overflow-wrap: anywhere; }
          .gameday, .gamedate, .gametime, .pre-row1 { height: auto; line-height: 1.25; }
          .gameday { font-size: var(--sports-date-size, 1.4em); }
          .line { background-color: var(--divider-color); margin: var(--sports-line-margin, 10px 0); }
          .pre-row1 { gap: var(--sports-row-gap, .5em); align-items: start; }
          .pre-row1 > * { min-width: 0; overflow-wrap: anywhere; }
          .pre-row1 .odds, .overunder { text-align: end; }

          .in-row1, .in-row2, .pre-row2, .pre-row3 {
            height: auto;
            align-items: start;
            gap: 0.5em;
            line-height: 1.35;
          }
          .in-row1 > *, .in-row2 > *, .pre-row2 > *, .pre-row3 > * {
            min-width: 0;
            overflow-wrap: anywhere;
          }
          .location { flex: 1 1 40%; }
          .network { flex: 1 1 60%; text-align: end; }
        `;
        card.shadowRoot.append(style);
      }
    }
  } catch (err) {
    if (host.isConnected) fail(err);
  }
}
