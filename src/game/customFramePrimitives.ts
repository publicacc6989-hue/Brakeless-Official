import * as THREE from 'three';
import { CustomFramePrimitive, PrimitiveShape } from './customFrames';

export function buildPrimitiveGeometry(shape: PrimitiveShape): THREE.BufferGeometry {
  switch (shape) {
    case 'cylinder':
      return new THREE.CylinderGeometry(0.045, 0.045, 0.18, 20);
    case 'sphere':
      return new THREE.SphereGeometry(0.072, 20, 14);
    case 'cone':
      return new THREE.ConeGeometry(0.068, 0.16, 20);
    case 'torus':
      return new THREE.TorusGeometry(0.088, 0.022, 12, 26);
    case 'capsule':
      return new THREE.CapsuleGeometry(0.042, 0.1, 6, 14);
    case 'box':
    default:
      return new THREE.BoxGeometry(0.12, 0.12, 0.12);
  }
}

export function mountCustomPrimitives(
  primitives: CustomFramePrimitive[],
  targets: {
    frame: THREE.Object3D;
    frontWheel: THREE.Object3D;
    rearWheel: THREE.Object3D;
  },
  materials: {
    frameMat: THREE.Material;
    carbonMat: THREE.Material;
    chromeMat: THREE.Material;
    accentMat: THREE.Material;
  },
  disposables: Array<{ dispose: () => void }>,
  primitiveMeshesOut?: Map<string, THREE.Mesh>
): void {
  if (!primitives || primitives.length === 0) return;

  for (const prim of primitives) {
    const geo = buildPrimitiveGeometry(prim.shape);
    disposables.push(geo);

    let mat: THREE.Material;
    if (prim.materialStyle === 'carbon') {
      mat = materials.carbonMat;
    } else if (prim.materialStyle === 'chrome') {
      mat = materials.chromeMat;
    } else if (prim.materialStyle === 'accent') {
      mat = materials.accentMat;
    } else if (prim.materialStyle === 'custom') {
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
      prim.transform.scale[0],
      prim.transform.scale[1],
      prim.transform.scale[2]
    );
    mesh.userData = {
      studioKind: 'primitive',
      primitiveId: prim.id,
      parentPart: prim.parentPart,
    };

    const parentObj =
      prim.parentPart === 'frontWheel'
        ? targets.frontWheel
        : prim.parentPart === 'rearWheel'
        ? targets.rearWheel
        : targets.frame;
    parentObj.add(mesh);

    if (primitiveMeshesOut) {
      primitiveMeshesOut.set(prim.id, mesh);
    }
  }
}
