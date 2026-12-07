import React from 'react';
import { Globe, Sparkles, ExternalLink } from 'lucide-react';
import { POPULAR_REGIONS } from '@omniwatch/shared';

const YOUTUBE_KEY_REGEX = /^[a-zA-Z0-9_-]{6,15}$/;

export function MediaWatchTab({
  selectedRegion,
  onRegionChange,
  availableProviders,
  flatrateProviders,
  rentProviders,
  buyProviders
}) {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-red-500" />
          <span className="text-xs font-bold text-zinc-300">
            Official Streaming Availability for:
          </span>
        </div>
        <select
          value={selectedRegion}
          onChange={(e) => onRegionChange(e.target.value)}
          className="bg-zinc-950 border border-zinc-700 text-zinc-200 text-xs font-bold rounded-xl px-3 py-1.5 focus:outline-none focus:border-red-500 cursor-pointer"
        >
          {POPULAR_REGIONS.map((r) => (
            <option key={r.code} value={r.code} className="bg-zinc-950 text-white">
              {r.label} ({r.code})
            </option>
          ))}
        </select>
      </div>

      {availableProviders.length > 0 ? (
        <div className="space-y-6">
          {flatrateProviders.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Subscription Streaming Platforms
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {flatrateProviders.map((wp, idx) => (
                  <a
                    key={idx}
                    href={wp.webUrl || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900/70 hover:bg-zinc-800/80 border border-zinc-800 hover:border-zinc-700 transition-all group shadow-sm"
                  >
                    <div className="flex items-center gap-3">
                      {wp.logoUrl ? (
                        <img
                          src={wp.logoUrl}
                          alt={wp.name}
                          className="w-8 h-8 rounded-lg object-contain bg-zinc-950 p-1 border border-zinc-800"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center font-bold text-xs text-white">
                          {wp.name.charAt(0)}
                        </div>
                      )}
                      <div>
                        <h5 className="text-xs font-bold text-white group-hover:text-red-400 transition-colors">
                          {wp.name}
                        </h5>
                        <span className="text-[10px] text-zinc-400 font-medium">
                          Stream Now
                        </span>
                      </div>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition-colors" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {(rentProviders.length > 0 || buyProviders.length > 0) && (
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                Digital Rental / Purchase
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {[...rentProviders, ...buyProviders].map((wp, idx) => (
                  <a
                    key={idx}
                    href={wp.webUrl || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/50 hover:bg-zinc-800 border border-zinc-800 transition-all group text-xs font-semibold text-zinc-300"
                  >
                    <div className="flex items-center gap-2.5">
                      {wp.logoUrl && (
                        <img
                          src={wp.logoUrl}
                          alt={wp.name}
                          className="w-6 h-6 rounded object-contain bg-zinc-950 p-0.5"
                        />
                      )}
                      <span>{wp.name} ({wp.type})</span>
                    </div>
                    <ExternalLink className="w-3 h-3 text-zinc-500" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="p-8 rounded-2xl bg-zinc-950/70 border border-zinc-800 text-center space-y-2 text-zinc-400">
          <p className="text-sm font-semibold">
            No official streaming availability verified for {selectedRegion} yet.
          </p>
          <p className="text-xs text-zinc-500">
            Try selecting "United States" or syncing with a TMDB API key in settings for global JustWatch coverage.
          </p>
        </div>
      )}
    </div>
  );
}

export function MediaTrailersTab({ trailers }) {
  return (
    <div className="space-y-4">
      {trailers && trailers.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {trailers
            .filter(tr => YOUTUBE_KEY_REGEX.test(tr.videoKey))
            .map((tr, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3"
              >
                <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-zinc-800">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${tr.videoKey}`}
                    title={tr.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white truncate max-w-xs">
                    {tr.title}
                  </span>
                  <a
                    href={`https://www.youtube.com/watch?v=${tr.videoKey}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 font-semibold"
                  >
                    <span>YouTube</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
        </div>
      ) : (
        <div className="p-8 rounded-2xl bg-zinc-950 border border-zinc-800 text-center text-zinc-400 text-sm">
          No official video trailers attached to this title yet.
        </div>
      )}
    </div>
  );
}
