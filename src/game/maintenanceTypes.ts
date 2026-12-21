export type MaintenancePhase = 'waiting' | 'countdown';

export interface MaintenanceHoldState {
  active: boolean;
  phase: MaintenancePhase;
  reason: string;
  meshResetEpoch: number;
  countdownEndsAt: number | null;
  updatedAt: string;
}

export const RESUME_COUNTDOWN_MS = 30_000;
export const STORAGE_MESH_RESET_EPOCH_KEY = 'brakeless_mesh_reset_epoch_v1';

export function createDefaultMaintenanceState(): MaintenanceHoldState {
  return {
    active: false,
    phase: 'waiting',
    reason: 'Reloading uploaded bike meshes and assets…',
    meshResetEpoch: 0,
    countdownEndsAt: null,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeMaintenanceState(raw: unknown): MaintenanceHoldState {
  const base = createDefaultMaintenanceState();
  if (!raw || typeof raw !== 'object') return base;
  const rec = raw as Record<string, unknown>;
  const phase: MaintenancePhase = rec.phase === 'countdown' ? 'countdown' : 'waiting';
  const countdownEndsAt =
    typeof rec.countdownEndsAt === 'number' && Number.isFinite(rec.countdownEndsAt)
      ? rec.countdownEndsAt
      : null;
  const meshResetEpoch =
    typeof rec.meshResetEpoch === 'number' && Number.isFinite(rec.meshResetEpoch) && rec.meshResetEpoch >= 0
      ? Math.floor(rec.meshResetEpoch)
      : 0;
  return {
    active: Boolean(rec.active),
    phase,
    reason:
      typeof rec.reason === 'string' && rec.reason.trim().length > 0
        ? rec.reason.trim().slice(0, 240)
        : base.reason,
    meshResetEpoch,
    countdownEndsAt,
    updatedAt:
      typeof rec.updatedAt === 'string' && rec.updatedAt.trim()
        ? rec.updatedAt
        : base.updatedAt,
  };
}

export function computeRemainingCountdownSec(
  state: MaintenanceHoldState | null | undefined,
  nowMs: number = Date.now()
): number {
  if (!state || !state.active || state.phase !== 'countdown' || !state.countdownEndsAt) {
    return 0;
  }
  const diff = state.countdownEndsAt - nowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / 1000);
}

/**
 * Admins are never locked out by the maintenance hold so they can re-import
 * backups and click "Start 30s Resume Countdown".
 */
export function shouldShowMaintenanceOverlay(
  state: MaintenanceHoldState | null | undefined,
  viewerIsDev: boolean,
  nowMs: number = Date.now()
): boolean {
  if (viewerIsDev || !state || !state.active) return false;
  if (state.phase === 'countdown') {
    return computeRemainingCountdownSec(state, nowMs) > 0;
  }
  return true;
}

export function shouldWipeLocalMeshesForEpoch(
  state: MaintenanceHoldState | null | undefined,
  lastSeenEpoch: number
): boolean {
  if (!state) return false;
  return state.meshResetEpoch > lastSeenEpoch;
}
