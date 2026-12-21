import React, { useRef, useState } from 'react';
import {
  DEFAULT_HUD_LAYOUT,
  HUD_BUTTON_IDS,
  HUD_BUTTON_META,
  HUD_MAX_OPACITY,
  HUD_MAX_PCT,
  HUD_MAX_SCALE,
  HUD_MIN_OPACITY,
  HUD_MIN_PCT,
  HUD_MIN_SCALE,
  cloneHudLayout,
  getHudButtonInlineStyle,
  normalizeHudButtonPlacement,
  type CustomHudLayout,
  type HudButtonId,
} from '../game/hudLayout';

interface HudLayoutEditorModalProps {
  initialLayout?: CustomHudLayout | null;
  onSave: (layout: CustomHudLayout | null) => void;
  onClose: () => void;
}

const BUTTON_COLOR_MAP: Record<HudButtonId, string> = {
  steerLeft: 'bg-stone-900/90 border-stone-500 text-stone-100',
  steerRight: 'bg-stone-900/90 border-stone-500 text-stone-100',
  wheelie: 'bg-stone-950/90 border-orange-400 text-orange-300',
  hop: 'bg-stone-950/90 border-violet-400 text-violet-300',
  backpedal: 'bg-orange-600/90 border-orange-300 text-white',
  skid: 'bg-rose-600/90 border-rose-300 text-white',
  pedal: 'bg-stone-800/95 border-stone-400 text-stone-100',
  sprint: 'bg-amber-400/95 border-amber-200 text-stone-950',
  shiftDown: 'bg-stone-950/90 border-stone-500 text-stone-100',
  shiftUp: 'bg-stone-950/90 border-amber-400 text-amber-300',
  aero: 'bg-stone-950/90 border-cyan-400 text-cyan-300',
};

const BUTTON_SIZE_MAP: Record<HudButtonId, string> = {
  steerLeft: 'w-14 h-14 text-lg rounded-2xl',
  steerRight: 'w-14 h-14 text-lg rounded-2xl',
  wheelie: 'h-9 px-3 text-[11px] rounded-xl',
  hop: 'h-9 px-3 text-[11px] rounded-xl',
  backpedal: 'h-14 px-2.5 text-[10px] rounded-2xl',
  skid: 'h-14 px-3.5 text-xs rounded-2xl',
  pedal: 'h-14 px-3.5 text-xs rounded-2xl',
  sprint: 'h-14 px-3.5 text-xs rounded-2xl',
  shiftDown: 'h-9 px-2.5 text-[10px] rounded-xl',
  shiftUp: 'h-9 px-2.5 text-[10px] rounded-xl',
  aero: 'h-9 px-2.5 text-[10px] rounded-xl',
};

export const HudLayoutEditorModal: React.FC<HudLayoutEditorModalProps> = ({
  initialLayout,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<CustomHudLayout>(() =>
    cloneHudLayout(initialLayout ?? DEFAULT_HUD_LAYOUT)
  );
  const [selectedId, setSelectedId] = useState<HudButtonId>('pedal');
  const [previewMode, setPreviewMode] = useState<'fixie' | 'mtb'>('fixie');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: HudButtonId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const visibleIds = HUD_BUTTON_IDS.filter((id) => {
    if (previewMode === 'fixie') {
      return id !== 'shiftDown' && id !== 'shiftUp' && id !== 'aero';
    }
    return id !== 'backpedal';
  });

  const activePlacement = draft[selectedId];

  const handlePointerDown = (id: HudButtonId, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(id);
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const curX = rect.left + (draft[id].xPct / 100) * rect.width;
    const curY = rect.top + (draft[id].yPct / 100) * rect.height;
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: e.clientX - curX,
      offsetY: e.clientY - curY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage || drag.pointerId !== e.pointerId) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nextXPct = ((e.clientX - drag.offsetX - rect.left) / rect.width) * 100;
    const nextYPct = ((e.clientY - drag.offsetY - rect.top) / rect.height) * 100;
    setDraft((prev) => ({
      ...prev,
      [drag.id]: normalizeHudButtonPlacement(
        { ...prev[drag.id], xPct: nextXPct, yPct: nextYPct },
        DEFAULT_HUD_LAYOUT[drag.id]
      ),
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
      dragRef.current = null;
    }
  };

  const updateSelected = (patch: Partial<{ xPct: number; yPct: number; scale: number; opacity: number }>) => {
    setDraft((prev) => ({
      ...prev,
      [selectedId]: normalizeHudButtonPlacement(
        { ...prev[selectedId], ...patch },
        DEFAULT_HUD_LAYOUT[selectedId]
      ),
    }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Customize Gameplay Buttons"
      data-testid="hud-layout-editor"
      className="fixed inset-0 z-[70] bg-stone-950/92 flex flex-col select-none"
    >
      {/* Interactive Drag Canvas */}
      <div
        ref={stageRef}
        className="relative flex-1 w-full overflow-hidden bg-[radial-gradient(circle_at_50%_40%,rgba(251,191,36,0.08),transparent_55%),linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[length:100%_100%,48px_48px,48px_48px]"
      >
        {/* Mock subtle top HUD hints so player avoids overlapping speed/score */}
        <div className="pointer-events-none absolute top-3 left-3 px-3 py-2 rounded-xl bg-stone-900/50 border border-stone-800/80 text-[10px] font-mono-num text-stone-400">
          SPEED / STAMINA AREA
        </div>
        <div className="pointer-events-none absolute top-3 right-3 px-3 py-2 rounded-xl bg-stone-900/50 border border-stone-800/80 text-[10px] font-mono-num text-stone-400">
          PAUSE / SCORE AREA
        </div>

        {/* Center Top Editor Toolbar */}
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-stone-950/95 border border-stone-700 shadow-2xl max-w-[94vw]">
          <span className="text-xs font-display font-bold text-amber-400 px-1 whitespace-nowrap">
            Drag Play Buttons
          </span>
          <div className="flex items-center gap-1 bg-stone-900 rounded-lg p-0.5 border border-stone-800">
            <button
              type="button"
              onClick={() => {
                setPreviewMode('fixie');
                if (selectedId === 'shiftDown' || selectedId === 'shiftUp' || selectedId === 'aero') {
                  setSelectedId('pedal');
                }
              }}
              className={`px-2 py-1 text-[10px] font-bold rounded cursor-pointer ${
                previewMode === 'fixie'
                  ? 'bg-amber-400 text-stone-950'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              Fixie
            </button>
            <button
              type="button"
              onClick={() => {
                setPreviewMode('mtb');
                if (selectedId === 'backpedal') setSelectedId('skid');
              }}
              className={`px-2 py-1 text-[10px] font-bold rounded cursor-pointer ${
                previewMode === 'mtb'
                  ? 'bg-amber-400 text-stone-950'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              MTB
            </button>
          </div>
          <button
            type="button"
            data-testid="hud-layout-reset-all"
            onClick={() => setDraft(cloneHudLayout(DEFAULT_HUD_LAYOUT))}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 cursor-pointer whitespace-nowrap"
          >
            Reset All
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="hud-layout-save-btn"
            onClick={() => onSave(cloneHudLayout(draft))}
            className="px-3 py-1 text-[11px] font-bold rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 cursor-pointer whitespace-nowrap"
          >
            Save Layout
          </button>
        </div>

        {/* Selected Button Controls Card (compact center-top below toolbar) */}
        <div className="absolute top-[64px] left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-3 px-3.5 py-2 rounded-xl bg-stone-950/92 border border-amber-400/50 shadow-xl max-w-[94vw]">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-stone-400 font-bold">
              Selected:
            </span>
            <span className="text-xs font-bold text-amber-300">
              {HUD_BUTTON_META[selectedId].label}
            </span>
            <span className="text-[10px] font-mono-num text-stone-400">
              ({Math.round(activePlacement.xPct)}%, {Math.round(activePlacement.yPct)}%)
            </span>
          </div>

          <label className="flex items-center gap-1.5 text-[11px] text-stone-200">
            <span>Size</span>
            <input
              type="range"
              aria-label="Button size"
              min={HUD_MIN_SCALE}
              max={HUD_MAX_SCALE}
              step={0.05}
              value={activePlacement.scale}
              onChange={(e) => updateSelected({ scale: Number(e.target.value) })}
              className="w-20 accent-amber-400 cursor-pointer"
            />
            <span className="w-9 font-mono-num text-amber-400 font-bold text-right">
              {Math.round(activePlacement.scale * 100)}%
            </span>
          </label>

          <label className="flex items-center gap-1.5 text-[11px] text-stone-200">
            <span>Opacity</span>
            <input
              type="range"
              aria-label="Button opacity"
              min={HUD_MIN_OPACITY}
              max={HUD_MAX_OPACITY}
              step={0.05}
              value={activePlacement.opacity}
              onChange={(e) => updateSelected({ opacity: Number(e.target.value) })}
              className="w-20 accent-amber-400 cursor-pointer"
            />
            <span className="w-9 font-mono-num text-amber-400 font-bold text-right">
              {Math.round(activePlacement.opacity * 100)}%
            </span>
          </label>

          <button
            type="button"
            onClick={() => updateSelected({ ...DEFAULT_HUD_LAYOUT[selectedId] })}
            className="px-2 py-0.5 text-[10px] font-semibold rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 cursor-pointer"
          >
            Reset One
          </button>
        </div>

        {/* Draggable Play Buttons */}
        {visibleIds.map((id) => {
          const isSelected = id === selectedId;
          const p = draft[id];
          const meta = HUD_BUTTON_META[id];
          return (
            <button
              key={id}
              type="button"
              data-testid={`hud-drag-${id}`}
              aria-label={`Move ${meta.label} button`}
              onPointerDown={(e) => handlePointerDown(id, e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={getHudButtonInlineStyle(p)}
              className={`absolute flex items-center justify-center border-2 font-display font-bold shadow-xl touch-none cursor-grab active:cursor-grabbing whitespace-nowrap transition-shadow ${
                BUTTON_SIZE_MAP[id]
              } ${BUTTON_COLOR_MAP[id]} ${
                isSelected ? 'ring-2 ring-amber-300 ring-offset-2 ring-offset-stone-950 z-10' : ''
              }`}
            >
              {previewMode === 'mtb' && id === 'skid' ? 'BRAKE' : meta.shortLabel}
            </button>
          );
        })}

        <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 text-[10px] text-stone-400 bg-stone-950/80 px-2.5 py-0.5 rounded-full border border-stone-800">
          Bounds: {HUD_MIN_PCT}%–{HUD_MAX_PCT}% · Tap any button to resize or change opacity
        </div>
      </div>
    </div>
  );
};
