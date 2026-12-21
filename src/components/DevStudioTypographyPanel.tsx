import React, { useState } from 'react';
import {
  createDefaultDevTypographyConfig,
  normalizeDevTypographyConfig,
} from '../game/devStudioMath';
import type {
  DevPublicState,
  DevStudioState,
  DevTypographyConfig,
} from '../game/devStudioTypes';

interface DevStudioTypographyPanelProps {
  studioState: DevStudioState;
  authHeaders: () => Record<string, string>;
  onStudioStateSync: (nextStudio: DevStudioState, nextPublic: DevPublicState) => void;
}

const DISPLAY_FONTS = [
  'Space Grotesk',
  'Orbitron',
  'Rajdhani',
  'Chakra Petch',
  'Bebas Neue',
  'Syne',
  'Oswald',
  'Anton',
  'Archivo Black',
  'Inter',
];

const BODY_FONTS = [
  'Inter',
  'Plus Jakarta Sans',
  'DM Sans',
  'Outfit',
  'Manrope',
  'Poppins',
  'Space Grotesk',
  'Roboto',
];

const MONO_FONTS = [
  'JetBrains Mono',
  'Space Mono',
  'IBM Plex Mono',
  'Fira Code',
  'Share Tech Mono',
  'Roboto Mono',
];

export const DevStudioTypographyPanel: React.FC<DevStudioTypographyPanelProps> = ({
  studioState,
  authHeaders,
  onStudioStateSync,
}) => {
  const [draft, setDraft] = useState<DevTypographyConfig>(() =>
    normalizeDevTypographyConfig(studioState.typography)
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async (nextCfg: DevTypographyConfig = draft) => {
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/dev/typography', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ typography: nextCfg }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Save failed (HTTP ${res.status}).`);
      }
      if (data.studioState && data.publicState) {
        onStudioStateSync(data.studioState, data.publicState);
      }
      if (data.typography) {
        setDraft(normalizeDevTypographyConfig(data.typography));
      }
      setStatusMsg('Typography updated live across all menus, headers, and HUD!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed saving typography settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 bg-stone-950">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-stone-100">
              Texts &amp; Headers Typography
            </h2>
            <p className="text-xs text-stone-400">
              Choose the font families, weights, spacing, and scale applied across all in-game menus, headers, buttons, and HUD readouts.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const reset = createDefaultDevTypographyConfig();
                setDraft(reset);
                void handleSave(reset);
              }}
              className="px-3 py-1.5 text-xs font-semibold bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 rounded-md cursor-pointer"
            >
              Reset Defaults
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-4 py-1.5 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-md cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Applying…' : 'Apply Fonts Game-Wide'}
            </button>
          </div>
        </div>

        {(statusMsg || errorMsg) && (
          <div
            className={`px-3 py-2 rounded-lg text-xs border ${
              errorMsg
                ? 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
            }`}
          >
            {errorMsg || statusMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Display Headers */}
          <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 space-y-2.5">
            <label className="block text-xs font-bold text-amber-300 uppercase tracking-wider">
              Headers &amp; Titles Font
            </label>
            <select
              value={DISPLAY_FONTS.includes(draft.displayFont) ? draft.displayFont : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  setDraft((p) => ({ ...p, displayFont: e.target.value }));
                }
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-stone-950 border border-stone-700 rounded text-stone-100"
            >
              {DISPLAY_FONTS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
              {!DISPLAY_FONTS.includes(draft.displayFont) && (
                <option value="__custom__">{draft.displayFont}</option>
              )}
            </select>
            <input
              type="text"
              value={draft.displayFont}
              onChange={(e) => setDraft((p) => ({ ...p, displayFont: e.target.value }))}
              placeholder="Or type any Google Font name…"
              className="w-full px-2.5 py-1.5 text-xs bg-stone-950 border border-stone-800 rounded text-stone-200"
            />
          </div>

          {/* Body Text */}
          <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 space-y-2.5">
            <label className="block text-xs font-bold text-sky-300 uppercase tracking-wider">
              Body &amp; Menu Copy Font
            </label>
            <select
              value={BODY_FONTS.includes(draft.bodyFont) ? draft.bodyFont : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  setDraft((p) => ({ ...p, bodyFont: e.target.value }));
                }
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-stone-950 border border-stone-700 rounded text-stone-100"
            >
              {BODY_FONTS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
              {!BODY_FONTS.includes(draft.bodyFont) && (
                <option value="__custom__">{draft.bodyFont}</option>
              )}
            </select>
            <input
              type="text"
              value={draft.bodyFont}
              onChange={(e) => setDraft((p) => ({ ...p, bodyFont: e.target.value }))}
              placeholder="Or type any Google Font name…"
              className="w-full px-2.5 py-1.5 text-xs bg-stone-950 border border-stone-800 rounded text-stone-200"
            />
          </div>

          {/* HUD / Numbers */}
          <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 space-y-2.5">
            <label className="block text-xs font-bold text-emerald-300 uppercase tracking-wider">
              HUD &amp; Numerals Font
            </label>
            <select
              value={MONO_FONTS.includes(draft.monoFont) ? draft.monoFont : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  setDraft((p) => ({ ...p, monoFont: e.target.value }));
                }
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-stone-950 border border-stone-700 rounded text-stone-100"
            >
              {MONO_FONTS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
              {!MONO_FONTS.includes(draft.monoFont) && (
                <option value="__custom__">{draft.monoFont}</option>
              )}
            </select>
            <input
              type="text"
              value={draft.monoFont}
              onChange={(e) => setDraft((p) => ({ ...p, monoFont: e.target.value }))}
              placeholder="Or type any Google Font name…"
              className="w-full px-2.5 py-1.5 text-xs bg-stone-950 border border-stone-800 rounded text-stone-200"
            />
          </div>
        </div>

        {/* Sliders & Custom CSS URL */}
        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="block text-xs text-stone-200 space-y-1">
            <div className="flex justify-between">
              <span className="font-semibold">Heading Weight</span>
              <span className="font-mono-num text-amber-300">{draft.headingWeight}</span>
            </div>
            <input
              type="range"
              min={500}
              max={900}
              step={100}
              value={draft.headingWeight}
              onChange={(e) => setDraft((p) => ({ ...p, headingWeight: Number(e.target.value) }))}
              className="w-full accent-amber-400"
            />
          </label>
          <label className="block text-xs text-stone-200 space-y-1">
            <div className="flex justify-between">
              <span className="font-semibold">Header Tracking</span>
              <span className="font-mono-num text-amber-300">{draft.headingTrackingEm.toFixed(2)}em</span>
            </div>
            <input
              type="range"
              min={-0.05}
              max={0.22}
              step={0.01}
              value={draft.headingTrackingEm}
              onChange={(e) =>
                setDraft((p) => ({ ...p, headingTrackingEm: Number(e.target.value) }))
              }
              className="w-full accent-amber-400"
            />
          </label>
          <label className="block text-xs text-stone-200 space-y-1">
            <div className="flex justify-between">
              <span className="font-semibold">Global Text Scale</span>
              <span className="font-mono-num text-amber-300">{draft.uiScalePct}%</span>
            </div>
            <input
              type="range"
              min={85}
              max={120}
              step={1}
              value={draft.uiScalePct}
              onChange={(e) => setDraft((p) => ({ ...p, uiScalePct: Number(e.target.value) }))}
              className="w-full accent-amber-400"
            />
          </label>

          <div className="md:col-span-3 pt-2 border-t border-stone-800">
            <label className="block text-xs font-semibold text-stone-300 mb-1">
              Optional Custom Stylesheet URL (e.g. Google Fonts CSS2 URL)
            </label>
            <input
              type="url"
              value={draft.customFontCssUrl ?? ''}
              onChange={(e) => setDraft((p) => ({ ...p, customFontCssUrl: e.target.value }))}
              placeholder="https://fonts.googleapis.com/css2?family=Orbitron:wght@600;800&display=swap"
              className="w-full px-3 py-1.5 text-xs bg-stone-950 border border-stone-700 rounded text-stone-200 placeholder:text-stone-600"
            />
          </div>
        </div>

        {/* Live Preview */}
        <div className="p-5 rounded-xl bg-stone-900/70 border border-stone-800 space-y-3">
          <div className="text-[10px] font-bold uppercase tracking-widest text-stone-500">
            Live Game Typography Preview
          </div>
          <div
            style={{
              fontFamily: `"${draft.displayFont}", sans-serif`,
              fontWeight: draft.headingWeight,
              letterSpacing: `${draft.headingTrackingEm}em`,
            }}
            className="text-2xl text-amber-300"
          >
            BRAKELESS · FIXED GEAR CIRCUIT
          </div>
          <div
            style={{
              fontFamily: `"${draft.bodyFont}", sans-serif`,
              fontSize: `${(14 * (draft.uiScalePct / 100)).toFixed(1)}px`,
            }}
            className="text-stone-200 leading-relaxed"
          >
            Customize your fixed-gear cockpit, weave through dense city traffic, and build clean cadence across alpine descents.
          </div>
          <div
            style={{ fontFamily: `"${draft.monoFont}", monospace` }}
            className="flex items-center gap-6 text-lg font-bold text-emerald-300"
          >
            <span>64.8 KM/H</span>
            <span>128 RPM</span>
            <span>₱ 14,500</span>
          </div>
        </div>
      </div>
    </div>
  );
};
