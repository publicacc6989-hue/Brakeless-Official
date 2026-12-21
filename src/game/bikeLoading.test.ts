import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  evaluateBikeAssetLoading,
  getLiveBikeAssetLoadingSnapshot,
} from './bikeLoading';
import {
  clearDevImportedPartLoadErrors,
  registerParsedDevModelTemplate,
  resolveRequiredDevMeshPartsForConfig,
  setRegisteredDevBikeProfiles,
} from './devCustomModels';
import { DEFAULT_BIKE_CONFIG, type BikeConfig } from './types';
import type {
  DevCustomBikeSpec,
  DevCustomPartSpec,
  DevCustomWheelsetSpec,
  DevImportedPartSpec,
} from './devStudioTypes';

function makePart(
  overrides: Partial<DevImportedPartSpec> & { id: string; slot: DevImportedPartSpec['slot'] }
): DevImportedPartSpec {
  return {
    name: overrides.name ?? overrides.id,
    format: overrides.format ?? 'glb',
    payloadData: overrides.payloadData ?? '',
    payloadUrl: overrides.payloadUrl ?? `/api/dev/assets/${overrides.id}.glb`,
    transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
    replaceStockSlot: overrides.replaceStockSlot ?? true,
    ...overrides,
  };
}

function makeDevBike(id: string, parts: DevImportedPartSpec[], deletedParts?: string[]): DevCustomBikeSpec {
  return {
    id,
    name: `Custom Bike ${id}`,
    chassis: 'fixie',
    price: 0,
    available: true,
    importedParts: parts,
    deletedParts: deletedParts ?? [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  } as DevCustomBikeSpec;
}

function makeConfig(overrides: Partial<BikeConfig>): BikeConfig {
  return {
    ...DEFAULT_BIKE_CONFIG,
    ...overrides,
  };
}

test('evaluateBikeAssetLoading blocks when any custom mesh item is still loading', () => {
  const cfg = makeConfig({
    category: 'fixie',
    frameset: 'tsunami-snm100',
    devBikeId: 'bike-carbon-pro',
  });

  const snap = evaluateBikeAssetLoading(cfg, {
    tsunamiGlbLoaded: false, // Ignored because devBikeId is active
    nandorGlbLoaded: false,
    jayjoGlbLoaded: true,
    mtbForkLoaded: {},
    cockpitLoaded: { 'stem-1': true, 'dropbar-2-velobike-skat': true },
    customFrameName: 'Carbon Track Pro',
    customMeshItems: [
      { id: 'dev-mesh:f1', label: 'Carbon Frame (GLB)', kind: 'frame', loaded: true },
      { id: 'dev-mesh:w1', label: 'Aero Front Wheel (GLB)', kind: 'wheel', loaded: false },
    ],
  });

  assert.equal(snap.ready, false);
  assert.equal(snap.hasCustomMeshes, true);
  assert.equal(snap.hasFailedItems, false);
  assert.equal(snap.frameLabel, 'Carbon Track Pro');
  assert.equal(snap.items.some((i) => i.id === 'tsunami-snm100'), false);
  assert.equal(snap.pendingLabel, 'Loading Aero Front Wheel (GLB)…');
  assert.equal(snap.loadedCount, 4);
  assert.equal(snap.totalCount, 5);
});

test('evaluateBikeAssetLoading surfaces failed custom mesh items without hanging as loading', () => {
  const cfg = makeConfig({ category: 'fixie', frameset: 'tsunami-snm100' });
  const snap = evaluateBikeAssetLoading(cfg, {
    tsunamiGlbLoaded: true,
    nandorGlbLoaded: false,
    jayjoGlbLoaded: true,
    mtbForkLoaded: {},
    cockpitLoaded: { 'stem-1': true, 'dropbar-2-velobike-skat': true },
    customMeshItems: [
      {
        id: 'dev-mesh:bad-bar',
        label: 'Broken Bar (OBJ)',
        kind: 'cockpit',
        loaded: false,
        failed: true,
        error: 'Mesh file not found (Broken Bar)',
      },
    ],
  });

  assert.equal(snap.ready, false);
  assert.equal(snap.hasFailedItems, true);
  assert.equal(snap.hasCustomMeshes, true);
  assert.equal(snap.failedMessage, 'Mesh file not found (Broken Bar)');
  assert.equal(snap.pendingLabel, 'Mesh file not found (Broken Bar)');
});

test('resolveRequiredDevMeshPartsForConfig collects frameset, stock override, wheelset, and all custom parts while skipping deleted/catalog duplicates', () => {
  const framePart = makePart({ id: 'p-frame', name: 'Track Frame', slot: 'frame' });
  const deletedPart = makePart({ id: 'p-del', name: 'Old Fork', slot: 'fork' });
  const managedDupPart = makePart({
    id: 'p-managed-dup',
    name: 'Dup Wheel',
    slot: 'frontWheel',
    catalogPartId: 'ws-aero',
  });
  const frontWheel = makePart({ id: 'p-wf', name: 'Aero Front', slot: 'frontWheel' });
  const rearWheel = makePart({ id: 'p-wr', name: 'Aero Rear', slot: 'rearWheel' });
  const forkPart = makePart({ id: 'p-fork', name: 'Carbon Fork', slot: 'fork' });
  const crankPart = makePart({ id: 'p-crank', name: 'Rotor Crank', slot: 'crankset' });
  const pedalPart = makePart({ id: 'p-ped', name: 'Clipless', slot: 'pedals' });
  const barPart = makePart({ id: 'p-bar', name: 'Bullhorn Pro', slot: 'handlebar' });
  const stemPart = makePart({ id: 'p-stem', name: 'CNC Stem', slot: 'stem' });
  const extraPart = makePart({ id: 'p-extra', name: 'Aero Bottle', slot: 'accessory' });

  const customWs: DevCustomWheelsetSpec = {
    id: 'ws-aero',
    name: 'Aero 88',
    chassis: 'fixie',
    price: 0,
    available: true,
    frontWheelPart: frontWheel,
    rearWheelPart: rearWheel,
  } as DevCustomWheelsetSpec;

  const customParts: DevCustomPartSpec[] = [
    { id: 'cp-fork', name: 'Carbon Fork', category: 'fork', chassis: 'fixie', part: forkPart } as DevCustomPartSpec,
    { id: 'cp-crank', name: 'Rotor Crank', category: 'crankset', chassis: 'fixie', part: crankPart } as DevCustomPartSpec,
    { id: 'cp-ped', name: 'Clipless', category: 'pedals', chassis: 'all', part: pedalPart } as DevCustomPartSpec,
    { id: 'cp-bar', name: 'Bullhorn Pro', category: 'handlebar', chassis: 'fixie', part: barPart } as DevCustomPartSpec,
    { id: 'cp-stem', name: 'CNC Stem', category: 'stem', chassis: 'all', part: stemPart } as DevCustomPartSpec,
    { id: 'cp-extra', name: 'Aero Bottle', category: 'part', chassis: 'all', part: extraPart } as DevCustomPartSpec,
  ];

  setRegisteredDevBikeProfiles({
    customBikes: [makeDevBike('bike-1', [framePart, deletedPart, managedDupPart], ['imported:p-del'])],
    stockBikeOverrides: {},
    customWheelsets: [customWs],
    customParts,
  });

  const cfg = makeConfig({
    category: 'fixie',
    devBikeId: 'bike-1',
    wheelset: 'custom:ws-aero',
    fixieFork: 'custom:cp-fork',
    crankset: 'custom:cp-crank',
    pedalStyle: 'custom:cp-ped',
    handlebar: 'custom:cp-bar',
    stem: 'custom:cp-stem',
    extraCustomParts: ['cp-extra'],
  });

  const required = resolveRequiredDevMeshPartsForConfig(cfg);
  const ids = required.map((r) => r.part.id);

  assert.deepEqual(ids, [
    'p-frame',
    'p-wf',
    'p-wr',
    'p-fork',
    'p-crank',
    'p-ped',
    'p-bar',
    'p-stem',
    'p-extra',
  ]);
  assert.equal(ids.includes('p-del'), false);
  assert.equal(ids.includes('p-managed-dup'), false);

  // Clean up test registry
  setRegisteredDevBikeProfiles({
    customBikes: [],
    stockBikeOverrides: {},
    customWheelsets: [],
    customParts: [],
  });
});

test('getLiveBikeAssetLoadingSnapshot skips empty non-loadable metadata parts and marks cached parts loaded', () => {
  clearDevImportedPartLoadErrors();
  const emptyMetaPart = makePart({
    id: 'p-empty-meta',
    name: 'Placeholder',
    slot: 'accessory',
    payloadData: '',
    payloadUrl: '',
  });
  const realPart = makePart({
    id: 'p-real-mesh',
    name: 'Real Saddle',
    slot: 'saddle',
    payloadUrl: '/api/dev/assets/real-saddle.glb',
  });

  setRegisteredDevBikeProfiles({
    customBikes: [],
    stockBikeOverrides: {
      'tsunami-snm100': makeDevBike('tsunami-snm100', [emptyMetaPart, realPart]),
    },
    customWheelsets: [],
    customParts: [],
  });

  const cfg = makeConfig({ category: 'fixie', frameset: 'tsunami-snm100' });
  const before = getLiveBikeAssetLoadingSnapshot(cfg);
  assert.equal(before.items.some((i) => i.id === 'dev-mesh:p-empty-meta'), false);
  assert.equal(before.items.some((i) => i.id === 'dev-mesh:p-real-mesh' && !i.loaded), true);
  assert.equal(before.hasCustomMeshes, true);

  registerParsedDevModelTemplate('p-real-mesh', new THREE.Group());
  const after = getLiveBikeAssetLoadingSnapshot(cfg);
  assert.equal(after.items.some((i) => i.id === 'dev-mesh:p-real-mesh' && i.loaded), true);
  assert.equal(after.hasCustomMeshes, false);

  setRegisteredDevBikeProfiles({
    customBikes: [],
    stockBikeOverrides: {},
    customWheelsets: [],
    customParts: [],
  });
});
