import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  FIRESTORE_ENABLED,
  isFirebaseConfigured,
} from './src/firebase';
import {
  buildPublicConfigDocFields,
  canonicalJsonStringify,
  hasPublicConfigContentChanged,
  hasStudioItemContentChanged,
  haveStringArraysEqual,
  mergePlayerSaveData,
  sanitizeFirestoreValue,
  toFirestoreStudioItemId,
  type PlayerCloudSavePayload,
} from './src/game/cloudSync';
import { createDefaultCategoryBuilds, createDefaultSavedBuilds } from './src/game/bikeBuilds';
import { createDefaultDevStudioState } from './src/game/devStudioMath';
import { normalizePlayerProgression } from './src/game/playerStats';
import { DEFAULT_BIKE_CONFIG, DEFAULT_SETTINGS } from './src/game/types';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('Firestore rules enforce Eight Pillars hardened security for all blueprint collections', () => {
  const rulesText = fs.readFileSync(RULES_PATH, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf8')) as {
    firestore: Record<string, unknown>;
  };

  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);

  // Every collection declared in firebase-blueprint.json must have a match block in firestore.rules
  for (const collectionPath of Object.keys(blueprint.firestore)) {
    const collectionName = collectionPath.split('/').filter(Boolean)[0];
    assert.match(
      rulesText,
      new RegExp(`match\\s+/${collectionName}/\\{[a-zA-Z0-9_]+\\}`),
      `Missing match block for blueprint collection ${collectionName}`
    );
  }

  // Verify Eight Pillars invariants
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /function isVerifiedEmail\(\)/);
  assert.match(rulesText, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rulesText, /function isValidPlayerCloudSave\(data\)/);
  assert.match(rulesText, /function isValidLeaderboardEntry\(data\)/);
  assert.match(rulesText, /function isValidDevStudioPublicConfig\(data\)/);
  assert.match(rulesText, /function isValidDevStudioItem\(data\)/);
  assert.match(rulesText, /function isValidDevStudioChunk\(data\)/);
  assert.match(rulesText, /function isValidDevStudioAccountBackup\(data\)/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesText, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(rulesText, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
  assert.match(rulesText, /allow list:\s*if resource\.data\.isPublic == true;/);
  assert.doesNotMatch(rulesText, /allow list:\s*if isSignedIn\(\);/);
});

test('Firebase SDK and Firestore cloud sync are enabled with provisioned config', () => {
  assert.equal(FIRESTORE_ENABLED, true);
  assert.equal(isFirebaseConfigured(), true);
});

test('buildPublicConfigDocFields, toFirestoreStudioItemId, and sanitizeFirestoreValue stay bounded and clean', () => {
  const cleaned = sanitizeFirestoreValue({
    valid: 123,
    missing: undefined,
    nonPlain: new Date('2026-12-12T00:00:00.000Z'),
    arr: [1, undefined, new Date('2026-12-12T00:00:00.000Z'), 'ok'],
  }) as Record<string, unknown>;
  assert.equal('missing' in cleaned, false);
  assert.equal('nonPlain' in cleaned, false);
  assert.deepEqual(cleaned.arr, [1, 'ok']);

  const longId = toFirestoreStudioItemId('customBike', 'x'.repeat(200));
  assert.ok(longId.length <= 128);
  assert.match(longId, /^[a-zA-Z0-9_-]+$/);

  const state = createDefaultDevStudioState();
  const payload = buildPublicConfigDocFields(
    'adminUid123',
    state,
    ['customBike__bike_1'],
    'REQUEST_TIME',
    'REQUEST_TIME'
  );

  assert.equal(payload.ownerUid, 'adminUid123');
  assert.equal(payload.createdAt, 'REQUEST_TIME');
  assert.equal(payload.updatedAt, 'REQUEST_TIME');
});

test('mergePlayerSaveData restores cloud-owned bikes, builds, and equipped config on a fresh device', () => {
  const freshLocal: PlayerCloudSavePayload = {
    bestScore: 0,
    progression: normalizePlayerProgression(undefined),
    bikeConfig: { ...DEFAULT_BIKE_CONFIG },
    categoryBuilds: createDefaultCategoryBuilds(),
    savedBuilds: createDefaultSavedBuilds(1000),
    customFrames: [],
    customHandlebars: [],
    settings: { ...DEFAULT_SETTINGS },
    linkedUsername: '',
    linkedBetaCode: '',
    clientUpdatedAt: '1970-01-01T00:00:00.000Z',
  };

  const remoteBike = {
    ...DEFAULT_BIKE_CONFIG,
    devBikeId: 'dev:vigorelli',
    wheelset: 'deep-carbon-88' as const,
    frameColor: '#ff0044',
  };
  const remoteCats = createDefaultCategoryBuilds();
  remoteCats.fixie = remoteBike;

  const remoteCloud: PlayerCloudSavePayload = {
    bestScore: 4200,
    progression: normalizePlayerProgression({
      cash: 8500,
      rankPoints: 1200,
      ownedItems: ['bike:dev:vigorelli', 'part:wheelset:trispoke-disc'],
    }),
    bikeConfig: remoteBike,
    categoryBuilds: remoteCats,
    savedBuilds: [
      ...createDefaultSavedBuilds(1000),
      {
        id: 'build_cloud_1',
        name: 'Cloud Vigorelli',
        category: 'fixie',
        config: remoteBike,
        createdAt: 4000,
        updatedAt: 5000,
      },
    ],
    customFrames: [],
    customHandlebars: [],
    settings: { ...DEFAULT_SETTINGS, mapId: 'philippines-race', cameraFov: 74 },
    linkedUsername: 'CloudRider',
    linkedBetaCode: 'BRK-777-CLOUD',
    clientUpdatedAt: '2026-12-01T10:00:00.000Z',
  };

  const merged = mergePlayerSaveData(freshLocal, remoteCloud);
  assert.equal(merged.bestScore, 4200);
  assert.equal(merged.progression.cash, 8500);
  assert.deepEqual(merged.progression.ownedItems, [
    'bike:dev:vigorelli',
    'part:wheelset:trispoke-disc',
  ]);
  assert.equal(merged.bikeConfig.devBikeId, 'dev:vigorelli');
  assert.equal(merged.bikeConfig.frameColor, '#ff0044');
  assert.equal(merged.categoryBuilds.fixie.devBikeId, 'dev:vigorelli');
  assert.equal(merged.settings.mapId, 'philippines-race');
  assert.equal(merged.settings.cameraFov, 74);
  assert.ok(merged.savedBuilds.some((b) => b.id === 'build_cloud_1'));
  assert.equal(merged.linkedUsername, 'CloudRider');
  assert.equal(merged.linkedBetaCode, 'BRK-777-CLOUD');
});

test('mergePlayerSaveData unions owned bikes across active devices without losing either side', () => {
  const localBike = {
    ...DEFAULT_BIKE_CONFIG,
    devBikeId: 'dev:detroit',
    wheelset: 'five-spoke-88' as const,
  };
  const remoteBike = {
    ...DEFAULT_BIKE_CONFIG,
    devBikeId: 'dev:vigorelli',
    wheelset: 'deep-carbon-88' as const,
  };

  const localSave: PlayerCloudSavePayload = {
    bestScore: 1500,
    progression: normalizePlayerProgression({
      cash: 3200,
      ownedItems: ['bike:dev:detroit'],
    }),
    bikeConfig: localBike,
    categoryBuilds: { ...createDefaultCategoryBuilds(), fixie: localBike },
    savedBuilds: [
      {
        id: 'build_local',
        name: 'Local Build',
        category: 'fixie',
        config: localBike,
        createdAt: 8000,
        updatedAt: 9000,
      },
    ],
    customFrames: [],
    customHandlebars: [],
    settings: { ...DEFAULT_SETTINGS },
    linkedUsername: 'MultiDeviceRider',
    linkedBetaCode: 'BRK-888-SYNC',
    clientUpdatedAt: '2026-12-10T12:00:00.000Z',
  };

  const remoteSave: PlayerCloudSavePayload = {
    bestScore: 2800,
    progression: normalizePlayerProgression({
      cash: 2400,
      ownedItems: ['bike:dev:vigorelli', 'part:pedal:toe-cages'],
    }),
    bikeConfig: remoteBike,
    categoryBuilds: { ...createDefaultCategoryBuilds(), fixie: remoteBike },
    savedBuilds: [
      {
        id: 'build_remote',
        name: 'Remote Build',
        category: 'fixie',
        config: remoteBike,
        createdAt: 6000,
        updatedAt: 7000,
      },
    ],
    customFrames: [],
    customHandlebars: [],
    settings: { ...DEFAULT_SETTINGS },
    linkedUsername: 'MultiDeviceRider',
    linkedBetaCode: 'BRK-888-SYNC',
    clientUpdatedAt: '2026-12-09T12:00:00.000Z',
  };

  const merged = mergePlayerSaveData(localSave, remoteSave);
  assert.equal(merged.bestScore, 2800);
  assert.equal(merged.progression.cash, 3200);
  assert.ok(merged.progression.ownedItems.includes('bike:dev:detroit'));
  assert.ok(merged.progression.ownedItems.includes('bike:dev:vigorelli'));
  assert.ok(merged.progression.ownedItems.includes('part:pedal:toe-cages'));
  assert.equal(merged.bikeConfig.devBikeId, 'dev:detroit');
  assert.ok(merged.savedBuilds.some((b) => b.id === 'build_local'));
  assert.ok(merged.savedBuilds.some((b) => b.id === 'build_remote'));
});

test('hasStudioItemContentChanged detects identical vs modified items regardless of key order', () => {
  assert.equal(haveStringArraysEqual(['c0', 'c1'], ['c0', 'c1']), true);
  assert.equal(haveStringArraysEqual(['c0', 'c1'], ['c0']), false);
  assert.equal(canonicalJsonStringify({ b: 2, a: { y: 1, x: 0 } }), canonicalJsonStringify({ a: { x: 0, y: 1 }, b: 2 }));

  const existing = {
    kind: 'customBike',
    itemKey: 'vigorelli-carbon',
    deleted: false,
    chunkRefs: ['customBike__vigorelli-carbon__p0__c0'],
    data: {
      name: 'Vigorelli Carbon',
      stats: { topSpeed: 1.05, grip: 1.0 },
    },
  };

  assert.equal(
    hasStudioItemContentChanged(existing, {
      kind: 'customBike',
      itemKey: 'vigorelli-carbon',
      chunkRefs: ['customBike__vigorelli-carbon__p0__c0'],
      data: {
        stats: { grip: 1.0, topSpeed: 1.05 },
        name: 'Vigorelli Carbon',
      },
    }),
    false
  );

  assert.equal(
    hasStudioItemContentChanged(existing, {
      kind: 'customBike',
      itemKey: 'vigorelli-carbon',
      chunkRefs: ['customBike__vigorelli-carbon__p0__c0'],
      data: {
        name: 'Vigorelli Carbon V2',
        stats: { topSpeed: 1.05, grip: 1.0 },
      },
    }),
    true
  );

  assert.equal(
    hasStudioItemContentChanged({ ...existing, deleted: true }, {
      kind: 'customBike',
      itemKey: 'vigorelli-carbon',
      chunkRefs: ['customBike__vigorelli-carbon__p0__c0'],
      data: existing.data,
    }),
    true
  );
});

test('hasPublicConfigContentChanged ignores timestamps and flags real config/catalog edits', () => {
  const state = createDefaultDevStudioState('2026-12-10T00:00:00.000Z');
  const existingFields = buildPublicConfigDocFields(
    'adminUid123',
    state,
    ['customBike__bike_1'],
    'CREATED_TS',
    'UPDATED_TS_1'
  );
  const sameNextFields = buildPublicConfigDocFields(
    'adminUid123',
    { ...state, updatedAt: '2026-12-19T00:00:00.000Z' },
    ['customBike__bike_1'],
    'CREATED_TS',
    'UPDATED_TS_2'
  );

  assert.equal(hasPublicConfigContentChanged(existingFields, sameNextFields), false);

  const modifiedFields = buildPublicConfigDocFields(
    'adminUid123',
    { ...state, pricing: { ...state.pricing, 'bike:dev:custom-1': 5500 } },
    ['customBike__bike_1'],
    'CREATED_TS',
    'UPDATED_TS_2'
  );
  assert.equal(hasPublicConfigContentChanged(existingFields, modifiedFields), true);
});

