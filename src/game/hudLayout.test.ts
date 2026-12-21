import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_HUD_LAYOUT,
  HUD_BUTTON_IDS,
  HUD_MAX_OPACITY,
  HUD_MAX_PCT,
  HUD_MAX_SCALE,
  HUD_MIN_OPACITY,
  HUD_MIN_PCT,
  HUD_MIN_SCALE,
  cloneHudLayout,
  getHudButtonInlineStyle,
  isHudLayoutModified,
  normalizeHudLayout,
} from './hudLayout';

test('normalizeHudLayout clamps out-of-range coordinates, scale, and opacity', () => {
  const norm = normalizeHudLayout({
    pedal: { xPct: 180, yPct: -40, scale: 9, opacity: -1 },
    sprint: { xPct: -10, yPct: 120, scale: 0.1, opacity: 3 },
  });
  assert.equal(norm.pedal.xPct, HUD_MAX_PCT);
  assert.equal(norm.pedal.yPct, HUD_MIN_PCT);
  assert.equal(norm.pedal.scale, HUD_MAX_SCALE);
  assert.equal(norm.pedal.opacity, HUD_MIN_OPACITY);

  assert.equal(norm.sprint.xPct, HUD_MIN_PCT);
  assert.equal(norm.sprint.yPct, HUD_MAX_PCT);
  assert.equal(norm.sprint.scale, HUD_MIN_SCALE);
  assert.equal(norm.sprint.opacity, HUD_MAX_OPACITY);

  for (const id of HUD_BUTTON_IDS) {
    assert.ok(Number.isFinite(norm[id].xPct));
    assert.ok(Number.isFinite(norm[id].yPct));
  }
});

test('isHudLayoutModified detects unchanged defaults vs moved button', () => {
  const copy = cloneHudLayout(DEFAULT_HUD_LAYOUT);
  assert.equal(isHudLayoutModified(null), false);
  assert.equal(isHudLayoutModified(copy), false);

  copy.hop.yPct = 55;
  assert.equal(isHudLayoutModified(copy), true);
});

test('getHudButtonInlineStyle returns centered transform and opacity', () => {
  const style = getHudButtonInlineStyle({ xPct: 25, yPct: 75, scale: 1.2, opacity: 0.8 });
  assert.equal(style.left, '25%');
  assert.equal(style.top, '75%');
  assert.equal(style.transform, 'translate(-50%, -50%) scale(1.2)');
  assert.equal(style.opacity, 0.8);
});
