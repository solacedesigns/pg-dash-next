// Read descriptive metadata for the selected player. Never send Home Assistant identifiers to the public catalog.
const textValue = value => typeof value === 'string' ? value.trim() : '';
const normalizeCredit = value => textValue(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const yearOf = value => String(value ?? '').match(/^([12]\d{3})(?:-|$)/)?.[1] || '';
const cleanLabel = value => {
  const label = textValue(value);
  return label.toLowerCase() === '[no label]' ? '' : label;
};
const quoteSearch = value => '"' + value.replace(/["\\]/g, '\\$&') + '"';

export function playerRelease(attributes) {
  return {
    album: textValue(attributes.media_album_name),
    label: cleanLabel(attributes.media_record_label || attributes.media_label),
    year: yearOf(attributes.media_release_year || attributes.media_album_year || attributes.media_release_date),
  };
}

export function releaseLookupKey(player) {
  return JSON.stringify([player.id, player.title, player.trackArtist, player.release?.album, player.mediaType, player.contentId]);
}

export function chooseCatalogRelease(recordings, player) {
  const artist = normalizeCredit(player.trackArtist), title = normalizeCredit(player.title), album = albumName(player.release.album);
  const releases = new Map();
  for (const recording of recordings || []) {
    const credit = (recording['artist-credit'] || []).map(part => (part.name || part.artist?.name || '') + (part.joinphrase || '')).join('');
    if (normalizeCredit(recording.title) !== title || normalizeCredit(credit) !== artist) continue;
    if (player.duration && recording.length && Math.abs(recording.length / 1000 - player.duration) > 8) continue;
    for (const release of recording.releases || []) {
      if (release.status !== 'Official' || !yearOf(release.date) || (album && albumName(release.title) !== album)) continue;
      if (release['release-group']?.['secondary-types']?.includes('Compilation')) continue;
      releases.set(release.id, release);
    }
  }
  return [...releases.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))[0];
}

function catalogClient(base, interval) {
  let nextRequest = Promise.resolve(), nextRequestAt = 0;
  return (path, params) => {
    const start = nextRequest.then(async () => {
      const delay = nextRequestAt - Date.now();
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      nextRequestAt = Date.now() + interval;
      const url = new URL(path, base);
      url.search = new URLSearchParams(params);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal});
        if (!response.ok) throw new Error(`Catalog request returned ${response.status}`);
        return await response.json();
      } finally { clearTimeout(timeout); }
    });
    nextRequest = start.catch(() => {});
    return start;
  };
}

const musicBrainz = catalogClient('https://musicbrainz.org/ws/2/', 1100);
const itunes = catalogClient('https://itunes.apple.com/', 3100);
const albumName = value => normalizeCredit(textValue(value).replace(/\s[-–—]\s(?:single|ep)$/i, ''));

export function matchITunesSongs(results, player) {
  const artist = normalizeCredit(player.trackArtist), title = normalizeCredit(player.title), album = albumName(player.release.album);
  return (results || []).filter(row => row.kind === 'song' && Number.isSafeInteger(row.collectionId) && row.collectionId > 0
    && normalizeCredit(row.trackName) === title && normalizeCredit(row.artistName) === artist
    && textValue(row.collectionName) && (!album || albumName(row.collectionName) === album)
    && (!player.duration || !row.trackTimeMillis || Math.abs(row.trackTimeMillis / 1000 - player.duration) <= 8));
}

const iTunesCompilation = row => row.isCompilation === true
  || normalizeCredit(row.collectionArtistName || row.artistName) === 'various artists'
  || /\b(?:greatest hits|best of|anthology|original soundtrack|box set|compilation)\b/.test(albumName(row.collectionName));

// iTunes also supports JSONP. Run it in an opaque sandbox when CORS blocks fetch,
// so catalog scripts cannot access the Home Assistant page or its credentials.
function itunesArtworkSearch(params) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.sandbox = 'allow-scripts';
    const url = new URL('https://itunes.apple.com/search');
    url.search = new URLSearchParams({...params, callback: 'catalogResult'});
    const finish = (error, results) => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      frame.remove();
      if (error) reject(error); else resolve({results});
    };
    const receive = event => {
      if (event.source !== frame.contentWindow || event.data?.type !== 'pg-artwork-results') return;
      finish(null, Array.isArray(event.data.results) ? event.data.results : []);
    };
    const timer = setTimeout(() => finish(new Error('Artwork search timed out')), 8000);
    window.addEventListener('message', receive);
    const src = url.href.replace(/&/g, '&amp;');
    frame.srcdoc = `<script>function catalogResult(data){parent.postMessage({type:'pg-artwork-results',results:data.results},'*')}</script><script src="${src}"></script>`;
    document.body.appendChild(frame);
  });
}

/** Find a public cover when the player supplies a private artwork URL. */
export async function lookupTrackArtwork(title, artist, album) {
  const player = {title, trackArtist: artist, release: {album}};
  for (const term of new Set([`${artist} ${title}`, `${title} ${artist}`])) {
    const params = {term, media: 'music', entity: 'song', country: 'US', limit: 50};
    let data;
    try { data = await itunes('search', params); }
    catch { data = await itunesArtworkSearch(params); }
    const exact = matchITunesSongs(data.results, player);
    const matches = exact.length ? exact : matchITunesSongs(data.results, {...player, release: {album: ''}});
    const match = matches.find(row => /^https:\/\/[^/]+\.mzstatic\.com\//i.test(row.artworkUrl100 || '') && !iTunesCompilation(row));
    if (match) return match.artworkUrl100.replace(/\d+x\d+bb(?=\.)/, '1000x1000bb');
  }
  return '';
}

export function chooseITunesRelease(songs, collections, knownAlbum) {
  const byId = new Map((collections || []).filter(row => row.wrapperType === 'collection').map(row => [row.collectionId, row]));
  const matches = songs.map(song => {
    const collection = byId.get(song.collectionId);
    return {song, collection: collection && albumName(collection.collectionName) === albumName(song.collectionName) ? collection : null};
  }).filter(({song, collection}) => knownAlbum || (!iTunesCompilation(song) && (!collection || !iTunesCompilation(collection))));
  const date = ({song, collection}) => {
    const value = collection?.releaseDate || song.releaseDate;
    return yearOf(value) ? value.slice(0, 10) : '9999-99-99';
  };
  matches.sort((a, b) => date(a).localeCompare(date(b)) || a.song.collectionId - b.song.collectionId);
  const match = matches[0];
  if (!match) return {};
  const {song, collection} = match;
  const rightsCredit = textValue(collection?.copyright).match(/^℗\s*[12]\d{3}\s+(.+)$/iu)?.[1];
  return {
    album: collection?.collectionName || song.collectionName,
    label: cleanLabel(collection?.recordLabel || collection?.label || rightsCredit),
    year: yearOf(collection?.releaseDate || song.releaseDate),
  };
}

async function lookupITunes(player) {
  let songs = [];
  for (const term of new Set([`${player.trackArtist} ${player.title}`, `${player.title} ${player.trackArtist}`])) {
    const data = await itunes('search', {term, media: 'music', entity: 'song', country: 'US', limit: 50});
    songs = matchITunesSongs(data.results, player);
    if (songs.length) break;
  }
  if (!songs.length) return {};
  const ids = [...new Set(songs.map(song => song.collectionId))].slice(0, 20).join(',');
  let collections = [];
  try { collections = (await itunes('lookup', {id: ids, country: 'US', entity: 'album'})).results; }
  catch { /* Use matching song results when the collection lookup is unavailable. */ }
  return chooseITunesRelease(songs, collections, player.release.album);
}

export async function loadPlayerRelease(player, hass, online) {
  const release = {...player.release};
  let artist = player.trackArtist;
  let mediaType = player.radioTrack ? 'track' : player.mediaType;
  if (['music_assistant', 'mass'].includes(player.platform) && hass.services?.music_assistant?.get_queue) {
    try {
      const result = await hass.connection.sendMessagePromise({type: 'call_service', domain: 'music_assistant',
        service: 'get_queue', target: {entity_id: player.id}, return_response: true});
      const item = result.response?.[player.id]?.current_item?.media_item;
      if (item?.media_type === 'radio' && !player.radioTrack) return release;
      if (item?.media_type === 'track' && normalizeCredit(item.name) === normalizeCredit(player.title)) {
        mediaType = 'track';
        const queueAlbum = textValue(item.album?.name);
        if (!release.album || normalizeCredit(release.album) === normalizeCredit(queueAlbum)) {
          release.album ||= queueAlbum;
          release.label ||= cleanLabel(item.album?.label);
          release.year ||= yearOf(item.album?.year || item.album?.release_date);
        }
        artist ||= (item.artists || []).map(a => a.name).filter(Boolean).join(', ');
      }
    } catch { /* Queue details can be unavailable on older players. */ }
  }
  if (!online || !artist || !/^(music|track|song)?$/.test(mediaType || '') || (!release.album && !player.duration && mediaType !== 'track')
      || (release.album && release.label && release.year)) return release;
  try {
    const apple = await lookupITunes({...player, trackArtist: artist, release});
    release.album ||= apple.album || '';
    release.year ||= apple.year || '';
    release.label ||= apple.label || '';
  } catch { /* Try MusicBrainz when the iTunes catalog is unavailable. */ }
  if (release.album && release.label && release.year) return release;
  try {
    const query = [`recording:${quoteSearch(player.title)}`, `artist:${quoteSearch(artist)}`, 'status:official'];
    if (release.album) query.push(`release:${quoteSearch(release.album)}`);
    const results = await musicBrainz('recording', {query: query.join(' AND '), limit: 16, fmt: 'json'});
    const match = chooseCatalogRelease(results.recordings, {...player, trackArtist: artist, release});
    if (!match) return release;
    release.album ||= match.title;
    release.year ||= yearOf(match.date);
    if (!release.label && /^[a-f0-9-]{36}$/i.test(match.id)) {
      const detail = await musicBrainz(`release/${match.id}`, {inc: 'labels', fmt: 'json'});
      release.label = [...new Set((detail['label-info'] || []).map(info => cleanLabel(info.label?.name)).filter(Boolean))].join(', ');
    }
  } catch { /* Keep any local or already matched fields when the catalog is unavailable. */ }
  return release;
}
