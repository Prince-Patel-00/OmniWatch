import express from 'express';
import crypto from 'node:crypto';
import { orchestrator } from '../providers/ProviderOrchestrator.js';

const router = express.Router();

function isAuthorizedCron(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const authHeader = req.headers.authorization || '';
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handleWarmCache(req, res) {
  if (!isAuthorizedCron(req)) {
    return res.status(401).json({ success: false, error: 'Unauthorized cron secret' });
  }

  try {
    const rawTypes = req.query.types || req.body?.types;
    const types = Array.isArray(rawTypes)
      ? rawTypes.map(s => String(s).trim()).filter(Boolean)
      : (typeof rawTypes === 'string' && rawTypes.trim()
        ? rawTypes.split(',').map(s => s.trim()).filter(Boolean)
        : ['All', 'Anime', 'Movie', 'Series']);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit || req.body?.limit || 25, 10) || 25));
    const forceUpstream = req.query.upstream === 'true' || req.body?.upstream === true;

    const summary = await orchestrator.warmTrendingCache({ types, limit, forceUpstream });
    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...summary
    });
  } catch (err) {
    console.error('Cache warm failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

router.get('/warm', handleWarmCache);
router.post('/warm', handleWarmCache);

export default router;
