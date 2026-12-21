import React from 'react';
import {
  DEFAULT_FREECAM_SPEED,
  FREECAM_SLIDER_STEPS,
  MAX_FREECAM_SPEED,
  MIN_FREECAM_SPEED,
  clampFreecamSpeed,
  freecamSpeedToSlider,
  sliderToFreecamSpeed,
} from '../game/montageMath';
import { PrecisionNumberInput } from './PrecisionNumberInput';

interface FreecamSpeedControlProps {
  speed: number;
  onChange: (nextSpeed: number) => void;
  tilt?: number;
  onTiltChange?: (tilt: number) => void;
  compact?: boolean;
}

export const FreecamSpeedControl: React.FC<FreecamSpeedControlProps> = ({
  speed,
  onChange,
  tilt,
  onTiltChange,
  compact = false,
}) => {
  const safeSpeed = clampFreecamSpeed(speed);
  const sliderVal = freecamSpeedToSlider(safeSpeed);
  const isDefaultSpeed = Math.abs(safeSpeed - DEFAULT_FREECAM_SPEED) < 0.0005;
  const safeTilt = Math.max(-360, Math.min(360, tilt ?? 0));
  const isDefaultTilt = Math.abs(safeTilt) < 0.5;

  if (compact) {
    return (
      <div
        data-testid="freecam-speed-control"
        className="flex flex-col gap-1 bg-stone-950/92 border border-stone-800 rounded-xl px-2 py-1 shadow-xl pointer-events-auto max-w-[260px] sm:max-w-[300px]"
      >
        {/* Speed Row */}
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[10px] font-display font-bold tracking-wider text-amber-400 uppercase whitespace-nowrap">
            Cam Spd
          </span>
          <input
            type="range"
            tabIndex={-1}
            min={0}
            max={FREECAM_SLIDER_STEPS}
            step={1}
            aria-label="Freecam movement speed"
            value={sliderVal}
            onChange={(e) => onChange(sliderToFreecamSpeed(Number(e.target.value)))}
            onPointerUp={(e) => e.currentTarget.blur()}
            onTouchEnd={(e) => e.currentTarget.blur()}
            className="w-18 sm:w-24 accent-amber-400 cursor-pointer"
          />
          <div className="flex items-center gap-0.5 bg-stone-900 border border-stone-700 rounded-md px-1 py-0.5">
            <PrecisionNumberInput
              value={safeSpeed}
              decimals={3}
              step={0.001}
              min={MIN_FREECAM_SPEED}
              max={MAX_FREECAM_SPEED}
              ariaLabel="Freecam movement speed number"
              onChange={(next) => onChange(clampFreecamSpeed(next))}
              className="w-14 bg-transparent text-[10px] font-mono-num font-semibold text-stone-100 text-right focus:outline-none"
            />
            <span className="text-[9px] font-mono-num text-stone-400">×</span>
          </div>
          <button
            type="button"
            tabIndex={-1}
            title="Reset freecam speed to 1.000×"
            onClick={(e) => {
              e.currentTarget.blur();
              onChange(DEFAULT_FREECAM_SPEED);
            }}
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold border transition-colors cursor-pointer ${
              isDefaultSpeed
                ? 'bg-stone-900 border-stone-800 text-stone-500'
                : 'bg-amber-400/15 border-amber-400/50 text-amber-300 hover:bg-amber-400/25'
            }`}
          >
            1×
          </button>
        </div>

        {/* Tilt Row */}
        {onTiltChange && (
          <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-stone-800/80">
            <span className="text-[10px] font-display font-bold tracking-wider text-amber-300 uppercase whitespace-nowrap">
              Tilt
            </span>
            <input
              type="range"
              tabIndex={-1}
              min={-360}
              max={360}
              step={1}
              aria-label="Freecam roll tilt degrees"
              value={Math.round(safeTilt)}
              onChange={(e) => onTiltChange(Math.max(-360, Math.min(360, Number(e.target.value))))}
              onPointerUp={(e) => e.currentTarget.blur()}
              onTouchEnd={(e) => e.currentTarget.blur()}
              className="w-18 sm:w-24 accent-amber-400 cursor-pointer"
            />
            <div className="flex items-center gap-0.5 bg-stone-900 border border-stone-700 rounded-md px-1 py-0.5">
              <input
                type="number"
                min={-360}
                max={360}
                step={1}
                aria-label="Freecam tilt roll degrees number"
                value={Math.round(safeTilt)}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (Number.isFinite(val)) {
                    onTiltChange(Math.max(-360, Math.min(360, val)));
                  }
                }}
                className="w-11 bg-transparent text-[10px] font-mono-num font-semibold text-amber-300 text-right focus:outline-none"
              />
              <span className="text-[9px] font-mono-num text-stone-400">°</span>
            </div>
            <button
              type="button"
              tabIndex={-1}
              title="Reset freecam tilt to 0°"
              onClick={(e) => {
                e.currentTarget.blur();
                onTiltChange(0);
              }}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold border transition-colors cursor-pointer ${
                isDefaultTilt
                  ? 'bg-stone-900 border-stone-800 text-stone-500'
                  : 'bg-amber-400/15 border-amber-400/50 text-amber-300 hover:bg-amber-400/25'
              }`}
            >
              0°
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div data-testid="freecam-speed-control" className="space-y-1.5 pt-1">
      <div className="flex items-center justify-between gap-2 text-xs text-stone-300">
        <span>Freecam Movement Speed</span>
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 bg-stone-900 border border-stone-700 rounded-md px-2 py-0.5">
            <PrecisionNumberInput
              value={safeSpeed}
              decimals={3}
              step={0.001}
              min={MIN_FREECAM_SPEED}
              max={MAX_FREECAM_SPEED}
              ariaLabel="Freecam movement speed number"
              onChange={(next) => onChange(clampFreecamSpeed(next))}
              className="w-18 bg-transparent text-xs font-mono-num font-semibold text-amber-400 text-right focus:outline-none"
            />
            <span className="text-[11px] font-mono-num text-stone-400">×</span>
          </div>
          <button
            type="button"
            tabIndex={-1}
            title="Reset freecam speed to 1.000×"
            onClick={(e) => {
              e.currentTarget.blur();
              onChange(DEFAULT_FREECAM_SPEED);
            }}
            className={`px-2 py-0.5 rounded text-[11px] font-mono-num font-bold border transition-colors cursor-pointer ${
              isDefaultSpeed
                ? 'bg-stone-900 border-stone-800 text-stone-500'
                : 'bg-amber-400/15 border-amber-400/50 text-amber-300 hover:bg-amber-400/25'
            }`}
          >
            1×
          </button>
        </div>
      </div>
      <input
        type="range"
        tabIndex={-1}
        min={0}
        max={FREECAM_SLIDER_STEPS}
        step={1}
        aria-label="Freecam movement speed"
        value={sliderVal}
        onChange={(e) => onChange(sliderToFreecamSpeed(Number(e.target.value)))}
        onPointerUp={(e) => e.currentTarget.blur()}
        onTouchEnd={(e) => e.currentTarget.blur()}
        className="w-full accent-amber-400 cursor-pointer"
      />
      <div className="flex justify-between text-[10px] font-mono-num text-stone-500">
        <span>0.001× Macro</span>
        <span>1.000× Normal</span>
        <span>100× Fast</span>
      </div>
    </div>
  );
};
