const activeMedia = new Set(['playing', 'buffering']);
const tidyNowPlaying = value => typeof value === 'string' ? value.trim() : '';

export function nowPlayingActive(entity) {
  if (!entity || ['unknown', 'unavailable', 'idle', 'off', 'stopped'].includes(entity.state)) return false;
  const a = entity.attributes || {};
  const stale = ['true', 'on', '1'].includes(String(a.fallback_stale).toLowerCase());
  return !stale && activeMedia.has(a.playback_state || entity.state) && !!tidyNowPlaying(a.media_title);
}

/** The aggregate sensor declares which source owns the live display. */
export function detectedNowPlaying(entity, player, enabled) {
  if (!enabled || !nowPlayingActive(entity)) return null;
  const a = entity.attributes;
  const owner = tidyNowPlaying(a.display_owner).toLowerCase();
  const source = tidyNowPlaying(a.media_type || a.service_domain).toLowerCase();
  if (owner ? !['recognized', 'vinyl'].includes(owner) : !['shazam', 'shazamio', 'vinyl'].includes(source)) return null;
  if (player?.title && activeMedia.has(player.state) && ['music_assistant', 'mass'].includes(player.platform)) return null;
  const title = tidyNowPlaying(a.media_title), artist = tidyNowPlaying(a.media_artist);
  return {
    id: entity.entity_id,
    title, artist, trackArtist: artist, mediaType: 'track', state: a.playback_state || entity.state, picture: tidyNowPlaying(a.entity_picture),
    source: tidyNowPlaying(a.source_label),
    release: {album: tidyNowPlaying(a.media_album), label: tidyNowPlaying(a.label),
      year: String(a.release ?? '').match(/^([12]\d{3})(?:-|$)/)?.[1] || ''},
  };
}

export function nowPlayingWidget(entity, options) {
  return {type: 'custom:lh-now-playing-card', entity, compact: options.compact,
    artwork_overlay: options.overlay, vinyl_alignment: options.vinylAlignment};
}

/** Private player URLs are often unreachable from a display or fail TLS validation. */
export function needsArtworkFallback(picture) {
  if (!picture) return true;
  try {
    const url = new URL(picture);
    return !['http:', 'https:'].includes(url.protocol) || /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|.*\.local$|\[::1\])/.test(url.hostname);
  } catch { return !picture.startsWith('/') || picture.startsWith('//'); }
}

export function nowPlayingArtworkKey(entity) {
  if (!nowPlayingActive(entity)) return '';
  const a = entity.attributes;
  if (!needsArtworkFallback(tidyNowPlaying(a.entity_picture))) return '';
  const title = tidyNowPlaying(a.media_title), artist = tidyNowPlaying(a.media_artist);
  return title && artist ? JSON.stringify([title, artist, tidyNowPlaying(a.media_album)]) : '';
}

/** Give the embedded widget the matching player's artwork when available. */
export function nowPlayingWidgetHass(hass, entityId, catalogPicture = '') {
  const entity = hass?.states?.[entityId];
  if (!nowPlayingActive(entity)) return hass;
  const a = entity.attributes;
  const picture = tidyNowPlaying(a.entity_picture);
  const local = url => url.startsWith('/') && !url.startsWith('//');
  if (local(picture)) return hass;
  const normalize = value => tidyNowPlaying(value).toLowerCase();
  const title = normalize(a.media_title), artist = normalize(a.media_artist), album = normalize(a.media_album);
  if (!artist) return hass;

  let fallback = '';
  for (const [id, player] of Object.entries(hass.states)) {
    if (!id.startsWith('media_player.') || !activeMedia.has(player.state)) continue;
    const p = player.attributes || {};
    const playerAlbum = normalize(p.media_album);
    if (normalize(p.media_title) !== title || normalize(p.media_artist) !== artist) continue;
    if (album && playerAlbum && album !== playerAlbum) continue;
    const art = tidyNowPlaying(p.entity_picture);
    if (!art || art === picture || needsArtworkFallback(art)) continue;
    if (local(art)) { fallback = art; break; }
    if (!fallback && /^https?:\/\//i.test(art)) fallback = art;
  }
  if (!fallback) fallback = catalogPicture;
  if (!fallback) return hass;
  // Only change the state snapshot passed to this widget; the live HA state is shared.
  return {...hass, states: {...hass.states, [entityId]: {...entity, attributes: {...a, entity_picture: fallback}}}};
}
