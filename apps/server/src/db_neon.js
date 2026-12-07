import { neon } from '@neondatabase/serverless';
import { generateDefaultMirrors, DEFAULT_MIRROR_REGISTRY, normalizeTitle } from '@omniwatch/shared';
import { hashPassword, DEFAULT_USER_ID, DEFAULT_USER_EMAIL } from './auth.js';
import { decodeCursor, parseExcludeIds, hydrateSummaryRow, safeJsonParse, isSubsequentSeasonTitle, SUBSEQUENT_SEASON_PG_REGEX } from './dbShared.js';
export { isSubsequentSeasonTitle };

let sqlClient = null;
let schemaInitialized = false;
let schemaInitPromise = null;
let mirrorCache = { data: null, expiresAt: 0 };
const MIRROR_CACHE_TTL_MS = 60 * 1000;

function invalidateMirrorCache() {
  mirrorCache = { data: null, expiresAt: 0 };
}

function getSql() {
  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL or POSTGRES_URL environment variable is not defined for Neon PostgreSQL.');
  }
  if (!sqlClient) {
    sqlClient = neon(dbUrl);
  }
  return sqlClient;
}

export async function initDB() {
  if (schemaInitialized) {
    return;
  }
  if (schemaInitPromise) {
    return schemaInitPromise;
  }
  schemaInitPromise = (async () => {
    const sql = getSql();

    // Fast path: if schema, keyset indexes & default mirror seed already exist, skip DDL round-trips
    try {
      const check = await sql`
        SELECT
          to_regclass('public.mirror_sources')::text AS ms,
          to_regclass('public.user_sources')::text AS us,
          to_regclass('public.users')::text AS usr,
          to_regclass('public.idx_cached_media_balanced_pop_v3')::text AS kidx,
          (SELECT COUNT(*)::int FROM mirror_sources) AS mirror_count
      `;
      if (check?.[0]?.ms && check?.[0]?.us && check?.[0]?.usr && check?.[0]?.kidx && check[0].mirror_count >= DEFAULT_MIRROR_REGISTRY.length) {
        schemaInitialized = true;
        return;
      }
    } catch (e) {}

  // Create tables in PostgreSQL
  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
    );
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);`;

  await sql`
    CREATE TABLE IF NOT EXISTS cached_media (
      id TEXT PRIMARY KEY,
      media_type TEXT NOT NULL,
      title TEXT NOT NULL,
      original_title TEXT,
      romaji_title TEXT,
      slug TEXT,
      synopsis TEXT,
      tagline TEXT,
      release_date TEXT,
      release_year INTEGER,
      runtime_minutes INTEGER,
      status TEXT NOT NULL,
      rating DOUBLE PRECISION,
      vote_count INTEGER,
      popularity_score DOUBLE PRECISION,
      poster_url TEXT,
      backdrop_url TEXT,
      banner_url TEXT,
      genres_json TEXT,
      country_of_origin TEXT,
      studios_json TEXT,
      networks_json TEXT,
      creators_json TEXT,
      cast_json TEXT,
      related_json TEXT,
      sources_json TEXT,
      format TEXT DEFAULT 'Series',
      total_seasons INTEGER DEFAULT 1,
      total_episodes INTEGER,
      next_airing_episode INTEGER,
      next_airing_at TEXT,
      last_synced_at TEXT NOT NULL,
      cache_ttl_hours INTEGER DEFAULT 48,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
    );
  `;

  await sql`CREATE INDEX IF NOT EXISTS idx_cached_media_type ON cached_media(media_type);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_cached_media_title ON cached_media(title);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_cached_media_popularity ON cached_media(popularity_score);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_cached_media_pop_keyset ON cached_media((COALESCE(popularity_score, -1::double precision)) DESC, id ASC);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_cached_media_balanced_pop_v3 ON cached_media((CASE WHEN popularity_score IS NULL THEN -1::double precision WHEN media_type = 'Anime' THEN popularity_score / 1500.0 WHEN media_type = 'Movie' THEN popularity_score * 2.2 WHEN media_type = 'Series' THEN popularity_score * 1.4 ELSE popularity_score END) DESC, id ASC);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_cached_media_rating_keyset ON cached_media((COALESCE(rating, -1::double precision)) DESC, id ASC);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_cached_media_year_keyset ON cached_media((COALESCE(release_year, -1)) DESC, id ASC);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_cached_media_lower_title ON cached_media(LOWER(title) ASC, id ASC);`;
  try {
    await sql`CREATE EXTENSION IF NOT EXISTS pg_trgm;`;
    await sql`CREATE INDEX IF NOT EXISTS idx_cached_media_search_trgm ON cached_media USING gin ((LOWER(COALESCE(title, '') || ' ' || COALESCE(original_title, '') || ' ' || COALESCE(romaji_title, '') || ' ' || COALESCE(slug, '') || ' ' || COALESCE(cast_json, ''))) gin_trgm_ops);`;
  } catch (e) {}

  await sql`
    CREATE TABLE IF NOT EXISTS media_provider_mappings (
      canonical_id TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      external_id TEXT NOT NULL,
      external_url TEXT,
      matched_confidence DOUBLE PRECISION DEFAULT 1.0,
      PRIMARY KEY (provider_name, external_id),
      FOREIGN KEY(canonical_id) REFERENCES cached_media(id) ON DELETE CASCADE
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS media_seasons (
      canonical_id TEXT NOT NULL,
      season_number INTEGER NOT NULL,
      title TEXT,
      overview TEXT,
      episode_count INTEGER NOT NULL DEFAULT 0,
      poster_url TEXT,
      air_date TEXT,
      PRIMARY KEY (canonical_id, season_number),
      FOREIGN KEY(canonical_id) REFERENCES cached_media(id) ON DELETE CASCADE
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS media_episodes (
      canonical_id TEXT NOT NULL,
      season_number INTEGER NOT NULL,
      episode_number INTEGER NOT NULL,
      title TEXT,
      overview TEXT,
      air_date TEXT,
      runtime_minutes INTEGER,
      still_url TEXT,
      vote_average DOUBLE PRECISION,
      PRIMARY KEY (canonical_id, season_number, episode_number),
      FOREIGN KEY(canonical_id) REFERENCES cached_media(id) ON DELETE CASCADE
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS media_trailers (
      id TEXT PRIMARY KEY,
      canonical_id TEXT NOT NULL,
      source_site TEXT NOT NULL DEFAULT 'YouTube',
      video_key TEXT NOT NULL,
      title TEXT,
      thumbnail_url TEXT,
      is_official INTEGER DEFAULT 1,
      FOREIGN KEY(canonical_id) REFERENCES cached_media(id) ON DELETE CASCADE
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS media_watch_providers (
      id TEXT PRIMARY KEY,
      canonical_id TEXT NOT NULL,
      region_code TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      provider_logo_url TEXT,
      availability_type TEXT NOT NULL,
      web_url TEXT,
      display_priority INTEGER DEFAULT 10,
      last_verified_at TEXT NOT NULL,
      FOREIGN KEY(canonical_id) REFERENCES cached_media(id) ON DELETE CASCADE
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS catalog_items (
      id TEXT PRIMARY KEY,
      canonical_id TEXT NOT NULL,
      user_id TEXT DEFAULT 'user_makisanis106',
      media_type TEXT NOT NULL,
      format TEXT DEFAULT 'Series',
      title TEXT NOT NULL,
      poster_url TEXT,
      backdrop_url TEXT,
      release_year INTEGER,
      user_status TEXT NOT NULL,
      is_favorite INTEGER DEFAULT 0,
      is_rewatching INTEGER DEFAULT 0,
      user_rating DOUBLE PRECISION,
      current_season INTEGER DEFAULT 1,
      seasons_completed INTEGER DEFAULT 0,
      total_seasons INTEGER DEFAULT 1,
      current_episode INTEGER DEFAULT 0,
      total_episodes INTEGER,
      notes TEXT,
      tags_json TEXT,
      started_at TEXT,
      completed_at TEXT,
      last_watched_at TEXT,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
    );
  `;

  await sql`CREATE INDEX IF NOT EXISTS idx_catalog_status ON catalog_items(user_status);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_catalog_type ON catalog_items(media_type);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_catalog_canonical ON catalog_items(canonical_id);`;

  await sql`
    CREATE TABLE IF NOT EXISTS catalog_episode_progress (
      catalog_item_id TEXT NOT NULL,
      user_id TEXT DEFAULT 'user_makisanis106',
      season_number INTEGER NOT NULL,
      episode_number INTEGER NOT NULL,
      is_watched INTEGER NOT NULL DEFAULT 1,
      watched_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
      PRIMARY KEY (catalog_item_id, season_number, episode_number),
      FOREIGN KEY(catalog_item_id) REFERENCES catalog_items(id) ON DELETE CASCADE
    );
  `;

  try {
    await sql`ALTER TABLE cached_media ADD COLUMN IF NOT EXISTS related_json TEXT;`;
    await sql`ALTER TABLE cached_media ADD COLUMN IF NOT EXISTS sources_json TEXT;`;
    await sql`ALTER TABLE cached_media ADD COLUMN IF NOT EXISTS format TEXT DEFAULT 'Series';`;

    await sql`ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS format TEXT DEFAULT 'Series';`;
    await sql`ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS is_rewatching INTEGER DEFAULT 0;`;
    await sql`ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS seasons_completed INTEGER DEFAULT 0;`;
    await sql`ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS total_seasons INTEGER DEFAULT 1;`;
    await sql`ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS user_id TEXT DEFAULT 'user_makisanis106';`;
    await sql`ALTER TABLE catalog_episode_progress ADD COLUMN IF NOT EXISTS user_id TEXT DEFAULT 'user_makisanis106';`;

    // Seed default user if not exists
    const existingUser = await sql`SELECT id FROM users WHERE email = ${DEFAULT_USER_EMAIL} LIMIT 1`;
    if (!existingUser || existingUser.length === 0) {
      const seedHash = hashPassword('OutCast106');
      await sql`
        INSERT INTO users (id, email, password_hash, display_name)
        VALUES (${DEFAULT_USER_ID}, ${DEFAULT_USER_EMAIL}, ${seedHash}, 'Maki Sanis')
        ON CONFLICT (email) DO NOTHING;
      `;
    }

    // Migrate any unassigned legacy catalog records
    await sql`UPDATE catalog_items SET user_id = 'user_makisanis106' WHERE user_id IS NULL OR user_id = '';`;
    await sql`UPDATE catalog_episode_progress SET user_id = 'user_makisanis106' WHERE user_id IS NULL OR user_id = '';`;

    // Clean up movie seasons so Movie records don't have total_seasons
    await sql`UPDATE cached_media SET total_seasons = NULL WHERE media_type = 'Movie' OR format = 'Movie';`;
    await sql`UPDATE catalog_items SET total_seasons = NULL, seasons_completed = 0 WHERE media_type = 'Movie';`;

    await sql`CREATE INDEX IF NOT EXISTS idx_catalog_user ON catalog_items(user_id);`;
    await sql`CREATE INDEX IF NOT EXISTS idx_catalog_user_status ON catalog_items(user_id, user_status);`;
    await sql`CREATE INDEX IF NOT EXISTS idx_catalog_user_canonical ON catalog_items(user_id, canonical_id);`;
    await sql`CREATE INDEX IF NOT EXISTS idx_progress_user ON catalog_episode_progress(user_id);`;
  } catch (err) {
    console.error('Migration warning in Neon:', err.message);
  }

  await sql`
    CREATE TABLE IF NOT EXISTS mirror_sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      type TEXT NOT NULL,
      quality TEXT DEFAULT '1080p HD',
      audio TEXT DEFAULT 'Multi-Audio',
      current_domain TEXT NOT NULL,
      candidate_domains TEXT NOT NULL,
      search_template TEXT NOT NULL,
      direct_url_template TEXT,
      status TEXT DEFAULT 'Working',
      latency_ms INTEGER DEFAULT 0,
      last_checked_at TEXT,
      is_enabled INTEGER DEFAULT 1,
      status_note TEXT,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (CURRENT_TIMESTAMP::text),
      updated_at TEXT DEFAULT (CURRENT_TIMESTAMP::text)
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS user_sources (
      id TEXT PRIMARY KEY,
      canonical_id TEXT NOT NULL,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      quality TEXT,
      language TEXT,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
      FOREIGN KEY(canonical_id) REFERENCES cached_media(id) ON DELETE CASCADE
    );
  `;

  // Seed default mirror sources in a single batched query
  const mirrorRecords = DEFAULT_MIRROR_REGISTRY.map(m => ({
    id: m.id,
    name: m.name,
    category: m.category,
    type: m.type,
    quality: m.quality || '1080p HD',
    audio: m.audio || 'Multi-Audio',
    current_domain: m.currentDomain,
    candidate_domains: JSON.stringify(m.candidateDomains || [m.currentDomain]),
    search_template: m.searchTemplate,
    direct_url_template: m.directUrlTemplate || null,
    status_note: m.statusNote || null,
    sort_order: m.sortOrder || 0
  }));

  await sql`
    INSERT INTO mirror_sources (
      id, name, category, type, quality, audio, current_domain, candidate_domains,
      search_template, direct_url_template, status_note, sort_order
    )
    SELECT id, name, category, type, quality, audio, current_domain, candidate_domains,
           search_template, direct_url_template, status_note, sort_order
    FROM jsonb_to_recordset(${JSON.stringify(mirrorRecords)}::jsonb) AS x(
      id text, name text, category text, type text, quality text, audio text,
      current_domain text, candidate_domains text, search_template text,
      direct_url_template text, status_note text, sort_order int
    )
    ON CONFLICT (id) DO NOTHING;
  `;

  console.log('✅ [Neon PostgreSQL] Database schema initialized successfully');
  schemaInitialized = true;
  })();

  try {
    return await schemaInitPromise;
  } finally {
    schemaInitPromise = null;
  }
}

export async function updateMediaTotalSeasons(canonicalId, totalSeasons) {
  if (!canonicalId || !totalSeasons) return;
  const sql = getSql();
  await sql`
    UPDATE cached_media
    SET total_seasons = GREATEST(COALESCE(total_seasons, 1), ${totalSeasons})
    WHERE id = ${canonicalId};
  `;
}

export async function saveCanonicalMediaBatch(items) {
  if (!Array.isArray(items) || items.length === 0) return;
  const sql = getSql();
  const now = new Date().toISOString();

  const mediaRecords = [];
  const mappingRecords = [];
  const seenMappingKeys = new Set();

  for (const media of items) {
    if (!media || !media.id || !media.title) continue;
    const isAnimeSource = media.id.startsWith('omni_ani_') || media.id.startsWith('omni_kitsu_');
    const mediaType = isAnimeSource ? 'Anime' : (media.mediaType || 'Anime');
    const isMovie = Boolean(media.isMovie || media.format === 'Movie' || media.mediaType === 'Movie');
    const format = media.format || (isMovie ? 'Movie' : 'Series');
    const relatedList = media.relatedMedia || media.related || [];
    const releaseYear = media.releaseYear || (media.releaseDate ? parseInt(media.releaseDate.substring(0, 4), 10) : null);

    mediaRecords.push({
      id: media.id,
      media_type: mediaType,
      title: media.title,
      original_title: media.originalTitle || null,
      romaji_title: media.romajiTitle || null,
      slug: media.slug || media.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      synopsis: media.synopsis || null,
      tagline: media.tagline || null,
      release_date: media.releaseDate || null,
      release_year: Number.isFinite(releaseYear) ? releaseYear : null,
      runtime_minutes: media.runtimeMinutes || null,
      status: media.status || 'Released',
      rating: media.rating ?? null,
      vote_count: media.voteCount || 0,
      popularity_score: media.popularityScore || 0,
      poster_url: media.posterUrl || null,
      backdrop_url: media.backdropUrl || media.posterUrl || null,
      banner_url: media.bannerUrl || media.backdropUrl || null,
      genres_json: JSON.stringify(media.genres || []),
      country_of_origin: media.countryOfOrigin || null,
      studios_json: JSON.stringify(media.studios || []),
      networks_json: JSON.stringify(media.networks || []),
      creators_json: JSON.stringify(media.creators || []),
      cast_json: JSON.stringify(media.cast || []),
      related_json: JSON.stringify(relatedList),
      sources_json: JSON.stringify([]),
      format,
      total_seasons: isMovie ? null : Math.max(media.totalSeasons || 1, Array.isArray(media.seasons) ? media.seasons.length : 1),
      total_episodes: media.totalEpisodes || null,
      next_airing_episode: media.nextAiringEpisode || null,
      next_airing_at: media.nextAiringAt || null,
      last_synced_at: now,
      cache_ttl_hours: media.cacheTtlHours || 48
    });

    if (Array.isArray(media.providerMappings)) {
      for (const m of media.providerMappings) {
        if (!m || !m.provider || !m.id) continue;
        const key = `${m.provider}:${m.id}`;
        if (seenMappingKeys.has(key)) continue;
        seenMappingKeys.add(key);
        mappingRecords.push({
          canonical_id: media.id,
          provider_name: m.provider,
          external_id: String(m.id),
          external_url: m.url || null,
          matched_confidence: m.confidence || 1.0
        });
      }
    }
  }

  if (mediaRecords.length === 0) return;

  await sql`
    INSERT INTO cached_media (
      id, media_type, title, original_title, romaji_title, slug,
      synopsis, tagline, release_date, release_year, runtime_minutes,
      status, rating, vote_count, popularity_score, poster_url,
      backdrop_url, banner_url, genres_json, country_of_origin,
      studios_json, networks_json, creators_json, cast_json, related_json, sources_json,
      format, total_seasons, total_episodes, next_airing_episode,
      next_airing_at, last_synced_at, cache_ttl_hours
    )
    SELECT id, media_type, title, original_title, romaji_title, slug,
      synopsis, tagline, release_date, release_year, runtime_minutes,
      status, rating, vote_count, popularity_score, poster_url,
      backdrop_url, banner_url, genres_json, country_of_origin,
      studios_json, networks_json, creators_json, cast_json, related_json, sources_json,
      format, total_seasons, total_episodes, next_airing_episode,
      next_airing_at, last_synced_at, cache_ttl_hours
    FROM jsonb_to_recordset(${JSON.stringify(mediaRecords)}::jsonb) AS x(
      id text, media_type text, title text, original_title text, romaji_title text, slug text,
      synopsis text, tagline text, release_date text, release_year int, runtime_minutes int,
      status text, rating double precision, vote_count int, popularity_score double precision, poster_url text,
      backdrop_url text, banner_url text, genres_json text, country_of_origin text,
      studios_json text, networks_json text, creators_json text, cast_json text, related_json text, sources_json text,
      format text, total_seasons int, total_episodes int, next_airing_episode int,
      next_airing_at text, last_synced_at text, cache_ttl_hours int
    )
    ON CONFLICT (id) DO UPDATE SET
      media_type = EXCLUDED.media_type,
      title = EXCLUDED.title,
      original_title = EXCLUDED.original_title,
      romaji_title = EXCLUDED.romaji_title,
      slug = COALESCE(EXCLUDED.slug, cached_media.slug),
      synopsis = COALESCE(NULLIF(EXCLUDED.synopsis, ''), cached_media.synopsis),
      release_date = COALESCE(EXCLUDED.release_date, cached_media.release_date),
      release_year = COALESCE(EXCLUDED.release_year, cached_media.release_year),
      status = EXCLUDED.status,
      rating = COALESCE(EXCLUDED.rating, cached_media.rating),
      vote_count = GREATEST(COALESCE(EXCLUDED.vote_count, 0), COALESCE(cached_media.vote_count, 0)),
      popularity_score = GREATEST(COALESCE(EXCLUDED.popularity_score, 0), COALESCE(cached_media.popularity_score, 0)),
      poster_url = COALESCE(EXCLUDED.poster_url, cached_media.poster_url),
      backdrop_url = COALESCE(EXCLUDED.backdrop_url, cached_media.backdrop_url),
      banner_url = COALESCE(EXCLUDED.banner_url, cached_media.banner_url),
      genres_json = CASE WHEN EXCLUDED.genres_json IS NOT NULL AND EXCLUDED.genres_json != '[]' THEN EXCLUDED.genres_json ELSE cached_media.genres_json END,
      cast_json = CASE WHEN EXCLUDED.cast_json IS NOT NULL AND EXCLUDED.cast_json != '[]' THEN EXCLUDED.cast_json ELSE cached_media.cast_json END,
      format = EXCLUDED.format,
      total_seasons = CASE WHEN EXCLUDED.format = 'Movie' OR EXCLUDED.media_type = 'Movie' THEN NULL ELSE GREATEST(COALESCE(EXCLUDED.total_seasons, 1), COALESCE(cached_media.total_seasons, 1)) END,
      total_episodes = GREATEST(COALESCE(EXCLUDED.total_episodes, 0), COALESCE(cached_media.total_episodes, 0)),
      next_airing_episode = EXCLUDED.next_airing_episode,
      next_airing_at = EXCLUDED.next_airing_at,
      last_synced_at = EXCLUDED.last_synced_at;
  `;

  if (mappingRecords.length > 0) {
    await sql`
      INSERT INTO media_provider_mappings (
        canonical_id, provider_name, external_id, external_url, matched_confidence
      )
      SELECT canonical_id, provider_name, external_id, external_url, matched_confidence
      FROM jsonb_to_recordset(${JSON.stringify(mappingRecords)}::jsonb) AS x(
        canonical_id text, provider_name text, external_id text, external_url text, matched_confidence double precision
      )
      ON CONFLICT (provider_name, external_id) DO UPDATE SET
        canonical_id = EXCLUDED.canonical_id,
        external_url = COALESCE(EXCLUDED.external_url, media_provider_mappings.external_url);
    `;
  }
}

export async function saveCanonicalMedia(media) {
  if (!media || !media.id) return null;
  const sql = getSql();

  const isAnimeSource = media.id.startsWith('omni_ani_') || media.id.startsWith('omni_kitsu_');
  const mediaType = isAnimeSource ? 'Anime' : (media.mediaType || 'Anime');
  const isMovie = Boolean(media.isMovie || media.format === 'Movie' || media.mediaType === 'Movie');
  const format = media.format || (isMovie ? 'Movie' : 'Series');
  const relatedList = media.relatedMedia || media.related || [];

  const now = new Date().toISOString();
  await sql`
    INSERT INTO cached_media (
      id, media_type, title, original_title, romaji_title, slug,
      synopsis, tagline, release_date, release_year, runtime_minutes,
      status, rating, vote_count, popularity_score, poster_url,
      backdrop_url, banner_url, genres_json, country_of_origin,
      studios_json, networks_json, creators_json, cast_json, related_json, sources_json,
      format, total_seasons, total_episodes, next_airing_episode,
      next_airing_at, last_synced_at, cache_ttl_hours
    ) VALUES (
      ${media.id}, ${mediaType}, ${media.title}, ${media.originalTitle || null},
      ${media.romajiTitle || null}, ${media.slug || media.title?.toLowerCase().replace(/[^a-z0-9]+/g, '-') || null}, ${media.synopsis || null},
      ${media.tagline || null}, ${media.releaseDate || null}, ${media.releaseYear || (media.releaseDate ? parseInt(media.releaseDate.substring(0, 4), 10) : null)},
      ${media.runtimeMinutes || null}, ${media.status || 'Released'}, ${media.rating || null},
      ${media.voteCount || 0}, ${media.popularityScore || 0}, ${media.posterUrl || null},
      ${media.backdropUrl || media.posterUrl || null}, ${media.bannerUrl || media.backdropUrl || null}, ${JSON.stringify(media.genres || [])},
      ${media.countryOfOrigin || null}, ${JSON.stringify(media.studios || [])},
      ${JSON.stringify(media.networks || [])}, ${JSON.stringify(media.creators || [])},
      ${JSON.stringify(media.cast || [])}, ${JSON.stringify(relatedList)},
      ${JSON.stringify(media.sources || [])}, ${format},
      ${isMovie ? null : Math.max(media.totalSeasons || 1, Array.isArray(media.seasons) ? media.seasons.length : 1)}, ${media.totalEpisodes || null}, ${media.nextAiringEpisode || null},
      ${media.nextAiringAt || null}, ${now}, ${media.cacheTtlHours || 48}
    )
    ON CONFLICT (id) DO UPDATE SET
      media_type = EXCLUDED.media_type,
      title = EXCLUDED.title,
      original_title = EXCLUDED.original_title,
      romaji_title = EXCLUDED.romaji_title,
      slug = COALESCE(EXCLUDED.slug, cached_media.slug),
      synopsis = EXCLUDED.synopsis,
      tagline = EXCLUDED.tagline,
      release_date = EXCLUDED.release_date,
      release_year = EXCLUDED.release_year,
      runtime_minutes = EXCLUDED.runtime_minutes,
      status = EXCLUDED.status,
      rating = EXCLUDED.rating,
      vote_count = EXCLUDED.vote_count,
      popularity_score = EXCLUDED.popularity_score,
      poster_url = EXCLUDED.poster_url,
      backdrop_url = EXCLUDED.backdrop_url,
      banner_url = EXCLUDED.banner_url,
      genres_json = EXCLUDED.genres_json,
      country_of_origin = EXCLUDED.country_of_origin,
      studios_json = EXCLUDED.studios_json,
      networks_json = EXCLUDED.networks_json,
      creators_json = EXCLUDED.creators_json,
      cast_json = EXCLUDED.cast_json,
      related_json = EXCLUDED.related_json,
      sources_json = COALESCE(NULLIF(EXCLUDED.sources_json, '[]'), cached_media.sources_json),
      format = EXCLUDED.format,
      total_seasons = CASE WHEN EXCLUDED.format = 'Movie' OR EXCLUDED.media_type = 'Movie' THEN NULL ELSE GREATEST(COALESCE(EXCLUDED.total_seasons, 1), COALESCE(cached_media.total_seasons, 1), (SELECT COUNT(*)::int FROM media_seasons WHERE canonical_id = cached_media.id)) END,
      total_episodes = GREATEST(COALESCE(EXCLUDED.total_episodes, 0), COALESCE(cached_media.total_episodes, 0)),
      next_airing_episode = EXCLUDED.next_airing_episode,
      next_airing_at = EXCLUDED.next_airing_at,
      last_synced_at = EXCLUDED.last_synced_at,
      cache_ttl_hours = EXCLUDED.cache_ttl_hours;
  `;

  // Batch all child inserts concurrently via jsonb_to_recordset (5 parallel queries instead of 150+ sequential!)
  const childOps = [];

  if (Array.isArray(media.providerMappings) && media.providerMappings.length > 0) {
    const mapRows = media.providerMappings
      .filter(m => m && m.provider && m.id)
      .map(m => ({
        canonical_id: media.id,
        provider_name: m.provider,
        external_id: String(m.id),
        external_url: m.url || null,
        matched_confidence: m.confidence || 1.0
      }));
    if (mapRows.length > 0) {
      childOps.push(sql`
        INSERT INTO media_provider_mappings (canonical_id, provider_name, external_id, external_url, matched_confidence)
        SELECT canonical_id, provider_name, external_id, external_url, matched_confidence
        FROM jsonb_to_recordset(${JSON.stringify(mapRows)}::jsonb) AS x(
          canonical_id text, provider_name text, external_id text, external_url text, matched_confidence double precision
        )
        ON CONFLICT (provider_name, external_id) DO UPDATE SET
          canonical_id = EXCLUDED.canonical_id,
          external_url = COALESCE(EXCLUDED.external_url, media_provider_mappings.external_url);
      `);
    }
  } else if (media.providerMappings && typeof media.providerMappings === 'object') {
    const mapRows = Object.entries(media.providerMappings)
      .filter(([, externalId]) => Boolean(externalId))
      .map(([providerName, externalId]) => ({
        canonical_id: media.id,
        provider_name: providerName,
        external_id: String(externalId),
        external_url: null
      }));
    if (mapRows.length > 0) {
      childOps.push(sql`
        INSERT INTO media_provider_mappings (canonical_id, provider_name, external_id, external_url)
        SELECT canonical_id, provider_name, external_id, external_url
        FROM jsonb_to_recordset(${JSON.stringify(mapRows)}::jsonb) AS x(
          canonical_id text, provider_name text, external_id text, external_url text
        )
        ON CONFLICT (provider_name, external_id) DO UPDATE SET canonical_id = EXCLUDED.canonical_id;
      `);
    }
  }

  const seasonRows = [];
  const epRowsMap = new Map();

  if (Array.isArray(media.seasons)) {
    for (const s of media.seasons) {
      seasonRows.push({
        canonical_id: media.id,
        season_number: s.seasonNumber,
        title: s.title || `Season ${s.seasonNumber}`,
        overview: s.overview || null,
        episode_count: s.episodeCount || (Array.isArray(s.episodes) ? s.episodes.length : 0),
        poster_url: s.posterUrl || null,
        air_date: s.airDate || null
      });
      if (Array.isArray(s.episodes)) {
        for (const ep of s.episodes) {
          epRowsMap.set(`${s.seasonNumber}:${ep.episodeNumber}`, {
            canonical_id: media.id,
            season_number: s.seasonNumber,
            episode_number: ep.episodeNumber,
            title: ep.title || `Episode ${ep.episodeNumber}`,
            overview: ep.overview || null,
            air_date: ep.airDate || null,
            runtime_minutes: ep.runtimeMinutes || null,
            still_url: ep.stillUrl || null,
            vote_average: ep.voteAverage || null
          });
        }
      }
    }
  }

  if (Array.isArray(media.episodes)) {
    for (const ep of media.episodes) {
      const sNum = ep.seasonNumber || 1;
      epRowsMap.set(`${sNum}:${ep.episodeNumber}`, {
        canonical_id: media.id,
        season_number: sNum,
        episode_number: ep.episodeNumber,
        title: ep.title || `Episode ${ep.episodeNumber}`,
        overview: ep.overview || null,
        air_date: ep.airDate || null,
        runtime_minutes: ep.runtimeMinutes || null,
        still_url: ep.stillUrl || null,
        vote_average: ep.voteAverage || null
      });
    }
  }

  if (seasonRows.length > 0) {
    childOps.push(sql`
      INSERT INTO media_seasons (canonical_id, season_number, title, overview, episode_count, poster_url, air_date)
      SELECT canonical_id, season_number, title, overview, episode_count, poster_url, air_date
      FROM jsonb_to_recordset(${JSON.stringify(seasonRows)}::jsonb) AS x(
        canonical_id text, season_number int, title text, overview text, episode_count int, poster_url text, air_date text
      )
      ON CONFLICT (canonical_id, season_number) DO UPDATE SET
        title = EXCLUDED.title,
        overview = EXCLUDED.overview,
        episode_count = EXCLUDED.episode_count,
        poster_url = EXCLUDED.poster_url,
        air_date = EXCLUDED.air_date;
    `);
  }

  const epRows = Array.from(epRowsMap.values());
  if (epRows.length > 0) {
    childOps.push(sql`
      INSERT INTO media_episodes (canonical_id, season_number, episode_number, title, overview, air_date, runtime_minutes, still_url, vote_average)
      SELECT canonical_id, season_number, episode_number, title, overview, air_date, runtime_minutes, still_url, vote_average
      FROM jsonb_to_recordset(${JSON.stringify(epRows)}::jsonb) AS x(
        canonical_id text, season_number int, episode_number int, title text, overview text,
        air_date text, runtime_minutes int, still_url text, vote_average double precision
      )
      ON CONFLICT (canonical_id, season_number, episode_number) DO UPDATE SET
        title = EXCLUDED.title,
        overview = EXCLUDED.overview,
        air_date = EXCLUDED.air_date,
        runtime_minutes = EXCLUDED.runtime_minutes,
        still_url = EXCLUDED.still_url,
        vote_average = EXCLUDED.vote_average;
    `);
  }

  if (Array.isArray(media.trailers) && media.trailers.length > 0) {
    const trRows = media.trailers.map(t => ({
      id: t.id || `${media.id}_tr_${t.videoKey}`,
      canonical_id: media.id,
      source_site: t.site || t.sourceSite || 'YouTube',
      video_key: t.videoKey,
      title: t.title || 'Official Trailer',
      thumbnail_url: t.thumbnailUrl || `https://img.youtube.com/vi/${t.videoKey}/hqdefault.jpg`,
      is_official: t.isOfficial ? 1 : 0
    }));
    childOps.push(sql`
      INSERT INTO media_trailers (id, canonical_id, source_site, video_key, title, thumbnail_url, is_official)
      SELECT id, canonical_id, source_site, video_key, title, thumbnail_url, is_official
      FROM jsonb_to_recordset(${JSON.stringify(trRows)}::jsonb) AS x(
        id text, canonical_id text, source_site text, video_key text, title text, thumbnail_url text, is_official int
      )
      ON CONFLICT (id) DO UPDATE SET
        video_key = EXCLUDED.video_key,
        title = EXCLUDED.title,
        thumbnail_url = EXCLUDED.thumbnail_url;
    `);
  }

  if (Array.isArray(media.watchProviders) && media.watchProviders.length > 0) {
    const wpMap = new Map();
    for (const wp of media.watchProviders) {
      const providerName = wp.providerName || wp.name || 'Stream Provider';
      const regionCode = wp.regionCode || wp.region || 'US';
      const availType = wp.availabilityType || wp.type || 'FLATRATE';
      const wpid = `${media.id}_${regionCode}_${providerName.toLowerCase().replace(/[^a-z0-9]/g, '')}_${availType}`;
      wpMap.set(wpid, {
        id: wpid,
        canonical_id: media.id,
        region_code: regionCode,
        provider_name: providerName,
        provider_logo_url: wp.providerLogoUrl || wp.logoUrl || null,
        availability_type: availType,
        web_url: wp.webUrl || null,
        display_priority: wp.displayPriority || wp.priority || 10,
        last_verified_at: now
      });
    }
    const wpRows = Array.from(wpMap.values());
    if (wpRows.length > 0) {
      childOps.push(sql`
        INSERT INTO media_watch_providers (id, canonical_id, region_code, provider_name, provider_logo_url, availability_type, web_url, display_priority, last_verified_at)
        SELECT id, canonical_id, region_code, provider_name, provider_logo_url, availability_type, web_url, display_priority, last_verified_at
        FROM jsonb_to_recordset(${JSON.stringify(wpRows)}::jsonb) AS x(
          id text, canonical_id text, region_code text, provider_name text, provider_logo_url text,
          availability_type text, web_url text, display_priority int, last_verified_at text
        )
        ON CONFLICT (id) DO UPDATE SET
          provider_logo_url = EXCLUDED.provider_logo_url,
          web_url = EXCLUDED.web_url,
          last_verified_at = EXCLUDED.last_verified_at;
      `);
    }
  }

  if (childOps.length > 0) {
    await Promise.all(childOps);
  }

  return getCanonicalMedia(media.id);
}

export async function getCanonicalMedia(id) {
  if (!id) return null;
  const sql = getSql();

  const [
    rows,
    mappings,
    seasonsRows,
    episodesRows,
    trailers,
    providers,
    userSources,
    registry
  ] = await Promise.all([
    sql`SELECT * FROM cached_media WHERE id = ${id} LIMIT 1;`,
    sql`SELECT * FROM media_provider_mappings WHERE canonical_id = ${id};`,
    sql`SELECT * FROM media_seasons WHERE canonical_id = ${id} ORDER BY season_number ASC;`,
    sql`SELECT * FROM media_episodes WHERE canonical_id = ${id} ORDER BY season_number ASC, episode_number ASC;`,
    sql`SELECT * FROM media_trailers WHERE canonical_id = ${id};`,
    sql`SELECT * FROM media_watch_providers WHERE canonical_id = ${id} ORDER BY display_priority ASC;`,
    sql`SELECT * FROM user_sources WHERE canonical_id = ${id} ORDER BY created_at DESC;`,
    getAllMirrorSources()
  ]);

  if (!rows || rows.length === 0) return null;
  const item = rows[0];

  const cleanTitle = item.title || 'Media';
  const episodesBySeason = new Map();
  for (const e of episodesRows) {
    if (!episodesBySeason.has(e.season_number)) {
      episodesBySeason.set(e.season_number, []);
    }
    episodesBySeason.get(e.season_number).push({
      episodeNumber: e.episode_number,
      title: e.title,
      overview: e.overview,
      airDate: e.air_date,
      runtimeMinutes: e.runtime_minutes,
      stillUrl: e.still_url,
      voteAverage: e.vote_average,
      links: item.media_type === 'Anime'
        ? [
            `https://hianime.org/filter?search=${encodeURIComponent(cleanTitle)}`,
            `https://anitaku.pe/search.html?keyword=${encodeURIComponent(cleanTitle)}`
          ]
        : [
            `https://7reels.cc/search?q=${encodeURIComponent(cleanTitle)}`,
            `https://www.1flex.org/search?q=${encodeURIComponent(cleanTitle)}`
          ]
    });
  }

  const seasons = seasonsRows.map(s => ({
    seasonNumber: s.season_number,
    title: s.title,
    overview: s.overview,
    episodeCount: s.episode_count,
    posterUrl: s.poster_url,
    airDate: s.air_date,
    episodes: episodesBySeason.get(s.season_number) || []
  }));

  const isMovie = item.format === 'Movie' || item.media_type === 'Movie';
  const format = item.format || (isMovie ? 'Movie' : 'Series');
  const genres = safeJsonParse(item.genres_json, []);
  const cast = safeJsonParse(item.cast_json, []);
  let relatedMedia = safeJsonParse(item.related_json, []);

  if (relatedMedia.length === 0 && genres.length > 0) {
    const primaryGenre = genres[0];
    const relatedRows = await sql`
      SELECT id, title, poster_url, media_type, rating
      FROM cached_media
      WHERE id != ${item.id} AND genres_json LIKE ${`%"${primaryGenre}"%`}
      ORDER BY popularity_score DESC LIMIT 6;
    `;
    relatedMedia = relatedRows.map(r => ({
      id: r.id,
      title: r.title,
      posterUrl: r.poster_url,
      mediaType: r.media_type,
      rating: r.rating,
      relationType: 'RECOMMENDED'
    }));
  }

  const customSources = safeJsonParse(item.sources_json, []).filter(cs => cs && cs.id && !cs.id.startsWith('mirror_'));
  const defaultMirrors = generateDefaultMirrors({
    id: item.id,
    title: item.title,
    mediaType: item.media_type,
    releaseYear: item.release_year,
    isMovie
  }, registry.length > 0 ? registry : undefined);

  const mergedSources = [
    ...defaultMirrors,
    ...customSources,
    ...userSources.map(us => ({
      id: us.id,
      name: us.name,
      sourceName: us.name,
      url: us.url,
      type: 'Stream',
      quality: us.quality || 'HD',
      audio: us.language || 'Original',
      isCustom: true
    }))
  ];

  const mainCharacters = (() => {
    const mains = cast.filter(c => c.role === 'MAIN');
    return (mains.length > 0 ? mains : cast).slice(0, 4).map(c => ({
      name: c.character,
      image: c.characterImage || c.actorImage || null,
      role: c.role || 'MAIN',
      actor: c.actor || null
    }));
  })();

  return {
    id: item.id,
    mediaType: item.media_type,
    format,
    isMovie,
    title: item.title,
    originalTitle: item.original_title,
    romajiTitle: item.romaji_title,
    slug: item.slug,
    synopsis: item.synopsis,
    tagline: item.tagline,
    releaseDate: item.release_date,
    releaseYear: item.release_year,
    runtimeMinutes: item.runtime_minutes,
    status: item.status,
    rating: item.rating,
    voteCount: item.vote_count,
    popularityScore: item.popularity_score,
    posterUrl: item.poster_url,
    backdropUrl: item.backdrop_url,
    bannerUrl: item.banner_url,
    genres,
    countryOfOrigin: item.country_of_origin,
    studios: safeJsonParse(item.studios_json, []),
    networks: safeJsonParse(item.networks_json, []),
    creators: safeJsonParse(item.creators_json, []),
    cast,
    mainCharacters,
    relatedMedia,
    related: relatedMedia,
    sources: mergedSources,
    totalSeasons: isMovie ? null : Math.max(item.total_seasons || 1, seasonsRows.length),
    totalEpisodes: Math.max(item.total_episodes || 0, episodesRows.length) || null,
    nextAiringEpisode: item.next_airing_episode,
    nextAiringAt: item.next_airing_at,
    lastSyncedAt: item.last_synced_at,
    providerMappings: mappings.map(m => ({
      provider: m.provider_name,
      id: m.external_id,
      url: m.external_url
    })),
    seasons,
    trailers: trailers.map(t => ({
      id: t.id,
      site: t.source_site,
      sourceSite: t.source_site,
      videoKey: t.video_key,
      title: t.title,
      thumbnailUrl: t.thumbnail_url,
      isOfficial: Boolean(t.is_official)
    })),
    watchProviders: providers.map(p => ({
      id: p.id,
      region: p.region_code,
      name: p.provider_name,
      logoUrl: p.provider_logo_url,
      type: p.availability_type,
      webUrl: p.web_url
    }))
  };
}

export async function addMediaSource(canonicalId, source) {
  const sql = getSql();
  const id = source.id || `src_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const name = source.sourceName || source.name || 'Custom Mirror';
  await sql`
    INSERT INTO user_sources (id, canonical_id, name, url, quality, language)
    VALUES (${id}, ${canonicalId}, ${name}, ${source.url}, ${source.quality || 'HD'}, ${source.audio || source.language || 'Original'});
  `;
  return getCanonicalMedia(canonicalId);
}

export async function deleteMediaSource(canonicalId, sourceId) {
  const sql = getSql();
  await sql`DELETE FROM user_sources WHERE canonical_id = ${canonicalId} AND id = ${sourceId};`;
  return getCanonicalMedia(canonicalId);
}

export async function searchCachedMedia(query, optsOrType = {}) {
  const opts = typeof optsOrType === 'string' ? { type: optsOrType } : (optsOrType || {});
  const {
    type = opts.mediaType || 'All',
    genre = 'All',
    sort = 'popularity_desc',
    limit = 24,
    page = 1,
    animeFormat = 'All',
    format = 'All',
    character = null,
    searchMode = 'all',
    mainCharOnly = false,
    excludeIds = '',
    cursor = '',
    excludeCatalogUserId = ''
  } = opts;

  const sql = getSql();
  const targetChar = (character || (searchMode === 'character' ? query : '') || '').trim().toLowerCase();
  const tokens = (query || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(t => t.length > 0);

  if (tokens.length === 0 && !targetChar) return [];

  const typeParam = type || 'All';
  const activeFormat = animeFormat !== 'All' ? animeFormat : (format !== 'All' ? format : 'All');
  const formatFilter = (typeParam === 'Anime' && activeFormat !== 'All') ? activeFormat : '';
  const genreFilter = (genre && genre !== 'All') ? genre.trim() : '';
  const catalogExcludeUser = excludeCatalogUserId ? String(excludeCatalogUserId).trim() : '';
  const excludeList = parseExcludeIds(excludeIds);
  const cursorObj = decodeCursor(cursor, sort);
  const hasCursor = Boolean(cursorObj);
  const cursorSort = cursorObj ? cursorObj.sort : '';
  const cursorId = cursorObj ? cursorObj.id : '';
  const cursorNum = cursorObj && (cursorSort === 'popularity_desc' || cursorSort === 'rating_desc') && cursorObj.v !== null && Number.isFinite(Number(cursorObj.v))
    ? Number(cursorObj.v)
    : null;
  const cursorInt = cursorObj && cursorSort === 'release_desc' && cursorObj.v !== null && Number.isFinite(Number(cursorObj.v))
    ? Math.trunc(Number(cursorObj.v))
    : null;
  const cursorText = cursorObj && cursorSort === 'title_asc' ? String(cursorObj.v ?? '') : '';

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 24);
  const offset = (hasCursor || excludeList.length > 0) ? 0 : (pageNum - 1) * limitNum;
  const sqlLimit = hasCursor ? (limitNum + 35) : Math.max(offset + limitNum + 50, 250);

  const t0 = targetChar ? '' : (tokens[0] || '');
  const t1 = targetChar ? '' : (tokens[1] || '');
  const t2 = targetChar ? '' : (tokens[2] || '');

  const rows = await sql`
    SELECT id, media_type, format, title, original_title, romaji_title, slug,
           LEFT(synopsis, 280) AS synopsis, release_date, release_year, status,
           rating, popularity_score, poster_url, backdrop_url, genres_json, cast_json,
           total_seasons, total_episodes, next_airing_episode, next_airing_at
    FROM cached_media
    WHERE (${typeParam} = 'All' OR media_type = ${typeParam})
      AND (${formatFilter} = '' OR COALESCE(NULLIF(format, ''), 'Series') = ${formatFilter})
      AND (${genreFilter} = '' OR POSITION(LOWER('"' || ${genreFilter} || '"') IN LOWER(COALESCE(genres_json, ''))) > 0)
      AND (CARDINALITY(${excludeList}::text[]) = 0 OR NOT (id = ANY(${excludeList}::text[])))
      AND (${catalogExcludeUser} = '' OR NOT EXISTS (
        SELECT 1 FROM catalog_items c
        WHERE c.user_id = ${catalogExcludeUser} AND c.canonical_id = cached_media.id
      ))
      AND (${targetChar} = '' OR POSITION(${targetChar} IN LOWER(COALESCE(cast_json, ''))) > 0)
      AND (${t0} = '' OR POSITION(${t0} IN LOWER(COALESCE(title, '') || ' ' || COALESCE(original_title, '') || ' ' || COALESCE(romaji_title, '') || ' ' || COALESCE(slug, '') || ' ' || COALESCE(cast_json, ''))) > 0)
      AND (${t1} = '' OR POSITION(${t1} IN LOWER(COALESCE(title, '') || ' ' || COALESCE(original_title, '') || ' ' || COALESCE(romaji_title, '') || ' ' || COALESCE(slug, '') || ' ' || COALESCE(cast_json, ''))) > 0)
      AND (${t2} = '' OR POSITION(${t2} IN LOWER(COALESCE(title, '') || ' ' || COALESCE(original_title, '') || ' ' || COALESCE(romaji_title, '') || ' ' || COALESCE(slug, '') || ' ' || COALESCE(cast_json, ''))) > 0)
      AND (
        media_type = 'Movie' OR format = 'Movie'
        OR title !~* ${SUBSEQUENT_SEASON_PG_REGEX}
      )
      AND (NOT ${hasCursor} OR (
        (${cursorSort} = 'rating_desc' AND (
          (COALESCE(rating, -1::double precision) < COALESCE(${cursorNum}::double precision, -1::double precision))
          OR (COALESCE(rating, -1::double precision) = COALESCE(${cursorNum}::double precision, -1::double precision) AND id > ${cursorId})
        ))
        OR (${cursorSort} = 'release_desc' AND (
          (COALESCE(release_year, -1) < COALESCE(${cursorInt}, -1))
          OR (COALESCE(release_year, -1) = COALESCE(${cursorInt}, -1) AND id > ${cursorId})
        ))
        OR (${cursorSort} = 'title_asc' AND (
          (title > ${cursorText})
          OR (title = ${cursorText} AND id > ${cursorId})
        ))
        OR (${cursorSort} = 'popularity_desc' AND (
          ((CASE WHEN popularity_score IS NULL THEN -1::double precision WHEN media_type = 'Anime' THEN popularity_score / 1500.0 WHEN media_type = 'Movie' THEN popularity_score * 2.2 WHEN media_type = 'Series' THEN popularity_score * 1.4 ELSE popularity_score END) < COALESCE(${cursorNum}::double precision, -1::double precision))
          OR ((CASE WHEN popularity_score IS NULL THEN -1::double precision WHEN media_type = 'Anime' THEN popularity_score / 1500.0 WHEN media_type = 'Movie' THEN popularity_score * 2.2 WHEN media_type = 'Series' THEN popularity_score * 1.4 ELSE popularity_score END) = COALESCE(${cursorNum}::double precision, -1::double precision) AND id > ${cursorId})
        ))
      ))
    ORDER BY
      CASE WHEN ${sort} = 'rating_desc' THEN rating END DESC NULLS LAST,
      CASE WHEN ${sort} IN ('release_desc', 'year_desc') THEN release_year END DESC NULLS LAST,
      CASE WHEN ${sort} = 'title_asc' THEN title END ASC,
      CASE WHEN ${sort} NOT IN ('rating_desc', 'release_desc', 'year_desc', 'title_asc') THEN (CASE WHEN popularity_score IS NULL THEN -1::double precision WHEN media_type = 'Anime' THEN popularity_score / 1500.0 WHEN media_type = 'Movie' THEN popularity_score * 2.2 WHEN media_type = 'Series' THEN popularity_score * 1.4 ELSE popularity_score END) END DESC NULLS LAST,
      id ASC
    LIMIT ${sqlLimit};
  `;

  let filtered = rows.filter(item => !isSubsequentSeasonTitle(item));
  if (genreFilter) {
    const gLower = genreFilter.toLowerCase();
    filtered = filtered.filter(i => safeJsonParse(i.genres_json, []).some(g => String(g).toLowerCase() === gLower));
  }

  filtered = filtered.filter(item => {
    const cast = safeJsonParse(item.cast_json, []);
    if (targetChar) {
      return cast.some(c =>
        ((c.character || '').toLowerCase().includes(targetChar) || (c.actor || '').toLowerCase().includes(targetChar)) &&
        (!mainCharOnly || c.role === 'MAIN' || !c.role)
      );
    }
    const combined = `${item.title} ${item.original_title || ''} ${item.romaji_title || ''} ${item.slug || ''} ${item.cast_json || ''}`.toLowerCase();
    return tokens.every(token => combined.includes(token));
  });

  return filtered.slice(offset, offset + limitNum).map(row => {
    const cast = safeJsonParse(row.cast_json, []);
    const mains = cast.filter(c => c.role === 'MAIN');
    const isMovie = row.format === 'Movie' || row.media_type === 'Movie';
    const mapped = {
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
      rating: row.rating,
      popularityScore: row.popularity_score,
      posterUrl: row.poster_url,
      backdropUrl: row.backdrop_url,
      totalSeasons: isMovie ? null : row.total_seasons,
      totalEpisodes: row.total_episodes,
      genres: safeJsonParse(row.genres_json, []),
      cast,
      mainCharacters: (mains.length > 0 ? mains : cast).slice(0, 4).map(c => ({
        name: c.character,
        image: c.characterImage || c.actorImage || null,
        role: c.role || 'MAIN',
        actor: c.actor || null
      }))
    };

    if (targetChar) {
      const match = cast.find(c =>
        (c.character || '').toLowerCase().includes(targetChar) ||
        (c.actor || '').toLowerCase().includes(targetChar)
      );
      if (match) {
        mapped.matchedCharacter = {
          name: match.character || match.actor,
          actor: match.actor || null,
          image: match.characterImage || match.actorImage || null,
          role: match.role || 'MAIN'
        };
        mapped.matchedPerson = {
          name: match.actor || match.character,
          character: match.character,
          image: match.actorImage || match.characterImage || null,
          role: match.role || 'MAIN'
        };
      }
    }
    return mapped;
  });
}

export async function remapDuplicateCanonicalMedia(primaryId, duplicateId) {
  if (!primaryId || !duplicateId || primaryId === duplicateId) return;
  const sql = getSql();

  try {
    await sql`
      UPDATE catalog_items
      SET canonical_id = ${primaryId}
      WHERE canonical_id = ${duplicateId};
    `;

    try {
      await sql`
        UPDATE media_provider_mappings
        SET canonical_id = ${primaryId}
        WHERE canonical_id = ${duplicateId};
      `;
    } catch (e) {
      await sql`DELETE FROM media_provider_mappings WHERE canonical_id = ${duplicateId};`;
    }

    await sql`DELETE FROM cached_media WHERE id = ${duplicateId};`;
    console.log(`[Neon Postgres] Remapped duplicate canonical media: ${duplicateId} -> ${primaryId}`);
  } catch (err) {
    console.warn(`[Neon Postgres] Remap warning for ${duplicateId}:`, err.message);
  }
}

export async function getCachedTrending({
  type = 'All',
  animeFormat = 'All',
  format = 'All',
  limit = 24,
  offset,
  page = 1,
  genre = 'All',
  sort = 'popularity_desc',
  excludeIds = '',
  cursor = '',
  excludeCatalogUserId = ''
} = {}) {
  const sql = getSql();
  const typeParam = type || 'All';
  const activeFormat = animeFormat !== 'All' ? animeFormat : (format !== 'All' ? format : 'All');
  const formatFilter = (typeParam === 'Anime' && activeFormat !== 'All') ? activeFormat : '';
  const genreFilter = (genre && genre !== 'All') ? genre.trim() : '';
  const catalogExcludeUser = excludeCatalogUserId ? String(excludeCatalogUserId).trim() : '';
  const limitNum = Math.max(1, parseInt(limit, 10) || 24);
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const excludeList = parseExcludeIds(excludeIds);
  const cursorObj = decodeCursor(cursor, sort);
  const hasCursor = Boolean(cursorObj);
  const cursorSort = cursorObj ? cursorObj.sort : '';
  const cursorId = cursorObj ? cursorObj.id : '';
  const cursorNum = cursorObj && (cursorSort === 'popularity_desc' || cursorSort === 'rating_desc') && cursorObj.v !== null && Number.isFinite(Number(cursorObj.v))
    ? Number(cursorObj.v)
    : null;
  const cursorInt = cursorObj && cursorSort === 'release_desc' && cursorObj.v !== null && Number.isFinite(Number(cursorObj.v))
    ? Math.trunc(Number(cursorObj.v))
    : null;
  const cursorText = cursorObj && cursorSort === 'title_asc' ? String(cursorObj.v ?? '') : '';

  const offsetNum = hasCursor
    ? 0
    : (offset !== undefined
      ? Math.max(0, parseInt(offset, 10) || 0)
      : (excludeList.length > 0 ? 0 : (pageNum - 1) * limitNum));
  const sqlLimit = limitNum + 25;

  // Select lightweight card columns and push all filters + keyset/offset pagination directly into PostgreSQL
  const rows = await sql`
    SELECT id, media_type, format, title, original_title, romaji_title, slug,
           LEFT(synopsis, 280) AS synopsis, release_date, release_year, status,
           rating, popularity_score, poster_url, backdrop_url, genres_json, cast_json,
           total_seasons, total_episodes, next_airing_episode, next_airing_at
    FROM cached_media
    WHERE (${typeParam} = 'All' OR media_type = ${typeParam})
      AND (${formatFilter} = '' OR COALESCE(NULLIF(format, ''), 'Series') = ${formatFilter})
      AND (${genreFilter} = '' OR POSITION(LOWER('"' || ${genreFilter} || '"') IN LOWER(COALESCE(genres_json, ''))) > 0)
      AND (CARDINALITY(${excludeList}::text[]) = 0 OR NOT (id = ANY(${excludeList}::text[])))
      AND (${catalogExcludeUser} = '' OR NOT EXISTS (
        SELECT 1 FROM catalog_items c
        WHERE c.user_id = ${catalogExcludeUser} AND c.canonical_id = cached_media.id
      ))
      AND (
        media_type = 'Movie' OR format = 'Movie'
        OR title !~* ${SUBSEQUENT_SEASON_PG_REGEX}
      )
      AND (NOT ${hasCursor} OR (
        (${cursorSort} = 'rating_desc' AND (
          (COALESCE(rating, -1::double precision) < COALESCE(${cursorNum}::double precision, -1::double precision))
          OR (COALESCE(rating, -1::double precision) = COALESCE(${cursorNum}::double precision, -1::double precision) AND id > ${cursorId})
        ))
        OR (${cursorSort} = 'release_desc' AND (
          (COALESCE(release_year, -1) < COALESCE(${cursorInt}, -1))
          OR (COALESCE(release_year, -1) = COALESCE(${cursorInt}, -1) AND id > ${cursorId})
        ))
        OR (${cursorSort} = 'title_asc' AND (
          (title > ${cursorText})
          OR (title = ${cursorText} AND id > ${cursorId})
        ))
        OR (${cursorSort} = 'popularity_desc' AND (
          ((CASE WHEN popularity_score IS NULL THEN -1::double precision WHEN media_type = 'Anime' THEN popularity_score / 1500.0 WHEN media_type = 'Movie' THEN popularity_score * 2.2 WHEN media_type = 'Series' THEN popularity_score * 1.4 ELSE popularity_score END) < COALESCE(${cursorNum}::double precision, -1::double precision))
          OR ((CASE WHEN popularity_score IS NULL THEN -1::double precision WHEN media_type = 'Anime' THEN popularity_score / 1500.0 WHEN media_type = 'Movie' THEN popularity_score * 2.2 WHEN media_type = 'Series' THEN popularity_score * 1.4 ELSE popularity_score END) = COALESCE(${cursorNum}::double precision, -1::double precision) AND id > ${cursorId})
        ))
      ))
    ORDER BY
      CASE WHEN ${sort} = 'rating_desc' THEN rating END DESC NULLS LAST,
      CASE WHEN ${sort} IN ('release_desc', 'year_desc') THEN release_year END DESC NULLS LAST,
      CASE WHEN ${sort} = 'title_asc' THEN title END ASC,
      CASE WHEN ${sort} NOT IN ('rating_desc', 'release_desc', 'year_desc', 'title_asc') THEN (CASE WHEN popularity_score IS NULL THEN -1::double precision WHEN media_type = 'Anime' THEN popularity_score / 1500.0 WHEN media_type = 'Movie' THEN popularity_score * 2.2 WHEN media_type = 'Series' THEN popularity_score * 1.4 ELSE popularity_score END) END DESC NULLS LAST,
      id ASC
    LIMIT ${sqlLimit} OFFSET ${offsetNum};
  `;

  let filtered = rows.filter(i => !isSubsequentSeasonTitle(i));
  if (genreFilter) {
    const gLower = genreFilter.toLowerCase();
    filtered = filtered.filter(i => safeJsonParse(i.genres_json, []).some(g => String(g).toLowerCase() === gLower));
  }

  return filtered.slice(0, limitNum).map(hydrateSummaryRow);
}

export async function getCatalogItems(filters = {}) {
  const sql = getSql();
  const { status = 'All', excludeStatus = '', type = 'All', sort = 'updated_desc', favoriteOnly = false, search = '', character = '', genre = 'All', animeFormat = 'All', format = 'All', page, limit, userId } = filters;
  const targetUserId = userId || 'user_makisanis106';

  const rows = await sql`
    SELECT ci.*, cm.genres_json, cm.synopsis, cm.rating as global_rating, cm.total_episodes as canonical_total_episodes, cm.total_seasons as canonical_total_seasons, cm.cast_json
    FROM catalog_items ci
    LEFT JOIN cached_media cm ON ci.canonical_id = cm.id OR ci.id = cm.id
    WHERE (ci.user_id = ${targetUserId} OR ci.user_id IS NULL)
    ORDER BY ci.updated_at DESC;
  `;

  let filtered = rows;

  if (status !== 'All') {
    if (status === 'Rewatching') {
      filtered = filtered.filter(i => i.user_status === 'Rewatching' || Boolean(i.is_rewatching));
    } else {
      filtered = filtered.filter(i => i.user_status === status);
    }
  }
  if (excludeStatus && excludeStatus.trim()) {
    filtered = filtered.filter(i => i.user_status !== excludeStatus.trim());
  }
  if (type !== 'All') {
    filtered = filtered.filter(i => i.media_type === type);
  }
  const activeFormat = animeFormat !== 'All' ? animeFormat : (format !== 'All' ? format : 'All');
  if (type === 'Anime' && activeFormat !== 'All') {
    filtered = filtered.filter(i => (i.format || 'Series') === activeFormat);
  }
  if (favoriteOnly) {
    filtered = filtered.filter(i => Boolean(i.is_favorite));
  }
  if (genre !== 'All') {
    filtered = filtered.filter(i => {
      let g = safeJsonParse(i.genres_json, []);
      if (!Array.isArray(g) || g.length === 0) {
        g = safeJsonParse(i.tags_json, []);
      }
      return Array.isArray(g) && g.some(itemG => itemG && itemG.toLowerCase() === genre.toLowerCase());
    });
  }
  if (search && search.trim()) {
    const q = search.toLowerCase();
    filtered = filtered.filter(i => (i.title || '').toLowerCase().includes(q) || (i.cast_json || '').toLowerCase().includes(q));
  }
  if (character && character.trim()) {
    const cTerm = character.trim().toLowerCase();
    filtered = filtered.filter(i => (i.cast_json || '').toLowerCase().includes(cTerm));
  }

  // Total count BEFORE cross-page excludeIds slicing so pagination page counts stay accurate
  const totalCount = filtered.length;

  const excludeList = (typeof filters.excludeIds === 'string' ? filters.excludeIds.split(',') : Array.from(filters.excludeIds || [])).map(s => String(s).trim()).filter(Boolean);
  if (excludeList.length > 0) {
    const excludeSet = new Set(excludeList);
    filtered = filtered.filter(i => !excludeSet.has(i.id) && (!i.canonical_id || !excludeSet.has(i.canonical_id)));
  }

  // Sorting
  filtered.sort((a, b) => {
    if (sort === 'rating_desc') return (b.user_rating || 0) - (a.user_rating || 0);
    if (sort === 'release_desc' || sort === 'year_desc') return (b.release_year || 0) - (a.release_year || 0);
    if (sort === 'title_asc') return (a.title || '').localeCompare(b.title || '');
    if (sort === 'progress_desc') return (b.current_episode || 0) - (a.current_episode || 0);
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });

  let result = filtered;
  if (limit !== undefined || page !== undefined) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit, 10) || 24);
    const offset = excludeList.length > 0 ? 0 : (pageNum - 1) * limitNum;
    result = filtered.slice(offset, offset + limitNum);
  }

  const mapped = result.map(row => {
    const isMovie = row.format === 'Movie' || row.media_type === 'Movie';
    const totalSeasons = isMovie ? null : Math.max(row.total_seasons || 1, row.canonical_total_seasons || 1);
    const seasonsCompleted = isMovie ? 0 : ((row.seasons_completed !== null && row.seasons_completed !== undefined)
      ? row.seasons_completed
      : (row.user_status === 'Completed' ? totalSeasons : Math.max(0, (row.current_season || 1) - 1)));
    const cast = safeJsonParse(row.cast_json, []);
    const mains = cast.filter(c => c.role === 'MAIN');

    return {
      id: row.id,
      canonicalId: row.canonical_id,
      mediaType: row.media_type,
      format: row.format || (isMovie ? 'Movie' : 'Series'),
      isMovie,
      title: row.title,
      posterUrl: row.poster_url,
      backdropUrl: row.backdrop_url,
      releaseYear: row.release_year,
      userStatus: row.user_status,
      isFavorite: Boolean(row.is_favorite),
      isRewatching: Boolean(row.is_rewatching),
      userRating: row.user_rating,
      currentSeason: row.current_season || 1,
      seasonsCompleted,
      totalSeasons,
      currentEpisode: row.current_episode,
      totalEpisodes: row.total_episodes || row.canonical_total_episodes,
      notes: row.notes,
      tags: safeJsonParse(row.tags_json, []),
      cast,
      mainCharacters: (mains.length > 0 ? mains : cast).slice(0, 3).map(c => ({
        name: c.character,
        image: c.characterImage || c.actorImage || null,
        role: c.role || 'MAIN',
        actor: c.actor || null
      })),
      startedAt: row.started_at,
      completedAt: row.completed_at,
      lastWatchedAt: row.last_watched_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      genres: safeJsonParse(row.genres_json, []),
      synopsis: row.synopsis
    };
  });
  mapped.totalCount = totalCount;
  return mapped;
}

export async function getCatalogItem(id, userId) {
  if (!id) return null;
  const sql = getSql();
  const targetUserId = userId || 'user_makisanis106';
  const rows = await sql`
    SELECT * FROM catalog_items 
    WHERE (id = ${id} OR canonical_id = ${id}) AND (user_id = ${targetUserId} OR user_id IS NULL)
    LIMIT 1;
  `;
  if (!rows || rows.length === 0) return null;

  const item = rows[0];
  const progressRows = await sql`
    SELECT * FROM catalog_episode_progress 
    WHERE catalog_item_id = ${item.id} AND (user_id = ${targetUserId} OR user_id IS NULL) AND is_watched = 1;
  `;

  return {
    id: item.id,
    canonicalId: item.canonical_id,
    mediaType: item.media_type,
    format: item.format || (item.media_type === 'Movie' ? 'Movie' : 'Series'),
    title: item.title,
    posterUrl: item.poster_url,
    backdropUrl: item.backdrop_url,
    releaseYear: item.release_year,
    userStatus: item.user_status,
    isFavorite: Boolean(item.is_favorite),
    isRewatching: Boolean(item.is_rewatching),
    userRating: item.user_rating,
    currentSeason: item.current_season || 1,
    seasonsCompleted: item.seasons_completed ?? (item.user_status === 'Completed' ? (item.total_seasons || 1) : Math.max(0, (item.current_season || 1) - 1)),
    totalSeasons: item.total_seasons || 1,
    currentEpisode: item.current_episode,
    totalEpisodes: item.total_episodes,
    notes: item.notes,
    tags: JSON.parse(item.tags_json || '[]'),
    startedAt: item.started_at,
    completedAt: item.completed_at,
    lastWatchedAt: item.last_watched_at,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    watchedEpisodes: progressRows.map(p => ({
      seasonNumber: p.season_number,
      episodeNumber: p.episode_number,
      watchedAt: p.watched_at
    }))
  };
}

export async function getCatalogItemByCanonicalId(canonicalId, userId) {
  return getCatalogItem(canonicalId, userId);
}

export async function upsertCatalogItem(item, userId) {
  const sql = getSql();
  const targetUserId = userId || item.userId || 'user_makisanis106';

  let existing = null;
  let safeId = item.id;
  if (item.id) {
    const ownerCheck = await sql`SELECT * FROM catalog_items WHERE id = ${item.id} LIMIT 1;`;
    if (ownerCheck.length > 0) {
      if (ownerCheck[0].user_id && ownerCheck[0].user_id !== targetUserId) {
        safeId = null; // Prevent cross-tenant overwrite
      } else {
        existing = ownerCheck[0];
      }
    }
  }
  if (!existing && item.canonicalId) {
    const byCanonical = await sql`
      SELECT * FROM catalog_items
      WHERE canonical_id = ${item.canonicalId} AND (user_id = ${targetUserId} OR user_id IS NULL)
      LIMIT 1;
    `;
    existing = byCanonical[0] || null;
  }

  const id = existing ? existing.id : (safeId || `cat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
  const now = new Date().toISOString();

  const isAnimeSource = (item.canonicalId && (item.canonicalId.startsWith('omni_ani_') || item.canonicalId.startsWith('omni_kitsu_'))) || item.mediaType === 'Anime';
  const mediaType = isAnimeSource ? 'Anime' : (item.mediaType || existing?.media_type || 'Anime');
  const isMovie = mediaType === 'Movie' || item.format === 'Movie' || item.isMovie;
  const format = item.format || (isMovie ? 'Movie' : 'Series');
  const isStandaloneSeason = !isMovie && Boolean(
    item.isSeparateSeason ||
    /(?:\bSeason\s*[2-9]|\bSeason\s*\d{2,}|\b[2-9]\d*(?:st|nd|rd|th)\s*Season|\bFinal\s*Season|\bSeason\s*Final|\bPart\s*[2-9]|\bCour\s*[2-9]|\bS[2-9]\b|\b(?:II|III|IV|V|VI)\b)/i.test(item.title || '')
  );

  const totalSeasonsVal = isMovie || isStandaloneSeason ? null : (item.totalSeasons !== undefined ? item.totalSeasons : (existing?.total_seasons || 1));
  const seasonsCompletedVal = isMovie || isStandaloneSeason ? 0 : (item.seasonsCompleted !== undefined ? item.seasonsCompleted : (existing?.seasons_completed ?? 0));
  const currentSeasonVal = isMovie ? null : (item.currentSeason || (existing?.current_season || (seasonsCompletedVal > 0 ? seasonsCompletedVal + 1 : 1)));

  let itemTags = [];
  if (Array.isArray(item.tags)) itemTags.push(...item.tags);
  if (Array.isArray(item.genres)) {
    for (const g of item.genres) {
      if (!itemTags.includes(g)) itemTags.push(g);
    }
  }
  if (itemTags.length === 0 && existing?.tags_json) {
    itemTags = safeJsonParse(existing.tags_json, []);
  }

  if (item.canonicalId && Array.isArray(item.genres) && item.genres.length > 0) {
    try {
      await sql`
        INSERT INTO cached_media (id, media_type, format, title, genres_json, poster_url, backdrop_url, release_year, status, last_synced_at)
        VALUES (${item.canonicalId}, ${mediaType}, ${format}, ${item.title}, ${JSON.stringify(item.genres)}, ${item.posterUrl || null}, ${item.backdropUrl || null}, ${item.releaseYear || null}, 'Ended', ${now})
        ON CONFLICT (id) DO UPDATE SET
          genres_json = COALESCE(EXCLUDED.genres_json, cached_media.genres_json);
      `;
    } catch (e) {}
  }

  const userRatingVal = item.userRating !== undefined ? item.userRating : (existing?.user_rating ?? null);
  const currentEpisodeVal = item.currentEpisode !== undefined ? item.currentEpisode : (existing?.current_episode ?? 0);
  const totalEpisodesVal = item.totalEpisodes !== undefined ? item.totalEpisodes : (existing?.total_episodes ?? null);
  const notesVal = item.notes !== undefined ? item.notes : (existing?.notes ?? null);
  const completedAt = (item.userStatus === 'Completed' && !existing?.completed_at) ? now : (item.completedAt || existing?.completed_at || null);
  const startedAt = (item.userStatus === 'Watching' && !existing?.started_at) ? now : (item.startedAt || existing?.started_at || null);

  await sql`
    INSERT INTO catalog_items (
      id, canonical_id, user_id, media_type, format, title, poster_url, backdrop_url,
      release_year, user_status, is_favorite, is_rewatching, user_rating,
      current_season, seasons_completed, total_seasons, current_episode, total_episodes, notes, tags_json,
      started_at, completed_at, last_watched_at, updated_at
    ) VALUES (
      ${id}, ${item.canonicalId || id}, ${targetUserId}, ${mediaType}, ${format},
      ${item.title}, ${item.posterUrl || null}, ${item.backdropUrl || null},
      ${item.releaseYear || null}, ${item.userStatus || 'Want to Watch'},
      ${item.isFavorite ? 1 : 0}, ${item.isRewatching ? 1 : 0}, ${userRatingVal},
      ${currentSeasonVal}, ${seasonsCompletedVal}, ${totalSeasonsVal}, ${currentEpisodeVal}, ${totalEpisodesVal},
      ${notesVal}, ${JSON.stringify(itemTags)},
      ${startedAt}, ${completedAt}, ${now},
      ${now}
    )
    ON CONFLICT (id) DO UPDATE SET
      user_id = COALESCE(EXCLUDED.user_id, catalog_items.user_id),
      media_type = EXCLUDED.media_type,
      format = EXCLUDED.format,
      user_status = EXCLUDED.user_status,
      is_favorite = EXCLUDED.is_favorite,
      is_rewatching = EXCLUDED.is_rewatching,
      user_rating = EXCLUDED.user_rating,
      current_season = EXCLUDED.current_season,
      seasons_completed = EXCLUDED.seasons_completed,
      total_seasons = COALESCE(EXCLUDED.total_seasons, catalog_items.total_seasons),
      current_episode = EXCLUDED.current_episode,
      total_episodes = COALESCE(EXCLUDED.total_episodes, catalog_items.total_episodes),
      notes = EXCLUDED.notes,
      tags_json = EXCLUDED.tags_json,
      started_at = COALESCE(EXCLUDED.started_at, catalog_items.started_at),
      completed_at = EXCLUDED.completed_at,
      last_watched_at = EXCLUDED.last_watched_at,
      updated_at = EXCLUDED.updated_at;
  `;

  return getCatalogItem(id, targetUserId);
}

export async function setSeasonsCompleted(catalogItemId, seasonsCompleted, opts = {}) {
  const sql = getSql();
  const now = new Date().toISOString();
  const targetUserId = opts.userId || 'user_makisanis106';
  const existing = await getCatalogItem(catalogItemId, targetUserId);
  if (!existing) return null;

  const count = Math.max(0, parseInt(seasonsCompleted, 10) || 0);
  const totalSeasons = opts.totalSeasons || existing.totalSeasons || 1;
  const userStatus = opts.userStatus || existing.userStatus;
  const currentSeason = opts.currentSeason || (count < totalSeasons ? count + 1 : totalSeasons);

  const completedAt = (userStatus === 'Completed' && !existing.completedAt) ? now : (userStatus !== 'Completed' ? null : existing.completedAt);

  await sql`
    UPDATE catalog_items
    SET seasons_completed = ${count},
        current_season = ${currentSeason},
        total_seasons = GREATEST(total_seasons, ${totalSeasons}),
        user_status = ${userStatus},
        completed_at = ${completedAt},
        last_watched_at = ${now},
        updated_at = ${now}
    WHERE id = ${catalogItemId} AND (user_id = ${targetUserId} OR user_id IS NULL);
  `;

  return getCatalogItem(catalogItemId, targetUserId);
}

export async function deleteCatalogItem(id, userId) {
  const sql = getSql();
  const targetUserId = userId || 'user_makisanis106';
  await sql`DELETE FROM catalog_items WHERE (id = ${id} OR canonical_id = ${id}) AND (user_id = ${targetUserId} OR user_id IS NULL);`;
  return { success: true };
}

export async function toggleEpisodeProgress(catalogItemId, seasonNumber, episodeNumber, isWatched, userId) {
  const sql = getSql();
  const now = new Date().toISOString();
  const targetUserId = userId || 'user_makisanis106';

  const owned = await sql`
    SELECT id FROM catalog_items
    WHERE id = ${catalogItemId} AND (user_id = ${targetUserId} OR user_id IS NULL)
    LIMIT 1;
  `;
  if (!owned || owned.length === 0) return null;

  if (isWatched) {
    await sql`
      INSERT INTO catalog_episode_progress (user_id, catalog_item_id, season_number, episode_number, is_watched, watched_at)
      VALUES (${targetUserId}, ${catalogItemId}, ${seasonNumber}, ${episodeNumber}, 1, ${now})
      ON CONFLICT (catalog_item_id, season_number, episode_number) DO UPDATE SET
        user_id = COALESCE(catalog_episode_progress.user_id, ${targetUserId}),
        is_watched = 1,
        watched_at = EXCLUDED.watched_at;
    `;

    await sql`
      UPDATE catalog_items
      SET current_season = GREATEST(COALESCE(current_season, 1), ${seasonNumber}),
          current_episode = GREATEST(COALESCE(current_episode, 0), ${episodeNumber}),
          last_watched_at = ${now},
          updated_at = ${now}
      WHERE id = ${catalogItemId} AND (user_id = ${targetUserId} OR user_id IS NULL);
    `;
  } else {
    await sql`
      DELETE FROM catalog_episode_progress
      WHERE catalog_item_id = ${catalogItemId} AND season_number = ${seasonNumber} AND episode_number = ${episodeNumber}
        AND (user_id = ${targetUserId} OR user_id IS NULL);
    `;

    const maxProg = await sql`
      SELECT MAX(episode_number)::int as max_ep, MAX(season_number)::int as max_season
      FROM catalog_episode_progress
      WHERE catalog_item_id = ${catalogItemId} AND (user_id = ${targetUserId} OR user_id IS NULL) AND is_watched = 1;
    `;

    const remainingEp = maxProg[0]?.max_ep || 0;
    const remainingSeason = maxProg[0]?.max_season || 1;

    await sql`
      UPDATE catalog_items
      SET current_season = ${remainingSeason},
          current_episode = ${remainingEp},
          last_watched_at = ${now},
          updated_at = ${now}
      WHERE id = ${catalogItemId} AND (user_id = ${targetUserId} OR user_id IS NULL);
    `;
  }

  return getCatalogItem(catalogItemId, targetUserId);
}

export async function batchSetSeasonProgress(catalogItemId, seasonNumber, episodes, isWatched, userId) {
  const sql = getSql();
  const now = new Date().toISOString();
  const targetUserId = userId || 'user_makisanis106';

  const owned = await sql`
    SELECT id, seasons_completed FROM catalog_items
    WHERE id = ${catalogItemId} AND (user_id = ${targetUserId} OR user_id IS NULL)
    LIMIT 1;
  `;
  if (!owned || owned.length === 0) return null;

  const epArray = Array.isArray(episodes) ? episodes : [];

  if (isWatched) {
    for (const ep of epArray) {
      await sql`
        INSERT INTO catalog_episode_progress (user_id, catalog_item_id, season_number, episode_number, is_watched, watched_at)
        VALUES (${targetUserId}, ${catalogItemId}, ${seasonNumber}, ${ep}, 1, ${now})
        ON CONFLICT (catalog_item_id, season_number, episode_number) DO UPDATE SET
          user_id = COALESCE(catalog_episode_progress.user_id, ${targetUserId}),
          is_watched = 1,
          watched_at = EXCLUDED.watched_at;
      `;
    }
    const maxEp = epArray.length > 0 ? Math.max(...epArray) : 0;
    const newSeasonsCompleted = Math.max(owned[0].seasons_completed || 0, seasonNumber);
    await sql`
      UPDATE catalog_items
      SET current_season = ${seasonNumber},
          seasons_completed = ${newSeasonsCompleted},
          current_episode = GREATEST(COALESCE(current_episode, 0), ${maxEp}),
          last_watched_at = ${now},
          updated_at = ${now}
      WHERE id = ${catalogItemId} AND (user_id = ${targetUserId} OR user_id IS NULL);
    `;
  } else {
    await sql`
      DELETE FROM catalog_episode_progress
      WHERE catalog_item_id = ${catalogItemId} AND season_number = ${seasonNumber}
        AND (user_id = ${targetUserId} OR user_id IS NULL);
    `;
    const maxProg = await sql`
      SELECT MAX(episode_number)::int as max_ep, MAX(season_number)::int as max_season
      FROM catalog_episode_progress
      WHERE catalog_item_id = ${catalogItemId} AND (user_id = ${targetUserId} OR user_id IS NULL) AND is_watched = 1;
    `;
    let newSeasonsCompleted = owned[0].seasons_completed || 0;
    if (newSeasonsCompleted >= seasonNumber) {
      newSeasonsCompleted = Math.max(0, seasonNumber - 1);
    }
    await sql`
      UPDATE catalog_items
      SET current_season = ${maxProg[0]?.max_season || 1},
          seasons_completed = ${newSeasonsCompleted},
          current_episode = ${maxProg[0]?.max_ep || 0},
          updated_at = ${now}
      WHERE id = ${catalogItemId} AND (user_id = ${targetUserId} OR user_id IS NULL);
    `;
  }

  return getCatalogItem(catalogItemId, targetUserId);
}

export async function getCatalogStats(userId) {
  const sql = getSql();
  const targetUserId = userId || 'user_makisanis106';
  const [rows, epRows] = await Promise.all([
    sql`
      SELECT ci.id, ci.title, ci.user_status, ci.media_type, ci.user_rating, ci.is_favorite,
             ci.canonical_id, cm.genres_json, cm.poster_url, cm.rating as global_rating
      FROM catalog_items ci
      LEFT JOIN cached_media cm ON ci.canonical_id = cm.id OR ci.id = cm.id
      WHERE ci.user_id = ${targetUserId} OR ci.user_id IS NULL;
    `,
    sql`
      SELECT COUNT(*)::int as cnt 
      FROM catalog_episode_progress 
      WHERE is_watched = 1 AND (user_id = ${targetUserId} OR user_id IS NULL);
    `
  ]);

  const totalTitles = rows.length;
  const statusCounts = {};
  const typeCounts = { Anime: 0, Movie: 0, Series: 0 };
  const genreCountMap = {};

  let ratingSum = 0;
  let ratedCount = 0;
  let tier10 = 0;
  let tier9 = 0;
  let tier8 = 0;
  let tier7 = 0;
  let tierBelow7 = 0;
  let unratedCount = 0;

  for (const r of rows) {
    statusCounts[r.user_status] = (statusCounts[r.user_status] || 0) + 1;
    if (typeCounts[r.media_type] !== undefined) typeCounts[r.media_type]++;

    let genres = [];
    try { genres = JSON.parse(r.genres_json || '[]'); } catch (e) {}
    for (const g of genres) {
      if (!g || (g === 'Animation' && r.media_type === 'Anime')) continue;
      genreCountMap[g] = (genreCountMap[g] || 0) + 1;
    }

    const ur = r.user_rating;
    if (ur && ur > 0) {
      ratingSum += ur;
      ratedCount++;
      if (ur === 10) tier10++;
      else if (ur === 9) tier9++;
      else if (ur === 8) tier8++;
      else if (ur === 7) tier7++;
      else tierBelow7++;
    } else {
      unratedCount++;
    }
  }

  const genreDistribution = Object.entries(genreCountMap)
    .map(([genre, count]) => ({
      genre,
      count,
      percentage: totalTitles > 0 ? Math.round((count / totalTitles) * 100) : 0
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const averageRating = ratedCount > 0 ? parseFloat((ratingSum / ratedCount).toFixed(1)) : 0;
  const ratingSpread = {
    averageRating,
    totalRated: ratedCount,
    unrated: unratedCount,
    tier10,
    tier9,
    tier8,
    tier7,
    tierBelow7,
    distribution: [
      { score: '10★ Masterpiece', count: tier10, percentage: ratedCount > 0 ? Math.round((tier10 / ratedCount) * 100) : 0, color: 'bg-amber-400' },
      { score: '9★ Exceptional', count: tier9, percentage: ratedCount > 0 ? Math.round((tier9 / ratedCount) * 100) : 0, color: 'bg-emerald-400' },
      { score: '8★ Great', count: tier8, percentage: ratedCount > 0 ? Math.round((tier8 / ratedCount) * 100) : 0, color: 'bg-sky-400' },
      { score: '7★ Good', count: tier7, percentage: ratedCount > 0 ? Math.round((tier7 / ratedCount) * 100) : 0, color: 'bg-purple-400' },
      { score: '≤6★ Mixed', count: tierBelow7, percentage: ratedCount > 0 ? Math.round((tierBelow7 / ratedCount) * 100) : 0, color: 'bg-zinc-500' }
    ]
  };

  const topRatedHighlights = rows
    .filter((r) => (r.user_rating && r.user_rating >= 9) || r.is_favorite)
    .sort((a, b) => (b.user_rating || 0) - (a.user_rating || 0))
    .slice(0, 6)
    .map((r) => {
      let genres = [];
      try { genres = JSON.parse(r.genres_json || '[]'); } catch (e) {}
      return {
        id: r.id,
        title: r.title,
        canonicalId: r.canonical_id,
        posterUrl: r.poster_url,
        mediaType: r.media_type,
        userRating: r.user_rating || null,
        userStatus: r.user_status,
        isFavorite: Boolean(r.is_favorite),
        genres: genres.slice(0, 3)
      };
    });

  const completed = statusCounts['Completed'] || 0;
  const watching = statusCounts['Watching'] || 0;
  const onHold = statusCounts['On Hold'] || 0;
  const dropped = statusCounts['Dropped'] || 0;
  const startedTotal = completed + watching + onHold + dropped;
  const completionRate = startedTotal > 0 ? Math.round((completed / startedTotal) * 100) : (totalTitles > 0 ? Math.round((completed / totalTitles) * 100) : 0);

  let velocityRating = 'Steady Pacing';
  if (completionRate >= 80 && completed >= 5) velocityRating = 'High Velocity (Master Finisher)';
  else if (completionRate >= 60) velocityRating = 'Active Momentum';
  else if (watching > completed) velocityRating = 'Parallel Bingeing';
  else if (totalTitles > 0) velocityRating = 'Curating Backlog';

  const completionVelocity = {
    completionRate,
    velocityRating,
    completedCount: completed,
    watchingCount: watching,
    onHoldCount: onHold,
    droppedCount: dropped,
    wantToWatchCount: statusCounts['Want to Watch'] || 0
  };

  return {
    totalTitles,
    totalItems: totalTitles,
    favoriteCount: rows.filter((r) => Boolean(r.is_favorite)).length,
    watchedEpisodesCount: epRows[0]?.cnt || 0,
    estimatedHoursWatched: Math.round(((epRows[0]?.cnt || 0) * 30) / 60),
    genreDistribution,
    ratingSpread,
    topRatedHighlights,
    completionVelocity,
    byStatus: {
      'Want to Watch': statusCounts['Want to Watch'] || 0,
      Watching: statusCounts['Watching'] || 0,
      Completed: statusCounts['Completed'] || 0,
      'On Hold': statusCounts['On Hold'] || 0,
      Dropped: statusCounts['Dropped'] || 0,
      Rewatching: statusCounts['Rewatching'] || 0
    },
    byType: typeCounts
  };
}

export async function getCatalogRecommendations(userId) {
  const sql = getSql();
  const targetUserId = userId || 'user_makisanis106';
  let favorites = await sql`
    SELECT ci.id, ci.title, ci.user_rating, ci.is_favorite, ci.media_type, ci.canonical_id,
           cm.genres_json, cm.related_json as related_media_json, cm.rating as global_rating
    FROM catalog_items ci
    LEFT JOIN cached_media cm ON ci.canonical_id = cm.id OR ci.id = cm.id
    WHERE (ci.user_id = ${targetUserId} OR ci.user_id IS NULL) AND (ci.user_rating >= 9 OR ci.is_favorite = 1)
    ORDER BY ci.user_rating DESC, ci.updated_at DESC
    LIMIT 10;
  `;

  if (favorites.length === 0) {
    favorites = await sql`
      SELECT ci.id, ci.title, ci.user_rating, ci.is_favorite, ci.media_type, ci.canonical_id,
             cm.genres_json, cm.related_json as related_media_json, cm.rating as global_rating
      FROM catalog_items ci
      LEFT JOIN cached_media cm ON ci.canonical_id = cm.id OR ci.id = cm.id
      WHERE (ci.user_id = ${targetUserId} OR ci.user_id IS NULL)
      ORDER BY ci.user_rating DESC, ci.updated_at DESC
      LIMIT 5;
    `;
  }

  const existingRows = await sql`
    SELECT id, canonical_id FROM catalog_items WHERE user_id = ${targetUserId} OR user_id IS NULL;
  `;

  const existingCatalogIds = new Set(existingRows.flatMap((r) => [r.id, r.canonical_id].filter(Boolean)));
  const recommendations = [];
  const seenIds = new Set();

  for (const fav of favorites) {
    const related = safeJsonParse(fav.related_media_json, []);
    const favGenres = safeJsonParse(fav.genres_json, []);
    const sourceRating = fav.user_rating || 10;

    for (const rel of related) {
      if (!rel || !rel.id || seenIds.has(rel.id) || existingCatalogIds.has(rel.id)) continue;
      seenIds.add(rel.id);
      recommendations.push({
        id: rel.id,
        title: rel.title,
        posterUrl: rel.posterUrl,
        backdropUrl: rel.backdropUrl || null,
        mediaType: rel.mediaType || fav.media_type,
        rating: rel.rating || 8.5,
        genres: rel.genres || favGenres.slice(0, 3),
        sourceTitle: fav.title,
        sourceRating,
        matchScore: 98,
        matchReason: `Curated recommendation based on ${fav.title} (Rated ${sourceRating}/10)`,
        matchTags: ['Shared Themes', ...(favGenres.slice(0, 2))]
      });
      if (recommendations.length >= 24) break;
    }

    if (favGenres.length > 0 && recommendations.length < 24) {
      const topGenre = favGenres[0];
      const genreMatches = await sql`
        SELECT id, title, poster_url, backdrop_url, media_type, rating, genres_json
        FROM cached_media
        WHERE genres_json LIKE ${`%${topGenre}%`} AND rating >= 7.5
        ORDER BY popularity_score DESC, rating DESC
        LIMIT 10;
      `;
      for (const gm of genreMatches) {
        if (seenIds.has(gm.id) || existingCatalogIds.has(gm.id)) continue;
        seenIds.add(gm.id);
        recommendations.push({
          id: gm.id,
          title: gm.title,
          posterUrl: gm.poster_url,
          backdropUrl: gm.backdrop_url,
          mediaType: gm.media_type,
          rating: gm.rating,
          genres: safeJsonParse(gm.genres_json, []),
          sourceTitle: fav.title,
          sourceRating,
          matchScore: 92,
          matchReason: `High-rated ${topGenre} match for fans of ${fav.title}`,
          matchTags: [`${topGenre}`, ...(favGenres.slice(1, 2))]
        });
        if (recommendations.length >= 24) break;
      }
    }
  }

  return recommendations.slice(0, 24);
}

export async function exportCatalogData(userId) {
  const sql = getSql();
  const targetUserId = userId || 'user_makisanis106';
  const catalog = await sql`SELECT * FROM catalog_items WHERE user_id = ${targetUserId} OR user_id IS NULL;`;
  const progress = await sql`SELECT * FROM catalog_episode_progress WHERE user_id = ${targetUserId} OR user_id IS NULL;`;

  return {
    version: '2.0.0',
    exportedAt: new Date().toISOString(),
    catalog,
    progress
  };
}

export async function importCatalogData(payload, userId) {
  const catalogList = payload?.catalog || payload?.catalogItems;
  if (!payload || !Array.isArray(catalogList)) {
    throw new Error('Invalid catalog backup payload');
  }

  const sql = getSql();
  const targetUserId = userId || 'user_makisanis106';
  const idMap = new Map();

  for (const item of catalogList) {
    const parsedTags = typeof item.tags_json === 'string'
      ? safeJsonParse(item.tags_json, [])
      : (Array.isArray(item.tags) ? item.tags : []);

    const saved = await upsertCatalogItem({
      id: item.id,
      canonicalId: item.canonical_id || item.canonicalId || item.id,
      mediaType: item.media_type || item.mediaType,
      format: item.format,
      title: item.title,
      posterUrl: item.poster_url || item.posterUrl,
      backdropUrl: item.backdrop_url || item.backdropUrl,
      releaseYear: item.release_year || item.releaseYear,
      userStatus: item.user_status || item.userStatus,
      isFavorite: Boolean(item.is_favorite || item.isFavorite),
      isRewatching: Boolean(item.is_rewatching || item.isRewatching),
      userRating: item.user_rating ?? item.userRating,
      currentSeason: item.current_season || item.currentSeason,
      seasonsCompleted: item.seasons_completed ?? item.seasonsCompleted,
      totalSeasons: item.total_seasons || item.totalSeasons,
      currentEpisode: item.current_episode ?? item.currentEpisode,
      totalEpisodes: item.total_episodes ?? item.totalEpisodes,
      notes: item.notes,
      tags: parsedTags
    }, targetUserId);
    if (item.id && saved?.id) idMap.set(item.id, saved.id);
  }

  const progressList = payload.progress || payload.episodeProgress;
  if (Array.isArray(progressList)) {
    for (const p of progressList) {
      const rawItemId = p.catalog_item_id || p.catalogItemId;
      const targetItemId = idMap.get(rawItemId) || rawItemId;
      await toggleEpisodeProgress(
        targetItemId,
        p.season_number || p.seasonNumber,
        p.episode_number || p.episodeNumber,
        Boolean(p.is_watched !== undefined ? p.is_watched : true),
        targetUserId
      );
    }
  }

  return { success: true, importedCount: catalogList.length, count: catalogList.length };
}

export async function getAllMirrorSources() {
  if (mirrorCache.data && Date.now() < mirrorCache.expiresAt) {
    return mirrorCache.data;
  }
  const sql = getSql();
  const rows = await sql`SELECT * FROM mirror_sources ORDER BY sort_order ASC, name ASC;`;
  const mapped = rows.map(r => ({
    id: r.id,
    name: r.name,
    category: r.category,
    type: r.type,
    quality: r.quality,
    audio: r.audio,
    currentDomain: r.current_domain,
    candidateDomains: safeJsonParse(r.candidate_domains, []),
    searchTemplate: r.search_template,
    directUrlTemplate: r.direct_url_template,
    status: r.status,
    latencyMs: r.latency_ms,
    lastCheckedAt: r.last_checked_at,
    isEnabled: Boolean(r.is_enabled),
    statusNote: r.status_note,
    sortOrder: r.sort_order
  }));
  mirrorCache = { data: mapped, expiresAt: Date.now() + MIRROR_CACHE_TTL_MS };
  return mapped;
}

export async function updateMirrorSourceDomain(id, currentDomain, status, latencyMs, statusNote) {
  const sql = getSql();
  const now = new Date().toISOString();
  await sql`
    UPDATE mirror_sources
    SET current_domain = ${currentDomain},
        status = ${status || 'Working'},
        latency_ms = ${latencyMs || 0},
        status_note = ${statusNote || null},
        last_checked_at = ${now},
        updated_at = ${now}
    WHERE id = ${id};
  `;
  invalidateMirrorCache();
}

export async function updateMirrorStatus(id, status, latencyMs, statusNote) {
  const sql = getSql();
  const now = new Date().toISOString();
  await sql`
    UPDATE mirror_sources
    SET status = ${status},
        latency_ms = ${latencyMs || 0},
        status_note = ${statusNote || null},
        last_checked_at = ${now},
        updated_at = ${now}
    WHERE id = ${id};
  `;
  invalidateMirrorCache();
}

export async function upsertMirrorSource(item) {
  const sql = getSql();
  const now = new Date().toISOString();
  await sql`
    INSERT INTO mirror_sources (
      id, name, category, type, quality, audio, current_domain, candidate_domains,
      search_template, direct_url_template, status, latency_ms, is_enabled, status_note, sort_order, updated_at
    ) VALUES (
      ${item.id}, ${item.name}, ${item.category}, ${item.type}, ${item.quality || '1080p HD'},
      ${item.audio || 'Multi-Audio'}, ${item.currentDomain}, ${JSON.stringify(item.candidateDomains || [item.currentDomain])},
      ${item.searchTemplate}, ${item.directUrlTemplate || null}, ${item.status || 'Working'},
      ${item.latencyMs || 0}, ${item.isEnabled !== false ? 1 : 0}, ${item.statusNote || null},
      ${item.sortOrder || 0}, ${now}
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      category = EXCLUDED.category,
      type = EXCLUDED.type,
      quality = EXCLUDED.quality,
      audio = EXCLUDED.audio,
      current_domain = EXCLUDED.current_domain,
      candidate_domains = EXCLUDED.candidate_domains,
      search_template = EXCLUDED.search_template,
      direct_url_template = EXCLUDED.direct_url_template,
      status = EXCLUDED.status,
      latency_ms = EXCLUDED.latency_ms,
      is_enabled = EXCLUDED.is_enabled,
      status_note = EXCLUDED.status_note,
      sort_order = EXCLUDED.sort_order,
      updated_at = EXCLUDED.updated_at;
  `;
  invalidateMirrorCache();
}

export async function deleteMirrorSourceItem(id) {
  const sql = getSql();
  await sql`DELETE FROM mirror_sources WHERE id = ${id};`;
  invalidateMirrorCache();
  return { success: true };
}

export async function getDistinctCharacters({ limit = 25 } = {}) {
  const sql = getSql();
  const rows = await sql`
    SELECT cast_json, poster_url, title FROM cached_media
    WHERE cast_json IS NOT NULL AND cast_json != '[]'
    LIMIT 200;
  `;

  const charMap = new Map();
  for (const row of rows) {
    try {
      const cast = JSON.parse(row.cast_json || '[]');
      for (const c of cast) {
        if (!c.character) continue;
        const charName = c.character.trim();
        const key = charName.toLowerCase();
        if (!charMap.has(key)) {
          charMap.set(key, {
            name: charName,
            image: c.characterImage || c.actorImage || row.poster_url || null,
            role: c.role || 'MAIN',
            appearances: 1,
            count: 1,
            titles: [row.title],
            mediaTitles: [row.title],
            actor: c.actor || null
          });
        } else {
          const entry = charMap.get(key);
          entry.appearances += 1;
          entry.count += 1;
          if (!entry.image && (c.characterImage || c.actorImage)) {
            entry.image = c.characterImage || c.actorImage;
          }
          if (!entry.titles.includes(row.title) && entry.titles.length < 3) {
            entry.titles.push(row.title);
          }
          if (!entry.mediaTitles.includes(row.title) && entry.mediaTitles.length < 3) {
            entry.mediaTitles.push(row.title);
          }
        }
      }
    } catch (e) {}
  }

  return Array.from(charMap.values())
    .sort((a, b) => b.appearances - a.appearances)
    .slice(0, limit);
}

export async function getCatalogCharacters({ limit = 25, userId } = {}) {
  const sql = getSql();
  const targetUserId = userId || 'user_makisanis106';
  const rows = await sql`
    SELECT cm.cast_json, cm.poster_url, ci.title
    FROM catalog_items ci
    JOIN cached_media cm ON ci.canonical_id = cm.id OR ci.id = cm.id
    WHERE (ci.user_id = ${targetUserId} OR ci.user_id IS NULL) AND cm.cast_json IS NOT NULL AND cm.cast_json != '[]'
    LIMIT 200;
  `;

  const charMap = new Map();
  for (const row of rows) {
    try {
      const cast = JSON.parse(row.cast_json || '[]');
      for (const c of cast) {
        if (!c.character) continue;
        const charName = c.character.trim();
        const key = charName.toLowerCase();
        if (!charMap.has(key)) {
          charMap.set(key, {
            name: charName,
            image: c.characterImage || c.actorImage || row.poster_url || null,
            role: c.role || 'MAIN',
            appearances: 1,
            count: 1,
            titles: [row.title],
            mediaTitles: [row.title],
            actor: c.actor || null
          });
        } else {
          const entry = charMap.get(key);
          entry.appearances += 1;
          entry.count += 1;
          if (!entry.image && (c.characterImage || c.actorImage)) {
            entry.image = c.characterImage || c.actorImage;
          }
          if (!entry.titles.includes(row.title) && entry.titles.length < 3) {
            entry.titles.push(row.title);
          }
          if (!entry.mediaTitles.includes(row.title) && entry.mediaTitles.length < 3) {
            entry.mediaTitles.push(row.title);
          }
        }
      }
    } catch (e) {}
  }

  return Array.from(charMap.values())
    .sort((a, b) => b.appearances - a.appearances)
    .slice(0, limit);
}

export async function createUser({ id, email, password, displayName }) {
  const sql = getSql();
  const userId = id || `user_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const hash = hashPassword(password);
  const now = new Date().toISOString();
  await sql`
    INSERT INTO users (id, email, password_hash, display_name, created_at, updated_at)
    VALUES (${userId}, ${email.toLowerCase().trim()}, ${hash}, ${displayName || null}, ${now}, ${now})
  `;
  return { id: userId, email: email.toLowerCase().trim(), displayName: displayName || null };
}

export async function findUserByEmail(email) {
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM users WHERE LOWER(email) = ${email.toLowerCase().trim()} LIMIT 1
  `;
  return rows[0] || null;
}

export async function findUserById(id) {
  const sql = getSql();
  const rows = await sql`
    SELECT id, email, display_name, created_at FROM users WHERE id = ${id} LIMIT 1
  `;
  return rows[0] || null;
}

