import { isPayingMap, type MapId } from './types.ts';

export const MAX_WIND_RESISTANCE = 20;
export const MAX_STRENGTH = 10;
export const MAX_SPEED_SKILL = 30;
export const RP_PER_SKILL_POINT = 150;

export type SkillKey = 'windResistance' | 'strength' | 'speed';

export interface PlayerStats {
  windResistance: number; // 0..20: -0.1 drag per point
  strength: number; // 0..10: lowers clash crash probability
  speed: number; // 0..30: +1 speed every 2 points
}

export interface PlayerProgression {
  rankPoints: number;
  skillPoints: number; // unspent skill points available
  totalSkillPointsEarned: number; // lifetime SP earned from RP/ranks (excludes admin bonus tracking)
  cash: number; // wallet balance for buying bikes & parts
  ownedItems: string[]; // unlocked catalog item IDs (e.g. "bike:...", "part:...")
  racesCompleted: number;
  raceWins: number;
  bestRaceRank: number | null;
  dsRaces: number;
  dsWins: number;
  dsLosses: number;
  dsBestTimeSec: number | null;
  stats: PlayerStats;
}

export interface RankTierInfo {
  index: number;
  name: string;
  minRp: number;
  nextMinRp: number | null;
  progress01: number;
}

export const RANK_TIERS: ReadonlyArray<{ name: string; minRp: number }> = [
  { name: 'Beginner', minRp: 0 },
  { name: 'Cat 4 Amateur', minRp: 250 },
  { name: 'Cat 3 Peloton', minRp: 700 },
  { name: 'Cat 2 Climber', minRp: 1500 },
  { name: 'Cat 1 Sprinter', minRp: 2800 },
  { name: 'National Pro', minRp: 4500 },
  { name: 'Grand Tour Elite', minRp: 7000 },
  { name: 'Apex Legend', minRp: 10500 },
];

export const DEFAULT_PLAYER_STATS: PlayerStats = {
  windResistance: 0,
  strength: 0,
  speed: 0,
};

export const DEFAULT_PLAYER_CASH = 500;

export const DEFAULT_PLAYER_PROGRESSION: PlayerProgression = {
  rankPoints: 0,
  skillPoints: 0,
  totalSkillPointsEarned: 0,
  cash: DEFAULT_PLAYER_CASH,
  ownedItems: [],
  racesCompleted: 0,
  raceWins: 0,
  bestRaceRank: null,
  dsRaces: 0,
  dsWins: 0,
  dsLosses: 0,
  dsBestTimeSec: null,
  stats: { ...DEFAULT_PLAYER_STATS },
};

export function clampSkillValue(skill: SkillKey, value: number): number {
  const n = Math.floor(Number.isFinite(value) ? value : 0);
  if (skill === 'windResistance') return Math.max(0, Math.min(MAX_WIND_RESISTANCE, n));
  if (skill === 'strength') return Math.max(0, Math.min(MAX_STRENGTH, n));
  return Math.max(0, Math.min(MAX_SPEED_SKILL, n));
}

export function normalizePlayerStats(raw?: Partial<PlayerStats> | null): PlayerStats {
  return {
    windResistance: clampSkillValue('windResistance', raw?.windResistance ?? 0),
    strength: clampSkillValue('strength', raw?.strength ?? 0),
    speed: clampSkillValue('speed', raw?.speed ?? 0),
  };
}

export function normalizePlayerProgression(
  raw?: Partial<PlayerProgression> | null
): PlayerProgression {
  const rankPoints = Math.max(0, Math.floor(Number(raw?.rankPoints) || 0));
  const skillPoints = Math.max(0, Math.floor(Number(raw?.skillPoints) || 0));
  const totalSkillPointsEarned = Math.max(
    0,
    Math.floor(Number(raw?.totalSkillPointsEarned) || 0)
  );
  const rawCash = raw?.cash;
  const cash =
    rawCash === undefined || rawCash === null
      ? DEFAULT_PLAYER_CASH
      : Math.max(0, Math.min(999_999_999, Math.floor(Number(rawCash) || 0)));
  const ownedItems = Array.isArray(raw?.ownedItems)
    ? Array.from(
        new Set(
          raw.ownedItems
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v) => v.trim().slice(0, 120))
        )
      ).slice(0, 500)
    : [];
  const racesCompleted = Math.max(0, Math.floor(Number(raw?.racesCompleted) || 0));
  const raceWins = Math.max(0, Math.floor(Number(raw?.raceWins) || 0));
  const rawBest = raw?.bestRaceRank;
  const bestRaceRank =
    typeof rawBest === 'number' && Number.isFinite(rawBest) && rawBest >= 1
      ? Math.floor(rawBest)
      : null;

  const dsRaces = Math.max(0, Math.floor(Number(raw?.dsRaces) || 0));
  const dsWins = Math.max(0, Math.floor(Number(raw?.dsWins) || 0));
  const dsLosses = Math.max(0, Math.floor(Number(raw?.dsLosses) || 0));
  const rawDsBest = raw?.dsBestTimeSec;
  const dsBestTimeSec =
    typeof rawDsBest === 'number' && Number.isFinite(rawDsBest) && rawDsBest > 0
      ? Number(rawDsBest.toFixed(2))
      : null;

  return {
    rankPoints,
    skillPoints,
    totalSkillPointsEarned,
    cash,
    ownedItems,
    racesCompleted,
    raceWins,
    bestRaceRank,
    dsRaces,
    dsWins,
    dsLosses,
    dsBestTimeSec,
    stats: normalizePlayerStats(raw?.stats),
  };
}

export function mergePlayerProgressionData(
  localRaw?: Partial<PlayerProgression> | null,
  remoteRaw?: Partial<PlayerProgression> | null
): PlayerProgression {
  const local = normalizePlayerProgression(localRaw);
  const remote = normalizePlayerProgression(remoteRaw);

  const ownedItems = Array.from(
    new Set([...local.ownedItems, ...remote.ownedItems])
  ).slice(0, 500);

  const bestRaceRank =
    local.bestRaceRank !== null && remote.bestRaceRank !== null
      ? Math.min(local.bestRaceRank, remote.bestRaceRank)
      : local.bestRaceRank ?? remote.bestRaceRank;

  const dsBestTimeSec =
    local.dsBestTimeSec !== null && remote.dsBestTimeSec !== null
      ? Math.min(local.dsBestTimeSec, remote.dsBestTimeSec)
      : local.dsBestTimeSec ?? remote.dsBestTimeSec;

  const localHasDefaultCashOnly =
    local.cash === DEFAULT_PLAYER_CASH &&
    local.rankPoints === 0 &&
    local.racesCompleted === 0 &&
    local.ownedItems.length === 0;
  const remoteHasDefaultCashOnly =
    remote.cash === DEFAULT_PLAYER_CASH &&
    remote.rankPoints === 0 &&
    remote.racesCompleted === 0 &&
    remote.ownedItems.length === 0;

  const cash = localHasDefaultCashOnly && !remoteHasDefaultCashOnly
    ? remote.cash
    : remoteHasDefaultCashOnly && !localHasDefaultCashOnly
    ? local.cash
    : Math.max(local.cash, remote.cash);

  const localAllocated = getTotalAllocatedPoints(local.stats);
  const remoteAllocated = getTotalAllocatedPoints(remote.stats);
  const stats = remoteAllocated > localAllocated ? remote.stats : local.stats;
  const maxEarnedSp = Math.max(
    local.totalSkillPointsEarned,
    remote.totalSkillPointsEarned
  );
  const maxTotalSpPool = Math.max(
    local.skillPoints + localAllocated,
    remote.skillPoints + remoteAllocated,
    maxEarnedSp
  );
  const chosenAllocated = getTotalAllocatedPoints(stats);

  return {
    rankPoints: Math.max(local.rankPoints, remote.rankPoints),
    skillPoints: Math.max(0, maxTotalSpPool - chosenAllocated),
    totalSkillPointsEarned: maxEarnedSp,
    cash,
    ownedItems,
    racesCompleted: Math.max(local.racesCompleted, remote.racesCompleted),
    raceWins: Math.max(local.raceWins, remote.raceWins),
    bestRaceRank,
    dsRaces: Math.max(local.dsRaces, remote.dsRaces),
    dsWins: Math.max(local.dsWins, remote.dsWins),
    dsLosses: Math.max(local.dsLosses, remote.dsLosses),
    dsBestTimeSec,
    stats,
  };
}

export function getTotalAllocatedPoints(stats: PlayerStats): number {
  return (
    clampSkillValue('windResistance', stats.windResistance) +
    clampSkillValue('strength', stats.strength) +
    clampSkillValue('speed', stats.speed)
  );
}

export function isAboveBeginnerStats(stats: PlayerStats): boolean {
  return getTotalAllocatedPoints(stats) > 0;
}

export function getRankTier(rankPoints: number): RankTierInfo {
  const rp = Math.max(0, Math.floor(rankPoints));
  let idx = 0;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (rp >= RANK_TIERS[i].minRp) {
      idx = i;
    } else {
      break;
    }
  }
  const current = RANK_TIERS[idx];
  const next = idx + 1 < RANK_TIERS.length ? RANK_TIERS[idx + 1] : null;
  const progress01 = next
    ? Math.max(0, Math.min(1, (rp - current.minRp) / Math.max(1, next.minRp - current.minRp)))
    : 1;

  return {
    index: idx,
    name: current.name,
    minRp: current.minRp,
    nextMinRp: next ? next.minRp : null,
    progress01,
  };
}

/**
 * Wind Resistance (max 20): adds -0.1 drag per point (total -2.0 at max).
 * In physics terms: 0.001 aerodynamic drag reduction per point (-0.1% per point -> -2.0% at 20),
 * plus cuts exposed headwind force & headwind stamina drain by 2.2% per point (up to 44%).
 */
export function computeWindResistanceDragDisplay(windResistance: number): number {
  const pts = clampSkillValue('windResistance', windResistance);
  return Number((-pts * 0.1).toFixed(1));
}

export function computeWindResistanceDragReduction(windResistance: number): number {
  const pts = clampSkillValue('windResistance', windResistance);
  return Number((pts * 0.001).toFixed(4));
}

export function computeWindHeadwindResistanceFactor(windResistance: number): number {
  const pts = clampSkillValue('windResistance', windResistance);
  return Math.max(0.56, Number((1 - pts * 0.022).toFixed(4)));
}

/**
 * Strength (max 10): reduces chance of crashing/losing in a peloton clash.
 * Baseline clash crash probability is 25% (0.25); each point reduces it by 2%, down to 5% at 10.
 */
export function computeClashCrashChance(strength: number): number {
  const pts = clampSkillValue('strength', strength);
  return Math.max(0.05, Number((0.25 - pts * 0.02).toFixed(4)));
}

/**
 * Strength/Speed (max 30): adds +1 speed for every 2 skill points added (+15 max).
 */
export function computeSpeedSkillBonusKmh(speedSkill: number): number {
  const pts = clampSkillValue('speed', speedSkill);
  return Math.floor(pts / 2);
}

export function computeSpeedSkillBonusMps(speedSkill: number): number {
  return computeSpeedSkillBonusKmh(speedSkill) / 3.6;
}

export function allocateSkillPoint(
  progression: PlayerProgression,
  skill: SkillKey,
  amount = 1
): PlayerProgression {
  if (amount <= 0 || progression.skillPoints <= 0) return progression;
  const currentVal = progression.stats[skill];
  const maxVal =
    skill === 'windResistance'
      ? MAX_WIND_RESISTANCE
      : skill === 'strength'
      ? MAX_STRENGTH
      : MAX_SPEED_SKILL;
  const canAdd = Math.min(amount, progression.skillPoints, maxVal - currentVal);
  if (canAdd <= 0) return progression;

  return {
    ...progression,
    skillPoints: progression.skillPoints - canAdd,
    stats: {
      ...progression.stats,
      [skill]: currentVal + canAdd,
    },
  };
}

export function respecPlayerSkills(progression: PlayerProgression): PlayerProgression {
  const refunded = getTotalAllocatedPoints(progression.stats);
  if (refunded <= 0) return progression;
  return {
    ...progression,
    skillPoints: progression.skillPoints + refunded,
    stats: { ...DEFAULT_PLAYER_STATS },
  };
}

export function adminGrantSkillPoints(
  progression: PlayerProgression,
  deltaPoints: number
): PlayerProgression {
  const nextSp = Math.max(0, Math.floor(progression.skillPoints + deltaPoints));
  return {
    ...progression,
    skillPoints: nextSp,
  };
}

export function adminGrantRankPoints(
  progression: PlayerProgression,
  deltaRp: number
): PlayerProgression {
  const prevRank = getRankTier(progression.rankPoints).index;
  const nextRp = Math.max(0, Math.floor(progression.rankPoints + deltaRp));
  const nextRank = getRankTier(nextRp).index;
  const rankUps = Math.max(0, nextRank - prevRank);
  return {
    ...progression,
    rankPoints: nextRp,
    skillPoints: progression.skillPoints + rankUps,
    totalSkillPointsEarned: progression.totalSkillPointsEarned + rankUps,
  };
}

export function adminGrantCash(
  progression: PlayerProgression,
  deltaCash: number
): PlayerProgression {
  const nextCash = Math.max(
    0,
    Math.min(999_999_999, Math.floor((progression.cash ?? 0) + deltaCash))
  );
  return {
    ...progression,
    cash: nextCash,
  };
}

export function isItemOwnedOrFree(
  progression: Pick<PlayerProgression, 'ownedItems'> | undefined | null,
  itemId: string,
  price: number,
  isDevUser = false
): boolean {
  if (isDevUser) return true;
  if (!Number.isFinite(price) || price <= 0) return true;
  return Array.isArray(progression?.ownedItems) && progression.ownedItems.includes(itemId);
}

export function purchaseCatalogItem(
  progression: PlayerProgression,
  itemId: string,
  price: number
): { ok: true; nextProgression: PlayerProgression } | { ok: false; error: string } {
  const cleanId = itemId.trim().slice(0, 120);
  const cleanPrice = Math.max(0, Math.min(999_999_999, Math.round(Number(price) || 0)));
  if (!cleanId) {
    return { ok: false, error: 'Invalid catalog item.' };
  }
  const owned = Array.isArray(progression.ownedItems) ? progression.ownedItems : [];
  if (cleanPrice <= 0 || owned.includes(cleanId)) {
    return { ok: true, nextProgression: progression };
  }
  const balance = Math.max(0, Math.floor(Number(progression.cash) || 0));
  if (balance < cleanPrice) {
    return {
      ok: false,
      error: `Insufficient funds — need ₱${(cleanPrice - balance).toLocaleString('en-US')} more.`,
    };
  }
  return {
    ok: true,
    nextProgression: {
      ...progression,
      cash: balance - cleanPrice,
      ownedItems: [...owned, cleanId].slice(0, 500),
    },
  };
}

export function adminGrantItem(
  progression: PlayerProgression,
  itemId: string
): PlayerProgression {
  const cleanId = itemId.trim().slice(0, 120);
  if (!cleanId) return progression;
  const owned = Array.isArray(progression.ownedItems) ? progression.ownedItems : [];
  if (owned.includes(cleanId)) return progression;
  return {
    ...progression,
    ownedItems: [...owned, cleanId].slice(0, 500),
  };
}

/**
 * Inspects raw ownedItems arrays (before Set deduplication) and optional raw itemCounts map
 * to detect if a player holds more than 1 copy of the same limited-stock bike.
 */
export function findDuplicateLimitedBikes(
  rawOwnedItems: unknown,
  stockLimits?: Record<string, number> | null,
  rawItemCounts?: unknown
): string[] {
  if (!stockLimits || typeof stockLimits !== 'object') return [];
  const limitedIds = new Set<string>();
  for (const [id, rawLimit] of Object.entries(stockLimits)) {
    if (!id.startsWith('bike:')) continue;
    const limit = Math.floor(Number(rawLimit) || 0);
    if (limit > 0) limitedIds.add(id);
  }
  if (limitedIds.size === 0) return [];

  const dupes = new Set<string>();
  if (Array.isArray(rawOwnedItems)) {
    const counts = new Map<string, number>();
    for (const raw of rawOwnedItems) {
      if (typeof raw !== 'string') continue;
      const id = raw.trim().slice(0, 120);
      if (!id || !limitedIds.has(id)) continue;
      const next = (counts.get(id) ?? 0) + 1;
      counts.set(id, next);
      if (next > 1) {
        dupes.add(id);
      }
    }
  }

  if (rawItemCounts && typeof rawItemCounts === 'object' && !Array.isArray(rawItemCounts)) {
    for (const [rawId, rawCount] of Object.entries(rawItemCounts as Record<string, unknown>)) {
      const id = rawId.trim().slice(0, 120);
      if (!limitedIds.has(id)) continue;
      if (Math.floor(Number(rawCount) || 0) > 1) {
        dupes.add(id);
      }
    }
  }

  return Array.from(dupes);
}

export interface RunProgressionAward {
  nextProgression: PlayerProgression;
  rankPointsEarned: number;
  skillPointsEarned: number;
  cashEarned: number;
  rankedUp: boolean;
  newRankName: string;
}

export function awardProgressionFromRun(
  prev: PlayerProgression,
  params: {
    mapId: MapId;
    distanceMeters: number;
    score: number;
    reason: 'crash' | 'finish';
    raceRank?: number;
    dragWinner?: 'player' | 'opponent';
    dragPlayerTimeSec?: number | null;
    mapEarningRules?: Partial<Record<MapId, {
      enabled: boolean;
      baseCash: number;
      cashPerKm: number;
      scoreMultiplier: number;
      winBonus: number;
      minDistanceM: number;
      maxPayout: number;
      requireFinish: boolean;
    }>> | null;
  }
): RunProgressionAward {
  const { mapId, distanceMeters, score, reason, raceRank, dragWinner, dragPlayerTimeSec, mapEarningRules } = params;
  const prevRankInfo = getRankTier(prev.rankPoints);

  let rpEarned = 0;
  let bonusSp = 0;
  let cashEarned = 0;
  let racesCompleted = prev.racesCompleted;
  let raceWins = prev.raceWins;
  let bestRaceRank = prev.bestRaceRank;
  let dsRaces = prev.dsRaces ?? 0;
  let dsWins = prev.dsWins ?? 0;
  let dsLosses = prev.dsLosses ?? 0;
  let dsBestTimeSec = prev.dsBestTimeSec ?? null;

  if (mapId === 'philippines-race' && reason === 'finish') {
    const rank = Math.max(1, Math.min(11, raceRank ?? 11));
    racesCompleted += 1;
    if (rank === 1) raceWins += 1;
    bestRaceRank = bestRaceRank === null ? rank : Math.min(bestRaceRank, rank);

    const placementRp = [450, 340, 260, 200, 170, 150, 130, 115, 100, 90, 80][rank - 1] ?? 80;
    rpEarned = placementRp + Math.round(distanceMeters * 0.03);
    cashEarned = rank === 1 ? 1200 : 0;
    if (rank === 1) bonusSp += 2;
    else if (rank <= 3) bonusSp += 1;
  } else if (mapId === 'drag-sprint' && reason === 'finish') {
    const won = dragWinner === 'player';
    racesCompleted += 1;
    dsRaces += 1;
    if (won) {
      raceWins += 1;
      dsWins += 1;
    } else {
      dsLosses += 1;
    }
    if (
      typeof dragPlayerTimeSec === 'number' &&
      Number.isFinite(dragPlayerTimeSec) &&
      dragPlayerTimeSec > 0
    ) {
      const rounded = Number(dragPlayerTimeSec.toFixed(2));
      dsBestTimeSec = dsBestTimeSec === null ? rounded : Math.min(dsBestTimeSec, rounded);
    }
    rpEarned = won ? 160 : 60;
    cashEarned = won ? 450 : 0;
    if (won) bonusSp += 1;
  } else {
    if (distanceMeters >= 120) {
      rpEarned = Math.max(15, Math.round(distanceMeters * 0.05 + score * 0.01));
      cashEarned = isPayingMap(mapId)
        ? Math.max(40, Math.round(distanceMeters * 0.08 + score * 0.02))
        : 0;
    }
  }

  const customRule = mapEarningRules?.[mapId];
  if (customRule) {
    if (!customRule.enabled) {
      cashEarned = 0;
    } else if (
      distanceMeters >= Math.max(0, customRule.minDistanceM) &&
      (!customRule.requireFinish || reason === 'finish')
    ) {
      const kmEarned = (Math.max(0, distanceMeters) / 1000) * Math.max(0, customRule.cashPerKm);
      const scoreEarned = Math.max(0, score) * Math.max(0, customRule.scoreMultiplier);
      const wonEvent =
        (mapId === 'philippines-race' && reason === 'finish' && (raceRank ?? 11) === 1) ||
        (mapId === 'drag-sprint' && reason === 'finish' && dragWinner === 'player');
      const total =
        Math.max(0, customRule.baseCash) +
        kmEarned +
        scoreEarned +
        (wonEvent ? Math.max(0, customRule.winBonus) : 0);
      const cap = customRule.maxPayout > 0 ? customRule.maxPayout : 999_999_999;
      cashEarned = Math.min(cap, Math.max(0, Math.round(total)));
    } else {
      cashEarned = 0;
    }
  }

  const nextRp = prev.rankPoints + rpEarned;
  const nextRankInfo = getRankTier(nextRp);
  const rankUps = Math.max(0, nextRankInfo.index - prevRankInfo.index);

  const prevMilestones = Math.floor(prev.rankPoints / RP_PER_SKILL_POINT);
  const nextMilestones = Math.floor(nextRp / RP_PER_SKILL_POINT);
  const milestoneSp = Math.max(0, nextMilestones - prevMilestones);

  const skillPointsEarned = milestoneSp + rankUps + bonusSp;
  const nextCash = Math.min(999_999_999, Math.max(0, Math.floor((prev.cash ?? 0) + cashEarned)));

  return {
    nextProgression: {
      ...prev,
      rankPoints: nextRp,
      skillPoints: prev.skillPoints + skillPointsEarned,
      totalSkillPointsEarned: prev.totalSkillPointsEarned + skillPointsEarned,
      cash: nextCash,
      racesCompleted,
      raceWins,
      bestRaceRank,
      dsRaces,
      dsWins,
      dsLosses,
      dsBestTimeSec,
    },
    rankPointsEarned: rpEarned,
    skillPointsEarned,
    cashEarned,
    rankedUp: rankUps > 0,
    newRankName: nextRankInfo.name,
  };
}

export interface BalancedBotStats extends PlayerStats {
  isAceRival: boolean;
  baseSkill: number;
}

/**
 * Balances the 10 Criterium bots against the player's stats:
 * - Beginner stats (0 total points): bots stay at baseline 0/0/0.
 * - Above beginner stats (>0 total points):
 *   - Exactly ONE bot (botIndex === 0) is matched on par with the player's exact stats.
 *   - The remaining bots scale proportionally (34%..75%) below the player so the peloton stays
 *     balanced and competitive without 10 max-stat clones.
 */
export function computeBalancedBotStats(
  playerStats: PlayerStats,
  botIndex: number,
  totalBots = 10
): BalancedBotStats {
  const norm = normalizePlayerStats(playerStats);
  if (!isAboveBeginnerStats(norm)) {
    return {
      windResistance: 0,
      strength: 0,
      speed: 0,
      isAceRival: false,
      baseSkill: 0.95 + (botIndex % 5) * 0.025,
    };
  }

  // Strictly only ONE bot (botIndex === 0) matches the player's stats on par
  if (botIndex === 0) {
    return {
      windResistance: norm.windResistance,
      strength: norm.strength,
      speed: norm.speed,
      isAceRival: true,
      baseSkill: 1.0,
    };
  }

  // Scale other bots smoothly from ~75% down to ~34% of the player's stats
  const denom = Math.max(1, totalBots - 2);
  const rankT = Math.max(0, Math.min(1, (botIndex - 1) / denom));
  const scale = 0.75 - rankT * 0.41;

  return {
    windResistance: Math.min(
      Math.max(0, norm.windResistance - 1),
      Math.floor(norm.windResistance * scale)
    ),
    strength: Math.min(
      Math.max(0, norm.strength - 1),
      Math.floor(norm.strength * scale)
    ),
    speed: Math.min(
      Math.max(0, norm.speed - 1),
      Math.floor(norm.speed * scale)
    ),
    isAceRival: false,
    baseSkill: 0.94 + ((botIndex - 1) % 5) * 0.012,
  };
}
