import * as THREE from 'three';
import { PhVehicleCategory } from './philippinesMath';
import { ProceduralTextures } from './textures';
import {
  buildGlbTrafficCarWithLod,
  loadTrafficCarGlbTemplates,
} from './trafficCarGlbBank';

export type PhVehicleArchetype =
  | 'ph-tricycle'
  | 'ph-sedan'
  | 'ph-taxi'
  | 'ph-uv-van'
  | 'ph-suv'
  | 'ph-jeepney'
  | 'ph-elf-truck'
  | 'ph-wing-van';

export interface BuiltPhVehicle {
  group: THREE.Group;
  lod0: THREE.Group;
  lod1: THREE.Group;
  lod2: THREE.Object3D;
  shadow: THREE.Mesh;
  wheels: THREE.Object3D[];
  category: PhVehicleCategory;
  archetype: PhVehicleArchetype;
  halfWidth: number;
  halfLength: number;
  height: number;
}

export interface BuiltNpcCyclist {
  group: THREE.Group;
  lod0: THREE.Group;
  lod1: THREE.Group;
  lod2: THREE.Object3D;
  frontWheel: THREE.Object3D;
  rearWheel: THREE.Object3D;
  crankGroup: THREE.Object3D;
  leftThigh: THREE.Object3D;
  rightThigh: THREE.Object3D;
  kind: 'mtb' | 'fixie';
  wheelRadius: number;
}

export interface BuiltRaceMotorcycle {
  group: THREE.Group;
  lod0: THREE.Group;
  lod1: THREE.Group;
  lod2: THREE.Object3D;
  shadow: THREE.Mesh;
  wheels: THREE.Object3D[];
  strobeMat: THREE.MeshBasicMaterial;
}

function createTricycleFrontApronTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Stainless / silver base
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 256, 256);

  // Yellow & slate vertical warning stripes (matches reference photo)
  ctx.fillStyle = '#facc15';
  ctx.fillRect(28, 74, 200, 152);
  ctx.fillStyle = '#64748b';
  for (let x = 44; x < 220; x += 48) {
    ctx.fillRect(x, 74, 18, 152);
  }

  // Top metallic trim bar
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 256, 24);

  // Red-bordered Philippine plate "014"
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(46, 86, 118, 44);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 6;
  ctx.strokeRect(48, 88, 114, 40);
  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('014', 105, 109);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTricycleFairingTexture(paintHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = paintHex;
  ctx.fillRect(0, 0, 256, 256);

  // Silver accent lower band + subtle wave decal (reference photo dolphin/ribbon nod)
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 172, 256, 84);
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.arc(105, 212, 28, Math.PI, Math.PI * 1.9);
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#1d4ed8';
  ctx.stroke();

  // Yellow ribbon accent
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(192, 184);
  ctx.lineTo(174, 232);
  ctx.moveTo(174, 184);
  ctx.lineTo(194, 232);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createJeepneyBodyTexture(primaryHex: string, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Stainless steel upper / primary lower
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 128, 512, 128);

  // Classic diagonal racing / jeepney art stripes
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 114, 512, 20);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 138, 512, 10);

  // Side passenger window cutouts
  ctx.fillStyle = '#0f172a';
  for (let x = 28; x < 480; x += 92) {
    ctx.fillRect(x, 34, 70, 58);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PhVehicleAssetBank {
  private disposables: Array<{ dispose: () => void }> = [];

  // Shared materials
  private tireMat: THREE.MeshStandardMaterial;
  private rimMat: THREE.MeshStandardMaterial;
  private chromeMat: THREE.MeshStandardMaterial;
  private darkTrimMat: THREE.MeshStandardMaterial;
  private glassMat: THREE.MeshStandardMaterial;
  private headLightMat: THREE.MeshStandardMaterial;
  private tailLightMat: THREE.MeshStandardMaterial;
  private yellowLampMat: THREE.MeshStandardMaterial;
  private redTankMat: THREE.MeshStandardMaterial;
  private driverShirtMat: THREE.MeshStandardMaterial;
  private driverPantsMat: THREE.MeshStandardMaterial;
  private skinMat: THREE.MeshStandardMaterial;
  private shadowMat: THREE.MeshBasicMaterial;
  private tricApronMat: THREE.MeshStandardMaterial;
  private tricFairingMat: THREE.MeshStandardMaterial;
  private jeepBodyMat: THREE.MeshStandardMaterial;
  private wingBoxMat: THREE.MeshStandardMaterial;
  private elfBedMat: THREE.MeshStandardMaterial;

  // Shared basic geometries
  private wheelTireCarGeo: THREE.CylinderGeometry;
  private wheelCapCarGeo: THREE.CylinderGeometry;
  private wheelTireMotoGeo: THREE.CylinderGeometry;
  private wheelHubMotoGeo: THREE.CylinderGeometry;
  private shadowPlaneGeo: THREE.PlaneGeometry;
  private unitBoxGeo: THREE.BoxGeometry;

  // Shared NPC cyclist geometries
  private npcWheel700Geo: THREE.TorusGeometry;
  private npcWheelMtbGeo: THREE.TorusGeometry;
  private npcDeepRimGeo: THREE.TorusGeometry;
  private npcHubGeo: THREE.CylinderGeometry;
  private npcTubeGeo: THREE.CylinderGeometry;
  private npcTorsoGeo: THREE.CapsuleGeometry;
  private npcHeadGeo: THREE.SphereGeometry;
  private npcLimbGeo: THREE.CylinderGeometry;
  private contactShadowMap: THREE.Texture;
  private carVariantCounter = 0;

  constructor(textures: ProceduralTextures) {
    this.contactShadowMap = textures.contactShadowMap;
    void loadTrafficCarGlbTemplates();
    this.tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88, metalness: 0.06 });
    this.rimMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.25, metalness: 0.85 });
    this.chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.94 });
    this.darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.78, metalness: 0.12 });
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.82 });
    this.headLightMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfef08a,
      emissiveIntensity: 1.6,
    });
    this.tailLightMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xef4444,
      emissiveIntensity: 1.7,
    });
    this.yellowLampMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    this.redTankMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25, metalness: 0.65 });
    this.driverShirtMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.85 });
    this.driverPantsMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.88 });
    this.skinMat = new THREE.MeshStandardMaterial({ color: 0xc68642, roughness: 0.75 });
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    });

    const apronTex = createTricycleFrontApronTexture();
    const fairingTex = createTricycleFairingTexture('#93c5fd');
    const jeepTex = createJeepneyBodyTexture('#dc2626', '#2563eb');
    this.tricApronMat = new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.38, metalness: 0.42 });
    this.tricFairingMat = new THREE.MeshStandardMaterial({ map: fairingTex, roughness: 0.32, metalness: 0.48 });
    this.jeepBodyMat = new THREE.MeshStandardMaterial({ map: jeepTex, roughness: 0.32, metalness: 0.52 });
    this.wingBoxMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.25 });
    this.elfBedMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65, metalness: 0.28 });

    this.wheelTireCarGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 12);
    this.wheelTireCarGeo.rotateZ(Math.PI / 2);
    this.wheelCapCarGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.23, 10);
    this.wheelCapCarGeo.rotateZ(Math.PI / 2);

    this.wheelTireMotoGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.11, 12);
    this.wheelTireMotoGeo.rotateZ(Math.PI / 2);
    this.wheelHubMotoGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.12, 10);
    this.wheelHubMotoGeo.rotateZ(Math.PI / 2);

    this.shadowPlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.shadowPlaneGeo.rotateX(-Math.PI / 2);
    this.unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);

    // NPC shared geometries
    this.npcWheel700Geo = new THREE.TorusGeometry(0.32, 0.022, 6, 16);
    this.npcWheel700Geo.rotateY(Math.PI / 2);
    this.npcWheelMtbGeo = new THREE.TorusGeometry(0.34, 0.036, 6, 16);
    this.npcWheelMtbGeo.rotateY(Math.PI / 2);
    this.npcDeepRimGeo = new THREE.TorusGeometry(0.285, 0.024, 6, 14);
    this.npcDeepRimGeo.rotateY(Math.PI / 2);
    this.npcHubGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.09, 6);
    this.npcHubGeo.rotateZ(Math.PI / 2);
    this.npcTubeGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 6);
    this.npcTorsoGeo = new THREE.CapsuleGeometry(0.13, 0.34, 4, 8);
    this.npcHeadGeo = new THREE.SphereGeometry(0.105, 8, 8);
    this.npcLimbGeo = new THREE.CylinderGeometry(0.042, 0.034, 0.42, 6);

    this.disposables.push(
      this.tireMat,
      this.rimMat,
      this.chromeMat,
      this.darkTrimMat,
      this.glassMat,
      this.headLightMat,
      this.tailLightMat,
      this.yellowLampMat,
      this.redTankMat,
      this.driverShirtMat,
      this.driverPantsMat,
      this.skinMat,
      this.shadowMat,
      apronTex,
      fairingTex,
      jeepTex,
      this.tricApronMat,
      this.tricFairingMat,
      this.jeepBodyMat,
      this.wingBoxMat,
      this.elfBedMat,
      this.wheelTireCarGeo,
      this.wheelCapCarGeo,
      this.wheelTireMotoGeo,
      this.wheelHubMotoGeo,
      this.shadowPlaneGeo,
      this.unitBoxGeo,
      this.npcWheel700Geo,
      this.npcWheelMtbGeo,
      this.npcDeepRimGeo,
      this.npcHubGeo,
      this.npcTubeGeo,
      this.npcTorsoGeo,
      this.npcHeadGeo,
      this.npcLimbGeo
    );
  }

  private addShadow(group: THREE.Group, w: number, len: number): THREE.Mesh {
    const m = new THREE.Mesh(this.shadowPlaneGeo, this.shadowMat);
    m.scale.set(w * 1.25, 1, len * 1.12);
    m.position.y = 0.028;
    group.add(m);
    return m;
  }

  private makeCarWheel(x: number, y: number, z: number, scale = 1): THREE.Mesh {
    const w = new THREE.Mesh(this.wheelTireCarGeo, this.tireMat);
    w.scale.setScalar(scale);
    w.position.set(x, y, z);
    const cap = new THREE.Mesh(this.wheelCapCarGeo, this.rimMat);
    w.add(cap);
    return w;
  }

  private makeMotoWheel(x: number, y: number, z: number): THREE.Mesh {
    const w = new THREE.Mesh(this.wheelTireMotoGeo, this.tireMat);
    w.position.set(x, y, z);
    const hub = new THREE.Mesh(this.wheelHubMotoGeo, this.chromeMat);
    w.add(hub);
    return w;
  }

  public buildTricycle(canopyHex = 0x60a5fa): BuiltPhVehicle {
    const group = new THREE.Group();
    const lod0 = new THREE.Group();
    const lod1 = new THREE.Group();
    lod1.visible = false;
    group.add(lod0, lod1);

    const wheels: THREE.Object3D[] = [];
    const canopyMat = new THREE.MeshStandardMaterial({
      color: canopyHex,
      roughness: 0.34,
      metalness: 0.45,
    });
    this.disposables.push(canopyMat);

    // Total width ~1.62m (halfW 0.81), length ~2.15m (halfL 1.08), height ~1.72m
    const shadow = this.addShadow(group, 1.65, 2.15);

    // --- 1. Motorcycle (left/road-center side x = -0.34, facing -Z) ---
    const motoX = -0.34;
    const fw = this.makeMotoWheel(motoX, 0.28, -0.68);
    const rw = this.makeMotoWheel(motoX, 0.28, 0.56);
    lod0.add(fw, rw);
    wheels.push(fw, rw);

    // Front telescopic fork + silver front fender
    const forkGeo = new THREE.BoxGeometry(0.16, 0.62, 0.07);
    const fenderGeo = new THREE.BoxGeometry(0.14, 0.07, 0.34);
    const tankGeo = new THREE.BoxGeometry(0.24, 0.2, 0.46);
    const engGeo = new THREE.BoxGeometry(0.24, 0.26, 0.34);
    const exhaustGeo = new THREE.CylinderGeometry(0.032, 0.04, 0.86, 8);
    exhaustGeo.rotateX(Math.PI / 2);
    const motoHeadlightGeo = new THREE.BoxGeometry(0.2, 0.13, 0.08);
    const barGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.56, 6);
    barGeo.rotateZ(Math.PI / 2);
    this.disposables.push(forkGeo, fenderGeo, tankGeo, engGeo, exhaustGeo, motoHeadlightGeo, barGeo);

    const fork = new THREE.Mesh(forkGeo, this.chromeMat);
    fork.position.set(motoX, 0.62, -0.58);
    fork.rotation.x = 0.22;
    const fender = new THREE.Mesh(fenderGeo, this.chromeMat);
    fender.position.set(motoX, 0.52, -0.7);
    const tank = new THREE.Mesh(tankGeo, this.redTankMat);
    tank.position.set(motoX, 0.78, -0.22);
    const engine = new THREE.Mesh(engGeo, this.chromeMat);
    engine.position.set(motoX, 0.48, -0.05);
    const exhaust = new THREE.Mesh(exhaustGeo, this.chromeMat);
    exhaust.position.set(motoX - 0.15, 0.31, 0.36);
    const headLight = new THREE.Mesh(motoHeadlightGeo, this.headLightMat);
    headLight.position.set(motoX, 0.86, -0.68);
    const hbar = new THREE.Mesh(barGeo, this.chromeMat);
    hbar.position.set(motoX, 0.96, -0.45);
    lod0.add(fork, fender, tank, engine, exhaust, headLight, hbar);

    // Motorcycle Driver (blue long-sleeve shirt, beige pants, cap)
    const riderLegsGeo = new THREE.BoxGeometry(0.28, 0.36, 0.26);
    const riderTorsoGeo = new THREE.BoxGeometry(0.32, 0.44, 0.24);
    const riderHeadGeo = new THREE.SphereGeometry(0.11, 8, 8);
    const capBrimGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.05, 8);
    this.disposables.push(riderLegsGeo, riderTorsoGeo, riderHeadGeo, capBrimGeo);

    const rLegs = new THREE.Mesh(riderLegsGeo, this.driverPantsMat);
    rLegs.position.set(motoX, 0.58, 0.08);
    const rTorso = new THREE.Mesh(riderTorsoGeo, this.driverShirtMat);
    rTorso.position.set(motoX, 0.98, 0.06);
    rTorso.rotation.x = 0.14;
    const rHead = new THREE.Mesh(riderHeadGeo, this.skinMat);
    rHead.position.set(motoX, 1.32, -0.02);
    const rCap = new THREE.Mesh(capBrimGeo, this.driverPantsMat);
    rCap.position.set(motoX, 1.4, -0.04);
    lod0.add(rLegs, rTorso, rHead, rCap);

    // Driver overhead canopy & curved front windshield fairing (matches reference photo)
    const driverRoofGeo = new THREE.BoxGeometry(0.68, 0.06, 1.35);
    const driverFairingLowerGeo = new THREE.BoxGeometry(0.54, 0.38, 0.05);
    const driverWindshieldGeo = new THREE.BoxGeometry(0.46, 0.32, 0.04);
    const fairingPostGeo = new THREE.BoxGeometry(0.05, 0.34, 0.05);
    this.disposables.push(driverRoofGeo, driverFairingLowerGeo, driverWindshieldGeo, fairingPostGeo);

    const driverRoof = new THREE.Mesh(driverRoofGeo, canopyMat);
    driverRoof.position.set(motoX + 0.04, 1.66, -0.04);
    const dFairing = new THREE.Mesh(driverFairingLowerGeo, this.tricFairingMat);
    dFairing.position.set(motoX, 1.12, -0.62);
    dFairing.rotation.x = -0.14;
    const dWind = new THREE.Mesh(driverWindshieldGeo, this.glassMat);
    dWind.position.set(motoX, 1.44, -0.58);
    dWind.rotation.x = -0.12;
    const dPostL = new THREE.Mesh(fairingPostGeo, canopyMat);
    dPostL.position.set(motoX - 0.24, 1.44, -0.58);
    const dPostR = new THREE.Mesh(fairingPostGeo, canopyMat);
    dPostR.position.set(motoX + 0.24, 1.44, -0.58);
    lod0.add(driverRoof, dFairing, dWind, dPostL, dPostR);

    // --- 2. Sidecar Cab (+X = +0.40, outer 3rd wheel at +X = +0.80) ---
    const cabX = 0.36;
    const sw = this.makeMotoWheel(0.78, 0.28, 0.32);
    lod0.add(sw);
    wheels.push(sw);

    const cabBaseGeo = new THREE.BoxGeometry(0.68, 0.44, 1.38);
    const cabApronGeo = new THREE.BoxGeometry(0.62, 0.56, 0.08);
    const cabGlassGeo = new THREE.BoxGeometry(0.56, 0.42, 0.05);
    const cabRoofGeo = new THREE.BoxGeometry(0.72, 0.08, 1.26);
    const bullbarGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.68, 6);
    bullbarGeo.rotateZ(Math.PI / 2);
    const sideFenderGeo = new THREE.BoxGeometry(0.16, 0.22, 0.62);
    const markerLampGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.08, 10);
    markerLampGeo.rotateX(Math.PI / 2);
    const antennaGeo = new THREE.CylinderGeometry(0.005, 0.008, 0.45, 4);
    const auxSpotGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8);
    auxSpotGeo.rotateX(Math.PI / 2);
    this.disposables.push(
      cabBaseGeo,
      cabApronGeo,
      cabGlassGeo,
      cabRoofGeo,
      bullbarGeo,
      sideFenderGeo,
      markerLampGeo,
      antennaGeo,
      auxSpotGeo
    );

    const cabBase = new THREE.Mesh(cabBaseGeo, canopyMat);
    cabBase.position.set(cabX, 0.48, 0.04);
    const cabApron = new THREE.Mesh(cabApronGeo, this.tricApronMat);
    cabApron.position.set(cabX, 0.58, -0.66);
    cabApron.rotation.x = 0.14;
    const cabGlass = new THREE.Mesh(cabGlassGeo, this.glassMat);
    cabGlass.position.set(cabX, 1.06, -0.56);
    cabGlass.rotation.x = 0.18;
    const cabRoof = new THREE.Mesh(cabRoofGeo, canopyMat);
    cabRoof.position.set(cabX, 1.48, 0.02);

    const bar1 = new THREE.Mesh(bullbarGeo, this.chromeMat);
    bar1.position.set(cabX, 0.34, -0.74);
    const bar2 = new THREE.Mesh(bullbarGeo, this.chromeMat);
    bar2.position.set(cabX, 0.46, -0.73);

    const sFender = new THREE.Mesh(sideFenderGeo, this.tireMat);
    sFender.position.set(0.78, 0.54, 0.32);
    const markerLamp = new THREE.Mesh(markerLampGeo, this.yellowLampMat);
    markerLamp.position.set(cabX + 0.28, 1.54, -0.58);
    const auxSpot = new THREE.Mesh(auxSpotGeo, this.chromeMat);
    auxSpot.position.set(cabX - 0.34, 0.78, -0.62);
    const ant1 = new THREE.Mesh(antennaGeo, this.chromeMat);
    ant1.position.set(cabX + 0.18, 1.72, -0.35);
    ant1.rotation.z = -0.1;

    const tailGeo = new THREE.BoxGeometry(0.18, 0.09, 0.04);
    this.disposables.push(tailGeo);
    const sTail = new THREE.Mesh(tailGeo, this.tailLightMat);
    sTail.position.set(cabX + 0.14, 0.62, 0.74);
    const mTail = new THREE.Mesh(tailGeo, this.tailLightMat);
    mTail.position.set(motoX, 0.62, 0.76);

    lod0.add(
      cabBase,
      cabApron,
      cabGlass,
      cabRoof,
      bar1,
      bar2,
      sFender,
      markerLamp,
      auxSpot,
      ant1,
      sTail,
      mTail
    );

    // LOD1 (3-mesh proxy: sidecar cab, canopy roof, motorcycle body+driver)
    const lod1Cab = new THREE.Mesh(this.unitBoxGeo, canopyMat);
    lod1Cab.scale.set(0.74, 1.05, 1.42);
    lod1Cab.position.set(cabX, 0.85, 0.02);
    const lod1Moto = new THREE.Mesh(this.unitBoxGeo, this.driverShirtMat);
    lod1Moto.scale.set(0.55, 1.15, 1.45);
    lod1Moto.position.set(motoX, 0.88, -0.04);
    const lod1Roof = new THREE.Mesh(this.unitBoxGeo, this.chromeMat);
    lod1Roof.scale.set(1.42, 0.14, 1.38);
    lod1Roof.position.set(0.02, 1.58, -0.02);
    lod1.add(lod1Cab, lod1Moto, lod1Roof);

    // LOD2 (1-mesh silhouette impostor)
    const lod2 = new THREE.Mesh(this.unitBoxGeo, canopyMat);
    lod2.scale.set(1.48, 1.38, 1.85);
    lod2.position.set(0.02, 0.88, 0);
    lod2.visible = false;
    group.add(lod2);

    return {
      group,
      lod0,
      lod1,
      lod2,
      shadow,
      wheels,
      category: 'tricycle',
      archetype: 'ph-tricycle',
      halfWidth: 0.84,
      halfLength: 1.08,
      height: 1.75,
    };
  }

  public buildCar(archetype: 'ph-sedan' | 'ph-taxi' | 'ph-uv-van' | 'ph-suv', paintHex: number): BuiltPhVehicle {
    const variantIdx = this.carVariantCounter++;
    const result: BuiltPhVehicle = {
      group: new THREE.Group(),
      lod0: new THREE.Group(),
      lod1: new THREE.Group(),
      lod2: new THREE.Group(),
      shadow: new THREE.Mesh(),
      wheels: [],
      category: 'car',
      archetype,
      halfWidth: 0.9,
      halfLength: 2.2,
      height: 1.55,
    };

    const glbCar = buildGlbTrafficCarWithLod({
      category: archetype,
      variantIndex: variantIdx,
      fallbackColorHex: paintHex,
      contactShadowMap: this.contactShadowMap,
      onBoundsUpdated: (dims) => {
        result.halfWidth = dims.halfWidth;
        result.halfLength = dims.halfLength;
        result.height = dims.height;
      },
    });
    this.disposables.push(glbCar);

    result.group = glbCar.group;
    result.lod0 = glbCar.lod0;
    result.lod1 = glbCar.lod1;
    result.lod2 = glbCar.lod2;
    result.shadow = glbCar.shadow;
    result.wheels = glbCar.wheels;
    result.halfWidth = glbCar.halfWidth;
    result.halfLength = glbCar.halfLength;
    result.height = glbCar.height;
    return result;
  }

  public buildTruck(archetype: 'ph-jeepney' | 'ph-elf-truck' | 'ph-wing-van'): BuiltPhVehicle {
    const group = new THREE.Group();
    const lod0 = new THREE.Group();
    const lod1 = new THREE.Group();
    lod1.visible = false;
    group.add(lod0, lod1);

    const wheels: THREE.Object3D[] = [];

    if (archetype === 'ph-jeepney') {
      const w = 1.88;
      const len = 5.4;
      const shadow = this.addShadow(group, w, len);

      const bodyGeo = new THREE.BoxGeometry(w, 1.38, 3.8);
      const hoodGeo = new THREE.BoxGeometry(1.42, 0.72, 1.45);
      const windGeo = new THREE.BoxGeometry(1.52, 0.44, 0.08);
      const roofGeo = new THREE.BoxGeometry(w * 0.94, 0.08, 4.1);
      const rackGeo = new THREE.BoxGeometry(w * 0.82, 0.14, 3.2);
      const grilleGeo = new THREE.BoxGeometry(1.36, 0.38, 0.06);
      const hlGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.08, 10);
      hlGeo.rotateX(Math.PI / 2);
      const bumperGeo = new THREE.BoxGeometry(w + 0.06, 0.18, 0.18);
      const signGeo = new THREE.BoxGeometry(0.86, 0.18, 0.05);
      this.disposables.push(
        bodyGeo,
        hoodGeo,
        windGeo,
        roofGeo,
        rackGeo,
        grilleGeo,
        hlGeo,
        bumperGeo,
        signGeo
      );

      const cabin = new THREE.Mesh(bodyGeo, this.jeepBodyMat);
      cabin.position.set(0, 1.05, 0.78);
      const hood = new THREE.Mesh(hoodGeo, this.chromeMat);
      hood.position.set(0, 0.74, -1.85);
      const wind = new THREE.Mesh(windGeo, this.glassMat);
      wind.position.set(0, 1.38, -1.14);
      wind.rotation.x = -0.18;
      const roof = new THREE.Mesh(roofGeo, this.chromeMat);
      roof.position.set(0, 1.78, 0.68);
      const rack = new THREE.Mesh(rackGeo, this.chromeMat);
      rack.position.set(0, 1.89, 0.85);
      const grille = new THREE.Mesh(grilleGeo, this.chromeMat);
      grille.position.set(0, 0.74, -2.59);
      const frontBumper = new THREE.Mesh(bumperGeo, this.chromeMat);
      frontBumper.position.set(0, 0.42, -2.62);
      const signboard = new THREE.Mesh(signGeo, this.yellowLampMat);
      signboard.position.set(0, 1.24, -1.19);
      lod0.add(cabin, hood, wind, roof, rack, grille, frontBumper, signboard);

      for (const sx of [-1, 1]) {
        const hl = new THREE.Mesh(hlGeo, this.headLightMat);
        hl.position.set(sx * 0.54, 0.78, -2.6);
        const tlGeo = new THREE.BoxGeometry(0.18, 0.14, 0.06);
        this.disposables.push(tlGeo);
        const tl = new THREE.Mesh(tlGeo, this.tailLightMat);
        tl.position.set(sx * 0.74, 0.68, 2.68);
        lod0.add(hl, tl);

        for (const sz of [-1.75, 1.65]) {
          const wh = this.makeCarWheel(sx * 0.88, 0.38, sz, 1.15);
          lod0.add(wh);
          wheels.push(wh);
        }
      }

      // LOD1 (2-mesh jeepney proxy)
      const lod1Cab = new THREE.Mesh(this.unitBoxGeo, this.jeepBodyMat);
      lod1Cab.scale.set(w, 1.44, 3.85);
      lod1Cab.position.set(0, 1.06, 0.76);
      const lod1Hood = new THREE.Mesh(this.unitBoxGeo, this.chromeMat);
      lod1Hood.scale.set(1.44, 0.74, 1.48);
      lod1Hood.position.set(0, 0.74, -1.85);
      lod1.add(lod1Cab, lod1Hood);

      // LOD2 (1-mesh silhouette)
      const lod2 = new THREE.Mesh(this.unitBoxGeo, this.jeepBodyMat);
      lod2.scale.set(w, 1.5, len);
      lod2.position.set(0, 1.0, 0);
      lod2.visible = false;
      group.add(lod2);

      return {
        group,
        lod0,
        lod1,
        lod2,
        shadow,
        wheels,
        category: 'truck',
        archetype,
        halfWidth: w * 0.5,
        halfLength: len * 0.5,
        height: 1.98,
      };
    }

    const isWingVan = archetype === 'ph-wing-van';
    const w = isWingVan ? 2.38 : 2.08;
    const len = isWingVan ? 7.4 : 5.6;
    const boxH = isWingVan ? 2.45 : 1.35;
    const cabLen = isWingVan ? 1.85 : 1.55;
    const boxLen = len - cabLen - 0.15;

    const shadow = this.addShadow(group, w, len);

    const cabGeo = new THREE.BoxGeometry(w * 0.94, 1.72, cabLen);
    const windGeo = new THREE.BoxGeometry(w * 0.84, 0.64, 0.06);
    const boxGeo = new THREE.BoxGeometry(w, boxH, boxLen);
    const chassisGeo = new THREE.BoxGeometry(w * 0.82, 0.28, len * 0.92);
    const hlGeo = new THREE.BoxGeometry(0.32, 0.14, 0.06);
    this.disposables.push(cabGeo, windGeo, boxGeo, chassisGeo, hlGeo);

    const cab = new THREE.Mesh(cabGeo, this.wingBoxMat);
    cab.position.set(0, 1.24, -len * 0.5 + cabLen * 0.5);
    const wind = new THREE.Mesh(windGeo, this.glassMat);
    wind.position.set(0, 1.62, -len * 0.5 - 0.02);
    const boxMat = isWingVan ? this.wingBoxMat : this.elfBedMat;
    const box = new THREE.Mesh(boxGeo, boxMat);
    box.position.set(0, 0.72 + boxH * 0.5, len * 0.5 - boxLen * 0.5);
    const chassis = new THREE.Mesh(chassisGeo, this.darkTrimMat);
    chassis.position.set(0, 0.48, 0);
    lod0.add(cab, wind, box, chassis);

    const wheelZPositions = isWingVan ? [-len * 0.36, len * 0.18, len * 0.38] : [-len * 0.34, len * 0.31];
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(hlGeo, this.headLightMat);
      hl.position.set(sx * (w * 0.34), 0.72, -len * 0.5 - 0.03);
      const tl = new THREE.Mesh(hlGeo, this.tailLightMat);
      tl.position.set(sx * (w * 0.36), 0.68, len * 0.5 + 0.03);
      lod0.add(hl, tl);

      for (const wz of wheelZPositions) {
        const wh = this.makeCarWheel(sx * (w * 0.45), 0.44, wz, 1.32);
        lod0.add(wh);
        wheels.push(wh);
      }
    }

    // LOD1 (2-mesh truck proxy: cab + cargo box)
    const lod1Cab = new THREE.Mesh(this.unitBoxGeo, this.wingBoxMat);
    lod1Cab.scale.set(w * 0.94, 1.72, cabLen);
    lod1Cab.position.set(0, 1.24, -len * 0.5 + cabLen * 0.5);
    const lod1Box = new THREE.Mesh(this.unitBoxGeo, boxMat);
    lod1Box.scale.set(w, boxH, boxLen);
    lod1Box.position.set(0, 0.72 + boxH * 0.5, len * 0.5 - boxLen * 0.5);
    lod1.add(lod1Cab, lod1Box);

    // LOD2 (1-mesh silhouette)
    const lod2 = new THREE.Mesh(this.unitBoxGeo, boxMat);
    lod2.scale.set(w, 0.72 + boxH, len);
    lod2.position.set(0, (0.72 + boxH) * 0.5 + 0.25, 0);
    lod2.visible = false;
    group.add(lod2);

    return {
      group,
      lod0,
      lod1,
      lod2,
      shadow,
      wheels,
      category: 'truck',
      archetype,
      halfWidth: w * 0.5,
      halfLength: len * 0.5,
      height: 0.72 + boxH,
    };
  }

  public buildNpcCyclist(
    kind: 'mtb' | 'fixie',
    frameHex: number,
    jerseyHex: number
  ): BuiltNpcCyclist {
    const group = new THREE.Group();
    const lod0 = new THREE.Group();
    const lod1 = new THREE.Group();
    lod1.visible = false;
    group.add(lod0, lod1);

    const frameMat = new THREE.MeshStandardMaterial({ color: frameHex, roughness: 0.32, metalness: 0.58 });
    const jerseyMat = new THREE.MeshStandardMaterial({ color: jerseyHex, roughness: 0.76 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    this.disposables.push(frameMat, jerseyMat, helmetMat);

    const wheelR = kind === 'mtb' ? 0.34 : 0.32;
    const frontZ = kind === 'mtb' ? -0.62 : -0.56;
    const rearZ = 0.46;

    // Wheels
    const frontWheel = new THREE.Group();
    frontWheel.position.set(0, wheelR, frontZ);
    const rearWheel = new THREE.Group();
    rearWheel.position.set(0, wheelR, rearZ);

    const tireGeo = kind === 'mtb' ? this.npcWheelMtbGeo : this.npcWheel700Geo;
    const fwTire = new THREE.Mesh(tireGeo, this.tireMat);
    const rwTire = new THREE.Mesh(tireGeo, this.tireMat);
    const fwHub = new THREE.Mesh(this.npcHubGeo, this.chromeMat);
    const rwHub = new THREE.Mesh(this.npcHubGeo, this.chromeMat);
    frontWheel.add(fwTire, fwHub);
    rearWheel.add(rwTire, rwHub);

    if (kind === 'fixie') {
      const fwRim = new THREE.Mesh(this.npcDeepRimGeo, this.darkTrimMat);
      const rwRim = new THREE.Mesh(this.npcDeepRimGeo, this.darkTrimMat);
      frontWheel.add(fwRim);
      rearWheel.add(rwRim);
    }
    lod0.add(frontWheel, rearWheel);

    const addTube = (
      x1: number,
      y1: number,
      z1: number,
      x2: number,
      y2: number,
      z2: number,
      rad: number,
      mat: THREE.Material
    ) => {
      const len = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
      const m = new THREE.Mesh(this.npcTubeGeo, mat);
      m.scale.set(rad / 0.018, len, rad / 0.018);
      m.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
      const dir = new THREE.Vector3(x2 - x1, y2 - y1, z2 - z1).normalize();
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      lod0.add(m);
    };

    const bbY = 0.29;
    const bbZ = 0.02;
    const headTopY = kind === 'mtb' ? 0.85 : 0.83;
    const headTopZ = -0.44;
    const seatClusterY = kind === 'mtb' ? 0.62 : 0.81;
    const seatClusterZ = 0.19;
    const saddleY = 0.96;
    const saddleZ = 0.24;

    addTube(0, bbY, bbZ, 0, seatClusterY, seatClusterZ, 0.019, frameMat);
    addTube(0, seatClusterY, seatClusterZ, 0, saddleY, saddleZ, 0.015, this.darkTrimMat);
    addTube(0, bbY, bbZ, 0, headTopY - 0.08, headTopZ, 0.022, frameMat);
    addTube(0, seatClusterY, seatClusterZ, 0, headTopY, headTopZ, 0.018, frameMat);
    addTube(0, bbY, bbZ, 0, wheelR, rearZ, 0.013, frameMat);
    addTube(0, seatClusterY - 0.03, seatClusterZ, 0, wheelR, rearZ, 0.012, frameMat);
    addTube(0, headTopY - 0.04, headTopZ, 0, wheelR, frontZ, 0.017, this.darkTrimMat);

    const barY = kind === 'mtb' ? 0.92 : 0.86;
    const barZ = headTopZ - 0.07;
    if (kind === 'mtb') {
      addTube(-0.34, barY + 0.02, barZ + 0.03, 0.34, barY + 0.02, barZ + 0.03, 0.014, this.darkTrimMat);
    } else {
      addTube(-0.19, barY, barZ, 0.19, barY, barZ, 0.013, this.darkTrimMat);
      addTube(-0.19, barY, barZ, -0.19, barY - 0.12, barZ + 0.06, 0.012, this.darkTrimMat);
      addTube(0.19, barY, barZ, 0.19, barY - 0.12, barZ + 0.06, 0.012, this.darkTrimMat);
    }

    const torso = new THREE.Mesh(this.npcTorsoGeo, jerseyMat);
    torso.position.set(0, 1.19, 0.06);
    torso.rotation.x = kind === 'mtb' ? 0.62 : 0.84;
    lod0.add(torso);

    const head = new THREE.Mesh(this.npcHeadGeo, helmetMat);
    head.position.set(0, kind === 'mtb' ? 1.44 : 1.38, -0.18);
    lod0.add(head);

    const shoulderY = 1.31;
    const shoulderZ = -0.09;
    const gripX = kind === 'mtb' ? 0.28 : 0.18;
    addTube(-0.15, shoulderY, shoulderZ, -gripX, barY, barZ, 0.032, jerseyMat);
    addTube(0.15, shoulderY, shoulderZ, gripX, barY, barZ, 0.032, jerseyMat);

    const crankGroup = new THREE.Group();
    crankGroup.position.set(0, bbY, bbZ);
    lod0.add(crankGroup);

    const leftThigh = new THREE.Mesh(this.npcLimbGeo, this.darkTrimMat);
    leftThigh.position.set(-0.1, 0.72, 0.11);
    leftThigh.rotation.x = 0.35;
    const rightThigh = new THREE.Mesh(this.npcLimbGeo, this.darkTrimMat);
    rightThigh.position.set(0.1, 0.72, 0.11);
    rightThigh.rotation.x = -0.35;
    lod0.add(leftThigh, rightThigh);

    // LOD1 (3-mesh cyclist proxy)
    const lod1Bike = new THREE.Mesh(this.unitBoxGeo, frameMat);
    lod1Bike.scale.set(0.12, 0.64, 1.48);
    lod1Bike.position.set(0, 0.44, -0.08);
    const lod1Torso = new THREE.Mesh(this.unitBoxGeo, jerseyMat);
    lod1Torso.scale.set(0.32, 0.56, 0.42);
    lod1Torso.position.set(0, 1.12, 0.04);
    lod1Torso.rotation.x = 0.65;
    const lod1Head = new THREE.Mesh(this.npcHeadGeo, helmetMat);
    lod1Head.position.set(0, 1.42, -0.18);
    lod1.add(lod1Bike, lod1Torso, lod1Head);

    // LOD2 (1-mesh impostor)
    const lod2 = new THREE.Mesh(this.unitBoxGeo, jerseyMat);
    lod2.scale.set(0.36, 1.32, 1.38);
    lod2.position.set(0, 0.76, -0.06);
    lod2.visible = false;
    group.add(lod2);

    return {
      group,
      lod0,
      lod1,
      lod2,
      frontWheel,
      rearWheel,
      crankGroup,
      leftThigh,
      rightThigh,
      kind,
      wheelRadius: wheelR,
    };
  }

  public buildRaceMotorcycle(withCameraPillion = false): BuiltRaceMotorcycle {
    const group = new THREE.Group();
    const lod0 = new THREE.Group();
    const lod1 = new THREE.Group();
    lod1.visible = false;
    group.add(lod0, lod1);

    const wheels: THREE.Object3D[] = [];
    const shadow = this.addShadow(group, 0.85, 2.05);

    const fairingMat = new THREE.MeshStandardMaterial({
      color: withCameraPillion ? 0x0284c7 : 0xf8fafc,
      roughness: 0.25,
      metalness: 0.45,
    });
    const vestMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.55,
      emissive: 0xca8a04,
      emissiveIntensity: 0.25,
    });
    const strobeMat = new THREE.MeshBasicMaterial({
      color: withCameraPillion ? 0x38bdf8 : 0xf59e0b,
    });
    this.disposables.push(fairingMat, vestMat, strobeMat);

    const fw = this.makeMotoWheel(0, 0.28, -0.68);
    const rw = this.makeMotoWheel(0, 0.28, 0.62);
    lod0.add(fw, rw);
    wheels.push(fw, rw);

    const bodyGeo = new THREE.BoxGeometry(0.36, 0.42, 1.18);
    const cowlGeo = new THREE.BoxGeometry(0.42, 0.36, 0.48);
    const windGeo = new THREE.BoxGeometry(0.34, 0.34, 0.04);
    const pannierGeo = new THREE.BoxGeometry(0.18, 0.28, 0.46);
    const barGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.64, 6);
    barGeo.rotateZ(Math.PI / 2);
    const hlGeo = new THREE.BoxGeometry(0.22, 0.12, 0.06);
    const beaconGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.11, 8);
    const legGeo = new THREE.BoxGeometry(0.32, 0.38, 0.28);
    const torsoGeo = new THREE.BoxGeometry(0.34, 0.44, 0.24);
    const headGeo = new THREE.SphereGeometry(0.12, 10, 10);
    this.disposables.push(
      bodyGeo,
      cowlGeo,
      windGeo,
      pannierGeo,
      barGeo,
      hlGeo,
      beaconGeo,
      legGeo,
      torsoGeo,
      headGeo
    );

    const chassis = new THREE.Mesh(bodyGeo, this.darkTrimMat);
    chassis.position.set(0, 0.56, 0.02);
    const cowl = new THREE.Mesh(cowlGeo, fairingMat);
    cowl.position.set(0, 0.78, -0.45);
    const wind = new THREE.Mesh(windGeo, this.glassMat);
    wind.position.set(0, 1.06, -0.52);
    wind.rotation.x = -0.35;
    const hbar = new THREE.Mesh(barGeo, this.chromeMat);
    hbar.position.set(0, 0.96, -0.34);
    const hl = new THREE.Mesh(hlGeo, this.headLightMat);
    hl.position.set(0, 0.78, -0.71);
    const tl = new THREE.Mesh(hlGeo, this.tailLightMat);
    tl.position.set(0, 0.74, 0.78);

    const panL = new THREE.Mesh(pannierGeo, fairingMat);
    panL.position.set(-0.26, 0.62, 0.46);
    const panR = new THREE.Mesh(pannierGeo, fairingMat);
    panR.position.set(0.26, 0.62, 0.46);

    const strobeL = new THREE.Mesh(beaconGeo, strobeMat);
    strobeL.position.set(-0.2, 1.02, -0.46);
    const strobeR = new THREE.Mesh(beaconGeo, strobeMat);
    strobeR.position.set(0.2, 1.02, -0.46);
    const rearStrobe = new THREE.Mesh(beaconGeo, strobeMat);
    rearStrobe.position.set(0, 1.18, 0.74);

    // Marshal Rider
    const rLegs = new THREE.Mesh(legGeo, this.darkTrimMat);
    rLegs.position.set(0, 0.64, 0.04);
    const rTorso = new THREE.Mesh(torsoGeo, vestMat);
    rTorso.position.set(0, 1.02, 0.02);
    rTorso.rotation.x = 0.22;
    const rHelmet = new THREE.Mesh(headGeo, fairingMat);
    rHelmet.position.set(0, 1.36, -0.08);

    lod0.add(
      chassis,
      cowl,
      wind,
      hbar,
      hl,
      tl,
      panL,
      panR,
      strobeL,
      strobeR,
      rearStrobe,
      rLegs,
      rTorso,
      rHelmet
    );

    if (withCameraPillion) {
      const pTorso = new THREE.Mesh(torsoGeo, this.darkTrimMat);
      pTorso.position.set(0, 1.08, 0.38);
      pTorso.rotation.x = -0.18;
      const pHelmet = new THREE.Mesh(headGeo, vestMat);
      pHelmet.position.set(0, 1.42, 0.42);
      const camBodyGeo = new THREE.BoxGeometry(0.14, 0.14, 0.28);
      const camLensGeo = new THREE.CylinderGeometry(0.045, 0.055, 0.12, 8);
      camLensGeo.rotateX(Math.PI / 2);
      this.disposables.push(camBodyGeo, camLensGeo);
      const camBody = new THREE.Mesh(camBodyGeo, this.chromeMat);
      camBody.position.set(0.18, 1.34, 0.44);
      const camLens = new THREE.Mesh(camLensGeo, this.glassMat);
      camLens.position.set(0.18, 1.34, 0.62);
      lod0.add(pTorso, pHelmet, camBody, camLens);
    }

    // LOD1 (4-mesh escort motorcycle proxy)
    const lod1Body = new THREE.Mesh(this.unitBoxGeo, fairingMat);
    lod1Body.scale.set(0.46, 0.56, 1.56);
    lod1Body.position.set(0, 0.58, -0.02);
    const lod1Vest = new THREE.Mesh(this.unitBoxGeo, vestMat);
    lod1Vest.scale.set(0.36, 0.48, 0.36);
    lod1Vest.position.set(0, 1.04, 0.04);
    const lod1Helmet = new THREE.Mesh(headGeo, fairingMat);
    lod1Helmet.position.set(0, 1.38, -0.06);
    const lod1Beacon = new THREE.Mesh(beaconGeo, strobeMat);
    lod1Beacon.position.set(0, 1.18, 0.72);
    lod1.add(lod1Body, lod1Vest, lod1Helmet, lod1Beacon);

    // LOD2 (1-mesh silhouette impostor)
    const lod2 = new THREE.Mesh(this.unitBoxGeo, fairingMat);
    lod2.scale.set(0.54, 1.34, 1.75);
    lod2.position.set(0, 0.74, 0);
    lod2.visible = false;
    group.add(lod2);

    return { group, lod0, lod1, lod2, shadow, wheels, strobeMat };
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
  }
}
