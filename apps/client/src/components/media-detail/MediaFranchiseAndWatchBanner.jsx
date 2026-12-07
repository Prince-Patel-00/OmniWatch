import React from 'react';
import { Sparkles, Radio, Globe } from 'lucide-react';
import { POPULAR_REGIONS } from '@omniwatch/shared';

export default function MediaFranchiseAndWatchBanner({
  hasFranchiseSeasons,
  franchisePrequels,
  franchiseSequels,
  mediaTitle,
  onSelectRelated,
  availableProviders,
  selectedRegion,
  onRegionChange
}) {
  return (
    <>
      {hasFranchiseSeasons && (
        <div className="px-4 sm:px-6 py-2.5 bg-zinc-950/90 border-b border-zinc-800 flex items-center justify-between gap-3 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-2 shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-red-500 animate-pulse" />
            <span className="text-xs font-black text-red-400 uppercase tracking-wider">
              Franchise Timeline:
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {franchisePrequels.map((p) => (
              <button
                key={p.id}
                onClick={() => onSelectRelated && onSelectRelated(p)}
                className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-red-500/50 text-xs font-semibold text-zinc-300 hover:text-white transition-all shrink-0"
                title={`Switch to prequel installment: ${p.title}`}
              >
                <span className="text-[9px] px-1 py-0.2 rounded bg-zinc-800 text-zinc-400 font-bold uppercase">Prequel</span>
                <span className="max-w-[120px] truncate">{p.title}</span>
              </button>
            ))}
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-red-600 text-white text-xs font-black shrink-0 shadow-sm">
              <span className="text-[9px] px-1 py-0.2 rounded bg-black/30 text-white font-bold uppercase">Current</span>
              <span className="max-w-[130px] truncate">{mediaTitle}</span>
            </div>
            {franchiseSequels.map((s) => (
              <button
                key={s.id}
                onClick={() => onSelectRelated && onSelectRelated(s)}
                className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-emerald-500/50 text-xs font-semibold text-zinc-300 hover:text-white transition-all shrink-0"
                title={`Switch to next season: ${s.title}`}
              >
                <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-950 text-emerald-400 border border-emerald-500/30 font-bold uppercase">Next Season</span>
                <span className="max-w-[120px] truncate">{s.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {availableProviders.length > 0 && (
        <div className="px-4 sm:px-6 pt-3 pb-2 bg-zinc-950/70 border-b border-zinc-800/80">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-xs font-black text-red-500 uppercase tracking-wider">
              <Radio className="w-3.5 h-3.5 animate-pulse text-red-500" />
              <span>Official Streaming Availability</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-zinc-400" />
              <select
                value={selectedRegion}
                onChange={(e) => onRegionChange(e.target.value)}
                className="bg-zinc-900 border border-zinc-800 text-zinc-300 text-[11px] font-bold rounded-lg px-2 py-0.5 outline-none focus:border-red-500 cursor-pointer"
              >
                {POPULAR_REGIONS.map((r) => (
                  <option key={r.code} value={r.code} className="bg-zinc-950 text-white">
                    {r.label} ({r.code})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center gap-3 overflow-x-auto pb-1 scrollbar-none">
            {availableProviders.map((wp, idx) => (
              <a
                key={idx}
                href={wp.webUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 transition-all shrink-0 group shadow-sm"
              >
                {wp.logoUrl ? (
                  <img src={wp.logoUrl} alt={wp.name} className="w-5 h-5 rounded-md object-contain bg-zinc-950 p-0.5 border border-zinc-800" />
                ) : (
                  <div className="w-5 h-5 rounded-md bg-zinc-800 flex items-center justify-center font-bold text-xs text-white">
                    {wp.name.charAt(0)}
                  </div>
                )}
                <div>
                  <p className="text-xs font-bold text-white group-hover:text-red-400 transition-colors">
                    {wp.name}
                  </p>
                  <span className="text-[10px] text-zinc-400">
                    {wp.type || wp.region || 'Stream'}
                  </span>
                </div>
              </a>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
