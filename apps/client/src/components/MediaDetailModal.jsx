import React, { useState, useEffect } from 'react';
import {
  X,
  Play,
  Star,
  Calendar,
  Clock,
  Plus,
  Minus,
  Check,
  Heart,
  ExternalLink,
  RotateCw,
  Tv,
  Film,
  Sparkles,
  BookmarkCheck,
  Trash2,
  Globe,
  Tag,
  ChevronRight,
  Copy,
  Download,
  ShieldCheck,
  Radio,
  User
} from 'lucide-react';
import EpisodeGuide from './EpisodeGuide.jsx';
import MediaFranchiseAndWatchBanner from './media-detail/MediaFranchiseAndWatchBanner.jsx';
import MediaSourcesTab from './media-detail/MediaSourcesTab.jsx';
import MediaOverviewTab from './media-detail/MediaOverviewTab.jsx';
import { MediaWatchTab, MediaTrailersTab } from './media-detail/MediaWatchAndTrailersTabs.jsx';
import {
  USER_WATCH_STATUSES_LIST,
  formatTimeUntil,
  getPlatformLogo,
  generateDefaultMirrors,
  DEFAULT_MIRROR_REGISTRY,
  QUALITIES,
  SOURCE_TYPES,
  shouldDisplaySeasonCount,
  isStandaloneSeasonRecord
} from '@omniwatch/shared';
import { addMediaSource, deleteMediaSource, checkMirrorsHealth, getMediaDetail } from '../services/api.js';

function getSafeExternalUrl(url) {
  if (!url || typeof url !== 'string') return '#';
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch (e) {}
  return '#';
}

export default function MediaDetailModal({
  media,
  catalogEntry = null,
  onClose,
  onSaveCatalog,
  onUpdateCatalog,
  onDeleteCatalog,
  onToggleEpisode,
  onBatchSeason,
  onUpdateSeasonsCompleted,
  onRefreshMedia,
  onWatchTrailer,
  onSelectRelated,
  onShowToast,
  onSelectCharacter
}) {
  // Default to 'sources' tab so streaming mirrors appear immediately as requested
  const [activeTab, setActiveTab] = useState('sources'); // 'sources' | 'episodes' | 'overview' | 'watch' | 'trailers'
  const [selectedRegion, setSelectedRegion] = useState('US');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCheckingDomains, setIsCheckingDomains] = useState(false);
  const [notesInput, setNotesInput] = useState(catalogEntry?.notes || '');
  const [showNotesEditor, setShowNotesEditor] = useState(false);
  const [syncEpisodesWithSeasons, setSyncEpisodesWithSeasons] = useState(true);
  const [peachifyEpisode, setPeachifyEpisode] = useState({ season: 1, episode: 1 });

  // Helper to merge fresh verified default mirrors with any saved custom mirrors
  const getMergedSources = (m) => {
    if (!m || !m.title) return [];
    // If backend already resolved sources using the dynamic SQLite registry, use them!
    const backendSources = (m.sources || []).filter(s => s && s.url);
    if (backendSources.length > 0) return backendSources;

    const defaults = generateDefaultMirrors(m);
    const existing = m.sources || [];
    const customSources = existing.filter((s) => s && s.id && !s.id.startsWith('mirror_'));
    return [...defaults, ...customSources];
  };

  // Dynamic Mirror Registry State
  const [mirrorRegistry, setMirrorRegistry] = useState(DEFAULT_MIRROR_REGISTRY);

  // Streaming & Download Mirrors State
  const [sourceFilter, setSourceFilter] = useState('All'); // 'All' | 'Stream' | 'Download'
  const [sourcesList, setSourcesList] = useState(() => getMergedSources(media));
  const [copiedSourceId, setCopiedSourceId] = useState(null);
  const [showAddSourceModal, setShowAddSourceModal] = useState(false);
  const [newSourceForm, setNewSourceForm] = useState({
    sourceName: '',
    url: '',
    type: 'Stream',
    quality: '1080p WebRip',
    audio: media?.mediaType === 'Anime' ? 'Japanese (Multi-Sub)' : 'English 5.1'
  });

  // Handler to live verify all mirror domains on demand
  const handleLiveCheckDomains = async () => {
    setIsCheckingDomains(true);
    try {
      const res = await checkMirrorsHealth();
      if (res && res.data) {
        setMirrorRegistry(res.data);
        if (typeof onRefreshMedia === 'function' && media?.id) {
          await onRefreshMedia(media.id);
        } else if (media?.id) {
          try {
            const freshMedia = await getMediaDetail(media.id);
            if (freshMedia && freshMedia.data) {
              setSourcesList(getMergedSources(freshMedia.data));
            }
          } catch (e) {
            const updated = generateDefaultMirrors(media, res.data);
            const customSources = (sourcesList || []).filter(s => s && s.id && !s.id.startsWith('mirror_'));
            setSourcesList([...updated, ...customSources]);
          }
        }
        if (onShowToast) {
          const sum = res.summary || {};
          const msg = `⚡ Verified domains! ${sum.working || res.data.length} working${sum.migrated ? `, ${sum.migrated} auto-migrated` : ''}${sum.offline ? `, ${sum.offline} offline` : ''}`;
          onShowToast(msg);
        }
      }
    } catch (err) {
      if (onShowToast) onShowToast(`Failed to check domains: ${err.message}`, 'error');
    } finally {
      setIsCheckingDomains(false);
    }
  };

  // Sync sources when media prop changes
  useEffect(() => {
    if (media) {
      setSourcesList(getMergedSources(media));
    }
  }, [media]);

  // Sync notes when catalogEntry changes
  useEffect(() => {
    if (catalogEntry?.notes !== undefined) {
      setNotesInput(catalogEntry.notes || '');
    }
  }, [catalogEntry]);

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!media) return null;

  const isMovie = media.mediaType === 'Movie' || media.format === 'Movie' || media.isMovie;
  const isEpisodic = !isMovie && (media.mediaType === 'Anime' || media.mediaType === 'Series');
  const isStandaloneSeason = isStandaloneSeasonRecord(media);
  const shouldShowSeasonHub = shouldDisplaySeasonCount(media);
  const timeUntilAiring = media.nextAiringAt ? formatTimeUntil(media.nextAiringAt) : null;
  const isAiring = media.status === 'Airing';

  // Franchise relations for anime / series installments
  const franchisePrequels = (media.relatedMedia || []).filter((r) => r.relationType === 'PREQUEL');
  const franchiseSequels = (media.relatedMedia || []).filter((r) => r.relationType === 'SEQUEL');
  const hasFranchiseSeasons = franchisePrequels.length > 0 || franchiseSequels.length > 0;

  // Filter watch providers by selected region (or Global)
  const availableProviders = (media.watchProviders || []).filter(
    (wp) => wp.region === selectedRegion || wp.region === 'Global' || wp.region === 'US'
  );

  const flatrateProviders = availableProviders.filter((wp) => wp.type === 'FLATRATE');
  const rentProviders = availableProviders.filter((wp) => wp.type === 'RENT');
  const buyProviders = availableProviders.filter((wp) => wp.type === 'BUY');
  const freeProviders = availableProviders.filter((wp) => wp.type === 'FREE');

  // Handle watch status change (with Not Started default / unsaved handling)
  const handleStatusChange = async (newStatus) => {
    if (newStatus === 'Not Started') {
      if (catalogEntry && onDeleteCatalog) {
        await onDeleteCatalog(catalogEntry.id);
        onShowToast?.(`Removed "${media.title}" from catalog (Status: Not Started)`, 'info');
      }
      return;
    }

    if (!catalogEntry) {
      await onSaveCatalog({
        canonicalId: media.id,
        title: media.title,
        mediaType: media.mediaType,
        format: media.format || (media.isMovie ? 'Movie' : 'Series'),
        posterUrl: media.posterUrl,
        backdropUrl: media.backdropUrl,
        releaseYear: media.releaseYear,
        userStatus: newStatus,
        isRewatching: newStatus === 'Rewatching',
        totalEpisodes: media.totalEpisodes
      });
      onShowToast?.(`Added "${media.title}" to catalog as "${newStatus}"`, 'success');
    } else {
      const updatePayload = { userStatus: newStatus };
      if (newStatus === 'Rewatching') {
        updatePayload.isRewatching = true;
      }
      await onUpdateCatalog(catalogEntry.id, updatePayload);
      onShowToast?.(`Watch status updated to "${newStatus}"`, 'success');
    }
  };

  // Handle rewatching extra toggle (usable on top of Completed or any other status)
  const handleToggleRewatching = async () => {
    if (catalogEntry) {
      const nextRewatching = !catalogEntry.isRewatching;
      await onUpdateCatalog(catalogEntry.id, { isRewatching: nextRewatching });
      onShowToast?.(nextRewatching ? 'Marked as Rewatching' : 'Removed Rewatching status', 'info');
    } else {
      await onSaveCatalog({
        canonicalId: media.id,
        title: media.title,
        mediaType: media.mediaType,
        format: media.format || (media.isMovie ? 'Movie' : 'Series'),
        posterUrl: media.posterUrl,
        backdropUrl: media.backdropUrl,
        releaseYear: media.releaseYear,
        userStatus: 'Rewatching',
        isRewatching: true,
        totalEpisodes: media.totalEpisodes
      });
      onShowToast?.(`Added "${media.title}" to catalog as Rewatching`, 'success');
    }
  };

  // Handle rating change
  const handleRatingChange = async (ratingVal) => {
    const finalRating = catalogEntry?.userRating === ratingVal ? null : ratingVal;
    if (catalogEntry) {
      await onUpdateCatalog(catalogEntry.id, { userRating: finalRating });
      onShowToast?.(`Rated ${finalRating ? `${finalRating}/10` : 'cleared'}`, 'success');
    } else {
      await onSaveCatalog({
        canonicalId: media.id,
        title: media.title,
        mediaType: media.mediaType,
        userRating: finalRating,
        userStatus: 'Want to Watch',
        totalEpisodes: media.totalEpisodes
      });
      onShowToast?.(`Saved & rated ${finalRating}/10`, 'success');
    }
  };

  // Handle favorite toggle
  const handleToggleFavorite = async () => {
    if (catalogEntry) {
      const nextFav = !catalogEntry.isFavorite;
      await onUpdateCatalog(catalogEntry.id, { isFavorite: nextFav });
      onShowToast?.(nextFav ? 'Added to favorites' : 'Removed from favorites', 'info');
    } else {
      await onSaveCatalog({
        canonicalId: media.id,
        title: media.title,
        mediaType: media.mediaType,
        isFavorite: true,
        userStatus: 'Want to Watch',
        totalEpisodes: media.totalEpisodes
      });
      onShowToast?.('Added to catalog & favorites', 'success');
    }
  };

  // Save notes
  const handleSaveNotes = async () => {
    if (catalogEntry) {
      await onUpdateCatalog(catalogEntry.id, { notes: notesInput });
      setShowNotesEditor(false);
      onShowToast?.('Personal notes saved', 'success');
    }
  };

  // Frictionless Episode checkmark: if title not yet in catalog, add as Watching and check off
  const handleEpisodeToggleFrictionless = async (sNum, epNum, watched) => {
    if (catalogEntry) {
      await onToggleEpisode(catalogEntry.id, { seasonNumber: sNum, episodeNumber: epNum, isWatched: watched });
      onShowToast?.(`Episode ${epNum} ${watched ? 'marked watched' : 'unmarked'}`, 'success');
    } else {
      // Auto-add to catalog as Watching
      const res = await onSaveCatalog({
        canonicalId: media.id,
        title: media.title,
        mediaType: media.mediaType,
        posterUrl: media.posterUrl,
        backdropUrl: media.backdropUrl,
        releaseYear: media.releaseYear,
        userStatus: 'Watching',
        currentSeason: sNum,
        currentEpisode: epNum,
        totalEpisodes: media.totalEpisodes
      });
      onShowToast?.(`Added "${media.title}" to Watching and logged Ep ${epNum}`, 'success');
    }
  };

  // Season Completion & Granular Status Handler
  const totalSeasonsCount = Math.max(
    1,
    media?.totalSeasons || media?.seasons?.length || catalogEntry?.totalSeasons || 1
  );
  const seasonsCompleted = catalogEntry?.seasonsCompleted ?? 0;

  const handleUpdateSeasons = async (newCompletedCount, targetStatus = null) => {
    const clampedCount = Math.max(0, Math.min(totalSeasonsCount, newCompletedCount));
    let finalStatus = targetStatus;

    if (!finalStatus) {
      if (clampedCount >= totalSeasonsCount) {
        finalStatus = 'Completed';
      } else if (clampedCount > 0) {
        finalStatus = catalogEntry?.userStatus || 'Watching';
      } else {
        finalStatus = catalogEntry?.userStatus || 'Want to Watch';
      }
    }

    const nextSeasonNum = clampedCount < totalSeasonsCount ? clampedCount + 1 : totalSeasonsCount;

    if (catalogEntry) {
      if (typeof onUpdateSeasonsCompleted === 'function') {
        await onUpdateSeasonsCompleted(catalogEntry.id, {
          seasonsCompleted: clampedCount,
          userStatus: finalStatus,
          syncEpisodes: syncEpisodesWithSeasons,
          currentSeason: nextSeasonNum,
          totalSeasons: totalSeasonsCount
        });
      } else {
        await onUpdateCatalog(catalogEntry.id, {
          seasonsCompleted: clampedCount,
          userStatus: finalStatus,
          currentSeason: nextSeasonNum,
          totalSeasons: totalSeasonsCount,
          syncEpisodes: syncEpisodesWithSeasons
        });
      }
    } else {
      // Auto-add to catalog directly
      await onSaveCatalog({
        canonicalId: media.id,
        title: media.title,
        mediaType: media.mediaType,
        format: media.format || (media.isMovie ? 'Movie' : 'Series'),
        posterUrl: media.posterUrl,
        backdropUrl: media.backdropUrl,
        releaseYear: media.releaseYear,
        userStatus: finalStatus,
        seasonsCompleted: clampedCount,
        totalSeasons: totalSeasonsCount,
        currentSeason: nextSeasonNum,
        totalEpisodes: media.totalEpisodes,
        syncEpisodes: syncEpisodesWithSeasons
      });
    }

    const toastMsg = clampedCount >= totalSeasonsCount
      ? `Completed all ${totalSeasonsCount} seasons! 🎉`
      : finalStatus === 'Dropped'
      ? `Dropped after Season ${clampedCount}`
      : finalStatus === 'On Hold'
      ? `On Hold after Season ${clampedCount}`
      : finalStatus === 'Want to Watch'
      ? `Completed ${clampedCount} seasons • Want to Watch Season ${nextSeasonNum}`
      : `Completed ${clampedCount} seasons • Watching Season ${nextSeasonNum}`;

    onShowToast?.(toastMsg, 'success');
  };

  // On-demand refresh
  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await onRefreshMedia(media.id);
      onShowToast?.('Live title information refreshed', 'success');
    } catch (e) {
      onShowToast?.('Failed to refresh title info', 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Mirror link handlers
  const handleCopyUrl = async (sourceId, url) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSourceId(sourceId);
      onShowToast?.('Mirror link copied to clipboard!', 'success');
      setTimeout(() => setCopiedSourceId(null), 2500);
    } catch (e) {
      onShowToast?.('Failed to copy link', 'error');
    }
  };

  const handleDeleteSource = async (sourceId) => {
    const updated = sourcesList.filter(s => s.id !== sourceId);
    setSourcesList(updated);
    try {
      await deleteMediaSource(media.id, sourceId);
      onShowToast?.('Mirror link removed', 'info');
    } catch (e) {
      // Handled locally
    }
  };

  const handleAddSource = async (e) => {
    e.preventDefault();
    const trimmedUrl = newSourceForm.url?.trim() || '';
    const safeUrl = getSafeExternalUrl(trimmedUrl);
    if (!trimmedUrl || safeUrl === '#') {
      onShowToast?.('Please enter a valid http:// or https:// mirror link URL', 'error');
      return;
    }
    const newEntry = {
      id: `custom_${Date.now()}`,
      sourceName: newSourceForm.sourceName?.trim() || 'Custom Mirror',
      url: safeUrl,
      type: newSourceForm.type || 'Stream',
      quality: newSourceForm.quality || '1080p WebRip',
      audio: newSourceForm.audio || 'Multi-Audio',
      isSafe: true,
      verified: true
    };
    const updated = [newEntry, ...sourcesList];
    setSourcesList(updated);
    setShowAddSourceModal(false);
    setNewSourceForm({
      sourceName: '',
      url: '',
      type: 'Stream',
      quality: '1080p WebRip',
      audio: media.mediaType === 'Anime' ? 'Japanese (Multi-Sub)' : 'English 5.1'
    });
    try {
      await addMediaSource(media.id, newEntry);
      onShowToast?.('New mirror link added successfully!', 'success');
    } catch (err) {
      onShowToast?.('Added mirror link locally', 'success');
    }
  };

  const filteredSources = sourcesList.filter(s => {
    if (sourceFilter === 'Working') return s.isWorking !== false;
    if (sourceFilter === 'Stream') return s.type === 'Stream' || s.type === 'Both';
    if (sourceFilter === 'Download') return s.type === 'Download' || s.type === 'Both';
    return true;
  });

  // Prioritize active & working mirrors at the top and deduplicate against official streaming providers
  const officialProviderNames = new Set(
    (availableProviders || []).map((p) => (p.name || '').toLowerCase().replace(/[^a-z0-9]/g, ''))
  );

  const sortedSources = [...filteredSources]
    .filter((s) => {
      // Deduplicate: If official streaming platform is active, suppress duplicate mirror block
      const nameNorm = (s.sourceName || s.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return !officialProviderNames.has(nameNorm);
    })
    .sort((a, b) => {
      const aWork = a.isWorking !== false ? 1 : 0;
      const bWork = b.isWorking !== false ? 1 : 0;
      return bWork - aWork;
    });

  const primaryTrailer = media.trailers?.find(t => YOUTUBE_KEY_REGEX.test(t.videoKey)) || media.trailers?.[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 md:p-6 bg-black/85 backdrop-blur-md overflow-y-auto animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl my-auto bg-zinc-950 rounded-none sm:rounded-3xl overflow-hidden border-0 sm:border border-zinc-800 shadow-2xl min-h-screen sm:min-h-0 sm:max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Floating Close Button */}
        <button
          onClick={onClose}
          className="absolute top-3 right-3 sm:top-4 sm:right-4 z-40 p-2 sm:p-2.5 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-700/80 backdrop-blur-md transition-all hover:scale-105 active:scale-95 shadow-lg"
          title="Close (Esc)"
        >
          <X className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>

        {/* Scrollable Container */}
        <div className="overflow-y-auto flex-1">

          {/* Header Banner & Hero Section */}
          <div className="relative w-full h-64 sm:h-84 md:h-96 bg-zinc-950 overflow-hidden">
            <img
              src={media.backdropUrl || media.bannerUrl || media.posterUrl}
              alt={media.title}
              className="w-full h-full object-cover object-center filter brightness-[0.6]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/70 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/90 via-transparent to-zinc-950/40" />

            {/* Poster & Title Layer */}
            <div className="absolute bottom-3 left-3 right-3 sm:bottom-6 sm:left-6 sm:right-6 flex flex-row items-end gap-3 sm:gap-5">

              {/* Poster Thumbnail (Visible on both mobile & desktop) */}
              <div className="w-20 sm:w-32 md:w-44 aspect-[2/3] shrink-0 rounded-xl sm:rounded-2xl overflow-hidden border-2 border-zinc-700 shadow-2xl bg-zinc-900">
                <img
                  src={media.posterUrl}
                  alt={media.title}
                  className="w-full h-full object-cover"
                />
              </div>

              {/* Title & Metadata Strip */}
              <div className="flex-1 space-y-1.5 sm:space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span className="px-2 sm:px-2.5 py-0.5 rounded-md text-[10px] sm:text-xs font-black uppercase tracking-wider bg-red-600 text-white shadow-md">
                    {media.mediaType}
                  </span>

                  {media.rating && (
                    <span className="flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 rounded-md text-[10px] sm:text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      <Star className="w-3 sm:w-3.5 h-3 sm:h-3.5 fill-amber-400 text-amber-400" />
                      {media.rating.toFixed(1)}
                    </span>
                  )}

                  {media.releaseYear && (
                    <span className="px-1.5 sm:px-2.5 py-0.5 rounded-md text-[10px] sm:text-xs font-semibold bg-zinc-900 text-zinc-300 border border-zinc-800">
                      {media.releaseYear}
                    </span>
                  )}

                  <span className={`px-1.5 sm:px-2.5 py-0.5 rounded-md text-[10px] sm:text-xs font-bold border ${isAiring
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800'
                    }`}>
                    {media.status}
                  </span>

                  {timeUntilAiring && isAiring && (
                    <span className="flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 rounded-md text-[10px] sm:text-xs font-bold bg-red-950/80 text-red-300 border border-red-800/60 animate-pulse">
                      <Clock className="w-3 sm:w-3.5 h-3 sm:h-3.5 text-red-400" />
                      Next Ep {timeUntilAiring}
                    </span>
                  )}
                </div>

                <h1 className="text-lg sm:text-3xl md:text-4xl font-black text-white leading-tight line-clamp-2">
                  {media.title}
                </h1>

                {media.originalTitle && media.originalTitle !== media.title && (
                  <p className="text-[11px] sm:text-base text-zinc-400 font-medium truncate">
                    {media.originalTitle}
                  </p>
                )}

                {/* Quick Trailer & Refresh Actions */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {primaryTrailer && (
                    <button
                      onClick={() => onWatchTrailer(primaryTrailer.videoKey, media.title)}
                      className="flex items-center gap-2 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs sm:text-sm shadow-lg shadow-red-950/60 transition-all hover:scale-105 active:scale-95"
                    >
                      <Play className="w-4 h-4 fill-white" />
                      <span>Watch Trailer</span>
                    </button>
                  )}

                  <button
                    onClick={handleRefresh}
                    disabled={isRefreshing}
                    title="Re-synchronize fresh metadata from upstream providers"
                    className="flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs font-medium transition-all"
                  >
                    <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-red-400' : ''}`} />
                    <span>{isRefreshing ? 'Syncing...' : 'Sync Fresh Data'}</span>
                  </button>
                </div>
              </div>

            </div>
          </div>

          {/* Interactive Personal Catalog Control Strip */}
          <div className="px-4 sm:px-6 py-4 bg-zinc-900/90 border-y border-zinc-800/80 flex flex-wrap items-center justify-between gap-4">

            <div className="flex flex-wrap items-center gap-4">
              {/* Watch Status Selector with Not Started option */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-400 font-semibold flex items-center gap-1.5">
                  <BookmarkCheck className={`w-4 h-4 ${catalogEntry ? 'text-emerald-400' : 'text-zinc-500'}`} />
                  Watch Status:
                </span>
                <select
                  value={catalogEntry?.userStatus || 'Not Started'}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  className={`bg-zinc-950 border px-3 py-1.5 rounded-xl text-xs font-bold focus:outline-none cursor-pointer ${catalogEntry
                      ? 'text-emerald-400 border-emerald-500/40'
                      : 'text-zinc-400 border-zinc-700'
                    }`}
                >
                  <option value="Not Started" className="bg-zinc-950 text-zinc-400 font-semibold">
                    Not Started (Unsaved)
                  </option>
                  {USER_WATCH_STATUSES_LIST.map((ws) => (
                    <option key={ws} value={ws} className="bg-zinc-950 text-white font-semibold">
                      {ws}
                    </option>
                  ))}
                </select>
              </div>

              {/* Granular Star Rating (1 to 10) */}
              <div className="flex items-center gap-1">
                <span className="text-xs text-zinc-400 font-semibold mr-1 hidden sm:inline">My Rating:</span>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((starVal) => {
                    const isFilled = (catalogEntry?.userRating || 0) >= starVal;
                    return (
                      <button
                        key={starVal}
                        onClick={() => handleRatingChange(starVal)}
                        title={`Rate ${starVal} / 10`}
                        className="p-1 hover:scale-125 transition-transform"
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${isFilled
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-zinc-600 hover:text-amber-300'
                            }`}
                        />
                      </button>
                    );
                  })}
                </div>
                {catalogEntry?.userRating && (
                  <span className="text-xs font-black text-amber-400 ml-1">
                    {catalogEntry.userRating}/10
                  </span>
                )}
              </div>

              {/* Extra Rewatching Toggle */}
              <button
                onClick={handleToggleRewatching}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${catalogEntry?.isRewatching
                    ? 'bg-purple-600/20 text-purple-300 border-purple-500/50 shadow-sm ring-1 ring-purple-500/30'
                    : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-purple-300 hover:border-purple-500/40'
                  }`}
                title={catalogEntry?.isRewatching ? 'Currently marked as Rewatching. Click to toggle.' : 'Mark as being rewatched (usable alongside Completed or any status)'}
              >
                <RotateCw className={`w-3.5 h-3.5 ${catalogEntry?.isRewatching ? 'text-purple-400' : ''}`} />
                <span>Rewatching</span>
              </button>

              {/* Favorite Heart Toggle */}
              <button
                onClick={handleToggleFavorite}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${catalogEntry?.isFavorite
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-sm'
                    : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-rose-400'
                  }`}
              >
                <Heart className={`w-3.5 h-3.5 ${catalogEntry?.isFavorite ? 'fill-rose-400 text-rose-400' : ''}`} />
                <span>Favorite</span>
              </button>
            </div>

            {/* Remove from Catalog Action */}
            {catalogEntry && onDeleteCatalog && (
              <button
                onClick={() => {
                  if (confirm(`Remove "${media.title}" from your personal catalog?`)) {
                    onDeleteCatalog(catalogEntry.id);
                    onShowToast?.('Removed from catalog', 'info');
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-zinc-400 hover:text-red-400 hover:bg-red-500/10 border border-zinc-800 hover:border-red-500/30 transition-colors"
                title="Remove from Catalog"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}

          </div>

          {/* Season Completion & Granular Status Hub (For Multi-Season Series & Anime) */}
          {shouldShowSeasonHub && (
            <div className="mx-4 sm:mx-6 my-4 p-4 sm:p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
              {/* Hub Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-red-600/15 border border-red-500/30 text-red-400">
                    <Tv className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-2">
                      <span>Season Completion & Progress</span>
                      {seasonsCompleted > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          {seasonsCompleted}/{totalSeasonsCount} Seasons Done
                        </span>
                      )}
                    </h4>
                    <p className="text-[11px] text-zinc-400">
                      Track seasons watched, drop points, or queue upcoming seasons (e.g. S3 completed, waiting for S4)
                    </p>
                  </div>
                </div>

                {/* Stepper Controls */}
                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <button
                    onClick={() => handleUpdateSeasons(seasonsCompleted - 1)}
                    disabled={seasonsCompleted <= 0}
                    className="w-8 h-8 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 disabled:pointer-events-none text-zinc-200 flex items-center justify-center font-bold text-sm transition-all"
                    title="Decrease completed seasons"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>

                  <div className="px-3.5 py-1 rounded-xl bg-zinc-950 border border-zinc-700/80 text-center min-w-[100px]">
                    <span className="text-sm font-black text-white">
                      {seasonsCompleted}
                    </span>
                    <span className="text-xs text-zinc-400 font-semibold"> / {totalSeasonsCount} Sns</span>
                  </div>

                  <button
                    onClick={() => handleUpdateSeasons(seasonsCompleted + 1)}
                    disabled={seasonsCompleted >= totalSeasonsCount}
                    className="w-8 h-8 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 disabled:pointer-events-none text-white flex items-center justify-center font-bold text-sm transition-all shadow-md shadow-red-950/40"
                    title="Increase completed seasons"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Visual Season Pills Selector */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                {Array.from({ length: totalSeasonsCount }, (_, idx) => {
                  const sNum = idx + 1;
                  const isDone = sNum <= seasonsCompleted;
                  const isCurrent = sNum === seasonsCompleted + 1;

                  return (
                    <button
                      key={sNum}
                      onClick={() => handleUpdateSeasons(isDone && sNum === seasonsCompleted ? sNum - 1 : sNum)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 border ${
                        isDone
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 shadow-sm'
                          : isCurrent
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 ring-1 ring-amber-500/20'
                          : 'bg-zinc-950 text-zinc-500 border-zinc-800 hover:text-zinc-300 hover:bg-zinc-900'
                      }`}
                      title={`Click to mark Season ${sNum} as ${isDone ? 'incomplete' : 'completed'}`}
                    >
                      {isDone ? (
                        <Check className="w-3 h-3 text-emerald-400 stroke-[3]" />
                      ) : isCurrent ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                      ) : null}
                      <span>Season {sNum}</span>
                      {isDone ? (
                        <span className="text-[10px] text-emerald-400 font-normal">Done</span>
                      ) : isCurrent ? (
                        <span className="text-[10px] text-amber-400 font-normal">Next</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Contextual Status Presets Based on User Scenarios */}
              <div className="pt-2 border-t border-zinc-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-zinc-400 font-semibold">Status for this progress:</span>

                  {seasonsCompleted < totalSeasonsCount ? (
                    <>
                      {/* Scenario: FROM - Watched 3 seasons, waiting/want to watch Season 4 */}
                      <button
                        onClick={() => handleUpdateSeasons(seasonsCompleted, 'Want to Watch')}
                        className={`px-2.5 py-1 rounded-lg font-bold border transition-all ${
                          catalogEntry?.userStatus === 'Want to Watch'
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-sm'
                            : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-amber-300 hover:border-amber-500/30'
                        }`}
                        title={`I completed ${seasonsCompleted} seasons and want to watch Season ${seasonsCompleted + 1} next`}
                      >
                        ⏳ Want to Watch (Next S{seasonsCompleted + 1})
                      </button>

                      {/* Scenario: Watching Season 4 */}
                      <button
                        onClick={() => handleUpdateSeasons(seasonsCompleted, 'Watching')}
                        className={`px-2.5 py-1 rounded-lg font-bold border transition-all ${
                          catalogEntry?.userStatus === 'Watching'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-sm'
                            : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-emerald-300 hover:border-emerald-500/30'
                        }`}
                        title={`I am currently watching Season ${seasonsCompleted + 1}`}
                      >
                        ▶️ Watching (S{seasonsCompleted + 1})
                      </button>

                      {/* Scenario: Vampire Diaries - Watched 3 seasons and dropped */}
                      <button
                        onClick={() => handleUpdateSeasons(seasonsCompleted, 'Dropped')}
                        className={`px-2.5 py-1 rounded-lg font-bold border transition-all ${
                          catalogEntry?.userStatus === 'Dropped'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-sm'
                            : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-rose-300 hover:border-rose-500/30'
                        }`}
                        title={`I finished Season ${seasonsCompleted} and decided to drop the series`}
                      >
                        🛑 Dropped (after S{seasonsCompleted})
                      </button>

                      {/* Scenario: On Hold after Season X */}
                      <button
                        onClick={() => handleUpdateSeasons(seasonsCompleted, 'On Hold')}
                        className={`px-2.5 py-1 rounded-lg font-bold border transition-all ${
                          catalogEntry?.userStatus === 'On Hold'
                            ? 'bg-blue-500/20 text-blue-300 border-blue-500/50 shadow-sm'
                            : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-blue-300 hover:border-blue-500/30'
                        }`}
                        title={`I finished Season ${seasonsCompleted} and paused on hold`}
                      >
                        ⏸️ On Hold (after S{seasonsCompleted})
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => handleUpdateSeasons(totalSeasonsCount, 'Completed')}
                      className={`px-2.5 py-1 rounded-lg font-bold border transition-all ${
                        catalogEntry?.userStatus === 'Completed'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-sm'
                          : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-emerald-300'
                      }`}
                    >
                      🏆 Completed (All {totalSeasonsCount} Seasons)
                    </button>
                  )}
                </div>

                {/* Auto episode sync checkmark */}
                <label className="flex items-center gap-2 cursor-pointer text-zinc-400 hover:text-zinc-300 select-none">
                  <input
                    type="checkbox"
                    checked={syncEpisodesWithSeasons}
                    onChange={(e) => setSyncEpisodesWithSeasons(e.target.checked)}
                    className="rounded bg-zinc-950 border-zinc-700 text-red-600 focus:ring-0 cursor-pointer"
                  />
                  <span className="text-[11px]">Auto-sync episode checkmarks</span>
                </label>
              </div>
            </div>
          )}

          {/* Franchise Seasons Chronology Navigator & Official Streaming Banner */}
          <MediaFranchiseAndWatchBanner
            hasFranchiseSeasons={hasFranchiseSeasons}
            franchisePrequels={franchisePrequels}
            franchiseSequels={franchiseSequels}
            mediaTitle={media.title}
            onSelectRelated={onSelectRelated}
            availableProviders={availableProviders}
            selectedRegion={selectedRegion}
            onRegionChange={setSelectedRegion}
          />

          {/* Navigation Tabs Strip with + Add Mirror Link */}
          <div className="px-3 sm:px-6 pt-3 border-b border-zinc-800 flex items-center justify-between gap-3 overflow-x-auto scrollbar-none w-full min-w-0">
            <div className="flex items-center gap-4 sm:gap-6">
              <button
                onClick={() => setActiveTab('sources')}
                className={`pb-3 text-xs sm:text-sm font-extrabold tracking-wide uppercase transition-all whitespace-nowrap border-b-2 ${activeTab === 'sources'
                    ? 'text-red-500 border-red-500'
                    : 'text-zinc-400 border-transparent hover:text-zinc-200'
                  }`}
              >
                Streaming & Download Mirrors ({sortedSources.length})
              </button>

              <button
                onClick={() => setActiveTab('episodes')}
                className={`pb-3 text-xs sm:text-sm font-extrabold tracking-wide uppercase transition-all whitespace-nowrap border-b-2 ${activeTab === 'episodes'
                    ? 'text-red-500 border-red-500'
                    : 'text-zinc-400 border-transparent hover:text-zinc-200'
                  }`}
              >
                {isEpisodic ? (!isStandaloneSeason && (media.seasons?.length > 1 || totalSeasonsCount > 1) ? `Season & Episode Guide (${media.seasons?.length || totalSeasonsCount})` : 'Episode Guide') : 'Episodes'}
              </button>

              <button
                onClick={() => setActiveTab('overview')}
                className={`pb-3 text-xs sm:text-sm font-bold transition-all whitespace-nowrap border-b-2 ${activeTab === 'overview'
                    ? 'text-white border-red-500'
                    : 'text-zinc-400 border-transparent hover:text-zinc-200'
                  }`}
              >
                Overview & Cast
              </button>

              {/* Suppress duplicate Where to Watch tab if official providers are already shown in banner above */}
              {availableProviders.length === 0 && (
                <button
                  onClick={() => setActiveTab('watch')}
                  className={`pb-3 text-xs sm:text-sm font-bold transition-all whitespace-nowrap border-b-2 ${activeTab === 'watch'
                      ? 'text-white border-red-500'
                      : 'text-zinc-400 border-transparent hover:text-zinc-200'
                    }`}
                >
                  Where to Watch (0)
                </button>
              )}

              <button
                onClick={() => setActiveTab('trailers')}
                className={`pb-3 text-xs sm:text-sm font-bold transition-all whitespace-nowrap border-b-2 ${activeTab === 'trailers'
                    ? 'text-white border-red-500'
                    : 'text-zinc-400 border-transparent hover:text-zinc-200'
                  }`}
              >
                Trailers ({media.trailers?.length || 0})
              </button>
            </div>

            {/* + Add Mirror Link Button */}
            <button
              onClick={() => setShowAddSourceModal(true)}
              className="shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold text-red-400 hover:text-red-300 border border-red-900/60 bg-red-950/20 hover:bg-red-900/30 transition-all hover:scale-105 active:scale-95"
            >
              <Plus className="w-3.5 h-3.5 text-red-500" />
              <span>Add Mirror Link</span>
            </button>
          </div>

          {/* Tab Content Body */}
          <div className="p-4 sm:p-6 md:p-8 space-y-6">

            {/* TAB 0: STREAMING & DOWNLOAD MIRRORS */}
            {activeTab === 'sources' && (
              <MediaSourcesTab
                media={media}
                peachifyEpisode={peachifyEpisode}
                setPeachifyEpisode={setPeachifyEpisode}
                onEpisodeCompleted={(sNum, eNum) => handleEpisodeToggleFrictionless(sNum, eNum, true)}
                sourcesList={sourcesList}
                sortedSources={sortedSources}
                sourceFilter={sourceFilter}
                setSourceFilter={setSourceFilter}
                isCheckingDomains={isCheckingDomains}
                onLiveCheckDomains={handleLiveCheckDomains}
                onDeleteSource={handleDeleteSource}
                onCopyUrl={handleCopyUrl}
                copiedSourceId={copiedSourceId}
                getSafeExternalUrl={getSafeExternalUrl}
              />
            )}

            {/* TAB 1: OVERVIEW */}
            {activeTab === 'overview' && (
              <MediaOverviewTab
                media={media}
                catalogEntry={catalogEntry}
                onSelectCharacter={onSelectCharacter}
                onSelectRelated={onSelectRelated}
                onClose={onClose}
                showNotesEditor={showNotesEditor}
                setShowNotesEditor={setShowNotesEditor}
                notesInput={notesInput}
                setNotesInput={setNotesInput}
                onSaveNotes={handleSaveNotes}
              />
            )}

            {/* TAB 2: SEASONS & EPISODES */}
            {activeTab === 'episodes' && (
              <EpisodeGuide
                media={media}
                mirrorRegistry={mirrorRegistry}
                seasons={media.seasons || []}
                watchedEpisodes={catalogEntry?.watchedEpisodes || []}
                seasonsCompleted={seasonsCompleted}
                onSetSeasonsCompleted={handleUpdateSeasons}
                onToggleWatched={handleEpisodeToggleFrictionless}
                onBatchSeasonWatched={(sNum, count, watched) => {
                  if (catalogEntry) {
                    onBatchSeason(catalogEntry.id, { seasonNumber: sNum, episodeCount: count, isWatched: watched });
                  } else {
                    handleEpisodeToggleFrictionless(sNum, count, watched);
                  }
                }}
                isCatalogItem={Boolean(catalogEntry)}
                relatedMedia={media.relatedMedia || []}
                onSelectRelated={onSelectRelated}
                onStreamEpisodeInPeachify={(sNum, eNum) => {
                  setPeachifyEpisode({ season: sNum, episode: eNum });
                  setActiveTab('sources');
                }}
              />
            )}

            {/* TAB 3: WHERE TO WATCH (OFFICIAL STREAMING AVAILABILITY) */}
            {activeTab === 'watch' && (
              <MediaWatchTab
                selectedRegion={selectedRegion}
                onRegionChange={setSelectedRegion}
                availableProviders={availableProviders}
                flatrateProviders={flatrateProviders}
                rentProviders={rentProviders}
                buyProviders={buyProviders}
              />
            )}

            {/* TAB 4: TRAILERS */}
            {activeTab === 'trailers' && (
              <MediaTrailersTab trailers={media.trailers} />
            )}

          </div>

        </div>

        {/* Add Mirror Link Modal Dialog */}
        {showAddSourceModal && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
            <div className="relative w-full max-w-md bg-zinc-950 rounded-2xl border border-zinc-800 shadow-2xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Plus className="w-4 h-4 text-red-500" />
                  Add Streaming or Download Mirror
                </h3>
                <button
                  onClick={() => setShowAddSourceModal(false)}
                  className="text-zinc-500 hover:text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleAddSource} className="space-y-3.5 text-xs">
                <div>
                  <label className="block text-zinc-400 font-semibold mb-1">Source Name</label>
                  <input
                    type="text"
                    required
                    value={newSourceForm.sourceName}
                    onChange={(e) => setNewSourceForm({ ...newSourceForm, sourceName: e.target.value })}
                    placeholder="e.g. SubsPlease 1080p, HiAnime, 7Reels"
                    className="w-full p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <label className="block text-zinc-400 font-semibold mb-1">Mirror URL</label>
                  <input
                    type="url"
                    required
                    value={newSourceForm.url}
                    onChange={(e) => setNewSourceForm({ ...newSourceForm, url: e.target.value })}
                    placeholder="https://..."
                    className="w-full p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-red-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-zinc-400 font-semibold mb-1">Link Type</label>
                    <select
                      value={newSourceForm.type}
                      onChange={(e) => setNewSourceForm({ ...newSourceForm, type: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-100 focus:outline-none focus:border-red-500 cursor-pointer"
                    >
                      <option value="Stream">Stream (Watch Online)</option>
                      <option value="Download">Download (Direct DL)</option>
                      <option value="Both">Both</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-zinc-400 font-semibold mb-1">Quality</label>
                    <select
                      value={newSourceForm.quality}
                      onChange={(e) => setNewSourceForm({ ...newSourceForm, quality: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-100 focus:outline-none focus:border-red-500 cursor-pointer"
                    >
                      <option value="1080p HD">1080p HD</option>
                      <option value="1080p WebRip">1080p WebRip</option>
                      <option value="4K UHD">4K UHD</option>
                      <option value="720p HD">720p HD</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-zinc-400 font-semibold mb-1">Audio / Subtitle</label>
                  <input
                    type="text"
                    value={newSourceForm.audio}
                    onChange={(e) => setNewSourceForm({ ...newSourceForm, audio: e.target.value })}
                    placeholder="e.g. Japanese (Multi-Sub), Dual Audio, English 5.1"
                    className="w-full p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-red-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowAddSourceModal(false)}
                    className="px-4 py-2 rounded-xl text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl font-bold bg-red-600 hover:bg-red-500 text-white shadow-md shadow-red-950/50"
                  >
                    Add Mirror Link
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
