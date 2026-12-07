import express from 'express';
import { orchestrator } from '../providers/ProviderOrchestrator.js';
import { addMediaSource, deleteMediaSource } from '../db.js';
import { verifyToken } from '../auth.js';
import { encodeCursor } from '../dbShared.js';

const router = express.Router();

function resolveOptionalUserId(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return '';
  const payload = verifyToken(authHeader.slice(7).trim());
  if (!payload) return '';
  return String(payload.userId || payload.id || '');
}

// GET /api/global/trending
router.get('/trending', async (req, res) => {
  try {
    const {
      type = 'All',
      sort = 'popularity_desc',
      animeFormat = 'All',
      format = 'All',
      page = 1,
      limit = 25,
      genre = 'All',
      character = '',
      excludeIds = '',
      cursor = '',
      hideInCatalog = ''
    } = req.query;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 25));
    const excludeCatalogUserId = (hideInCatalog === 'true' || hideInCatalog === '1')
      ? resolveOptionalUserId(req)
      : '';

    let items;
    if (character && character.trim()) {
      items = await orchestrator.search('', {
        character,
        type,
        sort,
        genre,
        animeFormat: animeFormat !== 'All' ? animeFormat : format,
        page: pageNum,
        limit: limitNum,
        mainCharOnly: true,
        excludeIds
      });
    } else {
      items = await orchestrator.getTrending({
        type,
        sort,
        animeFormat: animeFormat !== 'All' ? animeFormat : format,
        page: pageNum,
        limit: limitNum,
        genre,
        excludeIds,
        cursor,
        excludeCatalogUserId
      });
    }

    const hasMore = items.length >= limitNum;
    const nextCursor = hasMore && !(character && character.trim()) && items.length > 0
      ? encodeCursor({ sort, item: items[items.length - 1] })
      : null;

    res.json({
      success: true,
      data: items,
      count: items.length,
      page: pageNum,
      limit: limitNum,
      hasMore,
      nextCursor
    });
  } catch (err) {
    console.error('Error fetching trending:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/global/upcoming
router.get('/upcoming', async (req, res) => {
  try {
    const {
      type = 'All',
      sort = 'release_desc',
      animeFormat = 'All',
      format = 'All',
      page = 1,
      limit = 25,
      genre = 'All',
      excludeIds = '',
      cursor = '',
      hideInCatalog = ''
    } = req.query;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 25));
    const excludeCatalogUserId = (hideInCatalog === 'true' || hideInCatalog === '1')
      ? resolveOptionalUserId(req)
      : '';
    const items = await orchestrator.getUpcoming({
      type,
      sort,
      animeFormat: animeFormat !== 'All' ? animeFormat : format,
      page: pageNum,
      limit: limitNum,
      genre,
      excludeIds,
      cursor,
      excludeCatalogUserId
    });
    const hasMore = items.length >= limitNum;
    const nextCursor = hasMore && items.length > 0
      ? encodeCursor({ sort: 'release_desc', item: items[items.length - 1] })
      : null;

    res.json({
      success: true,
      data: items,
      count: items.length,
      page: pageNum,
      limit: limitNum,
      hasMore,
      nextCursor
    });
  } catch (err) {
    console.error('Error fetching upcoming:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

async function handleGlobalSearch(req, res) {
  try {
    const merged = { ...(req.query || {}), ...(req.body || {}) };
    const {
      q = '',
      type = 'All',
      genre = 'All',
      year = null,
      sort = 'popularity_desc',
      animeFormat = 'All',
      format = 'All',
      page = 1,
      limit = 25,
      character = '',
      searchMode = 'all',
      mainCharOnly = false,
      excludeIds = '',
      cursor = '',
      hideInCatalog = ''
    } = merged;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 25));
    const excludeCatalogUserId = (hideInCatalog === 'true' || hideInCatalog === '1' || hideInCatalog === true)
      ? resolveOptionalUserId(req)
      : '';
    const items = await orchestrator.search(q, {
      type,
      genre,
      year,
      sort,
      animeFormat: animeFormat !== 'All' ? animeFormat : format,
      page: pageNum,
      limit: limitNum,
      character,
      searchMode,
      mainCharOnly: mainCharOnly === 'true' || mainCharOnly === true,
      excludeIds,
      cursor,
      excludeCatalogUserId
    });
    const hasMore = items.length >= limitNum;
    res.json({
      success: true,
      data: items,
      count: items.length,
      page: pageNum,
      limit: limitNum,
      hasMore
    });
  } catch (err) {
    console.error('Error in search:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

// GET & POST /api/global/search (POST supports arbitrarily large excludeIds lists without HTTP 431)
router.get('/search', handleGlobalSearch);
router.post('/search', handleGlobalSearch);

// GET /api/global/characters (Discover leading and popular characters)
router.get('/characters', async (req, res) => {
  try {
    const { type = 'All', search = '', limit = 30 } = req.query;
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 30));
    const characters = await orchestrator.getPopularCharacters({
      type,
      search,
      limit: limitNum
    });
    res.json({
      success: true,
      data: characters,
      count: characters.length
    });
  } catch (err) {
    console.error('Error in characters endpoint:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/global/media/:id
router.get('/media/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const item = await orchestrator.getDetail(id);
    if (!item) {
      return res.status(404).json({ success: false, error: 'Media not found' });
    }
    res.json({ success: true, data: item });
  } catch (err) {
    console.error('Error fetching media detail:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/global/media/:id/refresh
router.post('/media/:id/refresh', async (req, res) => {
  try {
    const { id } = req.params;
    const item = await orchestrator.getDetail(id, { forceRefresh: true });
    res.json({ success: true, data: item, message: 'Refreshed from upstream providers' });
  } catch (err) {
    console.error('Error refreshing media:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

function isValidHttpUrl(value) {
  if (!value || typeof value !== 'string') return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// POST /api/global/media/:id/sources (Add custom mirror link)
router.post('/media/:id/sources', async (req, res) => {
  try {
    const { id } = req.params;
    const payload = req.body || {};
    if (!isValidHttpUrl(payload.url)) {
      return res.status(400).json({ success: false, error: 'A valid http:// or https:// mirror URL is required.' });
    }
    const updated = await addMediaSource(id, { ...payload, url: payload.url.trim() });
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Media not found' });
    }
    res.json({ success: true, data: updated, message: 'Mirror source link added' });
  } catch (err) {
    console.error('Error adding mirror source:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/global/media/:id/sources/:sourceId (Delete mirror link)
router.delete('/media/:id/sources/:sourceId', async (req, res) => {
  try {
    const { id, sourceId } = req.params;
    const updated = await deleteMediaSource(id, sourceId);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Media not found' });
    }
    res.json({ success: true, data: updated, message: 'Mirror source link deleted' });
  } catch (err) {
    console.error('Error deleting mirror source:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
