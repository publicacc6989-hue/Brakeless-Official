import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import {
  applyAvailabilityBatch,
  applyDevBikeToBikeConfig,
  applyPricingBatch,
  applyStockLimitsBatch,
  buildCatalogItems,
  buildCompoundVariantKey,
  buildEffectivePricingMap,
  bumpSemverVersion,
  CODED_FEATURE_CATALOG,
  cloneDevCharacterRigConfig,
  cloneDevSprintRigConfig,
  createDefaultDevCameraRigConfig,
  createDefaultDevCharacterRigConfig,
  createDefaultDevSprintRigConfig,
  createDefaultDevStudioState,
  createDefaultMapHdriSpec,
  createNewDevBikeSpec,
  createNewDevCustomPartSpec,
  createNewDevWheelsetSpec,
  createStockOverrideBikeSpec,
  DEFAULT_CATALOG_PRICES,
  DEFAULT_FRAME_TUNE_HOP_HEIGHT_M,
  DEFAULT_FRAME_TUNE_WHEELIE_ANGLE_DEG,
  DEV_CHARACTER_DEFAULT_FRAME_KEY,
  extractCustomAssetsFromBike,
  finalizeNewDevBikeSpec,
  formatCatalogPrice,
  formatVersionBadge,
  getCompatibilityOptionsForChassis,
  getBikeTuneFrameKeyForConfig,
  getCustomPartCatalogId,
  getCustomWheelsetCatalogId,
  getDefaultCatalogPrice,
  getItemStockInfo,
  getOppositeSprintPointId,
  getPrimaryVariantKeyForSlot,
  hasCustomCharacterRigForFrame,
  doesAvailabilityUpdateAffectPlayers,
  getVisibleColorSwatchesForDevBike,
  isCatalogItemAvailable,
  isCatalogItemAvailableForUser,
  isCompatCategoryRestricted,
  isDeveloperAccount,
  isPartCompatibleWithDevBike,
  listAllTunableFrames,
  MAX_CATALOG_PRICE,
  MAX_FRAME_TUNE_HOP_HEIGHT_M,
  MAX_FRAME_TUNE_WHEELIE_ANGLE_DEG,
  MIN_FRAME_TUNE_HOP_HEIGHT_M,
  MIN_FRAME_TUNE_WHEELIE_ANGLE_DEG,
  mirrorAllSprintPointsFromSide,
  normalizeAudienceAvailability,
  normalizeCatalogPrice,
  normalizeDevBikeTuneSpec,
  normalizeDevBikeTunesMap,
  normalizeDevCharacterRigConfig,
  normalizeDevCustomBikeSpec,
  normalizeDevImportedPartSpec,
  normalizeDevMapHdriMap,
  normalizeDevMapHdriSpec,
  normalizeDevSprintRigConfig,
  normalizeDevWheelsetSpec,
  normalizeVariantRuleKey,
  resolveCatalogItemPrice,
  resolveCharacterRigConfigForFrame,
  resolveDevBikeSlotTransforms,
  resolveDevSprintRigConfig,
  resolveFrameAccelFactor,
  resolveFrameHopHeightM,
  resolveFrameWeightKg,
  resolveFrameWheelieAngleDeg,
  toPublicDevState,
  updateSprintRigPointWithMirror,
  VALID_DEV_MAP_IDS,
  verifyDevSecondCode,
} from './devStudioMath';
import { autoDetectRigFromObject } from './customCharacterRig';
import { DEV_UPDATE_LOADING_MIN_MS } from './devStudioTypes';
import { computeSprintTopSpeedCadenceScale } from './chainMath';
import { buildRiderRig } from './riderRig';
import {
  clampHeadMoveOffset,
  computeCyclistHandFrame,
  curlCyclistHandsInGeometry,
  evaluateBentSpineLocal,
  instantiateRiggedJayJo,
  MAX_HEAD_OFFSET_MAG_M,
  SPINE_SEG_RATIOS,
} from './jayjoCharacterGlb';
import {
  advanceFixieSwayPhase,
  clampChestMountFov,
  computeEffectiveBikeAccelScale,
  computeSprintSwayTarget,
  FIXIE_SPRINT_SWAY_BASE_RAD,
  getSprintSwayDampRate,
  MAX_FIXIE_SPRINT_SWAY_RAD,
  MTB_SPRINT_SWAY_BASE_RAD,
  stepSprintIntensity,
} from './rideMath';
import { stepAlleycatPhysics } from './alleycatMath';
import {
  adminGrantCash,
  awardProgressionFromRun,
  DEFAULT_PLAYER_CASH,
  DEFAULT_PLAYER_PROGRESSION,
  findDuplicateLimitedBikes,
  isItemOwnedOrFree,
  mergePlayerProgressionData,
  normalizePlayerProgression,
  purchaseCatalogItem,
} from './playerStats';
import { normalizeBikeConfig } from './bikeBuilds';
import {
  applyDevPartTransformsToBuiltBike,
  mountDevBikeImportedParts,
  mountSelectedCustomPartsForConfig,
  inspectGroupSubNodes,
  parseDevModelAsset,
  registerParsedDevModelTemplate,
  setRegisteredDevBikeProfiles,
} from './devCustomModels';
import { tagSlotSubMeshes } from './bikeBuilder';
import {
  ensureGeometryMapsSupported,
  standardizePbrHierarchy,
  standardizePbrMaterial,
} from './smoothShading';
import { LocalAccountStore } from './accountStore';
import { DevStudioStore } from './devStudioStore';
import { computeCompactSkyCubeFaceSize } from './devHdriSky';
import { DEFAULT_BIKE_CONFIG } from './types';

test('isDeveloperAccount enforces username kaito + account code CHUCKWRKS', () => {
  assert.equal(isDeveloperAccount({ username: 'kaito', betaCode: 'CHUCKWRKS' }), true);
  assert.equal(isDeveloperAccount({ username: 'Kaito', betaCode: 'CHUCKWRKS' }), true);
  assert.equal(isDeveloperAccount({ username: 'kaito', betaCode: 'chuckwrks' }), true);
  assert.equal(isDeveloperAccount({ username: 'Kaito', betaCode: 'CHUCK-WRKS' }), true);

  assert.equal(isDeveloperAccount({ username: 'Kaito', betaCode: 'OTHERCODE' }), false);
  assert.equal(isDeveloperAccount({ username: 'RiderOne', betaCode: 'CHUCKWRKS' }), false);
  assert.equal(isDeveloperAccount(null), false);
  assert.equal(isDeveloperAccount(undefined), false);
});

test('verifyDevSecondCode requires an explicit exact passcode with no embedded default', () => {
  assert.equal(verifyDevSecondCode('StudioKey99', 'StudioKey99'), true);
  assert.equal(verifyDevSecondCode(' StudioKey99 ', 'StudioKey99'), true);
  assert.equal(verifyDevSecondCode('studiokey99', 'StudioKey99'), false);
  assert.equal(verifyDevSecondCode('StudioKey99', 'OTHER'), false);
  assert.equal(verifyDevSecondCode('', 'StudioKey99'), false);
  assert.equal(verifyDevSecondCode('StudioKey99', ''), false);
  assert.equal(verifyDevSecondCode('StudioKey99'), false);
  assert.equal(verifyDevSecondCode(null, 'StudioKey99'), false);
});

test('bumpSemverVersion and formatVersionBadge start at V1.0.0 and handle major/minor bumps', () => {
  assert.equal(formatVersionBadge('1.0.0'), 'V1.0.0');
  assert.equal(bumpSemverVersion('1.0.0', 'minor'), '1.0.1');
  assert.equal(bumpSemverVersion('1.0.1', 'minor'), '1.0.2');
  assert.equal(bumpSemverVersion('1.0.2', 'major'), '1.1.0');
  assert.equal(bumpSemverVersion('1.1.0', 'major'), '1.2.0');
  assert.equal(formatVersionBadge(bumpSemverVersion('1.0.0', 'major')), 'V1.1.0');
});

test('finalizeNewDevBikeSpec forces newly finished custom bikes unavailable until enabled', () => {
  const draftFixie = createNewDevBikeSpec({ name: 'NJS Concept', chassis: 'fixie' });
  assert.equal(draftFixie.chassis, 'fixie');
  assert.equal(draftFixie.available, false);

  const edited = { ...draftFixie, available: true };
  const finalized = finalizeNewDevBikeSpec(edited);
  assert.equal(finalized.available, false);

  const draftMtb = createNewDevBikeSpec({ name: 'Downhill Proto', chassis: 'mtb' });
  assert.equal(draftMtb.chassis, 'mtb');
  assert.equal(draftMtb.baseFramesetId, 'elves-nandor');
  assert.equal(draftMtb.available, false);
});

test('normalizeAudienceAvailability and applyAvailabilityBatch handle Dev vs Players scopes', () => {
  assert.deepEqual(normalizeAudienceAvailability(true), { dev: true, players: true });
  assert.deepEqual(normalizeAudienceAvailability(false), { dev: false, players: false });
  assert.deepEqual(normalizeAudienceAvailability({ dev: true, players: false }), {
    dev: true,
    players: false,
  });

  const baseState = createDefaultDevStudioState('2026-01-01T00:00:00.000Z');
  const devBike = finalizeNewDevBikeSpec(
    createNewDevBikeSpec({ id: 'dev-proto-1', name: 'Proto Track', chassis: 'fixie' })
  );
  baseState.customBikes = [devBike];
  baseState.availability[`bike:dev:${devBike.id}`] = { dev: false, players: false };

  // Before turning on, neither Dev nor Players get the dev bike
  const beforeDevPublic = toPublicDevState(baseState, true);
  const beforePlayersPublic = toPublicDevState(baseState, false);
  assert.equal(beforeDevPublic.customBikes.length, 0);
  assert.equal(beforePlayersPublic.customBikes.length, 0);
  assert.equal(
    isCatalogItemAvailableForUser(beforeDevPublic.availability, `bike:dev:${devBike.id}`, true, false),
    false
  );

  // Batch update: enable custom bike ONLY for Dev, disable Frame Builder ONLY for Players
  const applied = applyAvailabilityBatch(baseState.availability, baseState.customBikes, {
    [`bike:dev:${devBike.id}`]: { dev: true, players: false },
    'feature:frame-builder': { players: false },
    'feature:map-alleycat': false,
  });

  assert.equal(applied.changedCount, 3);
  assert.equal(applied.customBikes[0].available, true);
  assert.deepEqual(applied.availability['feature:frame-builder'], {
    dev: true,
    players: false,
  });
  assert.deepEqual(applied.availability['feature:map-alleycat'], {
    dev: false,
    players: false,
  });

  const nextState = {
    ...baseState,
    availability: applied.availability,
    customBikes: applied.customBikes,
  };
  const afterDevPublic = toPublicDevState(nextState, true);
  const afterPlayersPublic = toPublicDevState(nextState, false);

  // Dev sees the custom bike & Frame Builder; Players see neither
  assert.equal(afterDevPublic.customBikes.length, 1);
  assert.equal(afterPlayersPublic.customBikes.length, 0);
  assert.equal(
    isCatalogItemAvailableForUser(afterDevPublic.availability, 'feature:frame-builder', true, true),
    true
  );
  assert.equal(
    isCatalogItemAvailableForUser(afterPlayersPublic.availability, 'feature:frame-builder', false, true),
    false
  );
  assert.equal(isCatalogItemAvailable(afterPlayersPublic.availability, 'feature:frame-builder', true), false);

  const catalog = buildCatalogItems(applied.availability, applied.customBikes);
  const protoItem = catalog.find((c) => c.id === `bike:dev:${devBike.id}`);
  assert.ok(protoItem && protoItem.availableForDev && !protoItem.availableForPlayers && protoItem.isDevCustom);
  for (const codedFeature of CODED_FEATURE_CATALOG) {
    assert.ok(catalog.some((c) => c.id === codedFeature.id), `missing feature ${codedFeature.id}`);
  }
});

test('applyDevBikeToBikeConfig auto-fits parts and clamps incompatible equipment cleanly', () => {
  const devBike = createNewDevBikeSpec({
    id: 'dev-restricted',
    name: 'Restricted Aero',
    chassis: 'fixie',
  });
  devBike.frameColor = '#22c55e';
  devBike.accentColor = '#f59e0b';
  devBike.fitment = { stemY: 0.045, handlebarX: 0.02 };
  devBike.compatibleParts = {
    ...devBike.compatibleParts,
    wheelsets: ['trispoke-disc'],
    handlebars: ['ttbar-1'],
  };

  assert.equal(isPartCompatibleWithDevBike(devBike, 'wheelsets', 'trispoke-disc'), true);
  assert.equal(isPartCompatibleWithDevBike(devBike, 'wheelsets', 'classic-alloy-28h'), false);

  const fitted = applyDevBikeToBikeConfig(
    { ...DEFAULT_BIKE_CONFIG, wheelset: 'classic-alloy-28h', handlebar: 'dropbar-1' },
    devBike
  );
  assert.equal(fitted.category, 'fixie');
  assert.equal(fitted.devBikeId, devBike.id);
  assert.equal(fitted.wheelset, 'trispoke-disc');
  assert.equal(fitted.handlebar, 'ttbar-1');
  assert.equal(fitted.frameColor, '#22c55e');
  assert.equal(fitted.fitment.stemY, 0.045);
});

test('createStockOverrideBikeSpec models existing in-game bikes without setting devBikeId', () => {
  const stockOverride = createStockOverrideBikeSpec('tsunami-snm100');
  assert.equal(stockOverride.id, 'tsunami-snm100');
  assert.equal(stockOverride.baseFramesetId, 'tsunami-snm100');
  assert.equal(stockOverride.chassis, 'fixie');
  assert.equal(stockOverride.isStockOverride, true);

  stockOverride.fitment.forkY = 0.032;
  stockOverride.compatibleParts.handlebars = ['bullhorn-1'];

  const fitted = applyDevBikeToBikeConfig(
    { ...DEFAULT_BIKE_CONFIG, frameColor: '#111827', handlebar: 'dropbar-1' },
    stockOverride,
    { preserveColor: true }
  );
  assert.equal(fitted.category, 'fixie');
  assert.equal(fitted.frameset, 'tsunami-snm100');
  assert.equal(fitted.devBikeId, null);
  assert.equal(fitted.frameColor, '#111827');
  assert.equal(fitted.handlebar, 'bullhorn-1');
  assert.equal(fitted.fitment.forkY, 0.032);
});

test('DevStudioStore persists bikes, stock bike overrides, audience availability, and releases', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dev-studio-test-'));
  try {
    const storeFile = path.join(dir, 'dev-studio.json');
    const store = new DevStudioStore(storeFile);

    const initial = store.getStudioState();
    assert.equal(initial.versionState.currentVersion, '1.0.0');
    assert.equal(initial.versionState.releases[0].version, '1.0.0');

    const draft = createNewDevBikeSpec({ id: 'studio-mtb-1', name: 'Studio DH', chassis: 'mtb' });
    const saved = await store.saveCustomBike({ ...draft, available: true }, { markUnavailableOnFinish: true });
    assert.ok(saved);
    assert.equal(saved.bike.available, false);
    assert.equal(store.getPublicState(true).customBikes.length, 0);
    assert.equal(store.getPublicState(false).customBikes.length, 0);

    // Save stock bike override for tsunami-snm100
    const stockDraft = createStockOverrideBikeSpec('tsunami-snm100');
    stockDraft.name = 'Tsunami SNM100 Dev Tune';
    stockDraft.fitment.stemY = 0.025;
    const savedStock = await store.saveStockBikeOverride(stockDraft);
    assert.ok(savedStock);
    assert.equal(savedStock.bike.isStockOverride, true);
    assert.equal(
      store.getPublicState(false).stockBikeOverrides['tsunami-snm100']?.name,
      'Tsunami SNM100 Dev Tune'
    );

    // Audience-scoped availability: custom bike Dev-only, montage-studio Dev-only
    const toggled = await store.applyAvailabilityUpdates({
      [`bike:dev:${saved.bike.id}`]: { dev: true, players: false },
      'feature:montage-studio': { dev: true, players: false },
    });
    assert.equal(toggled.publicState.customBikes.length, 0);
    assert.equal(store.getPublicState(true).customBikes.length, 1);
    assert.equal(
      isCatalogItemAvailableForUser(
        store.getPublicState(true).availability,
        'feature:montage-studio',
        true,
        true
      ),
      true
    );
    assert.equal(
      isCatalogItemAvailableForUser(
        store.getPublicState(false).availability,
        'feature:montage-studio',
        false,
        true
      ),
      false
    );

    // Reload from disk to verify persistence of stockBikeOverrides & audience availability
    const reloaded = new DevStudioStore(storeFile);
    assert.equal(
      reloaded.getStudioState().stockBikeOverrides['tsunami-snm100']?.fitment.stemY,
      0.025
    );
    assert.deepEqual(reloaded.getStudioState().availability[`bike:dev:${saved.bike.id}`], {
      dev: true,
      players: false,
    });

    await reloaded.deleteStockBikeOverride('tsunami-snm100');
    assert.equal(reloaded.getStudioState().stockBikeOverrides['tsunami-snm100'], undefined);

    const patchRel = await store.publishVersion({
      bumpType: 'minor',
      title: 'Balance & Aero Update',
      notes: ['Added Studio DH bike', 'Balanced montage studio flag'],
    });
    assert.equal(patchRel.release.version, '1.0.1');

    const majorRel = await store.publishVersion({
      bumpType: 'major',
      title: 'Season 2 Chassis',
      notes: ['Major developer update'],
    });
    assert.equal(majorRel.release.version, '1.1.0');
    assert.equal(store.getPublicState(false).versionState.currentVersion, '1.1.0');
    assert.equal(store.getPublicState(false).versionState.releases.length, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('normalizeDevCustomBikeSpec sanitizes deletedParts, sub-mesh controls, and material texture URIs', () => {
  const validPngUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const normalized = normalizeDevCustomBikeSpec({
    id: 'dev-pbr-test',
    name: 'PBR & SubMesh Bike',
    chassis: 'fixie',
    deletedParts: ['slot:saddle', 'tube:seatpostTube', 'slot:saddle', ''],
    importedParts: [
      {
        id: 'imp-multi-1',
        slot: 'frame',
        name: 'Multi Part',
        format: 'obj',
        payloadData: 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3',
        transform: { pos: [0.1, 0.2, 0.3], rot: [0, 0, 0], scale: [1, 1, 1] },
        deletedSubParts: ['node-1', 'node-1'],
        subPartTransforms: {
          'node-0': { pos: [0.4, -0.2, 0.1], rot: [15, -30, 5], scale: [1.5, 1.5, 1.5] },
        },
        subPartSlots: {
          'node-1': 'fork',
          'node-2': 'invalidSlot' as unknown as 'fork',
        },
        materialOverrides: {
          __all__: {
            colorHex: '#38bdf8',
            roughness: 2.5,
            metalness: -0.5,
            opacity: 0.65,
            alphaTest: 0.2,
            normalScale: 99,
            displacementScale: 0.12,
            mapDataUri: validPngUri,
            alphaMapDataUri: 'javascript:alert(1)',
            normalMapDataUri: 'https://evil.example/norm.png',
            displacementMapDataUri: validPngUri,
          },
        },
      },
    ],
  });

  assert.ok(normalized);
  assert.deepEqual(normalized.deletedParts, ['slot:saddle', 'tube:seatpostTube']);
  const part = normalized.importedParts[0];
  assert.ok(part);
  assert.deepEqual(part.deletedSubParts, ['node-1']);
  assert.deepEqual(part.subPartTransforms?.['node-0']?.pos, [0.4, -0.2, 0.1]);
  assert.deepEqual(part.subPartSlots, { 'node-1': 'fork' });

  const mo = part.materialOverrides?.__all__;
  assert.ok(mo);
  assert.equal(mo.colorHex, '#38bdf8');
  assert.equal(mo.roughness, 1);
  assert.equal(mo.metalness, 0);
  assert.equal(mo.opacity, 0.65);
  assert.equal(mo.normalScale, 5);
  assert.equal(mo.displacementScale, 0.12);
  assert.equal(mo.mapDataUri, validPngUri);
  assert.equal(mo.displacementMapDataUri, validPngUri);
  assert.equal(mo.alphaMapDataUri, undefined);
  assert.equal(mo.normalMapDataUri, undefined);
});

test('applyDevBikeToBikeConfig & normalizeBikeConfig preserve fork steering pivot and wide crankset offsets', () => {
  const devBike = createNewDevBikeSpec({ id: 'dev-pivot', name: 'Pivot Lab', chassis: 'fixie' });
  devBike.fitment = {
    forkPivotX: 0.45,
    forkPivotY: -0.25,
    forkPivotZ: -0.85,
    forkPivotRotX: -12.5,
    forkPivotRotY: 8,
    forkPivotRotZ: 18,
    crankX: 1.25,
    crankY: -0.6,
    crankZ: -1.1,
  };

  const fitted = applyDevBikeToBikeConfig(DEFAULT_BIKE_CONFIG, devBike);
  const normalized = normalizeBikeConfig(fitted);
  assert.equal(normalized.fitment.forkPivotX, 0.45);
  assert.equal(normalized.fitment.forkPivotY, -0.25);
  assert.equal(normalized.fitment.forkPivotZ, -0.85);
  assert.equal(normalized.fitment.forkPivotRotX, -12.5);
  assert.equal(normalized.fitment.forkPivotRotY, 8);
  assert.equal(normalized.fitment.forkPivotRotZ, 18);
  assert.equal(normalized.fitment.crankX, 1.25);
  assert.equal(normalized.fitment.crankY, -0.6);
  assert.equal(normalized.fitment.crankZ, -1.1);
});

test('standardizePbrMaterial & standardizePbrHierarchy enforce MeshStandardMaterial, colorSpaces, and alpha transparency', () => {
  const albedo = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
  const alphaTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  const normalTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  const dispTex = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255]), 1, 1);
  const aoTex = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1);

  const legacyPhong = new THREE.MeshPhongMaterial({
    color: 0xabcdef,
    shininess: 64,
    map: albedo,
    alphaMap: alphaTex,
    normalMap: normalTex,
    displacementMap: dispTex,
    displacementScale: 0.04,
    aoMap: aoTex,
  });

  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.Mesh(geo, legacyPhong);
  const group = new THREE.Group();
  group.add(mesh);

  standardizePbrHierarchy(group);
  assert.ok(mesh.material instanceof THREE.MeshStandardMaterial);
  const std = mesh.material as THREE.MeshStandardMaterial;
  assert.equal(std.map?.colorSpace, THREE.SRGBColorSpace);
  assert.equal(std.alphaMap?.colorSpace, THREE.NoColorSpace);
  assert.equal(std.normalMap?.colorSpace, THREE.NoColorSpace);
  assert.equal(std.displacementMap?.colorSpace, THREE.NoColorSpace);
  assert.equal(std.aoMap?.colorSpace, THREE.NoColorSpace);
  assert.equal(std.transparent, true);
  assert.equal(std.side, THREE.DoubleSide);
  assert.equal(std.displacementScale, 0.04);
  assert.ok(geo.attributes.uv1, 'aoMap should auto-bind uv1 attribute');

  // Verify direct call is idempotent on already-standard materials
  const again = standardizePbrMaterial(std);
  assert.equal(again, std);
  ensureGeometryMapsSupported(geo, std);
});

test('parseDevModelAsset separates multi-mesh OBJ into centroid pivots and mountDevBikeImportedParts supports reparenting/deletion', async () => {
  const multiObj = [
    'o TopTubeMesh',
    'v 0 0 0',
    'v 1 0 0',
    'v 0 1 0',
    'f 1 2 3',
    'o ForkCrownMesh',
    'v 2 0 0',
    'v 3 0 0',
    'v 2 1 0',
    'f 4 5 6',
  ].join('\n');

  const parsedGroup = await parseDevModelAsset('obj', multiObj);
  const nodes = inspectGroupSubNodes(parsedGroup);
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].subNodeId, 'node-0');
  assert.equal(nodes[0].name, 'TopTubeMesh');
  assert.equal(nodes[1].subNodeId, 'node-1');
  assert.equal(nodes[1].name, 'ForkCrownMesh');

  // Test subPartSlots & deletedSubParts wiring when mounting via template cache simulation
  // Using normalizeDevCustomBikeSpec to prepare spec; mountDevBikeImportedParts handles async/preloaded flow
  const frameSlotGroup = new THREE.Group();
  const forkSlotGroup = new THREE.Group();
  const spec = createNewDevBikeSpec({ id: 'dev-sub-test', chassis: 'fixie' });
  spec.deletedParts = ['imported:missing-part'];
  const disposables: Array<{ dispose: () => void }> = [];
  const cleanup = mountDevBikeImportedParts(
    spec,
    { frame: frameSlotGroup, fork: forkSlotGroup },
    disposables
  );
  assert.equal(typeof cleanup, 'function');
  cleanup();
});

test('variantTransforms & new slots (seatpost, MTB levers/shifter) normalize, compose, and persist in DevStudioStore', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dev-studio-variant-'));
  try {
    const storePath = path.join(dir, 'dev-studio.json');
    const store = new DevStudioStore(storePath);

    const spec = createNewDevBikeSpec({
      id: 'dev-variant-fit',
      name: 'Variant Fit Bike',
      chassis: 'mtb',
    });
    spec.partTransforms = {
      seatpost: { pos: [0.42, 0.1, -0.05], rot: [0, 15, 0], scale: [1.2, 1, 1.2] },
      leftBrakeLever: { pos: [-0.02, 0.01, 0], rot: [-8, 0, 4], scale: [1, 1, 1] },
      rightBrakeLever: { pos: [0.02, 0.01, 0], rot: [-8, 0, -4], scale: [1, 1, 1] },
      shifter: { pos: [0.03, -0.01, 0.02], rot: [5, 0, 0], scale: [1.1, 1.1, 1.1] },
    };
    spec.variantTransforms = {
      'mtbFork:hassns-rigid-fork': {
        fork: { pos: [0, 0.06, -0.04], rot: [-2.5, 0, 0], scale: [1.05, 1.05, 1.05] },
        frontWheel: { pos: [0, 0.02, -0.03], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      'mtbHandlebar:mtb-riser-low': {
        handlebar: { pos: [0, 0.03, 0.01], rot: [4, 0, 0], scale: [1, 1, 1] },
      },
    };
    spec.deletedParts = ['slot:seatpost'];

    const saved = await store.saveCustomBike(spec, { markUnavailableOnFinish: true });
    assert.ok(saved);
    const reloaded = store.getStudioState().customBikes.find((b) => b.id === 'dev-variant-fit');
    assert.ok(reloaded);
    assert.deepEqual(reloaded.partTransforms.seatpost?.pos, [0.42, 0.1, -0.05]);
    assert.deepEqual(reloaded.partTransforms.shifter?.scale, [1.1, 1.1, 1.1]);
    assert.deepEqual(reloaded.variantTransforms?.['mtbFork:hassns-rigid-fork']?.fork?.pos, [
      0, 0.06, -0.04,
    ]);
    assert.deepEqual(reloaded.deletedParts, ['slot:seatpost']);

    const resolvedRigid = resolveDevBikeSlotTransforms(reloaded, {
      ...DEFAULT_BIKE_CONFIG,
      mtbFork: 'hassns-rigid-fork',
      mtbHandlebar: 'mtb-riser-low',
    });
    assert.deepEqual(resolvedRigid.fork?.pos, [0, 0.06, -0.04]);
    assert.deepEqual(resolvedRigid.frontWheel?.pos, [0, 0.02, -0.03]);
    assert.deepEqual(resolvedRigid.seatpost?.pos, [0.42, 0.1, -0.05]);
    assert.deepEqual(resolvedRigid.handlebar?.pos, [0, 0.03, 0.01]);

    // Switching back to stock fork should NOT include hassns-rigid-fork delta
    const resolvedStockFork = resolveDevBikeSlotTransforms(reloaded, {
      ...DEFAULT_BIKE_CONFIG,
      mtbFork: 'enchanted-gravel-27',
      mtbHandlebar: 'mtb-riser-low',
    });
    assert.equal(resolvedStockFork.fork, undefined);
    assert.equal(resolvedStockFork.frontWheel, undefined);
    assert.deepEqual(resolvedStockFork.handlebar?.pos, [0, 0.03, 0.01]);

    // Fixie primary variant key lookup
    assert.equal(
      getPrimaryVariantKeyForSlot('fixie', 'handlebar', DEFAULT_BIKE_CONFIG),
      `handlebar:${DEFAULT_BIKE_CONFIG.handlebar}`
    );
    assert.equal(
      getPrimaryVariantKeyForSlot('mtb', 'fork', {
        ...DEFAULT_BIKE_CONFIG,
        mtbFork: 'kocevlo-gravel-fork',
      }),
      'mtbFork:kocevlo-gravel-fork'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('conditional and compound variantTransforms (e.g. if stem is X then handlebar pos/rot/scale) compose in specificity order', () => {
  assert.equal(
    buildCompoundVariantKey('stem:custom:stem-long-90', 'handlebar:bullhorn-1'),
    'handlebar:bullhorn-1+stem:custom:stem-long-90'
  );
  assert.equal(
    normalizeVariantRuleKey('stem:custom:stem-long-90 + handlebar:bullhorn-1'),
    'handlebar:bullhorn-1+stem:custom:stem-long-90'
  );

  const stockOverride = createStockOverrideBikeSpec('tsunami-snm100');
  stockOverride.partTransforms = {
    handlebar: { pos: [0, 0.01, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
  };
  stockOverride.variantTransforms = {
    // Whenever this stem is equipped, shift/tilt any handlebar
    'stem:custom:stem-long-90': {
      handlebar: { pos: [0, 0.02, -0.015], rot: [-6, 0, 0], scale: [1.1, 1.1, 1.1] },
    },
    // Compound paired rule (unsorted input normalized on spec normalization)
    'stem:custom:stem-long-90+handlebar:bullhorn-1': {
      handlebar: { pos: [0.005, 0.01, 0.005], rot: [2, 0, 0], scale: [0.9, 1, 1] },
    },
  };

  const normalized = normalizeDevCustomBikeSpec(stockOverride);
  assert.ok(normalized);
  assert.ok(normalized.variantTransforms?.['handlebar:bullhorn-1+stem:custom:stem-long-90']);

  // Matching only stem:custom:stem-long-90 with dropbar-1 -> base + single stem rule
  const dropWithAlter = resolveDevBikeSlotTransforms(normalized, {
    ...DEFAULT_BIKE_CONFIG,
    stem: 'custom:stem-long-90',
    handlebar: 'dropbar-1',
  });
  assert.deepEqual(dropWithAlter.handlebar?.pos, [0, 0.03, -0.015]);
  assert.deepEqual(dropWithAlter.handlebar?.rot, [-6, 0, 0]);
  assert.deepEqual(dropWithAlter.handlebar?.scale, [1.1, 1.1, 1.1]);

  // Matching BOTH stem:custom:stem-long-90 AND handlebar:bullhorn-1 -> base + stem rule + compound rule
  const bullWithAlter = resolveDevBikeSlotTransforms(normalized, {
    ...DEFAULT_BIKE_CONFIG,
    stem: 'custom:stem-long-90',
    handlebar: 'bullhorn-1',
  });
  assert.deepEqual(bullWithAlter.handlebar?.pos, [0.005, 0.04, -0.01]);
  assert.deepEqual(bullWithAlter.handlebar?.rot, [-4, 0, 0]);
  assert.deepEqual(bullWithAlter.handlebar?.scale, [0.99, 1.1, 1.1]);

  // Different stem should NOT apply either rule -> base transform only
  const bullWithOtherStem = resolveDevBikeSlotTransforms(normalized, {
    ...DEFAULT_BIKE_CONFIG,
    stem: 'stem-1',
    handlebar: 'bullhorn-1',
  });
  assert.deepEqual(bullWithOtherStem.handlebar?.pos, [0, 0.01, 0]);
  assert.deepEqual(bullWithOtherStem.handlebar?.rot, [0, 0, 0]);
  assert.deepEqual(bullWithOtherStem.handlebar?.scale, [1, 1, 1]);
});

test('DevStudioStore externalizes large GLB/texture payloads to dev-assets and saves payloadUrl bikes cleanly', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dev-studio-assets-'));
  try {
    const storePath = path.join(dir, 'dev-studio.json');
    const store = new DevStudioStore(storePath);

    // 1. Bike with large inline GLB base64 (> 64 KB) and large inline texture (> 512 KB)
    const largeGlbBytes = Buffer.alloc(96 * 1024, 0x42);
    const largeGlbB64 = largeGlbBytes.toString('base64');
    const largeTexBytes = Buffer.alloc(600 * 1024, 0x7f);
    const largeTexUri = `data:image/png;base64,${largeTexBytes.toString('base64')}`;

    const spec = createNewDevBikeSpec({
      id: 'dev-huge-glb-bike',
      name: 'Massive Carbon Proto',
      chassis: 'fixie',
    });
    spec.importedParts = [
      {
        id: 'part-huge-1',
        slot: 'frame',
        name: 'Huge Frame',
        format: 'glb',
        payloadData: largeGlbB64,
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
        materialOverrides: {
          __all__: {
            mapDataUri: largeTexUri,
          },
        },
      },
      {
        id: 'part-chunked-2',
        slot: 'fork',
        name: 'Chunked Fork',
        format: 'glb',
        payloadData: '',
        payloadUrl: '/api/dev/assets/part-chunked-2.glb',
        replaceStockSlot: false,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
    ];

    const saved = await store.saveCustomBike(spec, { markUnavailableOnFinish: true });
    assert.ok(saved);
    assert.equal(saved.bike.importedParts.length, 2);
    assert.equal(saved.bike.importedParts[0].payloadData, '');
    assert.equal(saved.bike.importedParts[0].payloadUrl, '/api/dev/assets/part-huge-1.glb');
    assert.equal(
      saved.bike.importedParts[0].materialOverrides?.__all__?.mapDataUri,
      '/api/dev/assets/part-huge-1-__all__-mapDataUri.png'
    );
    assert.equal(saved.bike.importedParts[1].payloadUrl, '/api/dev/assets/part-chunked-2.glb');

    const diskGlbPath = path.join(store.getAssetsDir(), 'part-huge-1.glb');
    const diskTexPath = path.join(store.getAssetsDir(), 'part-huge-1-__all__-mapDataUri.png');
    assert.equal(existsSync(diskGlbPath), true);
    assert.equal(existsSync(diskTexPath), true);
    assert.equal(readFileSync(diskGlbPath).length, largeGlbBytes.length);
    assert.equal(readFileSync(diskTexPath).length, largeTexBytes.length);

    // Reload store from disk and verify JSON stays compact without inline base64
    const reloaded = new DevStudioStore(storePath);
    const reloadedBike = reloaded.getStudioState().customBikes.find((b) => b.id === 'dev-huge-glb-bike');
    assert.ok(reloadedBike);
    assert.equal(reloadedBike.importedParts[0].payloadData, '');
    assert.equal(reloadedBike.importedParts[0].payloadUrl, '/api/dev/assets/part-huge-1.glb');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replacing leftPedal or pedals with a GLB hides only pedals and keeps crankarm/crankset visible', async () => {
  const customPedalObj = 'v 0 0 0\nv 0.1 0 0\nv 0 0.1 0\nf 1 2 3';
  const parsedPedal = await parseDevModelAsset('obj', customPedalObj);
  registerParsedDevModelTemplate('imp-left-pedal', parsedPedal.clone(true));
  registerParsedDevModelTemplate('imp-both-pedals', parsedPedal.clone(true));

  const makeCrankRig = () => {
    const crankSpinGroup = new THREE.Group();
    const crankArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.17));
    const chainringMesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.1, 0.1));
    crankSpinGroup.add(crankArmMesh, chainringMesh);

    const leftPedalFitGroup = new THREE.Group();
    leftPedalFitGroup.userData = { studioKind: 'part', studioPart: 'leftPedal' };
    const leftPedalMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.08));
    leftPedalFitGroup.add(leftPedalMesh);
    crankSpinGroup.add(leftPedalFitGroup);

    const rightPedalFitGroup = new THREE.Group();
    rightPedalFitGroup.userData = { studioKind: 'part', studioPart: 'rightPedal' };
    const rightPedalMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.08));
    rightPedalFitGroup.add(rightPedalMesh);
    crankSpinGroup.add(rightPedalFitGroup);

    const pedalsFitGroup = new THREE.Group();
    pedalsFitGroup.userData = { studioKind: 'part', studioPart: 'pedals' };
    crankSpinGroup.add(pedalsFitGroup);

    tagSlotSubMeshes(leftPedalFitGroup, 'leftPedal');
    tagSlotSubMeshes(rightPedalFitGroup, 'rightPedal');
    tagSlotSubMeshes(crankSpinGroup, 'crankset');

    return {
      crankSpinGroup,
      crankArmMesh,
      chainringMesh,
      leftPedalFitGroup,
      leftPedalMesh,
      rightPedalFitGroup,
      rightPedalMesh,
      pedalsFitGroup,
    };
  };

  // Case 1: Replace ONLY leftPedal -> crankArm, chainring, and rightPedal remain visible!
  const rig1 = makeCrankRig();
  const specLeft = normalizeDevCustomBikeSpec({
    id: 'dev-left-pedal-test',
    name: 'Left Pedal Replace',
    chassis: 'fixie',
    partTransforms: {
      leftPedal: { pos: [0.01, 0.02, 0], rot: [0, 15, 0], scale: [1.1, 1.1, 1.1] },
    },
    importedParts: [
      {
        id: 'imp-left-pedal',
        slot: 'leftPedal',
        name: 'Custom L Pedal',
        format: 'obj',
        payloadData: customPedalObj,
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
    ],
  });
  assert.ok(specLeft);
  assert.deepEqual(specLeft.partTransforms.leftPedal?.rot, [0, 15, 0]);
  const clean1 = mountDevBikeImportedParts(
    specLeft,
    {
      crankset: rig1.crankSpinGroup,
      leftPedal: rig1.leftPedalFitGroup,
      rightPedal: rig1.rightPedalFitGroup,
      pedals: rig1.pedalsFitGroup,
    },
    []
  );
  assert.equal(rig1.leftPedalMesh.visible, false);
  assert.equal(rig1.rightPedalMesh.visible, true);
  assert.equal(rig1.crankArmMesh.visible, true);
  assert.equal(rig1.chainringMesh.visible, true);
  assert.ok(rig1.leftPedalFitGroup.children.some((c) => c.userData?.studioKind === 'devImported'));
  clean1();

  // Case 2: Replace BOTH pedals via 'pedals' slot -> both pedals hide, crankArm & chainring remain visible!
  const rig2 = makeCrankRig();
  const specBoth = normalizeDevCustomBikeSpec({
    id: 'dev-both-pedals-test',
    name: 'Both Pedals Replace',
    chassis: 'mtb',
    importedParts: [
      {
        id: 'imp-both-pedals',
        slot: 'pedals',
        name: 'Custom Pedal Pair',
        format: 'obj',
        payloadData: customPedalObj,
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
    ],
  });
  assert.ok(specBoth);
  const clean2 = mountDevBikeImportedParts(
    specBoth,
    {
      crankset: rig2.crankSpinGroup,
      leftPedal: rig2.leftPedalFitGroup,
      rightPedal: rig2.rightPedalFitGroup,
      pedals: rig2.pedalsFitGroup,
    },
    []
  );
  assert.equal(rig2.leftPedalMesh.visible, false);
  assert.equal(rig2.rightPedalMesh.visible, false);
  assert.equal(rig2.crankArmMesh.visible, true);
  assert.equal(rig2.chainringMesh.visible, true);
  assert.ok(rig2.pedalsFitGroup.children.some((c) => c.userData?.studioKind === 'devImported'));
  clean2();

  // Case 3: Replace crankset -> crankArm & chainring hide, leftPedalFitGroup & rightPedalFitGroup are skipped!
  const rig3 = makeCrankRig();
  registerParsedDevModelTemplate('imp-crank-only', parsedPedal.clone(true));
  const specCrank = normalizeDevCustomBikeSpec({
    id: 'dev-crank-only-test',
    name: 'Crank Only Replace',
    chassis: 'fixie',
    importedParts: [
      {
        id: 'imp-crank-only',
        slot: 'crankset',
        name: 'Custom Crank',
        format: 'obj',
        payloadData: customPedalObj,
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
    ],
  });
  assert.ok(specCrank);
  const clean3 = mountDevBikeImportedParts(
    specCrank,
    {
      crankset: rig3.crankSpinGroup,
      leftPedal: rig3.leftPedalFitGroup,
      rightPedal: rig3.rightPedalFitGroup,
      pedals: rig3.pedalsFitGroup,
    },
    []
  );
  assert.equal(rig3.crankArmMesh.visible, false);
  assert.equal(rig3.chainringMesh.visible, false);
  assert.equal(rig3.leftPedalFitGroup.visible, true);
  assert.equal(rig3.rightPedalFitGroup.visible, true);
  clean3();
});

test('normalizeDevMapHdriSpec & normalizeDevMapHdriMap cover all 8 maps and clamp parameters', () => {
  assert.equal(VALID_DEV_MAP_IDS.size, 8);
  const allMaps = ['mountain', 'swiss-alps', 'alleycat', 'philippines', 'philippines-race', 'drag-sprint', 'lcg3', 'city'] as const;
  for (const mapId of allMaps) {
    assert.equal(VALID_DEV_MAP_IDS.has(mapId), true);
    const def = createDefaultMapHdriSpec(mapId);
    assert.equal(def.mapId, mapId);
    assert.equal(def.enabled, true);
    assert.equal(def.fogMode, 'horizon');
  }

  // Rejects missing mapId or missing payloadData & payloadUrl
  assert.equal(normalizeDevMapHdriSpec({ mapId: 'unknown-map', payloadUrl: '/api/dev/assets/a.hdr' }), null);
  assert.equal(normalizeDevMapHdriSpec({ mapId: 'mountain', payloadData: '' }), null);

  const clamped = normalizeDevMapHdriSpec({
    mapId: 'lcg3',
    enabled: true,
    name: 'Sunset Overpass.exr',
    format: 'exr',
    payloadUrl: '/api/dev/assets/hdri-lcg3.exr',
    envIntensity: 99,
    backgroundIntensity: -5,
    backgroundBlurriness: 4,
    rotationDeg: 270,
    exposure: 0.01,
    useAsEnvironment: false,
    fogMode: 'off',
  });
  assert.ok(clamped);
  assert.equal(clamped.mapId, 'lcg3');
  assert.equal(clamped.format, 'exr');
  assert.equal(clamped.envIntensity, 4);
  assert.equal(clamped.backgroundIntensity, 0.05);
  assert.equal(clamped.backgroundBlurriness, 1);
  assert.equal(clamped.rotationDeg, 180);
  assert.equal(clamped.exposure, 0.2);
  assert.equal(clamped.useAsEnvironment, false);
  assert.equal(clamped.fogMode, 'off');

  const mapped = normalizeDevMapHdriMap({
    mountain: {
      enabled: true,
      format: 'hdr',
      payloadUrl: '/api/dev/assets/mountain.hdr',
    },
    'invalid-map': {
      enabled: true,
      format: 'hdr',
      payloadUrl: '/api/dev/assets/nope.hdr',
    },
  });
  assert.ok(mapped.mountain);
  assert.equal((mapped as Record<string, unknown>)['invalid-map'], undefined);
});

test('DevStudioStore externalizes large HDRI payloads, batch-applies across all maps, deletes, and round-trips in .brks', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dev-studio-hdri-'));
  try {
    const storePath = path.join(dir, 'dev-studio.json');
    const store = new DevStudioStore(storePath);

    // Large .hdr payload (> 64 KB) gets externalized to dev-assets
    const largeHdrBytes = Buffer.alloc(80 * 1024, 0x33);
    const largeHdrB64 = largeHdrBytes.toString('base64');

    const saved = await store.saveMapHdri({
      mapId: 'alleycat',
      enabled: true,
      name: 'Manila_Dusk_4K.hdr',
      format: 'hdr',
      payloadData: largeHdrB64,
      envIntensity: 1.45,
      backgroundIntensity: 1.15,
      backgroundBlurriness: 0.08,
      rotationDeg: 45,
      exposure: 1.2,
      useAsEnvironment: true,
      fogMode: 'horizon',
    });
    assert.ok(saved);
    assert.equal(saved.hdri.payloadData, '');
    assert.ok(saved.hdri.payloadUrl?.startsWith('/api/dev/assets/hdri-alleycat-'));
    const assetFilename = path.basename(saved.hdri.payloadUrl!);
    const diskAssetPath = path.join(store.getAssetsDir(), assetFilename);
    assert.equal(existsSync(diskAssetPath), true);
    assert.equal(readFileSync(diskAssetPath).length, largeHdrBytes.length);

    // Batch apply to all 6 maps
    const allMapIds = ['mountain', 'alleycat', 'philippines', 'philippines-race', 'drag-sprint', 'lcg3'] as const;
    const batchResult = await store.saveMapHdrisBatch(
      allMapIds.map((mapId) => ({
        mapId,
        enabled: true,
        name: 'Global_Sky.hdr',
        format: 'hdr',
        payloadUrl: saved.hdri.payloadUrl,
        envIntensity: 1.3,
        backgroundIntensity: 1.1,
        rotationDeg: -30,
        exposure: 1.15,
        useAsEnvironment: true,
        fogMode: 'map',
      }))
    );
    assert.equal(batchResult.savedCount, 6);
    for (const id of allMapIds) {
      assert.ok(store.getPublicState(false).mapHdris[id]);
    }

    // Delete 1 map HDRI
    await store.deleteMapHdri('drag-sprint');
    assert.equal(store.getStudioState().mapHdris['drag-sprint'], undefined);
    assert.ok(store.getStudioState().mapHdris.mountain);

    // Export-like hydrated .brks import into a fresh store
    const hydratedExportPayload = {
      ...store.getStudioState(),
      mapHdris: {
        ...store.getStudioState().mapHdris,
        lcg3: {
          ...store.getStudioState().mapHdris.lcg3!,
          payloadData: largeHdrB64,
        },
      },
    };
    const store2Path = path.join(dir, 'dev-studio-2.json');
    const store2 = new DevStudioStore(store2Path);
    const imported = await store2.importStudioState(hydratedExportPayload);
    assert.ok(imported);
    assert.equal(imported.state.mapHdris.lcg3?.name, 'Global_Sky.hdr');
    assert.equal(imported.state.mapHdris.lcg3?.payloadData, '');
    assert.ok(imported.state.mapHdris.lcg3?.payloadUrl?.startsWith('/api/dev/assets/hdri-lcg3-'));
    assert.equal(imported.state.mapHdris['drag-sprint'], undefined);
    assert.equal(imported.publicState.mapHdris.mountain?.rotationDeg, -30);

    // Reload from disk verifies persistence
    const reloaded = new DevStudioStore(store2Path);
    assert.equal(reloaded.getStudioState().mapHdris.philippines?.fogMode, 'map');
    assert.equal(reloaded.getStudioState().mapHdris.lcg3?.envIntensity, 1.3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('computeCompactSkyCubeFaceSize caps 4K/8K HDRI cubemap faces to 512 on GPU and 256 on software WebGL', () => {
  assert.equal(computeCompactSkyCubeFaceSize(4096, false), 512);
  assert.equal(computeCompactSkyCubeFaceSize(2048, false), 512);
  assert.equal(computeCompactSkyCubeFaceSize(1024, false), 512);
  assert.equal(computeCompactSkyCubeFaceSize(512, false), 256);
  assert.equal(computeCompactSkyCubeFaceSize(128, false), 256);
  assert.equal(computeCompactSkyCubeFaceSize(0, false), 512);

  assert.equal(computeCompactSkyCubeFaceSize(4096, true), 256);
  assert.equal(computeCompactSkyCubeFaceSize(2048, true), 256);
  assert.equal(computeCompactSkyCubeFaceSize(0, true), 256);
});

test('pricing helpers normalize, format, resolve defaults, and apply batch updates safely', () => {
  assert.equal(normalizeCatalogPrice(-50, 0), 0);
  assert.equal(normalizeCatalogPrice(1234.6, 0), 1235);
  assert.equal(normalizeCatalogPrice(MAX_CATALOG_PRICE + 9999, 0), MAX_CATALOG_PRICE);
  assert.equal(normalizeCatalogPrice('not-a-number', 450), 450);

  assert.equal(formatCatalogPrice(0), 'FREE');
  assert.equal(formatCatalogPrice(1500), '₱1,500');

  // Starter equipment defaults to FREE while upgraded parts/bikes carry prices
  assert.equal(getDefaultCatalogPrice('bike:tsunami-snm100'), 0);
  assert.equal(getDefaultCatalogPrice('bike:elves-nandor'), 0);
  assert.equal(getDefaultCatalogPrice('part:wheelset:trispoke-disc'), 0);
  assert.equal(getDefaultCatalogPrice('part:mtb-wheelset:mtb-ffwd-carbon'), 0);
  assert.ok(getDefaultCatalogPrice('part:wheelset:deep-carbon-88') > 0);
  assert.equal(DEFAULT_CATALOG_PRICES['bike:mountainpeak-everest'], 3200);

  // Batch pricing updates custom bikes, stock overrides, and catalog parts while ignoring feature keys
  const customBike = finalizeNewDevBikeSpec(
    createNewDevBikeSpec({ chassis: 'fixie', name: 'Custom Track Aero', price: 2500 })
  );
  const stockOverride = createStockOverrideBikeSpec('tsunami-snm100', {
    ...createNewDevBikeSpec({ chassis: 'fixie', name: 'Tsunami SNM100', baseFramesetId: 'tsunami-snm100' }),
    isStockOverride: true,
    price: 0,
  });
  const batch = applyPricingBatch(
    {},
    [customBike],
    { 'tsunami-snm100': stockOverride },
    {
      [`bike:dev:${customBike.id}`]: 6400,
      'bike:tsunami-snm100': 990,
      'part:wheelset:deep-carbon-88': 2150,
      'feature:frame-builder': 99999,
    }
  );

  assert.equal(batch.pricing[`bike:dev:${customBike.id}`], 6400);
  assert.equal(batch.pricing['bike:tsunami-snm100'], 990);
  assert.equal(batch.pricing['part:wheelset:deep-carbon-88'], 2150);
  assert.equal(batch.pricing['feature:frame-builder'], undefined);
  assert.equal(batch.customBikes[0].price, 6400);
  assert.equal(batch.stockBikeOverrides['tsunami-snm100'].price, 990);

  const items = buildCatalogItems({}, batch.customBikes, batch.stockBikeOverrides, batch.pricing);
  const customItem = items.find((i) => i.id === `bike:dev:${customBike.id}`);
  const stockItem = items.find((i) => i.id === 'bike:tsunami-snm100');
  const wheelItem = items.find((i) => i.id === 'part:wheelset:deep-carbon-88');
  const featureItem = items.find((i) => i.id === 'feature:frame-builder');
  assert.equal(customItem?.price, 6400);
  assert.equal(stockItem?.price, 990);
  assert.equal(wheelItem?.price, 2150);
  assert.equal(featureItem?.price, 0);

  const effective = buildEffectivePricingMap({
    pricing: batch.pricing,
    customBikes: batch.customBikes,
    stockBikeOverrides: batch.stockBikeOverrides,
  });
  assert.equal(resolveCatalogItemPrice(effective, `bike:dev:${customBike.id}`), 6400);
  assert.equal(resolveCatalogItemPrice(effective, 'bike:elves-nandor'), 0);
});

test('DevStudioStore persists pricing across live pricing updates, availability updates, and .brks import', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-dev-pricing-'));
  try {
    const storePath = path.join(dir, 'dev-studio.json');
    const store = new DevStudioStore(storePath);

    const bike = finalizeNewDevBikeSpec(
      createNewDevBikeSpec({ chassis: 'mtb', name: 'Studio Carbon Trail', price: 5500 })
    );
    const savedBike = await store.saveCustomBike(bike);
    assert.ok(savedBike);
    assert.equal(savedBike.state.pricing[`bike:dev:${bike.id}`], 5500);
    assert.equal(store.getPublicState(false).pricing[`bike:dev:${bike.id}`], 5500);

    // Live pricing update
    const priceRes = await store.applyPricingUpdates({
      [`bike:dev:${bike.id}`]: 7200,
      'part:mtb-fork:enchanted-gravel-27': 1950,
    });
    assert.equal(priceRes.publicState.pricing[`bike:dev:${bike.id}`], 7200);
    assert.equal(priceRes.publicState.pricing['part:mtb-fork:enchanted-gravel-27'], 1950);
    assert.equal(store.getStudioState().customBikes.find((b) => b.id === bike.id)?.price, 7200);

    // Availability update with staged pricing
    const availRes = await store.applyAvailabilityUpdates(
      { [`bike:dev:${bike.id}`]: { dev: true, players: true } },
      false,
      { 'part:handlebar:bullhorn-1': 850 }
    );
    assert.equal(availRes.publicState.pricing['part:handlebar:bullhorn-1'], 850);

    // Reload from disk & .brks import
    const reloaded = new DevStudioStore(storePath);
    assert.equal(reloaded.getPublicState(false).pricing[`bike:dev:${bike.id}`], 7200);
    assert.equal(reloaded.getPublicState(false).pricing['part:handlebar:bullhorn-1'], 850);

    const store2Path = path.join(dir, 'dev-studio-2.json');
    const store2 = new DevStudioStore(store2Path);
    const imported = await store2.importStudioState(reloaded.getStudioState());
    assert.ok(imported);
    assert.equal(imported.publicState.pricing[`bike:dev:${bike.id}`], 7200);
    assert.equal(imported.publicState.pricing['part:mtb-fork:enchanted-gravel-27'], 1950);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('player progression cash, shop purchases, admin cash grant, and run cash rewards', () => {
  assert.equal(DEFAULT_PLAYER_PROGRESSION.cash, DEFAULT_PLAYER_CASH);
  const normalized = normalizePlayerProgression({ cash: 1200, ownedItems: ['bike:test', 'bike:test'] });
  assert.equal(normalized.cash, 1200);
  assert.deepEqual(normalized.ownedItems, ['bike:test']);

  assert.equal(isItemOwnedOrFree(normalized, 'bike:tsunami-snm100', 0, false), true);
  assert.equal(isItemOwnedOrFree(normalized, 'part:wheelset:deep-carbon-88', 1500, false), false);
  assert.equal(isItemOwnedOrFree(normalized, 'part:wheelset:deep-carbon-88', 1500, true), true);

  // Too expensive
  const failBuy = purchaseCatalogItem(normalized, 'part:wheelset:deep-carbon-88', 1500);
  assert.equal(failBuy.ok, false);

  // Affordable purchase deducts cash and marks item owned
  const buyRes = purchaseCatalogItem(normalized, 'part:wheelset:six-spoke-mag', 1100);
  assert.equal(buyRes.ok, true);
  if (buyRes.ok) {
    assert.equal(buyRes.nextProgression.cash, 100);
    assert.equal(isItemOwnedOrFree(buyRes.nextProgression, 'part:wheelset:six-spoke-mag', 1100, false), true);
    // Buying an already owned item does not double-charge
    const rebuy = purchaseCatalogItem(buyRes.nextProgression, 'part:wheelset:six-spoke-mag', 1100);
    assert.equal(rebuy.ok, true);
    if (rebuy.ok) {
      assert.equal(rebuy.nextProgression.cash, 100);
    }
  }

  // Admin grant
  const granted = adminGrantCash(normalized, 2500);
  assert.equal(granted.cash, 3700);

  // Run rewards award cashEarned across race, drag, and free roam runs
  const critAward = awardProgressionFromRun(normalized, {
    mapId: 'philippines-race',
    distanceMeters: 3600,
    score: 2000,
    reason: 'finish',
    raceRank: 1,
  });
  assert.ok(critAward.cashEarned > 0);
  assert.equal(critAward.nextProgression.cash, 1200 + critAward.cashEarned);

  const dragAward = awardProgressionFromRun(normalized, {
    mapId: 'drag-sprint',
    distanceMeters: 200,
    score: 500,
    reason: 'finish',
    dragWinner: 'player',
    dragPlayerTimeSec: 11.4,
  });
  assert.equal(dragAward.cashEarned, 450);

  const openAward = awardProgressionFromRun(normalized, {
    mapId: 'mountain',
    distanceMeters: 1500,
    score: 900,
    reason: 'crash',
  });
  assert.ok(openAward.cashEarned >= 40);
});

test('custom wheelset specs default to cog-excluded manual cogTransform, build catalog entries, and expose compatibility options', () => {
  const ws = createNewDevWheelsetSpec({
    id: 'aero-carb-60',
    name: 'Aero Carbon 60',
    chassis: 'fixie',
    rollBonus: 1.12,
    gripBonus: 1.07,
    price: 2400,
  });
  assert.equal(ws.showCog, true);
  assert.deepEqual(ws.cogTransform.pos, [0, 0, 0]);
  assert.deepEqual(ws.cogTransform.scale, [1, 1, 1]);
  assert.equal(getCustomWheelsetCatalogId(ws), 'part:wheelset:custom:aero-carb-60');

  const norm = normalizeDevWheelsetSpec({
    ...ws,
    showCog: false,
    cogTransform: { pos: [0.025, -0.01, 10], rot: [15, -30, 0], scale: [1.1, 1.1, 1.1] },
    frontWheelPart: {
      id: 'f-part',
      slot: 'accessory', // forced to frontWheel
      name: 'Front Aero Wheel',
      format: 'glb',
      payloadData: 'data:model/gltf-binary;base64,AAAA',
    },
  });
  assert.ok(norm);
  assert.equal(norm.showCog, false);
  assert.deepEqual(norm.cogTransform.pos, [0.025, -0.01, 2]);
  assert.equal(norm.frontWheelPart?.slot, 'frontWheel');
  assert.equal(norm.frontWheelPart?.replaceStockSlot, true);

  const compat = getCompatibilityOptionsForChassis('fixie', [norm]);
  const wsCompat = compat.find((c) => c.key === 'wheelsets');
  assert.ok(wsCompat?.options.some((o) => o.id === 'custom:aero-carb-60'));

  const catalog = buildCatalogItems({}, [], {}, {}, [norm]);
  const catItem = catalog.find((i) => i.id === 'part:wheelset:custom:aero-carb-60');
  assert.ok(catItem);
  assert.equal(catItem.price, 2400);
  assert.equal(catItem.isDevCustom, true);
});

test('DevStudioStore saves, externalizes, prices, availability-toggles, deletes, and imports custom wheelsets', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-dev-wheelset-'));
  try {
    const storePath = path.join(dir, 'dev-studio.json');
    const store = new DevStudioStore(storePath);

    const largeObj = 'v 0 0 0\n'.repeat(12000); // > 64KB
    const ws = createNewDevWheelsetSpec({
      id: 'enduro-carbon-ws',
      name: 'Enduro Carbon 29',
      chassis: 'mtb',
      price: 3100,
      available: true,
    });
    ws.rearWheelPart = {
      id: 'rear-enduro',
      slot: 'rearWheel',
      name: 'rear.obj',
      format: 'obj',
      payloadData: largeObj,
      replaceStockSlot: true,
      transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
    };
    ws.cogTransform = { pos: [0.018, 0.002, -0.004], rot: [0, 0, 0], scale: [1.05, 1.05, 1.05] };
    ws.showCog = true;

    const saved = await store.saveCustomWheelset(ws);
    assert.ok(saved);
    assert.equal(saved.wheelset.rearWheelPart?.payloadData, '');
    assert.ok(saved.wheelset.rearWheelPart?.payloadUrl?.startsWith('/api/dev/assets/'));

    // Public state exposes the wheelset for players & pricing
    const pub = store.getPublicState(false);
    assert.equal(pub.customWheelsets.length, 1);
    assert.deepEqual(pub.customWheelsets[0].cogTransform.pos, [0.018, 0.002, -0.004]);
    assert.equal(pub.pricing['part:mtb-wheelset:custom:enduro-carbon-ws'], 3100);

    // Pricing & audience availability batch update
    const priced = await store.applyPricingUpdates({
      'part:mtb-wheelset:custom:enduro-carbon-ws': 4250,
    });
    assert.equal(priced.publicState.pricing['part:mtb-wheelset:custom:enduro-carbon-ws'], 4250);

    const availRes = await store.applyAvailabilityUpdates({
      'part:mtb-wheelset:custom:enduro-carbon-ws': { dev: true, players: false },
    });
    assert.equal(availRes.publicState.customWheelsets.length, 0); // hidden from non-dev
    assert.equal(store.getPublicState(true).customWheelsets.length, 1); // visible for dev

    // Import into a second store preserves customWheelsets and cogTransform
    const store2Path = path.join(dir, 'dev-studio-2.json');
    const store2 = new DevStudioStore(store2Path);
    const imported = await store2.importStudioState(store.getStudioState());
    assert.ok(imported);
    assert.equal(imported.state.customWheelsets.length, 1);
    assert.deepEqual(imported.state.customWheelsets[0].cogTransform.scale, [1.05, 1.05, 1.05]);

    // Delete wheelset cleans up availability & pricing
    const afterDel = await store.deleteCustomWheelset('enduro-carbon-ws');
    assert.equal(afterDel.customWheelsets.length, 0);
    assert.equal(afterDel.pricing['part:mtb-wheelset:custom:enduro-carbon-ws'], undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DevStudioStore auto-promotes multiple distinct GLB/OBJ parts across all slots without overwriting, persists pricing, and round-trips .brks', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-dev-multiparts-'));
  try {
    const storePath = path.join(dir, 'dev-studio.json');
    const store = new DevStudioStore(storePath);

    // 1. Modify a stock Fixie bike with Stem 1, Crankset 1, Pedal 1, Handlebar 1, Fork 1, Wheelset 1, and Saddle 1
    const stockOv1 = createStockOverrideBikeSpec('tsunami-snm100', null);
    stockOv1.importedParts = [
      {
        id: 'stem-a',
        slot: 'stem',
        name: 'Cinelli Stem A',
        format: 'glb',
        payloadData: 'AAAA',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'crank-a',
        slot: 'crankset',
        name: 'Sugino 75 DD',
        format: 'glb',
        payloadData: 'AAAA',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'pedal-a',
        slot: 'pedals',
        name: 'MKS Urban Platform',
        format: 'glb',
        payloadData: 'AAAA',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'bar-a',
        slot: 'handlebar',
        name: 'Nitto B123 Drop',
        format: 'glb',
        payloadData: 'AAAA',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'fork-a',
        slot: 'fork',
        name: 'Alpina Carbon Fork',
        format: 'glb',
        payloadData: 'AAAA',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'ws-a',
        slot: 'rearWheel',
        name: 'Zipp Disc Rear',
        format: 'glb',
        payloadData: 'AAAA',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'saddle-a',
        slot: 'saddle',
        name: 'Fizik Arione 00',
        format: 'glb',
        payloadData: 'AAAA',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
    ];

    const directExtract = extractCustomAssetsFromBike(stockOv1, [], []);
    assert.equal(directExtract.customParts.length, 6);
    assert.equal(directExtract.customWheelsets.length, 1);

    const save1 = await store.saveStockBikeOverride(stockOv1, {
      partPrices: {
        'stem-a': 850,
        'crank-a': 2400,
        'pedal-a': 650,
        'bar-a': 1200,
        'fork-a': 1900,
        'ws-a': 3500,
        'saddle-a': 950,
      },
    });
    assert.ok(save1);
    assert.equal(save1.state.customParts.length, 6);
    assert.equal(save1.state.customWheelsets.length, 1);

    // 2. Now create/save a custom bike adding DIFFERENT Stem B, Crankset B, Pedal B, Handlebar B, Fork B, Wheelset B, and Seatpost B
    const bike2 = createNewDevBikeSpec({ chassis: 'fixie', name: 'Track Demon V2', price: 4000 });
    bike2.importedParts = [
      {
        id: 'stem-b',
        slot: 'stem',
        name: 'Thomson X2 Stem',
        format: 'glb',
        payloadData: 'BBBB',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'crank-b',
        slot: 'crankset',
        name: 'Rotor Aldhu Track',
        format: 'glb',
        payloadData: 'BBBB',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'pedal-b',
        slot: 'pedals',
        name: 'Look Keo Blade',
        format: 'glb',
        payloadData: 'BBBB',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'bar-b',
        slot: 'handlebar',
        name: 'Velobike Bunch Bar',
        format: 'glb',
        payloadData: 'BBBB',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'fork-b',
        slot: 'fork',
        name: 'Dosnoventa Aero Fork',
        format: 'glb',
        payloadData: 'BBBB',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'ws-b',
        slot: 'frontWheel',
        name: 'ENVE SES 7.8 Front',
        format: 'glb',
        payloadData: 'BBBB',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
      {
        id: 'seatpost-b',
        slot: 'seatpost',
        name: 'ENVE Aero Post',
        format: 'glb',
        payloadData: 'BBBB',
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
    ];

    const save2 = await store.saveCustomBike(bike2, {
      partPrices: {
        'stem-b': 1100,
        'crank-b': 3200,
        'pedal-b': 900,
        'bar-b': 1600,
        'fork-b': 2100,
        'ws-b': 2900,
        'seatpost-b': 750,
      },
    });
    assert.ok(save2);

    // Every previously imported part stays intact AND new parts are added separately!
    const pub = store.getPublicState(false);
    assert.equal(pub.customParts.filter((p) => p.category === 'stem').length, 2);
    assert.equal(pub.customParts.filter((p) => p.category === 'crankset').length, 2);
    assert.equal(pub.customParts.filter((p) => p.category === 'pedals').length, 2);
    assert.equal(pub.customParts.filter((p) => p.category === 'handlebar').length, 2);
    assert.equal(pub.customParts.filter((p) => p.category === 'fork').length, 2);
    assert.equal(pub.customParts.filter((p) => p.category === 'part').length, 2);
    assert.equal(pub.customWheelsets.length, 2);

    // Verify catalog pricing & compatibility options expose all stems and custom parts
    const stemB = pub.customParts.find((p) => p.id === 'cpart-stem-b')!;
    assert.equal(getCustomPartCatalogId(stemB), 'part:stem:custom:cpart-stem-b');
    assert.equal(pub.pricing['part:stem:custom:cpart-stem-a'], 850);
    assert.equal(pub.pricing['part:stem:custom:cpart-stem-b'], 1100);
    assert.equal(pub.pricing['part:custom-part:custom:cpart-saddle-a'], 950);
    assert.equal(pub.pricing['part:fixie-fork:custom:cpart-fork-a'], 1900);
    assert.equal(pub.pricing['part:pedal:custom:cpart-pedal-b'], 900);

    const compat = getCompatibilityOptionsForChassis('fixie', pub.customWheelsets, pub.customParts);
    const stemOpts = compat.find((c) => c.key === 'stems')?.options ?? [];
    assert.ok(stemOpts.some((o) => o.id === 'custom:cpart-stem-a'));
    assert.ok(stemOpts.some((o) => o.id === 'custom:cpart-stem-b'));

    // 3. Re-saving stock override after swapping Stem A keeps Stem A in catalog
    const stockReloaded = store.getStudioState().stockBikeOverrides['tsunami-snm100'];
    stockReloaded.importedParts = stockReloaded.importedParts.filter((p) => p.id !== 'stem-a');
    await store.saveStockBikeOverride(stockReloaded);
    assert.equal(store.getPublicState(false).customParts.filter((p) => p.category === 'stem').length, 2);

    // 4. Deleting one custom part cleans it cleanly without affecting sibling parts
    await store.deleteCustomPart('cpart-stem-a');
    assert.equal(store.getPublicState(false).customParts.filter((p) => p.category === 'stem').length, 1);
    assert.equal(store.getStudioState().pricing['part:stem:custom:cpart-stem-a'], undefined);

    // 5. Importing .brks state into fresh store preserves remaining customParts & prices
    const store2 = new DevStudioStore(path.join(dir, 'dev-studio-copy.json'));
    const imported = await store2.importStudioState(store.getStudioState());
    assert.ok(imported);
    assert.equal(imported.publicState.customParts.filter((p) => p.category === 'stem').length, 1);
    assert.equal(imported.publicState.pricing['part:stem:custom:cpart-stem-b'], 1100);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('mountSelectedCustomPartsForConfig mounts only the selected custom stem and prevents overlapping mounts', () => {
  const mkBox = (name: string) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial());
    m.name = name;
    g.add(m);
    return g;
  };
  registerParsedDevModelTemplate('stem-one-p', mkBox('StemOneMesh'));
  registerParsedDevModelTemplate('stem-two-p', mkBox('StemTwoMesh'));

  const stemOne = createNewDevCustomPartSpec({
    id: 'cpart-stem-one',
    name: 'Stem One',
    chassis: 'all',
    slot: 'stem',
    replaceStockSlot: true,
    part: {
      id: 'stem-one-p',
      slot: 'stem',
      name: 'Stem One',
      format: 'glb',
      payloadData: '',
      catalogPartId: 'cpart-stem-one',
      replaceStockSlot: true,
      transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
    },
  });
  const stemTwo = createNewDevCustomPartSpec({
    id: 'cpart-stem-two',
    name: 'Stem Two',
    chassis: 'all',
    slot: 'stem',
    replaceStockSlot: true,
    part: {
      id: 'stem-two-p',
      slot: 'stem',
      name: 'Stem Two',
      format: 'glb',
      payloadData: '',
      catalogPartId: 'cpart-stem-two',
      replaceStockSlot: true,
      transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
    },
  });

  setRegisteredDevBikeProfiles({
    customBikes: [],
    stockBikeOverrides: {},
    customWheelsets: [],
    customParts: [stemOne, stemTwo],
  });

  const stemParent = new THREE.Group();
  const stockStemMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), new THREE.MeshStandardMaterial());
  stemParent.add(stockStemMesh);

  const devBike = createNewDevBikeSpec({ chassis: 'fixie', name: 'Multi Stem Host' });
  devBike.importedParts = [stemOne.part, stemTwo.part];

  const cfg = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    stem: 'custom:cpart-stem-two',
  });
  const disposables: Array<{ dispose: () => void }> = [];
  const cleanup1 = mountDevBikeImportedParts(devBike, { stem: stemParent }, disposables, undefined, cfg);
  const cleanup2 = mountSelectedCustomPartsForConfig(cfg, { stem: stemParent }, disposables);

  // Stock stem hidden; ONLY Stem Two mounted (Stem One skipped by both mountDevBikeImportedParts and config selector)
  assert.equal(stockStemMesh.visible, false);
  const mountedImported = stemParent.children.filter((c) => c.userData?.studioKind === 'devImported');
  assert.equal(mountedImported.length, 1);
  assert.equal(mountedImported[0].userData.catalogPartId, 'cpart-stem-two');

  cleanup1();
  cleanup2();
  setRegisteredDevBikeProfiles({
    customBikes: [],
    stockBikeOverrides: {},
    customWheelsets: [],
    customParts: [],
  });
});

test('DevStudioStore & LocalAccountStore autosave active/present/past accounts, preserve passwords/codes/cash/purchases across .brks export/import, and keep DevPublicState stripped', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-brks-accounts-'));
  try {
    const accountsPath1 = path.join(dir, 'accounts-1.json');
    const studioPath1 = path.join(dir, 'dev-studio-1.json');
    const accountStore1 = new LocalAccountStore(accountsPath1);
    const studioStore1 = new DevStudioStore(studioPath1);

    // Register two players with custom beta code, password, cash, purchased parts/bikes, and build config
    const regAlice = await accountStore1.registerAccount({
      username: 'Alice',
      password: 'aliceSecretPassword!',
      customBetaCode: 'ALICE-99',
    });
    assert.equal(regAlice.ok, true);
    if (!regAlice.ok) return;

    const regPast = await accountStore1.registerAccount({
      username: 'PastRider',
      password: 'pastRiderPassword1',
      customBetaCode: 'PAST-007',
    });
    assert.equal(regPast.ok, true);
    if (!regPast.ok) return;

    // Claim Kaito's first-run developer password, then update Kaito + Alice + PastRider progression
    const kaitoClaim = await accountStore1.claimDevAccount({
      username: 'kaito',
      betaCode: 'CHUCKWRKS',
      password: 'KaitoSnapshotTestPass!1',
      confirmPassword: 'KaitoSnapshotTestPass!1',
    });
    assert.equal(kaitoClaim.ok, true);
    if (!kaitoClaim.ok) return;

    const kaitoLogin = accountStore1.loginAccount({
      username: 'Kaito',
      password: 'KaitoSnapshotTestPass!1',
      betaCode: 'CHUCKWRKS',
    });
    assert.equal(kaitoLogin.ok, true);
    if (!kaitoLogin.ok) return;

    await accountStore1.saveAccountProgress(kaitoLogin.account.id, {
      bestScore: 9500,
      progression: {
        ...kaitoLogin.account.progression,
        cash: 88000,
        ownedItems: ['bike:mountainpeak-everest', 'part:wheelset:deep-carbon-88'],
      },
      bikeConfig: {
        ...DEFAULT_BIKE_CONFIG,
        wheelset: 'deep-carbon-88',
      },
    });

    await accountStore1.saveAccountProgress(regAlice.account.id, {
      bestScore: 4200,
      progression: {
        ...regAlice.account.progression,
        cash: 14500,
        ownedItems: ['bike:tanke-tk5', 'part:handlebar:ttbar-1'],
      },
    });

    await accountStore1.saveAccountProgress(regPast.account.id, {
      bestScore: 1800,
      progression: {
        ...regPast.account.progression,
        cash: 6300,
        ownedItems: ['part:crankset:weapon-musashi'],
      },
    });

    // Simulate Dev Studio autosave snapshot (e.g. during Dev Studio save or .brks export)
    const synced1 = await studioStore1.syncAccountsSnapshot(accountStore1.exportAllAccountBackups());
    assert.equal(synced1.accounts?.length, 3);

    // Public state MUST NEVER expose accounts/passwords/betaCodes
    const pubDev = toPublicDevState(synced1, true);
    const pubPlayer = toPublicDevState(synced1, false);
    assert.equal('accounts' in pubDev, false);
    assert.equal('accounts' in pubPlayer, false);

    // Simulate PastRider disappearing from active server accounts, while ActiveBob joins later:
    // syncAccountsSnapshot must retain PastRider (past) alongside Kaito, Alice, and ActiveBob (present/active)
    const activeOnlyPath = path.join(dir, 'accounts-active-only.json');
    const activeOnlyStore = new LocalAccountStore(activeOnlyPath);
    const regBob = await activeOnlyStore.registerAccount({
      username: 'ActiveBob',
      password: 'bobPassword123',
      customBetaCode: 'BOB-2026',
    });
    assert.equal(regBob.ok, true);
    if (!regBob.ok) return;
    await activeOnlyStore.saveAccountProgress(regBob.account.id, {
      progression: {
        ...regBob.account.progression,
        cash: 9999,
        ownedItems: ['part:mtb-fork:enchanted-gravel-27'],
      },
    });

    // Save Alice's latest server state in synced1 while ActiveBob joins and PastRider was only in past studio accounts
    const kaitoActiveSnapshot = synced1.accounts!.find(
      (a) => a.username.toLowerCase() === 'kaito'
    )!;
    const aliceActiveSnapshot = synced1.accounts!.find((a) => a.username === 'Alice')!;
    const bobActiveSnapshot = activeOnlyStore
      .exportAllAccountBackups()
      .find((a) => a.username === 'ActiveBob')!;

    const syncedAfterBob = await studioStore1.syncAccountsSnapshot([
      kaitoActiveSnapshot,
      aliceActiveSnapshot,
      bobActiveSnapshot,
    ]);
    assert.equal(syncedAfterBob.accounts?.length, 4);
    assert.ok(syncedAfterBob.accounts?.some((a) => a.username === 'PastRider'));
    assert.ok(syncedAfterBob.accounts?.some((a) => a.username === 'ActiveBob'));

    // Export .brks payload and import onto a completely fresh server (accounts-2.json & dev-studio-2.json)
    const exportedBrks = {
      ...syncedAfterBob,
    };

    const accountsPath2 = path.join(dir, 'accounts-2.json');
    const studioPath2 = path.join(dir, 'dev-studio-2.json');
    const accountStore2 = new LocalAccountStore(accountsPath2);
    const studioStore2 = new DevStudioStore(studioPath2);

    // Pre-existing active player on server 2 has a different item owned; import should merge without losing it
    await accountStore2.registerAccount({
      username: 'Alice',
      password: 'aliceSecretPassword!',
      customBetaCode: 'ALICE-99',
    });
    const alicePre = accountStore2
      .exportAllAccountBackups()
      .find((a) => a.username === 'Alice')!;
    await accountStore2.saveAccountProgress(alicePre.id, {
      progression: {
        ...alicePre.progression,
        cash: 300,
        ownedItems: ['part:pedal:toe-cages'],
      },
    });

    const importAccRes = await accountStore2.importAccountBackups(exportedBrks.accounts);
    const importStudioRes = await studioStore2.importStudioState(exportedBrks);
    assert.ok(importStudioRes);
    assert.equal(importAccRes.importedCount, 4);

    // All 4 accounts exist on server 2 and can log in with their original passwords & codes
    const kaitoAfter = accountStore2.loginAccount({
      username: 'Kaito',
      password: 'KaitoSnapshotTestPass!1',
      betaCode: 'CHUCKWRKS',
    });
    assert.equal(kaitoAfter.ok, true);
    if (kaitoAfter.ok) {
      assert.equal(kaitoAfter.account.progression.cash, 88000);
      assert.deepEqual(kaitoAfter.account.progression.ownedItems, [
        'bike:mountainpeak-everest',
        'part:wheelset:deep-carbon-88',
      ]);
      assert.equal(kaitoAfter.account.bikeConfig?.wheelset, 'deep-carbon-88');
    }

    const aliceAfter = accountStore2.loginAccount({
      username: 'Alice',
      password: 'aliceSecretPassword!',
      betaCode: 'ALICE-99',
    });
    assert.equal(aliceAfter.ok, true);
    if (aliceAfter.ok) {
      assert.equal(aliceAfter.account.progression.cash, 14500);
      assert.ok(aliceAfter.account.progression.ownedItems.includes('part:pedal:toe-cages'));
      assert.ok(aliceAfter.account.progression.ownedItems.includes('bike:tanke-tk5'));
      assert.ok(aliceAfter.account.progression.ownedItems.includes('part:handlebar:ttbar-1'));
    }

    const pastAfter = accountStore2.loginAccount({
      username: 'PastRider',
      password: 'pastRiderPassword1',
      betaCode: 'PAST-007',
    });
    assert.equal(pastAfter.ok, true);
    if (pastAfter.ok) {
      assert.equal(pastAfter.account.progression.cash, 6300);
      assert.deepEqual(pastAfter.account.progression.ownedItems, ['part:crankset:weapon-musashi']);
    }

    const bobAfter = accountStore2.loginAccount({
      username: 'ActiveBob',
      password: 'bobPassword123',
      betaCode: 'BOB-2026',
    });
    assert.equal(bobAfter.ok, true);
    if (bobAfter.ok) {
      assert.equal(bobAfter.account.progression.cash, 9999);
      assert.deepEqual(bobAfter.account.progression.ownedItems, ['part:mtb-fork:enchanted-gravel-27']);
    }

    // Wrong password still fails
    const badLogin = accountStore2.loginAccount({
      username: 'PastRider',
      password: 'wrong-password',
      betaCode: 'PAST-007',
    });
    assert.equal(badLogin.ok, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DevSprintRigConfig normalization, bilateral X-mirroring, and Store/.brks round-trip', async () => {
  const def = createDefaultDevSprintRigConfig();
  assert.equal(def.swayAggressiveness, 1.0);
  assert.equal(def.spiderLeanAmount, 1.0);
  assert.equal(def.mirrorBilateral, true);

  // Clamping out-of-range sliders & coordinates
  const clamped = normalizeDevSprintRigConfig({
    swayAggressiveness: 99,
    spiderLeanAmount: -3,
    spiderForwardShift: 2.0,
    spiderHipDrop: -5.0,
    mirrorBilateral: true,
    points: {
      ...def.points,
      leftElbow: [-0.22, 0.99, -0.14],
    },
  });
  assert.equal(clamped.swayAggressiveness, 2.5);
  assert.equal(clamped.spiderLeanAmount, 0);
  assert.equal(clamped.spiderForwardShift, 0.35);
  assert.equal(clamped.spiderHipDrop, -0.2);
  assert.deepEqual(clamped.points.leftElbow, [-0.22, 0.6, -0.14]);
  // Opposite point gets X mirrored cleanly when normalize enforces bilateral or updateSprintRigPointWithMirror
  assert.equal(getOppositeSprintPointId('leftElbow'), 'rightElbow');
  assert.equal(getOppositeSprintPointId('rightHand'), 'leftHand');
  assert.equal(getOppositeSprintPointId('torso'), null);

  // Auto-mirroring updates opposite limb with negated X
  const mirrored = updateSprintRigPointWithMirror(def, 'leftElbow', [-0.15, -0.06, 0.08]);
  assert.deepEqual(mirrored.points.leftElbow, [-0.15, -0.06, 0.08]);
  assert.deepEqual(mirrored.points.rightElbow, [0.15, -0.06, 0.08]);

  // Turning mirrorBilateral OFF isolates the edit to a single side
  const unmirrored = updateSprintRigPointWithMirror(
    { ...mirrored, mirrorBilateral: false },
    'rightHand',
    [0.05, 0.02, -0.03]
  );
  assert.deepEqual(unmirrored.points.rightHand, [0.05, 0.02, -0.03]);
  assert.deepEqual(unmirrored.points.leftHand, [0, 0, 0]);

  // Explicit Mirror R -> L copies right limbs symmetrically onto left
  const symL = mirrorAllSprintPointsFromSide(unmirrored, 'right');
  assert.deepEqual(symL.points.leftHand, [-0.05, 0.02, -0.03]);
  assert.deepEqual(symL.points.leftElbow, [-0.15, -0.06, 0.08]);

  // Store persistence & .brks import/export round-trip
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-dev-sprint-'));
  try {
    const storePath1 = path.join(dir, 'dev-studio-1.json');
    const store1 = new DevStudioStore(storePath1);
    const saved = await store1.saveSprintConfig({
      ...symL,
      swayAggressiveness: 1.75,
      spiderLeanAmount: 1.45,
      spiderForwardShift: 0.08,
      spiderHipDrop: 0.05,
    });
    assert.ok(saved);
    assert.equal(saved.sprintConfig.swayAggressiveness, 1.75);
    assert.equal(store1.getPublicState(false).sprintConfig?.spiderLeanAmount, 1.45);
    assert.deepEqual(store1.getPublicState(false).sprintConfig?.points.rightHand, [0.05, 0.02, -0.03]);

    // Export studio state like .brks and import into a second store
    const exportedBrks = cloneDevSprintRigConfig(saved.sprintConfig);
    const brksPayload = {
      ...store1.getStudioState(),
      sprintConfig: exportedBrks,
    };
    const storePath2 = path.join(dir, 'dev-studio-2.json');
    const store2 = new DevStudioStore(storePath2);
    const imported = await store2.importStudioState(brksPayload);
    assert.ok(imported);
    assert.equal(imported.publicState.sprintConfig?.swayAggressiveness, 1.75);
    assert.equal(imported.publicState.sprintConfig?.spiderForwardShift, 0.08);
    assert.deepEqual(imported.publicState.sprintConfig?.points.leftHand, [-0.05, 0.02, -0.03]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RiderRig responds to spider sprint lean and 3D rig constraint offsets without feedback drift', () => {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const noop = () => {};
  const stubCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
  };
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => stubCtx,
    }),
  };

  let rig: ReturnType<typeof buildRiderRig> | null = null;
  try {
    rig = buildRiderRig('#f59e0b');
    const poseBaseArgs = {
      leftPedal: new THREE.Vector3(-0.15, 0.25, 0.06),
      rightPedal: new THREE.Vector3(0.15, 0.43, -0.1),
      leftGrip: new THREE.Vector3(-0.22, 0.93, -0.44),
      rightGrip: new THREE.Vector3(0.22, 0.93, -0.44),
      saddlePos: new THREE.Vector3(0, 0.97, 0.16),
      tuckAmount: 0.2,
      sprintAmount: 1.0,
      skidAmount: 0,
      brakeAmount: 0,
      leanAngle: 0,
      bikeRockAngle: 0.04,
      isMtb: false,
    };

    const neutralCfg = normalizeDevSprintRigConfig({
      swayAggressiveness: 1,
      spiderLeanAmount: 0,
      spiderForwardShift: 0,
      spiderHipDrop: 0,
    });
    rig.updatePose({ ...poseBaseArgs, sprintConfig: neutralCfg });
    const neutralChestY = rig.joints.chest.y;
    const neutralChestZ = rig.joints.chest.z;
    const neutralHandL = rig.joints.handL.clone();
    const neutralElbowL = rig.joints.elbowL.clone();

    // Spider sprint drops chest lower and pitches it forward over bars
    const spiderCfg = normalizeDevSprintRigConfig({
      swayAggressiveness: 1.5,
      spiderLeanAmount: 1.6,
      spiderForwardShift: 0.08,
      spiderHipDrop: 0.05,
    });
    rig.updatePose({ ...poseBaseArgs, sprintConfig: spiderCfg });
    assert.ok(rig.joints.chest.y < neutralChestY - 0.04);
    assert.ok(rig.joints.chest.z < neutralChestZ - 0.05);

    // Base anchors stay stable cleanly (zero feedback drift on repeated frames)
    const baseHandL = rig.baseAnchors.leftHand.clone();
    const constrainedHandCfg = updateSprintRigPointWithMirror(
      spiderCfg,
      'leftHand',
      [-0.04, -0.05, -0.06]
    );
    rig.updatePose({ ...poseBaseArgs, sprintConfig: constrainedHandCfg });
    assert.ok(rig.baseAnchors.leftHand.distanceTo(baseHandL) < 1e-4);

    const baseElbowAfterHand = rig.baseAnchors.leftElbow.clone();
    const constrainedElbowCfg = updateSprintRigPointWithMirror(
      constrainedHandCfg,
      'leftElbow',
      [-0.12, -0.08, 0.02]
    );
    rig.updatePose({ ...poseBaseArgs, sprintConfig: constrainedElbowCfg });
    assert.ok(rig.baseAnchors.leftElbow.distanceTo(baseElbowAfterHand) < 1e-4);

    // Final joints respond strongly to the constraints
    assert.ok(rig.joints.handL.distanceTo(neutralHandL) > 0.06);
    assert.ok(rig.joints.elbowL.distanceTo(neutralElbowL) > 0.05);
    // Mirrored right hand also moved symmetrically (+X)
    assert.ok(rig.joints.handR.x > rig.baseAnchors.rightHand.x + 0.02);
  } finally {
    rig?.dispose();
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('Fixie whip sprint produces crank-locked aggressive sway and world-space rider counter-lean', () => {
  // 1. Right-pedal downstroke throws frame left (-bikeRockAngle); left-pedal throws right (+bikeRockAngle)
  const rightStroke = computeSprintSwayTarget({
    isMtb: false,
    crankAngle: 0.18,
    swayPhase: 0,
    sprintIntensity: 1,
    swayAggressiveness: 1,
    speedMps: 14,
  });
  const leftStroke = computeSprintSwayTarget({
    isMtb: false,
    crankAngle: Math.PI + 0.18,
    swayPhase: 0,
    sprintIntensity: 1,
    swayAggressiveness: 1,
    speedMps: 14,
  });
  assert.ok(rightStroke < -0.2);
  assert.ok(leftStroke > 0.2);
  assert.ok(Math.abs(rightStroke) > MTB_SPRINT_SWAY_BASE_RAD * 2);
  assert.ok(Math.abs(rightStroke - -FIXIE_SPRINT_SWAY_BASE_RAD) < 1e-4);

  // 2. Whip waveform holds higher amplitude on shoulder of stroke (faster transition across center than pure sine)
  const midStroke = computeSprintSwayTarget({
    isMtb: false,
    crankAngle: 0.18 + Math.PI / 3, // cos(60deg) = 0.5
    swayPhase: 0,
    sprintIntensity: 1,
    swayAggressiveness: 1,
    speedMps: 14,
  });
  assert.ok(Math.abs(midStroke) > FIXIE_SPRINT_SWAY_BASE_RAD * 0.65);

  // 3. Aggressiveness scales smoothly and safely caps crank clearance below MAX_FIXIE_SPRINT_SWAY_RAD
  const whipPreset = computeSprintSwayTarget({
    isMtb: false,
    crankAngle: 0.18,
    swayPhase: 0,
    sprintIntensity: 1,
    swayAggressiveness: 1.75,
    speedMps: 14,
  });
  const maxSlider = computeSprintSwayTarget({
    isMtb: false,
    crankAngle: 0.18,
    swayPhase: 0,
    sprintIntensity: 1,
    swayAggressiveness: 2.5,
    speedMps: 14,
  });
  assert.ok(Math.abs(whipPreset) > Math.abs(rightStroke));
  assert.ok(Math.abs(maxSlider) <= MAX_FIXIE_SPRINT_SWAY_RAD);
  assert.ok(getSprintSwayDampRate(false) > getSprintSwayDampRate(true) * 2);

  // 4. RiderRig counter-leans chest & stabilizes head when fixie frame rolls aggressively (+0.34 rad to +X)
  const prevDoc = (globalThis as { document?: unknown }).document;
  const noop = () => {};
  const stubCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
  };
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => stubCtx,
    }),
  };

  let rig: ReturnType<typeof buildRiderRig> | null = null;
  try {
    rig = buildRiderRig('#f59e0b');
    const bikeRockAngle = 0.34;
    const framePivot = new THREE.Group();
    framePivot.rotation.set(0, 0, -bikeRockAngle, 'YXZ');
    framePivot.add(rig.root);

    rig.updatePose({
      leftPedal: new THREE.Vector3(-0.15, 0.25, 0.06),
      rightPedal: new THREE.Vector3(0.15, 0.43, -0.1),
      leftGrip: new THREE.Vector3(-0.22, 0.93, -0.44),
      rightGrip: new THREE.Vector3(0.22, 0.93, -0.44),
      saddlePos: new THREE.Vector3(0, 0.97, 0.16),
      tuckAmount: 0.2,
      sprintAmount: 1.0,
      skidAmount: 0,
      brakeAmount: 0,
      leanAngle: 0,
      bikeRockAngle,
      isMtb: false,
      sprintConfig: createDefaultDevSprintRigConfig(),
    });
    framePivot.updateMatrixWorld(true);

    // Local chest offset must counter-shift (-X) against positive (+X) frame tilt
    assert.ok(rig.joints.chest.x < rig.joints.hips.x - 0.08);
    // World head/face yaw remains focused straight down the road
    const worldFaceQuat = new THREE.Quaternion();
    rig.faceAnchor.getWorldQuaternion(worldFaceQuat);
    const faceEuler = new THREE.Euler().setFromQuaternion(worldFaceQuat, 'YXZ');
    assert.ok(Math.abs(faceEuler.y) < 0.08);
  } finally {
    rig?.dispose();
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('Gradual sprint ease-in/out, swaySpeed control, and .brks persistence', async () => {
  // Ease-in ramps smoothly without snapping to full intensity in 0.25s
  let s = 0;
  for (let i = 0; i < 15; i++) {
    s = stepSprintIntensity(s, true, 1 / 60);
  }
  assert.ok(s > 0.35 && s < 0.6);

  // Continues approaching 1.0 cleanly when held longer
  for (let i = 0; i < 90; i++) {
    s = stepSprintIntensity(s, true, 1 / 60);
  }
  assert.ok(s > 0.96 && s <= 1.0);

  // Ease-out settles smoothly back down
  let afterReleaseQuarterSec = 1;
  for (let i = 0; i < 15; i++) {
    afterReleaseQuarterSec = stepSprintIntensity(afterReleaseQuarterSec, false, 1 / 60);
  }
  assert.ok(afterReleaseQuarterSec > 0.35 && afterReleaseQuarterSec < 0.65);

  // Slow swaySpeed meaningfully reduces fixie sway frequency & damp responsiveness
  const slowPhase = advanceFixieSwayPhase(0, 12 * 0.2, 0.4, 0.2);
  const fastPhase = advanceFixieSwayPhase(0, 12 * 0.2, 1.5, 0.2);
  assert.ok(slowPhase > 0);
  assert.ok(fastPhase > slowPhase * 2.5);
  assert.ok(getSprintSwayDampRate(false, 0.5) < getSprintSwayDampRate(false, 1.5));

  // Sway speed saves into studio state and .brks export/import
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-sway-'));
  try {
    const store = new DevStudioStore(path.join(dir, 'dev-studio.json'));
    const nextCfg = normalizeDevSprintRigConfig({
      swayAggressiveness: 1.4,
      swaySpeed: 0.65,
    });
    const saved = await store.saveSprintConfig(nextCfg);
    assert.ok(saved);
    assert.equal(saved.sprintConfig.swaySpeed, 0.65);

    const exportedJson = JSON.stringify(store.getStudioState());
    const store2 = new DevStudioStore(path.join(dir, 'dev-studio-2.json'));
    await store2.importStudioState(JSON.parse(exportedJson));
    assert.equal(store2.getStudioState().sprintConfig?.swaySpeed, 0.65);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Weight-dependent acceleration, Bike Tune tab catalog, and .brks persistence', async () => {
  // Lighter frame accelerates faster than heavier frame; higher tune accelFactor boosts accel
  const lightAccel = computeEffectiveBikeAccelScale(6.8, 1.0);
  const heavyAccel = computeEffectiveBikeAccelScale(15.0, 1.0);
  const tunedAccel = computeEffectiveBikeAccelScale(6.8, 1.5);
  assert.ok(lightAccel < 0.8 && lightAccel > 0.5);
  assert.ok(heavyAccel < lightAccel * 0.72);
  assert.ok(tunedAccel > lightAccel * 1.4);

  // Alleycat physics honors accelScale over identical 0.5s acceleration bursts
  let fastBikeSpeed = 0;
  let heavyBikeSpeed = 0;
  for (let i = 0; i < 30; i++) {
    fastBikeSpeed = stepAlleycatPhysics({
      x: 0,
      z: 0,
      heading: 0,
      speedMps: fastBikeSpeed,
      steerInput: 0,
      steerAngle: 0,
      steerVel: 0,
      pedalHeld: true,
      sprintHeld: false,
      sprintBlend: 0,
      accelScale: lightAccel,
      skidHeld: false,
      backpedalHeld: false,
      aeroBonus: 1,
      rollBonus: 1,
      coastTargetWorldMps: 14,
      sprintTargetWorldMps: 20,
      skidGripMult: 1,
      brakeForceMult: 1,
      windDragAdd: 0,
      maxSteerAngleDeg: 28,
      dt: 1 / 60,
    }).speedMps;
    heavyBikeSpeed = stepAlleycatPhysics({
      x: 0,
      z: 0,
      heading: 0,
      speedMps: heavyBikeSpeed,
      steerInput: 0,
      steerAngle: 0,
      steerVel: 0,
      pedalHeld: true,
      sprintHeld: false,
      sprintBlend: 0,
      accelScale: heavyAccel,
      skidHeld: false,
      backpedalHeld: false,
      aeroBonus: 1,
      rollBonus: 1,
      coastTargetWorldMps: 14,
      sprintTargetWorldMps: 20,
      skidGripMult: 1,
      brakeForceMult: 1,
      windDragAdd: 0,
      maxSteerAngleDeg: 28,
      dt: 1 / 60,
    }).speedMps;
  }
  assert.ok(fastBikeSpeed > heavyBikeSpeed * 1.15);

  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-tune-'));
  try {
    const store = new DevStudioStore(path.join(dir, 'dev-studio.json'));
    const savedBikeRes = await store.saveCustomBike(
      finalizeNewDevBikeSpec(createNewDevBikeSpec({ chassis: 'fixie', name: 'JLAB Light' }))
    );
    assert.ok(savedBikeRes);
    const customKey = getBikeTuneFrameKeyForConfig({
      category: 'fixie',
      frameset: 'tsunami-snm100',
      mtbFrameset: 'elves-nandor',
      devBikeId: savedBikeRes.bike.id,
    });
    const stockKey = getBikeTuneFrameKeyForConfig({
      category: 'fixie',
      frameset: 'tsunami-snm100',
      mtbFrameset: 'elves-nandor',
      devBikeId: null,
    });

    await store.saveBikeTune({
      frameKey: stockKey,
      weightKg: 6.2,
      accelFactor: 1.35,
      updatedAt: '2026-12-10T00:00:00.000Z',
    });
    await store.saveBikeTune({
      frameKey: customKey,
      weightKg: 11.4,
      accelFactor: 0.72,
      updatedAt: '2026-12-10T00:00:00.000Z',
    });

    const pub = toPublicDevState(store.getStudioState());
    assert.equal(resolveFrameWeightKg(stockKey, pub.bikeTunes, 'fixie'), 6.2);
    assert.equal(resolveFrameAccelFactor(stockKey, pub.bikeTunes), 1.35);
    assert.equal(resolveFrameWeightKg(customKey, pub.bikeTunes, 'fixie'), 11.4);
    assert.equal(resolveFrameAccelFactor(customKey, pub.bikeTunes), 0.72);

    const tunable = listAllTunableFrames(store.getStudioState());
    assert.ok(tunable.some((t) => t.frameKey === stockKey));
    assert.ok(tunable.some((t) => t.frameKey === customKey));
    assert.ok(tunable.some((t) => t.frameKey === 'stock:custom'));

    const brksPayload = store.getStudioState();
    const store2 = new DevStudioStore(path.join(dir, 'dev-studio-2.json'));
    await store2.importStudioState(JSON.parse(JSON.stringify(brksPayload)));
    const importedTunes = normalizeDevBikeTunesMap(store2.getStudioState().bikeTunes);
    assert.equal(importedTunes[stockKey]?.weightKg, 6.2);
    assert.equal(importedTunes[customKey]?.accelFactor, 0.72);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Chest mount camera FOV clamping, chestAnchor pose orientation, and swirling wind ribbons', () => {
  assert.equal(clampChestMountFov(30), 45);
  assert.equal(clampChestMountFov(92), 92);
  assert.equal(clampChestMountFov(160), 120);

  const prevDoc = (globalThis as { document?: unknown }).document;
  const noop = () => {};
  const stubCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
  };
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => stubCtx,
    }),
  };

  let rig: ReturnType<typeof buildRiderRig> | null = null;
  try {
    rig = buildRiderRig('#f59e0b');
    const framePivot = new THREE.Group();
    framePivot.add(rig.root);

    // Step multiple frames under sprint + gust so cone-to-cylinder wind ribbons cover the full envelope
    for (let i = 0; i < 16; i++) {
      rig.updatePose({
        leftPedal: new THREE.Vector3(-0.15, 0.25, 0.06),
        rightPedal: new THREE.Vector3(0.15, 0.43, -0.1),
        leftGrip: new THREE.Vector3(-0.22, 0.93, -0.44),
        rightGrip: new THREE.Vector3(0.22, 0.93, -0.44),
        saddlePos: new THREE.Vector3(0, 0.97, 0.16),
        tuckAmount: 0.4,
        sprintAmount: 1.0,
        skidAmount: 0,
        brakeAmount: 0,
        windAmount: 0.3,
        windGustAmount: 1.0,
        dt: 0.032,
        leanAngle: 0,
        bikeRockAngle: 0.16,
        isMtb: false,
        sprintConfig: createDefaultDevSprintRigConfig(),
      });
    }
    framePivot.updateMatrixWorld(true);

    // chestAnchor faces forward (-Z) and slightly down toward bars/road, well above 0
    const chestPos = new THREE.Vector3();
    const chestQuat = new THREE.Quaternion();
    rig.chestAnchor.getWorldPosition(chestPos);
    rig.chestAnchor.getWorldQuaternion(chestQuat);
    const chestForward = new THREE.Vector3(0, 0, -1).applyQuaternion(chestQuat);
    assert.ok(chestPos.y > 0.75);
    assert.ok(chestForward.z < -0.9);
    assert.ok(chestForward.y < -0.05 && chestForward.y > -0.5);

    // Whole-bike+rider cone-to-cylinder wind effect must be parented directly to rig.root (not torsoGroup)
    const windGroup = rig.root.getObjectByName('bike_rider_wind_gust') as THREE.Group | undefined;
    assert.ok(windGroup);
    assert.equal(windGroup.parent, rig.root);
    assert.notEqual(windGroup.parent, rig.chestAnchor.parent);
    assert.equal(windGroup.visible, true);

    const firstMesh = windGroup.children[0] as THREE.Mesh;
    const windMat = firstMesh.material as THREE.MeshBasicMaterial;
    const peakSprintOpacity = windMat.opacity;
    assert.ok(peakSprintOpacity > 0.45 && peakSprintOpacity <= 0.67);

    // Verify cone nose (-Z) is tighter than the body cylinder enclosing bike + rider, and wraps cleanly above y=0
    let minZ = Infinity;
    let maxZ = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxCylAbsX = 0;
    let maxConeAbsX = 0;
    for (const child of windGroup.children) {
      const posAttr = (child as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const vz = posAttr.getZ(i);
        if (vz < minZ) minZ = vz;
        if (vz > maxZ) maxZ = vz;
        if (vy < minY) minY = vy;
        if (vy > maxY) maxY = vy;
        if (vz < -0.78 && Math.abs(vx) > maxConeAbsX) maxConeAbsX = Math.abs(vx);
        if (vz >= -0.25 && vz <= 0.75 && Math.abs(vx) > maxCylAbsX) maxCylAbsX = Math.abs(vx);
      }
    }
    assert.ok(minZ <= -0.85, `Expected front nose cone ahead of wheel, got minZ=${minZ}`);
    assert.ok(maxZ >= 0.85, `Expected rear wake behind rear wheel, got maxZ=${maxZ}`);
    assert.ok(minY > 0.01 && minY < 0.35, `Expected lower wrap above ground, got minY=${minY}`);
    assert.ok(maxY > 1.15, `Expected upper wrap enclosing rider head/back, got maxY=${maxY}`);
    assert.ok(maxCylAbsX >= 0.32, `Expected cylinder wider than bike+rider bars, got ${maxCylAbsX}`);
    assert.ok(
      maxConeAbsX < maxCylAbsX * 0.8,
      `Expected front cone (${maxConeAbsX}) tighter than body cylinder (${maxCylAbsX})`
    );

    // Wide MTB bars scale the enclosing cylinder wider around the full MTB + rider
    rig.updatePose({
      leftPedal: new THREE.Vector3(-0.15, 0.25, 0.06),
      rightPedal: new THREE.Vector3(0.15, 0.43, -0.1),
      leftGrip: new THREE.Vector3(-0.39, 0.97, -0.50),
      rightGrip: new THREE.Vector3(0.39, 0.97, -0.50),
      saddlePos: new THREE.Vector3(0, 0.95, 0.18),
      tuckAmount: 0.2,
      sprintAmount: 1.0,
      skidAmount: 0,
      brakeAmount: 0,
      windAmount: 0.3,
      windGustAmount: 1.0,
      dt: 0.032,
      leanAngle: 0,
      bikeRockAngle: 0.14,
      isMtb: true,
      sprintConfig: createDefaultDevSprintRigConfig(),
    });
    let maxMtbCylAbsX = 0;
    for (const child of windGroup.children) {
      const posAttr = (child as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const vz = posAttr.getZ(i);
        const vx = posAttr.getX(i);
        if (vz >= -0.25 && vz <= 0.75 && Math.abs(vx) > maxMtbCylAbsX) maxMtbCylAbsX = Math.abs(vx);
      }
    }
    assert.ok(maxMtbCylAbsX > maxCylAbsX + 0.1, `Expected MTB cylinder (${maxMtbCylAbsX}) wider than fixie (${maxCylAbsX})`);

    // Stopping sprint eases wind out smoothly back to hidden/opacity 0 even when weather wind duck is high
    for (let i = 0; i < 45; i++) {
      rig.updatePose({
        leftPedal: new THREE.Vector3(-0.15, 0.25, 0.06),
        rightPedal: new THREE.Vector3(0.15, 0.43, -0.1),
        leftGrip: new THREE.Vector3(-0.22, 0.93, -0.44),
        rightGrip: new THREE.Vector3(0.22, 0.93, -0.44),
        saddlePos: new THREE.Vector3(0, 0.97, 0.16),
        tuckAmount: 0.4,
        sprintAmount: 0,
        skidAmount: 0,
        brakeAmount: 0,
        windAmount: 1.0,
        windGustAmount: 0,
        dt: 0.04,
        leanAngle: 0,
        bikeRockAngle: 0,
        isMtb: false,
        sprintConfig: createDefaultDevSprintRigConfig(),
      });
    }
    assert.equal(windGroup.visible, false);
    assert.equal(windMat.opacity, 0);

    // Resuming sprint eases wind in gradually (first frame subtle < peak, later frames higher)
    rig.updatePose({
      leftPedal: new THREE.Vector3(-0.15, 0.25, 0.06),
      rightPedal: new THREE.Vector3(0.15, 0.43, -0.1),
      leftGrip: new THREE.Vector3(-0.22, 0.93, -0.44),
      rightGrip: new THREE.Vector3(0.22, 0.93, -0.44),
      saddlePos: new THREE.Vector3(0, 0.97, 0.16),
      tuckAmount: 0.4,
      sprintAmount: 1.0,
      skidAmount: 0,
      brakeAmount: 0,
      windAmount: 0,
      windGustAmount: 1.0,
      dt: 0.016,
      leanAngle: 0,
      bikeRockAngle: 0.12,
      isMtb: false,
      sprintConfig: createDefaultDevSprintRigConfig(),
    });
    const earlyEaseOpacity = windMat.opacity;
    assert.ok(windGroup.visible);
    assert.ok(earlyEaseOpacity > 0 && earlyEaseOpacity < peakSprintOpacity * 0.25);
  } finally {
    rig?.dispose();
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('Fixie and MTB sprinting configs save, resolve, persist on disk, and round-trip in .brks independently', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-fixie-mtb-sprint-'));
  try {
    const storePath1 = path.join(dir, 'dev-studio-1.json');
    const store1 = new DevStudioStore(storePath1);

    const fixieInput = normalizeDevSprintRigConfig({
      swayAggressiveness: 1.9,
      swaySpeed: 1.4,
      spiderLeanAmount: 1.65,
      spiderForwardShift: 0.12,
      spiderHipDrop: 0.08,
      points: {
        ...createDefaultDevSprintRigConfig().points,
        leftElbow: [-0.14, -0.05, 0.06],
      },
    });
    const mtbInput = normalizeDevSprintRigConfig({
      swayAggressiveness: 0.65,
      swaySpeed: 0.8,
      spiderLeanAmount: 0.75,
      spiderForwardShift: -0.04,
      spiderHipDrop: 0.015,
      points: {
        ...createDefaultDevSprintRigConfig().points,
        torso: [0, 0.04, 0.05],
      },
    });

    const savedFixie = await store1.saveSprintConfig(fixieInput, 'fixie');
    assert.ok(savedFixie);
    assert.equal(savedFixie.chassis, 'fixie');
    assert.equal(savedFixie.sprintConfig.swayAggressiveness, 1.9);
    // Saving Fixie must NOT overwrite MTB defaults
    assert.equal(savedFixie.mtbSprintConfig.swayAggressiveness, 1.0);

    const savedMtb = await store1.saveSprintConfig(mtbInput, 'mtb');
    assert.ok(savedMtb);
    assert.equal(savedMtb.chassis, 'mtb');
    assert.equal(savedMtb.mtbSprintConfig.swayAggressiveness, 0.65);
    assert.equal(savedMtb.mtbSprintConfig.swaySpeed, 0.8);
    assert.deepEqual(savedMtb.mtbSprintConfig.points.torso, [0, 0.04, 0.05]);
    // Saving MTB must NOT overwrite Fixie edits
    assert.equal(savedMtb.sprintConfig.swayAggressiveness, 1.9);
    assert.equal(savedMtb.sprintConfig.swaySpeed, 1.4);
    assert.deepEqual(savedMtb.sprintConfig.points.leftElbow, [-0.14, -0.05, 0.06]);

    // Reloading store from disk & checking public state + resolver
    const storeReloaded = new DevStudioStore(storePath1);
    const pub = storeReloaded.getPublicState(false);
    const resolvedFixie = resolveDevSprintRigConfig(pub, 'fixie');
    const resolvedMtb = resolveDevSprintRigConfig(pub, 'mtb');
    assert.equal(resolvedFixie.swayAggressiveness, 1.9);
    assert.equal(resolvedFixie.spiderLeanAmount, 1.65);
    assert.equal(resolvedMtb.swayAggressiveness, 0.65);
    assert.equal(resolvedMtb.spiderForwardShift, -0.04);

    // .brks export/import preserves both Fixie and MTB independently
    const brksPayload = storeReloaded.getStudioState();
    const store2 = new DevStudioStore(path.join(dir, 'dev-studio-2.json'));
    const imported = await store2.importStudioState(JSON.parse(JSON.stringify(brksPayload)));
    assert.ok(imported);
    assert.equal(resolveDevSprintRigConfig(imported.publicState, 'fixie').swaySpeed, 1.4);
    assert.equal(resolveDevSprintRigConfig(imported.publicState, 'mtb').swaySpeed, 0.8);
    assert.deepEqual(
      resolveDevSprintRigConfig(imported.publicState, 'mtb').points.torso,
      [0, 0.04, 0.05]
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DevCharacterRigConfig locks per-part stretching while persisting overallScale and offsets via .brks', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-char-rig-'));
  try {
    const def = createDefaultDevCharacterRigConfig();
    assert.equal(def.overallScale, 1.0);
    assert.equal(def.hipHeightOffset, 0);

    const clamped = normalizeDevCharacterRigConfig({
      overallScale: 9.9,
      torsoLengthScale: 0.1,
      torsoWidthScale: 1.4,
      torsoDepthScale: 0.5,
      headScale: -2,
      shoulderWidthScale: 1.45,
      shoulderForwardOffset: 0.2,
      armLengthScale: 1.3,
      armThicknessScale: 0.7,
      legLengthScale: 1.4,
      legThicknessScale: 0.8,
      footScale: 1.3,
      hipHeightOffset: 2.5,
      torsoLeanBiasDeg: -120,
      kneeOutwardOffset: 0.123456,
    });
    assert.equal(clamped.overallScale, 1.65);
    assert.equal(clamped.torsoLengthScale, 1.0);
    assert.equal(clamped.torsoWidthScale, 1.0);
    assert.equal(clamped.torsoDepthScale, 1.0);
    assert.equal(clamped.headScale, 1.0);
    assert.equal(clamped.shoulderWidthScale, 1.0);
    assert.equal(clamped.shoulderForwardOffset, 0);
    assert.equal(clamped.armLengthScale, 1.0);
    assert.equal(clamped.armThicknessScale, 1.0);
    assert.equal(clamped.legLengthScale, 1.0);
    assert.equal(clamped.legThicknessScale, 1.0);
    assert.equal(clamped.footScale, 1.0);
    assert.equal(clamped.hipHeightOffset, 0.35);
    assert.equal(clamped.torsoLeanBiasDeg, -45);
    assert.equal(clamped.kneeOutwardOffset, 0.123);

    const cloned = cloneDevCharacterRigConfig(clamped);
    cloned.overallScale = 1.25;
    assert.equal(clamped.overallScale, 1.65);

    const storePath1 = path.join(dir, 'dev-studio-1.json');
    const store1 = new DevStudioStore(storePath1);
    const saved = await store1.saveCharacterConfig(
      normalizeDevCharacterRigConfig({
        overallScale: 1.12,
        legLengthScale: 1.18,
        hipHeightOffset: 0.04,
        handReachOffset: -0.05,
        footHeightOffset: 0.025,
      })
    );
    assert.ok(saved);
    assert.equal(saved.characterConfig.overallScale, 1.12);
    assert.equal(saved.characterConfig.legLengthScale, 1.0);
    assert.equal(saved.characterConfig.hipHeightOffset, 0.04);

    // Reload from disk and export/import via .brks
    const reloaded = new DevStudioStore(storePath1);
    assert.equal(reloaded.getPublicState(false).characterConfig?.overallScale, 1.12);
    assert.equal(reloaded.getPublicState(false).characterConfig?.handReachOffset, -0.05);

    const brksPayload = reloaded.getStudioState();
    const store2 = new DevStudioStore(path.join(dir, 'dev-studio-2.json'));
    const imported = await store2.importStudioState(JSON.parse(JSON.stringify(brksPayload)));
    assert.ok(imported);
    assert.equal(imported.publicState.characterConfig?.overallScale, 1.12);
    assert.equal(imported.publicState.characterConfig?.footHeightOffset, 0.025);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('per-bike character fitment overrides, wheelset materialOverrides, and 10s dev update timer persist cleanly', async () => {
  assert.equal(DEV_UPDATE_LOADING_MIN_MS, 10_000);
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-char-per-bike-'));
  try {
    const storePath = path.join(dir, 'dev-studio.json');
    const store = new DevStudioStore(storePath);

    // Save global default
    await store.saveCharacterConfig(
      normalizeDevCharacterRigConfig({ overallScale: 1.05, hipHeightOffset: 0.01 })
    );

    // Create a custom bike and save a per-bike override for it + a stock bike
    const bike = createNewDevBikeSpec({
      id: 'fit-test-bike',
      name: 'Fit Test Track',
      chassis: 'fixie',
    });
    await store.saveCustomBike(bike);

    await store.saveCharacterConfig(
      normalizeDevCharacterRigConfig({
        overallScale: 1.24,
        hipHeightOffset: -0.04,
        handReachOffset: 0.06,
      }),
      'dev:fit-test-bike'
    );
    await store.saveCharacterConfig(
      normalizeDevCharacterRigConfig({ overallScale: 0.92, torsoLeanBiasDeg: 8 }),
      'stock:elves-nandor'
    );

    const pub = store.getPublicState(false);
    assert.equal(pub.characterConfig?.overallScale, 1.05);
    assert.equal(hasCustomCharacterRigForFrame('dev:fit-test-bike', pub.characterConfigs), true);
    assert.equal(hasCustomCharacterRigForFrame('stock:tsunami-snm100', pub.characterConfigs), false);
    assert.equal(
      hasCustomCharacterRigForFrame(DEV_CHARACTER_DEFAULT_FRAME_KEY, pub.characterConfigs),
      false
    );

    assert.equal(
      resolveCharacterRigConfigForFrame('dev:fit-test-bike', pub.characterConfig, pub.characterConfigs)
        .overallScale,
      1.24
    );
    assert.equal(
      resolveCharacterRigConfigForFrame(
        'stock:tsunami-snm100',
        pub.characterConfig,
        pub.characterConfigs
      ).overallScale,
      1.05
    );
    assert.equal(
      resolveCharacterRigConfigForFrame(
        'stock:elves-nandor',
        pub.characterConfig,
        pub.characterConfigs
      ).torsoLeanBiasDeg,
      8
    );

    // Save wheelset with PBR materialOverrides
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    const ws = createNewDevWheelsetSpec({
      id: 'pbr-aero-ws',
      name: 'PBR Aero',
      chassis: 'fixie',
      available: true,
    });
    ws.frontWheelPart = {
      id: 'front-pbr-aero',
      slot: 'frontWheel',
      name: 'front.obj',
      format: 'obj',
      payloadData: 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n',
      replaceStockSlot: true,
      transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      materialOverrides: {
        __all__: {
          colorHex: '#ff8800',
          roughness: 0.22,
          metalness: 0.88,
          opacity: 0.9,
          transparent: true,
          doubleSided: true,
          normalScale: 1.5,
          mapDataUri: tinyPng,
        },
      },
    };
    await store.saveCustomWheelset(ws);

    // Reload from disk and verify both characterConfigs and wheelset materialOverrides persist
    const reloaded = new DevStudioStore(storePath);
    const reloadedPub = reloaded.getPublicState(false);
    assert.equal(reloadedPub.characterConfigs?.['dev:fit-test-bike']?.handReachOffset, 0.06);
    assert.equal(reloadedPub.characterConfigs?.['stock:elves-nandor']?.overallScale, 0.92);
    const reloadedMo = reloadedPub.customWheelsets[0]?.frontWheelPart?.materialOverrides?.__all__;
    assert.equal(reloadedMo?.roughness, 0.22);
    assert.equal(reloadedMo?.metalness, 0.88);
    assert.equal(reloadedMo?.colorHex, '#ff8800');
    assert.equal(reloadedMo?.doubleSided, true);
    assert.equal(reloadedMo?.mapDataUri, tinyPng);

    // Revert stock bike override to global default
    await reloaded.deleteCharacterConfigForFrame('stock:elves-nandor');
    assert.equal(
      hasCustomCharacterRigForFrame(
        'stock:elves-nandor',
        reloaded.getPublicState(false).characterConfigs
      ),
      false
    );

    // Round-trip through importStudioState
    const importedStore = new DevStudioStore(path.join(dir, 'dev-studio-import.json'));
    await importedStore.importStudioState(JSON.parse(JSON.stringify(reloaded.getStudioState())));
    assert.equal(
      importedStore.getPublicState(false).characterConfigs?.['dev:fit-test-bike']?.overallScale,
      1.24
    );

    // Deleting the custom bike cleans up its character fitment override
    await importedStore.deleteCustomBike('fit-test-bike');
    assert.equal(
      hasCustomCharacterRigForFrame(
        'dev:fit-test-bike',
        importedStore.getPublicState(false).characterConfigs
      ),
      false
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('buildRiderRig scales uniformly with overallScale and prevents limb or torso stretching under offsets', () => {
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => ({
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        fillRect: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        stroke: () => {},
        fill: () => {},
        arc: () => {},
        closePath: () => {},
        fillText: () => {},
      }),
    }),
  };

  try {
    const baseCfg = createDefaultDevCharacterRigConfig();
    const rig = buildRiderRig('#f59e0b', undefined, baseCfg);
    const poseParams = {
      leftPedal: new THREE.Vector3(-0.1, 0.25, 0.12),
      rightPedal: new THREE.Vector3(0.1, 0.42, -0.12),
      leftGrip: new THREE.Vector3(-0.21, 0.94, -0.44),
      rightGrip: new THREE.Vector3(0.21, 0.94, -0.44),
      saddlePos: new THREE.Vector3(0, 0.96, 0.14),
      tuckAmount: 0.25,
      sprintAmount: 1.0,
      skidAmount: 0,
      leanAngle: 0,
      isMtb: false,
    };

    rig.updatePose(poseParams);
    const baseHipY = rig.joints.hips.y;
    const baseShoulderSpan = rig.joints.shoulderL.distanceTo(rig.joints.shoulderR);
    const baseHandZ = rig.joints.handL.z;
    const baseFootY = rig.joints.footL.y;
    const baseKneeSpan = rig.joints.kneeL.distanceTo(rig.joints.kneeR);
    const baseUpperArmLen = rig.joints.shoulderL.distanceTo(rig.joints.elbowL);
    const baseForearmLen = rig.joints.elbowL.distanceTo(rig.joints.handL);
    const baseThighLen = rig.joints.hipL.distanceTo(rig.joints.kneeL);
    const baseCalfLen = rig.joints.kneeL.distanceTo(rig.joints.footL);
    const baseTorsoLen = rig.joints.hips.distanceTo(rig.joints.head);

    // Extreme sprint rig pull points should offset/rotate pose without stretching limbs or spine
    const extremeSprint = normalizeDevSprintRigConfig({
      points: {
        hips: [0, 0.15, -0.15],
        torso: [0, 0.4, -0.4],
        head: [0, 0, 0],
        leftElbow: [-0.3, 0.2, 0.2],
        rightElbow: [0.3, 0.2, 0.2],
        leftHand: [-0.25, 0.4, -0.4],
        rightHand: [0.25, 0.4, -0.4],
        leftKnee: [-0.2, 0.1, -0.2],
        rightKnee: [0.2, 0.1, -0.2],
      },
    });
    rig.updatePose({
      ...poseParams,
      sprintConfig: extremeSprint,
    });
    assert.ok(
      Math.abs(rig.joints.shoulderL.distanceTo(rig.joints.elbowL) - baseUpperArmLen) < 1e-3,
      'Upper arm length must remain fixed under extreme sprint offsets'
    );
    assert.ok(
      Math.abs(rig.joints.elbowL.distanceTo(rig.joints.handL) - baseForearmLen) < 1e-3,
      'Forearm length must remain fixed under extreme sprint offsets'
    );
    assert.ok(
      Math.abs(rig.joints.hipL.distanceTo(rig.joints.kneeL) - baseThighLen) < 1e-3,
      'Thigh length must remain fixed under extreme sprint offsets'
    );
    assert.ok(
      Math.abs(rig.joints.kneeL.distanceTo(rig.joints.footL) - baseCalfLen) < 1e-3,
      'Calf length must remain fixed under extreme sprint offsets'
    );
    assert.ok(
      Math.abs(rig.joints.hips.distanceTo(rig.joints.head) - baseTorsoLen) < 1e-3,
      'Torso/neck distance must remain fixed under extreme sprint offsets'
    );
    assert.ok(
      rig.joints.head.distanceTo(rig.baseAnchors.head) < 1e-3,
      'Head anchor must remain locked to neck socket without neck stretching'
    );

    // Restore default sprint & verify uniform overallScale + positional offsets
    rig.updatePose({
      ...poseParams,
      sprintAmount: 0,
      sprintConfig: createDefaultDevSprintRigConfig(),
    });
    const adjustedCfg = normalizeDevCharacterRigConfig({
      overallScale: 1.2,
      shoulderWidthScale: 1.4,
      hipHeightOffset: 0.08,
      handReachOffset: -0.07,
      footHeightOffset: 0.06,
      kneeOutwardOffset: 0.1,
    });
    rig.setCharacterConfig?.(adjustedCfg);

    assert.ok(rig.joints.hips.y > baseHipY + 0.05, 'hipHeightOffset should raise hips');
    const scaledShoulderSpan = rig.joints.shoulderL.distanceTo(rig.joints.shoulderR);
    assert.ok(
      Math.abs(scaledShoulderSpan - baseShoulderSpan * 1.2) < 1e-3,
      'shoulder span must scale strictly by overallScale (ignoring locked shoulderWidthScale)'
    );
    assert.ok(rig.joints.handL.z < baseHandZ - 0.05, 'handReachOffset should shift hands forward');
    assert.ok(rig.joints.footL.y > baseFootY + 0.04, 'footHeightOffset should raise foot anchor');
    assert.ok(
      rig.joints.kneeL.distanceTo(rig.joints.kneeR) > baseKneeSpan + 0.1,
      'kneeOutwardOffset should flare knees outward'
    );

    rig.dispose();
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('Character & sprint spineBendDeg, unrestricted head offsets, and sprint buttSwayAmount persist cleanly', async () => {
  const def = createDefaultDevCharacterRigConfig();
  assert.equal(def.spineBendDeg, 0);
  assert.equal(def.headHeightOffset, 0);
  assert.equal(def.headForwardOffset, 0);
  assert.equal(def.headSideOffset, 0);

  const clampedHi = normalizeDevCharacterRigConfig({
    spineBendDeg: 140,
    headHeightOffset: 0.5,
    headForwardOffset: 0.4,
    headSideOffset: 0.3,
  });
  assert.equal(clampedHi.spineBendDeg, 60);
  assert.equal(clampedHi.headHeightOffset, 0.5);
  assert.equal(clampedHi.headForwardOffset, 0.4);
  assert.equal(clampedHi.headSideOffset, 0.3);

  const clampedLo = normalizeDevCharacterRigConfig({
    spineBendDeg: -140,
    headHeightOffset: -0.5,
    headForwardOffset: -0.4,
    headSideOffset: -0.3,
  });
  assert.equal(clampedLo.spineBendDeg, -60);
  assert.equal(clampedLo.headHeightOffset, -0.5);
  assert.equal(clampedLo.headForwardOffset, -0.4);
  assert.equal(clampedLo.headSideOffset, -0.3);

  // Sprint config defaults & bounds for buttSwayAmount, spineBendDeg, and unrestricted points.head
  const sprintDef = createDefaultDevSprintRigConfig();
  assert.equal(sprintDef.buttSwayAmount, 1.0);
  assert.equal(sprintDef.spineBendDeg, 0);
  const sprintNorm = normalizeDevSprintRigConfig({
    buttSwayAmount: 9,
    spineBendDeg: -120,
    points: { ...sprintDef.points, head: [0.35, 0.8, -0.95] },
  });
  assert.equal(sprintNorm.buttSwayAmount, 3.0);
  assert.equal(sprintNorm.spineBendDeg, -60);
  assert.deepEqual(sprintNorm.points.head, [0.35, 0.8, -0.95]);
  const updatedSprintHead = updateSprintRigPointWithMirror(sprintDef, 'head', [-0.2, 1.2, -0.75]);
  assert.deepEqual(updatedSprintHead.points.head, [-0.2, 1.2, -0.75]);

  // Chest-follow helper still caps pull radius proportionally to overallScale
  const capped = { x: 0, y: 0, z: 0 };
  clampHeadMoveOffset(0.05, 0.06, -0.06, 1.0, capped);
  assert.ok(
    Math.hypot(capped.x, capped.y, capped.z) <= MAX_HEAD_OFFSET_MAG_M + 1e-6,
    'Chest-follow helper should stay capped to MAX_HEAD_OFFSET_MAG_M'
  );

  // Bent spine curve stays continuous at segment boundaries and identity at 0 rad
  const sA = { y: 0, z: 0, angle: 0 };
  const sB = { y: 0, z: 0, angle: 0 };
  const spineLen = 0.65;
  const bend = THREE.MathUtils.degToRad(30);
  const j1 = spineLen * SPINE_SEG_RATIOS[0];
  const j2 = spineLen * (SPINE_SEG_RATIOS[0] + SPINE_SEG_RATIOS[1]);
  evaluateBentSpineLocal(j1, 0, spineLen, bend, sA);
  evaluateBentSpineLocal(j1 + 1e-6, 0, spineLen, bend, sB);
  assert.ok(Math.hypot(sB.y - sA.y, sB.z - sA.z) < 1e-5);
  evaluateBentSpineLocal(j2, 0, spineLen, bend, sA);
  evaluateBentSpineLocal(j2 + 1e-6, 0, spineLen, bend, sB);
  assert.ok(Math.hypot(sB.y - sA.y, sB.z - sA.z) < 1e-5);

  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => ({
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        fillRect: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        stroke: () => {},
        fill: () => {},
        arc: () => {},
        closePath: () => {},
        fillText: () => {},
      }),
    }),
  };

  try {
    const rig = buildRiderRig('#f59e0b', undefined, def);
    const pose = {
      leftPedal: new THREE.Vector3(-0.1, 0.25, 0.12),
      rightPedal: new THREE.Vector3(0.1, 0.42, -0.12),
      leftGrip: new THREE.Vector3(-0.21, 0.94, -0.44),
      rightGrip: new THREE.Vector3(0.21, 0.94, -0.44),
      saddlePos: new THREE.Vector3(0, 0.96, 0.14),
      tuckAmount: 0,
      sprintAmount: 0,
      skidAmount: 0,
      leanAngle: 0,
      isMtb: false,
    };
    rig.updatePose(pose);
    const baseHead = rig.joints.head.clone();
    const baseShoulderY = rig.joints.shoulderL.y;
    const baseShoulderSpan = rig.joints.shoulderL.distanceTo(rig.joints.shoulderR);
    const baseUpperArm = rig.joints.shoulderL.distanceTo(rig.joints.elbowL);
    const baseFaceWorld = new THREE.Vector3();
    rig.root.updateMatrixWorld(true);
    rig.faceAnchor.getWorldPosition(baseFaceWorld);

    // Positive spineBendDeg bends upper spine upward; negative bends downward
    rig.setCharacterConfig?.(normalizeDevCharacterRigConfig({ spineBendDeg: 35 }));
    assert.ok(rig.joints.head.y > baseHead.y + 0.04, 'Positive spineBendDeg should lift head');
    assert.ok(
      rig.joints.shoulderL.y > baseShoulderY + 0.02,
      'Positive spineBendDeg should lift shoulders'
    );
    assert.ok(
      Math.abs(rig.joints.shoulderL.distanceTo(rig.joints.shoulderR) - baseShoulderSpan) < 1e-4
    );
    assert.ok(Math.abs(rig.joints.shoulderL.distanceTo(rig.joints.elbowL) - baseUpperArm) < 1e-3);
    assert.ok(rig.joints.head.distanceTo(rig.baseAnchors.head) < 1e-5);

    rig.setCharacterConfig?.(normalizeDevCharacterRigConfig({ spineBendDeg: -35 }));
    assert.ok(rig.joints.head.y < baseHead.y - 0.04, 'Negative spineBendDeg should lower head');
    assert.ok(
      rig.joints.shoulderL.y < baseShoulderY - 0.02,
      'Negative spineBendDeg should lower shoulders'
    );

    // Unrestricted character head offset moves joints.head, baseAnchors.head, and faceAnchor freely
    rig.setCharacterConfig?.(
      normalizeDevCharacterRigConfig({
        headHeightOffset: 0.25,
        headForwardOffset: -0.3,
        headSideOffset: 0.18,
      })
    );
    assert.ok(Math.abs(rig.joints.head.x - (baseHead.x + 0.18)) < 1e-4);
    assert.ok(Math.abs(rig.joints.head.y - (baseHead.y + 0.25)) < 1e-4);
    assert.ok(Math.abs(rig.joints.head.z - (baseHead.z - 0.3)) < 1e-4);
    const movedFaceWorld = new THREE.Vector3();
    rig.root.updateMatrixWorld(true);
    rig.faceAnchor.getWorldPosition(movedFaceWorld);
    assert.ok(
      Math.abs(movedFaceWorld.distanceTo(baseFaceWorld) - Math.hypot(0.18, 0.25, -0.3)) < 1e-4,
      'First-person faceAnchor should move with full head offset'
    );

    // Sprinting spineBendDeg, unrestricted sprint points.head, and buttSwayAmount
    rig.setCharacterConfig?.(def);
    rig.updatePose({
      ...pose,
      sprintAmount: 1.0,
      bikeRockAngle: 0,
      sprintConfig: sprintDef,
    });
    const sprintBaseHead = rig.joints.head.clone();
    const sprintBaseHipX = rig.joints.hips.x;

    rig.updatePose({
      ...pose,
      sprintAmount: 1.0,
      bikeRockAngle: 0,
      sprintConfig: normalizeDevSprintRigConfig({
        spineBendDeg: 30,
      }),
    });
    assert.ok(rig.joints.head.y > sprintBaseHead.y + 0.04, 'Sprint spineBendDeg +30 lifts head');

    rig.updatePose({
      ...pose,
      sprintAmount: 1.0,
      bikeRockAngle: 0,
      sprintConfig: normalizeDevSprintRigConfig({
        spineBendDeg: -30,
      }),
    });
    assert.ok(rig.joints.head.y < sprintBaseHead.y - 0.04, 'Sprint spineBendDeg -30 lowers head');

    rig.updatePose({
      ...pose,
      sprintAmount: 1.0,
      bikeRockAngle: 0,
      sprintConfig: normalizeDevSprintRigConfig({
        points: { ...sprintDef.points, head: [0.12, 0.42, -0.35] },
      }),
    });
    assert.ok(Math.abs(rig.joints.head.x - (sprintBaseHead.x + 0.12)) < 1e-4);
    assert.ok(Math.abs(rig.joints.head.y - (sprintBaseHead.y + 0.42)) < 1e-4);
    assert.ok(Math.abs(rig.joints.head.z - (sprintBaseHead.z - 0.35)) < 1e-4);
    assert.ok(
      rig.baseAnchors.head.distanceTo(sprintBaseHead) < 1e-4,
      'Sprint baseAnchors.head must stay anchored for drift-free gizmo dragging'
    );

    rig.updatePose({
      ...pose,
      sprintAmount: 1.0,
      bikeRockAngle: 0,
      sprintConfig: normalizeDevSprintRigConfig({ buttSwayAmount: 0 }),
    });
    assert.ok(Math.abs(rig.joints.hips.x) < 1e-4, 'buttSwayAmount 0 stops lateral sprint butt sway');

    rig.updatePose({
      ...pose,
      sprintAmount: 1.0,
      bikeRockAngle: 0,
      sprintConfig: normalizeDevSprintRigConfig({ buttSwayAmount: 2.5 }),
    });
    assert.ok(
      Math.abs(rig.joints.hips.x) > Math.abs(sprintBaseHipX) * 1.8,
      'buttSwayAmount 2.5 amplifies lateral sprint butt sway'
    );

    rig.dispose();

    // JayJo skeleton applyPose: head moves freely while chest-follow stretch stays subtle and head scale uniform
    const boneCount = 16;
    const restLengths = new Float32Array(boneCount).fill(0.22);
    restLengths[0] = 0.21;
    restLengths[1] = 0.23;
    restLengths[2] = 0.22;
    const mockTemplate: Parameters<typeof instantiateRiggedJayJo>[0] = {
      parts: [],
      boneInverses: Array.from({ length: boneCount }, () => new THREE.Matrix4()),
      boneRestQuats: Array.from({ length: boneCount }, () => new THREE.Quaternion()),
      boneRestLengths: restLengths,
    };
    const disposables: Array<{ dispose: () => void }> = [];
    const inst = instantiateRiggedJayJo(mockTemplate, disposables);
    const v = (x: number, y: number, z: number) => ({ x, y, z });
    const jayjoBase: Parameters<typeof inst.applyPose>[0] = {
      hips: v(0, 1.0, 0),
      torsoQuat: new THREE.Quaternion(),
      torsoUpDir: new THREE.Vector3(0, 0, -1),
      torsoForwardDir: new THREE.Vector3(0, -1, 0),
      neckPos: v(0, 1.0, -0.66),
      headWorldQuat: new THREE.Quaternion(),
      hipL: v(-0.1, 1, 0),
      kneeL: v(-0.1, 0.7, -0.2),
      ankleL: v(-0.1, 0.4, 0),
      kneePoleL: v(0, 0, -1),
      hipR: v(0.1, 1, 0),
      kneeR: v(0.1, 0.7, -0.2),
      ankleR: v(0.1, 0.4, 0),
      kneePoleR: v(0, 0, -1),
      shoulderL: v(-0.18, 1, -0.5),
      elbowL: v(-0.2, 0.85, -0.6),
      wristL: v(-0.2, 0.9, -0.75),
      elbowPoleL: v(0, -1, 0),
      shoulderR: v(0.18, 1, -0.5),
      elbowR: v(0.2, 0.85, -0.6),
      wristR: v(0.2, 0.9, -0.75),
      elbowPoleR: v(0, -1, 0),
      bikeRollZ: 0,
      stationaryBlend: 0,
      effectiveReverse: 0,
      charCfg: normalizeDevCharacterRigConfig({ overallScale: 1.1 }),
    };

    const pelvisBone = inst.group.getObjectByName('pelvis')!;
    const waistBone = inst.group.getObjectByName('waist')!;
    const chestBone = inst.group.getObjectByName('chest')!;
    const headBone = inst.group.getObjectByName('head')!;

    inst.applyPose({ ...jayjoBase, spineBendRad: THREE.MathUtils.degToRad(30), headOffset: v(0, 0, 0) });
    assert.ok(headBone.position.y > 1.05, 'Positive spineBendRad should curve horizontal JayJo spine upward');
    assert.ok(Math.abs(chestBone.scale.y - 1.1) < 1e-5, 'Pure spine bend must not stretch chest bone');
    assert.ok(Math.abs(waistBone.scale.y - 1.1) < 1e-5);
    assert.ok(Math.abs(pelvisBone.scale.y - 1.1) < 1e-5);
    assert.ok(Math.abs(headBone.scale.y - 1.1) < 1e-5);

    inst.applyPose({ ...jayjoBase, spineBendRad: THREE.MathUtils.degToRad(-30), headOffset: v(0, 0, 0) });
    assert.ok(headBone.position.y < 0.95, 'Negative spineBendRad should curve horizontal JayJo spine downward');

    inst.applyPose({ ...jayjoBase, spineBendRad: 0, headOffset: v(0.1, 0.25, -0.5) });
    assert.ok(Math.abs(headBone.position.x - 0.1) < 1e-4);
    assert.ok(Math.abs(headBone.position.y - 1.25) < 1e-4);
    assert.ok(Math.abs(headBone.position.z - (-0.66 * 1.1 - 0.5)) < 1e-4);
    const stretchRatio = chestBone.scale.y / 1.1;
    assert.ok(
      stretchRatio > 1.01 && stretchRatio <= 1.1 + 1e-5,
      `Chest bone stretch should remain subtle (got ${stretchRatio})`
    );
    assert.ok(
      Math.abs(headBone.scale.x - 1.1) < 1e-5 &&
        Math.abs(headBone.scale.y - 1.1) < 1e-5 &&
        Math.abs(headBone.scale.z - 1.1) < 1e-5,
      'Head bone scale must stay strictly uniform'
    );
    for (const d of disposables) d.dispose();
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }

  // Per-bike character & Fixie/MTB sprint persistence round-trip
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-spine-head-fit-'));
  try {
    const store = new DevStudioStore(path.join(dir, 'dev-studio.json'));
    await store.saveCharacterConfig(
      normalizeDevCharacterRigConfig({
        spineBendDeg: -18.5,
        headHeightOffset: 0.24,
        headForwardOffset: -0.18,
        headSideOffset: 0.1,
      }),
      'fixie:pista'
    );
    await store.saveSprintConfig(
      normalizeDevSprintRigConfig({
        buttSwayAmount: 2.25,
        spineBendDeg: -22.5,
        points: { ...sprintDef.points, head: [0.05, 0.3, -0.4] },
      }),
      'fixie'
    );
    await store.saveSprintConfig(
      normalizeDevSprintRigConfig({
        buttSwayAmount: 0.4,
        spineBendDeg: 14,
      }),
      'mtb'
    );
    const st = store.getStudioState();
    const resolved = resolveCharacterRigConfigForFrame(
      'fixie:pista',
      st.characterConfig,
      st.characterConfigs
    );
    assert.equal(resolved.spineBendDeg, -18.5);
    assert.equal(resolved.headHeightOffset, 0.24);
    assert.equal(resolved.headForwardOffset, -0.18);
    assert.equal(resolved.headSideOffset, 0.1);

    const fixieSprint = resolveDevSprintRigConfig(st, 'fixie');
    assert.equal(fixieSprint.buttSwayAmount, 2.25);
    assert.equal(fixieSprint.spineBendDeg, -22.5);
    assert.deepEqual(fixieSprint.points.head, [0.05, 0.3, -0.4]);

    const mtbSprint = resolveDevSprintRigConfig(st, 'mtb');
    assert.equal(mtbSprint.buttSwayAmount, 0.4);
    assert.equal(mtbSprint.spineBendDeg, 14);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Sprint headRotationDeg normalization, Fixie/MTB .brks persistence, RiderRig head pitch, and old procedural head removal', async () => {
  const def = createDefaultDevSprintRigConfig();
  assert.deepEqual(def.headRotationDeg, [0, 0, 0]);

  const clamped = normalizeDevSprintRigConfig({
    headRotationDeg: [-140, 22.34, 120],
  });
  assert.deepEqual(clamped.headRotationDeg, [-85, 22.3, 85]);

  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-sprint-head-rot-'));
  try {
    const store1 = new DevStudioStore(path.join(dir, 'dev-studio-1.json'));
    await store1.saveSprintConfig(
      normalizeDevSprintRigConfig({ headRotationDeg: [-24.5, 8.0, -4.0] }),
      'fixie'
    );
    await store1.saveSprintConfig(
      normalizeDevSprintRigConfig({ headRotationDeg: [-15.0, -6.5, 3.0] }),
      'mtb'
    );

    const store2 = new DevStudioStore(path.join(dir, 'dev-studio-2.json'));
    const imported = await store2.importStudioState(
      JSON.parse(JSON.stringify(store1.getStudioState()))
    );
    assert.ok(imported);
    assert.deepEqual(resolveDevSprintRigConfig(imported.publicState, 'fixie').headRotationDeg, [
      -24.5, 8, -4,
    ]);
    assert.deepEqual(resolveDevSprintRigConfig(imported.publicState, 'mtb').headRotationDeg, [
      -15, -6.5, 3,
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => ({
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        fillRect: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        stroke: () => {},
        fill: () => {},
        arc: () => {},
        closePath: () => {},
        fillText: () => {},
      }),
    }),
  };

  let rig: ReturnType<typeof buildRiderRig> | null = null;
  try {
    rig = buildRiderRig('#f59e0b');
    rig.setHeadHidden(false);

    // Confirm old procedural head meshes were completely removed from headGroup (only faceAnchor remains)
    const headParent = rig.faceAnchor.parent;
    assert.ok(headParent);
    assert.equal(headParent.children.length, 1);
    assert.equal(headParent.children[0], rig.faceAnchor);

    const framePivot = new THREE.Group();
    framePivot.add(rig.root);

    const poseBase = {
      leftPedal: new THREE.Vector3(-0.15, 0.25, 0.06),
      rightPedal: new THREE.Vector3(0.15, 0.43, -0.1),
      leftGrip: new THREE.Vector3(-0.22, 0.93, -0.44),
      rightGrip: new THREE.Vector3(0.22, 0.93, -0.44),
      saddlePos: new THREE.Vector3(0, 0.97, 0.16),
      tuckAmount: 0.25,
      sprintAmount: 1.0,
      skidAmount: 0,
      brakeAmount: 0,
      leanAngle: 0,
      bikeRockAngle: 0,
      isMtb: false,
    };

    // Neutral sprint head pitches slightly forward-down (no upward neck break) & has zero jump at bikeRockAngle=0
    rig.updatePose({
      ...poseBase,
      sprintConfig: normalizeDevSprintRigConfig({ headRotationDeg: [0, 0, 0] }),
    });
    framePivot.updateMatrixWorld(true);
    const neutralQuat = new THREE.Quaternion();
    rig.faceAnchor.getWorldQuaternion(neutralQuat);
    const neutralForward = new THREE.Vector3(0, 0, -1).applyQuaternion(neutralQuat);
    assert.ok(neutralForward.y < -0.08 && neutralForward.y > -0.45);

    // Adding negative pitch (-28 deg) rotates head further down toward front wheel/road
    rig.updatePose({
      ...poseBase,
      sprintConfig: normalizeDevSprintRigConfig({ headRotationDeg: [-28, 16, -8] }),
    });
    framePivot.updateMatrixWorld(true);
    const pitchedQuat = new THREE.Quaternion();
    rig.faceAnchor.getWorldQuaternion(pitchedQuat);
    const pitchedForward = new THREE.Vector3(0, 0, -1).applyQuaternion(pitchedQuat);
    const pitchedEuler = new THREE.Euler().setFromQuaternion(pitchedQuat, 'YXZ');
    assert.ok(pitchedForward.y < neutralForward.y - 0.25);
    assert.ok(Math.abs(THREE.MathUtils.radToDeg(pitchedEuler.y) - 16) < 0.5);
  } finally {
    rig?.dispose();
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});















test('Camera rig persistence, top-speed cadence scale, and torso visibility', async () => {
  const defCam = createDefaultDevCameraRigConfig();
  assert.equal(defCam.firstPerson.fov, 82);
  assert.equal(defCam.chest.fov, 92);

  const scaleStock = computeSprintTopSpeedCadenceScale({
    topSpeedCadenceRpm: 0,
    topSpeedWorldMps: 20,
    chainringTeeth: 48,
    cogTeeth: 16,
  });
  assert.equal(scaleStock, 1);

  const scaleCustom = computeSprintTopSpeedCadenceScale({
    topSpeedCadenceRpm: 140,
    topSpeedWorldMps: 20,
    chainringTeeth: 48,
    cogTeeth: 16,
  });
  assert.ok(scaleCustom > 0.5 && scaleCustom < 3.0);

  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-camera-test-'));
  try {
    const store = new DevStudioStore(path.join(dir, 'dev-camera.json'));
    const saved = await store.saveCameraConfig({
      firstPerson: { pos: [0.1, 0.2, 0.3], rotDeg: [-5, 10, 0], fov: 95 },
      chest: { pos: [0, -0.1, 0.2], rotDeg: [10, 0, 0], fov: 88 },
    });
    assert.ok(saved);
    assert.equal(saved.cameraConfig.firstPerson.fov, 95);
    assert.deepEqual(saved.cameraConfig.firstPerson.pos, [0.1, 0.2, 0.3]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Bike Tune hopHeightM and wheelieAngleDeg clamp safely, resolve defaults, and persist across DevStudioStore & .brks', async () => {
  assert.equal(resolveFrameHopHeightM('stock:tsunami-snm100', undefined), DEFAULT_FRAME_TUNE_HOP_HEIGHT_M);
  assert.equal(resolveFrameWheelieAngleDeg('stock:tsunami-snm100', undefined), DEFAULT_FRAME_TUNE_WHEELIE_ANGLE_DEG);

  const clampedHigh = normalizeDevBikeTuneSpec({
    frameKey: 'stock:tsunami-snm100',
    weightKg: 9.2,
    accelFactor: 1.25,
    hopHeightM: 9.99,
    wheelieAngleDeg: 135,
  });
  assert.ok(clampedHigh);
  assert.equal(clampedHigh.hopHeightM, MAX_FRAME_TUNE_HOP_HEIGHT_M);
  assert.equal(clampedHigh.wheelieAngleDeg, MAX_FRAME_TUNE_WHEELIE_ANGLE_DEG);

  const clampedLow = normalizeDevBikeTuneSpec({
    frameKey: 'stock:elves-nandor',
    weightKg: 6.4,
    accelFactor: 0.9,
    hopHeightM: 0.01,
    wheelieAngleDeg: 2,
  });
  assert.ok(clampedLow);
  assert.equal(clampedLow.hopHeightM, MIN_FRAME_TUNE_HOP_HEIGHT_M);
  assert.equal(clampedLow.wheelieAngleDeg, MIN_FRAME_TUNE_WHEELIE_ANGLE_DEG);

  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-biketune-hop-wheelie-'));
  try {
    const store1 = new DevStudioStore(path.join(dir, 'dev-studio-1.json'));
    await store1.saveBikeTune({
      frameKey: 'stock:tsunami-snm100',
      weightKg: 8.4,
      accelFactor: 1.15,
      hopHeightM: 1.45,
      wheelieAngleDeg: 52,
    });
    const tunes1 = store1.getPublicState(false).bikeTunes;
    assert.equal(resolveFrameHopHeightM('stock:tsunami-snm100', tunes1), 1.45);
    assert.equal(resolveFrameWheelieAngleDeg('stock:tsunami-snm100', tunes1), 52);

    const store2 = new DevStudioStore(path.join(dir, 'dev-studio-2.json'));
    const imported = await store2.importStudioState(
      JSON.parse(JSON.stringify(store1.getStudioState()))
    );
    assert.ok(imported);
    assert.equal(resolveFrameHopHeightM('stock:tsunami-snm100', imported.publicState.bikeTunes), 1.45);
    assert.equal(resolveFrameWheelieAngleDeg('stock:tsunami-snm100', imported.publicState.bikeTunes), 52);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Limited stock limits, claimLimitedItemStock, and claim reset work and enforce sold-out caps', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-limited-stock-'));
  try {
    const store = new DevStudioStore(path.join(dir, 'dev-studio.json'));
    const limitedId = 'bike:dosnoventa-detroit';

    // Set limited stock = 2
    const availRes = await store.applyAvailabilityUpdates(
      {},
      true,
      undefined,
      { [limitedId]: 2 }
    );
    assert.equal(availRes.publicState.stockLimits?.[limitedId], 2);
    const infoBefore = getItemStockInfo(
      limitedId,
      availRes.publicState.stockLimits,
      availRes.publicState.stockClaimed
    );
    assert.deepEqual(infoBefore, {
      isLimited: true,
      limit: 2,
      claimed: 0,
      remaining: 2,
      soldOut: false,
    });

    const c1 = await store.claimLimitedItemStock(limitedId);
    assert.equal(c1.ok, true);
    if (c1.ok) {
      assert.equal(c1.claimed, 1);
      assert.equal((c1.limit ?? 0) - c1.claimed, 1);
    }

    const c2 = await store.claimLimitedItemStock(limitedId);
    assert.equal(c2.ok, true);
    if (c2.ok) {
      assert.equal(c2.claimed, 2);
      assert.equal((c2.limit ?? 0) - c2.claimed, 0);
    }

    // 3rd claim is rejected as SOLD OUT
    const c3 = await store.claimLimitedItemStock(limitedId);
    assert.equal(c3.ok, false);

    // Reset claims restores remaining stock to 2
    const resetRes = await store.applyAvailabilityUpdates({}, true, undefined, undefined, [limitedId]);
    const infoAfterReset = getItemStockInfo(
      limitedId,
      resetRes.publicState.stockLimits,
      resetRes.publicState.stockClaimed
    );
    assert.equal(infoAfterReset.claimed, 0);
    assert.equal(infoAfterReset.remaining, 2);
    assert.equal(infoAfterReset.soldOut, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('findDuplicateLimitedBikes catches duplicate limited bikes before Set deduplication', () => {
  const stockLimits = { 'bike:dosnoventa-detroit': 5 };
  assert.deepEqual(
    findDuplicateLimitedBikes(['bike:dosnoventa-detroit', 'bike:tsunami-snm100', 'bike:tsunami-snm100'], stockLimits),
    []
  );
  assert.deepEqual(
    findDuplicateLimitedBikes(
      ['bike:dosnoventa-detroit', 'bike:dosnoventa-detroit'],
      stockLimits
    ),
    ['bike:dosnoventa-detroit']
  );
  assert.deepEqual(
    findDuplicateLimitedBikes(['bike:dosnoventa-detroit'], stockLimits, { 'bike:dosnoventa-detroit': 2 }),
    ['bike:dosnoventa-detroit']
  );
});

test('LocalAccountStore admin grants by username, manual ban/kick/unban, and duplicate limited bike auto-ban', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-admin-accounts-'));
  try {
    const store = new LocalAccountStore(path.join(dir, 'accounts.json'));
    const seededDev = store.listAllAccounts().find((a) => a.username === 'kaito');
    assert.ok(seededDev);

    const pReg = await store.registerAccount({
      username: 'TrackRider1',
      password: 'password123',
    });
    assert.equal(pReg.ok, true);
    if (!pReg.ok) return;

    // Grant cash, SP, RP, and a bike by username
    const grantRes = await store.adminGrantToAccount('trackrider1', {
      cashDelta: 4000,
      spDelta: 3,
      rpDelta: 600,
      grantItemIds: ['bike:cinelli-vigorelli'],
    });
    assert.equal(grantRes.ok, true);
    if (grantRes.ok) {
      assert.equal(grantRes.account.progression.cash, DEFAULT_PLAYER_CASH + 4000);
      assert.equal(grantRes.account.progression.skillPoints, 4);
      assert.equal(
        grantRes.account.progression.rankPoints,
        DEFAULT_PLAYER_PROGRESSION.rankPoints + 600
      );
      assert.ok(grantRes.account.progression.ownedItems.includes('bike:cinelli-vigorelli'));
    }

    // Manual ban blocks login; unban allows login
    const banRes = await store.setAccountBan('TrackRider1', true, 'Testing ban flow');
    assert.equal(banRes.ok, true);
    const blockedLogin = await store.loginAccount({
      username: 'TrackRider1',
      password: 'password123',
      betaCode: pReg.account.betaCode,
    });
    assert.equal(blockedLogin.ok, false);
    if (!blockedLogin.ok) {
      assert.equal(blockedLogin.status, 403);
    }

    const unbanRes = await store.setAccountBan('TrackRider1', false);
    assert.equal(unbanRes.ok, true);
    const restoredLogin = await store.loginAccount({
      username: 'TrackRider1',
      password: 'password123',
      betaCode: pReg.account.betaCode,
    });
    assert.equal(restoredLogin.ok, true);

    // Auto-ban when non-dev holds >1 limited bike
    const dupBan = await store.autoBanForDuplicateLimitedBikes(pReg.account.id, [
      'bike:dosnoventa-detroit',
    ]);
    assert.ok(dupBan);
    assert.equal(dupBan.account.banned, true);
    assert.match(dupBan.reason, /more than 1/i);

    // Dev account is immune to duplicate limited bike auto-ban
    const devDup = await store.autoBanForDuplicateLimitedBikes(seededDev.id, [
      'bike:dosnoventa-detroit',
    ]);
    assert.equal(devDup, null);

    const all = store.listAllAccounts();
    assert.equal(all.length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('LocalAccountStore developer first-run claim, permanent lock, backup rejection, and env override', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-dev-claim-'));
  const prevEnvPass = process.env.DEV_ACCOUNT_PASSWORD;
  delete process.env.DEV_ACCOUNT_PASSWORD;

  try {
    const store = new LocalAccountStore(path.join(dir, 'accounts.json'));

    // Initially unclaimed; placeholder reserves Slot #1 without exposing an unclaimed backup
    const initStatus = store.getBetaStatus();
    assert.equal(initStatus.devAccountClaimed, false);
    assert.equal(initStatus.devEnvConfigured, false);
    assert.equal(store.exportAllAccountBackups().length, 0);

    // Registering kaito via player signup is blocked with needsDevClaim
    const regDev = await store.registerAccount({
      username: 'kaito',
      password: 'SomePassword99',
    });
    assert.equal(regDev.ok, false);
    if (!regDev.ok) {
      assert.equal(regDev.status, 409);
      assert.equal(regDev.needsDevClaim, true);
    }

    // Logging in before claiming with wrong dev code returns 401; valid code returns 409 + needsDevClaim
    const badCodeLogin = store.loginAccount({
      username: 'kaito',
      password: 'SomePassword99',
      betaCode: 'WRONGCODE',
    });
    assert.equal(badCodeLogin.ok, false);
    if (!badCodeLogin.ok) {
      assert.equal(badCodeLogin.status, 401);
    }

    const unclaimedLogin = store.loginAccount({
      username: 'kaito',
      password: 'SomePassword99',
      betaCode: 'CHUCKWRKS',
    });
    assert.equal(unclaimedLogin.ok, false);
    if (!unclaimedLogin.ok) {
      assert.equal(unclaimedLogin.status, 409);
      assert.equal(unclaimedLogin.needsDevClaim, true);
    }

    // Unauthenticated restore cannot hijack unclaimed Kaito account
    const forgedRestore = await store.restoreFromDeviceBackup({
      accountBackup: {
        version: 1,
        id: 'dev-account-kaito',
        username: 'Kaito',
        betaSlot: 1,
        betaCode: 'CHUCKWRKS',
        passwordSalt: '0123456789abcdef0123456789abcdef',
        passwordHash: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        bestScore: 0,
        progression: DEFAULT_PLAYER_PROGRESSION,
      },
    });
    assert.equal(forgedRestore.ok, false);
    if (!forgedRestore.ok) {
      assert.equal(forgedRestore.status, 409);
    }

    // Wrong credentials / mismatched confirm fail claim
    const wrongUserClaim = await store.claimDevAccount({
      username: 'NotKaito',
      betaCode: 'CHUCKWRKS',
      password: 'ChosenDevPass_42!',
      confirmPassword: 'ChosenDevPass_42!',
    });
    assert.equal(wrongUserClaim.ok, false);
    if (!wrongUserClaim.ok) assert.equal(wrongUserClaim.status, 403);

    const mismatchClaim = await store.claimDevAccount({
      username: 'Kaito',
      betaCode: 'CHUCKWRKS',
      password: 'ChosenDevPass_42!',
      confirmPassword: 'DifferentPassword',
    });
    assert.equal(mismatchClaim.ok, false);
    if (!mismatchClaim.ok) assert.equal(mismatchClaim.status, 400);

    // Valid first-run claim succeeds and locks further claims
    const claimRes = await store.claimDevAccount({
      username: 'kaito',
      betaCode: 'chuckwrks',
      password: 'ChosenDevPass_42!',
      confirmPassword: 'ChosenDevPass_42!',
    });
    assert.equal(claimRes.ok, true);
    if (!claimRes.ok) return;
    assert.equal(claimRes.account.username, 'kaito');
    assert.equal(claimRes.account.betaSlot, 1);
    assert.equal(claimRes.account.betaCode, 'CHUCKWRKS');
    assert.equal(claimRes.betaStatus.devAccountClaimed, true);
    assert.equal(store.exportAllAccountBackups().length, 1);

    const secondClaim = await store.claimDevAccount({
      username: 'kaito',
      betaCode: 'CHUCKWRKS',
      password: 'AnotherPassword',
      confirmPassword: 'AnotherPassword',
    });
    assert.equal(secondClaim.ok, false);
    if (!secondClaim.ok) assert.equal(secondClaim.status, 409);

    // Sign in succeeds with claimed password (with or without leading '@') and rejects old fallback 'CHUCKWRKS'
    const signInOk = store.loginAccount({
      username: '@kaito',
      password: 'ChosenDevPass_42!',
      betaCode: 'CHUCKWRKS',
    });
    assert.equal(signInOk.ok, true);

    const oldFallbackBlocked = store.loginAccount({
      username: 'kaito',
      password: 'CHUCKWRKS',
      betaCode: 'CHUCKWRKS',
    });
    assert.equal(oldFallbackBlocked.ok, false);
    if (!oldFallbackBlocked.ok) assert.equal(oldFallbackBlocked.status, 401);

    // Env var override sets devEnvConfigured/devAccountClaimed and allows env password sign-in
    process.env.DEV_ACCOUNT_PASSWORD = 'EnvOverrideSecret_99';
    const freshEnvStore = new LocalAccountStore(path.join(dir, 'accounts-env.json'));
    assert.equal(freshEnvStore.getBetaStatus().devAccountClaimed, true);
    assert.equal(freshEnvStore.getBetaStatus().devEnvConfigured, true);

    const envLoginOk = freshEnvStore.loginAccount({
      username: 'kaito',
      password: 'EnvOverrideSecret_99',
      betaCode: 'CHUCKWRKS',
    });
    assert.equal(envLoginOk.ok, true);

    const claimBlockedByEnv = await freshEnvStore.claimDevAccount({
      username: 'kaito',
      betaCode: 'CHUCKWRKS',
      password: 'LocalOnlyDevPass_99',
      confirmPassword: 'LocalOnlyDevPass_99',
    });
    assert.equal(claimBlockedByEnv.ok, false);
    if (!claimBlockedByEnv.ok) assert.equal(claimBlockedByEnv.status, 409);
  } finally {
    if (prevEnvPass === undefined) {
      delete process.env.DEV_ACCOUNT_PASSWORD;
    } else {
      process.env.DEV_ACCOUNT_PASSWORD = prevEnvPass;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('LocalAccountStore secondary passcode supports first-run claim, lock, env override, and SESSION_SECRET override', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-dev-second-'));
  const prevSecond = process.env.DEV_SECOND_PASSCODE;
  const prevSession = process.env.SESSION_SECRET;
  delete process.env.DEV_SECOND_PASSCODE;
  delete process.env.SESSION_SECRET;

  try {
    const filePath = path.join(dir, 'accounts.json');
    const store = new LocalAccountStore(filePath);

    assert.deepEqual(store.getDevSecondCodeStatus(), { configured: false, envConfigured: false });
    assert.equal(store.verifyDevSecondCode('anything'), false);

    const shortClaim = await store.claimDevSecondCode({ secondCode: 'abc', confirmSecondCode: 'abc' });
    assert.equal(shortClaim.ok, false);
    if (!shortClaim.ok) assert.equal(shortClaim.status, 400);

    const mismatchClaim = await store.claimDevSecondCode({ secondCode: 'SecretPass1', confirmSecondCode: 'SecretPass2' });
    assert.equal(mismatchClaim.ok, false);
    if (!mismatchClaim.ok) assert.equal(mismatchClaim.status, 400);

    const claimOk = await store.claimDevSecondCode({ secondCode: '  StudioGate_2026!  ', confirmSecondCode: 'StudioGate_2026!' });
    assert.equal(claimOk.ok, true);
    assert.deepEqual(store.getDevSecondCodeStatus(), { configured: true, envConfigured: false });
    assert.equal(store.verifyDevSecondCode('StudioGate_2026!'), true);
    assert.equal(store.verifyDevSecondCode('studiogate_2026!'), false);

    // Persists across restart and blocks second claim
    const reloaded = new LocalAccountStore(filePath);
    assert.equal(reloaded.verifyDevSecondCode('StudioGate_2026!'), true);
    const secondClaim = await reloaded.claimDevSecondCode({ secondCode: 'NewGate_999!', confirmSecondCode: 'NewGate_999!' });
    assert.equal(secondClaim.ok, false);
    if (!secondClaim.ok) assert.equal(secondClaim.status, 409);

    // Account backups never expose secondary passcode hashes
    assert.equal(reloaded.exportAllAccountBackups().length, 0);

    // Env override takes precedence and blocks claiming on a fresh store
    process.env.DEV_SECOND_PASSCODE = 'EnvGateSecret_77';
    assert.deepEqual(reloaded.getDevSecondCodeStatus(), { configured: true, envConfigured: true });
    assert.equal(reloaded.verifyDevSecondCode('EnvGateSecret_77'), true);
    assert.equal(reloaded.verifyDevSecondCode('StudioGate_2026!'), false);

    const fresh = new LocalAccountStore(path.join(dir, 'accounts-fresh.json'));
    const blockedByEnv = await fresh.claimDevSecondCode({ secondCode: 'LocalGate_123' });
    assert.equal(blockedByEnv.ok, false);
    if (!blockedByEnv.ok) assert.equal(blockedByEnv.status, 409);

    // SESSION_SECRET env override (32+ chars) changes token signing key
    const reg = await fresh.registerAccount({ username: 'SessionRider', password: 'Password123!' });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;
    assert.ok(fresh.verifySessionToken(reg.token));

    process.env.SESSION_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
    assert.equal(fresh.verifySessionToken(reg.token), null);
    const envToken = fresh.createSessionToken(reg.account);
    assert.equal(fresh.verifySessionToken(envToken)?.accountId, reg.account.id);
  } finally {
    if (prevSecond === undefined) {
      delete process.env.DEV_SECOND_PASSCODE;
    } else {
      process.env.DEV_SECOND_PASSCODE = prevSecond;
    }
    if (prevSession === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = prevSession;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('LocalAccountStore seamlessly restores claimed @Kaito after simulated server reset via login or device backup', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-kaito-restore-'));
  const prevEnvPass = process.env.DEV_ACCOUNT_PASSWORD;
  delete process.env.DEV_ACCOUNT_PASSWORD;

  try {
    const store1 = new LocalAccountStore(path.join(dir, 'accounts-1.json'));
    const claimRes = await store1.claimDevAccount({
      username: 'Kaito',
      betaCode: 'CHUCKWRKS',
      password: 'RealDevPassword_2026!',
      confirmPassword: 'RealDevPassword_2026!',
    });
    assert.equal(claimRes.ok, true);
    if (!claimRes.ok) return;

    await store1.adminGrantToAccount('Kaito', {
      cashDelta: 15000,
      rpDelta: 1200,
      spDelta: 5,
      grantItemIds: ['bike:dev:studio-proto'],
    });
    const savedProgress = await store1.saveAccountProgress(claimRes.account.id, {
      bestScore: 4250,
    });
    assert.ok(savedProgress);
    const kaitoBackup = store1.getAccountWithBackupById(claimRes.account.id)?.accountBackup;
    assert.ok(kaitoBackup);

    // Simulated Cloud Run restart: brand-new accounts file with unclaimed @Kaito seed
    const store2 = new LocalAccountStore(path.join(dir, 'accounts-2.json'));
    assert.equal(store2.getBetaStatus().devAccountClaimed, false);

    // Wrong password with valid backup still rejected
    const badPwLogin = store2.loginAccount({
      username: 'Kaito',
      password: 'WrongPassword!',
      betaCode: 'CHUCKWRKS',
      deviceBackup: kaitoBackup,
    });
    assert.equal(badPwLogin.ok, false);

    // Matching password + CHUCKWRKS + backup restores credentials & progression cleanly
    const loginRestored = store2.loginAccount({
      username: '@Kaito',
      password: 'RealDevPassword_2026!',
      betaCode: 'CHUCKWRKS',
      deviceBackup: kaitoBackup,
    });
    assert.equal(loginRestored.ok, true);
    if (!loginRestored.ok) return;
    assert.equal(loginRestored.account.bestScore, 4250);
    assert.equal(loginRestored.account.progression.cash, DEFAULT_PLAYER_CASH + 15000);
    assert.ok(loginRestored.account.progression.ownedItems.includes('bike:dev:studio-proto'));
    assert.equal(loginRestored.betaStatus.devAccountClaimed, true);

    // Silent restoreFromDeviceBackup also recovers unclaimed @Kaito on another fresh store
    const store3 = new LocalAccountStore(path.join(dir, 'accounts-3.json'));
    const silentRestored = await store3.restoreFromDeviceBackup({
      accountBackup: kaitoBackup,
    });
    assert.equal(silentRestored.ok, true);
    if (!silentRestored.ok) return;
    assert.equal(silentRestored.account.username, 'kaito');
    assert.equal(silentRestored.account.bestScore, 4250);
    assert.equal(silentRestored.betaStatus.devAccountClaimed, true);

    // Claim remains permanently locked after restore
    const reClaim = await store3.claimDevAccount({
      username: 'Kaito',
      betaCode: 'CHUCKWRKS',
      password: 'HijackPassword',
      confirmPassword: 'HijackPassword',
    });
    assert.equal(reClaim.ok, false);
  } finally {
    if (prevEnvPass === undefined) {
      delete process.env.DEV_ACCOUNT_PASSWORD;
    } else {
      process.env.DEV_ACCOUNT_PASSWORD = prevEnvPass;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DevStudioStore.hydrateFromCloud restores onto fresh store, externalizes inline payloads, and skips stale clouds', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brakeless-cloud-hydrate-'));
  try {
    const store = new DevStudioStore(path.join(dir, 'dev-studio.json'));
    const largeGlbB64 = Buffer.alloc(72 * 1024, 0x2a).toString('base64');
    const customBike = createNewDevBikeSpec({
      id: 'dev-cloud-bike-1',
      name: 'Cloud Restored Proto',
      chassis: 'fixie',
      price: 4200,
    });
    customBike.importedParts = [
      {
        id: 'cloud-frame-part',
        slot: 'frame',
        name: 'Cloud Frame',
        format: 'glb',
        payloadData: largeGlbB64,
        replaceStockSlot: true,
        transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
      },
    ];

    const cloudState = {
      ...createDefaultDevStudioState('2026-06-01T12:00:00.000Z'),
      customBikes: [customBike],
      availability: {
        ...createDefaultDevStudioState().availability,
        'bike:dev:dev-cloud-bike-1': { dev: true, players: true },
      },
      pricing: {
        'bike:dev:dev-cloud-bike-1': 4200,
      },
      updatedAt: '2026-06-01T12:00:00.000Z',
    };

    const hydratedRes = await store.hydrateFromCloud(cloudState);
    assert.equal(hydratedRes.hydrated, true);
    assert.equal(hydratedRes.state.customBikes.length, 1);
    assert.equal(hydratedRes.state.customBikes[0].importedParts[0].payloadData, '');
    assert.equal(
      hydratedRes.state.customBikes[0].importedParts[0].payloadUrl,
      '/api/dev/assets/cloud-frame-part.glb'
    );
    assert.equal(hydratedRes.publicState.customBikes.length, 1);
    assert.equal(
      existsSync(path.join(store.getAssetsDir(), 'cloud-frame-part.glb')),
      true
    );

    // An older cloud snapshot must NOT overwrite newer local edits
    const localEdit = await store.saveBikeTune({
      frameKey: 'tsunami-snm100',
      hopHeightM: 0.68,
      wheelieAngleDeg: 58,
      weightKg: 7.4,
      accelFactor: 1.08,
    });
    assert.ok(localEdit);

    const staleRes = await store.hydrateFromCloud({
      ...createDefaultDevStudioState('2025-01-01T00:00:00.000Z'),
      updatedAt: '2025-01-01T00:00:00.000Z',
    });
    assert.equal(staleRes.hydrated, false);
    assert.equal(store.getStudioState().customBikes.length, 1);
    assert.equal(store.getStudioState().bikeTunes?.['tsunami-snm100']?.hopHeightM, 0.68);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('mergePlayerProgressionData keeps highest stats, cash, DS records, and unites ownedItems', () => {
  const local = normalizePlayerProgression({
    rankPoints: 850,
    skillPoints: 2,
    totalSkillPointsEarned: 6,
    cash: 2100,
    ownedItems: ['bike:tsunami-snm100', 'part:wheelset:trispoke-disc'],
    racesCompleted: 4,
    raceWins: 1,
    bestRaceRank: 3,
    dsRaces: 5,
    dsWins: 3,
    dsLosses: 2,
    dsBestTimeSec: 11.42,
    stats: { windResistance: 2, strength: 1, speed: 1 },
  });
  const remote = normalizePlayerProgression({
    rankPoints: 1400,
    skillPoints: 3,
    totalSkillPointsEarned: 9,
    cash: 5400,
    ownedItems: ['part:wheelset:trispoke-disc', 'bike:dev:club-racer'],
    racesCompleted: 7,
    raceWins: 2,
    bestRaceRank: 1,
    dsRaces: 4,
    dsWins: 4,
    dsLosses: 1,
    dsBestTimeSec: 10.95,
    stats: { windResistance: 3, strength: 2, speed: 2 },
  });

  const merged = mergePlayerProgressionData(local, remote);
  assert.equal(merged.rankPoints, 1400);
  assert.equal(merged.cash, 5400);
  assert.equal(merged.racesCompleted, 7);
  assert.equal(merged.raceWins, 2);
  assert.equal(merged.bestRaceRank, 1);
  assert.equal(merged.dsRaces, 5);
  assert.equal(merged.dsWins, 4);
  assert.equal(merged.dsBestTimeSec, 10.95);
  assert.deepEqual(merged.stats, { windResistance: 3, strength: 2, speed: 2 });
  assert.deepEqual(merged.ownedItems, [
    'bike:tsunami-snm100',
    'part:wheelset:trispoke-disc',
    'bike:dev:club-racer',
  ]);
});

test('unified dual-side pedal duplication normalizes, mounts both L/R sides as 1 part, syncs transforms, and promotes 1 catalog item', async () => {
  // Asymmetric triangle in +X/+Z so X-mirror vs rotateY180 vs exact produce distinct vertex positions & windings
  const asymPedalObj = [
    'v 0.02 0.00 0.01',
    'v 0.12 0.00 0.01',
    'v 0.04 0.02 0.07',
    'f 1 2 3',
  ].join('\n');
  const parsedTemplate = await parseDevModelAsset('obj', asymPedalObj);

  // Normalization keeps duplicateBothSides / oppositeSideMode only for pedal slots
  const normalizedPedal = normalizeDevImportedPartSpec({
    id: 'norm-pedal-1',
    slot: 'pedals',
    name: 'Dual Strap Pedal',
    format: 'obj',
    payloadData: asymPedalObj,
    duplicateBothSides: true,
    oppositeSideMode: 'mirrorX',
    transform: { pos: [0.02, 0.01, -0.005], rot: [5, 12, -8], scale: [1.1, 1.1, 1.1] },
  });
  assert.ok(normalizedPedal);
  assert.equal(normalizedPedal.duplicateBothSides, true);
  assert.equal(normalizedPedal.oppositeSideMode, 'mirrorX');

  const normalizedFrame = normalizeDevImportedPartSpec({
    id: 'norm-frame-1',
    slot: 'frame',
    name: 'Frame',
    format: 'obj',
    payloadData: asymPedalObj,
    duplicateBothSides: true,
    oppositeSideMode: 'mirrorX',
  });
  assert.ok(normalizedFrame);
  assert.equal(normalizedFrame.duplicateBothSides, undefined);
  assert.equal(normalizedFrame.oppositeSideMode, undefined);

  const makePedalRig = () => {
    const root = new THREE.Group();
    const crankSpinGroup = new THREE.Group();
    const crankArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.17));
    const chainringMesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.1, 0.1));
    crankSpinGroup.add(crankArmMesh, chainringMesh);

    const leftPedalFitGroup = new THREE.Group();
    leftPedalFitGroup.userData = { studioKind: 'part', studioPart: 'leftPedal' };
    const leftPedalMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.08));
    leftPedalFitGroup.add(leftPedalMesh);

    const rightPedalFitGroup = new THREE.Group();
    rightPedalFitGroup.userData = { studioKind: 'part', studioPart: 'rightPedal' };
    const rightPedalMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.08));
    rightPedalFitGroup.add(rightPedalMesh);

    const pedalsFitGroup = new THREE.Group();
    pedalsFitGroup.userData = { studioKind: 'part', studioPart: 'pedals' };

    crankSpinGroup.add(leftPedalFitGroup, rightPedalFitGroup, pedalsFitGroup);
    root.add(crankSpinGroup);

    tagSlotSubMeshes(leftPedalFitGroup, 'leftPedal');
    tagSlotSubMeshes(rightPedalFitGroup, 'rightPedal');
    tagSlotSubMeshes(crankSpinGroup, 'crankset');

    return {
      root,
      crankSpinGroup,
      crankArmMesh,
      chainringMesh,
      leftPedalFitGroup,
      leftPedalMesh,
      rightPedalFitGroup,
      rightPedalMesh,
      pedalsFitGroup,
    };
  };

  // Case A: slot 'pedals' + duplicateBothSides + mirrorX mounts primary on rightPedal and mirrored duplicate on leftPedal
  registerParsedDevModelTemplate('dual-pedal-mirror', parsedTemplate.clone(true));
  const subNodes = inspectGroupSubNodes(parsedTemplate);
  assert.ok(subNodes.length >= 1);
  const subId = subNodes[0].subNodeId;

  const bikeMirror = normalizeDevCustomBikeSpec({
    id: 'dev-dual-pedal-mirror',
    name: 'Dual Pedal Mirror Bike',
    chassis: 'fixie',
    importedParts: [
      {
        id: 'dual-pedal-mirror',
        slot: 'pedals',
        name: 'CNC Platform Pedal',
        format: 'obj',
        payloadData: asymPedalObj,
        replaceStockSlot: true,
        duplicateBothSides: true,
        oppositeSideMode: 'mirrorX',
        transform: { pos: [0.03, 0.01, -0.02], rot: [10, 20, -15], scale: [1.2, 1.2, 1.2] },
        subPartTransforms: {
          [subId]: { pos: [0.015, 0, 0.005], rot: [0, 12, 6], scale: [1, 1, 1] },
        },
      },
    ],
  });
  assert.ok(bikeMirror);
  const rigA = makePedalRig();
  const cleanA = mountDevBikeImportedParts(
    bikeMirror,
    {
      crankset: rigA.crankSpinGroup,
      leftPedal: rigA.leftPedalFitGroup,
      rightPedal: rigA.rightPedalFitGroup,
      pedals: rigA.pedalsFitGroup,
    },
    []
  );

  // Stock pedals hidden on BOTH sides, crank/chainring still visible, pedalsFitGroup untouched
  assert.equal(rigA.leftPedalMesh.visible, false);
  assert.equal(rigA.rightPedalMesh.visible, false);
  assert.equal(rigA.crankArmMesh.visible, true);
  assert.equal(rigA.chainringMesh.visible, true);
  assert.equal(rigA.pedalsFitGroup.children.length, 0);

  const primaryRight = rigA.rightPedalFitGroup.children.find(
    (c) => c.userData?.studioKind === 'devImported' && !c.userData?.devOppositeDuplicate
  );
  const oppLeft = rigA.leftPedalFitGroup.children.find(
    (c) => c.userData?.studioKind === 'devImported' && c.userData?.devOppositeDuplicate === true
  );
  assert.ok(primaryRight);
  assert.ok(oppLeft);

  // Primary keeps +X position; opposite negates X position & Y/Z rotations while keeping positive scale
  assert.ok(Math.abs(primaryRight.position.x - 0.03) < 1e-6);
  assert.ok(Math.abs(oppLeft.position.x - -0.03) < 1e-6);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(oppLeft.rotation.y) - -20) < 1e-4);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(oppLeft.rotation.z) - 15) < 1e-4);
  assert.ok(oppLeft.scale.x > 0 && oppLeft.scale.y > 0 && oppLeft.scale.z > 0);

  // Mirrored geometry flips X coordinates & triangle winding cleanly
  let primaryMesh: THREE.Mesh | null = null;
  let oppMesh: THREE.Mesh | null = null;
  primaryRight.traverse((n) => {
    if (!primaryMesh && n instanceof THREE.Mesh) primaryMesh = n;
  });
  oppLeft.traverse((n) => {
    if (!oppMesh && n instanceof THREE.Mesh) oppMesh = n;
  });
  assert.ok(primaryMesh && oppMesh);
  const pPos = (primaryMesh as THREE.Mesh).geometry.getAttribute('position');
  const oPos = (oppMesh as THREE.Mesh).geometry.getAttribute('position');
  // Winding swapped vertices 1 and 2, and negated X on all vertices:
  assert.ok(Math.abs(oPos.getX(0) - -pPos.getX(0)) < 1e-6);
  assert.ok(Math.abs(oPos.getX(1) - -pPos.getX(2)) < 1e-6);
  assert.ok(Math.abs(oPos.getX(2) - -pPos.getX(1)) < 1e-6);

  // Live transform updates via applyDevPartTransformsToBuiltBike sync both sides as one part
  const updatedPart = {
    ...bikeMirror.importedParts[0],
    transform: { pos: [0.05, -0.01, 0.02] as [number, number, number], rot: [4, -18, 9] as [number, number, number], scale: [1.3, 1.3, 1.3] as [number, number, number] },
    deletedSubParts: [subId],
  };
  applyDevPartTransformsToBuiltBike(rigA.root, updatedPart);
  assert.ok(Math.abs(primaryRight.position.x - 0.05) < 1e-6);
  assert.ok(Math.abs(oppLeft.position.x - -0.05) < 1e-6);
  assert.ok(Math.abs(oppLeft.scale.x - 1.3) < 1e-6);
  let oppSubVisible = true;
  oppLeft.traverse((n) => {
    if (n.userData?.studioKind === 'devImportedSub' && n.userData?.subNodeId === subId && n instanceof THREE.Group) {
      oppSubVisible = n.visible;
    }
  });
  assert.equal(oppSubVisible, false);
  cleanA();

  // Case B: leftPedal + duplicateBothSides + rotateY180 mounts primary on leftPedal and opposite on rightPedal
  registerParsedDevModelTemplate('dual-pedal-rot180', parsedTemplate.clone(true));
  const bikeRot = normalizeDevCustomBikeSpec({
    id: 'dev-dual-pedal-rot',
    name: 'Dual Pedal Rot180 Bike',
    chassis: 'mtb',
    importedParts: [
      {
        id: 'dual-pedal-rot180',
        slot: 'leftPedal',
        name: 'Left-First Clipless',
        format: 'obj',
        payloadData: asymPedalObj,
        replaceStockSlot: true,
        duplicateBothSides: true,
        oppositeSideMode: 'rotateY180',
        transform: { pos: [-0.04, 0, 0.01], rot: [0, 8, 4], scale: [1, 1, 1] },
      },
    ],
  });
  assert.ok(bikeRot);
  const rigB = makePedalRig();
  const cleanB = mountDevBikeImportedParts(
    bikeRot,
    {
      crankset: rigB.crankSpinGroup,
      leftPedal: rigB.leftPedalFitGroup,
      rightPedal: rigB.rightPedalFitGroup,
      pedals: rigB.pedalsFitGroup,
    },
    []
  );
  const primaryLeft = rigB.leftPedalFitGroup.children.find(
    (c) => c.userData?.studioKind === 'devImported' && !c.userData?.devOppositeDuplicate
  );
  const oppRight = rigB.rightPedalFitGroup.children.find(
    (c) => c.userData?.studioKind === 'devImported' && c.userData?.devOppositeDuplicate === true
  );
  assert.ok(primaryLeft);
  assert.ok(oppRight);
  assert.ok(Math.abs(primaryLeft.position.x - -0.04) < 1e-6);
  assert.ok(Math.abs(oppRight.position.x - 0.04) < 1e-6);
  assert.equal(rigB.leftPedalMesh.visible, false);
  assert.equal(rigB.rightPedalMesh.visible, false);
  cleanB();

  // Case C: extractCustomAssetsFromBike promotes dual-side pedal as 1 single catalog custom part and equips both sides in-game
  const extracted = extractCustomAssetsFromBike(bikeMirror, [], []);
  assert.equal(extracted.customParts.length, 1);
  assert.equal(extracted.customParts[0].category, 'pedals');
  assert.equal(extracted.customParts[0].part.duplicateBothSides, true);
  assert.equal(extracted.customParts[0].part.oppositeSideMode, 'mirrorX');

  setRegisteredDevBikeProfiles({
    customParts: extracted.customParts,
  });
  const rigC = makePedalRig();
  const cleanC = mountSelectedCustomPartsForConfig(
    {
      ...DEFAULT_BIKE_CONFIG,
      pedalStyle: `custom:${extracted.customParts[0].id}`,
    },
    {
      crankset: rigC.crankSpinGroup,
      leftPedal: rigC.leftPedalFitGroup,
      rightPedal: rigC.rightPedalFitGroup,
      pedals: rigC.pedalsFitGroup,
    },
    []
  );
  assert.equal(rigC.leftPedalMesh.visible, false);
  assert.equal(rigC.rightPedalMesh.visible, false);
  assert.ok(rigC.rightPedalFitGroup.children.some((c) => c.userData?.studioKind === 'devImported'));
  assert.ok(
    rigC.leftPedalFitGroup.children.some(
      (c) => c.userData?.studioKind === 'devImported' && c.userData?.devOppositeDuplicate === true
    )
  );
  cleanC();
  setRegisteredDevBikeProfiles({ customParts: [] });
});

test('cyclist.glb ships with compressed textures <= 1028x1028', () => {
  const glbPath = path.resolve(process.cwd(), 'public/models/cyclist.glb');
  assert.equal(existsSync(glbPath), true, 'Expected public/models/cyclist.glb to exist');
  const buf = readFileSync(glbPath);
  assert.equal(buf.toString('ascii', 0, 4), 'glTF', 'Expected valid GLB header');

  const jsonLen = buf.readUInt32LE(12);
  const jsonText = buf.subarray(20, 20 + jsonLen).toString('utf8');
  const gltf = JSON.parse(jsonText) as {
    images?: Array<{ mimeType?: string; bufferView?: number; name?: string }>;
    bufferViews?: Array<{ byteOffset?: number; byteLength: number }>;
  };
  const binChunkOffset = 20 + jsonLen;
  assert.equal(buf.toString('ascii', binChunkOffset + 4, binChunkOffset + 8), 'BIN\0');
  const binStart = binChunkOffset + 8;

  const images = gltf.images ?? [];
  const views = gltf.bufferViews ?? [];
  assert.ok(images.length > 0, 'Expected embedded images inside cyclist.glb');

  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    assert.ok(typeof img.bufferView === 'number', `Image ${i} missing bufferView`);
    const bv = views[img.bufferView];
    const start = binStart + (bv.byteOffset ?? 0);
    const slice = buf.subarray(start, start + bv.byteLength);

    let w = 0;
    let h = 0;
    if (slice[0] === 0x89 && slice[1] === 0x50 && slice[2] === 0x4e && slice[3] === 0x47) {
      w = slice.readUInt32BE(16);
      h = slice.readUInt32BE(20);
    } else if (slice[0] === 0xff && slice[1] === 0xd8) {
      let off = 2;
      while (off + 9 < slice.length) {
        if (slice[off] !== 0xff) {
          off++;
          continue;
        }
        const marker = slice[off + 1];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          h = slice.readUInt16BE(off + 5);
          w = slice.readUInt16BE(off + 7);
          break;
        }
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          off += 2;
        } else {
          const segLen = slice.readUInt16BE(off + 2);
          off += 2 + segLen;
        }
      }
    }
    assert.ok(w > 0 && h > 0, `Could not parse dimensions for image ${i} (${img.name ?? img.mimeType})`);
    assert.ok(w <= 1028 && h <= 1028, `Image ${i} exceeds 1028x1028: ${w}x${h}`);
  }
});

test('feature:multiplayer is registered in CODED_FEATURE_CATALOG and can be disabled in Dev Studio availability', () => {
  assert.ok(
    CODED_FEATURE_CATALOG.some((feat) => feat.id === 'feature:multiplayer'),
    'Expected feature:multiplayer in CODED_FEATURE_CATALOG'
  );
  const initial = createDefaultDevStudioState();
  assert.equal(
    isCatalogItemAvailableForUser(initial.availability, 'feature:multiplayer', false, true),
    true
  );
  assert.equal(
    isCatalogItemAvailableForUser(initial.availability, 'feature:multiplayer', true, true),
    true
  );

  const disabledForPlayers = applyAvailabilityBatch(initial.availability, initial.customBikes, {
    'feature:multiplayer': { players: false },
  });
  const playersPublic = toPublicDevState(
    { ...initial, availability: disabledForPlayers.availability },
    false
  );
  const devPublic = toPublicDevState(
    { ...initial, availability: disabledForPlayers.availability },
    true
  );
  assert.equal(
    isCatalogItemAvailableForUser(playersPublic.availability, 'feature:multiplayer', false, true),
    false
  );
  assert.equal(
    isCatalogItemAvailableForUser(devPublic.availability, 'feature:multiplayer', true, true),
    true
  );

  const disabledForAll = applyAvailabilityBatch(
    disabledForPlayers.availability,
    disabledForPlayers.customBikes,
    {
      'feature:multiplayer': { dev: false, players: false },
    }
  );
  const devDisabledPublic = toPublicDevState(
    { ...initial, availability: disabledForAll.availability },
    true
  );
  assert.equal(
    isCatalogItemAvailableForUser(devDisabledPublic.availability, 'feature:multiplayer', true, true),
    false
  );
});

test('cyclist-1/2/3 GLB variants ship with compressed textures <= 1028x1028', () => {
  for (const filename of ['cyclist-1.glb', 'cyclist-2.glb', 'cyclist-3.glb']) {
    const glbPath = path.resolve(process.cwd(), 'public/models', filename);
    assert.equal(existsSync(glbPath), true, `Expected public/models/${filename} to exist`);
    const buf = readFileSync(glbPath);
    assert.equal(buf.toString('ascii', 0, 4), 'glTF', `Expected valid GLB header for ${filename}`);

    const jsonLen = buf.readUInt32LE(12);
    const jsonText = buf.subarray(20, 20 + jsonLen).toString('utf8');
    const gltf = JSON.parse(jsonText) as {
      images?: Array<{ mimeType?: string; bufferView?: number; name?: string }>;
      bufferViews?: Array<{ byteOffset?: number; byteLength: number }>;
    };
    const binChunkOffset = 20 + jsonLen;
    assert.equal(buf.toString('ascii', binChunkOffset + 4, binChunkOffset + 8), 'BIN\0');
    const binStart = binChunkOffset + 8;

    const images = gltf.images ?? [];
    const views = gltf.bufferViews ?? [];
    assert.ok(images.length > 0, `Expected embedded images inside ${filename}`);

    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      assert.ok(typeof img.bufferView === 'number', `${filename} image ${i} missing bufferView`);
      const bv = views[img.bufferView];
      const start = binStart + (bv.byteOffset ?? 0);
      const slice = buf.subarray(start, start + bv.byteLength);

      let w = 0;
      let h = 0;
      if (slice[0] === 0x89 && slice[1] === 0x50 && slice[2] === 0x4e && slice[3] === 0x47) {
        w = slice.readUInt32BE(16);
        h = slice.readUInt32BE(20);
      } else if (slice[0] === 0xff && slice[1] === 0xd8) {
        let off = 2;
        while (off + 9 < slice.length) {
          if (slice[off] !== 0xff) {
            off++;
            continue;
          }
          const marker = slice[off + 1];
          if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
            h = slice.readUInt16BE(off + 5);
            w = slice.readUInt16BE(off + 7);
            break;
          }
          if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
            off += 2;
          } else {
            const segLen = slice.readUInt16BE(off + 2);
            off += 2 + segLen;
          }
        }
      }
      assert.ok(w > 0 && h > 0, `${filename}: Could not parse image ${i} (${img.name ?? img.mimeType})`);
      assert.ok(w <= 1028 && h <= 1028, `${filename}: Image ${i} exceeds 1028x1028: ${w}x${h}`);
    }
  }
});

test('character variant feature flags are registered in CODED_FEATURE_CATALOG and support Dev Studio availability', () => {
  const variantFeatureIds = [
    'feature:character-cyclist-1',
    'feature:character-cyclist-2',
    'feature:character-cyclist-3',
  ] as const;

  for (const id of variantFeatureIds) {
    assert.ok(
      CODED_FEATURE_CATALOG.some((feat) => feat.id === id),
      `Expected ${id} in CODED_FEATURE_CATALOG`
    );
  }

  const initial = createDefaultDevStudioState();
  for (const id of variantFeatureIds) {
    assert.equal(isCatalogItemAvailableForUser(initial.availability, id, false, true), true);
    assert.equal(isCatalogItemAvailableForUser(initial.availability, id, true, true), true);
  }

  const partial = applyAvailabilityBatch(initial.availability, initial.customBikes, {
    'feature:character-cyclist-1': { players: false },
    'feature:character-cyclist-2': { dev: false, players: false },
  });
  const playersPublic = toPublicDevState({ ...initial, availability: partial.availability }, false);
  const devPublic = toPublicDevState({ ...initial, availability: partial.availability }, true);

  assert.equal(
    isCatalogItemAvailableForUser(playersPublic.availability, 'feature:character-cyclist-1', false, true),
    false
  );
  assert.equal(
    isCatalogItemAvailableForUser(devPublic.availability, 'feature:character-cyclist-1', true, true),
    true
  );
  assert.equal(
    isCatalogItemAvailableForUser(playersPublic.availability, 'feature:character-cyclist-2', false, true),
    false
  );
  assert.equal(
    isCatalogItemAvailableForUser(devPublic.availability, 'feature:character-cyclist-2', true, true),
    false
  );
  assert.equal(
    isCatalogItemAvailableForUser(playersPublic.availability, 'feature:character-cyclist-3', false, true),
    true
  );
});

test('curlCyclistHandsInGeometry curls fingers and thumb symmetrically around grip and handles quantized buffers', () => {
  // Non-hand geometry is skipped without mutating its attribute arrays
  const torsoGeo = new THREE.BufferGeometry();
  const torsoPos = new THREE.Float32BufferAttribute([0.1, 0.4, 0.0, -0.5, 0.54, 0.05], 3);
  torsoGeo.setAttribute('position', torsoPos);
  assert.equal(curlCyclistHandsInGeometry(torsoGeo), false);
  assert.ok(Math.abs(torsoPos.getX(0) - 0.1) < 1e-6);
  assert.ok(Math.abs(torsoPos.getX(1) - -0.5) < 1e-6);

  // Synthetic Float32 hand vertices: torso/wrist (untouched), right+left middle tip, right+left thumb tip, right pinky tip
  const handGeo = new THREE.BufferGeometry();
  handGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0.68, 0.543, 0.055,   // 0: wrist (untouched)
        0.872, 0.545, 0.045,  // 1: right middle fingertip
        -0.872, 0.545, 0.045, // 2: left middle fingertip
        0.77, 0.51, -0.035,   // 3: right thumb tip
        -0.77, 0.51, -0.035,  // 4: left thumb tip
        0.841, 0.545, 0.087,  // 5: right pinky fingertip
      ],
      3
    )
  );
  handGeo.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      [
        0, 1, 0,
        0, 1, 0,
        0, 1, 0,
        0.2, 0.6, -0.77,
        -0.2, 0.6, -0.77,
        0, 1, 0,
      ],
      3
    )
  );
  assert.equal(curlCyclistHandsInGeometry(handGeo), true);

  const pos = handGeo.getAttribute('position');
  const norm = handGeo.getAttribute('normal');
  // Wrist stays pinned
  assert.ok(Math.abs(pos.getX(0) - 0.68) < 1e-6 && Math.abs(pos.getY(0) - 0.543) < 1e-6);

  // Middle fingertip curls sharply downward (-Y) and wraps back toward wrist (-X)
  assert.ok(pos.getX(1) < 0.76, `Expected curled middle tip X < 0.76, got ${pos.getX(1)}`);
  assert.ok(pos.getY(1) < 0.505, `Expected curled middle tip Y < 0.505, got ${pos.getY(1)}`);
  // Dorsal normal rotates away from straight +Y as fingertip tucks under the bar
  assert.ok(norm.getY(1) < -0.2, `Expected curled fingertip dorsal normal pointing down, got ${norm.getY(1)}`);
  const nLen = Math.hypot(norm.getX(1), norm.getY(1), norm.getZ(1));
  assert.ok(Math.abs(nLen - 1) < 1e-4, 'Deformed normals must stay unit length');

  // Pinky wraps downward around the same grip cylinder
  assert.ok(pos.getX(5) < 0.785 && pos.getY(5) < 0.505);

  // Thumb curls downward underneath the bar and swings inward (+Z toward palm)
  assert.ok(pos.getY(3) < 0.495, `Expected thumb tip below 0.495, got ${pos.getY(3)}`);
  assert.ok(pos.getZ(3) > -0.02, `Expected thumb tip tucked inward (Z > -0.02), got ${pos.getZ(3)}`);

  // Exact left/right mirror symmetry for positions and normals
  assert.ok(Math.abs(pos.getX(1) + pos.getX(2)) < 1e-5);
  assert.ok(Math.abs(pos.getY(1) - pos.getY(2)) < 1e-5);
  assert.ok(Math.abs(pos.getZ(1) - pos.getZ(2)) < 1e-5);
  assert.ok(Math.abs(norm.getX(1) + norm.getX(2)) < 1e-5);
  assert.ok(Math.abs(norm.getY(1) - norm.getY(2)) < 1e-5);
  assert.ok(Math.abs(pos.getX(3) + pos.getX(4)) < 1e-5);
  assert.ok(Math.abs(pos.getY(3) - pos.getY(4)) < 1e-5);
  assert.ok(Math.abs(pos.getZ(3) - pos.getZ(4)) < 1e-5);

  // Quantized Int16/Int8 normalized attributes (as emitted by KHR_mesh_quantization) upgrade cleanly to Float32
  const qGeo = new THREE.BufferGeometry();
  const qPos = new Int16Array([Math.round(0.86 * 32767), Math.round(0.545 * 32767), Math.round(0.045 * 32767)]);
  const qNorm = new Int8Array([0, 127, 0]);
  qGeo.setAttribute('position', new THREE.Int16BufferAttribute(qPos, 3, true));
  qGeo.setAttribute('normal', new THREE.Int8BufferAttribute(qNorm, 3, true));
  assert.equal(curlCyclistHandsInGeometry(qGeo), true);
  assert.ok(qGeo.getAttribute('position').array instanceof Float32Array);
  assert.ok(qGeo.getAttribute('normal').array instanceof Float32Array);
  assert.ok(qGeo.getAttribute('position').getY(0) < 0.505);

  // Hand frame: full pronation points both palms downward (-Y) and pinkies outward; neutral points palms inward
  const dir = { x: 0, y: 0, z: 0 };
  const pole = { x: 0, y: 0, z: 0 };
  const palm = { x: 0, y: 0, z: 0 };
  computeCyclistHandFrame(-1, 0, -0.3, -0.95, 1, 0, 0, 1, dir, pole, palm);
  assert.ok(pole.x < -0.95 && palm.y < -0.85, 'Left flat-bar grip should face palm down with pinky left');
  computeCyclistHandFrame(1, 0, -0.3, -0.95, 1, 0, 0, 1, dir, pole, palm);
  assert.ok(pole.x > 0.95 && palm.y < -0.85, 'Right flat-bar grip should face palm down with pinky right');
  computeCyclistHandFrame(-1, 0, 0, -1, 1, 0, 0, 0, dir, pole, palm);
  assert.ok(palm.x > 0.95 && pole.y < -0.95, 'Left neutral grip should face palm inward (+X) with pinky down');
  computeCyclistHandFrame(1, 0, 0, -1, 1, 0, 0, 0, dir, pole, palm);
  assert.ok(palm.x < -0.95 && pole.y < -0.95, 'Right neutral grip should face palm inward (-X) with pinky down');
});

test('DevStudio auto-rigging, typography, map earnings, and customizer menu availability toggles', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dev-studio-v2-'));
  try {
    const store = new DevStudioStore(path.join(dir, 'dev-studio.json'));

    // Menu availability includes fixie/mtb categories and customizer tabs
    assert.ok(CODED_FEATURE_CATALOG.some((f) => f.id === 'feature:category-fixie'));
    assert.ok(CODED_FEATURE_CATALOG.some((f) => f.id === 'feature:category-mtb'));
    assert.ok(CODED_FEATURE_CATALOG.some((f) => f.id === 'feature:customizer-tab-frameset'));

    // Auto-detect bones & scale on uploaded character mesh group
    const dummyGroup = new THREE.Group();
    const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.72, 0.28));
    bodyMesh.name = 'TorsoMesh';
    const boneHead = new THREE.Bone();
    boneHead.name = 'mixamorigHead';
    const boneLIndex = new THREE.Bone();
    boneLIndex.name = 'mixamorigLeftHandIndex1';
    dummyGroup.add(bodyMesh, boneHead, boneLIndex);
    const detected = autoDetectRigFromObject(dummyGroup);
    assert.ok(detected.detectedNames.some((n) => n.includes('mixamorigHead')));
    assert.ok(detected.detectedNames.some((n) => n.includes('mixamorigLeftHandIndex1')));
    assert.equal(detected.detectedBoneCount, 2);
    assert.equal(detected.detectedFingerBoneCount, 1);
    assert.equal(detected.fingers.length, 10);

    const charRes = await store.saveAutoRigCharacter({
      id: 'street-rig-1',
      name: 'Street Rigged Rider',
      format: 'obj',
      payloadData: 'v 0 0 0\nv 0.4 0 0\nv 0 1.7 0\nf 1 2 3',
      scale: 1,
      joints: detected.joints,
      fingers: detected.fingers,
      fingerCurlGrip: 0.75,
      clothing: [
        {
          id: 'hoodie-1',
          name: 'Windbreaker Hoodie',
          slot: 'top',
          format: 'obj',
          payloadData: 'v 0 0 0\nv 0.3 0 0\nv 0 0.5 0\nf 1 2 3',
          autoGroupWithCharacter: true,
          bindToBones: true,
          visible: true,
        },
      ],
    });
    assert.ok(charRes);
    assert.ok(charRes);
    assert.ok(charRes.character);
    assert.equal(charRes.character.clothing.length, 1);

    // Typography save & public state sync
    const typoRes = await store.saveTypography({
      displayFont: 'Orbitron',
      bodyFont: 'Outfit',
      monoFont: 'JetBrains Mono',
      headingWeight: 800,
      headingTrackingEm: 0.04,
      uiScalePct: 105,
    });
    assert.equal(typoRes.publicState.typography?.displayFont, 'Orbitron');
    assert.equal(typoRes.publicState.typography?.headingWeight, 800);

    // Map Earnings rules override awardProgressionFromRun payouts cleanly
    const earnRes = await store.saveMapEarnings({
      'swiss-alps': {
        enabled: true,
        baseCash: 150,
        cashPerKm: 120,
        scoreMultiplier: 0.05,
        winBonus: 0,
        minDistanceM: 100,
        maxPayout: 2000,
        requireFinish: false,
      },
      city: {
        enabled: false,
        baseCash: 500,
        cashPerKm: 100,
        scoreMultiplier: 0,
        winBonus: 0,
        minDistanceM: 0,
        maxPayout: 2000,
        requireFinish: false,
      },
    });

    const swAward = awardProgressionFromRun(DEFAULT_PLAYER_PROGRESSION, {
      mapId: 'swiss-alps',
      distanceMeters: 2000,
      score: 1000,
      reason: 'crash',
      mapEarningRules: earnRes.publicState.mapEarnings ?? null,
    });
    // 150 + (2 * 120) + (1000 * 0.05) = 440
    assert.equal(swAward.cashEarned, 440);

    const disabledAward = awardProgressionFromRun(DEFAULT_PLAYER_PROGRESSION, {
      mapId: 'city',
      distanceMeters: 3000,
      score: 2000,
      reason: 'crash',
      mapEarningRules: earnRes.publicState.mapEarnings ?? null,
    });
    assert.equal(disabledAward.cashEarned, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('doesAvailabilityUpdateAffectPlayers isolates dev-only changes from live players', () => {
  const prevAvail = {
    'bike:dev:proto-1': { dev: false, players: false },
    'map:city': { dev: true, players: true },
  };
  // Toggling dev-only visibility on an item players cannot see must NOT disturb players
  assert.equal(
    doesAvailabilityUpdateAffectPlayers({
      prevAvailability: prevAvail,
      nextAvailability: {
        ...prevAvail,
        'bike:dev:proto-1': { dev: true, players: false },
      },
    }),
    false
  );
  // Changing price or stock on a dev-only item must NOT disturb players
  assert.equal(
    doesAvailabilityUpdateAffectPlayers({
      prevAvailability: prevAvail,
      nextAvailability: prevAvail,
      prevPricing: { 'bike:dev:proto-1': 0 },
      nextPricing: { 'bike:dev:proto-1': 5000 },
      prevStockLimits: { 'bike:dev:proto-1': null },
      nextStockLimits: { 'bike:dev:proto-1': 10 },
      resetStockClaims: ['bike:dev:proto-1'],
    }),
    false
  );
  // Changing players flag MUST notify players
  assert.equal(
    doesAvailabilityUpdateAffectPlayers({
      prevAvailability: prevAvail,
      nextAvailability: {
        ...prevAvail,
        'bike:dev:proto-1': { dev: true, players: true },
      },
    }),
    true
  );
  // Changing price or stock on a player-visible item MUST notify players
  assert.equal(
    doesAvailabilityUpdateAffectPlayers({
      prevAvailability: prevAvail,
      nextAvailability: prevAvail,
      prevPricing: { 'map:city': 0 },
      nextPricing: { 'map:city': 1000 },
    }),
    true
  );
});

test('explicit empty compatibleParts arrays disable all options while undefined stays unrestricted', () => {
  const devBike = createNewDevBikeSpec({
    id: 'dev-empty-compat',
    name: 'Locked Prototype',
    chassis: 'fixie',
  });
  devBike.compatibleParts = {
    wheelsets: [],
    frameColors: [],
  };

  // Explicit [] disables everything
  assert.equal(isCompatCategoryRestricted(devBike, 'wheelsets', ['trispoke-disc']), true);
  assert.equal(isPartCompatibleWithDevBike(devBike, 'wheelsets', 'trispoke-disc'), false);
  assert.equal(
    isCompatCategoryRestricted(devBike, 'frameColors', ['#dc2626', '#1c1917']),
    true
  );
  assert.deepEqual(
    getVisibleColorSwatchesForDevBike(
      [
        { name: 'Crimson', hex: '#dc2626' },
        { name: 'Obsidian', hex: '#1c1917' },
      ],
      devBike,
      'frameColors'
    ),
    []
  );

  // Omitted key (undefined) stays unrestricted for backwards compatibility
  assert.equal(isCompatCategoryRestricted(devBike, 'handlebars', ['dropbar-1']), false);
  assert.equal(isPartCompatibleWithDevBike(devBike, 'handlebars', 'dropbar-1'), true);

  // Normalization preserves explicit [] arrays
  const normalized = normalizeDevCustomBikeSpec(devBike);
  assert.ok(normalized);
  assert.deepEqual(normalized.compatibleParts.wheelsets, []);
  assert.deepEqual(normalized.compatibleParts.frameColors, []);
});




