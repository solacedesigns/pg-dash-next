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
