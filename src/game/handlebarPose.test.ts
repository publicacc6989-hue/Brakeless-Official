import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEV_CHARACTER_DEFAULT_FRAME_KEY,
  DEV_SPRINT_DEFAULT_FRAME_KEY,
  classifyHandlebarPoseType,
  createDefaultDevCharacterRigConfig,
  createDefaultDevSprintRigConfig,
  makeHandlebarPoseRigKey,
  normalizeDevCharacterRigConfig,
  normalizeDevSprintRigConfig,
  resolveCharacterRigConfigForFrameAndBar,
  resolveSprintRigConfigForFrameAndBar,
} from './devStudioMath';

test('classifyHandlebarPoseType distinguishes dropbar, bullhorn, and straight bar', () => {
  assert.equal(
    classifyHandlebarPoseType({ category: 'fixie', handlebar: 'dropbar-2-velobike-skat' }),
    'dropbar'
  );
  assert.equal(
    classifyHandlebarPoseType({ category: 'fixie', handlebar: 'bullhorn-1' }),
    'bullhorn'
  );
  assert.equal(
    classifyHandlebarPoseType({
      category: 'fixie',
      handlebar: 'custom',
      customName: 'Wide Riser Flat Bar',
    }),
    'straight'
  );
  assert.equal(
    classifyHandlebarPoseType({ category: 'mtb', mtbHandlebar: 'custom' }),
    'straight'
  );
});

test('resolveSprintRigConfigForFrameAndBar prioritizes frame+bar, then default+bar, then frame, then chassis', () => {
  const fixieDef = normalizeDevSprintRigConfig({ ...createDefaultDevSprintRigConfig(), swaySpeed: 1.0 });
  const mtbDef = normalizeDevSprintRigConfig({ ...createDefaultDevSprintRigConfig(), swaySpeed: 0.7 });
  const bullhornDef = normalizeDevSprintRigConfig({ ...createDefaultDevSprintRigConfig(), swaySpeed: 1.45 });
  const bikeDrop = normalizeDevSprintRigConfig({ ...createDefaultDevSprintRigConfig(), swaySpeed: 1.75 });
  const bikeFallback = normalizeDevSprintRigConfig({ ...createDefaultDevSprintRigConfig(), swaySpeed: 1.25 });

  const byBike = {
    'stock:tsunami-snm100': bikeFallback,
    [makeHandlebarPoseRigKey(DEV_SPRINT_DEFAULT_FRAME_KEY, 'bullhorn')]: bullhornDef,
    [makeHandlebarPoseRigKey('stock:tsunami-snm100', 'dropbar')]: bikeDrop,
  };

  assert.equal(
    resolveSprintRigConfigForFrameAndBar('stock:tsunami-snm100', 'dropbar', 'fixie', fixieDef, mtbDef, byBike).swaySpeed,
    1.75
  );
  assert.equal(
    resolveSprintRigConfigForFrameAndBar('stock:tsunami-snm100', 'bullhorn', 'fixie', fixieDef, mtbDef, byBike).swaySpeed,
    1.45
  );
  assert.equal(
    resolveSprintRigConfigForFrameAndBar('stock:tsunami-snm100', 'straight', 'fixie', fixieDef, mtbDef, byBike).swaySpeed,
    1.25
  );
  assert.equal(
    resolveSprintRigConfigForFrameAndBar('stock:unknown', 'straight', 'mtb', fixieDef, mtbDef, byBike).swaySpeed,
    0.7
  );
});

test('resolveCharacterRigConfigForFrameAndBar prioritizes frame+bar, then default+bar, then frame, then global', () => {
  const globalDef = normalizeDevCharacterRigConfig({
    ...createDefaultDevCharacterRigConfig(),
    handReachOffset: 0,
  });
  const straightDef = normalizeDevCharacterRigConfig({
    ...createDefaultDevCharacterRigConfig(),
    handReachOffset: -0.05,
  });
  const frameBullhorn = normalizeDevCharacterRigConfig({
    ...createDefaultDevCharacterRigConfig(),
    handReachOffset: 0.08,
  });
  const byBike = {
    [makeHandlebarPoseRigKey(DEV_CHARACTER_DEFAULT_FRAME_KEY, 'straight')]: straightDef,
    [makeHandlebarPoseRigKey('stock:tsunami-snm100', 'bullhorn')]: frameBullhorn,
  };

  assert.equal(
    resolveCharacterRigConfigForFrameAndBar('stock:tsunami-snm100', 'bullhorn', globalDef, byBike).handReachOffset,
    0.08
  );
  assert.equal(
    resolveCharacterRigConfigForFrameAndBar('stock:tsunami-snm100', 'straight', globalDef, byBike).handReachOffset,
    -0.05
  );
  assert.equal(
    resolveCharacterRigConfigForFrameAndBar('stock:tsunami-snm100', 'dropbar', globalDef, byBike).handReachOffset,
    0
  );
});
