import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';
import * as neonDB from '../../../apps/server/src/db_neon.js';
import { encodeCursor, decodeCursor } from '../../../apps/server/src/dbShared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const events = [];
function logEvent(category, message, meta = {}) {
  events.push({ ts: new Date().toISOString(), category, message, ...meta });
}

async function main() {
  const sql = neon(process.env.DATABASE_URL);

  // Measure broad search result sizes where current /api/global/search has no cursor support
  const broadQueries = ['love', 'story', 'a'];
  const searchStats = [];
  for (const q of broadQueries) {
    const t0 = performance.now();
    const [{ cnt }] = await sql`
      SELECT COUNT(*)::int AS cnt
      FROM cached_media
      WHERE POSITION(${q} IN LOWER(COALESCE(title, '') || ' ' || COALESCE(original_title, '') || ' ' || COALESCE(romaji_title, '') || ' ' || COALESCE(slug, '') || ' ' || COALESCE(cast_json, ''))) > 0;
    `;
    const countMs = Number((performance.now() - t0).toFixed(1));

    // Walk all matches using keyset cursor (popularity_score, id)
    const tKs = performance.now();
    let cursor = null;
    const seen = new Set();
    let pages = 0;
    while (true) {
      let rows;
      if (!cursor) {
        rows = await sql`
          SELECT id, popularity_score, title
          FROM cached_media
          WHERE POSITION(${q} IN LOWER(COALESCE(title, '') || ' ' || COALESCE(original_title, '') || ' ' || COALESCE(romaji_title, '') || ' ' || COALESCE(slug, '') || ' ' || COALESCE(cast_json, ''))) > 0
          ORDER BY popularity_score DESC NULLS LAST, id ASC
          LIMIT 50;
        `;
      } else {
        rows = await sql`
          SELECT id, popularity_score, title
          FROM cached_media
          WHERE POSITION(${q} IN LOWER(COALESCE(title, '') || ' ' || COALESCE(original_title, '') || ' ' || COALESCE(romaji_title, '') || ' ' || COALESCE(slug, '') || ' ' || COALESCE(cast_json, ''))) > 0
            AND (
              (COALESCE(popularity_score, -1::double precision) < COALESCE(${cursor.v}::double precision, -1::double precision))
              OR (COALESCE(popularity_score, -1::double precision) = COALESCE(${cursor.v}::double precision, -1::double precision) AND id > ${cursor.id})
            )
          ORDER BY popularity_score DESC NULLS LAST, id ASC
          LIMIT 50;
        `;
      }
      if (rows.length === 0) break;
      pages++;
      rows.forEach(r => seen.add(r.id));
      const tok = encodeCursor({ sort: 'popularity_desc', item: rows[rows.length - 1] });
      cursor = decodeCursor(tok, 'popularity_desc');
      if (rows.length < 50) break;
    }
    const walkMs = Number((performance.now() - tKs).toFixed(1));
    const entry = { query: q, totalMatches: cnt, keysetWalked: seen.size, pagesOf50: pages, countMs, walkMs, wouldExceed925Cliff: cnt >= 925 };
    searchStats.push(entry);
    logEvent('search-cursor', `q="${q}": ${seen.size}/${cnt} covered in ${pages} pages (${walkMs}ms), exceeds925=${entry.wouldExceed925Cliff}`, entry);
  }

  // Test current searchCachedMedia ceiling at page 12 on broad query "a" (offset 275)
  const searchP12 = await neonDB.searchCachedMedia('a', { limit: 25, page: 12 });
  logEvent('search-deep-page', `searchCachedMedia("a", page=12) returned ${searchP12.length} items`);

  // Upcoming feed check (release_year DESC, id ASC)
  const [{ upcomingCount }] = await sql`
    SELECT COUNT(*)::int AS upcoming_count
    FROM cached_media
    WHERE COALESCE(release_year, 0) >= 2025 OR LOWER(COALESCE(status, '')) LIKE '%air%';
  `.then(r => [{ upcomingCount: r[0].upcoming_count }]);

  const report = {
    generatedAt: new Date().toISOString(),
    searchStats,
    searchPage12Count: searchP12.length,
    upcomingEligibleCount: upcomingCount,
    events
  };

  await fs.writeFile(path.join(__dirname, 'results.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
