import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Globe } from 'lucide-react';
import { getArtworkById, getRandomArtwork } from '../game/gameArtworks';
import type { DevPublicState } from '../game/devStudioTypes';
import {
  DEFAULT_DEV_NOTICE_LOCALE,
  DEV_NOTICE_COUNTDOWN_SEC,
  DEV_NOTICE_LOCALES,
  type DevNoticeLocale,
  formatDevNoticeContinueLabel,
  formatDevNoticeHint,
  getDevNoticeCopy,
  isDevNoticeContinueEnabled,
  shouldShowDevNoticeTutorialStage,
} from '../game/devNoticeI18n';

interface DevNoticeModalProps {
  wallpaperId?: string;
  devPublicState?: DevPublicState | null;
  onContinue: () => void;
}

export const DevNoticeModal: React.FC<DevNoticeModalProps> = ({
  wallpaperId,
  devPublicState,
  onContinue,
}) => {
  const [locale, setLocale] = useState<DevNoticeLocale>(DEFAULT_DEV_NOTICE_LOCALE);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(DEV_NOTICE_COUNTDOWN_SEC);
  const langMenuRef = useRef<HTMLDivElement | null>(null);

  const currentArtwork = getArtworkById(wallpaperId, devPublicState?.customArtworks);
  const [bgArt] = useState(() => getRandomArtwork(devPublicState?.customArtworks));

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [secondsLeft]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [langMenuOpen]);

  const copy = getDevNoticeCopy(locale);
  const showTutorialStage = shouldShowDevNoticeTutorialStage(secondsLeft);
  const canContinue = isDevNoticeContinueEnabled(secondsLeft);
  const elapsedFraction = Math.max(
    0,
    Math.min(1, (DEV_NOTICE_COUNTDOWN_SEC - secondsLeft) / DEV_NOTICE_COUNTDOWN_SEC)
  );

  return (
    <div
      data-testid="dev-notice-screen"
      role="dialog"
      aria-modal="true"
      aria-label={showTutorialStage ? copy.tutorialHeading : copy.heading}
      className="fixed inset-0 z-[75] w-screen h-[100dvh] overflow-hidden flex flex-col justify-between bg-stone-950 select-none pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-10 sm:py-8"
    >
      {/* Full-bleed artwork background */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={currentArtwork.path || bgArt.path}
          alt=""
          className="w-full h-full object-cover object-center opacity-30 scale-[1.02]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/80 to-stone-950/90" />
        <div className="absolute inset-0 bg-gradient-to-r from-stone-950/90 via-stone-950/45 to-stone-950/90" />
      </div>

      {/* Top Bar: Translation button on top-left */}
      <div className="relative z-20 flex items-center justify-between gap-4 shrink-0">
        <div ref={langMenuRef} className="relative">
          <button
            type="button"
            data-testid="dev-notice-lang-btn"
            aria-label={copy.translateButtonAria}
            aria-haspopup="listbox"
            aria-expanded={langMenuOpen}
            onClick={() => setLangMenuOpen((prev) => !prev)}
            className="min-h-[40px] px-3.5 py-2 flex items-center gap-2 bg-stone-900/90 hover:bg-stone-800 border border-stone-700 hover:border-amber-400/70 rounded-lg text-xs sm:text-sm font-semibold text-stone-100 shadow-lg cursor-pointer transition-colors"
          >
            <Globe className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>{copy.languageName}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-stone-400 transition-transform ${
                langMenuOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {langMenuOpen && (
            <div
              role="listbox"
              aria-label={copy.languageMenuHeading}
              data-testid="dev-notice-lang-menu"
              className="absolute left-0 top-[calc(100%+0.5rem)] w-56 bg-stone-950/95 backdrop-blur-md border border-stone-700 rounded-xl shadow-2xl overflow-hidden py-1.5"
            >
              <div className="px-3 py-1.5 text-[10px] font-mono-num font-bold uppercase tracking-[0.2em] text-stone-400 border-b border-stone-800/80 mb-1">
                {copy.languageMenuHeading}
              </div>
              {DEV_NOTICE_LOCALES.map((loc) => {
                const opt = getDevNoticeCopy(loc);
                const selected = loc === locale;
                return (
                  <button
                    key={loc}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-lang-option={loc}
                    onClick={() => {
                      setLocale(loc);
                      setLangMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs sm:text-sm transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-400 text-stone-950 font-bold'
                        : 'text-stone-200 hover:bg-stone-800/90'
                    }`}
                  >
                    <span>{opt.languageName}</span>
                    <span
                      className={`text-[11px] ${
                        selected ? 'text-stone-900/80 font-semibold' : 'text-stone-400'
                      }`}
                    >
                      {opt.nativeName}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="font-mono-num text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-amber-400/90">
          {showTutorialStage ? copy.tutorialEyebrow : copy.eyebrow}
        </div>
      </div>

      {/* Center Content: Notice first, then Tutorial once countdown hits 10 seconds */}
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto flex items-center justify-center py-4 sm:py-6 [@media(max-height:500px)]:py-2">
        {showTutorialStage ? (
          <div
            data-testid="dev-notice-tutorial-stage"
            className="w-full max-w-2xl space-y-5 sm:space-y-6 [@media(max-height:500px)]:space-y-3"
          >
            <div>
              <h1 className="font-display text-3xl sm:text-5xl [@media(max-height:500px)]:text-2xl font-bold tracking-tight text-stone-100 leading-tight">
                {copy.tutorialHeading}
              </h1>
              <div className="h-0.5 w-16 bg-amber-400 mt-3 [@media(max-height:500px)]:mt-1.5" />
            </div>

            <div className="border-l-4 border-amber-400 bg-stone-900/80 backdrop-blur-sm px-5 sm:px-6 py-4 sm:py-5 [@media(max-height:500px)]:py-3 space-y-3.5 [@media(max-height:500px)]:space-y-2">
              <ul className="space-y-3 [@media(max-height:500px)]:space-y-2 text-base sm:text-lg [@media(max-height:500px)]:text-sm font-medium text-stone-100 leading-relaxed">
                {copy.tutorialTips.map((tip, idx) => (
                  <li key={idx} className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-2 h-2 w-2 rounded-full bg-amber-400 shrink-0"
                    />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div
            data-testid="dev-notice-disclaimer-stage"
            className="w-full max-w-2xl space-y-4 sm:space-y-6 [@media(max-height:500px)]:space-y-2.5"
          >
            <div>
              <h1 className="font-display text-3xl sm:text-5xl [@media(max-height:500px)]:text-2xl font-bold tracking-tight text-stone-100 leading-tight">
                {copy.heading}
              </h1>
              <div className="h-0.5 w-16 bg-amber-400 mt-3 [@media(max-height:500px)]:mt-1.5" />
            </div>

            <div className="space-y-3 sm:space-y-4 [@media(max-height:500px)]:space-y-2 text-sm sm:text-base [@media(max-height:500px)]:text-xs text-stone-200 leading-relaxed">
              <p>{copy.paragraphOne}</p>
              <p className="text-stone-300">{copy.paragraphTwo}</p>
            </div>

            <div className="border-l-4 border-amber-400 bg-stone-900/80 backdrop-blur-sm px-4 sm:px-5 py-3.5 sm:py-4 [@media(max-height:500px)]:py-2.5 space-y-1.5">
              <div className="font-display text-sm sm:text-lg [@media(max-height:500px)]:text-xs font-bold tracking-wide text-amber-400">
                {copy.vibeHeading}
              </div>
              <p className="text-xs sm:text-sm [@media(max-height:500px)]:text-xs text-stone-100 leading-relaxed">
                {copy.vibeBody}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Bar: Countdown hint + 30s Continue Button */}
      <div className="relative z-10 w-full max-w-2xl mx-auto shrink-0 space-y-2.5 [@media(max-height:500px)]:space-y-1.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <p
            data-testid="dev-notice-hint"
            className="text-xs sm:text-sm text-stone-300 font-medium"
          >
            {formatDevNoticeHint(locale, secondsLeft)}
          </p>

          <button
            type="button"
            data-testid="dev-notice-continue-btn"
            disabled={!canContinue}
            aria-disabled={!canContinue}
            onClick={() => {
              if (canContinue) onContinue();
            }}
            className={`shrink-0 min-h-[44px] [@media(max-height:500px)]:min-h-[38px] px-7 py-2.5 font-display text-sm sm:text-base font-bold uppercase tracking-wider rounded-lg transition-colors tabular-nums ${
              canContinue
                ? 'bg-amber-400 hover:bg-amber-300 text-stone-950 shadow-lg cursor-pointer'
                : 'bg-stone-800/90 border border-stone-700 text-stone-400 cursor-not-allowed'
            }`}
          >
            {formatDevNoticeContinueLabel(locale, secondsLeft)}
          </button>
        </div>

        <div className="h-1.5 w-full bg-stone-800/90 overflow-hidden rounded-full">
          <div
            className={`h-full transition-[width] duration-700 ease-linear ${
              canContinue ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
            style={{ width: `${Math.max(2, Math.round(elapsedFraction * 100))}%` }}
          />
        </div>
      </div>
    </div>
  );
};
