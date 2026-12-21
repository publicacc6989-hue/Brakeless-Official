import * as THREE from 'three';
import type { Lcg3LodMode, QualityLevel } from './types';
import {
  clampLcg3LodDistance,
  clampLcg3RenderDistance,
  normalizeLcg3LodMode,
} from './lcg3OcclusionMath';

export type LodTier = 0 | 1 | 2 | 3; // 0 = Full/Hero, 1 = Medium Proxy, 2 = Far Impostor, 3 = Culled
export type LodCategory = 'racer' | 'moto' | 'vehicle' | 'npc' | 'chunk' | 'prop';

export interface LodThresholds {
  lod1Meters: number;
  lod2Meters: number;
  cullMeters: number;
}

export interface VehicleLodRenderOptions {
  occlusionCulling?: boolean;
  renderDistance?: number;
  lcg3LodMode?: Lcg3LodMode;
  lcg3LodDistance?: number;
}

export interface AdaptiveLodState {
  scale: number;
  smoothedFrameMs: number;
  slowFrames: number;
  fastFrames: number;
}

export interface LodFrameStats {
  lod0: number;
  lod1: number;
  lod2: number;
  culled: number;
  total: number;
  adaptiveScale: number;
}

export interface LodManagedObject {
  category: LodCategory;
  root: THREE.Object3D;
  lod0: THREE.Object3D;
  lod1?: THREE.Object3D;
  lod2?: THREE.Object3D;
  shadow?: THREE.Object3D;
  boundingRadius: number;
  centerOffsetY: number;
  occlusionHeight: number;
  currentTier: LodTier;
  forceHidden?: boolean;
  onTierChange?: (tier: LodTier) => void;
}

const LOD_PROFILES: Record<QualityLevel, Record<LodCategory, LodThresholds>> = {
  high: {
    racer: { lod1Meters: 30, lod2Meters: 86, cullMeters: 225 },
    moto: { lod1Meters: 34, lod2Meters: 92, cullMeters: 245 },
    vehicle: { lod1Meters: 42, lod2Meters: 112, cullMeters: 275 },
    npc: { lod1Meters: 26, lod2Meters: 76, cullMeters: 230 },
    chunk: { lod1Meters: 120, lod2Meters: 200, cullMeters: 330 },
    prop: { lod1Meters: 85, lod2Meters: 175, cullMeters: 290 },
  },
  balanced: {
    racer: { lod1Meters: 24, lod2Meters: 68, cullMeters: 195 },
    moto: { lod1Meters: 26, lod2Meters: 74, cullMeters: 210 },
    vehicle: { lod1Meters: 32, lod2Meters: 88, cullMeters: 235 },
    npc: { lod1Meters: 20, lod2Meters: 60, cullMeters: 195 },
    chunk: { lod1Meters: 95, lod2Meters: 165, cullMeters: 295 },
    prop: { lod1Meters: 68, lod2Meters: 145, cullMeters: 250 },
  },
  low: {
    racer: { lod1Meters: 18, lod2Meters: 50, cullMeters: 160 },
    moto: { lod1Meters: 20, lod2Meters: 54, cullMeters: 175 },
    vehicle: { lod1Meters: 22, lod2Meters: 62, cullMeters: 190 },
    npc: { lod1Meters: 15, lod2Meters: 44, cullMeters: 160 },
    chunk: { lod1Meters: 70, lod2Meters: 125, cullMeters: 250 },
    prop: { lod1Meters: 50, lod2Meters: 110, cullMeters: 210 },
  },
};

export function getLodThresholdsForQuality(
  category: LodCategory,
  quality: QualityLevel
): LodThresholds {
  return LOD_PROFILES[quality][category];
}

export function resolveVehicleLodThresholds(params: {
  quality: QualityLevel;
  lodMode?: Lcg3LodMode;
  lodDistanceMeters?: number;
  renderDistanceMeters?: number;
}): LodThresholds {
  const lodMode = normalizeLcg3LodMode(params.lodMode ?? 'balanced');
  const rDist = clampLcg3RenderDistance(params.renderDistanceMeters ?? 350);
  const qualityCullScale =
    params.quality === 'high' ? 0.96 : params.quality === 'low' ? 0.72 : 0.86;
  const cullMeters = Math.max(85, Math.min(rDist, Math.round(rDist * qualityCullScale)));

  if (lodMode === 'off') {
    return {
      lod1Meters: cullMeters * 2 + 100,
      lod2Meters: cullMeters * 2 + 200,
      cullMeters,
    };
  }

  const baseLodDist = Math.min(
    rDist,
    clampLcg3LodDistance(params.lodDistanceMeters ?? 140)
  );
  const modeScale = lodMode === 'aggressive' ? 0.72 : 1.0;
  const qualityScale =
    params.quality === 'high' ? 1.15 : params.quality === 'low' ? 0.75 : 1.0;
  const targetMeters = Math.max(24, baseLodDist * modeScale * qualityScale);

  const lod2Meters = Math.max(
    24,
    Math.min(cullMeters - 12, Math.round(targetMeters * 0.92))
  );
  const lod1Meters = Math.max(
    12,
    Math.min(lod2Meters - 10, Math.round(targetMeters * 0.42))
  );

  return {
    lod1Meters,
    lod2Meters,
    cullMeters,
  };
}

export function createInitialAdaptiveLodState(): AdaptiveLodState {
  return {
    scale: 1.0,
    smoothedFrameMs: 11.11,
    slowFrames: 0,
    fastFrames: 0,
  };
}

export function stepAdaptiveLodScale(
  state: AdaptiveLodState,
  frameDtSec: number,
  targetFps = 90
): AdaptiveLodState {
  const clampedDt = Math.min(0.08, Math.max(0.001, frameDtSec));
  const frameMs = clampedDt * 1000;
  const budgetMs = 1000 / Math.max(75, targetFps);
  const smoothed = state.smoothedFrameMs * 0.85 + frameMs * 0.15;

  let scale = state.scale;
  let slowFrames = state.slowFrames;
  let fastFrames = state.fastFrames;

  if (smoothed > budgetMs * 1.1) {
    slowFrames += 1;
    fastFrames = 0;
    if (slowFrames >= 8) {
      scale = Math.max(0.62, Number((scale - 0.04).toFixed(3)));
      slowFrames = 0;
    }
  } else if (smoothed < budgetMs * 0.94) {
    fastFrames += 1;
    slowFrames = 0;
    if (fastFrames >= 24) {
      scale = Math.min(1.0, Number((scale + 0.02).toFixed(3)));
      fastFrames = 0;
    }
  } else {
    slowFrames = Math.max(0, slowFrames - 1);
    fastFrames = Math.max(0, fastFrames - 1);
  }

  return {
    scale,
    smoothedFrameMs: smoothed,
    slowFrames,
    fastFrames,
  };
}

export function computeLodTier(params: {
  distanceMeters: number;
  currentTier: LodTier;
  thresholds: LodThresholds;
  distanceScale?: number;
  hysteresisMeters?: number;
  inFrustum?: boolean;
  occluded?: boolean;
}): LodTier {
  const {
    distanceMeters,
    currentTier,
    thresholds,
    distanceScale = 1.0,
    hysteresisMeters = 3.5,
    inFrustum = true,
    occluded = false,
  } = params;

  if (!inFrustum || occluded) return 3;

  const scale = Math.min(1.05, Math.max(0.6, distanceScale));
  const t1 = thresholds.lod1Meters * scale;
  const t2 = thresholds.lod2Meters * scale;
  const tCull = thresholds.cullMeters * scale;
  const h = Math.max(0, Math.min(hysteresisMeters, t1 * 0.35));

  const enterCull = currentTier === 3 ? tCull - h : tCull + h;
  if (distanceMeters >= enterCull) return 3;

  const enterLod2 = currentTier >= 2 ? t2 - h : t2 + h;
  if (distanceMeters >= enterLod2) return 2;

  const enterLod1 = currentTier >= 1 ? t1 - h : t1 + h;
  if (distanceMeters >= enterLod1) return 1;

  return 0;
}

const _projMatrix = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _cullSphere = new THREE.Sphere();
const _cullCenter = new THREE.Vector3();

export type TerrainOcclusionFn = (
  camZ: number,
  camY: number,
  objZ: number,
  objTopY: number
) => boolean;

export class LODManager {
  private quality: QualityLevel;
  private lodMode: Lcg3LodMode = 'balanced';
  private lodDistanceMeters = 140;
  private renderDistanceMeters = 350;
  private occlusionCullingEnabled = true;
  private occlusionCheck?: TerrainOcclusionFn;
  private entries: LodManagedObject[] = [];
  private adaptiveState: AdaptiveLodState = createInitialAdaptiveLodState();
  private stats: LodFrameStats = {
    lod0: 0,
    lod1: 0,
    lod2: 0,
    culled: 0,
    total: 0,
    adaptiveScale: 1.0,
  };

  constructor(
    quality: QualityLevel,
    occlusionCheck?: TerrainOcclusionFn,
    renderOptions?: VehicleLodRenderOptions
  ) {
    this.quality = quality;
    this.occlusionCheck = occlusionCheck;
    if (renderOptions) {
      this.setRenderOptions(renderOptions);
    }
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  public setRenderOptions(opts: VehicleLodRenderOptions): void {
    if (opts.lcg3LodMode !== undefined) {
      this.lodMode = normalizeLcg3LodMode(opts.lcg3LodMode);
    }
    if (opts.lcg3LodDistance !== undefined) {
      this.lodDistanceMeters = clampLcg3LodDistance(opts.lcg3LodDistance);
    }
    if (opts.renderDistance !== undefined) {
      this.renderDistanceMeters = clampLcg3RenderDistance(opts.renderDistance);
    }
    if (opts.occlusionCulling !== undefined) {
      this.occlusionCullingEnabled = Boolean(opts.occlusionCulling);
    }
  }

  public isOcclusionCullingEnabled(): boolean {
    return this.occlusionCullingEnabled;
  }

  public setOcclusionCheck(fn?: TerrainOcclusionFn): void {
    this.occlusionCheck = fn;
  }

  public register(entry: Omit<LodManagedObject, 'currentTier'>): LodManagedObject {
    const managed: LodManagedObject = {
      ...entry,
      currentTier: 0,
    };
    this.applyTierVisibility(managed, 0, true);
    this.entries.push(managed);
    return managed;
  }

  public clear(): void {
    this.entries.length = 0;
    this.stats.lod0 = 0;
    this.stats.lod1 = 0;
    this.stats.lod2 = 0;
    this.stats.culled = 0;
    this.stats.total = 0;
  }

  public recordFrameTiming(frameDtSec?: number, isSoftwareGl = false): void {
    if (isSoftwareGl || frameDtSec === undefined) {
      this.adaptiveState.scale = 1.0;
      this.stats.adaptiveScale = 1.0;
      return;
    }
    this.adaptiveState = stepAdaptiveLodScale(this.adaptiveState, frameDtSec, 90);
    this.stats.adaptiveScale = this.adaptiveState.scale;
  }

  public getAdaptiveScale(): number {
    return this.adaptiveState.scale;
  }

  public getThresholds(category: LodCategory): LodThresholds {
    if (category === 'vehicle') {
      return resolveVehicleLodThresholds({
        quality: this.quality,
        lodMode: this.lodMode,
        lodDistanceMeters: this.lodDistanceMeters,
        renderDistanceMeters: this.renderDistanceMeters,
      });
    }
    return getLodThresholdsForQuality(category, this.quality);
  }

  public getStats(): LodFrameStats {
    return this.stats;
  }

  public setEntryHidden(entry: LodManagedObject | undefined, hidden: boolean): void {
    if (!entry) return;
    entry.forceHidden = hidden;
    if (hidden) {
      this.applyTierVisibility(entry, 3, true);
    }
  }

  private applyTierVisibility(
    entry: LodManagedObject,
    tier: LodTier,
    force = false
  ): void {
    const resolvedTier: LodTier = entry.forceHidden ? 3 : tier;
    if (!force && entry.currentTier === resolvedTier) return;
    entry.currentTier = resolvedTier;

    const visible = resolvedTier < 3;
    entry.root.visible = visible;
    if (visible) {
      const showLod0 = resolvedTier === 0 || (!entry.lod1 && !entry.lod2);
      const showLod1 = resolvedTier === 1 && !!entry.lod1;
      const showLod2 =
        resolvedTier === 2
          ? !!entry.lod2 || !!entry.lod1
          : false;

      entry.lod0.visible = showLod0;
      if (entry.lod1) {
        entry.lod1.visible = showLod1 || (resolvedTier === 2 && !entry.lod2);
      }
      if (entry.lod2) {
        entry.lod2.visible = showLod2 && resolvedTier === 2;
      }
      if (entry.shadow) {
        entry.shadow.visible = resolvedTier <= 1;
      }
    } else if (entry.shadow) {
      entry.shadow.visible = false;
    }
    entry.onTierChange?.(resolvedTier);
  }

  public evaluateFrustumSphere(x: number, y: number, z: number, radius: number): boolean {
    _cullCenter.set(x, y, z);
    _cullSphere.set(_cullCenter, radius);
    return _frustum.intersectsSphere(_cullSphere);
  }

  public evaluateTier(
    category: LodCategory,
    x: number,
    y: number,
    z: number,
    centerOffsetY: number,
    radius: number,
    occlusionHeight: number,
    currentTier: LodTier,
    camX: number,
    camY: number,
    camZ: number
  ): LodTier {
    const thresholds = this.getThresholds(category);
    const maxCull = thresholds.cullMeters * this.adaptiveState.scale + 4;
    const dx = x - camX;
    const dy = y - camY;
    const dz = z - camZ;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq > maxCull * maxCull) {
      return 3;
    }

    _cullCenter.set(x, y + centerOffsetY, z);
    _cullSphere.set(_cullCenter, radius);
    if (!_frustum.intersectsSphere(_cullSphere)) {
      return 3;
    }

    const dist = Math.sqrt(distSq);
    const occluded =
      this.occlusionCullingEnabled &&
      this.occlusionCheck !== undefined &&
      dist > 38
        ? this.occlusionCheck(camZ, camY, z, y + occlusionHeight)
        : false;

    return computeLodTier({
      distanceMeters: dist,
      currentTier,
      thresholds,
      distanceScale: this.adaptiveState.scale,
      hysteresisMeters: 3.5,
      inFrustum: true,
      occluded,
    });
  }

  public beginFrame(camera: THREE.Camera, frameDtSec?: number, isSoftwareGl = false): void {
    camera.updateMatrixWorld();
    _projMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projMatrix);
    this.recordFrameTiming(frameDtSec, isSoftwareGl);
  }

  public update(camera: THREE.Camera, frameDtSec?: number, isSoftwareGl = false): void {
    this.beginFrame(camera, frameDtSec, isSoftwareGl);

    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;

    let c0 = 0;
    let c1 = 0;
    let c2 = 0;
    let c3 = 0;

    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (entry.forceHidden) {
        this.applyTierVisibility(entry, 3);
        c3++;
        continue;
      }
      const pos = entry.root.position;
      const nextTier = this.evaluateTier(
        entry.category,
        pos.x,
        pos.y,
        pos.z,
        entry.centerOffsetY,
        entry.boundingRadius,
        entry.occlusionHeight,
        entry.currentTier,
        camX,
        camY,
        camZ
      );
      this.applyTierVisibility(entry, nextTier);

      if (nextTier === 0) c0++;
      else if (nextTier === 1) c1++;
      else if (nextTier === 2) c2++;
      else c3++;
    }

    this.stats.lod0 = c0;
    this.stats.lod1 = c1;
    this.stats.lod2 = c2;
    this.stats.culled = c3;
    this.stats.total = this.entries.length;
  }
}
