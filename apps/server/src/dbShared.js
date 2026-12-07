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

export function getEffectivePopularity(item) {
  if (!item) return -1;
  const raw = item.popularityScore ?? item.popularity_score;
  if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) return -1;
  const num = Number(raw);
  const mType = item.mediaType ?? item.media_type;
  if (mType === 'Anime') return num / 1500.0;
  if (mType === 'Movie') return num * 2.2;
  if (mType === 'Series') return num * 1.4;
  return num;
}

export const SQLITE_BALANCED_POP_EXPR = `(CASE WHEN popularity_score IS NULL THEN -1 WHEN media_type = 'Anime' THEN popularity_score / 1500.0 WHEN media_type = 'Movie' THEN popularity_score * 2.2 WHEN media_type = 'Series' THEN popularity_score * 1.4 ELSE popularity_score END)`;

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
    v = getEffectivePopularity(item);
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

export function isItemAfterCursor(item, cursorObj) {
  if (!cursorObj || !item || !item.id) return true;
  const itemId = String(item.id);
  if (cursorObj.sort === 'title_asc') {
    const a = String(item.title ?? '');
    const b = String(cursorObj.v ?? '');
    return a > b || (a === b && itemId > cursorObj.id);
  }
  let a;
  if (cursorObj.sort === 'rating_desc') {
    const raw = item.rating;
    a = raw !== null && raw !== undefined && Number.isFinite(Number(raw)) ? Number(raw) : -1;
  } else if (cursorObj.sort === 'release_desc') {
    const raw = item.releaseYear ?? item.release_year;
    a = raw !== null && raw !== undefined && Number.isFinite(Number(raw)) ? Number(raw) : -1;
  } else {
    a = getEffectivePopularity(item);
  }
  const b = cursorObj.v !== null && cursorObj.v !== undefined && Number.isFinite(Number(cursorObj.v)) ? Number(cursorObj.v) : -1;
  return a < b || (a === b && itemId > cursorObj.id);
}

export function appendSqliteKeysetAndSort(sql, params, sort = 'popularity_desc', cursorObj = null) {
  if (cursorObj) {
    if (cursorObj.sort === 'rating_desc') {
      const v = cursorObj.v !== null && Number.isFinite(Number(cursorObj.v)) ? Number(cursorObj.v) : -1;
      sql += ' AND (COALESCE(rating, -1) < ? OR (COALESCE(rating, -1) = ? AND id > ?))';
      params.push(v, v, cursorObj.id);
    } else if (cursorObj.sort === 'release_desc') {
      const v = cursorObj.v !== null && Number.isFinite(Number(cursorObj.v)) ? Math.trunc(Number(cursorObj.v)) : -1;
      sql += ' AND (COALESCE(release_year, -1) < ? OR (COALESCE(release_year, -1) = ? AND id > ?))';
      params.push(v, v, cursorObj.id);
    } else if (cursorObj.sort === 'title_asc') {
      const v = String(cursorObj.v ?? '');
      sql += ' AND (title > ? OR (title = ? AND id > ?))';
      params.push(v, v, cursorObj.id);
    } else {
      const v = cursorObj.v !== null && Number.isFinite(Number(cursorObj.v)) ? Number(cursorObj.v) : -1;
      sql += ` AND (${SQLITE_BALANCED_POP_EXPR} < ? OR (${SQLITE_BALANCED_POP_EXPR} = ? AND id > ?))`;
      params.push(v, v, cursorObj.id);
    }
  }

  switch (sort) {
    case 'rating_desc':
      sql += ' ORDER BY rating DESC NULLS LAST, id ASC';
      break;
    case 'release_desc':
    case 'year_desc':
      sql += ' ORDER BY release_year DESC NULLS LAST, id ASC';
      break;
    case 'title_asc':
      sql += ' ORDER BY title ASC, id ASC';
      break;
    case 'popularity_desc':
    default:
      sql += ` ORDER BY ${SQLITE_BALANCED_POP_EXPR} DESC, id ASC`;
      break;
  }

  return sql;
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
