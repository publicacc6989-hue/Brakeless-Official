import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLcg3CollisionIndex,
  queryLcg3GroundHeight,
  resolveLcg3HorizontalCollisions,
  stepLcg3FreeRoamPhysics,
} from './lcg3CollisionMath';
import {
  buildLcg3OccluderColumns,
  clampLcg3LodDistance,
  clampLcg3RenderDistance,
  computeLcg3FogParams,
  createHorizonOcclusionBuffer,
  isBoxOccludedByHorizon,
  normalizeLcg3LodMode,
  resetHorizonOcclusionBuffer,
  resolveLcg3ChunkLodTier,
  stampOccluderIntoHorizon,
} from './lcg3OcclusionMath';

function pushTri(
  arr: number[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
): void {
  const e1x = bx - ax;
  const e1y = by - ay;
  const e1z = bz - az;
  const e2x = cx - ax;
  const e2y = cy - ay;
  const e2z = cz - az;
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const len = Math.hypot(nx, ny, nz);
  const unitNy = len > 1e-8 ? ny / len : 1;
  arr.push(ax, ay, az, bx, by, bz, cx, cy, cz, unitNy);
}

function addQuad(
  arr: number[],
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  x3: number,
  y3: number,
  z3: number
): void {
  pushTri(arr, x0, y0, z0, x1, y1, z1, x2, y2, z2);
  pushTri(arr, x0, y0, z0, x2, y2, z2, x3, y3, z3);
}

test('LCG3 spatial ground query handles flat ground, ramps, and multi-level overpass without snapping to roofs above', () => {
  const tris: number[] = [];
  // Ground deck at y = 0 covering [-20..20] x [-40..10]
  addQuad(tris, -20, 0, 10, 20, 0, 10, 20, 0, -40, -20, 0, -40);
  // Overpass deck at y = 6.0 covering [-20..20] x [-25..-15]
  addQuad(tris, -20, 6, -15, 20, 6, -15, 20, 6, -25, -20, 6, -25);
  // Ramp from z = -5 (y = 0) up to z = -15 (y = 2) on x in [5..15]
  addQuad(tris, 5, 0, -5, 15, 0, -5, 15, 2, -15, 5, 2, -15);

  const index = createLcg3CollisionIndex(new Float32Array(tris), tris.length / 10, 6.0);

  // Under overpass with referenceY near 0 -> stays on lower street at y = 0 (not roof y = 6)
  const under = queryLcg3GroundHeight(index, 0, -20, 0.0);
  assert.equal(under.found, true);
  assert.ok(Math.abs(under.y - 0) < 1e-4, `Expected underpass y=0, got ${under.y}`);

  // On top of overpass with referenceY near 6 -> stays on upper deck at y = 6
  const over = queryLcg3GroundHeight(index, 0, -20, 5.9);
  assert.equal(over.found, true);
  assert.ok(Math.abs(over.y - 6) < 1e-4, `Expected overpass y=6, got ${over.y}`);

  // Halfway up ramp at z = -10 -> y = 1.0
  const rampMid = queryLcg3GroundHeight(index, 10, -10, 0.8);
  assert.equal(rampMid.found, true);
  assert.ok(Math.abs(rampMid.y - 1.0) < 1e-3, `Expected ramp mid y=1.0, got ${rampMid.y}`);
});

test('LCG3 horizontal collision blocks building walls and curbs >= 0.055m while ignoring low seams < 0.055m', () => {
  const tris: number[] = [];
  // Building front wall at z = -10 spanning x in [-10..10], y in [0..12]
  addQuad(tris, -10, 0, -10, 10, 0, -10, 10, 12, -10, -10, 12, -10);
  // Low pavement seam at z = -3 spanning x in [-10..10], y in [0..0.04] (below tire-contact band 0.055m)
  addQuad(tris, -10, 0, -3, 10, 0, -3, 10, 0.04, -3, -10, 0.04, -3);
  // Tire-height concrete barrier at z = -6 spanning x in [-10..10], y in [0..0.24] (hits tire below 0.34m axle)
  addQuad(tris, -10, 0, -6, 10, 0, -6, 10, 0.24, -6, -10, 0.24, -6);

  const index = createLcg3CollisionIndex(new Float32Array(tris), tris.length / 10, 6.0);

  // Low pavement seam does not block horizontally
  const curbRes = resolveLcg3HorizontalCollisions(index, 0, -3.1, 0, 0, -10, 0.44, 0, -2.5);
  assert.equal(curbRes.hit, false);

  // 0.24m barrier collides with tire horizontally instead of passing through to 0.34m hub center
  const tireBarrierRes = resolveLcg3HorizontalCollisions(index, 0, -5.8, 0, 0, -10, 0.44, 0, -5.1);
  assert.equal(tireBarrierRes.hit, true);
  assert.ok(tireBarrierRes.z >= -5.56 - 1e-3, `Expected tire stopped before 0.24m barrier z>=-5.56, got ${tireBarrierRes.z}`);

  // Angled approach into building wall at z = -10 stops forward Z penetration and slides along X
  const wallRes = resolveLcg3HorizontalCollisions(index, 2.0, -9.8, 0, 5.0, -10.0, 0.44, 1.5, -9.2);
  assert.equal(wallRes.hit, true);
  assert.ok(wallRes.z >= -9.56 - 1e-3, `Expected bike pushed outside wall z>=-9.56, got ${wallRes.z}`);
  assert.ok(wallRes.vx > 4.5, `Expected lateral slide velocity preserved, got vx=${wallRes.vx}`);
  assert.ok(Math.abs(wallRes.vz) < 1e-3, `Expected inward wall velocity zeroed, got vz=${wallRes.vz}`);
});

test('LCG3 free-roam physics allows unrestricted 360-degree travel and never tunnels through walls at sprint speed', () => {
  const openTris: number[] = [];
  // Large flat city floor [-80..80] x [-80..80]
  addQuad(openTris, -80, 0, 80, 80, 0, 80, 80, 0, -80, -80, 0, -80);
  const openIndex = createLcg3CollisionIndex(new Float32Array(openTris), openTris.length / 10, 6.0);

  // 1. Steer continuously right across >15m (must NOT be clamped to Alleycat [-8.8, 8.8])
  let state = {
    x: 0,
    z: 0,
    groundY: 0,
    heading: 0,
    speedMps: 12,
    steerInput: 1,
    steerAngle: 0,
    steerVel: 0,
    pedalHeld: true,
    sprintHeld: true,
    skidHeld: false,
    aeroBonus: 1,
    rollBonus: 1,
    dt: 1 / 60,
  };

  for (let i = 0; i < 180; i++) {
    const res = stepLcg3FreeRoamPhysics(state, openIndex);
    state = { ...state, ...res };
  }
  assert.ok(Math.abs(state.heading) > 0.6, `Expected free 360 turn > 0.6 rad, got ${state.heading}`);
  assert.ok(Math.hypot(state.x, state.z) > 15, `Expected wide open city movement > 15m, got x=${state.x}, z=${state.z}`);

  const wallTris = [...openTris];
  // Solid building facade across z = -14
  addQuad(wallTris, -40, 0, -14, 40, 0, -14, 40, 18, -14, -40, 18, -14);
  const index = createLcg3CollisionIndex(new Float32Array(wallTris), wallTris.length / 10, 6.0);

  // 2. Sprint straight north toward building wall at z = -14 and verify no tunneling past z = -14
  let wallState = {
    x: 0,
    z: -4,
    groundY: 0,
    heading: 0,
    speedMps: 22,
    steerInput: 0,
    steerAngle: 0,
    steerVel: 0,
    pedalHeld: true,
    sprintHeld: true,
    skidHeld: false,
    aeroBonus: 1,
    rollBonus: 1,
    dt: 1 / 30, // aggressive 30Hz step to test substepping
  };
  let bumped = false;
  for (let i = 0; i < 45; i++) {
    const res = stepLcg3FreeRoamPhysics(wallState, index);
    if (res.bumpedWall) bumped = true;
    wallState = { ...wallState, ...res };
  }
  assert.equal(bumped, true, 'Expected wall collision flag when sprinting into facade');
  assert.ok(wallState.z > -14.0, `Expected bike stopped before building wall z=-14, got z=${wallState.z}`);
});

test('LCG3 fog fade-out parameters and horizon occlusion culling match distance and building height geometry', () => {
  assert.equal(clampLcg3RenderDistance(50), 120);
  assert.equal(clampLcg3RenderDistance(900), 600);

  const fog = computeLcg3FogParams(300);
  assert.ok(fog.fogNear > 60 && fog.fogNear < fog.fogFar);
  assert.ok(fog.fogFar < fog.renderDistance);
  assert.ok(fog.cameraFar > fog.renderDistance);

  const buf = createHorizonOcclusionBuffer(72, 1.25);
  resetHorizonOcclusionBuffer(buf);

  // Camera at (0, 2, 0) looking straight north (-Z: forward=(0, 0, -1))
  // Stamp solid foreground building 25m wide, 25m tall at z in [-42..-30]
  stampOccluderIntoHorizon(buf, 0, 2, 0, 0, -1, -15, 0, -42, 15, 25, -30);

  // Short building behind it at z in [-90..-75], height 12m -> completely hidden
  assert.equal(
    isBoxOccludedByHorizon(buf, 0, 2, 0, 0, -1, -6, 0, -90, 6, 12, -75, 22),
    true,
    'Shorter structure completely behind wide foreground building should be occluded'
  );

  // Tall skyscraper behind it at z in [-90..-75], height 120m -> rises far above roofline, must stay visible
  assert.equal(
    isBoxOccludedByHorizon(buf, 0, 2, 0, 0, -1, -6, 0, -90, 6, 120, -75, 22),
    false,
    'Tall skyscraper rising above foreground roofline must NOT be occluded'
  );

  // Very close prop within safetyNearDist=22m is never occluded
  assert.equal(
    isBoxOccludedByHorizon(buf, 0, 2, 0, 0, -1, -2, 0, -18, 2, 4, -15, 22),
    false,
    'Near geometry within safetyNearDist must remain visible'
  );
});

test('buildLcg3OccluderColumns merges multi-tier building facade triangles into ground-to-roof occluder columns', () => {
  const tris: number[] = [];
  // Ground floor facade (y=0..6) and 4 upper floor tiers (y=6..36) split into separate wall segments in cell [0..-14]
  for (let tier = 0; tier < 6; tier++) {
    const y0 = tier * 6;
    const y1 = y0 + 6;
    addQuad(tris, -10, y0, -25, 2, y0, -25, 2, y1, -25, -10, y1, -25);
    addQuad(tris, 16, y0, 35, 26, y0, 35, 26, y1, 35, 16, y1, 35);
  }
  const cols = buildLcg3OccluderColumns(new Float32Array(tris), tris.length / 10, 14);
  assert.ok(cols.length >= 2, 'Expected merged building occluder columns across quadrants');
  const maxTop = Math.max(...cols.map((c) => c.maxY));
  assert.ok(maxTop >= 35.9, `Expected merged column height >= 36m, got ${maxTop}`);
});

test('mapLoadingProfile scales loading durations by map detail and gates completion on readiness + min duration', async () => {
  const { getMapLoadingProfile, computeStagedLoadState } = await import('./mapLoadingProfile');
  const mountain = getMapLoadingProfile('mountain');
  const alleycat = getMapLoadingProfile('alleycat');
  const philippines = getMapLoadingProfile('philippines');
  const race = getMapLoadingProfile('philippines-race');
  const lcg3 = getMapLoadingProfile('lcg3');

  assert.ok(mountain.minDurationMs < alleycat.minDurationMs);
  assert.ok(alleycat.minDurationMs < philippines.minDurationMs);
  assert.ok(philippines.minDurationMs < race.minDurationMs);
  assert.ok(race.minDurationMs < lcg3.minDurationMs);

  // Even if procedural world builds synchronously, cannot enter before minDurationMs finishes
  const mid = computeStagedLoadState({
    profile: philippines,
    elapsedMs: philippines.minDurationMs * 0.5,
    realReady: true,
    realProgress01: 1,
  });
  assert.equal(mid.canEnterWorld, false);
  assert.ok(mid.progress01 >= 0.49 && mid.progress01 <= 0.51);

  // Cold LCG3 load never exceeds 95% or enters world until GLB & indexing finish
  const waitingLcg3 = computeStagedLoadState({
    profile: lcg3,
    elapsedMs: lcg3.minDurationMs * 2,
    realReady: false,
    realProgress01: 0.72,
    realStatus: 'Decoding 2,160 GLB city textures…',
  });
  assert.equal(waitingLcg3.canEnterWorld, false);
  assert.ok(waitingLcg3.progress01 <= 0.95);
  assert.equal(waitingLcg3.status, 'Decoding 2,160 GLB city textures…');

  // Once both ready and duration elapsed -> ready to enter at 100%
  const readyLcg3 = computeStagedLoadState({
    profile: lcg3,
    elapsedMs: lcg3.minDurationMs,
    realReady: true,
    realProgress01: 1,
  });
  assert.equal(readyLcg3.canEnterWorld, true);
  assert.equal(readyLcg3.progress01, 1);
});

test('LCG3 chunk manifest splits 136MB binary into <= 8 MiB chunks matching exact byte count', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const manifestPath = path.resolve(process.cwd(), 'public/models/lcg3-parts/manifest.json');
  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    totalBytes: number;
    partSize: number;
    parts: Array<{ path: string; bytes: number }>;
  };
  assert.ok(raw.parts.length >= 16);
  let sum = 0;
  for (const part of raw.parts) {
    assert.ok(part.bytes > 0 && part.bytes <= 8 * 1024 * 1024);
    const partFile = path.resolve(process.cwd(), 'public', part.path.replace(/^\/+/, ''));
    assert.equal(fs.statSync(partFile).size, part.bytes);
    sum += part.bytes;
  }
  assert.equal(sum, raw.totalBytes);
});

test('LCG3 LOD mode and LOD switch distance control full-detail vs proxy vs cull tiers', () => {
  assert.equal(clampLcg3LodDistance(10), 40);
  assert.equal(clampLcg3LodDistance(850), 500);
  assert.equal(normalizeLcg3LodMode('invalid'), 'balanced');
  assert.equal(normalizeLcg3LodMode('aggressive'), 'aggressive');

  // Within LOD distance -> full detail
  assert.equal(
    resolveLcg3ChunkLodTier({
      distMeters: 100,
      lodDistanceMeters: 140,
      renderDistanceMeters: 350,
      lodMode: 'balanced',
      maxSpan: 24,
      isGroundDeck: false,
    }),
    'full'
  );

  // Beyond LOD distance & within renderDistance -> proxy for large buildings, cull for tiny props
  assert.equal(
    resolveLcg3ChunkLodTier({
      distMeters: 180,
      lodDistanceMeters: 140,
      renderDistanceMeters: 350,
      lodMode: 'balanced',
      maxSpan: 24,
      isGroundDeck: false,
    }),
    'proxy'
  );
  assert.equal(
    resolveLcg3ChunkLodTier({
      distMeters: 180,
      lodDistanceMeters: 140,
      renderDistanceMeters: 350,
      lodMode: 'balanced',
      maxSpan: 3.2,
      isGroundDeck: false,
    }),
    'cull'
  );

  // Ground road decks stay full detail up to renderDistance so road surfaces remain intact
  assert.equal(
    resolveLcg3ChunkLodTier({
      distMeters: 220,
      lodDistanceMeters: 140,
      renderDistanceMeters: 350,
      lodMode: 'aggressive',
      maxSpan: 40,
      isGroundDeck: true,
    }),
    'full'
  );

  // Aggressive mode switches sooner (0.72x) than Balanced at the same slider distance
  assert.equal(
    resolveLcg3ChunkLodTier({
      distMeters: 115,
      lodDistanceMeters: 140,
      renderDistanceMeters: 350,
      lodMode: 'aggressive',
      maxSpan: 20,
      isGroundDeck: false,
    }),
    'proxy'
  );

  // LOD Off keeps chunks full detail all the way to renderDistance
  assert.equal(
    resolveLcg3ChunkLodTier({
      distMeters: 320,
      lodDistanceMeters: 80,
      renderDistanceMeters: 350,
      lodMode: 'off',
      maxSpan: 20,
      isGroundDeck: false,
    }),
    'full'
  );

  // Beyond renderDistance always culls regardless of LOD mode
  assert.equal(
    resolveLcg3ChunkLodTier({
      distMeters: 360,
      lodDistanceMeters: 140,
      renderDistanceMeters: 350,
      lodMode: 'off',
      maxSpan: 40,
      isGroundDeck: true,
    }),
    'cull'
  );
});

test('LCG3 free-roam steering achieves sharper/faster turns at low speed and respects 35-45 deg maxSteerAngleDeg', () => {
  const flatTris: number[] = [];
  addQuad(flatTris, -60, 0, 60, 60, 0, 60, 60, 0, -60, -60, 0, -60);
  const index = createLcg3CollisionIndex(new Float32Array(flatTris), flatTris.length / 10, 6.0);

  const runLoop = (speedMps: number, maxSteerAngleDeg: number) => {
    let steerAngle = 0;
    let steerVel = 0;
    let heading = 0;
    let x = 0;
    let z = 0;
    for (let i = 0; i < 30; i++) {
      const res = stepLcg3FreeRoamPhysics(
        {
          x,
          z,
          groundY: 0,
          heading,
          speedMps,
          steerInput: 1,
          steerAngle,
          steerVel,
          pedalHeld: false,
          sprintHeld: false,
          skidHeld: false,
          aeroBonus: 1,
          rollBonus: 1,
          maxSteerAngleDeg,
          dt: 1 / 60,
        },
        index
      );
      steerAngle = res.steerAngle;
      steerVel = res.steerVel;
      heading = res.heading;
      x = res.x;
      z = res.z;
    }
    return { steerAngle, heading };
  };

  const slow35 = runLoop(2.5, 35);
  const slow45 = runLoop(2.5, 45);
  const fast45 = runLoop(22.0, 45);

  assert.ok(
    Math.abs(slow45.steerAngle) > Math.abs(slow35.steerAngle),
    `Expected 45° lock (${slow45.steerAngle}) sharper than 35° (${slow35.steerAngle}) at low speed`
  );
  assert.ok(
    Math.abs(slow45.steerAngle) > Math.abs(fast45.steerAngle) * 2.0,
    `Expected much sharper low-speed handlebar angle (${slow45.steerAngle}) than high speed (${fast45.steerAngle})`
  );
});

test('LCG3 hopped bikeBottomY clears 0.55m wall obstacle and lands on elevated 0.65m rooftop deck', () => {
  const tris: number[] = [];
  // Ground deck y = 0
  addQuad(tris, -20, 0, 10, 20, 0, 10, 20, 0, -40, -20, 0, -40);
  // Elevated platform wall from z = -8 to z = -16, height y = 0.65m
  addQuad(tris, -10, 0, -8, 10, 0, -8, 10, 0.65, -8, -10, 0.65, -8);
  addQuad(tris, -10, 0.65, -8, 10, 0.65, -8, 10, 0.65, -16, -10, 0.65, -16);
  const index = createLcg3CollisionIndex(new Float32Array(tris), tris.length / 10, 6.0);

  // On the ground (bikeBottomY = 0), rolling into z = -8 blocks against the 0.65m wall
  const groundedHit = stepLcg3FreeRoamPhysics(
    {
      x: 0,
      z: -7.5,
      groundY: 0,
      bikeBottomY: 0,
      isAirborne: false,
      heading: 0,
      speedMps: 10,
      steerInput: 0,
      steerAngle: 0,
      steerVel: 0,
      pedalHeld: true,
      sprintHeld: false,
      skidHeld: false,
      aeroBonus: 1,
      rollBonus: 1,
      dt: 1 / 15,
    },
    index
  );
  assert.equal(groundedHit.bumpedWall, true);
  assert.ok(groundedHit.z > -8.0);

  // Mid-hop at bikeBottomY = 0.85m (above 0.65m), bike clears wall cleanly and acquires y = 0.65m ground surface
  const hoppedOver = stepLcg3FreeRoamPhysics(
    {
      x: 0,
      z: -7.5,
      groundY: 0,
      bikeBottomY: 0.85,
      isAirborne: true,
      heading: 0,
      speedMps: 12,
      steerInput: 0,
      steerAngle: 0,
      steerVel: 0,
      pedalHeld: true,
      sprintHeld: false,
      skidHeld: false,
      aeroBonus: 1,
      rollBonus: 1,
      dt: 1 / 15,
    },
    index
  );
  assert.equal(hoppedOver.bumpedWall, false);
  assert.ok(hoppedOver.z < -8.0, `Expected bike to hop past z=-8 onto platform, got z=${hoppedOver.z}`);
  assert.ok(
    Math.abs(hoppedOver.groundY - 0.65) < 0.05,
    `Expected landing target surface y=0.65m under hopped bike, got ${hoppedOver.groundY}`
  );
});

test('LCG3 asset release and GLTF parser cache cleanup reset global state cleanly without throwing', async () => {
  const { isLcg3AssetCached, getLcg3GlobalLoadState, releaseLcg3CachedAsset } = await import(
    './lcg3World'
  );
  const { releaseGltfParserCache } = await import('./smoothShading');

  releaseLcg3CachedAsset();
  assert.equal(isLcg3AssetCached(), false);
  const loadState = getLcg3GlobalLoadState();
  assert.equal(loadState.ready, false);
  assert.equal(loadState.progress01, 0);

  let cacheCleared = false;
  let associationsCleared = false;
  const fakeGltf: { parser?: unknown } = {
    parser: {
      cache: {
        removeAll: () => {
          cacheCleared = true;
        },
      },
      associations: {
        clear: () => {
          associationsCleared = true;
        },
      },
      json: { asset: { version: '2.0' } },
    },
  };
  releaseGltfParserCache(fakeGltf);
  assert.equal(cacheCleared, true);
  assert.equal(associationsCleared, true);
  assert.equal(fakeGltf.parser, undefined);
});

test('instantiateRiggedJayJo registers skeleton disposal in disposables so boneTexture VRAM is freed', async () => {
  const THREE = await import('three');
  const { instantiateRiggedJayJo } = await import('./jayjoCharacterGlb');
  const fakeGeo = new THREE.BufferGeometry();
  fakeGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  fakeGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
  fakeGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mat = new THREE.MeshStandardMaterial();
  const template = {
    parts: [{ geometry: fakeGeo, material: mat, kind: 'torso' as const }],
    boneInverses: Array.from({ length: 16 }, () => new THREE.Matrix4()),
    boneRestQuats: Array.from({ length: 16 }, () => new THREE.Quaternion()),
    boneRestLengths: new Float32Array(16).fill(0.25),
  };
  const disposables: Array<{ dispose: () => void }> = [];
  const beforeCount = disposables.length;
  instantiateRiggedJayJo(template, disposables);
  assert.ok(
    disposables.length >= beforeCount + 2,
    'Expected material and skeleton disposables to be registered'
  );
  for (const d of disposables) d.dispose();
  fakeGeo.dispose();
  mat.dispose();
});
