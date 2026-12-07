import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeCursor,
  decodeCursor,
  parseExcludeIds,
  isSubsequentSeasonTitle,
  safeJsonParse,
  hydrateSummaryRow
} from '../apps/server/src/dbShared.js';

const SERVER_BASE = 'http://localhost:5000/api';

describe('OmniWatch Keyset Cursor & Dual-DB Shared Parity Suite', () => {
  let authToken = null;

  before(async () => {
    const res = await fetch(`${SERVER_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'makisanis106@gmail.com',
        password: 'OutCast106'
      })
    });
    if (res.ok) {
      const data = await res.json();
      authToken = data.token;
    }
  });

  it('dbShared.js encodes and decodes keyset cursors per sort mode and rejects mismatches', () => {
    const sample = { id: 'omni_ani_99', popularityScore: 18.75, rating: 8.8, releaseYear: 2024, title: 'Dandadan' };
    const popCursor = encodeCursor({ sort: 'popularity_desc', item: sample });
    assert.ok(popCursor && popCursor.length < 120);

    const decoded = decodeCursor(popCursor, 'popularity_desc');
    assert.deepEqual(decoded, { sort: 'popularity_desc', v: 18.75, id: 'omni_ani_99' });

    // Cross-sort guard prevents reusing a popularity cursor on a rating query
    assert.equal(decodeCursor(popCursor, 'rating_desc'), null);
    assert.equal(decodeCursor('not-valid-base64!!!', 'popularity_desc'), null);

    // year_desc normalizes to release_desc
    const yrCursor = encodeCursor({ sort: 'year_desc', item: sample });
    assert.deepEqual(decodeCursor(yrCursor, 'release_desc'), { sort: 'release_desc', v: 2024, id: 'omni_ani_99' });
  });

  it('dbShared.js helper functions parse excludeIds, seasons, JSON, and summary rows consistently', () => {
    assert.deepEqual(parseExcludeIds(' id_1 , id_2, id_1 , '), ['id_1', 'id_2']);
    assert.equal(isSubsequentSeasonTitle({ title: 'Attack on Titan Season 2', mediaType: 'Anime' }), true);
    assert.equal(isSubsequentSeasonTitle({ title: 'My Hero Academia Season 1', mediaType: 'Anime' }), false);
    assert.equal(isSubsequentSeasonTitle({ title: 'Ghostbusters 2 Season 2', mediaType: 'Movie', isMovie: true }), false);
    assert.deepEqual(safeJsonParse('bad-json', ['fallback']), ['fallback']);

    const row = hydrateSummaryRow({
      id: 'omni_tmdb_m_10',
      media_type: 'Movie',
      format: 'Movie',
      title: 'Inception',
      release_year: 2010,
      rating: 8.8,
      popularity_score: 95.4,
      genres_json: '["Sci-Fi","Action"]',
      cast_json: '[{"character":"Cobb","actor":"Leonardo DiCaprio","role":"MAIN"}]'
    });
    assert.equal(row.isMovie, true);
    assert.deepEqual(row.genres, ['Sci-Fi', 'Action']);
    assert.equal(row.mainCharacters[0].name, 'Cobb');
  });

  it('GET /api/global/trending returns nextCursor and paginates without duplicates via ?cursor=', async () => {
    const res1 = await fetch(`${SERVER_BASE}/global/trending?limit=10&sort=popularity_desc`);
    assert.equal(res1.status, 200);
    const j1 = await res1.json();
    assert.equal(j1.success, true);
    assert.equal(j1.data.length, 10);
    assert.ok(j1.nextCursor, 'Page 1 should return nextCursor');

    const res2 = await fetch(`${SERVER_BASE}/global/trending?limit=10&sort=popularity_desc&cursor=${encodeURIComponent(j1.nextCursor)}`);
    assert.equal(res2.status, 200);
    const j2 = await res2.json();
    assert.equal(j2.success, true);
    assert.equal(j2.data.length, 10);

    const ids1 = new Set(j1.data.map(x => x.id));
    const overlap = j2.data.filter(x => ids1.has(x.id));
    assert.equal(overlap.length, 0, 'Cursor page 2 should have zero overlap with page 1');
  });

  it('GET /api/global/trending with hideInCatalog=true excludes authenticated user catalog items server-side', async () => {
    assert.ok(authToken, 'Expected test auth token');
    const catRes = await fetch(`${SERVER_BASE}/catalog?limit=500`, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    assert.equal(catRes.status, 200);
    const catJson = await catRes.json();
    const catIds = new Set((catJson.data || []).map(x => x.canonicalId || x.id));

    const trendRes = await fetch(`${SERVER_BASE}/global/trending?limit=20&hideInCatalog=true`, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    assert.equal(trendRes.status, 200);
    const trendJson = await trendRes.json();
    assert.equal(trendJson.data.length, 20);
    const leaked = trendJson.data.filter(x => catIds.has(x.id));
    assert.equal(leaked.length, 0, 'Server-side hideInCatalog=true must omit user catalog items');
  });

  it('GET /api/global/upcoming returns nextCursor and paginates without duplicates', async () => {
    const res1 = await fetch(`${SERVER_BASE}/global/upcoming?limit=8`);
    assert.equal(res1.status, 200);
    const j1 = await res1.json();
    assert.equal(j1.success, true);
    assert.ok(j1.data.length > 0);
    if (j1.hasMore && j1.nextCursor) {
      const res2 = await fetch(`${SERVER_BASE}/global/upcoming?limit=8&cursor=${encodeURIComponent(j1.nextCursor)}`);
      assert.equal(res2.status, 200);
      const j2 = await res2.json();
      assert.equal(j2.success, true);
      const ids1 = new Set(j1.data.map(x => x.id));
      assert.equal(j2.data.filter(x => ids1.has(x.id)).length, 0);
    }
  });

  it('POST /api/global/search supports large excludeIds payload without HTTP 431 URL limit', async () => {
    const largeExcludeIds = Array.from({ length: 1200 }, (_, i) => `omni_fake_id_${i}`).join(',');
    const res = await fetch(`${SERVER_BASE}/global/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: 'a', limit: 10, excludeIds: largeExcludeIds })
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.ok(Array.isArray(json.data));
  });

  it('GET /api/global/trending with type=Movie returns strict Movie records (never Anime Movie leakage)', async () => {
    const res = await fetch(`${SERVER_BASE}/global/trending?type=Movie&limit=15`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.ok(json.data.length > 0, 'Movies tab should return live Movie items');
    for (const item of json.data) {
      assert.equal(item.mediaType, 'Movie');
    }
  });
});
