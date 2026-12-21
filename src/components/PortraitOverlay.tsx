import React from 'react';

export const PortraitOverlay: React.FC = () => {
  return (
    <div
      data-testid="portrait-rotate-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Please turn your phone"
      className="fixed inset-0 z-[200] bg-black flex flex-col items-center justify-center p-6 text-center select-none touch-none"
    >
      <svg
        viewBox="0 0 80 80"
        className="w-16 h-16 mb-5 text-amber-400"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        aria-hidden="true"
      >
        <rect x="26" y="12" width="28" height="48" rx="5" className="stroke-stone-500" />
        <rect x="14" y="34" width="48" height="28" rx="5" className="stroke-white" />
        <path
          d="M57 18 C64 21 67 28 65 35"
          strokeLinecap="round"
          className="stroke-amber-400"
        />
        <path
          d="M62 32 L65 36 L69 33"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-amber-400"
        />
      </svg>

      <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
        Please turn your phone
      </h2>
      <p className="text-sm text-stone-400 mt-2 max-w-xs">
        Rotate your device to landscape to continue playing BRAKELESS.
      </p>
    </div>
  );
};
