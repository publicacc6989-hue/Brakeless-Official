import React from 'react';

interface DragSprintQueueModalProps {
  activePlayers: number;
  waitingInQueue: number;
  wsConnected: boolean;
  elapsedQueueSec: number;
  playerUsername?: string;
  playerBetaSlot?: number;
  dsWins?: number;
  dsLosses?: number;
  onRaceBotNow: () => void;
  onCancel: () => void;
}

export const DragSprintQueueModal: React.FC<DragSprintQueueModalProps> = ({
  activePlayers,
  waitingInQueue,
  wsConnected,
  elapsedQueueSec,
  playerUsername,
  playerBetaSlot,
  dsWins = 0,
  dsLosses = 0,
  onRaceBotNow,
  onCancel,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="drag-queue-title"
        className="w-full max-w-sm bg-stone-950 border border-stone-800 rounded-2xl p-5 sm:p-6 shadow-2xl text-center"
      >
        <div className="mx-auto w-12 h-12 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin mb-4" />
        <h2
          id="drag-queue-title"
          className="font-display text-xl sm:text-2xl font-bold text-stone-100"
        >
          200m Drag Sprint Queue
        </h2>
        {playerUsername && (
          <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-stone-900 border border-stone-700 text-[11px] font-mono-num text-amber-300">
            <span>@{playerUsername}</span>
            {playerBetaSlot ? <span className="text-stone-400">· Rider #{playerBetaSlot}</span> : null}
            <span className="text-emerald-300">· {dsWins}W-{dsLosses}L</span>
          </div>
        )}
        <p className="text-xs text-stone-400 mt-1.5 leading-relaxed">
          {wsConnected
            ? 'Searching for an active Fixie opponent on the Seaside Strip. Automatically matching a rival bot if no player is queued…'
            : 'Matchmaking server offline — preparing a Seaside Fixie rival bot…'}
        </p>

        <div className="grid grid-cols-2 gap-2.5 my-5">
          <div className="bg-stone-900 border border-stone-800 rounded-lg px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-stone-400">
              Active Players
            </div>
            <div className="font-display font-mono-num text-lg font-bold text-emerald-400 mt-0.5">
              {activePlayers}
            </div>
          </div>
          <div className="bg-stone-900 border border-stone-800 rounded-lg px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-stone-400">
              In Queue
            </div>
            <div className="font-display font-mono-num text-lg font-bold text-amber-400 mt-0.5">
              {waitingInQueue} · {elapsedQueueSec.toFixed(1)}s
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onRaceBotNow}
            className="w-full py-2.5 min-h-[44px] font-display font-bold text-sm text-stone-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
          >
            Race Bot Now
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="w-full py-2.5 min-h-[44px] text-sm font-semibold text-stone-300 hover:text-white bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-lg transition-colors cursor-pointer"
          >
            Cancel Queue
          </button>
        </div>
      </div>
    </div>
  );
};
