import * as THREE from 'three';

export interface SprocketCutoutConfig {
  count: number;
  innerRadius: number;
  outerRadius: number;
  arcFill?: number; // 0..1 fraction of each sector filled by the cutout window
  angleOffset?: number;
}

export interface MachinedSprocketOptions {
  teeth: number;
  pitchRadius: number;
  thickness?: number;
  toothHeight?: number;
  innerRadius?: number;
  cutouts?: SprocketCutoutConfig;
  bevel?: boolean;
  narrowWide?: boolean;
}

export interface SprocketPoint2D {
  x: number;
  y: number;
}

/**
 * Generates a continuous 2D perimeter of tapered involute-style bicycle gear teeth
 * with concave U-gullet valleys between teeth (no blocky rectangular cubes).
 */
export function sampleSprocketProfilePoints(
  teeth: number,
  pitchRadius: number,
  toothHeight = 0.0052,
  narrowWide = false
): {
  points: SprocketPoint2D[];
  rValley: number;
  rRoot: number;
  rShoulder: number;
  rTip: number;
} {
  const safeTeeth = Math.max(8, Math.round(teeth));
  const step = (Math.PI * 2) / safeTeeth;
  const rValley = Math.max(0.004, pitchRadius - toothHeight * 0.46);
  const rRoot = Math.max(0.004, pitchRadius - toothHeight * 0.36);
  const rShoulder = pitchRadius + toothHeight * 0.14;
  const rTip = pitchRadius + toothHeight * 0.56;

  const points: SprocketPoint2D[] = [];
  for (let i = 0; i < safeTeeth; i++) {
    const c = i * step;
    // Slight alternating chamfer width on MTB 1x narrow-wide rings
    const widthScale = narrowWide && i % 2 === 1 ? 0.88 : 1.0;

    const specs: Array<[number, number]> = [
      [c - step * 0.5, rValley],
      [c - step * 0.27 * widthScale, rRoot],
      [c - step * 0.175 * widthScale, rShoulder],
      [c - step * 0.078 * widthScale, rTip],
      [c + step * 0.078 * widthScale, rTip],
      [c + step * 0.175 * widthScale, rShoulder],
      [c + step * 0.27 * widthScale, rRoot],
    ];

    for (const [angle, radius] of specs) {
      points.push({
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
      });
    }
  }

  return { points, rValley, rRoot, rShoulder, rTip };
}

/**
 * Builds a single merged, beveled CNC sprocket / cog / chainring / pulley geometry
 * oriented in the YZ plane (axle along X, centered at x = 0).
 */
export function buildMachinedSprocketGeometry(
  options: MachinedSprocketOptions
): THREE.BufferGeometry {
  const {
    teeth,
    pitchRadius,
    thickness = 0.0024,
    toothHeight = 0.0052,
    innerRadius = Math.max(0.004, pitchRadius - 0.013),
    cutouts,
    bevel = true,
    narrowWide = false,
  } = options;

  const { points, rValley } = sampleSprocketProfilePoints(
    teeth,
    pitchRadius,
    toothHeight,
    narrowWide
  );

  const shape = new THREE.Shape();
  shape.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i].x, points[i].y);
  }
  shape.closePath();

  const safeInner = Math.max(0.0025, Math.min(rValley - 0.0022, innerRadius));
  if (safeInner > 0.0025 && safeInner < rValley - 0.002) {
    const bore = new THREE.Path();
    bore.absarc(0, 0, safeInner, 0, Math.PI * 2, true);
    shape.holes.push(bore);
  }

  if (cutouts && cutouts.count >= 3) {
    const winInner = Math.max(safeInner + 0.0025, cutouts.innerRadius);
    const winOuter = Math.min(rValley - 0.003, cutouts.outerRadius);
    if (winOuter - winInner >= 0.0035) {
      const sector = (Math.PI * 2) / cutouts.count;
      const halfSpan = sector * 0.5 * Math.max(0.25, Math.min(0.76, cutouts.arcFill ?? 0.56));
      const offset = cutouts.angleOffset ?? 0;

      for (let i = 0; i < cutouts.count; i++) {
        const midAngle = i * sector + offset;
        const a0 = midAngle - halfSpan;
        const a1 = midAngle + halfSpan;
        const hole = new THREE.Path();
        // Inner-to-outer radial slot with rounded angular arcs (clockwise for Three.js hole)
        hole.moveTo(Math.cos(a1) * winInner, Math.sin(a1) * winInner);
        hole.absarc(0, 0, winInner, a1, a0, true);
        hole.lineTo(Math.cos(a0) * winOuter, Math.sin(a0) * winOuter);
        hole.absarc(0, 0, winOuter, a0, a1, false);
        hole.closePath();
        shape.holes.push(hole);
      }
    }
  }

  const bevelSize = bevel ? Math.min(0.00048, thickness * 0.22) : 0;
  const extrudeDepth = Math.max(0.0008, thickness - bevelSize * 2);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: bevel,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 1,
    curveSegments: bevel ? 5 : 3,
  });

  // ExtrudeGeometry spans Z in [-bevelSize, extrudeDepth + bevelSize].
  // Center along Z first, then rotate into YZ plane so X=0 is the exact centerline.
  geo.translate(0, 0, -extrudeDepth * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a tapered CNC crank spider arm oriented along +Y from y=0 to y=length,
 * with thickness along X and width along Z (eliminates blocky BoxGeometry spider arms).
 */
export function buildTaperedSpiderArmGeometry(
  length: number,
  rootWidth = 0.024,
  tipWidth = 0.013,
  thickness = 0.0055,
  sweptOffsetZ = 0,
  bevel = true
): THREE.BufferGeometry {
  const halfRoot = rootWidth * 0.5;
  const halfTip = tipWidth * 0.5;
  const waistY = length * 0.52;
  const waistHalf = (halfRoot * 0.45 + halfTip * 0.55) * 0.9;

  // 2D shape in XY where X = radial length along arm, Y = arm width (then rotated so arm points +Y, width along Z)
  const shape = new THREE.Shape();
  shape.moveTo(0, -halfRoot);
  shape.quadraticCurveTo(waistY, -waistHalf + sweptOffsetZ * 0.45, length, -halfTip + sweptOffsetZ);
  shape.quadraticCurveTo(
    length + halfTip * 0.42,
    sweptOffsetZ,
    length,
    halfTip + sweptOffsetZ
  );
  shape.quadraticCurveTo(waistY, waistHalf + sweptOffsetZ * 0.45, 0, halfRoot);
  shape.closePath();

  const bevelSize = bevel ? 0.0006 : 0;
  const depth = Math.max(0.0015, thickness - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 1,
    curveSegments: 4,
  });

  // Currently in XY (length along +X, width along Y, thickness along Z).
  // Center thickness on Z, rotate +90deg around Z so length -> +Y, width -> -X,
  // then rotate +90deg around Y so thickness -> X and width -> Z!
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateZ(Math.PI / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}
