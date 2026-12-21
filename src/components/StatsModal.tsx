import React from 'react';
import {
  type BetaStatusSnapshot,
  type DsLeaderboardEntry,
  type PlayerAccountPublic,
} from '../game/accountTypes';
import {
  MAX_SPEED_SKILL,
  MAX_STRENGTH,
  MAX_WIND_RESISTANCE,
  PlayerProgression,
  SkillKey,
  computeClashCrashChance,
  computeSpeedSkillBonusKmh,
  computeWindResistanceDragDisplay,
  getRankTier,
  getTotalAllocatedPoints,
  isAboveBeginnerStats,
} from '../game/playerStats';

interface StatsModalProps {
  progression: PlayerProgression;
  account?: PlayerAccountPublic | null;
  betaStatus?: BetaStatusSnapshot;
  dsLeaderboard?: DsLeaderboardEntry[];
  onAllocateSkill: (skill: SkillKey, amount?: number) => void;
  onRespecSkills: () => void;
  onClose: () => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({
  progression,
  account = null,
  betaStatus,
  dsLeaderboard = [],
  onAllocateSkill,
  onRespecSkills,
  onClose,
}) => {
  const rank = getRankTier(progression.rankPoints);
  const { stats, skillPoints } = progression;
  const totalAllocated = getTotalAllocatedPoints(stats);
  const aboveBeginner = isAboveBeginnerStats(stats);

  const dragDisplay = computeWindResistanceDragDisplay(stats.windResistance);
  const clashRiskPct = Math.round(computeClashCrashChance(stats.strength) * 100);
  const speedBonusKmh = computeSpeedSkillBonusKmh(stats.speed);

  const skills: Array<{
    key: SkillKey;
    name: string;
    value: number;
    max: number;
    ruleSummary: string;
    effectText: string;
  }> = [
    {
      key: 'windResistance',
      name: 'Wind Resistance',
      value: stats.windResistance,
      max: MAX_WIND_RESISTANCE,
      ruleSummary: 'Adds -0.1 drag per point',
      effectText: `${dragDisplay.toFixed(1)} Drag`,
    },
    {
      key: 'strength',
      name: 'Strength',
      value: stats.strength,
      max: MAX_STRENGTH,
      ruleSummary: 'Reduces crash chance in peloton clashes',
      effectText: `${clashRiskPct}% Clash Crash Risk`,
    },
    {
      key: 'speed',
      name: 'Strength / Speed',
      value: stats.speed,
      max: MAX_SPEED_SKILL,
      ruleSummary: 'Adds +1 speed every 2 points',
      effectText: `+${speedBonusKmh} Speed`,
    },
  ];

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="stats-modal-title"
        className="w-full max-w-lg bg-stone-950 border border-stone-800 rounded-xl p-5 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 id="stats-modal-title" className="font-display text-2xl font-bold text-stone-100">
              Rank & Rider Stats
            </h2>
            <p className="text-xs text-stone-400 mt-0.5">
              Earn Rank Points in races and rides to unlock skill upgrades
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-[40px] text-sm font-semibold text-stone-200 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>

        {account && (
          <div className="bg-stone-900/90 border border-amber-500/40 rounded-xl p-3.5 mb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-amber-300 flex items-center gap-2 flex-wrap">
                <span>
                  @{account.username} · Rider #{account.betaSlot}
                </span>
                <span className="text-[10px] font-medium text-emerald-300 bg-emerald-950/60 border border-emerald-500/40 rounded px-1.5 py-0.5">
                  Saved on Device
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Rank Summary & Progress Bar */}
        <div className="bg-stone-900/90 border border-stone-800 rounded-xl p-4 mb-4">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-stone-400">Current Rank</div>
              <div className="font-display text-xl font-bold text-amber-400 mt-0.5">
                {rank.name}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-medium text-stone-400">Available Skill Points</div>
              <div
                data-testid="available-skill-points"
                className="font-display font-mono-num text-xl font-bold text-emerald-400 mt-0.5"
              >
                {skillPoints} SP
              </div>
            </div>
          </div>

          <div className="mt-3">
            <div className="flex items-center justify-between text-xs font-mono-num text-stone-300 mb-1">
              <span>{progression.rankPoints.toLocaleString()} RP</span>
              <span>
                {rank.nextMinRp !== null
                  ? `Next: ${rank.nextMinRp.toLocaleString()} RP`
                  : 'Max Rank Reached'}
              </span>
            </div>
            <div className="h-2 w-full bg-stone-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-[width] duration-150"
                style={{ width: `${Math.round(rank.progress01 * 100)}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-400 mt-3 font-mono-num">
            <span>{progression.racesCompleted} Races</span>
            <span aria-hidden="true">·</span>
            <span>{progression.raceWins} Wins</span>
            <span aria-hidden="true">·</span>
            <span>
              Best Finish: {progression.bestRaceRank !== null ? `P${progression.bestRaceRank}` : '—'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-emerald-300/90 mt-1.5 font-mono-num">
            <span>DS Record: {progression.dsWins ?? 0}W - {progression.dsLosses ?? 0}L</span>
            <span aria-hidden="true">·</span>
            <span>
              Best 200m DS:{' '}
              {progression.dsBestTimeSec !== null && progression.dsBestTimeSec !== undefined
                ? `${progression.dsBestTimeSec.toFixed(2)}s`
                : '—'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300 font-semibold">
              Cash: ₱{progression.cash.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Three Upgradeable Skills */}
        <div className="space-y-3 mb-4">
          {skills.map((skill) => {
            const atMax = skill.value >= skill.max;
            const canAdd = skillPoints > 0 && !atMax;
            const fillPct = Math.round((skill.value / skill.max) * 100);

            return (
              <div
                key={skill.key}
                className="bg-stone-900/70 border border-stone-800 rounded-xl p-3.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-bold text-stone-100">{skill.name}</span>
                      <span className="text-xs font-mono-num font-semibold text-amber-400">
                        {skill.value} / {skill.max}
                      </span>
                    </div>
                    <div className="text-xs text-stone-400 mt-0.5">
                      {skill.ruleSummary} ·{' '}
                      <span className="text-stone-200 font-mono-num font-medium">
                        {skill.effectText}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!canAdd}
                    aria-label={`Add skill point to ${skill.name}`}
                    onClick={() => onAllocateSkill(skill.key, 1)}
                    className={`px-3.5 py-2 min-h-[40px] min-w-[64px] text-xs font-bold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      canAdd
                        ? 'bg-amber-400 hover:bg-amber-300 border-amber-400 text-stone-950 cursor-pointer'
                        : 'bg-stone-900 border-stone-800 text-stone-500 cursor-not-allowed'
                    }`}
                  >
                    {atMax ? 'Max' : '+1 SP'}
                  </button>
                </div>

                <div className="h-1.5 w-full bg-stone-800 rounded-sm overflow-hidden mt-2.5">
                  <div
                    className="h-full bg-amber-400 transition-[width] duration-150"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Peloton Bot Balance Note + Respec */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-800">
          <p className="text-xs text-stone-400">
            {aboveBeginner
              ? 'Peloton Balanced · 1 rival matched to your stats, 9 bots scaled'
              : 'Beginner Baseline · All 10 race rivals at beginner stats'}
          </p>

          <button
            type="button"
            disabled={totalAllocated === 0}
            onClick={onRespecSkills}
            className={`px-3.5 py-2 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              totalAllocated > 0
                ? 'text-stone-200 bg-stone-900 hover:bg-stone-800 border-stone-700 cursor-pointer'
                : 'text-stone-600 bg-stone-950 border-stone-800 cursor-not-allowed'
            }`}
          >
            Reset Skills
          </button>
        </div>

        {/* Drag Sprint Standings */}
        {dsLeaderboard.length > 0 && (
          <div className="mt-4 pt-4 border-t border-stone-800">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="font-display text-sm font-bold text-stone-100">
                Drag Sprint Standings
              </h3>
              <span className="text-[11px] font-mono-num text-stone-400">
                {betaStatus?.totalAccounts ?? dsLeaderboard.length} Players
              </span>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {dsLeaderboard.slice(0, 10).map((row, idx) => {
                const isSelf = account?.username === row.username;
                return (
                  <div
                    key={row.username}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs border ${
                      isSelf
                        ? 'bg-amber-950/40 border-amber-500/60 text-amber-200'
                        : 'bg-stone-900/70 border-stone-800 text-stone-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-num font-bold text-stone-500 w-5 shrink-0">
                        #{idx + 1}
                      </span>
                      <span className="font-semibold truncate">@{row.username}</span>
                      <span className="text-[10px] font-mono-num text-stone-500 shrink-0">
                        Rider #{row.betaSlot}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono-num text-[11px] shrink-0">
                      <span className="text-emerald-400 font-semibold">
                        {row.dsWins}W-{row.dsLosses}L
                      </span>
                      {row.dsBestTimeSec !== null && (
                        <span className="text-sky-300">{row.dsBestTimeSec.toFixed(2)}s</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
