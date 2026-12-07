import React from 'react';
import { Play, Download, ExternalLink, Copy, Check, Globe, Sparkles, Trash2, RotateCw } from 'lucide-react';
import PeachifyPlayer from '../PeachifyPlayer.jsx';

export default function MediaSourcesTab({
  media,
  peachifyEpisode,
  setPeachifyEpisode,
  onEpisodeCompleted,
  sourcesList,
  sortedSources,
  sourceFilter,
  setSourceFilter,
  isCheckingDomains,
  onLiveCheckDomains,
  onDeleteSource,
  onCopyUrl,
  copiedSourceId,
  getSafeExternalUrl
}) {
  return (
    <div className="space-y-6 animate-fade-in">
      <PeachifyPlayer
        media={media}
        activeSeason={peachifyEpisode.season}
        activeEpisode={peachifyEpisode.episode}
        onSeasonChange={(s) => setPeachifyEpisode((prev) => ({ ...prev, season: s, episode: 1 }))}
        onEpisodeChange={(e) => setPeachifyEpisode((prev) => ({ ...prev, episode: e }))}
        onEpisodeCompleted={onEpisodeCompleted}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'All', label: `All Verified Mirrors (${sourcesList.length})` },
            { key: 'Stream', label: `Watch Online (${sourcesList.filter(s => s.type === 'Stream' || s.type === 'Both').length})` },
            { key: 'Download', label: `Direct Download (${sourcesList.filter(s => s.type === 'Download' || s.type === 'Both').length})` }
          ].map(({ key: f, label }) => {
            const isSel = sourceFilter === f;
            return (
              <button
                key={f}
                onClick={() => setSourceFilter(f)}
                className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${isSel
                    ? 'bg-zinc-800 text-white shadow-sm ring-1 ring-zinc-600'
                    : 'bg-zinc-950 hover:bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
                  }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <button
          onClick={onLiveCheckDomains}
          disabled={isCheckingDomains}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold text-amber-300 hover:text-amber-200 border border-amber-800/60 bg-amber-950/30 hover:bg-amber-900/40 transition-all hover:scale-105 active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-sm"
          title="Live ping all mirror domains and auto-migrate down domains"
        >
          <RotateCw className={`w-3.5 h-3.5 ${isCheckingDomains ? 'animate-spin text-amber-400' : 'text-amber-400'}`} />
          <span>{isCheckingDomains ? 'Verifying Domains...' : '⚡ Live Check Domains'}</span>
        </button>
      </div>

      {sortedSources.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedSources.map((source) => {
            const hostDomain = source.domain || (() => {
              try { return new URL(source.url).hostname; } catch (e) { return ''; }
            })();

            return (
              <div
                key={source.id}
                className={`rounded-2xl p-4 sm:p-5 border transition-all flex flex-col justify-between gap-3 shadow-lg group/card ${
                  source.isWorking !== false
                    ? 'bg-zinc-900/80 border-zinc-800/80 hover:border-zinc-700/80'
                    : 'bg-zinc-950/90 border-rose-950/40 opacity-80 hover:opacity-100'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm sm:text-base font-bold text-white group-hover/card:text-red-400 transition-colors">
                        {source.sourceName}
                      </h4>

                      {source.isWorking !== false ? (
                        <span className="flex items-center gap-1.5 text-[10.5px] font-bold text-emerald-400 bg-emerald-950/70 border border-emerald-500/40 px-2.5 py-0.5 rounded-full shadow-sm">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span>Working</span>
                        </span>
                      ) : (
                        <span
                          className="flex items-center gap-1.5 text-[10.5px] font-bold text-rose-400 bg-rose-950/70 border border-rose-500/40 px-2.5 py-0.5 rounded-full shadow-sm"
                          title={source.statusNote || 'Domain reported offline or blocked'}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          <span>{source.status === 'Region Blocked' ? 'VPN Needed' : 'Not Working / Down'}</span>
                        </span>
                      )}

                      {hostDomain && (
                        <span className="flex items-center gap-1 text-[11px] font-mono text-zinc-300 bg-zinc-950 border border-zinc-800 px-2 py-0.5 rounded-md">
                          <Globe className="w-3 h-3 text-zinc-400" />
                          <span>{hostDomain}</span>
                        </span>
                      )}

                      {source.latencyMs > 0 && (
                        <span className="flex items-center gap-1 text-[10.5px] font-bold text-amber-300 bg-amber-950/50 border border-amber-800/40 px-2 py-0.5 rounded-full">
                          <Sparkles className="w-3 h-3 text-amber-400" />
                          <span>{source.latencyMs}ms</span>
                        </span>
                      )}
                    </div>

                    <button
                      onClick={() => onDeleteSource(source.id)}
                      className="text-zinc-500 hover:text-red-400 p-1 rounded-lg hover:bg-zinc-800 transition-colors"
                      title="Delete Mirror"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {source.statusNote && (
                    <p className={`text-[11px] mt-1 ${source.isWorking !== false ? 'text-zinc-400' : 'text-rose-400/80'} italic`}>
                      {source.statusNote}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="bg-amber-400 text-zinc-950 font-black px-2.5 py-0.5 rounded-md text-xs">
                    {source.quality || '1080p HD'}
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-md text-xs font-bold ${
                    source.type === 'Download'
                      ? 'bg-blue-950/80 text-blue-300 border border-blue-800/60'
                      : source.type === 'Both'
                      ? 'bg-purple-950/80 text-purple-300 border border-purple-800/60'
                      : 'bg-emerald-950/80 text-emerald-300 border border-emerald-800/60'
                  }`}>
                    {source.type || 'Stream'}
                  </span>
                  <span className="bg-zinc-950 border border-zinc-800 text-zinc-300 px-2.5 py-0.5 rounded-md text-xs">
                    {source.audio || 'Multi-Audio'}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1 w-full">
                  <a
                    href={getSafeExternalUrl(source.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`font-bold py-2 sm:py-2.5 px-3 sm:px-5 rounded-xl flex-1 flex items-center justify-center gap-1.5 sm:gap-2 shadow-md hover:scale-[1.01] active:scale-[0.99] transition-all text-xs sm:text-sm min-w-0 ${
                      source.isWorking !== false
                        ? 'bg-red-600 hover:bg-red-500 text-white shadow-red-950/50'
                        : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
                    }`}
                    title={source.isWorking === false ? (source.statusNote || 'Domain reported offline or blocked') : 'Open Mirror'}
                  >
                    {source.type === 'Download' ? (
                      <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    ) : (
                      <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
                    )}
                    <span className="truncate">{source.type === 'Download' ? 'Download' : 'Stream Now'}</span>
                    <ExternalLink className="w-3 h-3 ml-0.5 shrink-0" />
                  </a>

                  <button
                    onClick={() => onCopyUrl(source.id, source.url)}
                    className="bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white font-semibold py-2 sm:py-2.5 px-3 sm:px-4 rounded-xl flex items-center gap-1.5 transition-all text-xs shrink-0"
                    title="Copy Direct Link URL"
                  >
                    {copiedSourceId === source.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400 font-bold hidden xs:inline">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span className="hidden xs:inline">Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-8 text-center rounded-2xl bg-zinc-900/40 border border-zinc-800 text-zinc-400 text-xs">
          No mirror links match the selected filter. Click "+ Add Mirror Link" to add your own.
        </div>
      )}
    </div>
  );
}
