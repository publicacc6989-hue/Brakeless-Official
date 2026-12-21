import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESUME_COUNTDOWN_MS,
  computeRemainingCountdownSec,
  createDefaultMaintenanceState,
  normalizeMaintenanceState,
  shouldShowMaintenanceOverlay,
  shouldWipeLocalMeshesForEpoch,
} from './maintenanceTypes';

test('maintenance waiting screen blocks non-admin players with no countdown and never blocks admins', () => {
  const waiting = normalizeMaintenanceState({
    active: true,
    phase: 'waiting',
    reason: 'Reloading uploaded bikes',
    meshResetEpoch: 2,
    countdownEndsAt: null,
  });

  assert.equal(shouldShowMaintenanceOverlay(waiting, false), true);
  assert.equal(shouldShowMaintenanceOverlay(waiting, true), false);
  assert.equal(computeRemainingCountdownSec(waiting), 0);
});

test('30-second resume countdown counts down accurately and clears overlay at zero', () => {
  const now = 1_000_000;
  const countdown = normalizeMaintenanceState({
    active: true,
    phase: 'countdown',
    meshResetEpoch: 3,
    countdownEndsAt: now + RESUME_COUNTDOWN_MS,
  });

  assert.equal(computeRemainingCountdownSec(countdown, now), 30);
  assert.equal(computeRemainingCountdownSec(countdown, now + 15_200), 15);
  assert.equal(shouldShowMaintenanceOverlay(countdown, false, now + 29_900), true);
  assert.equal(shouldShowMaintenanceOverlay(countdown, false, now + 30_001), false);
  assert.equal(shouldShowMaintenanceOverlay(countdown, true, now + 5_000), false);
});

test('shouldWipeLocalMeshesForEpoch triggers local IndexedDB wipe only when epoch increases', () => {
  const base = createDefaultMaintenanceState();
  assert.equal(shouldWipeLocalMeshesForEpoch({ ...base, meshResetEpoch: 1 }, 0), true);
  assert.equal(shouldWipeLocalMeshesForEpoch({ ...base, meshResetEpoch: 1 }, 1), false);
  assert.equal(shouldWipeLocalMeshesForEpoch({ ...base, meshResetEpoch: 2 }, 1), true);
});
