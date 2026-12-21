import * as THREE from 'three';
import { buildTrackBike, BuiltTrackBike } from './bikeBuilder';
import { DragRivalProfile } from './multiplayerClient';
import { DRAG_SPRINT_DISTANCE_METERS } from './dragSprintMath';
import { EnvironmentAtmosphere } from './environmentMath';
import { buildRiderRig, RiderRig } from './riderRig';
import { applySmoothShading } from './smoothShading';
import { ProceduralTextures } from './textures';
import { BikeConfig, DEFAULT_FIXIE_STOCK_CONFIG, JERSEY_DESIGNS } from './types';

export const DRAG_ROAD_HALF_WIDTH = 3.2;
export const DRAG_PLAYER_LANE_X = -1.35;
export const DRAG_OPPONENT_LANE_X = 1.35;

interface HolderRig {
  root: THREE.Group;
  torsoPivot: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  baseZ: number;
  dispose: () => void;
}

function buildBikeHolderCharacter(
  shirtHex: number,
  capHex: number,
  laneX: number,
  baseZ: number
): HolderRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.position.set(laneX, 0, baseZ);

  const skinMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc6865c, roughness: 0.65, metalness: 0.02 })
  );
  const shirtMat = track(
    new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.72, metalness: 0.05 })
  );
  const pantsMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8, metalness: 0.04 })
  );
  const shoeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.1 })
  );
  const capMat = track(
    new THREE.MeshStandardMaterial({ color: capHex, roughness: 0.6, metalness: 0.08 })
  );

  // Legs
  const thighGeo = track(new THREE.CapsuleGeometry(0.068, 0.32, 6, 8));
  const calfGeo = track(new THREE.CapsuleGeometry(0.052, 0.32, 6, 8));
  const shoeGeo = track(new THREE.BoxGeometry(0.11, 0.075, 0.22));

  const buildLeg = (xOff: number, zOff: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOff, 0.88, zOff);

    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.position.set(0, -0.2, 0);
    thigh.castShadow = true;
    legGroup.add(thigh);

    const calf = new THREE.Mesh(calfGeo, pantsMat);
    calf.position.set(0, -0.58, 0.02);
    calf.castShadow = true;
    legGroup.add(calf);

    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(0, -0.84, -0.04);
    shoe.castShadow = true;
    legGroup.add(shoe);

    root.add(legGroup);
    return legGroup;
  };

  const leftLeg = buildLeg(-0.14, -0.08);
  const rightLeg = buildLeg(0.14, 0.1);

  // Torso pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.9, 0);
  root.add(torsoPivot);

  const pelvis = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.13, 0.12, 6, 10)), pantsMat);
  pelvis.rotation.z = Math.PI * 0.5;
  pelvis.position.set(0, 0.02, 0);
  torsoPivot.add(pelvis);

  const chest = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.16, 0.34, 8, 12)), shirtMat);
  chest.position.set(0, 0.32, 0);
  chest.scale.set(1.12, 1.0, 0.78);
  chest.castShadow = true;
  torsoPivot.add(chest);

  const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 14, 12)), skinMat);
  head.position.set(0, 0.68, -0.02);
  head.castShadow = true;
  torsoPivot.add(head);

  const capDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.116, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    capMat
  );
  capDome.position.set(0, 0.7, -0.02);
  torsoPivot.add(capDome);

  const capBrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.018, 0.1)), capMat);
  capBrim.position.set(0, 0.71, -0.14);
  torsoPivot.add(capBrim);

  // Arms (reach forward along -Z onto the rider's rear saddle/seatpost)
  const upperArmGeo = track(new THREE.CapsuleGeometry(0.044, 0.23, 6, 8));
  const foreArmGeo = track(new THREE.CapsuleGeometry(0.038, 0.23, 6, 8));
  const handGeo = track(new THREE.SphereGeometry(0.042, 10, 8));

  const buildArm = (xSign: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(xSign * 0.21, 0.49, 0);
    torsoPivot.add(shoulder);

    const upperArm = new THREE.Mesh(upperArmGeo, shirtMat);
    upperArm.position.set(0, -0.14, 0);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const foreArm = new THREE.Mesh(foreArmGeo, skinMat);
    foreArm.position.set(0, -0.13, 0);
    foreArm.castShadow = true;
    elbow.add(foreArm);

    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(0, -0.26, 0);
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  return {
    root,
    torsoPivot,
    leftShoulder: leftArm.shoulder,
    rightShoulder: rightArm.shoulder,
    leftElbow: leftArm.elbow,
    rightElbow: rightArm.elbow,
    leftLeg,
    rightLeg,
    baseZ,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

function updateHolderPose(holder: HolderRig, releaseProgress: number): void {
  const t = Math.max(0, Math.min(1, releaseProgress));
  // Smooth ease-out release
  const ease = 1 - Math.pow(1 - t, 2.5);

  // At t=0: braced forward holding the saddle upright; at t=1: stepped back & hands down
  holder.root.position.z = holder.baseZ + ease * 0.42;
  holder.torsoPivot.rotation.x = -0.28 + ease * 0.25;

  // Arms extend forward (-Z is positive X rotation around shoulder? Wait: local -Y downward rotated +X tilts forward toward -Z!)
  const reachPitch = 1.24 * (1 - ease) + 0.12 * ease;
  const elbowBend = 0.36 * (1 - ease) + 0.16 * ease;
  holder.leftShoulder.rotation.set(reachPitch, 0, -0.12 - ease * 0.14);
  holder.rightShoulder.rotation.set(reachPitch, 0, 0.12 + ease * 0.14);
  holder.leftElbow.rotation.set(elbowBend, 0, 0);
  holder.rightElbow.rotation.set(elbowBend, 0, 0);

  holder.leftLeg.rotation.x = 0.14 * (1 - ease);
  holder.rightLeg.rotation.x = -0.18 * (1 - ease) + 0.12 * ease;
}

export interface SeasideDragWorldHandle {
  root: THREE.Group;
  updateVisuals: (params: {
    elapsedSec: number;
    dt: number;
    opponentDistMeters: number;
    opponentSpeedMps: number;
    opponentCrankAngle: number;
    opponentSprintAmount: number;
    holderReleaseProgress: number;
  }) => void;
  setRivalProfile: (profile: DragRivalProfile) => void;
  setEnvironment: (env: EnvironmentAtmosphere) => void;
  dispose: () => void;
}

export function createSeasideDragWorld(
  textures: ProceduralTextures,
  quality: 'low' | 'balanced' | 'high'
): SeasideDragWorldHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();

  // 1. Narrow Seaside Asphalt Road (z = +32 down to z = -265)
  const roadStartZ = 32;
  const roadEndZ = -265;
  const roadLen = roadStartZ - roadEndZ;
  const roadMidZ = (roadStartZ + roadEndZ) * 0.5;

  const roadColorMap = textures.roadColorMap.clone();
  roadColorMap.needsUpdate = true;
  roadColorMap.repeat.set(1.2, roadLen / 18);
  track(roadColorMap);

  const roadBumpMap = textures.roadBumpMap.clone();
  roadBumpMap.needsUpdate = true;
  roadBumpMap.repeat.set(1.2, roadLen / 18);
  track(roadBumpMap);

  const roadMat = track(
    new THREE.MeshStandardMaterial({
      map: roadColorMap,
      bumpMap: roadBumpMap,
      bumpScale: 0.03,
      roughness: 0.84,
      metalness: 0.04,
      color: 0x3b3f46,
    })
  );

  const roadGeo = track(new THREE.PlaneGeometry(DRAG_ROAD_HALF_WIDTH * 2, roadLen, 8, 48));
  roadGeo.rotateX(-Math.PI * 0.5);
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.position.set(0, 0, roadMidZ);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  // Subtle asphalt edge shoulders & lane center dashed line (no clutter!)
  const stripeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.75,
      metalness: 0.02,
    })
  );
  const edgeGeo = track(new THREE.PlaneGeometry(0.11, roadLen));
  edgeGeo.rotateX(-Math.PI * 0.5);
  const leftEdge = new THREE.Mesh(edgeGeo, stripeMat);
  leftEdge.position.set(-DRAG_ROAD_HALF_WIDTH + 0.18, 0.008, roadMidZ);
  root.add(leftEdge);
  const rightEdge = new THREE.Mesh(edgeGeo, stripeMat);
  rightEdge.position.set(DRAG_ROAD_HALF_WIDTH - 0.18, 0.008, roadMidZ);
  root.add(rightEdge);

  const dashGeo = track(new THREE.PlaneGeometry(0.09, 2.4));
  dashGeo.rotateX(-Math.PI * 0.5);
  for (let z = 20; z >= -250; z -= 6) {
    const dash = new THREE.Mesh(dashGeo, stripeMat);
    dash.position.set(0, 0.008, z);
    root.add(dash);
  }

  // Crisp Start Line (z = 0) & Checkered 200m Finish Line (z = -200)
  const startLine = new THREE.Mesh(
    track(new THREE.PlaneGeometry(DRAG_ROAD_HALF_WIDTH * 2 - 0.36, 0.36).rotateX(-Math.PI * 0.5)),
    stripeMat
  );
  startLine.position.set(0, 0.011, 0);
  root.add(startLine);

  const finishDarkMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 }));
  const cellW = (DRAG_ROAD_HALF_WIDTH * 2 - 0.4) / 12;
  const cellGeo = track(new THREE.PlaneGeometry(cellW, 0.32).rotateX(-Math.PI * 0.5));
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 12; col++) {
      const isWhite = (row + col) % 2 === 0;
      const cell = new THREE.Mesh(cellGeo, isWhite ? stripeMat : finishDarkMat);
      cell.position.set(
        -(DRAG_ROAD_HALF_WIDTH - 0.2) + cellW * (col + 0.5),
        0.012,
        -DRAG_SPRINT_DISTANCE_METERS - (row - 0.5) * 0.32
      );
      root.add(cell);
    }
  }

  // Minimal 200m Finish Twin Marker Poles (nothing else!)
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 }));
  const poleGeo = track(new THREE.CylinderGeometry(0.055, 0.065, 2.4, 8));
  const leftPole = new THREE.Mesh(poleGeo, poleMat);
  leftPole.position.set(-DRAG_ROAD_HALF_WIDTH - 0.15, 1.2, -DRAG_SPRINT_DISTANCE_METERS);
  root.add(leftPole);
  const rightPole = new THREE.Mesh(poleGeo, poleMat);
  rightPole.position.set(DRAG_ROAD_HALF_WIDTH + 0.15, 1.2, -DRAG_SPRINT_DISTANCE_METERS);
  root.add(rightPole);

  // 2. Sheer Rocky Mountain Beside the Road on the Right (x = +3.2 -> +92)
  const mtnCols = quality === 'low' ? 18 : 28;
  const mtnRows = quality === 'low' ? 70 : 120;
  const mtnWidth = 92;
  const mtnLength = 340;
  const mtnGeo = track(new THREE.PlaneGeometry(mtnWidth, mtnLength, mtnCols, mtnRows));
  mtnGeo.rotateX(-Math.PI * 0.5);

  const posAttr = mtnGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cBase = new THREE.Color(0x57534e);
  const cMid = new THREE.Color(0x78716c);
  const cHigh = new THREE.Color(0x44403c);
  const cHighlight = new THREE.Color(0xa8a29e);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const localX = posAttr.getX(i); // -mtnWidth/2 .. +mtnWidth/2
    const localZ = posAttr.getZ(i);
    const dxFromRoad = localX + mtnWidth * 0.5; // 0 right at road edge -> mtnWidth deep into mountain
    const worldZ = localZ + roadMidZ;

    // Sheer craggy rocky mountain ridge beside the small road
    let y = -0.1;
    if (dxFromRoad > 0.6) {
      const slopeT = Math.min(1, (dxFromRoad - 0.6) / 48);
      const ridgeWave =
        Math.sin(worldZ * 0.045 + dxFromRoad * 0.08) * 3.8 +
        Math.cos(worldZ * 0.11 - dxFromRoad * 0.14) * 2.1 +
        Math.sin(worldZ * 0.24 + dxFromRoad * 0.31) * 0.95;
      const shoulderStep = Math.min(1, (dxFromRoad - 0.6) / 5.5);
      y = Math.max(0.02, shoulderStep * (4.5 + Math.pow(slopeT, 0.85) * 44 + ridgeWave));
    }
    posAttr.setY(i, y);

    // Rock strata coloration
    const strata = Math.sin(y * 0.45 + worldZ * 0.05) * 0.5 + 0.5;
    if (y < 5) {
      tmpColor.copy(cBase).lerp(cMid, strata * 0.5);
    } else if (y < 20) {
      tmpColor.copy(cMid).lerp(cHigh, strata * 0.65);
    } else {
      tmpColor.copy(cHigh).lerp(cHighlight, strata * 0.45);
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  mtnGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  mtnGeo.computeVertexNormals();

  const mtnMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.03,
      flatShading: true,
    })
  );
  const mountainMesh = new THREE.Mesh(mtnGeo, mtnMat);
  mountainMesh.position.set(DRAG_ROAD_HALF_WIDTH + mtnWidth * 0.5 - 0.25, 0, roadMidZ);
  mountainMesh.receiveShadow = true;
  mountainMesh.castShadow = true;
  root.add(mountainMesh);

  // Natural roadside rocks along the base of the mountain cliff (no trees/buildings!)
  const rockGeo = track(new THREE.DodecahedronGeometry(1.0, 0));
  const rockMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x67615a,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    })
  );
  for (let z = 24; z >= -256; z -= 14) {
    const seed = Math.abs(Math.sin(z * 12.9898) * 43758.5453) % 1;
    const rock = new THREE.Mesh(rockGeo, rockMat);
    const sx = 0.75 + seed * 1.15;
    const sy = 0.55 + seed * 0.95;
    const sz = 0.8 + ((seed * 7) % 1) * 1.1;
    rock.scale.set(sx, sy, sz);
    rock.position.set(DRAG_ROAD_HALF_WIDTH + 0.55 + seed * 0.5, sy * 0.35, z);
    rock.rotation.set(seed * 2, seed * 4, seed * 1.5);
    rock.receiveShadow = true;
    rock.castShadow = true;
    root.add(rock);
  }

  // 3. Coastal Riprap Rocks & Open Sea on the Left (x < -3.2)
  const shoreWidth = 4.6;
  const shoreGeo = track(new THREE.PlaneGeometry(shoreWidth, mtnLength, 4, 48));
  shoreGeo.rotateX(-Math.PI * 0.5);
  const shorePos = shoreGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < shorePos.count; i++) {
    const lx = shorePos.getX(i); // -shoreWidth/2 .. +shoreWidth/2
    const lz = shorePos.getZ(i);
    // Drop smoothly from road height (0) on right (+shoreWidth/2) into sea (-1.8) on left (-shoreWidth/2)
    const frac = (shoreWidth * 0.5 - lx) / shoreWidth; // 0 near road -> 1 toward sea
    const crag = Math.sin(lz * 0.35 + lx * 1.4) * 0.22;
    shorePos.setY(i, -frac * 2.1 + crag);
  }
  shoreGeo.computeVertexNormals();
  const shoreMesh = new THREE.Mesh(shoreGeo, rockMat);
  shoreMesh.position.set(-DRAG_ROAD_HALF_WIDTH - shoreWidth * 0.5 + 0.15, 0, roadMidZ);
  shoreMesh.receiveShadow = true;
  root.add(shoreMesh);

  // Riprap seawall boulders along left seaside shoulder
  for (let z = 22; z >= -252; z -= 16) {
    const seed = Math.abs(Math.sin(z * 7.31 + 1.9) * 19341.23) % 1;
    const boulder = new THREE.Mesh(rockGeo, rockMat);
    const s = 0.45 + seed * 0.55;
    boulder.scale.set(s * 1.2, s * 0.75, s * 1.3);
    boulder.position.set(-DRAG_ROAD_HALF_WIDTH - 0.55 - seed * 0.7, -0.25, z);
    boulder.rotation.set(seed * 3, seed * 5, 0);
    root.add(boulder);
  }

  // Open Sunlit Ocean Plane on the Left
  const seaWidth = 360;
  const seaSegX = quality === 'low' ? 18 : 30;
  const seaSegZ = quality === 'low' ? 32 : 52;
  const seaGeo = track(new THREE.PlaneGeometry(seaWidth, 420, seaSegX, seaSegZ));
  seaGeo.rotateX(-Math.PI * 0.5);
  const seaBasePos = new Float32Array((seaGeo.attributes.position as THREE.BufferAttribute).array);

  const seaMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0e7490,
      roughness: 0.18,
      metalness: 0.35,
    })
  );
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.position.set(-DRAG_ROAD_HALF_WIDTH - 1.8 - seaWidth * 0.5, -1.25, roadMidZ);
  root.add(seaMesh);

  // Subtle shoreline foam strip along the rocky water edge
  const foamMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.42,
    })
  );
  const foamStrip = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.15, mtnLength).rotateX(-Math.PI * 0.5)),
    foamMat
  );
  foamStrip.position.set(-DRAG_ROAD_HALF_WIDTH - 2.35, -1.19, roadMidZ);
  root.add(foamStrip);

  // 4. Starting-Line Bike-Holder Characters (behind both Lane 1 player and Lane 2 rival)
  const playerHolder = buildBikeHolderCharacter(0xf59e0b, 0x18181b, DRAG_PLAYER_LANE_X, 1.02);
  const opponentHolder = buildBikeHolderCharacter(0x0284c7, 0xf8fafc, DRAG_OPPONENT_LANE_X, 1.02);
  updateHolderPose(playerHolder, 0);
  updateHolderPose(opponentHolder, 0);
  root.add(playerHolder.root);
  root.add(opponentHolder.root);

  // 5. Opponent Fixie Bike + Rider in Lane 2
  const rivalGroup = new THREE.Group();
  rivalGroup.position.set(DRAG_OPPONENT_LANE_X, 0, 0);
  root.add(rivalGroup);

  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x050505,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );
  const rivalShadow = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.62, 16).rotateX(-Math.PI * 0.5)),
    shadowMat
  );
  rivalShadow.scale.set(0.45, 1, 1.35);
  rivalShadow.position.set(0, 0.008, 0);
  rivalGroup.add(rivalShadow);

  let currentRivalConfig: BikeConfig = {
    ...DEFAULT_FIXIE_STOCK_CONFIG,
    category: 'fixie',
    frameset: 'tsunami-snm100',
    tsunamiColorway: 'black',
    frameColor: '#18181b',
    accentColor: '#f59e0b',
    rider: {
      ...DEFAULT_FIXIE_STOCK_CONFIG.rider,
      jerseyId: 'keirin-njs-stripe',
      helmetColor: '#f8fafc',
    },
  };
  let rivalBike: BuiltTrackBike = buildTrackBike(currentRivalConfig, textures);
  rivalBike.framePivot.rotation.order = 'YXZ';
  let rivalRider: RiderRig = buildRiderRig(
    currentRivalConfig.accentColor,
    currentRivalConfig.rider
  );
  rivalBike.framePivot.add(rivalRider.root);
  rivalGroup.add(rivalBike.root);
  applySmoothShading(rivalGroup);

  const setRivalProfile = (profile: DragRivalProfile) => {
    const validJersey = JERSEY_DESIGNS.some((j) => j.id === profile.jerseyId)
      ? (profile.jerseyId as BikeConfig['rider']['jerseyId'])
      : 'keirin-njs-stripe';

    rivalBike.framePivot.remove(rivalRider.root);
    rivalGroup.remove(rivalBike.root);
    rivalBike.dispose();
    rivalRider.dispose();

    currentRivalConfig = {
      ...currentRivalConfig,
      frameColor: profile.frameColor || '#18181b',
      accentColor: profile.accentColor || '#f59e0b',
      rider: {
        ...currentRivalConfig.rider,
        jerseyId: validJersey,
        helmetColor: profile.helmetColor || '#f8fafc',
      },
    };
    rivalBike = buildTrackBike(currentRivalConfig, textures);
    rivalBike.framePivot.rotation.order = 'YXZ';
    rivalRider = buildRiderRig(currentRivalConfig.accentColor, currentRivalConfig.rider);
    rivalBike.framePivot.add(rivalRider.root);
    rivalGroup.add(rivalBike.root);
    applySmoothShading(rivalGroup);
  };

  const setEnvironment = (env: EnvironmentAtmosphere) => {
    roadMat.roughness = 0.84 - env.wetRoad01 * 0.5;
    roadMat.metalness = 0.04 + env.wetRoad01 * 0.25;
    seaMat.color.setHex(env.nightLights ? 0x082f49 : 0x0e7490);
    foamMat.opacity = env.nightLights ? 0.22 : 0.42;
  };

  const updateVisuals: SeasideDragWorldHandle['updateVisuals'] = ({
    elapsedSec,
    dt,
    opponentDistMeters,
    opponentSpeedMps,
    opponentCrankAngle,
    opponentSprintAmount,
    holderReleaseProgress,
  }) => {
    // Animate holder characters behind both bikes releasing as timer hits 0
    updateHolderPose(playerHolder, holderReleaseProgress);
    updateHolderPose(opponentHolder, holderReleaseProgress);

    // Subtle ocean wave undulation
    const seaAttr = seaGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < seaAttr.count; i++) {
      const bx = seaBasePos[i * 3];
      const bz = seaBasePos[i * 3 + 2];
      const wave =
        Math.sin(bx * 0.09 + elapsedSec * 1.45) * 0.16 +
        Math.cos(bz * 0.07 - elapsedSec * 1.15) * 0.12;
      seaAttr.setY(i, wave);
    }
    seaAttr.needsUpdate = true;

    // Position rival bike along -Z
    const rivalZ = -opponentDistMeters;
    rivalGroup.position.set(DRAG_OPPONENT_LANE_X, 0.014, rivalZ);
    const wheelSpin = opponentDistMeters / 0.34;
    const sway = opponentSpeedMps > 2 ? Math.sin(opponentCrankAngle) * 0.06 * opponentSprintAmount : 0;
    rivalBike.framePivot.rotation.set(0, 0, sway);
    rivalBike.updateDrivetrain(
      wheelSpin,
      wheelSpin,
      opponentCrankAngle,
      0,
      elapsedSec,
      undefined,
      undefined,
      false,
      {
        isPedaling: opponentSpeedMps > 0.25,
        isStationary: opponentSpeedMps <= 0.25,
        speedMps: opponentSpeedMps,
        dt,
      }
    );
    rivalRider.updatePose({
      leftPedal: rivalBike.leftPedalLocalPos,
      rightPedal: rivalBike.rightPedalLocalPos,
      leftGrip: rivalBike.leftGripLocalPos,
      rightGrip: rivalBike.rightGripLocalPos,
      saddlePos: rivalBike.saddleTopLocalPos,
      tuckAmount: opponentSprintAmount * 0.35,
      sprintAmount: opponentSprintAmount,
      skidAmount: 0,
      leanAngle: 0,
      bikeRockAngle: sway,
      isMtb: false,
      stopAmount: opponentSpeedMps < 0.25 ? 0 : 0,
      dt,
    });
  };

  return {
    root,
    updateVisuals,
    setRivalProfile,
    setEnvironment,
    dispose: () => {
      rivalBike.dispose();
      rivalRider.dispose();
      playerHolder.dispose();
      opponentHolder.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
