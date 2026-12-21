import React, { useEffect } from 'react';
import { CheckCircle2, Coins, Lightbulb, X } from 'lucide-react';
import { normalizeDevTutorialConfig } from '../game/devStudioMath';
import type { DevTutorialConfig } from '../game/devStudioTypes';

interface TutorialModalProps {
  tutorial?: DevTutorialConfig | null;
  cashBalance: number;
  rankName?: string;
  onClose: () => void;
}

export const TutorialModal: React.FC<TutorialModalProps> = ({
  tutorial,
  cashBalance,
  rankName,
  onClose,
}) => {
  const content = normalizeDevTutorialConfig(tutorial);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      data-testid="tutorial-modal"
      role="dialog"
      aria-modal="true"
      aria-label={content.title}
      className="fixed inset-0 z-40 w-screen h-[100dvh] flex items-center justify-center p-3 sm:p-6 bg-[#04090d]/88 backdrop-blur-md"
    >
      <div className="w-full max-w-4xl max-h-full flex flex-col bg-[#071118]/96 border border-slate-200/15 rounded-2xl shadow-2xl overflow-hidden text-slate-100">
        {/* Pinned Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-200/12 bg-[#060f15]/95">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/16 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
              <Coins className="w-5 h-5" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-50 leading-tight truncate">
                {content.title}
              </h2>
              {content.subtitle && (
                <p className="text-xs text-slate-400 leading-snug mt-0.5 line-clamp-2">
                  {content.subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            data-testid="tutorial-modal-close"
            onClick={onClose}
            aria-label="Close tutorial"
            className="w-9 h-9 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
          {/* Player Balance Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#0a1a22]/85 border border-emerald-400/25">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="font-semibold text-slate-400">Your Cash Balance</span>
              <span className="font-mono tabular-nums text-sm font-bold text-emerald-300">
                ₱{cashBalance.toLocaleString()}
              </span>
            </div>
            {rankName && (
              <div className="text-xs text-slate-300">
                <span className="text-slate-400">Current Rank: </span>
                <span className="font-semibold text-teal-300">{rankName}</span>
              </div>
            )}
          </div>

          {/* Guide Sections */}
          {content.sections.length === 0 ? (
            <div className="rounded-xl border border-slate-200/12 bg-slate-950/50 p-8 text-center text-sm text-slate-400">
              No guide entries have been published yet. Check back soon!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {content.sections.map((section, idx) => (
                <article
                  key={section.id || `section-${idx}`}
                  data-testid={`tutorial-section-${idx}`}
                  className="flex flex-col gap-2.5 p-4 rounded-xl bg-[#0a151e]/85 border border-slate-200/12 hover:border-emerald-400/35 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-slate-50 leading-tight">
                      {section.title}
                    </h3>
                    {section.rewardLabel && (
                      <span className="text-[11px] font-semibold text-emerald-300 shrink-0 whitespace-nowrap bg-emerald-500/12 border border-emerald-400/30 rounded-md px-2 py-0.5">
                        {section.rewardLabel}
                      </span>
                    )}
                  </div>

                  {section.summary && (
                    <p className="text-xs text-slate-300/95 leading-relaxed">
                      {section.summary}
                    </p>
                  )}

                  {section.tips.length > 0 && (
                    <ul className="space-y-1.5 pt-1 mt-auto border-t border-slate-200/10">
                      {section.tips.map((tip, tipIdx) => (
                        <li
                          key={tipIdx}
                          className="flex items-start gap-2 text-xs text-slate-300 leading-relaxed"
                        >
                          <CheckCircle2
                            className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5"
                            strokeWidth={2}
                          />
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          )}

          {/* Footer Tip */}
          {content.footerTip && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-400/25 text-xs text-emerald-100/95 leading-relaxed">
              <Lightbulb className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" strokeWidth={2} />
              <span>{content.footerTip}</span>
            </div>
          )}
        </div>

        {/* Footer Action */}
        <div className="shrink-0 flex justify-end px-4 sm:px-6 py-3 border-t border-slate-200/12 bg-[#060f15]/95">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 min-h-[40px] rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold tracking-wide transition-colors cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
