import React, { useMemo, useState } from 'react';
import {
  createDefaultDevMapEarningRule,
  createDefaultDevMapEarningsMap,
  normalizeDevMapEarningsMap,
} from '../game/devStudioMath';
import type {
  DevMapEarningsMap,
  DevPublicState,
  DevStudioState,
} from '../game/devStudioTypes';
import { MAPS, type MapId } from '../game/types';

interface DevStudioEarningsPanelProps {
  studioState: DevStudioState;
  authHeaders: () => Record<string, string>;
  onStudioStateSync: (nextStudio: DevStudioState, nextPublic: DevPublicState) => void;
}

export const DevStudioEarningsPanel: React.FC<DevStudioEarningsPanelProps> = ({
  studioState,
  authHeaders,
  onStudioStateSync,
}) => {
  const [earnings, setEarnings] = useState<DevMapEarningsMap>(() => ({
    ...createDefaultDevMapEarningsMap(),
    ...normalizeDevMapEarningsMap(studioState.mapEarnings),
  }));
  const [selectedMap, setSelectedMap] = useState<MapId>(MAPS[0].id);
  const [simDistKm, setSimDistKm] = useState(4.2);
  const [simScore, setSimScore] = useState(6500);
  const [simFinished, setSimFinished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const rule = earnings[selectedMap] ?? createDefaultDevMapEarningRule(selectedMap);

  const updateSelectedRule = (patch: Partial<typeof rule>) => {
    setEarnings((prev) => ({
      ...prev,
      [selectedMap]: {
        ...(prev[selectedMap] ?? createDefaultDevMapEarningRule(selectedMap)),
        ...patch,
      },
    }));
  };

  const simulatedPayout = useMemo(() => {
    if (!rule.enabled) return 0;
    const distM = simDistKm * 1000;
    if (distM < rule.minDistanceM) return 0;
    if (rule.requireFinish && !simFinished) return 0;
    const raw =
      rule.baseCash +
      simDistKm * rule.cashPerKm +
      (simScore / 100) * 6 * rule.scoreMultiplier +
      (simFinished ? rule.winBonus : 0);
    return Math.min(rule.maxPayout, Math.max(0, Math.round(raw)));
  }, [rule, simDistKm, simScore, simFinished]);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/dev/earnings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ mapEarnings: earnings }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Save failed (HTTP ${res.status}).`);
      }
      if (data.studioState && data.publicState) {
        onStudioStateSync(data.studioState, data.publicState);
      }
      if (data.mapEarnings) {
        setEarnings({
          ...createDefaultDevMapEarningsMap(),
          ...normalizeDevMapEarningsMap(data.mapEarnings),
        });
      }
      setStatusMsg('Map Cash Earnings saved and synced for all players!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed saving map earnings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 bg-stone-950">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-stone-100">
              Map Earnings &amp; Cash Payouts
            </h2>
            <p className="text-xs text-stone-400">
              Configure how much cash (₱) players earn per map based on distance ridden, score, and finishes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updateSelectedRule(createDefaultDevMapEarningRule(selectedMap))}
              className="px-3 py-1.5 text-xs font-semibold bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 rounded-md cursor-pointer"
            >
              Reset Map Rule
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-4 py-1.5 text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-stone-950 rounded-md cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Earnings Rules'}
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

        {/* Map Selector Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {MAPS.map((m) => {
            const mr = earnings[m.id] ?? createDefaultDevMapEarningRule(m.id);
            const active = selectedMap === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMap(m.id)}
                className={`p-2.5 text-left rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-400 border-amber-300 text-stone-950'
                    : 'bg-stone-900 border-stone-800 text-stone-200 hover:border-stone-600'
                }`}
              >
                <div className="text-xs font-bold truncate">{m.name}</div>
                <div
                  className={`text-[10px] font-mono-num mt-0.5 ${
                    active ? 'text-stone-800 font-semibold' : 'text-stone-400'
                  }`}
                >
                  {mr.enabled ? `₱${mr.cashPerKm}/km · +₱${mr.winBonus} win` : 'Earnings Disabled'}
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Rule Editor */}
          <div className="lg:col-span-2 p-4 rounded-xl bg-stone-900/90 border border-stone-800 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <div>
                <div className="text-sm font-bold text-stone-100">
                  {MAPS.find((m) => m.id === selectedMap)?.name}
                </div>
                <div className="text-[11px] text-stone-400">
                  Custom payout curve for runs completed on this map
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rule.enabled}
                  onChange={(e) => updateSelectedRule({ enabled: e.target.checked })}
                  className="w-4 h-4 accent-emerald-400"
                />
                <span>Cash Rewards Enabled</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 text-stone-300">
                <div className="flex justify-between">
                  <span>Base Payout (₱)</span>
                  <span className="font-mono-num text-amber-300">₱{rule.baseCash}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2500}
                  step={25}
                  value={rule.baseCash}
                  onChange={(e) => updateSelectedRule({ baseCash: Number(e.target.value) })}
                  className="w-full accent-amber-400"
                />
              </label>
              <label className="space-y-1 text-stone-300">
                <div className="flex justify-between">
                  <span>Rate per km (₱/km)</span>
                  <span className="font-mono-num text-amber-300">₱{rule.cashPerKm}/km</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1000}
                  step={10}
                  value={rule.cashPerKm}
                  onChange={(e) => updateSelectedRule({ cashPerKm: Number(e.target.value) })}
                  className="w-full accent-amber-400"
                />
              </label>
              <label className="space-y-1 text-stone-300">
                <div className="flex justify-between">
                  <span>Score Bonus Multiplier</span>
                  <span className="font-mono-num text-amber-300">{rule.scoreMultiplier.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={5}
                  step={0.05}
                  value={rule.scoreMultiplier}
                  onChange={(e) =>
                    updateSelectedRule({ scoreMultiplier: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </label>
              <label className="space-y-1 text-stone-300">
                <div className="flex justify-between">
                  <span>Finish / Win Bonus (₱)</span>
                  <span className="font-mono-num text-amber-300">₱{rule.winBonus}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={5000}
                  step={50}
                  value={rule.winBonus}
                  onChange={(e) => updateSelectedRule({ winBonus: Number(e.target.value) })}
                  className="w-full accent-amber-400"
                />
              </label>
              <label className="space-y-1 text-stone-300">
                <div className="flex justify-between">
                  <span>Min Distance Required (m)</span>
                  <span className="font-mono-num text-amber-300">{rule.minDistanceM}m</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3000}
                  step={50}
                  value={rule.minDistanceM}
                  onChange={(e) => updateSelectedRule({ minDistanceM: Number(e.target.value) })}
                  className="w-full accent-amber-400"
                />
              </label>
              <label className="space-y-1 text-stone-300">
                <div className="flex justify-between">
                  <span>Max Payout Cap (₱)</span>
                  <span className="font-mono-num text-amber-300">₱{rule.maxPayout}</span>
                </div>
                <input
                  type="range"
                  min={100}
                  max={50000}
                  step={100}
                  value={rule.maxPayout}
                  onChange={(e) => updateSelectedRule({ maxPayout: Number(e.target.value) })}
                  className="w-full accent-amber-400"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-stone-200 pt-2 border-t border-stone-800 cursor-pointer">
              <input
                type="checkbox"
                checked={rule.requireFinish}
                onChange={(e) => updateSelectedRule({ requireFinish: e.target.checked })}
                className="w-4 h-4 accent-amber-400"
              />
              <span>Require crossing the Finish Line to earn cash on this map</span>
            </label>
          </div>

          {/* Live Payout Simulator */}
          <div className="p-4 rounded-xl bg-stone-900/70 border border-stone-800 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Payout Simulator
            </div>
            <label className="block text-xs text-stone-300 space-y-1">
              <div className="flex justify-between">
                <span>Run Distance</span>
                <span className="font-mono-num">{simDistKm.toFixed(1)} km</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={25}
                step={0.1}
                value={simDistKm}
                onChange={(e) => setSimDistKm(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </label>
            <label className="block text-xs text-stone-300 space-y-1">
              <div className="flex justify-between">
                <span>Run Score</span>
                <span className="font-mono-num">{simScore.toLocaleString()}</span>
              </div>
              <input
                type="range"
                min={0}
                max={30000}
                step={250}
                value={simScore}
                onChange={(e) => setSimScore(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-stone-200 cursor-pointer">
              <input
                type="checkbox"
                checked={simFinished}
                onChange={(e) => setSimFinished(e.target.checked)}
                className="accent-emerald-400"
              />
              <span>Finished / Won Run</span>
            </label>

            <div className="mt-4 p-3 rounded-lg bg-stone-950 border border-stone-800 text-center">
              <div className="text-[10px] uppercase tracking-wider text-stone-400">
                Player Earns
              </div>
              <div className="text-2xl font-mono-num font-bold text-emerald-300 mt-0.5">
                ₱{simulatedPayout.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
