import React from 'react';
import { formatVersionBadge } from '../game/devStudioMath';
import type { DevVersionState } from '../game/devStudioTypes';

interface DevChangelogModalProps {
  versionState: DevVersionState;
  onClose: () => void;
}

export const DevChangelogModal: React.FC<DevChangelogModalProps> = ({
  versionState,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Game Version & Update News"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/88"
    >
      <div className="w-full max-w-xl max-h-[82dvh] flex flex-col bg-stone-900 border border-stone-700 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-stone-800 bg-stone-950">
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 text-xs font-mono-num font-bold bg-amber-400 text-stone-950 rounded">
              {formatVersionBadge(versionState.currentVersion)}
            </span>
            <h2 className="font-display text-base sm:text-lg font-bold text-stone-100">
              Patch Notes &amp; News
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 text-xs font-semibold text-stone-200 bg-stone-800 hover:bg-stone-700 border border-stone-700 rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {versionState.releases.map((rel) => (
            <div
              key={rel.id}
              className="bg-stone-950/80 border border-stone-800 rounded-xl p-3.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 text-[11px] font-mono-num font-bold rounded ${
                      rel.bumpType === 'major'
                        ? 'bg-amber-400 text-stone-950'
                        : rel.bumpType === 'minor'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-stone-800 text-stone-200 border border-stone-700'
                    }`}
                  >
                    {formatVersionBadge(rel.version)}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider font-bold text-stone-400">
                    {rel.bumpType === 'major'
                      ? 'Major Update'
                      : rel.bumpType === 'minor'
                      ? 'QoL / Patch'
                      : 'Initial Release'}
                  </span>
                </div>
                <span className="text-[10px] font-mono-num text-stone-500">
                  {new Date(rel.publishedAt).toLocaleDateString()} · @{rel.author}
                </span>
              </div>

              <h3 className="text-sm font-bold text-stone-100">{rel.title}</h3>
              <ul className="space-y-1 text-xs text-stone-300 list-disc pl-4">
                {rel.notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
