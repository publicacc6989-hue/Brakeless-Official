import * as THREE from 'three';
import { BIKE_GEO } from './bikeBuilder';
import { ProceduralTextures } from './textures';

export interface WorkshopScene {
  root: THREE.Group;
  standRearAxleY: number;
  updateStand: (standRearAxleY: number, rearAxleZ: number) => void;
  dispose: () => void;
}

function makeTube(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
  disposables: Array<{ dispose: () => void }>,
  radialSegs = 10
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, radialSegs, 1);
  disposables.push(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds the tubular steel rear-hub A-frame bike stand with rubberized axle-cup cradles
 * and knurled tension flanges.
 */
export function createRearHubBikeStand(
  disposables: Array<{ dispose: () => void }>,
  rearAxleZ = BIKE_GEO.rearAxleZ,
  standRearAxleY = BIKE_GEO.axleY + 0.028,
  baseY = 0.017
): THREE.Group {
  const standSteelMat = new THREE.MeshStandardMaterial({
    color: 0x17171a,
    roughness: 0.42,
    metalness: 0.68,
  });
  const standCupMat = new THREE.MeshStandardMaterial({
    color: 0x27272c,
    roughness: 0.56,
    metalness: 0.25,
  });
  disposables.push(standSteelMat, standCupMat);

  const standGroup = new THREE.Group();
  const baseHalfW = 0.215;
  const frontFootZ = rearAxleZ - 0.225;
  const rearFootZ = rearAxleZ + 0.245;
  const tubeR = 0.0105;

  const baseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-baseHalfW, baseY, frontFootZ),
    new THREE.Vector3(-baseHalfW, baseY, rearFootZ - 0.04),
    new THREE.Vector3(-baseHalfW + 0.04, baseY, rearFootZ),
    new THREE.Vector3(baseHalfW - 0.04, baseY, rearFootZ),
    new THREE.Vector3(baseHalfW, baseY, rearFootZ - 0.04),
    new THREE.Vector3(baseHalfW, baseY, frontFootZ),
  ]);
  const baseGeo = new THREE.TubeGeometry(baseCurve, 28, tubeR, 10, false);
  disposables.push(baseGeo);
  const baseMesh = new THREE.Mesh(baseGeo, standSteelMat);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  standGroup.add(baseMesh);

  const cupPts = [
    new THREE.Vector2(0.014, -0.024),
    new THREE.Vector2(0.017, -0.022),
    new THREE.Vector2(0.017, 0.008),
    new THREE.Vector2(0.021, 0.012),
    new THREE.Vector2(0.026, 0.014),
    new THREE.Vector2(0.026, 0.026),
    new THREE.Vector2(0.018, 0.029),
    new THREE.Vector2(0.001, 0.029),
  ];
  const cupGeo = new THREE.LatheGeometry(cupPts, 16);
  cupGeo.rotateZ(Math.PI / 2);
  disposables.push(cupGeo);

  for (const side of [-1, 1]) {
    const topPos = new THREE.Vector3(side * 0.092, standRearAxleY, rearAxleZ);
    const frontFoot = new THREE.Vector3(side * baseHalfW, baseY, frontFootZ + 0.01);
    const rearFoot = new THREE.Vector3(side * baseHalfW, baseY, rearFootZ - 0.02);

    standGroup.add(
      makeTube(frontFoot, topPos, tubeR * 0.92, standSteelMat, disposables, 10),
      makeTube(rearFoot, topPos, tubeR * 0.92, standSteelMat, disposables, 10)
    );

    const cup = new THREE.Mesh(cupGeo, standCupMat);
    cup.position.set(side * 0.088, standRearAxleY, rearAxleZ);
    if (side < 0) cup.rotation.y = Math.PI;
    cup.castShadow = true;
    standGroup.add(cup);
  }

  return standGroup;
}

/**
 * Builds the clean bicycle workshop environment and the tubular steel rear-hub A-frame stand
 * (matching the black rear-axle stand reference so customization is crisp and rider-free).
 */
export function buildWorkshopScene(
  textures: ProceduralTextures,
  customStandRearAxleY?: number,
  customRearAxleZ?: number
): WorkshopScene {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  root.visible = false;

  const standRearAxleY = customStandRearAxleY ?? (BIKE_GEO.axleY + 0.028); // Rear wheel lifted ~2.8cm off workshop mat
  const rearAxleZ = customRearAxleZ ?? BIKE_GEO.rearAxleZ;

  // Materials
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.workshopFloorMap,
    roughness: 0.72,
    metalness: 0.08,
  });
  const matRubberMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.9,
    metalness: 0.04,
  });
  const matBorderMat = new THREE.MeshStandardMaterial({
    color: 0x3f3f46,
    roughness: 0.65,
    metalness: 0.15,
  });
  const wallUpperMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.86,
    metalness: 0.04,
    side: THREE.BackSide,
  });
  const wallDadoMat = new THREE.MeshStandardMaterial({
    color: 0x27272a,
    roughness: 0.78,
    metalness: 0.12,
  });
  const standSteelMat = new THREE.MeshStandardMaterial({
    color: 0x17171a,
    roughness: 0.42,
    metalness: 0.68,
  });
  const standCupMat = new THREE.MeshStandardMaterial({
    color: 0x27272c,
    roughness: 0.56,
    metalness: 0.25,
  });
  const woodBenchMat = new THREE.MeshStandardMaterial({
    color: 0x8c6239,
    roughness: 0.74,
    metalness: 0.05,
  });
  const benchFrameMat = new THREE.MeshStandardMaterial({
    color: 0x27272a,
    roughness: 0.48,
    metalness: 0.72,
  });
  const pegboardMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.8,
    metalness: 0.15,
  });
  const chromeToolMat = new THREE.MeshStandardMaterial({
    color: 0xd6d3d1,
    roughness: 0.22,
    metalness: 0.92,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf8fafc,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
  });
  disposables.push(
    floorMat,
    matRubberMat,
    matBorderMat,
    wallUpperMat,
    wallDadoMat,
    standSteelMat,
    standCupMat,
    woodBenchMat,
    benchFrameMat,
    pegboardMat,
    chromeToolMat,
    ledMat,
    shadowMat
  );

  // 1. Concrete Workshop Floor
  const floorGeo = new THREE.PlaneGeometry(14, 14);
  floorGeo.rotateX(-Math.PI / 2);
  disposables.push(floorGeo);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  // Enclosed studio workshop shell (never shows outdoor void at any orbit angle)
  const shellGeo = new THREE.BoxGeometry(14, 5.4, 14);
  disposables.push(shellGeo);
  const shellMesh = new THREE.Mesh(shellGeo, wallUpperMat);
  shellMesh.position.y = 2.7;
  root.add(shellMesh);

  // Lower dark architectural dado wall trim around perimeter
  const dadoGeoLong = new THREE.BoxGeometry(13.9, 1.15, 0.08);
  const dadoGeoSide = new THREE.BoxGeometry(0.08, 1.15, 13.9);
  disposables.push(dadoGeoLong, dadoGeoSide);
  const dadoN = new THREE.Mesh(dadoGeoLong, wallDadoMat);
  dadoN.position.set(0, 0.575, -6.95);
  const dadoS = new THREE.Mesh(dadoGeoLong, wallDadoMat);
  dadoS.position.set(0, 0.575, 6.95);
  const dadoW = new THREE.Mesh(dadoGeoSide, wallDadoMat);
  dadoW.position.set(-6.95, 0.575, 0);
  const dadoE = new THREE.Mesh(dadoGeoSide, wallDadoMat);
  dadoE.position.set(6.95, 0.575, 0);
  root.add(dadoN, dadoS, dadoW, dadoE);

  // 2. Rubber Bike Work Mat centered beneath the bike
  const workMatGeo = new THREE.BoxGeometry(1.05, 0.008, 2.25);
  const workMatTrimGeo = new THREE.BoxGeometry(1.09, 0.005, 2.29);
  disposables.push(workMatGeo, workMatTrimGeo);
  const workMatTrim = new THREE.Mesh(workMatTrimGeo, matBorderMat);
  workMatTrim.position.set(0, 0.0025, -0.05);
  workMatTrim.receiveShadow = true;
  const workMat = new THREE.Mesh(workMatGeo, matRubberMat);
  workMat.position.set(0, 0.005, -0.05);
  workMat.receiveShadow = true;
  root.add(workMatTrim, workMat);

  // Contact shadows under front wheel & rear stand
  const fShadowGeo = new THREE.PlaneGeometry(0.42, 0.72);
  fShadowGeo.rotateX(-Math.PI / 2);
  const rShadowGeo = new THREE.PlaneGeometry(0.68, 0.84);
  rShadowGeo.rotateX(-Math.PI / 2);
  disposables.push(fShadowGeo, rShadowGeo);
  const fShadow = new THREE.Mesh(fShadowGeo, shadowMat);
  fShadow.position.set(0, 0.011, BIKE_GEO.frontAxleZ);
  const rShadow = new THREE.Mesh(rShadowGeo, shadowMat);
  rShadow.position.set(0, 0.011, BIKE_GEO.rearAxleZ);
  root.add(fShadow, rShadow);

  // 3. Tubular Steel Rear-Hub A-Frame Bike Stand (matches reference photo)
  let currentStandY = standRearAxleY;
  let currentStandZ = rearAxleZ;
  let standDisposables: Array<{ dispose: () => void }> = [];
  let standGroup = createRearHubBikeStand(standDisposables, currentStandZ, currentStandY);
  root.add(standGroup);

  // 4. Clean Mechanic Workbench, Pegboard & Floor Pump along Back Wall (z = -3.8)
  const benchZ = -3.65;
  const benchTopGeo = new THREE.BoxGeometry(2.5, 0.06, 0.72);
  const benchLegGeo = new THREE.BoxGeometry(0.06, 0.86, 0.06);
  const pegGeo = new THREE.BoxGeometry(2.3, 0.95, 0.03);
  disposables.push(benchTopGeo, benchLegGeo, pegGeo);

  const benchTop = new THREE.Mesh(benchTopGeo, woodBenchMat);
  benchTop.position.set(0, 0.88, benchZ);
  benchTop.castShadow = true;
  benchTop.receiveShadow = true;
  root.add(benchTop);

  for (const lx of [-1.18, 1.18]) {
    for (const lz of [-0.3, 0.3]) {
      const leg = new THREE.Mesh(benchLegGeo, benchFrameMat);
      leg.position.set(lx, 0.43, benchZ + lz);
      leg.castShadow = true;
      root.add(leg);
    }
  }

  const pegboard = new THREE.Mesh(pegGeo, pegboardMat);
  pegboard.position.set(0, 1.56, benchZ - 0.33);
  root.add(pegboard);

  // Hanging wrenches on pegboard
  const wrenchGeo = new THREE.BoxGeometry(0.025, 0.24, 0.012);
  disposables.push(wrenchGeo);
  for (let i = 0; i < 6; i++) {
    const w = new THREE.Mesh(wrenchGeo, chromeToolMat);
    w.position.set(-0.75 + i * 0.14, 1.62 - (i % 2) * 0.05, benchZ - 0.3);
    root.add(w);
  }

  // Spare 700c wheel hung cleanly on back-right pegboard hook
  const spareRimGeo = new THREE.TorusGeometry(0.31, 0.018, 8, 32);
  disposables.push(spareRimGeo);
  const spareRim = new THREE.Mesh(spareRimGeo, standSteelMat);
  spareRim.position.set(0.62, 1.56, benchZ - 0.28);
  root.add(spareRim);

  // Floor track pump resting beside the workbench
  const pumpBaseGeo = new THREE.BoxGeometry(0.22, 0.025, 0.14);
  const pumpCylGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.62, 10);
  const pumpHandleGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.24, 8);
  pumpHandleGeo.rotateZ(Math.PI / 2);
  disposables.push(pumpBaseGeo, pumpCylGeo, pumpHandleGeo);
  const pumpBase = new THREE.Mesh(pumpBaseGeo, benchFrameMat);
  pumpBase.position.set(1.58, 0.0125, benchZ + 0.22);
  const pumpCyl = new THREE.Mesh(pumpCylGeo, chromeToolMat);
  pumpCyl.position.set(1.58, 0.32, benchZ + 0.22);
  const pumpHandle = new THREE.Mesh(pumpHandleGeo, standSteelMat);
  pumpHandle.position.set(1.58, 0.64, benchZ + 0.22);
  root.add(pumpBase, pumpCyl, pumpHandle);

  // 5. Overhead Linear LED Studio Shop Softbox Fixtures
  const lightBoxGeo = new THREE.BoxGeometry(2.6, 0.05, 0.24);
  disposables.push(lightBoxGeo);
  for (const lz of [-1.2, 1.2]) {
    const lb = new THREE.Mesh(lightBoxGeo, ledMat);
    lb.position.set(0, 4.15, lz);
    root.add(lb);
  }

  return {
    root,
    standRearAxleY,
    updateStand: (nextStandY: number, nextStandZ: number) => {
      if (
        Math.abs(nextStandY - currentStandY) < 0.0002 &&
        Math.abs(nextStandZ - currentStandZ) < 0.0002
      ) {
        return;
      }
      currentStandY = nextStandY;
      currentStandZ = nextStandZ;
      root.remove(standGroup);
      for (const d of standDisposables) d.dispose();
      standDisposables = [];
      standGroup = createRearHubBikeStand(standDisposables, currentStandZ, currentStandY);
      root.add(standGroup);
    },
    dispose: () => {
      for (const d of standDisposables) d.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
