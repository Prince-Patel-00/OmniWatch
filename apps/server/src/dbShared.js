/**
 * Shared database helpers and keyset cursor codec shared across SQLite (db.js)
 * and Neon PostgreSQL (db_neon.js) drivers.
 */

export const SUBSEQUENT_SEASON_TITLE_REGEX = /\b(?:Season\s+([2-9]|\d{2,})|[2-9]\d*(?:nd|rd|th)\s+Season|Final\s+Season|Season\s+Final|Cour\s+([2-9]|\d{2,}))\b/i;

// POSIX ERE equivalent for PostgreSQL ~* operator (single \y word boundaries)
export const SUBSEQUENT_SEASON_PG_REGEX = '\\y(?:Season\\s+(?:[2-9]|\\d{2,})|[2-9]\\d*(?:nd|rd|th)\\s+Season|Final\\s+Season|Season\\s+Final|Cour\\s+(?:[2-9]|\\d{2,}))\\y';

export function safeJsonParse(str, fallback = []) {
  if (!str) return fallback;
  if (typeof str !== 'string') return str;
  try {
    return JSON.parse(str);
  } catch (e) {
    return fallback;
  }
}

export function isSubsequentSeasonTitle(item) {
  if (!item || !item.title) return false;
  if (item.isMovie || item.format === 'Movie' || item.mediaType === 'Movie' || item.media_type === 'Movie') {
    return false;
  }
  return SUBSEQUENT_SEASON_TITLE_REGEX.test(item.title);
}

export function parseExcludeIds(excludeIds) {
  if (!excludeIds) return [];
  const raw = typeof excludeIds === 'string' ? excludeIds.split(',') : Array.from(excludeIds || []);
  const seen = new Set();
  const out = [];
  for (const entry of raw) {
    const clean = String(entry).trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function normalizeSortKey(sort = 'popularity_desc') {
  if (sort === 'year_desc') return 'release_desc';
  if (sort === 'rating_desc' || sort === 'release_desc' || sort === 'title_asc') return sort;
  return 'popularity_desc';
}

export function encodeCursor({ sort = 'popularity_desc', item } = {}) {
  if (!item || !item.id) return null;
  const sKey = normalizeSortKey(sort);
  let v = null;
  if (sKey === 'rating_desc') {
    v = item.rating ?? null;
  } else if (sKey === 'release_desc') {
    v = item.releaseYear ?? item.release_year ?? null;
  } else if (sKey === 'title_asc') {
    v = item.title ?? '';
  } else {
    v = item.popularityScore ?? item.popularity_score ?? null;
  }
  return Buffer.from(JSON.stringify({ sort: sKey, v, id: String(item.id) }), 'utf8').toString('base64url');
}

export function decodeCursor(cursorStr, expectedSort = 'popularity_desc') {
  if (!cursorStr || typeof cursorStr !== 'string') return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursorStr.trim(), 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || !parsed.id) return null;
    const expectedKey = normalizeSortKey(expectedSort);
    if (normalizeSortKey(parsed.sort) !== expectedKey) return null;
    return {
      sort: expectedKey,
      v: parsed.v ?? null,
      id: String(parsed.id)
    };
  } catch (e) {
    return null;
  }
}

export function hydrateSummaryRow(row) {
  const cast = safeJsonParse(row.cast_json, []);
  const mains = Array.isArray(cast) ? cast.filter(c => c.role === 'MAIN') : [];
  const isMovie = row.format === 'Movie' || row.media_type === 'Movie';
  return {
    id: row.id,
    mediaType: row.media_type,
    format: row.format || (isMovie ? 'Movie' : 'Series'),
    isMovie,
    title: row.title,
    originalTitle: row.original_title,
    romajiTitle: row.romaji_title,
    slug: row.slug,
    synopsis: row.synopsis,
    releaseDate: row.release_date,
    releaseYear: row.release_year,
    status: row.status,
    rating: row.rating,
    popularityScore: row.popularity_score,
    posterUrl: row.poster_url,
    backdropUrl: row.backdrop_url,
    totalSeasons: isMovie ? null : row.total_seasons,
    totalEpisodes: row.total_episodes,
    nextAiringEpisode: row.next_airing_episode,
    nextAiringAt: row.next_airing_at,
    genres: safeJsonParse(row.genres_json, []),
    cast: Array.isArray(cast) ? cast.slice(0, 4) : [],
    mainCharacters: (mains.length > 0 ? mains : (Array.isArray(cast) ? cast : [])).slice(0, 4).map(c => ({
      name: c.character,
      image: c.characterImage || c.actorImage || null,
      role: c.role || 'MAIN',
      actor: c.actor || null
    }))
  };
}
