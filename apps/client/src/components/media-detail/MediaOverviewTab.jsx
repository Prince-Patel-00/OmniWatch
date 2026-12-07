import React from 'react';
import { User, ChevronRight, Sparkles } from 'lucide-react';

export default function MediaOverviewTab({
  media,
  catalogEntry,
  onSelectCharacter,
  onSelectRelated,
  onClose,
  showNotesEditor,
  setShowNotesEditor,
  notesInput,
  setNotesInput,
  onSaveNotes
}) {
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-6">
          <div className="flex flex-wrap gap-2">
            {media.genres?.map((g) => (
              <span
                key={g}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-zinc-900 text-zinc-300 border border-zinc-800"
              >
                {g}
              </span>
            ))}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-zinc-400">
              Synopsis
            </h3>
            <p className="text-xs sm:text-sm md:text-base text-zinc-200 leading-relaxed">
              {media.synopsis || 'No synopsis provided for this title.'}
            </p>
          </div>

          {media.cast && media.cast.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
                  <User className="w-4 h-4 text-red-400" />
                  <span>Top Cast & Characters</span>
                </h3>
                <span className="text-[11px] text-zinc-500 font-medium">Click actor or character to explore titles</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {media.cast.slice(0, 9).map((c, i) => {
                  const isLead = c.role === 'MAIN';
                  const charName = c.character || c.actor;
                  const filterTarget = c.actor || c.character || charName;
                  return (
                    <div
                      key={i}
                      onClick={() => {
                        if (onSelectCharacter && filterTarget) {
                          onSelectCharacter(filterTarget);
                          onClose();
                        }
                      }}
                      title={filterTarget ? `Click to filter all titles starring "${filterTarget}"` : ''}
                      className={`group flex items-center gap-3 p-2.5 rounded-xl border transition-all ${
                        onSelectCharacter && filterTarget
                          ? 'bg-zinc-900/70 hover:bg-zinc-800/90 border-zinc-800/80 hover:border-red-500/50 cursor-pointer shadow-sm hover:shadow-red-950/20 hover:scale-[1.02]'
                          : 'bg-zinc-900/60 border-zinc-800/80'
                      }`}
                    >
                      {c.characterImage || c.actorImage ? (
                        <img
                          src={c.characterImage || c.actorImage}
                          alt={charName}
                          className="w-11 h-11 rounded-lg object-cover bg-zinc-800 shrink-0 ring-1 ring-zinc-700/60 group-hover:ring-red-500/40 transition-all"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-zinc-800 flex items-center justify-center font-bold text-zinc-400 text-xs shrink-0">
                          {(charName || '?').charAt(0)}
                        </div>
                      )}
                      <div className="overflow-hidden flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 justify-between">
                          <p className="text-xs font-bold text-white truncate group-hover:text-red-300 transition-colors">
                            {charName}
                          </p>
                          {isLead && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-red-950/80 text-red-300 border border-red-800/60 shrink-0">
                              Lead
                            </span>
                          )}
                        </div>
                        {c.actor && c.character && (
                          <p className="text-[10px] text-zinc-400 truncate mt-0.5">
                            {c.actor}
                          </p>
                        )}
                        {onSelectCharacter && filterTarget && (
                          <span className="text-[9.5px] font-semibold text-red-400/90 group-hover:text-red-400 flex items-center gap-0.5 mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <span>Find titles</span>
                            <ChevronRight className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 space-y-3 text-xs">
            <h3 className="font-bold text-zinc-300 uppercase tracking-wider text-[11px]">
              Title Information
            </h3>

            {media.studios && media.studios.length > 0 && (
              <div>
                <span className="text-zinc-500">Studios / Network:</span>
                <p className="font-semibold text-zinc-200 mt-0.5">
                  {media.studios.join(', ')}
                </p>
              </div>
            )}

            {media.countryOfOrigin && (
              <div>
                <span className="text-zinc-500">Country of Origin:</span>
                <p className="font-semibold text-zinc-200 mt-0.5">
                  {media.countryOfOrigin}
                </p>
              </div>
            )}

            {media.runtimeMinutes && (
              <div>
                <span className="text-zinc-500">Runtime:</span>
                <p className="font-semibold text-zinc-200 mt-0.5">
                  ~{media.runtimeMinutes} min
                </p>
              </div>
            )}

            {media.totalEpisodes && (
              <div>
                <span className="text-zinc-500">Total Episodes:</span>
                <p className="font-semibold text-zinc-200 mt-0.5">
                  {media.totalEpisodes} episodes
                </p>
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-300 uppercase tracking-wider">
                Personal Notes
              </span>
              {catalogEntry && !showNotesEditor && (
                <button
                  onClick={() => setShowNotesEditor(true)}
                  className="text-[11px] text-red-400 hover:text-red-300 font-semibold"
                >
                  {catalogEntry.notes ? 'Edit' : '+ Add Note'}
                </button>
              )}
            </div>

            {showNotesEditor ? (
              <div className="space-y-2">
                <textarea
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Add private review, favorite arcs, or thoughts..."
                  className="w-full p-2.5 text-xs rounded-xl bg-zinc-950 border border-zinc-700 text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-red-500 resize-none h-24"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    onClick={() => setShowNotesEditor(false)}
                    className="px-2.5 py-1 text-xs text-zinc-400 hover:text-zinc-200"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={onSaveNotes}
                    className="px-3 py-1 text-xs font-bold rounded-lg bg-red-600 hover:bg-red-500 text-white"
                  >
                    Save Note
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-zinc-400 italic">
                {catalogEntry?.notes || (
                  catalogEntry
                    ? 'No private notes added yet.'
                    : 'Add to catalog to save personal notes.'
                )}
              </p>
            )}
          </div>
        </div>
      </div>

      {media.relatedMedia && media.relatedMedia.length > 0 && (
        <div className="pt-6 border-t border-zinc-800/80 space-y-3">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-red-500" />
            <span>Related & Recommended Titles</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {media.relatedMedia.map((rel) => (
              <div
                key={rel.id}
                onClick={() => onSelectRelated && onSelectRelated(rel)}
                className="group/rel p-2 rounded-xl bg-zinc-900/60 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 cursor-pointer transition-all space-y-1.5"
              >
                <div className="aspect-[2/3] rounded-lg overflow-hidden bg-zinc-950">
                  {rel.posterUrl ? (
                    <img
                      src={rel.posterUrl}
                      alt={rel.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover/rel:scale-105 transition-transform"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-zinc-600 font-bold">
                      No Art
                    </div>
                  )}
                </div>
                <div>
                  <h5 className="text-[11px] font-bold text-white group-hover/rel:text-red-400 line-clamp-1">
                    {rel.title}
                  </h5>
                  <span className="text-[10px] text-zinc-500">
                    {rel.relationType || rel.mediaType}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
