// Keeping a display on the PG Dash that Home Assistant has installed (item 14).
// Two things put an old version on screen:
//  1. Two dashboard resources load PG Dash (say an old /local/pg-dash-next.js beside the Marketplace's /hacsfiles copy). Both
//     load, the first to finish defines the card and the other is ignored, so which version shows changes from load to load.
//     Refreshing can't fix that: the old file is still on disk. Alerts names the extra resource so it can be removed.
//  2. A copy kept on the device (the browser's cache, or the service worker's) outlives an update. When PG Dash's update entity
//     says a newer version is installed, the display refreshes its copies and reloads once, at a quiet moment.

export const cleanVersion = v => String(v ?? '').trim().replace(/^v/i, '');

/** < 0 when a is older than b. Missing parts count as 0; anything after a "-" is ignored. */
export function compareVersions(a, b) {
  const parse = v => {
    const [core, ...suffix] = cleanVersion(v).split('-');
    return [core.split('.').map(n => parseInt(n, 10) || 0), suffix.join('-').split('.')];
  };
  const [x, xs] = parse(a), [y, ys] = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  if (!xs[0] || !ys[0]) return xs[0] ? -1 : ys[0] ? 1 : 0;
  for (let i = 0; i < Math.max(xs.length, ys.length); i++) {
    if (xs[i] === ys[i]) continue;
    if (xs[i] == null || ys[i] == null) return xs[i] == null ? -1 : 1;
    const xn = /^\d+$/.test(xs[i]), yn = /^\d+$/.test(ys[i]);
    if (xn && yn) return +xs[i] - +ys[i];
    if (xn !== yn) return xn ? -1 : 1;
    return xs[i] < ys[i] ? -1 : 1;
  }
  return 0;
}

const PG_DASH = /pg[\s_-]*dash[\s_-]*\(?\s*next/i;

/** The version of PG Dash Home Assistant has installed, from its update entity (the Marketplace's), or null. */
const SOLACE = /pg[\s_-]*dash[\s_-]*\(?\s*solace/i;

export function installedVersion(states, edition = 'next') {
  const identifier = edition === 'solace' ? SOLACE : PG_DASH;
  for (const [id, s] of Object.entries(states || {})) {
    if (!id.startsWith('update.')) continue;
    const a = s?.attributes || {};
    if ((String(edition).startsWith('update.') ? id === edition : identifier.test(`${id} ${a.title || ''} ${a.friendly_name || ''}`)) && a.installed_version) return cleanVersion(a.installed_version);
  }
  return null;
}

/** The dashboard resources that load PG Dash, from lovelace/resources. */
export function pgDashResources(list, edition = 'next') {
  const filename = edition === 'solace' ? /\/pg-dash-solace[^/]*\.js(\?|$)/i : /\/pg-dash-next[^/]*\.js(\?|$)/i;
  return (list || []).filter(r => filename.test(String(r?.url || '')));
}

/** Manual installations can advertise their release in the dashboard resource's version parameter. */
export function resourceVersion(resources) {
  if (resources.length !== 1) return null;
  try {
    const version = new URL(resources[0].url, 'https://local.invalid').searchParams.get('v');
    return /^v?\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(version || '') ? cleanVersion(version) : null;
  } catch { return null; }
}

export const HEAL_KEY = 'pg-dash-solace:heal';
export const HEAL_GAP = 30 * 60000;   // one automatic reload per installed version in this long: a copy that won't freshen can't loop

/**
 * What to do about the version this display runs.
 * @param {object} d  running (this build), installed (update entity), resources (PG Dash's), last ({to, at} from HEAL_KEY), now
 * @returns {{reload: boolean, issues: object[]}}  issues are repair-shaped, for Alerts
 */
export function healPlan({running, installed, resources = [], last = null, now = Date.now()}) {
  const issues = [];
  if (resources.length > 1) {
    issues.push({domain: 'pg_dash', issue_id: 'two_copies', severity: 'error', page: '/config/lovelace/resources',
      title: 'PG Dash is set up twice', detail: `Remove all but one in Settings → Dashboards → Resources: ${resources.map(r => r.url).join(' · ')}`});
  }
  const old = !!installed && compareVersions(running, installed) < 0;
  const tried = !!last && last.to === installed && now - (last.at || 0) < HEAL_GAP;
  if (old && tried) {
    issues.push({domain: 'pg_dash', issue_id: 'old_copy', severity: 'error', page: '/config/lovelace/resources',
      title: `This display runs PG Dash ${cleanVersion(running)}`, detail: `Home Assistant has ${installed}. Refreshing didn’t help, so an older copy is still being loaded.`});
  }
  return {reload: old && !tried, issues};
}

/** The absolute addresses to refresh before reloading: every PG Dash resource, and the copy that's running. */
export function healUrls(resources, running, origin) {
  const urls = new Set();
  for (const r of resources || []) { try { urls.add(new URL(r.url, `${origin}/`).href); } catch { /* not an address */ } }
  if (running) urls.add(running);
  return [...urls];
}

const UPDATE_INSTALL = 1, UPDATE_NOTES = 16;   // UpdateEntityFeature: INSTALL, RELEASE_NOTES

const updateFound = new WeakMap();   // states → its answer (3.1.1): asked three times on every redraw, and a large home has thousands of entities

/** PG Dash's own update entity (the Marketplace's), as [id, state] or null. */
export function pgDashUpdate(states, edition = 'next') {
  if (!states) return null;
  let cache = updateFound.get(states);
  if (!cache) { cache = new Map(); updateFound.set(states, cache); }
  if (cache.has(edition)) return cache.get(edition);
  const identifier = edition === 'solace' ? SOLACE : PG_DASH;
  let found = null;
  for (const id in states) {
    const s = states[id];
    if (id.startsWith('update.') && (String(edition).startsWith('update.') ? id === edition : identifier.test(`${id} ${s?.attributes?.title || ''} ${s?.attributes?.friendly_name || ''}`))) { found = [id, s]; break; }
  }
  cache.set(edition, found);
  return found;
}

/**
 * Where PG Dash stands with its update entity, for Settings → About, or null without one. Unlike updateOffer() it ignores the Home
 * notice's switch and Later, and says when nothing is waiting (`ready` false).
 */
export function updateStatus(states, edition = 'next') {
  const u = pgDashUpdate(states, edition);
  if (!u) return null;
  const [id, s] = u, a = s.attributes || {}, latest = cleanVersion(a.latest_version), installed = cleanVersion(a.installed_version);
  const installing = a.in_progress === true || (typeof a.in_progress === 'number' && a.in_progress > 0);
  const f = a.supported_features || 0;
  return {id, version: latest || installed, installed, installing, ready: !installing && !!latest && !!installed && s.state === 'on' && compareVersions(latest, installed) > 0,
    percent: typeof a.update_percentage === 'number' ? Math.round(a.update_percentage) : null, unknown: s.state === 'unavailable' || s.state === 'unknown',
    canInstall: !!(f & UPDATE_INSTALL), hasNotes: !!(f & UPDATE_NOTES), url: typeof a.release_url === 'string' ? a.release_url : null};
}

/**
 * PG Dash in the Marketplace's (or HACS's) repository list, for Check now's refresh, or null. The one installed comes first: a fork
 * (another owner's …/pg-dash-next, listed before it) was refreshed in its place, so Check now never found the update (3.7.3).
 * Then PG Dash's own repository by name; a fork only when nothing else matches.
 */
export function pgDashRepo(list, edition = 'next') {
  const rs = (Array.isArray(list) ? list : []).filter(r => r?.id != null), name = r => String(r?.full_name || '').toLowerCase();
  if (edition === 'solace') return rs.find(r => name(r) === 'solacedesigns/pg-dash-next') || null;
  const fork = r => /(^|\/)pg-dash-next$/i.test(name(r));
  return rs.find(r => r.installed && r.file_name === 'pg-dash-next.js') || rs.find(r => r.installed && fork(r))
    || rs.find(r => name(r) === 'power-geek-tech/pg-dash-next') || rs.find(fork) || null;
}

/**
 * The update notice on Home (item 41), or null. Only for administrators (installing needs one), only while Home Assistant offers a newer
 * version, and not on a display that switched it off or chose Later for this version. `installing` while Home Assistant is at it.
 * `any` (Settings → About) skips the switch and Later.
 */
export function updateOffer(states, p, admin, edition = 'next', any = false) {
  const u = admin ? updateStatus(states, edition) : null;
  if (!u || (!u.installing && !u.ready)) return null;
  if (!any && (p?.updateNotice === false || (!u.installing && cleanVersion(p?.updateLater) === u.version))) return null;
  const {ready, unknown, ...offer} = u;
  return offer;
}

/** Keep all update UI on the same edition as the installer and refresh actions. */
export function updateContext(states, profile, admin, edition) {
  return {update: updateOffer(states, profile, admin, edition), updateAny: updateOffer(states, profile, admin, edition, true),
    updStatus: updateStatus(states, edition)};
}

/** The release notes Home Assistant gives (Markdown), as safe HTML: headings, bullets, bold, code and links' text; everything else is plain text. */
export function notesHtml(md) {
  const esc2 = t => String(t).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const inline = t => esc2(t).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/(^|\W)\*([^*\s][^*]*)\*(?=\W|$)/g, '$1<i>$2</i>');
  const out = [];
  let list = false;
  for (const raw of String(md || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd(), item = /^\s*[-*]\s+(.*)$/.exec(line), head = /^#{1,6}\s+(.*)$/.exec(line);
    if (item) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${inline(item[1])}</li>`); continue; }
    if (list) { out.push('</ul>'); list = false; }
    if (head) out.push(`<h3>${inline(head[1])}</h3>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('');
}
