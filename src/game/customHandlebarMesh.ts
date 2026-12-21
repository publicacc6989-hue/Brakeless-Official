import * as THREE from 'three';
import { createTubeBetween } from './bikeBuilder';
import {
  createMountedHandlebarModel,
  isStockHandlebarModelId,
  onCockpitModelReady,
  preloadCockpitModels,
} from './cockpitModels';
import { CustomFramePrimitive } from './customFrames';
import { buildPrimitiveGeometry } from './customFramePrimitives';
import { CustomHandlebarDesign } from './customHandlebars';
import { ProceduralTextures } from './textures';
import { HANDLEBARS } from './types';

export interface BuiltCustomHandlebarAssembly {
  barGroup: THREE.Group;
  baseBarPivot: THREE.Group;
  primitivesMap: Map<string, THREE.Mesh>;
  gripX: number;
  gripOffsetY: number;
  gripOffsetZ: number;
  pitchBias: number;
}

export function buildCustomHandlebarAssembly(params: {
  design: CustomHandlebarDesign;
  barCenter: THREE.Vector3;
  textures: ProceduralTextures;
  materials: {
    frameMat: THREE.Material;
    carbonMat: THREE.Material;
    chromeMat: THREE.Material;
    accentMat: THREE.Material;
    barTapeMat: THREE.Material;
  };
  disposables: Array<{ dispose: () => void }>;
  handlebarColor?: string;
  showGripTargets?: boolean;
  isDisposed?: () => boolean;
  registerCleanup?: (cancel: () => void) => void;
}): BuiltCustomHandlebarAssembly {
  const {
    design,
    barCenter,
    textures,
    materials,
    disposables,
    handlebarColor = '#1f2328',
    showGripTargets = false,
    isDisposed,
    registerCleanup,
  } = params;

  const barGroup = new THREE.Group();
  barGroup.position.copy(barCenter);

  const baseBarPivot = new THREE.Group();
  baseBarPivot.position.set(
    design.barTransform.pos[0],
    design.barTransform.pos[1],
    design.barTransform.pos[2]
  );
  baseBarPivot.rotation.set(
    THREE.MathUtils.degToRad(design.barTransform.rot[0]),
    THREE.MathUtils.degToRad(design.barTransform.rot[1]),
    THREE.MathUtils.degToRad(design.barTransform.rot[2])
  );
  baseBarPivot.scale.set(
    Math.max(0.05, design.barTransform.scale[0]),
    Math.max(0.05, design.barTransform.scale[1]),
    Math.max(0.05, design.barTransform.scale[2])
  );
  baseBarPivot.userData = { studioKind: 'barAssembly' };
  barGroup.add(baseBarPivot);

  const glossyCarbonBarMat = new THREE.MeshPhysicalMaterial({
    color: 0x16181d,
    map: textures.carbonMap,
    roughness: 0.14,
    metalness: 0.16,
    clearcoat: 0.96,
    clearcoatRoughness: 0.06,
  });
  disposables.push(glossyCarbonBarMat);

  const finishMat =
    design.finishStyle === 'chrome'
      ? materials.chromeMat
      : design.finishStyle === 'carbon'
      ? glossyCarbonBarMat
      : design.finishStyle === 'frame'
      ? materials.frameMat
      : materials.barTapeMat;

  const baseId = design.baseHandlebarId ?? 'dropbar-2-velobike-skat';

  if (baseId.startsWith('mtb-')) {
    const isIntegrated = baseId === 'mtb-integrated-cockpit';
    const isSweep = baseId === 'mtb-sweepback';
    const isLowRiser = baseId === 'mtb-riser-low';
    const isHighRiser = baseId === 'mtb-riser-high';

    const halfW = isSweep ? 0.345 : isHighRiser ? 0.365 : 0.355;
    const barRiseY = isHighRiser ? 0.042 : isLowRiser ? 0.025 : 0;
    const backSweepZ = isSweep ? 0.072 : isHighRiser || isLowRiser ? 0.022 : 0.01;
    const mtbBarMat =
      design.finishStyle === 'tape'
        ? isIntegrated
          ? glossyCarbonBarMat
          : materials.carbonMat
        : finishMat;

    for (const side of [-1, 1]) {
      const midX = side * 0.085;
      const endX = side * halfW;
      const pClamp = new THREE.Vector3(0, 0, 0);
      const pBend = new THREE.Vector3(midX, barRiseY * 0.65, backSweepZ * 0.15);
      const pTip = new THREE.Vector3(endX, barRiseY, backSweepZ);

      const barCurve = new THREE.CatmullRomCurve3([pClamp, pBend, pTip]);
      const barGeo = new THREE.TubeGeometry(barCurve, 14, 0.0115, 8, false);
      const barMesh = new THREE.Mesh(barGeo, mtbBarMat);
      barMesh.castShadow = true;
      disposables.push(barGeo);
      baseBarPivot.add(barMesh);

      const gripStart = pBend.clone().lerp(pTip, 0.64);
      const gripMesh = createTubeBetween(gripStart, pTip, 0.0155, 10);
      gripMesh.material = materials.barTapeMat;
      disposables.push(gripMesh.geometry);
      baseBarPivot.add(gripMesh);
    }
  } else {
    const resolvedId = isStockHandlebarModelId(baseId) ? baseId : 'dropbar-2-velobike-skat';
    const hbSpec = HANDLEBARS.find((h) => h.id === resolvedId) ?? HANDLEBARS[0];
    const materialOverride = design.finishStyle === 'tape' ? null : finishMat;

    const mountModel = () => {
      if (isDisposed?.()) return false;
      const modelGroup = createMountedHandlebarModel(
        resolvedId,
        handlebarColor,
        disposables,
        materialOverride
      );
      if (!modelGroup) return false;
      baseBarPivot.add(modelGroup);
      return true;
    };

    if (!mountModel()) {
      const placeholderBar = createTubeBetween(
        new THREE.Vector3(-hbSpec.gripX, 0, 0),
        new THREE.Vector3(hbSpec.gripX, 0, 0),
        0.012,
        8
      );
      placeholderBar.material = finishMat;
      disposables.push(placeholderBar.geometry);
      baseBarPivot.add(placeholderBar);

      const cancel = onCockpitModelReady(resolvedId, () => {
        if (isDisposed?.()) return;
        const mounted = createMountedHandlebarModel(
          resolvedId,
          handlebarColor,
          disposables,
          materialOverride
        );
        if (mounted) {
          placeholderBar.removeFromParent();
          baseBarPivot.add(mounted);
        }
      });
      registerCleanup?.(cancel);
    }
  }

  // Mount user-added 3D handlebar primitives relative to barCenter
  const primitivesMap = new Map<string, THREE.Mesh>();
  const mountPrim = (prim: CustomFramePrimitive) => {
    const geo = buildPrimitiveGeometry(prim.shape);
    disposables.push(geo);

    let mat: THREE.Material;
    if (prim.materialStyle === 'carbon') mat = materials.carbonMat;
    else if (prim.materialStyle === 'chrome') mat = materials.chromeMat;
    else if (prim.materialStyle === 'accent') mat = materials.accentMat;
    else if (prim.materialStyle === 'custom') {
      const customMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(prim.color || '#f59e0b'),
        roughness: 0.24,
        metalness: 0.32,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
      });
      disposables.push(customMat);
      mat = customMat;
    } else {
      mat = materials.frameMat;
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(prim.transform.pos[0], prim.transform.pos[1], prim.transform.pos[2]);
    mesh.rotation.set(
      THREE.MathUtils.degToRad(prim.transform.rot[0]),
      THREE.MathUtils.degToRad(prim.transform.rot[1]),
      THREE.MathUtils.degToRad(prim.transform.rot[2])
    );
    mesh.scale.set(
      Math.max(0.05, prim.transform.scale[0]),
      Math.max(0.05, prim.transform.scale[1]),
      Math.max(0.05, prim.transform.scale[2])
    );
    mesh.userData = {
      studioKind: 'primitive',
      primitiveId: prim.id,
    };
    barGroup.add(mesh);
    primitivesMap.set(prim.id, mesh);
  };

  for (const prim of design.primitives) {
    mountPrim(prim);
  }

  if (showGripTargets) {
    const markerGeo = new THREE.SphereGeometry(0.017, 14, 12);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
    });
    disposables.push(markerGeo, markerMat);
    const leftMarker = new THREE.Mesh(markerGeo, markerMat);
    leftMarker.position.set(-design.gripX, design.gripOffsetY, design.gripOffsetZ);
    leftMarker.userData = { studioKind: 'gripMarker', side: 'left' };
    const rightMarker = new THREE.Mesh(markerGeo, markerMat);
    rightMarker.position.set(design.gripX, design.gripOffsetY, design.gripOffsetZ);
    rightMarker.userData = { studioKind: 'gripMarker', side: 'right' };
    barGroup.add(leftMarker, rightMarker);
  }

  return {
    barGroup,
    baseBarPivot,
    primitivesMap,
    gripX: design.gripX,
    gripOffsetY: design.gripOffsetY,
    gripOffsetZ: design.gripOffsetZ,
    pitchBias: design.pitchBias,
  };
}
