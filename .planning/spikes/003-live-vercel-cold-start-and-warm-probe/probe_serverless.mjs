import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import handler from '../../../api/index.js';
import { signToken } from '../../../apps/server/src/auth.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const events = [];

function invokeHandler(method, url, headers = {}) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const req = { method, url, headers: { host: 'omniwatch-local.vercel.app', ...headers }, socket: { remoteAddress: '127.0.0.1' } };
    let statusCode = 200;
    let body = null;
    const res = {
      statusCode: 200,
      setHeader() {},
      getHeader() {},
      status(code) { statusCode = code; this.statusCode = code; return this; },
      json(data) { body = data; resolve({ statusCode, ms: Number((performance.now() - t0).toFixed(1)), body }); return this; },
      send(data) {
        try { body = typeof data === 'string' ? JSON.parse(data) : data; } catch { body = data; }
        resolve({ statusCode, ms: Number((performance.now() - t0).toFixed(1)), body });
        return this;
      },
      end() { resolve({ statusCode, ms: Number((performance.now() - t0).toFixed(1)), body }); return this; }
    };
    handler(req, res);
  });
}

async function runColdSubprocessHealth() {
  const script = `
    import handler from './api/index.js';
    const t0 = performance.now();
    const req = { method: 'GET', url: '/api/health', headers: { host: 'cold-probe.vercel.app' }, socket: { remoteAddress: '127.0.0.1' } };
    let body = null;
    await new Promise((resolve) => {
      const res = {
        statusCode: 200, setHeader() {}, getHeader() {},
        status(c) { this.statusCode = c; return this; },
        json(d) { body = d; resolve(); return this; },
        send(d) { body = typeof d === 'string' ? JSON.parse(d) : d; resolve(); return this; },
        end() { resolve(); return this; }
      };
      handler(req, res);
    });
    console.log('COLD_JSON:' + JSON.stringify({ totalMs: Number((performance.now() - t0).toFixed(1)), engine: body?.database?.engine, dbLatencyMs: body?.database?.latencyMs, status: body?.status }));
  `;
  const tStart = performance.now();
  const { stdout } = await execFileAsync(process.execPath, ['--env-file=.env', '--input-type=module', '-e', script], {
    cwd: path.resolve(__dirname, '../../../'),
    env: { ...process.env, NODE_ENV: 'production' }
  });
  const jsonLine = stdout.split(/\r?\n/).find(l => l.startsWith('COLD_JSON:'));
  const parsed = JSON.parse(jsonLine.slice('COLD_JSON:'.length));
  parsed.spawnWallMs = Number((performance.now() - tStart).toFixed(1));
  return parsed;
}

async function main() {
  const cold = await runColdSubprocessHealth();
  events.push({ ts: new Date().toISOString(), category: 'cold-start', message: `Cold serverless health: total=${cold.totalMs}ms, db=${cold.dbLatencyMs}ms`, ...cold });

  const warmHealth = await invokeHandler('GET', '/api/health');
  events.push({ ts: new Date().toISOString(), category: 'warm-health', message: `Warm health: ${warmHealth.ms}ms (${warmHealth.statusCode})`, ms: warmHealth.ms });

  const token = signToken({ userId: 'user_makisanis106', email: 'makisanis106@gmail.com' });

  const coldTrend = await invokeHandler('GET', '/api/global/trending?limit=25&hideInCatalog=true', { Authorization: `Bearer ${token}` });
  events.push({
    ts: new Date().toISOString(),
    category: 'trending-cursor-page1',
    message: `Page 1 trending (hideInCatalog=true): ${coldTrend.ms}ms, count=${coldTrend.body?.count}, cursorLen=${coldTrend.body?.nextCursor?.length || 0}`,
    ms: coldTrend.ms,
    count: coldTrend.body?.count,
    cursorBytes: coldTrend.body?.nextCursor?.length || 0
  });

  const warmTrend = await invokeHandler('GET', '/api/global/trending?limit=25&hideInCatalog=true', { Authorization: `Bearer ${token}` });
  events.push({ ts: new Date().toISOString(), category: 'trending-mem-cached', message: `Warm mem-cached page 1: ${warmTrend.ms}ms`, ms: warmTrend.ms });

  const cursorUrl = `/api/global/trending?limit=25&hideInCatalog=true&cursor=${encodeURIComponent(coldTrend.body?.nextCursor || '')}`;
  const cursorTrend = await invokeHandler('GET', cursorUrl, { Authorization: `Bearer ${token}` });
  events.push({
    ts: new Date().toISOString(),
    category: 'trending-cursor-page2',
    message: `Page 2 cursor request (${cursorUrl.length} B URL): ${cursorTrend.ms}ms, count=${cursorTrend.body?.count}`,
    ms: cursorTrend.ms,
    urlBytes: cursorUrl.length,
    count: cursorTrend.body?.count
  });

  const warmCache = await invokeHandler('GET', '/api/cache/warm?types=All,Anime,Movie,Series&limit=15');
  events.push({
    ts: new Date().toISOString(),
    category: 'cache-warm-endpoint',
    message: `/api/cache/warm: ${warmCache.ms}ms, status=${warmCache.statusCode}`,
    ms: warmCache.ms,
    warmed: warmCache.body?.warmed
  });

  const report = {
    generatedAt: new Date().toISOString(),
    coldSubprocess: cold,
    warmHealth: { ms: warmHealth.ms, statusCode: warmHealth.statusCode, engine: warmHealth.body?.database?.engine },
    trendingPage1Cold: { ms: coldTrend.ms, count: coldTrend.body?.count, nextCursorBytes: coldTrend.body?.nextCursor?.length || 0 },
    trendingPage1WarmCache: { ms: warmTrend.ms, count: warmTrend.body?.count },
    trendingPage2Cursor: { ms: cursorTrend.ms, count: cursorTrend.body?.count, urlBytes: cursorUrl.length },
    cacheWarm: { ms: warmCache.ms, statusCode: warmCache.statusCode, totalMs: warmCache.body?.totalMs, warmed: warmCache.body?.warmed },
    events
  };

  await fs.writeFile(path.join(__dirname, 'results.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
