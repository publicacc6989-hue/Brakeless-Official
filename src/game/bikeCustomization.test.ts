import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getEffectiveFrameSwatchesForDevBike,
  isBikeFinishDisabled,
  isBikeFrameColorsDisabled,
  normalizeCustomFrameColorVariants,
  normalizeDevCustomBikeSpec,
} from './devStudioMath.ts';

const SAMPLE_PALETTE = [
  { name: 'Crimson Red', hex: '#dc2626' },
  { name: 'Obsidian Black', hex: '#1c1917' },
  { name: 'Sky Blue', hex: '#0284c7' },
];

test('isBikeFinishDisabled and isBikeFrameColorsDisabled reflect bike flags cleanly', () => {
  assert.equal(isBikeFinishDisabled(null), false);
  assert.equal(isBikeFrameColorsDisabled(undefined), false);
  assert.equal(isBikeFinishDisabled({ disableFinish: true }), true);
  assert.equal(isBikeFrameColorsDisabled({ disableFrameColors: true }), true);
});

test('normalizeCustomFrameColorVariants deduplicates hexes and filters invalid entries', () => {
  const vars = normalizeCustomFrameColorVariants([
    { name: 'Pearl Mint', hex: '#34D399' },
    { name: 'Duplicate Mint', hex: '#34d399' },
    { name: 'Bad Hex', hex: 'not-a-hex' },
    { name: '', hex: '#F59E0B' },
  ]);
  assert.deepEqual(vars, [
    { name: 'Pearl Mint', hex: '#34d399' },
    { name: '#F59E0B', hex: '#f59e0b' },
  ]);
});

test('getEffectiveFrameSwatchesForDevBike hides swatches when disabled and merges custom variants', () => {
  assert.deepEqual(
    getEffectiveFrameSwatchesForDevBike(SAMPLE_PALETTE, {
      disableFrameColors: true,
      frameColor: '#dc2626',
      accentColor: '#f59e0b',
      compatibleParts: {},
    }),
    []
  );

  const merged = getEffectiveFrameSwatchesForDevBike(SAMPLE_PALETTE, {
    frameColor: '#34d399',
    accentColor: '#f59e0b',
    customFrameColorVariants: [{ name: 'Jade Pearl', hex: '#34d399' }],
    compatibleParts: {
      frameColors: ['#34d399', '#1c1917'],
    },
  });
  assert.deepEqual(merged, [
    { name: 'Jade Pearl', hex: '#34d399' },
    { name: 'Obsidian Black', hex: '#1c1917' },
  ]);
});

test('normalizeDevCustomBikeSpec preserves disableFinish, disableFrameColors, and customFrameColorVariants', () => {
  const norm = normalizeDevCustomBikeSpec({
    id: 'test-bike',
    name: 'Test Frame',
    chassis: 'fixie',
    baseFramesetId: 'tsunami-snm100',
    frameColor: '#112233',
    accentColor: '#f59e0b',
    disableFinish: true,
    disableFrameColors: true,
    customFrameColorVariants: [{ name: 'Midnight Navy', hex: '#112233' }],
    importedParts: [],
    compatibleParts: {},
  });
  assert.ok(norm);
  assert.equal(norm.disableFinish, true);
  assert.equal(norm.disableFrameColors, true);
  assert.deepEqual(norm.customFrameColorVariants, [{ name: 'Midnight Navy', hex: '#112233' }]);
});
