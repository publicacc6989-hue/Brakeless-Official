import React, { useEffect, useState } from 'react';
import {
  computeRemainingCountdownSec,
  type MaintenanceHoldState,
} from '../game/maintenanceTypes';

interface MaintenanceWaitingScreenProps {
  state: MaintenanceHoldState;
  onCountdownFinished?: () => void;
}

export const MaintenanceWaitingScreen: React.FC<MaintenanceWaitingScreenProps> = ({
  state,
  onCountdownFinished,
}) => {
  const [remainingSec, setRemainingSec] = useState(() =>
    computeRemainingCountdownSec(state, Date.now())
  );

  useEffect(() => {
    if (state.phase !== 'countdown' || !state.countdownEndsAt) {
      setRemainingSec(0);
      return;
    }
    const tick = () => {
      const next = computeRemainingCountdownSec(state, Date.now());
      setRemainingSec(next);
      if (next <= 0) {
        onCountdownFinished?.();
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [state, onCountdownFinished]);

  const isCountdown = state.phase === 'countdown' && state.countdownEndsAt !== null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="maintenance-hold-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-stone-950/95 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-2xl bg-stone-900 border border-stone-700 p-7 text-center shadow-2xl space-y-5">
        <div className="mx-auto w-14 h-14 rounded-full border-4 border-stone-700 border-t-amber-400 animate-spin" />

        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400">
            {isCountdown ? 'Resuming Game' : 'Maintenance Hold'}
          </div>
          <h2
            id="maintenance-hold-title"
            className="font-display text-2xl font-bold text-stone-100"
          >
            {isCountdown ? 'Get Ready to Ride' : 'Please Wait a Moment'}
          </h2>
          <p className="text-sm text-stone-300 leading-relaxed">
            {isCountdown
              ? 'Updated bike assets are ready. Your game will resume automatically.'
              : state.reason || 'The developer is reloading uploaded bike files and assets.'}
          </p>
        </div>

        {isCountdown ? (
          <div className="py-4 px-6 rounded-xl bg-stone-950 border border-amber-400/50 space-y-1">
            <div className="text-[11px] uppercase tracking-wider text-stone-400">
              Resuming in
            </div>
            <div className="font-mono-num text-5xl font-extrabold text-amber-400">
              {remainingSec}s
            </div>
          </div>
        ) : (
          <div className="py-3 px-4 rounded-xl bg-stone-950/80 border border-stone-800 text-xs text-stone-400">
            Waiting for the developer to resume the game…
          </div>
        )}
      </div>
    </div>
  );
};
