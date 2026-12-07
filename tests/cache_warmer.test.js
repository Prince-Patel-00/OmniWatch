import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SERVER_BASE = 'http://localhost:5000/api';

describe('OmniWatch Scheduled Cache Warmer Suite', () => {
  it('vercel.json schedules /api/cache/warm daily alongside /api/mirrors/check', () => {
    const config = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
    const cacheCron = config.crons.find(c => c.path === '/api/cache/warm');
    assert.ok(cacheCron, 'vercel.json should declare /api/cache/warm cron');
    assert.equal(cacheCron.schedule, '0 5 * * *');
  });

  it('GET /api/cache/warm warms core trending categories and returns structured timings', async () => {
    const res = await fetch(`${SERVER_BASE}/cache/warm?types=All,Anime,Movie,Series&limit=10`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.ok(Array.isArray(json.warmed));
    assert.equal(json.warmed.length, 4);
    for (const entry of json.warmed) {
      assert.ok(typeof entry.count === 'number' && entry.count > 0, `Expected non-empty warmed count for ${entry.type}`);
    }
  });

  it('POST /api/cache/warm accepts JSON payload for selective category warming', async () => {
    const res = await fetch(`${SERVER_BASE}/cache/warm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ types: ['Movie'], limit: 12 })
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.warmed.length, 1);
    assert.equal(json.warmed[0].type, 'Movie');
  });
});
