import * as THREE from 'three';
import type { BuiltTrackBike } from './bikeBuilder';

export interface MeasuredBikeTireMetrics {
  frontTireBottomY: number;
  frontAxleY: number;
  frontTireRadius: number;
  frontAxleZ: number;
  rearTireBottomY: number;
  rearAxleY: number;
  rearTireRadius: number;
  rearAxleZ: number;
  rearAxleX: number;
  hasMeasuredFront: boolean;
  hasMeasuredRear: boolean;
}

export interface TireMetricsFallback {
  axleY: number;
  frontAxleZ: number;
  rearAxleZ: number;
  frontWheelOffsetY?: number;
  rearWheelOffsetY?: number;
  rearWheelOffsetX?: number;
}

const _invFrameMat = new THREE.Matrix4();
const _localToFrameMat = new THREE.Matrix4();
const _vTmp = new THREE.Vector3();
const _savedForkQuat = new THREE.Quaternion();

interface BoundsBox3 {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  count: number;
}

function createEmptyBounds(): BoundsBox3 {
  return {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
    count: 0,
  };
}

function isVisibleUpTo(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    if (cur === stopAt) return true;
    cur = cur.parent;
  }
  return true;
}

function accumulateGroupMeshBounds(
  root: THREE.Object3D,
  framePivot: THREE.Object3D,
  invFrameMat: THREE.Matrix4,
  out: BoundsBox3,
  zFilter?: (zInFrame: number) => boolean
): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh) return;
    const uk = obj.userData?.studioKind;
    if (uk === 'guide' || uk === 'cableEnd') return;
    if (!isVisibleUpTo(obj, framePivot)) return;
    const pos = obj.geometry?.attributes?.position;
    if (!pos || pos.count === 0) return;

    _localToFrameMat.multiplyMatrices(invFrameMat, obj.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      _vTmp.fromBufferAttribute(pos, i).applyMatrix4(_localToFrameMat);
      if (zFilter && !zFilter(_vTmp.z)) continue;
      if (_vTmp.x < out.minX) out.minX = _vTmp.x;
      if (_vTmp.x > out.maxX) out.maxX = _vTmp.x;
      if (_vTmp.y < out.minY) out.minY = _vTmp.y;
      if (_vTmp.y > out.maxY) out.maxY = _vTmp.y;
      if (_vTmp.z < out.minZ) out.minZ = _vTmp.z;
      if (_vTmp.z > out.maxZ) out.maxZ = _vTmp.z;
      out.count++;
    }
  });
}

/**
 * Measures the exact outer tire bottom, tire radius, and axle centers of both wheels
 * in `bike.framePivot` local coordinates with steering & wheel spin temporarily zeroed.
 * Accounts for scaled wheels, fitment offsets, and imported GLB wheels/frames.
 */
export function measureBuiltBikeTireMetrics(
  bike: BuiltTrackBike,
  fallback: TireMetricsFallback
): MeasuredBikeTireMetrics {
  const fOffY = fallback.frontWheelOffsetY ?? 0;
  const rOffY = fallback.rearWheelOffsetY ?? 0;
  const rOffX = fallback.rearWheelOffsetX ?? 0;

  const frontFallbackRadius = Math.max(0.12, fallback.axleY);
  const rearFallbackRadius = Math.max(0.12, fallback.axleY);

  const fBounds = createEmptyBounds();
  const rBounds = createEmptyBounds();

  const fork = bike.frontForkPivot;
  const frontSpin = bike.studioHandles?.frontWheelSpinGroup;
  const rearSpin = bike.studioHandles?.rearWheelSpinGroup;

  _savedForkQuat.copy(fork.quaternion);
  const savedFrontSpinRotX = frontSpin ? frontSpin.rotation.x : 0;
  const savedRearSpinRotX = rearSpin ? rearSpin.rotation.x : 0;

  try {
    fork.quaternion.identity();
    if (frontSpin) frontSpin.rotation.x = 0;
    if (rearSpin) rearSpin.rotation.x = 0;
    bike.root.updateMatrixWorld(true);
    _invFrameMat.copy(bike.framePivot.matrixWorld).invert();

    accumulateGroupMeshBounds(bike.frontWheelGroup, bike.framePivot, _invFrameMat, fBounds);
    accumulateGroupMeshBounds(bike.rearWheelGroup, bike.framePivot, _invFrameMat, rBounds);

    // Fallback for whole-bike GLB imports mounted onto frameGroup or accessory with built-in wheel slots deleted
    const frameGroup = bike.studioHandles?.frameGroup;
    if (fBounds.count === 0 && frameGroup) {
      accumulateGroupMeshBounds(
        frameGroup,
        bike.framePivot,
        _invFrameMat,
        fBounds,
        (z) => z < -0.18
      );
    }
    if (rBounds.count === 0 && frameGroup) {
      accumulateGroupMeshBounds(
        frameGroup,
        bike.framePivot,
        _invFrameMat,
        rBounds,
        (z) => z > 0.18
      );
    }
    if (fBounds.count === 0 || rBounds.count === 0) {
      for (const child of bike.framePivot.children) {
        if (child.userData?.studioKind !== 'devImported') continue;
        if (fBounds.count === 0) {
          accumulateGroupMeshBounds(child, bike.framePivot, _invFrameMat, fBounds, (z) => z < -0.18);
        }
        if (rBounds.count === 0) {
          accumulateGroupMeshBounds(child, bike.framePivot, _invFrameMat, rBounds, (z) => z > 0.18);
        }
      }
    }
  } finally {
    fork.quaternion.copy(_savedForkQuat);
    if (frontSpin) frontSpin.rotation.x = savedFrontSpinRotX;
    if (rearSpin) rearSpin.rotation.x = savedRearSpinRotX;
    bike.root.updateMatrixWorld(true);
  }

  const hasMeasuredFront =
    fBounds.count > 0 && Number.isFinite(fBounds.minY) && fBounds.maxY > fBounds.minY + 0.05;
  const hasMeasuredRear =
    rBounds.count > 0 && Number.isFinite(rBounds.minY) && rBounds.maxY > rBounds.minY + 0.05;

  const frontTireBottomY = hasMeasuredFront ? fBounds.minY : fOffY;
  const frontTireRadius = hasMeasuredFront
    ? Math.max(0.05, (fBounds.maxY - fBounds.minY) * 0.5)
    : frontFallbackRadius;
  const frontAxleY = hasMeasuredFront
    ? (fBounds.minY + fBounds.maxY) * 0.5
    : fallback.axleY + fOffY;
  const frontAxleZ = hasMeasuredFront
    ? (fBounds.minZ + fBounds.maxZ) * 0.5
    : fallback.frontAxleZ;

  const rearTireBottomY = hasMeasuredRear ? rBounds.minY : rOffY;
  const rearTireRadius = hasMeasuredRear
    ? Math.max(0.05, (rBounds.maxY - rBounds.minY) * 0.5)
    : rearFallbackRadius;
  const rearAxleY = hasMeasuredRear
    ? (rBounds.minY + rBounds.maxY) * 0.5
    : fallback.axleY + rOffY;
  const rearAxleZ = hasMeasuredRear
    ? (rBounds.minZ + rBounds.maxZ) * 0.5
    : fallback.rearAxleZ;
  const rearAxleX = hasMeasuredRear
    ? (rBounds.minX + rBounds.maxX) * 0.5
    : bike.studioHandles?.rearAxleCenterLocal?.x ?? rOffX;

  return {
    frontTireBottomY,
    frontAxleY,
    frontTireRadius,
    frontAxleZ,
    rearTireBottomY,
    rearAxleY,
    rearTireRadius,
    rearAxleZ,
    rearAxleX,
    hasMeasuredFront,
    hasMeasuredRear,
  };
}
