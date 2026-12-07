import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';
import { SUBSEQUENT_SEASON_PG_REGEX } from '../../../apps/server/src/dbShared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const events = [];
function logEvent(category, message, meta = {}) {
  events.push({ ts: new Date().toISOString(), category, message, ...meta });
}

async function inspectPlan(sql, label, queryPromise) {
  const t0 = performance.now();
  const rows = await queryPromise;
  const wallMs = Number((performance.now() - t0).toFixed(1));
  const plan = rows?.[0]?.['QUERY PLAN']?.[0];
  const nodeTypes = [];
  function collectNodes(node) {
    if (!node) return;
    nodeTypes.push(node['Node Type'] + (node['Relation Name'] ? `(${node['Relation Name']})` : '') + (node['Index Name'] ? `[${node['Index Name']}]` : ''));
    if (Array.isArray(node.Plans)) node.Plans.forEach(collectNodes);
  }
  collectNodes(plan?.Plan);

  const summary = {
    label,
    wallMs,
    planningMs: plan?.['Planning Time'] ?? null,
    executionMs: plan?.['Execution Time'] ?? null,
    actualRows: plan?.Plan?.['Actual Rows'] ?? null,
    sharedHitBlocks: plan?.Plan?.['Shared Hit Blocks'] ?? null,
    sharedReadBlocks: plan?.Plan?.['Shared Read Blocks'] ?? null,
    nodes: nodeTypes
  };
  logEvent('explain', `${label}: ${summary.executionMs}ms exec, nodes=${nodeTypes.join(' -> ')}`, summary);
  return summary;
}

async function main() {
  const sql = neon(process.env.DATABASE_URL);

  const indexes = await sql`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE tablename = 'cached_media'
    ORDER BY indexname;
  `;

  const ext = await sql`
    SELECT name, default_version, installed_version
    FROM pg_available_extensions
    WHERE name IN ('pg_trgm', 'btree_gin');
  `;

  const tableStats = await sql`
    SELECT
      COUNT(*)::int AS total_rows,
      pg_size_pretty(pg_total_relation_size('cached_media')) AS total_size,
      pg_size_pretty(pg_relation_size('cached_media')) AS heap_size,
      pg_size_pretty(pg_indexes_size('cached_media')) AS index_size
    FROM cached_media;
  `;

  const p1 = await inspectPlan(
    sql,
    'trending-keyset-pop-page1',
    sql`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT id, media_type, format, title, rating, popularity_score
      FROM cached_media
      WHERE (media_type = 'Movie' OR format = 'Movie' OR title !~* ${SUBSEQUENT_SEASON_PG_REGEX})
      ORDER BY COALESCE(popularity_score, -1::double precision) DESC NULLS LAST, id ASC
      LIMIT 25;
    `
  );

  const p2 = await inspectPlan(
    sql,
    'trending-v27-dynamic-case-cursor',
    sql`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT id, media_type, format, title, rating, popularity_score
      FROM cached_media
      WHERE (media_type = 'Movie' OR format = 'Movie' OR title !~* ${SUBSEQUENT_SEASON_PG_REGEX})
        AND (
          (COALESCE(popularity_score, -1::double precision) < COALESCE(50.0::double precision, -1::double precision))
          OR (COALESCE(popularity_score, -1::double precision) = COALESCE(50.0::double precision, -1::double precision) AND id > 'omni_ani_1')
        )
      ORDER BY
        CASE WHEN 'popularity_desc' = 'rating_desc' THEN rating END DESC NULLS LAST,
        CASE WHEN 'popularity_desc' IN ('release_desc', 'year_desc') THEN release_year END DESC NULLS LAST,
        CASE WHEN 'popularity_desc' = 'title_asc' THEN title END ASC,
        CASE WHEN 'popularity_desc' NOT IN ('rating_desc', 'release_desc', 'year_desc', 'title_asc') THEN popularity_score END DESC NULLS LAST,
        id ASC
      LIMIT 50;
    `
  );

  const p3 = await inspectPlan(
    sql,
    'genre-position-filter',
    sql`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT id, title, popularity_score
      FROM cached_media
      WHERE POSITION(LOWER('"Action"') IN LOWER(COALESCE(genres_json, ''))) > 0
      ORDER BY popularity_score DESC NULLS LAST, id ASC
      LIMIT 50;
    `
  );

  const p4 = await inspectPlan(
    sql,
    'search-position-substring',
    sql`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT id, title, popularity_score
      FROM cached_media
      WHERE POSITION('demon' IN LOWER(COALESCE(title, '') || ' ' || COALESCE(original_title, '') || ' ' || COALESCE(romaji_title, '') || ' ' || COALESCE(slug, '') || ' ' || COALESCE(cast_json, ''))) > 0
      ORDER BY popularity_score DESC NULLS LAST, id ASC
      LIMIT 50;
    `
  );

  const p5 = await inspectPlan(
    sql,
    'direct-popularity-no-case',
    sql`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT id, title, popularity_score
      FROM cached_media
      ORDER BY popularity_score DESC NULLS LAST
      LIMIT 25;
    `
  );

  const out = {
    generatedAt: new Date().toISOString(),
    tableStats: tableStats[0],
    existingIndexes: indexes,
    extensions: ext,
    plans: [p1, p2, p3, p4, p5],
    events
  };

  await fs.writeFile(path.join(__dirname, 'results.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
