export const DRAG_SPRINT_DISTANCE_METERS = 200;
export const DRAG_SPRINT_MAX_FALSE_STARTS = 3;
export const DRAG_SPRINT_COUNTDOWN_SEC = 3.2;

export type DragStrokeSide = 'left' | 'right';
export type DragStrokeJudgment = 'perfect' | 'good' | 'miss' | 'early';

export interface DragStrokePrompt {
  id: number;
  side: DragStrokeSide;
  durationSec: number;
  elapsedSec: number;
  progress01: number; // 0 -> 1; sweet spot centered ~0.75
  perfectMin01: number;
  perfectMax01: number;
  goodMin01: number;
  goodMax01: number;
}

export interface DragSprintState {
  stage: 'countdown' | 'launch' | 'racing' | 'finished';
  countdownSec: number;
  holderReleased: boolean;
  holderReleaseProgress: number; // 0 = holding bike upright, 1 = stepped back letting go
  falseStarts: number;
  opponentFalseStarts: number;
  penaltyBannerTimer: number;
  penaltyBannerText: string;

  playerDistMeters: number;
  playerSpeedMps: number;
  playerCrankAngle: number;
  playerSprintAmount: number;
  playerStumbleTimer: number;

  opponentDistMeters: number;
  opponentSpeedMps: number;
  opponentCrankAngle: number;
  opponentSprintAmount: number;
  opponentType: 'bot' | 'player';
  opponentName: string;

  launchOpenElapsedSec: number;
  launchQuality: 'perfect' | 'good' | 'late' | null;

  raceElapsedSec: number;
  playerFinishTimeSec: number | null;
  opponentFinishTimeSec: number | null;
  winner: 'player' | 'opponent' | null;
  winReason: 'finish' | 'false-start-dq' | 'opponent-false-start-dq' | 'opponent-left' | null;

  activePrompt: DragStrokePrompt | null;
  nextPromptCooldownSec: number;
  nextPromptId: number;
  nextSide: DragStrokeSide;

  perfectCount: number;
  goodCount: number;
  missCount: number;
  streak: number;
  lastJudgment: DragStrokeJudgment | null;
  lastJudgmentTimer: number;
}

export function createInitialDragSprintState(options?: {
  opponentType?: 'bot' | 'player';
  opponentName?: string;
  countdownSec?: number;
}): DragSprintState {
  const countdownSec =
    options?.countdownSec && options.countdownSec > 0
      ? options.countdownSec
      : DRAG_SPRINT_COUNTDOWN_SEC;

  return {
    stage: 'countdown',
    countdownSec,
    holderReleased: false,
    holderReleaseProgress: 0,
    falseStarts: 0,
    opponentFalseStarts: 0,
    penaltyBannerTimer: 0,
    penaltyBannerText: '',

    playerDistMeters: 0,
    playerSpeedMps: 0,
    playerCrankAngle: 0.35,
    playerSprintAmount: 0,
    playerStumbleTimer: 0,

    opponentDistMeters: 0,
    opponentSpeedMps: 0,
    opponentCrankAngle: 0.35,
    opponentSprintAmount: 0,
    opponentType: options?.opponentType ?? 'bot',
    opponentName: options?.opponentName || 'Keirin Rival Bot',

    launchOpenElapsedSec: 0,
    launchQuality: null,

    raceElapsedSec: 0,
    playerFinishTimeSec: null,
    opponentFinishTimeSec: null,
    winner: null,
    winReason: null,

    activePrompt: null,
    nextPromptCooldownSec: 0.25,
    nextPromptId: 1,
    nextSide: 'left',

    perfectCount: 0,
    goodCount: 0,
    missCount: 0,
    streak: 0,
    lastJudgment: null,
    lastJudgmentTimer: 0,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const DRAG_ACCEL_SCALE_BASELINE = 0.64;

export function normalizeDragAccelRatio(accelScale?: number): number {
  if (typeof accelScale !== 'number' || !Number.isFinite(accelScale) || accelScale <= 0) {
    return 1.0;
  }
  return clamp(accelScale / DRAG_ACCEL_SCALE_BASELINE, 0.45, 2.25);
}

function createNextPrompt(state: DragSprintState): DragStrokePrompt {
  const progressFrac = clamp(state.playerDistMeters / DRAG_SPRINT_DISTANCE_METERS, 0, 1);
  // Crisp ~0.82s window early, tightening subtly to ~0.68s in the final stretch
  const durationSec = 0.84 - progressFrac * 0.16;
  return {
    id: state.nextPromptId,
    side: state.nextSide,
    durationSec,
    elapsedSec: 0,
    progress01: 0,
    perfectMin01: 0.61,
    perfectMax01: 0.87,
    goodMin01: 0.42,
    goodMax01: 0.99,
  };
}

export interface DragInputResult {
  state: DragSprintState;
  event:
    | 'none'
    | 'false-start-restart'
    | 'false-start-dq'
    | 'launch-perfect'
    | 'launch-good'
    | 'stroke-perfect'
    | 'stroke-good'
    | 'stroke-miss';
}

/**
 * Handles player pressing Launch or Left/Right Pedal Stroke button during Drag Sprint.
 */
export function triggerDragSprintAction(
  prev: DragSprintState,
  pressedSide?: DragStrokeSide | 'any',
  options?: { accelScale?: number }
): DragInputResult {
  const tuneRatio = normalizeDragAccelRatio(options?.accelScale);
  if (prev.stage === 'finished') {
    return { state: prev, event: 'none' };
  }

  // Pressing early before countdown reaches 0 triggers False Start penalty & match restart (3 strikes = loss)
  if (prev.stage === 'countdown' && prev.countdownSec > 0) {
    const nextFalseStarts = prev.falseStarts + 1;
    if (nextFalseStarts >= DRAG_SPRINT_MAX_FALSE_STARTS) {
      return {
        state: {
          ...prev,
          stage: 'finished',
          falseStarts: nextFalseStarts,
          holderReleased: false,
          winner: 'opponent',
          winReason: 'false-start-dq',
          penaltyBannerText: `FALSE START ${nextFalseStarts}/${DRAG_SPRINT_MAX_FALSE_STARTS} · DISQUALIFIED`,
          penaltyBannerTimer: 4,
          lastJudgment: 'early',
          lastJudgmentTimer: 1.5,
        },
        event: 'false-start-dq',
      };
    }

    const restarted = createInitialDragSprintState({
      opponentType: prev.opponentType,
      opponentName: prev.opponentName,
      countdownSec: DRAG_SPRINT_COUNTDOWN_SEC,
    });
    restarted.falseStarts = nextFalseStarts;
    restarted.opponentFalseStarts = prev.opponentFalseStarts;
    restarted.penaltyBannerText = `FALSE START PENALTY ${nextFalseStarts}/${DRAG_SPRINT_MAX_FALSE_STARTS} — MATCH RESTARTED`;
    restarted.penaltyBannerTimer = 2.4;
    restarted.lastJudgment = 'early';
    restarted.lastJudgmentTimer = 1.1;
    return {
      state: restarted,
      event: 'false-start-restart',
    };
  }

  // Launch phase right when timer hits 0!
  if (prev.stage === 'launch') {
    const isPerfect = prev.launchOpenElapsedSec <= 0.28;
    const baseLaunchSpeed = isPerfect ? 14.4 : 12.1;
    const launchSpeed = baseLaunchSpeed * (0.85 + 0.15 * tuneRatio);
    const next: DragSprintState = {
      ...prev,
      stage: 'racing',
      holderReleased: true,
      playerSpeedMps: launchSpeed,
      playerSprintAmount: 1.0,
      launchQuality: isPerfect ? 'perfect' : 'good',
      lastJudgment: isPerfect ? 'perfect' : 'good',
      lastJudgmentTimer: 0.75,
      perfectCount: prev.perfectCount + (isPerfect ? 1 : 0),
      goodCount: prev.goodCount + (isPerfect ? 0 : 1),
      streak: isPerfect ? prev.streak + 1 : 0,
      activePrompt: null,
      nextPromptCooldownSec: 0.28,
    };
    return {
      state: next,
      event: isPerfect ? 'launch-perfect' : 'launch-good',
    };
  }

  // Active racing phase: check currently visible pedal stroke prompt
  if (prev.stage === 'racing') {
    const prompt = prev.activePrompt;
    if (!prompt) {
      return { state: prev, event: 'none' };
    }

    const wrongSide =
      pressedSide && pressedSide !== 'any' && pressedSide !== prompt.side;
    const p = prompt.progress01;

    if (!wrongSide && p >= prompt.perfectMin01 && p <= prompt.perfectMax01) {
      const streakBoost = Math.min(1.4, prev.streak * 0.22);
      const maxPerfectSpeed = 25.5 * (0.94 + 0.06 * tuneRatio);
      const nextSpeed = clamp(
        Math.max(prev.playerSpeedMps, 14.5 * (0.94 + 0.06 * tuneRatio)) +
          (2.45 + streakBoost * 0.4) * tuneRatio,
        0,
        maxPerfectSpeed
      );
      return {
        state: {
          ...prev,
          playerSpeedMps: nextSpeed,
          playerSprintAmount: 1.0,
          playerStumbleTimer: 0,
          activePrompt: null,
          nextPromptCooldownSec: 0.16,
          nextSide: prompt.side === 'left' ? 'right' : 'left',
          nextPromptId: prev.nextPromptId + 1,
          perfectCount: prev.perfectCount + 1,
          streak: prev.streak + 1,
          lastJudgment: 'perfect',
          lastJudgmentTimer: 0.65,
        },
        event: 'stroke-perfect',
      };
    }

    if (!wrongSide && p >= prompt.goodMin01 && p <= prompt.goodMax01) {
      const maxGoodSpeed = 22.8 * (0.94 + 0.06 * tuneRatio);
      const nextSpeed = clamp(
        Math.max(prev.playerSpeedMps, 13.5 * (0.94 + 0.06 * tuneRatio)) + 1.15 * tuneRatio,
        0,
        maxGoodSpeed
      );
      return {
        state: {
          ...prev,
          playerSpeedMps: nextSpeed,
          playerSprintAmount: 0.72,
          playerStumbleTimer: 0,
          activePrompt: null,
          nextPromptCooldownSec: 0.18,
          nextSide: prompt.side === 'left' ? 'right' : 'left',
          nextPromptId: prev.nextPromptId + 1,
          goodCount: prev.goodCount + 1,
          lastJudgment: 'good',
          lastJudgmentTimer: 0.55,
        },
        event: 'stroke-good',
      };
    }

    // Misfired / wrong side / far too early -> missed pedal stroke stumble!
    const stumbleSpeed = Math.max(11.0, prev.playerSpeedMps - 2.3);
    return {
      state: {
        ...prev,
        playerSpeedMps: stumbleSpeed,
        playerSprintAmount: 0.2,
        playerStumbleTimer: 0.42,
        activePrompt: null,
        nextPromptCooldownSec: 0.24,
        nextSide: prompt.side === 'left' ? 'right' : 'left',
        nextPromptId: prev.nextPromptId + 1,
        missCount: prev.missCount + 1,
        streak: 0,
        lastJudgment: 'miss',
        lastJudgmentTimer: 0.75,
      },
      event: 'stroke-miss',
    };
  }

  return { state: prev, event: 'none' };
}

/**
 * Advances Drag Sprint simulation by `dt` seconds:
 * - Countdown & holder character release
 * - Player launch window, stroke prompts, miss-stroke stumble, & drag physics
 * - Bot rival pacing (unless overridden by remote PvP opponent updates)
 * - 200m photo finish check
 */
export function stepDragSprint(
  prev: DragSprintState,
  dtRaw: number,
  options?: { isRemoteOpponent?: boolean; accelScale?: number }
): {
  state: DragSprintState;
  holderJustReleased: boolean;
  strokeMissed: boolean;
  justFinished: boolean;
} {
  const dt = Math.max(0, Math.min(0.1, dtRaw));
  const tuneRatio = normalizeDragAccelRatio(options?.accelScale);
  if (prev.stage === 'finished') {
    return {
      state: prev,
      holderJustReleased: false,
      strokeMissed: false,
      justFinished: false,
    };
  }

  const next: DragSprintState = {
    ...prev,
    penaltyBannerTimer: Math.max(0, prev.penaltyBannerTimer - dt),
    lastJudgmentTimer: Math.max(0, prev.lastJudgmentTimer - dt),
    playerStumbleTimer: Math.max(0, prev.playerStumbleTimer - dt),
  };

  let holderJustReleased = false;
  let strokeMissed = false;
  let justFinished = false;

  if (next.stage === 'countdown') {
    next.countdownSec = Math.max(0, next.countdownSec - dt);
    next.holderReleased = false;
    next.holderReleaseProgress = 0;
    if (next.countdownSec <= 0) {
      next.stage = 'launch';
      next.holderReleased = true;
      next.launchOpenElapsedSec = 0;
      holderJustReleased = true;
    }
    return { state: next, holderJustReleased, strokeMissed, justFinished };
  }

  // Animate holder stepping back after releasing the bike at countdown = 0
  if (next.holderReleased && next.holderReleaseProgress < 1) {
    next.holderReleaseProgress = Math.min(1, next.holderReleaseProgress + dt / 0.45);
  }

  next.raceElapsedSec += dt;

  // Launch window (if player hesitates past 0.72s after GO, auto-launch late so match keeps moving)
  if (next.stage === 'launch') {
    next.launchOpenElapsedSec += dt;
    if (next.launchOpenElapsedSec >= 0.72) {
      next.stage = 'racing';
      next.launchQuality = 'late';
      next.playerSpeedMps = 9.4;
      next.playerSprintAmount = 0.45;
      next.lastJudgment = 'miss';
      next.lastJudgmentTimer = 0.6;
      next.nextPromptCooldownSec = 0.12;
    }
  }

  // Active pedal stroke prompt lifecycle
  if (next.stage === 'racing') {
    if (next.activePrompt) {
      const updatedElapsed = next.activePrompt.elapsedSec + dt;
      const p = clamp(updatedElapsed / next.activePrompt.durationSec, 0, 1);
      if (p >= 1) {
        // Missed pedal stroke: lose a bit of ground so rider falls slightly behind same-speed rival
        strokeMissed = true;
        next.activePrompt = null;
        next.missCount += 1;
        next.streak = 0;
        next.lastJudgment = 'miss';
        next.lastJudgmentTimer = 0.75;
        next.playerStumbleTimer = 0.44;
        next.playerSpeedMps = Math.max(11.0, next.playerSpeedMps - 2.35);
        next.playerSprintAmount = 0.25;
        next.nextPromptCooldownSec = 0.2;
        next.nextSide = prev.activePrompt!.side === 'left' ? 'right' : 'left';
        next.nextPromptId += 1;
      } else {
        next.activePrompt = {
          ...next.activePrompt,
          elapsedSec: updatedElapsed,
          progress01: p,
        };
      }
    } else {
      next.nextPromptCooldownSec -= dt;
      if (next.nextPromptCooldownSec <= 0) {
        next.activePrompt = createNextPrompt(next);
      }
    }

    // Smooth player speed recovery & aero decay:
    // Cruise speed matches rival (~18.6 m/s) so missing a stroke leaves you slightly behind at similar speed,
    // while hitting PERFECT timing buttons surges above cruise speed (22-25 m/s) to pull ahead!
    const baseCruise = next.playerStumbleTimer > 0 ? 15.8 : 18.6;
    const targetCruise = baseCruise * (0.94 + 0.06 * tuneRatio);
    const rate =
      next.playerSpeedMps > targetCruise
        ? 1.55
        : 2.8 * tuneRatio;
    next.playerSpeedMps += (targetCruise - next.playerSpeedMps) * Math.min(1, dt * rate);
    next.playerSprintAmount = clamp(
      next.playerSprintAmount + ((next.playerSpeedMps > 19.5 ? 0.95 : 0.45) - next.playerSprintAmount) * Math.min(1, dt * 4),
      0,
      1
    );
    next.playerDistMeters += next.playerSpeedMps * dt;
    next.playerCrankAngle += (next.playerSpeedMps / 0.34) * (15 / 49) * dt;
  } else if (next.stage === 'launch') {
    // Still rolling slightly forward if they haven't launched yet? Hold near line until launch press
    next.playerSpeedMps = 0;
  }

  // Opponent Bot pacing (skip bot overwrite if driven by live PvP WebSocket state)
  if (!options?.isRemoteOpponent) {
    // Competitive bot: clean launch ~12.2 m/s, builds to ~19.4 m/s with slight surge waves
    const wave = Math.sin(next.raceElapsedSec * 2.7) * 0.55;
    const botTargetSpeed =
      next.raceElapsedSec < 0.35
        ? 11.8
        : next.raceElapsedSec < 2.0
        ? 16.4
        : 19.3 + wave;
    next.opponentSpeedMps += (botTargetSpeed - next.opponentSpeedMps) * Math.min(1, dt * 3.2);
    next.opponentDistMeters += next.opponentSpeedMps * dt;
    next.opponentCrankAngle += (next.opponentSpeedMps / 0.34) * (15 / 49) * dt;
    next.opponentSprintAmount = clamp(next.raceElapsedSec < 4 ? 0.85 : 0.65, 0, 1);
  } else {
    // Extrapolate smoothly between PvP network packets
    next.opponentDistMeters += next.opponentSpeedMps * dt;
    next.opponentCrankAngle += (next.opponentSpeedMps / 0.34) * (15 / 49) * dt;
  }

  // Check 200m finish line crossings
  if (next.playerFinishTimeSec === null && next.playerDistMeters >= DRAG_SPRINT_DISTANCE_METERS) {
    next.playerDistMeters = DRAG_SPRINT_DISTANCE_METERS;
    next.playerFinishTimeSec = next.raceElapsedSec;
  }
  if (
    next.opponentFinishTimeSec === null &&
    next.opponentDistMeters >= DRAG_SPRINT_DISTANCE_METERS
  ) {
    next.opponentDistMeters = DRAG_SPRINT_DISTANCE_METERS;
    next.opponentFinishTimeSec = next.raceElapsedSec;
  }

  if (next.playerFinishTimeSec !== null || next.opponentFinishTimeSec !== null) {
    next.stage = 'finished';
    justFinished = true;
    const pTime = next.playerFinishTimeSec ?? Number.POSITIVE_INFINITY;
    const oTime = next.opponentFinishTimeSec ?? Number.POSITIVE_INFINITY;
    next.winner = pTime <= oTime ? 'player' : 'opponent';
    next.winReason = 'finish';
    next.activePrompt = null;
  }

  return { state: next, holderJustReleased, strokeMissed, justFinished };
}
