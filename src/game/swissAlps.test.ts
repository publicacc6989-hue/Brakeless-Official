import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSwissAlpsBakedVertexColor,
  computeSwissAlpsFoliagePlacements,
  computeSwissAlpsTerrainNormal,
  getSwissAlpsCoordinatesAtZ,
  getSwissAlpsElevationAslMeters,
  getSwissAlpsRiverCenterX,
  getSwissAlpsRiverElevationY,
  getSwissAlpsRoadCenterX,
  getSwissAlpsRoadElevationY,
  getSwissAlpsRoadGradePercent,
  getSwissAlpsRoadPitchAngle,
  getSwissAlpsTerrainY,
  getSwissAlpsTerrainYWithRoad,
  selectFoliageLodTier,
  stepSwissAlpsFreeRoamPhysics,
  SWISS_ALPS_COURSE_END_Z,
  SWISS_ALPS_COURSE_LENGTH_M,
  SWISS_ALPS_COURSE_START_Z,
  SWISS_ALPS_GEO_REFERENCE,
  SWISS_ALPS_RIVER_WIDTH,
  SWISS_ALPS_ROAD_HALF_WIDTH,
  SWISS_ALPS_ROAD_MAX_Z,
  SWISS_ALPS_ROAD_MIN_Z,
} from './swissAlpsMath.ts';

describe('swissAlpsMath', () => {
  it('matches Göschenen to Schöllenen coordinates and real ~+248m undulating climb', () => {
    assert.equal(SWISS_ALPS_GEO_REFERENCE.startLat, 46.6152837);
    assert.equal(SWISS_ALPS_GEO_REFERENCE.startLon, 8.5710536);
    assert.equal(SWISS_ALPS_GEO_REFERENCE.endLat, 46.5969138);
    assert.equal(SWISS_ALPS_GEO_REFERENCE.endLon, 8.5628433);

    const startCoord = getSwissAlpsCoordinatesAtZ(SWISS_ALPS_COURSE_START_Z);
    assert.ok(Math.abs(startCoord.lat - 46.6152837) < 1e-6);
    assert.ok(Math.abs(startCoord.lon - 8.5710536) < 1e-6);
    assert.equal(startCoord.remainingM, SWISS_ALPS_COURSE_LENGTH_M);

    const endCoord = getSwissAlpsCoordinatesAtZ(SWISS_ALPS_COURSE_END_Z);
    assert.ok(Math.abs(endCoord.lat - 46.5969138) < 1e-6);
    assert.ok(Math.abs(endCoord.lon - 8.5628433) < 1e-6);
    assert.equal(endCoord.remainingM, 0);

    const yStart = getSwissAlpsRoadElevationY(0);
    const yEnd = getSwissAlpsRoadElevationY(SWISS_ALPS_COURSE_END_Z);
    const netClimb = yEnd - yStart;
    assert.ok(
      netClimb > 240 && netClimb < 256,
      `expected ~+248m real climb from Göschenen to Schöllenen, got ${netClimb}`
    );
    assert.equal(getSwissAlpsElevationAslMeters(yStart), 1135);
    assert.ok(Math.abs(getSwissAlpsElevationAslMeters(yEnd) - 1383) <= 2);

    // Must undulate (both climbs and occasional dips/flatter shelves, not monotonic downhill)
    let minGrade = Infinity;
    let maxGrade = -Infinity;
    for (let z = 0; z >= SWISS_ALPS_COURSE_END_Z; z -= 20) {
      const g = getSwissAlpsRoadGradePercent(z);
      if (g < minGrade) minGrade = g;
      if (g > maxGrade) maxGrade = g;
    }
    assert.ok(maxGrade > 8.5, `expected steep alpine ramps > +8.5%, got ${maxGrade}`);
    assert.ok(minGrade < 0, `expected brief undulations/dips < 0%, got ${minGrade}`);

    // Pitch angle must tilt + when climbing toward -Z
    const climbZ = -180;
    const climbGrade = getSwissAlpsRoadGradePercent(climbZ);
    assert.ok(climbGrade > 2);
    assert.ok(getSwissAlpsRoadPitchAngle(climbZ) > 0, 'pitch angle should be positive on climb');

    let minX = Infinity;
    let maxX = -Infinity;
    for (let z = 0; z >= -1200; z -= 25) {
      const cx = getSwissAlpsRoadCenterX(z);
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
    }
    assert.ok(maxX - minX > 55, 'road should sweep alpine valley bends');
  });

  it('sets valley mountains farther apart with sloped riverbed trough below water surface', () => {
    const z = -220;
    const roadX = getSwissAlpsRoadCenterX(z);
    const roadY = getSwissAlpsRoadElevationY(z);
    const onRoadTerrainY = getSwissAlpsTerrainY(roadX + 1.5, z);
    assert.ok(
      Math.abs(onRoadTerrainY - (roadY - 0.035)) < 0.01,
      'terrain directly under road corridor must stay flat to road surface'
    );

    // Wide valley floor on +X before rock mountain starts climbing past ~38m
    const rightBenchY = getSwissAlpsTerrainY(roadX + 22, z);
    assert.ok(
      rightBenchY - roadY < 10,
      `+X shoulder bench should remain open before mountain rise (got delta ${rightBenchY - roadY})`
    );
    const rightWallY = getSwissAlpsTerrainY(roadX + 150, z);
    assert.ok(
      rightWallY > roadY + 75,
      `+X mountain massif should rise tall beyond open bench (got delta ${rightWallY - roadY})`
    );

    // -X Reuss riverbed trough drops cleanly beneath water surface, flanked by banks above water
    const riverX = getSwissAlpsRiverCenterX(z);
    const riverSurfaceY = getSwissAlpsRiverElevationY(z);
    const riverbedY = getSwissAlpsTerrainY(riverX, z);
    const bankInnerY = getSwissAlpsTerrainY(riverX + SWISS_ALPS_RIVER_WIDTH * 0.78, z);
    const bankOuterY = getSwissAlpsTerrainY(riverX - SWISS_ALPS_RIVER_WIDTH * 0.78, z);
    assert.ok(
      riverbedY < riverSurfaceY - 1.5,
      `riverbed (${riverbedY}) must sit cleanly beneath river surface (${riverSurfaceY})`
    );
    assert.ok(
      bankInnerY > riverSurfaceY + 0.3 && bankOuterY > riverSurfaceY + 0.3,
      'river banks on both sides must contain the river water cleanly'
    );

    // Wide meadow across -X before opposite massif rises far outside (~114m+)
    const oppBenchY = getSwissAlpsTerrainY(roadX - 82, z);
    assert.ok(
      oppBenchY - roadY < 18,
      `-X meadow valley should stay spacious before opposite peaks (got delta ${oppBenchY - roadY})`
    );
    const oppositeFaceY = getSwissAlpsTerrainY(roadX - 360, z);
    assert.ok(
      oppositeFaceY > roadY + 110,
      `opposite valley mountain should tower high in the distance (got delta ${oppositeFaceY - roadY})`
    );
  });

  it('keeps lower valley terrain rocky ochre/olive rather than road-level white snow', () => {
    const z = -100;
    const roadX = getSwissAlpsRoadCenterX(z);
    const roadY = getSwissAlpsRoadElevationY(z);

    const lx = roadX + 46;
    const ly = getSwissAlpsTerrainY(lx, z);
    const [lnx, lny, lnz] = computeSwissAlpsTerrainNormal(lx, z);
    const lowerCol = computeSwissAlpsBakedVertexColor(lx, ly, z, lnx, lny, lnz, roadY, 46);
    assert.ok(lowerCol[2] < lowerCol[0] + 0.08, 'lower slope should not be blue-white snow');

    const px = roadX + 550;
    const py = getSwissAlpsTerrainY(px, z);
    const [nx, ny, nz] = computeSwissAlpsTerrainNormal(px, z);
    const col = computeSwissAlpsBakedVertexColor(px, py, z, nx, ny, nz, roadY, 550);
    for (const c of col) {
      assert.ok(c >= 0 && c <= 1, 'color channels must remain clamped in [0, 1]');
    }
  });

  it('places denser MediaFire alpine foliage symmetrically and keeps road & river clear', () => {
    assert.equal(selectFoliageLodTier(15 * 15, 'high'), 0);
    assert.equal(selectFoliageLodTier(75 * 75, 'high'), 1);
    assert.equal(selectFoliageLodTier(180 * 180, 'high'), 2);
    assert.equal(selectFoliageLodTier(420 * 420, 'high'), 3);
    assert.equal(selectFoliageLodTier(900 * 900, 'high'), -1);

    const placements = computeSwissAlpsFoliagePlacements(-180, 240, 'balanced');
    assert.ok(
      placements.length > 180,
      `expected denser alpine forest placements across valley, got ${placements.length}`
    );
    for (const p of placements) {
      const distRoad = Math.abs(p.x - getSwissAlpsRoadCenterX(p.z));
      assert.ok(
        distRoad >= SWISS_ALPS_ROAD_HALF_WIDTH + 2.5,
        `foliage must not spawn on asphalt (dist=${distRoad})`
      );
      const distRiver = Math.abs(p.x - getSwissAlpsRiverCenterX(p.z));
      assert.ok(
        distRiver >= SWISS_ALPS_RIVER_WIDTH * 0.52,
        `foliage must stay clear of river water channel (distRiver=${distRiver})`
      );
      assert.ok(
        p.z >= SWISS_ALPS_ROAD_MIN_Z - 70 && p.z <= SWISS_ALPS_ROAD_MAX_Z + 70,
        `foliage should stay within Swiss Alps valley Z span (z=${p.z})`
      );
    }

    const farPastEnd = computeSwissAlpsFoliagePlacements(-3500, 400, 'high');
    assert.equal(farPastEnd.length, 0, 'no foliage should spawn far outside the finite course');
  });

  it('supports 360-degree bidirectional open-world physics with uphill resistance and downhill coasting', () => {
    const startZ = -180; // climbing grade toward -Z
    const roadX = getSwissAlpsRoadCenterX(startZ) + 2.0;

    // Facing uphill (-Z, heading = 0) and coasting at 8 m/s slows down due to climb gravity
    const uphillCoast = stepSwissAlpsFreeRoamPhysics({
      x: roadX,
      z: startZ,
      heading: 0,
      speedMps: 8.0,
      steerInput: 0,
      steerAngle: 0,
      steerVel: 0,
      pedalHeld: false,
      sprintHeld: false,
      skidHeld: false,
      aeroBonus: 1.08,
      rollBonus: 1.07,
      dt: 0.25,
    });
    assert.ok(uphillCoast.gradePercent > 2, 'facing -Z should measure positive uphill grade');
    assert.ok(uphillCoast.speedMps < 8.0, 'coasting uphill must lose speed');

    // Facing opposite direction (+Z downhill, heading = Math.PI) accelerates while coasting!
    const downhillCoast = stepSwissAlpsFreeRoamPhysics({
      x: roadX,
      z: startZ,
      heading: Math.PI,
      speedMps: 8.0,
      steerInput: 0,
      steerAngle: 0,
      steerVel: 0,
      pedalHeld: false,
      sprintHeld: false,
      skidHeld: false,
      aeroBonus: 1.08,
      rollBonus: 1.07,
      dt: 0.25,
    });
    assert.ok(downhillCoast.gradePercent < -2, 'turning around (+Z) should measure negative downhill grade');
    assert.ok(downhillCoast.speedMps > 8.0, 'coasting downhill in reverse direction must gain speed');
    assert.ok(downhillCoast.z > startZ, 'riding with heading=PI must travel toward +Z');
  });

  it('matches row-hoisted terrain height identically and skips LOD0 on low-end / 4GB devices', () => {
    for (const z of [-45, -320, -1180, -2050]) {
      const roadX = getSwissAlpsRoadCenterX(z);
      const roadY = getSwissAlpsRoadElevationY(z);
      const riverX = getSwissAlpsRiverCenterX(z);
      for (const dx of [-180, -42, -12, 0, 28, 140]) {
        const x = roadX + dx;
        assert.ok(
          Math.abs(getSwissAlpsTerrainYWithRoad(x, z, roadX, roadY, riverX) - getSwissAlpsTerrainY(x, z)) < 1e-9,
          `row-hoisted height mismatch at x=${x}, z=${z}`
        );
      }
    }

    // Low-end / 4GB hardware skips LOD0 even when quality is set high and culls beyond 240m
    assert.equal(selectFoliageLodTier(10 * 10, 'high', true), 1);
    assert.equal(selectFoliageLodTier(60 * 60, 'high', true), 2);
    assert.equal(selectFoliageLodTier(180 * 180, 'high', true), 3);
    assert.equal(selectFoliageLodTier(260 * 260, 'high', true), -1);
  });
});
