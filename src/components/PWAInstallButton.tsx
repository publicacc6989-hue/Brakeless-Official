import React, { useState } from 'react';
import { usePWAInstall } from './usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'menu' | 'compact' }> = ({
  variant = 'menu',
}) => {
  const { isInstallable, isInstalled, isIOS, isSafariOnIOS, isAndroid, isInIframe, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        return;
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <>
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={(e) => void handleClick(e)}
        className={
          variant === 'compact'
            ? 'h-10 px-3 flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-stone-950 rounded-xl text-xs font-display font-bold shadow-lg transition-colors cursor-pointer whitespace-nowrap shrink-0'
            : 'px-3 sm:px-3.5 py-2 min-h-[40px] flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold text-stone-950 bg-emerald-400 hover:bg-emerald-300 active:bg-emerald-500 rounded-lg shadow-md transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400'
        }
      >
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.4"
            d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
          />
        </svg>
        <span>Install App</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install BRAKELESS App"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 pointer-events-auto"
        >
          <div className="w-full max-w-md rounded-2xl bg-stone-900 border border-stone-700 p-5 text-stone-100 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt="BRAKELESS App Icon"
                  className="w-10 h-10 rounded-xl border border-stone-700 object-cover shrink-0 shadow-md"
                />
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-emerald-400 leading-tight truncate">
                    Install BRAKELESS App
                  </h3>
                  <p className="text-[11px] text-stone-400 truncate">
                    Fixed-Gear &amp; MTB Downhill
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="text-xs text-stone-400 hover:text-white cursor-pointer shrink-0"
              >
                Close
              </button>
            </div>

            <div className="w-full aspect-square max-h-48 rounded-xl overflow-hidden border border-stone-700/80 bg-stone-950">
              <img
                src="/assets/aistudio/Picsart_26-12-09_23-18-26-282_9a450bfd.jpg"
                alt="BRAKELESS App Cover"
                className="w-full h-full object-cover object-center"
              />
            </div>

            <p className="text-xs text-stone-300 leading-relaxed">
              Installing caches the game assets on your device storage and automatically pulls new updates online without reinstalling.
            </p>

            {isInstallable ? (
              <button
                type="button"
                onClick={async () => {
                  await install();
                  setShowGuide(false);
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-stone-950 font-display text-sm font-bold transition-colors cursor-pointer"
              >
                Install Now
              </button>
            ) : (
              <div className="space-y-2.5 text-xs text-stone-300">
                {isInIframe && (
                  <div className="p-2.5 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 space-y-2">
                    <div className="font-semibold">
                      Preview Frame Notice
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-100/90">
                      Browsers disable one-tap PWA installation inside embedded preview frames. Open the direct app URL in Chrome or Safari to install it to your home screen:
                    </p>
                    <div className="flex items-center gap-1.5">
                      <code className="flex-1 truncate px-2 py-1 rounded bg-stone-950 border border-stone-700 text-[11px] font-mono-num text-stone-200">
                        {typeof window !== 'undefined' ? window.location.origin : ''}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl()}
                        className="px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-[11px] cursor-pointer shrink-0"
                      >
                        {copiedUrl ? 'Copied!' : 'Copy URL'}
                      </button>
                    </div>
                  </div>
                )}

                {isIOS ? (
                  <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-1.5">
                    <div className="font-bold text-white">
                      {isSafariOnIOS ? 'iPhone / iPad (Safari)' : 'iPhone / iPad (iOS Browser)'}
                    </div>
                    {isSafariOnIOS ? (
                      <p className="text-[11px] text-stone-300 leading-relaxed">
                        1. Tap the <strong className="text-white">Share</strong> button (square with arrow) in Safari&apos;s toolbar.<br />
                        2. Scroll down and tap <strong className="text-emerald-300">Add to Home Screen</strong>.<br />
                        3. Tap <strong className="text-white">Add</strong> to launch fullscreen like a native iOS app.
                      </p>
                    ) : (
                      <p className="text-[11px] text-stone-300 leading-relaxed">
                        1. Tap the <strong className="text-white">Share</strong> icon in the address bar (or open this link in <strong className="text-white">Safari</strong>).<br />
                        2. Tap <strong className="text-emerald-300">Add to Home Screen</strong>.<br />
                        3. Tap <strong className="text-white">Add</strong> for fullscreen Home Screen play.
                      </p>
                    )}
                  </div>
                ) : isAndroid ? (
                  <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-1">
                    <div className="font-bold text-white">Android (Chrome / Edge)</div>
                    <p className="text-[11px] text-stone-300 leading-relaxed">
                      1. Open the browser menu (<strong className="text-white">⋮</strong>) in the top right.<br />
                      2. Tap <strong className="text-emerald-300">Install app</strong> or <strong className="text-emerald-300">Add to Home screen</strong>.<br />
                      3. Confirm <strong className="text-white">Install</strong>.
                    </p>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-1">
                    <div className="font-bold text-white">Desktop (Chrome / Edge)</div>
                    <p className="text-[11px] text-stone-300 leading-relaxed">
                      Click the <strong className="text-emerald-300">Install</strong> icon in the address bar (top right) or open the browser menu and select <strong className="text-emerald-300">Install BRAKELESS</strong>.
                    </p>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold text-xs transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
