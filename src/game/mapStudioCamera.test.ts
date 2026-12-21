import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAP_STUDIO_MOVE_SPEED,
  DEFAULT_MAP_STUDIO_SCROLL_SPEED,
  MAX_MAP_STUDIO_MOVE_SPEED,
  MAX_MAP_STUDIO_SCROLL_SPEED,
  MIN_MAP_STUDIO_MOVE_SPEED,
  MIN_MAP_STUDIO_SCROLL_SPEED,
  computeMapStudioFlyDelta,
  computeMapStudioScrollDelta,
  normalizeMapStudioCameraSettings,
} from './mapStudioCamera';

test('normalizeMapStudioCameraSettings clamps speed ranges and falls back safely', () => {
  const hi = normalizeMapStudioCameraSettings({ moveSpeed: 9999, scrollSpeed: 99 });
  assert.equal(hi.moveSpeed, MAX_MAP_STUDIO_MOVE_SPEED);
  assert.equal(hi.scrollSpeed, MAX_MAP_STUDIO_SCROLL_SPEED);

  const lo = normalizeMapStudioCameraSettings({ moveSpeed: -5, scrollSpeed: 0 });
  assert.equal(lo.moveSpeed, MIN_MAP_STUDIO_MOVE_SPEED);
  assert.equal(lo.scrollSpeed, MIN_MAP_STUDIO_SCROLL_SPEED);

  const def = normalizeMapStudioCameraSettings(null);
  assert.equal(def.moveSpeed, DEFAULT_MAP_STUDIO_MOVE_SPEED);
  assert.equal(def.scrollSpeed, DEFAULT_MAP_STUDIO_SCROLL_SPEED);
});

test('computeMapStudioFlyDelta moves along XZ look vector, Q/E vertical, and Shift boost', () => {
  const fwd = computeMapStudioFlyDelta({
    forward: 1,
    strafe: 0,
    vertical: 0,
    lookDir: [0, 0, -1],
    moveSpeed: 20,
    boost: false,
    dt: 0.5,
  });
  assert.deepEqual(fwd, [0, 0, -10]);

  const right = computeMapStudioFlyDelta({
    forward: 0,
    strafe: 1,
    vertical: 0,
    lookDir: [0, 0, -1],
    moveSpeed: 20,
    boost: false,
    dt: 0.5,
  });
  assert.deepEqual(right, [10, 0, 0]);

  const upBoost = computeMapStudioFlyDelta({
    forward: 0,
    strafe: 0,
    vertical: 1,
    lookDir: [0, 0, -1],
    moveSpeed: 20,
    boost: true,
    dt: 0.5,
  });
  assert.equal(upBoost[1], 22);
});

test('computeMapStudioScrollDelta pushes forward on scroll up and scales with scrollSpeed', () => {
  const d1 = computeMapStudioScrollDelta(-100, [0, 0, -1], 1.0);
  assert.equal(d1[2], -8.5);
  const d2 = computeMapStudioScrollDelta(-100, [0, 0, -1], 2.0);
  assert.equal(d2[2], -17);
  const dBack = computeMapStudioScrollDelta(100, [0, 0, -1], 1.0);
  assert.equal(dBack[2], 8.5);
});
