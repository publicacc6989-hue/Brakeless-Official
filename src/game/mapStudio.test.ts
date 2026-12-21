import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  applyBatchTransformField,
  applyWorkspaceSelection,
  createDefaultMapStudioScene,
  normalizeMapStudioScene,
  setSceneWaterLevel,
  sunAnglesToDirection,
} from './mapStudioMath.ts';
import {
  PRIMITIVE_SHAPE_SPECS,
  buildBufferGeometryFromBakedCsg,
  buildPrimitiveShapeGeometry,
  executeCsgOperation,
  getPrimitiveShapeKind,
  isPrimitiveShapeAssetId,
} from './csgMath.ts';

describe('mapStudioMath', () => {
  it('seeds a complete default Swiss Alps scene with sun, clouds, spawn, water, and meshes', () => {
    const scene = createDefaultMapStudioScene('swiss-alps');
    assert.equal(scene.mapId, 'swiss-alps');
    assert.ok(scene.objects.some((o) => o.kind === 'light' && o.lightProps?.lightType === 'sun'));
    assert.ok(scene.objects.some((o) => o.kind === 'effects' && o.effectsProps?.cloudsEnabled));
    assert.ok(scene.objects.some((o) => o.kind === 'water'));
    assert.ok(scene.objects.some((o) => o.kind === 'spawn'));
    assert.ok(scene.objects.some((o) => o.kind === 'mesh'));
  });

  it('supports single, Ctrl toggle, and Shift range multi-select in workspace hierarchy', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const s1 = applyWorkspaceSelection(ids, [], 'b', 'single', null);
    assert.deepEqual(s1.selectedIds, ['b']);
    assert.equal(s1.anchorId, 'b');

    const s2 = applyWorkspaceSelection(ids, s1.selectedIds, 'd', 'toggle', s1.anchorId);
    assert.deepEqual(s2.selectedIds, ['b', 'd']);

    const s3 = applyWorkspaceSelection(ids, s1.selectedIds, 'e', 'range', 'b');
    assert.deepEqual(s3.selectedIds, ['b', 'c', 'd', 'e']);

    const s4 = applyWorkspaceSelection(ids, s2.selectedIds, 'b', 'toggle', s2.anchorId);
    assert.deepEqual(s4.selectedIds, ['d']);
  });

  it('applies batch position/rotation/scale edits only to unlocked selected objects', () => {
    const scene = createDefaultMapStudioScene('swiss-alps');
    const fir = scene.objects.find((o) => o.id === 'obj-fir-hero-1')!;
    const chalet = scene.objects.find((o) => o.id === 'obj-chalet-1')!;
    const effects = scene.objects.find((o) => o.id === 'obj-effects')!; // locked by default

    const updated = applyBatchTransformField(
      scene.objects,
      [fir.id, chalet.id, effects.id],
      'scale',
      1,
      2.5
    );
    assert.equal(updated.find((o) => o.id === fir.id)!.scale[1], 2.5);
    assert.equal(updated.find((o) => o.id === chalet.id)!.scale[1], 2.5);
    assert.equal(updated.find((o) => o.id === effects.id)!.scale[1], 1);
  });

  it('syncs water objects Y when updating global water level and converts sun angles to unit vectors', () => {
    const scene = createDefaultMapStudioScene('swiss-alps');
    const raised = setSceneWaterLevel(scene, -12.5);
    assert.equal(raised.waterLevel, -12.5);
    for (const w of raised.objects.filter((o) => o.kind === 'water')) {
      assert.equal(w.position[1], -12.5);
    }

    const normalized = normalizeMapStudioScene(raised, 'swiss-alps');
    assert.equal(normalized.waterLevel, -12.5);

    const dir = sunAnglesToDirection(45, 30);
    const len = Math.hypot(dir[0], dir[1], dir[2]);
    assert.ok(Math.abs(len - 1) < 1e-6);
    assert.ok(dir[1] > 0.49 && dir[1] < 0.51);
  });

  it('builds UV-mapped geometries for all 9 primitive shapes', () => {
    assert.equal(PRIMITIVE_SHAPE_SPECS.length, 9);
    for (const spec of PRIMITIVE_SHAPE_SPECS) {
      assert.equal(isPrimitiveShapeAssetId(spec.assetId), true);
      assert.equal(getPrimitiveShapeKind(spec.assetId), spec.kind);
      const geo = buildPrimitiveShapeGeometry(spec.kind);
      assert.ok(geo.getAttribute('position').count > 0);
      assert.ok(geo.getAttribute('normal').count > 0);
      assert.ok(geo.getAttribute('uv').count > 0);
      geo.dispose();
    }
  });

  it('performs CSG union, intersect, and subtract producing valid baked triangle geometry', () => {
    const boxA = buildPrimitiveShapeGeometry('block');
    const boxB = buildPrimitiveShapeGeometry('block');
    const mA = new THREE.Matrix4().makeTranslation(0, 0, 0);
    const mB = new THREE.Matrix4().makeTranslation(0.45, 0.25, 0);

    for (const op of ['union', 'intersect', 'subtract'] as const) {
      const baked = executeCsgOperation(
        [
          { geometry: boxA, worldMatrix: mA },
          { geometry: boxB, worldMatrix: mB },
        ],
        op
      );
      assert.ok(baked, `CSG ${op} should return baked mesh`);
      assert.ok(baked.positions.length >= 9);
      const rebuilt = buildBufferGeometryFromBakedCsg(baked);
      assert.ok(rebuilt.getAttribute('position').count > 0);
      assert.ok(rebuilt.getAttribute('uv').count > 0);
      rebuilt.dispose();
    }

    boxA.dispose();
    boxB.dispose();
  });
});
