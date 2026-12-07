import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';
import * as neonDB from '../../../apps/server/src/db_neon.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const events = [];
function logEvent(category, message, meta = {}) {
  events.push({ ts: new Date().toISOString(), category, message, ...meta });
}

async function main() {
  const sql = neon(process.env.DATABASE_URL);

  // Pull all titles sorted by SQL ASCII/Postgres default collation
  const sqlAscRows = await sql`
    SELECT id, title, popularity_score
    FROM cached_media
    WHERE (media_type = 'Movie' OR format = 'Movie'
           OR title !~* '\\y(?:Season\\s+(?:[2-9]|\\d{2,})|[2-9]\\d*(?:nd|rd|th)\\s+Season|Final\\s+Season|Season\\s+Final|Cour\\s+(?:[2-9]|\\d{2,}))\\y')
    ORDER BY title ASC, id ASC;
  `;

  // Count how many adjacent pairs violate JS default localeCompare
  const rawMismatches = [];
  for (let i = 0; i < sqlAscRows.length - 1; i++) {
    const a = sqlAscRows[i].title || '';
    const b = sqlAscRows[i + 1].title || '';
    if (a.localeCompare(b) > 0) {
      rawMismatches.push({ index: i, a, b });
    }
  }

  // Test case-insensitive normalized ASCII sort vs localeCompare
  const lowerSorted = [...sqlAscRows].sort((a, b) => {
    const la = (a.title || '').toLowerCase();
    const lb = (b.title || '').toLowerCase();
    if (la < lb) return -1;
    if (la > lb) return 1;
    return a.id.localeCompare(b.id);
  });
  let lowerVsLocaleMismatches = 0;
  for (let i = 0; i < lowerSorted.length - 1; i++) {
    if ((lowerSorted[i].title || '').localeCompare(lowerSorted[i + 1].title || '') > 0) {
      lowerVsLocaleMismatches++;
    }
  }

  // Test stripped alphanumeric sort_title key vs direct codepoint
  const sqlLowerAscRows = await sql`
    SELECT id, title
    FROM cached_media
    WHERE (media_type = 'Movie' OR format = 'Movie'
           OR title !~* '\\y(?:Season\\s+(?:[2-9]|\\d{2,})|[2-9]\\d*(?:nd|rd|th)\\s+Season|Final\\s+Season|Season\\s+Final|Cour\\s+(?:[2-9]|\\d{2,}))\\y')
    ORDER BY LOWER(title) ASC, id ASC;
  `;
  let pgLowerMismatches = 0;
  for (let i = 0; i < sqlLowerAscRows.length - 1; i++) {
    if ((sqlLowerAscRows[i].title || '').localeCompare(sqlLowerAscRows[i + 1].title || '') > 0) {
      pgLowerMismatches++;
    }
  }

  // Check if Neon page 1 & page 2 title_asc currently returns clean items
  const pgP1 = await neonDB.getCachedTrending({ type: 'All', sort: 'title_asc', limit: 25, page: 1 });
  let pgP1LocaleViolations = 0;
  for (let i = 0; i < pgP1.length - 1; i++) {
    if ((pgP1[i].title || '').localeCompare(pgP1[i + 1].title || '') > 0) {
      pgP1LocaleViolations++;
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    totalRowsChecked: sqlAscRows.length,
    pgDefaultOrderVsLocaleCompareMismatches: rawMismatches.length,
    sampleRawMismatches: rawMismatches.slice(0, 10),
    pgLowerOrderVsLocaleCompareMismatches: pgLowerMismatches,
    jsLowerOrderVsLocaleCompareMismatches: lowerVsLocaleMismatches,
    neonPage1TitleAscLocaleViolations: pgP1LocaleViolations
  };

  logEvent('collation-audit', `Checked ${sqlAscRows.length} rows: pgDefault mismatches=${rawMismatches.length}, pgLOWER mismatches=${pgLowerMismatches}, jsLower mismatches=${lowerVsLocaleMismatches}`, report);
  report.events = events;

  await fs.writeFile(path.join(__dirname, 'results.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
