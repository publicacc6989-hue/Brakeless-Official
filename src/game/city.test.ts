import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  buildHiZMipPyramid,
  CITY_FOLIAGE_ALPHA_TEST,
  CITY_RAW_BIKE_LANE_WIDTH_M,
  CITY_TREE_OPACITY,
  CITY_WORLD_SCALE,
  clampCityRenderDistance,
  classifyChunkLoadAction,
  classifyCityMaterialSurface,
  clearHiZBuffer,
  computeCityEffectiveRenderDistance,
  computeCityFogParams,
  computeCityStreamingRadii,
  computeCitySunDirection,
  createHiZBuffer,
  distanceToAabbXZ,
  extractFrustumPlanes,
  getCityPolyHavenOverride,
  HIZ_FAR_DEPTH,
  isAabbOccludedHiZ,
  isCityFoliageCutoutTextureIndex,
  isCityTreeTextureIndex,
  rasterizeOccluderBoxHiZ,
  resolveCitySkyMood,
  testAabbFrustumCoherent,
  testSphereFrustum,
} from './cityOcclusionMath';
import { CITY_POLYHAVEN_TEXTURE_FILES } from './cityTextures';
import { DEFAULT_SETTINGS, isNonPayingMap, isTrafficDisabledForMap, MAPS } from './types';
import { computeStagedLoadState, getMapLoadingProfile } from './mapLoadingProfile';

function makeTestCameraMatrix(): Float32Array {
  const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.15, 400);
  cam.position.set(0, 1.5, 0);
  cam.lookAt(0, 1.5, -100);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  return Float32Array.from(m.elements);
}

describe('cityOcclusionMath — frustum culling', () => {
  it('classifies visible, behind, side, and far AABBs with plane coherency', () => {
    const m = makeTestCameraMatrix();
    const planes = new Float32Array(24);
    extractFrustumPlanes(m, planes, 0);

    // Directly ahead
    assert.equal(testAabbFrustumCoherent(planes, -5, 0, -50, 5, 10, -40, -1), -1);
    assert.equal(testSphereFrustum(planes, 0, 5, -45, 7), true);

    // Behind camera (near plane = 4)
    const behindPlane = testAabbFrustumCoherent(planes, -5, 0, 10, 5, 10, 20, -1);
    assert.ok(behindPlane >= 0);
    assert.equal(testAabbFrustumCoherent(planes, -5, 0, 10, 5, 10, 20, behindPlane), behindPlane);

    // Far left / right
    const leftPlane = testAabbFrustumCoherent(planes, -120, 0, -30, -100, 10, -20, -1);
    assert.equal(leftPlane, 0);
    const rightPlane = testAabbFrustumCoherent(planes, 100, 0, -30, 120, 10, -20, -1);
    assert.equal(rightPlane, 1);

    // Beyond far plane
    const farPlane = testAabbFrustumCoherent(planes, -5, 0, -450, 5, 10, -420, -1);
    assert.equal(farPlane, 5);
  });

  it('pads frustum outward when given a positive margin', () => {
    const m = makeTestCameraMatrix();
    const tight = new Float32Array(24);
    const padded = new Float32Array(24);
    extractFrustumPlanes(m, tight, 0);
    extractFrustumPlanes(m, padded, 16);

    // Just outside left frustum edge at z = -30 (half-width ~= 30 * tan(31) * 16/9 ~= 32m)
    assert.ok(testAabbFrustumCoherent(tight, -44, 0, -32, -38, 10, -28, -1) >= 0);
    assert.equal(testAabbFrustumCoherent(padded, -44, 0, -32, -38, 10, -28, -1), -1);
  });

  it('computes exact 2D distance to AABB footprint', () => {
    assert.equal(distanceToAabbXZ(0, 0, -10, -10, 10, 10), 0);
    assert.equal(distanceToAabbXZ(13, 14, -10, -10, 10, 10), 5);
    assert.equal(distanceToAabbXZ(-15, 0, -10, -10, 10, 10), 5);
  });
});

describe('cityOcclusionMath — conservative 2D Software Hi-Z occlusion', () => {
  it('culls boxes completely hidden behind a skyscraper and keeps visible ones', () => {
    const m = makeTestCameraMatrix();
    const hiZ = createHiZBuffer(64, 36);
    clearHiZBuffer(hiZ);

    // Wide tall skyscraper centered straight ahead
    const wrote = rasterizeOccluderBoxHiZ(hiZ, m, 0, 1.5, 0, -24, 0, -60, 24, 80, -40);
    assert.equal(wrote, true);
    assert.equal(hiZ.hasOccluders, true);
    assert.equal(hiZ.rasterizedCount, 1);
    buildHiZMipPyramid(hiZ);

    // Top mip is 1x1 and retains max depth (HIZ_FAR_DEPTH because edges of sky are unobstructed)
    const topIdx = hiZ.levels.length - 1;
    assert.equal(hiZ.widths[topIdx], 1);
    assert.equal(hiZ.heights[topIdx], 1);
    assert.equal(hiZ.levels[topIdx][0], HIZ_FAR_DEPTH);

    // Smaller building strictly behind skyscraper -> occluded
    assert.equal(isAabbOccludedHiZ(hiZ, m, -8, 0, -150, 8, 30, -130), true);

    // Building peeking out past the right side of the skyscraper -> visible
    assert.equal(isAabbOccludedHiZ(hiZ, m, 18, 0, -90, 65, 25, -75), false);

    // Building completely beside the skyscraper silhouette (slope > 24/40 = 0.60) -> visible
    assert.equal(isAabbOccludedHiZ(hiZ, m, 70, 0, -120, 85, 20, -100), false);

    // Building in front of the skyscraper -> visible
    assert.equal(isAabbOccludedHiZ(hiZ, m, -5, 0, -30, 5, 15, -20), false);

    // Candidate crossing near clip plane -> never occluded
    assert.equal(isAabbOccludedHiZ(hiZ, m, -2, 0, -4, 2, 4, 2), false);

    // Occluder shorter than vertical FOV: a taller tower strictly behind it peeks over its roof
    clearHiZBuffer(hiZ);
    assert.equal(rasterizeOccluderBoxHiZ(hiZ, m, 0, 1.5, 0, -25, -5, -60, 25, 12, -45), true);
    buildHiZMipPyramid(hiZ);
    assert.equal(isAabbOccludedHiZ(hiZ, m, -6, 0, -120, 6, 8, -105), true);
    assert.equal(isAabbOccludedHiZ(hiZ, m, -6, 0, -120, 6, 65, -105), false);
  });

  it('never rasterizes an occluder containing or touching the camera', () => {
    const m = makeTestCameraMatrix();
    const hiZ = createHiZBuffer(64, 36);
    assert.equal(rasterizeOccluderBoxHiZ(hiZ, m, 0, 1.5, 0, -10, -1, -10, 10, 50, 10), false);
    assert.equal(hiZ.hasOccluders, false);
  });
});

describe('cityOcclusionMath — off-screen-only chunk streaming policy', () => {
  const base = { loadRadius: 500, unloadRadius: 680, emergencyRadius: 115 };

  it('defers fetch and mount while a chunk is in front of the screen outside emergency radius', () => {
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'unloaded', distToEdge: 260, inFrontOfScreen: true }),
      'defer'
    );
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'staged', distToEdge: 260, inFrontOfScreen: true }),
      'defer'
    );
  });

  it('fetches and mounts when the chunk is NOT in front of the screen', () => {
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'unloaded', distToEdge: 260, inFrontOfScreen: false }),
      'fetch'
    );
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'staged', distToEdge: 260, inFrontOfScreen: false }),
      'mount'
    );
  });

  it('allows emergency fetch and mount when the player gets within emergencyRadius', () => {
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'unloaded', distToEdge: 95, inFrontOfScreen: true }),
      'fetch'
    );
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'staged', distToEdge: 95, inFrontOfScreen: true }),
      'mount'
    );
  });

  it('evicts distant chunks only when they are NOT in front of the screen', () => {
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'mounted', distToEdge: 740, inFrontOfScreen: true }),
      'keep'
    );
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'mounted', distToEdge: 740, inFrontOfScreen: false }),
      'evict'
    );
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'staged', distToEdge: 740, inFrontOfScreen: false }),
      'evict'
    );
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'unloaded', distToEdge: 740, inFrontOfScreen: false }),
      'keep'
    );
    assert.equal(
      classifyChunkLoadAction({ ...base, state: 'fetching', distToEdge: 200, inFrontOfScreen: false }),
      'keep'
    );
  });

  it('clamps render distance, fog params, and streaming radii with hysteresis', () => {
    assert.equal(clampCityRenderDistance(999, false), 600);
    assert.equal(clampCityRenderDistance(999, true), 400);
    const fog = computeCityFogParams(350, false);
    assert.ok(fog.fogNear < fog.fogFar && fog.fogFar < fog.cameraFar);
    const radii = computeCityStreamingRadii(350, false);
    assert.ok(radii.emergencyRadius < radii.renderDistance);
    assert.ok(radii.renderDistance < radii.loadRadius);
    assert.ok(radii.loadRadius < radii.unloadRadius);
  });
});

describe('city map integration & asset manifest integrity', () => {
  it('registers city as a non-paying open-world map with real-progress loading profile', () => {
    assert.equal(MAPS.some((m) => m.id === 'city'), true);
    assert.equal(isNonPayingMap('city'), true);
    assert.equal(isTrafficDisabledForMap('city', true), true);

    const profile = getMapLoadingProfile('city');
    assert.equal(profile.mapId, 'city');
    const mid = computeStagedLoadState({
      profile,
      elapsedMs: 120,
      realReady: false,
      realProgress01: 0.5,
      realStatus: 'Streaming spawn district…',
    });
    assert.equal(mid.canEnterWorld, false);
    assert.equal(mid.status, 'Streaming spawn district…');
    assert.ok(mid.progress01 >= 0.45 && mid.progress01 < 0.95);
  });

  it('ships a valid city-map manifest with existing WebP textures and GLB chunks', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const manifestPath = path.join(publicDir, 'models/city-map/manifest.json');
    assert.equal(fs.existsSync(manifestPath), true);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    assert.ok(Array.isArray(manifest.chunks) && manifest.chunks.length > 0);
    assert.ok(Array.isArray(manifest.textures) && manifest.textures.length > 0);
    assert.ok(Array.isArray(manifest.occluders) && manifest.occluders.length > 100);
    assert.ok(Array.isArray(manifest.materials) && manifest.materials.length > 0);

    for (const tex of manifest.textures) {
      assert.equal(fs.existsSync(path.join(publicDir, tex)), true, `Missing texture ${tex}`);
    }
    for (const chunk of manifest.chunks) {
      const fullPath = path.join(publicDir, chunk.path);
      assert.equal(fs.existsSync(fullPath), true, `Missing chunk ${chunk.path}`);
      const fd = fs.openSync(fullPath, 'r');
      try {
        const header = Buffer.alloc(4);
        fs.readSync(fd, header, 0, 4, 0);
        assert.equal(header.readUInt32LE(0), 0x46546c67, `Invalid GLB magic in ${chunk.path}`);
      } finally {
        fs.closeSync(fd);
      }
    }
  });

  it('scales the City map to realistic NYC proportions and configures tree opacity, surfaces, and sky defaults', () => {
    assert.equal(CITY_WORLD_SCALE, 0.78);
    const scaledLaneM = CITY_RAW_BIKE_LANE_WIDTH_M * CITY_WORLD_SCALE;
    assert.ok(scaledLaneM > 3.0 && scaledLaneM < 3.7, `Expected realistic NYC lane width, got ${scaledLaneM}`);

    assert.equal(CITY_TREE_OPACITY, 0.999);
    for (let idx = 87; idx <= 98; idx++) {
      assert.equal(isCityTreeTextureIndex(idx), true, `Expected t_${idx} to be tree/foliage`);
      assert.equal(classifyCityMaterialSurface(idx), 'tree');
    }
    assert.equal(isCityTreeTextureIndex(0), false);
    assert.equal(isCityTreeTextureIndex(80), false);
    assert.equal(classifyCityMaterialSurface(80), 'road');
    assert.equal(classifyCityMaterialSurface(4), 'glass');
    assert.equal(classifyCityMaterialSurface(36), 'metal');
    assert.equal(classifyCityMaterialSurface(0), 'masonry');

    assert.ok(computeCityEffectiveRenderDistance(350, false) < 350);
    assert.ok(computeCityEffectiveRenderDistance(350, false) >= 160);
    assert.ok(
      computeCityEffectiveRenderDistance(350, true) <= computeCityEffectiveRenderDistance(350, false)
    );

    assert.equal(resolveCitySkyMood(840, 'clear'), 'day');
    assert.equal(resolveCitySkyMood(840, 'rain'), 'rain');
    assert.equal(resolveCitySkyMood(1000, 'clear'), 'golden');
    assert.equal(resolveCitySkyMood(1090, 'clear'), 'dusk');
    assert.equal(resolveCitySkyMood(60, 'clear'), 'night');

    const sun = { x: 0, y: 0, z: 0 };
    computeCitySunDirection(840, sun);
    const len = Math.hypot(sun.x, sun.y, sun.z);
    assert.ok(Math.abs(len - 1) < 1e-5, `Expected unit sun dir, got ${len}`);
    assert.ok(sun.y > 0.25, `Expected positive sun elevation at 2 PM, got ${sun.y}`);
    assert.ok(sun.z < -0.5, `Expected forward -Z sun direction at 2 PM, got ${sun.z}`);

    assert.equal(DEFAULT_SETTINGS.cityGraphicsEnabled, false);
    assert.equal(DEFAULT_SETTINGS.shadowsEnabled, false);
  });

  it('maps tileable City road/concrete/sidewalk/brick/grass textures to existing 1K Poly Haven JPEGs without replacing unique atlases', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    assert.ok(CITY_POLYHAVEN_TEXTURE_FILES.length >= 19);
    for (const rel of CITY_POLYHAVEN_TEXTURE_FILES) {
      const full = path.join(publicDir, rel);
      assert.equal(fs.existsSync(full), true, `Missing Poly Haven texture ${rel}`);
      const fd = fs.openSync(full, 'r');
      try {
        const hdr = Buffer.alloc(2);
        fs.readSync(fd, hdr, 0, 2, 0);
        assert.equal(hdr[0], 0xff, `Expected JPEG SOI in ${rel}`);
        assert.equal(hdr[1], 0xd8, `Expected JPEG SOI in ${rel}`);
      } finally {
        fs.closeSync(fd);
      }
    }

    for (const idx of [76, 78, 80, 81, 82, 83]) {
      const ov = getCityPolyHavenOverride(idx);
      assert.ok(ov, `Expected road override for t_${idx}`);
      assert.equal(ov.slot, 'asphalt');
      assert.equal(ov.mode, 'road-marked');
      assert.equal(ov.usesOriginalMapAsMask, true);
    }
    for (const idx of [77, 84]) {
      const ov = getCityPolyHavenOverride(idx);
      assert.equal(ov?.mode, 'road-plain');
      assert.equal(ov?.usesOriginalMapAsMask, false);
    }
    assert.equal(getCityPolyHavenOverride(79)?.mode, 'road-bike-lane');
    assert.equal(getCityPolyHavenOverride(26)?.slot, 'concreteLayers');
    assert.equal(getCityPolyHavenOverride(26)?.mode, 'triplanar');
    assert.equal(getCityPolyHavenOverride(75)?.slot, 'concretePavers');
    assert.equal(getCityPolyHavenOverride(86)?.slot, 'concreteTiles');
    assert.equal(getCityPolyHavenOverride(85)?.slot, 'cobblestone');
    assert.equal(getCityPolyHavenOverride(19)?.slot, 'redBrick');
    assert.equal(getCityPolyHavenOverride(27)?.slot, 'grass');
    assert.equal(getCityPolyHavenOverride(89)?.slot, 'bark');
    assert.equal(isCityTreeTextureIndex(89), true);

    for (const idx of [0, 4, 10, 20, 39, 70, 94]) {
      assert.equal(getCityPolyHavenOverride(idx), null, `Unique atlas t_${idx} must remain untouched`);
    }
  });

  it('ships transparent RGBA WebPs and alphaTest cutout configuration for all City foliage atlases', () => {
    assert.ok(CITY_FOLIAGE_ALPHA_TEST >= 0.3 && CITY_FOLIAGE_ALPHA_TEST <= 0.5);

    const cutoutIndices = [87, 88, 90, 92, 93, 94, 95, 96, 97, 98];
    for (const idx of cutoutIndices) {
      assert.equal(isCityFoliageCutoutTextureIndex(idx), true, `Expected cutout foliage for t_${idx}`);
    }
    assert.equal(isCityFoliageCutoutTextureIndex(89), false, 'Bark override t_89 must stay opaque');
    assert.equal(isCityFoliageCutoutTextureIndex(91), false, 'Bark override t_91 must stay opaque');
    assert.equal(isCityFoliageCutoutTextureIndex(0), false);
    assert.equal(isCityFoliageCutoutTextureIndex(80), false);

    const publicDir = path.resolve(process.cwd(), 'public');
    for (const idx of cutoutIndices) {
      const buf = fs.readFileSync(path.join(publicDir, `models/city-map/textures/t_${idx}.webp`));
      assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
      assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
      let hasAlpha = false;
      let off = 12;
      while (off + 8 <= buf.length) {
        const fourcc = buf.toString('ascii', off, off + 4);
        const size = buf.readUInt32LE(off + 4);
        if (fourcc === 'VP8X' && (buf[off + 8] & 0x10) !== 0) hasAlpha = true;
        if (fourcc === 'ALPH') hasAlpha = true;
        if (fourcc === 'VP8L' && (buf[off + 12] & 0x10) !== 0) hasAlpha = true;
        off += 8 + size + (size & 1);
      }
      assert.equal(hasAlpha, true, `Expected WebP alpha channel on t_${idx}.webp`);
    }
  });
});
