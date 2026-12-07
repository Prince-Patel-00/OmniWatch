import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as neonDB from '../../../apps/server/src/db_neon.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const events = [];

function logEvent(category, message, meta = {}) {
  const entry = {
    ts: new Date().toISOString(),
    category,
    message,
    ...meta
  };
  events.push(entry);
  return entry;
}

async function measureHttpUrlLimit(realIds) {
  let maxOkBytes = 0;
  let maxOkCount = 0;
  let firstFailStatus = null;
  let firstFailBytes = null;
  let firstFailCount = null;

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, urlLength: req.url.length }));
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const step = 25;
    for (let count = 25; count <= realIds.length; count += step) {
      const slice = realIds.slice(0, count);
      const excludeParam = encodeURIComponent(slice.join(','));
      const reqPath = `/api/global/trending?type=All&sort=popularity_desc&animeFormat=All&page=${Math.floor(count / 25) + 1}&limit=25&genre=All&excludeIds=${excludeParam}`;

      try {
        const res = await fetch(`http://127.0.0.1:${port}${reqPath}`);
        if (res.ok) {
          maxOkBytes = reqPath.length;
          maxOkCount = count;
        } else {
          firstFailStatus = res.status;
          firstFailBytes = reqPath.length;
          firstFailCount = count;
          break;
        }
      } catch (err) {
        firstFailStatus = err.code || err.message;
        firstFailBytes = reqPath.length;
        firstFailCount = count;
        break;
      }
    }
  } finally {
    server.close();
  }

  return {
    nodeMaxHeaderSize: http.maxHeaderSize,
    maxOkCount,
    maxOkBytes,
    firstFailCount,
    firstFailBytes,
    firstFailStatus
  };
}

async function measureNeonOffsetVsKeyset() {
  const sql = (await import('@neondatabase/serverless')).neon(process.env.DATABASE_URL);
  const offsetStats = [];
  const keysetStats = [];

  // Fetch total rows and sample real IDs
  const allRowsMeta = await sql`
    SELECT id, popularity_score, title
    FROM cached_media
    WHERE media_type = 'Movie' OR format = 'Movie'
       OR title !~* '\\y(?:Season\\s+(?:[2-9]|\\d{2,})|[2-9]\\d*(?:nd|rd|th)\\s+Season|Final\\s+Season|Season\\s+Final|Cour\\s+(?:[2-9]|\\d{2,}))\\y'
    ORDER BY popularity_score DESC NULLS LAST, id ASC;
  `;

  logEvent('neon-scan', `Loaded ${allRowsMeta.length} non-subsequent rows from cached_media`, {
    totalEligible: allRowsMeta.length
  });

  // Benchmark OFFSET vs excludeIds vs Keyset across pages 1, 10, 25, 40, 60, 75
  const samplePages = [1, 10, 25, 40, 60, 75].filter(p => (p - 1) * 25 < allRowsMeta.length);

  for (const page of samplePages) {
    const limit = 25;
    const offset = (page - 1) * limit;

    // 1. SQL OFFSET via getCachedTrending
    const t0 = performance.now();
    const offsetRows = await neonDB.getCachedTrending({ type: 'All', limit, page });
    const offsetMs = Number((performance.now() - t0).toFixed(1));

    // 2. excludeIds up to (page - 1) * 25 (capped at 400 to avoid HTTP/URL cliff on our fetch)
    let excludeMs = null;
    let excludeIdsCount = offset;
    const seenSlice = allRowsMeta.slice(0, offset).map(r => r.id);
    if (seenSlice.length <= 1500) {
      const tEx = performance.now();
      await neonDB.getCachedTrending({ type: 'All', limit, page: 1, excludeIds: seenSlice.join(',') });
      excludeMs = Number((performance.now() - tEx).toFixed(1));
    }

    // 3. Keyset cursor (popularity_score, id) < (cursorScore, cursorId)
    const prevLast = offset > 0 ? allRowsMeta[offset - 1] : null;
    const tKs = performance.now();
    let ksRows;
    if (!prevLast) {
      ksRows = await sql`
        SELECT id, title, popularity_score
        FROM cached_media
        WHERE media_type = 'Movie' OR format = 'Movie'
           OR title !~* '\\y(?:Season\\s+(?:[2-9]|\\d{2,})|[2-9]\\d*(?:nd|rd|th)\\s+Season|Final\\s+Season|Season\\s+Final|Cour\\s+(?:[2-9]|\\d{2,}))\\y'
        ORDER BY popularity_score DESC NULLS LAST, id ASC
        LIMIT ${limit};
      `;
    } else {
      const cScore = prevLast.popularity_score;
      const cId = prevLast.id;
      ksRows = await sql`
        SELECT id, title, popularity_score
        FROM cached_media
        WHERE (
          media_type = 'Movie' OR format = 'Movie'
          OR title !~* '\\y(?:Season\\s+(?:[2-9]|\\d{2,})|[2-9]\\d*(?:nd|rd|th)\\s+Season|Final\\s+Season|Season\\s+Final|Cour\\s+(?:[2-9]|\\d{2,}))\\y'
        )
          AND (
            (COALESCE(popularity_score, -1::double precision) < COALESCE(${cScore}::double precision, -1::double precision))
            OR (COALESCE(popularity_score, -1::double precision) = COALESCE(${cScore}::double precision, -1::double precision) AND id > ${cId})
          )
        ORDER BY popularity_score DESC NULLS LAST, id ASC
        LIMIT ${limit};
      `;
    }
    const keysetMs = Number((performance.now() - tKs).toFixed(1));

    const cursorPayload = prevLast ? Buffer.from(JSON.stringify({ s: prevLast.popularity_score, i: prevLast.id })).toString('base64url') : '';
    const offsetFirstId = offsetRows[0]?.id || null;
    const keysetFirstId = ksRows[0]?.id || null;

    offsetStats.push({
      page,
      offset,
      rows: offsetRows.length,
      offsetMs,
      excludeIdsCount,
      excludeUrlBytes: seenSlice.length > 0 ? encodeURIComponent(seenSlice.join(',')).length + 95 : 95,
      excludeMs,
      firstId: offsetFirstId
    });

    keysetStats.push({
      page,
      rows: ksRows.length,
      keysetMs,
      cursorBytes: cursorPayload.length,
      firstId: keysetFirstId,
      matchesOffsetExact: offsetFirstId === keysetFirstId
    });

    logEvent('page-benchmark', `Page ${page} compared`, {
      offsetMs,
      excludeMs,
      keysetMs,
      excludeUrlBytes: seenSlice.length > 0 ? encodeURIComponent(seenSlice.join(',')).length + 95 : 95,
      cursorBytes: cursorPayload.length,
      matchesOffsetExact: offsetFirstId === keysetFirstId
    });
  }

  // Verify full sequential walk with keyset cursor covers every row with 0 overlaps & 0 misses
  const walkSeen = new Set();
  let walkDupes = 0;
  let cursor = null;
  let pagesWalked = 0;
  const tWalk = performance.now();
  while (true) {
    let batch;
    if (!cursor) {
      batch = await sql`
        SELECT id, popularity_score
        FROM cached_media
        WHERE media_type = 'Movie' OR format = 'Movie'
           OR title !~* '\\y(?:Season\\s+(?:[2-9]|\\d{2,})|[2-9]\\d*(?:nd|rd|th)\\s+Season|Final\\s+Season|Season\\s+Final|Cour\\s+(?:[2-9]|\\d{2,}))\\y'
        ORDER BY popularity_score DESC NULLS LAST, id ASC
        LIMIT 100;
      `;
    } else {
      batch = await sql`
        SELECT id, popularity_score
        FROM cached_media
        WHERE (
          media_type = 'Movie' OR format = 'Movie'
          OR title !~* '\\y(?:Season\\s+(?:[2-9]|\\d{2,})|[2-9]\\d*(?:nd|rd|th)\\s+Season|Final\\s+Season|Season\\s+Final|Cour\\s+(?:[2-9]|\\d{2,}))\\y'
        )
          AND (
            (COALESCE(popularity_score, -1::double precision) < COALESCE(${cursor.s}::double precision, -1::double precision))
            OR (COALESCE(popularity_score, -1::double precision) = COALESCE(${cursor.s}::double precision, -1::double precision) AND id > ${cursor.i})
          )
        ORDER BY popularity_score DESC NULLS LAST, id ASC
        LIMIT 100;
      `;
    }
    if (batch.length === 0) break;
    pagesWalked++;
    for (const r of batch) {
      if (walkSeen.has(r.id)) walkDupes++;
      walkSeen.add(r.id);
    }
    const last = batch[batch.length - 1];
    cursor = { s: last.popularity_score, i: last.id };
    if (batch.length < 100) break;
  }
  const walkMs = Number((performance.now() - tWalk).toFixed(1));

  // Measure average ID length + calculate HTTP URL cliff
  const realIds = allRowsMeta.map(r => r.id);
  const avgIdLen = Number((realIds.reduce((acc, id) => acc + id.length, 0) / realIds.length).toFixed(2));
  const httpCliff = await measureHttpUrlLimit(realIds);

  logEvent('keyset-full-walk', `Walked ${walkSeen.size}/${allRowsMeta.length} rows in ${pagesWalked} pages (${walkMs}ms), dupes=${walkDupes}`, {
    walkMs,
    walkDupes,
    walkCovered: walkSeen.size,
    expectedTotal: allRowsMeta.length
  });

  logEvent('http-url-cliff', `HTTP GET excludeIds failed at ${httpCliff.firstFailCount} IDs (${httpCliff.firstFailBytes} bytes, status=${httpCliff.firstFailStatus})`, httpCliff);

  const report = {
    generatedAt: new Date().toISOString(),
    totalEligibleRows: allRowsMeta.length,
    avgIdLengthChars: avgIdLen,
    httpCliff,
    offsetStats,
    keysetStats,
    fullKeysetWalk: {
      pagesWalked,
      expectedTotal: allRowsMeta.length,
      walkCovered: walkSeen.size,
      walkDupes,
      walkMs
    },
    events
  };

  await fs.writeFile(path.join(__dirname, 'results.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    totalEligibleRows: report.totalEligibleRows,
    avgIdLengthChars: report.avgIdLengthChars,
    httpCliff: report.httpCliff,
    fullKeysetWalk: report.fullKeysetWalk,
    samplePagesCompared: offsetStats.map((o, idx) => ({
      page: o.page,
      offsetMs: o.offsetMs,
      excludeMs: o.excludeMs,
      excludeUrlBytes: o.excludeUrlBytes,
      keysetMs: keysetStats[idx].keysetMs,
      cursorBytes: keysetStats[idx].cursorBytes,
      exactMatch: keysetStats[idx].matchesOffsetExact
    }))
  }, null, 2));
}

measureNeonOffsetVsKeyset().catch(err => {
  console.error(err);
  process.exit(1);
});
