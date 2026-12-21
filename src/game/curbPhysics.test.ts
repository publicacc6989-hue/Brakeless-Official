import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLcg3CollisionIndex,
  stepLcg3FreeRoamPhysics,
} from './lcg3CollisionMath';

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

function makeCurbIndex() {
  // Road plane at y = 0 for x < 2, raised sidewalk at y = 0.16 for x >= 2
  const tris: number[] = [];
  const pushQuad = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    y: number
  ) => {
    pushTri(tris, x0, y, z0, x0, y, z1, x1, y, z1);
    pushTri(tris, x0, y, z0, x1, y, z1, x1, y, z0);
  };
  pushQuad(-20, -40, 2, 40, 0);
  pushQuad(2, -40, 20, 40, 0.16);
  // Add vertical curb face at x = 2 facing -X
  pushTri(tris, 2, 0, -40, 2, 0.16, -40, 2, 0.16, 40);
  pushTri(tris, 2, 0, -40, 2, 0.16, 40, 2, 0, 40);
  return createLcg3CollisionIndex(new Float32Array(tris), tris.length / 10, 2);
}

test('NYC curb oblique scrape slides cleanly along Z without vibrating groundY', () => {
  const index = makeCurbIndex();
  let x = 1.85;
  let z = 0;
  let groundY = 0;
  let heading = Math.PI * 0.18; // angled right into the sidewalk curb at x = 2
  let speedMps = 6.5;
  let steerAngle = 0;
  let steerVel = 0;

  for (let i = 0; i < 20; i++) {
    const res = stepLcg3FreeRoamPhysics(
      {
        x,
        z,
        groundY,
        heading,
        speedMps,
        steerInput: 0,
        steerAngle,
        steerVel,
        pedalHeld: true,
        sprintHeld: false,
        skidHeld: false,
        aeroBonus: 1,
        rollBonus: 1,
        dt: 1 / 60,
      },
      index
    );
    x = res.x;
    z = res.z;
    groundY = res.groundY;
    heading = res.heading;
    speedMps = res.speedMps;
    steerAngle = res.steerAngle;
    steerVel = res.steerVel;
    assert.equal(groundY, 0, 'Bike stays cleanly planted on road surface without vertical oscillation');
  }
  assert.ok(z < -0.35, 'Oblique curb contact slides smoothly forward along the sidewalk edge');
  assert.ok(x < 2.01, 'Bike does not clip onto raised sidewalk without hopping');
});

test('NYC curb head-on impact stops cleanly at the curb without jittery pushback speed', () => {
  const index = makeCurbIndex();
  const res = stepLcg3FreeRoamPhysics(
    {
      x: 1.92,
      z: 0,
      groundY: 0,
      heading: Math.PI / 2, // dead-on into +X curb at x = 2
      speedMps: 5.0,
      steerInput: 0,
      steerAngle: 0,
      steerVel: 0,
      pedalHeld: true,
      sprintHeld: false,
      skidHeld: false,
      aeroBonus: 1,
      rollBonus: 1,
      dt: 1 / 60,
    },
    index
  );
  assert.equal(res.bumpedCurb, true);
  assert.equal(res.speedMps, 0, 'Dead-on curb hit stops speed cleanly to zero instead of re-slamming every frame');
  assert.equal(res.groundY, 0);
});
