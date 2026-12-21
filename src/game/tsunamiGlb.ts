import * as THREE from 'three';
import { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { ensureSmoothMaterials, loadSmoothGlb } from './smoothShading';
import { TSUNAMI_COLORWAYS, TsunamiColorwayId } from './types';

const TSUNAMI_GLB_URL = '/models/tsunami-snm100.glb';

// Measured from vertex bounds of /public/models/tsunami-snm100.glb (RED root scale 0.348727):
// Fork tip (front axle) ≈ (0, -0.644, -1.5714), Rear dropout ≈ (0, -0.654, +1.540), BB ≈ (0, -0.8487, +0.2779)
// Alignment scale 0.3214 maps wheelbase 3.1114 -> 1.000m (front -0.575, rear +0.425, axleY 0.340, BB ~ (0, 0.276, 0.019)).
const GLB_ALIGN_SCALE = 0.3214;
const GLB_ALIGN_OFFSET = new THREE.Vector3(0, 0.5486, -0.07);

let cachedGltf: GLTF | null = null;
let loadPromise: Promise<GLTF> | null = null;
const readyListeners = new Set<() => void>();

export function getCachedTsunamiSnm100Glb(): GLTF | null {
  return cachedGltf;
}

export function loadTsunamiSnm100Glb(): Promise<GLTF> {
  if (cachedGltf) return Promise.resolve(cachedGltf);
  if (!loadPromise) {
    loadPromise = loadSmoothGlb(TSUNAMI_GLB_URL)
      .then((gltf) => {
        cachedGltf = gltf;
        for (const cb of Array.from(readyListeners)) {
          cb();
        }
        readyListeners.clear();
        return gltf;
      })
      .catch((err) => {
        loadPromise = null;
        throw err;
      });
  }
  return loadPromise;
}

export function onTsunamiGlbReady(cb: () => void, triggerLoad = true): () => void {
  if (cachedGltf) {
    cb();
    return () => {};
  }
  readyListeners.add(cb);
  if (triggerLoad) {
    loadTsunamiSnm100Glb().catch(() => {});
  }
  return () => {
    readyListeners.delete(cb);
  };
}

export interface MountedTsunamiGlb {
  frameGroup: THREE.Group;
  forkGroup: THREE.Group;
  thomsonGroup: THREE.Group;
  thomsonShaftGroup: THREE.Group;
  thomsonBasePos: THREE.Vector3;
  thomsonCollarLocalPos: THREE.Vector3;
  thomsonSeatClampLocalPos: THREE.Vector3;
}

const _box = new THREE.Box3();

/**
 * Instantiates one of the 5 Tsunami SNM100 colorways ('RED', 'PURPLE', 'WHITE', 'ROSE PINK', 'BLACK')
 * from the cached GLB, splits static frame meshes from steering fork + fork decals and movable
 * Thomson seatpost (head vs lower shaft), and aligns all onto Apex Fixed's 700c track geometry.
 */
export function createTsunamiGlbAssembly(
  gltf: GLTF,
  colorwayId: TsunamiColorwayId,
  headTop: THREE.Vector3,
  disposables: Array<{ dispose: () => void }>,
  customTintHex?: string | null
): MountedTsunamiGlb | null {
  const spec = TSUNAMI_COLORWAYS.find((c) => c.id === colorwayId) ?? TSUNAMI_COLORWAYS[0];
  const sourceNode =
    gltf.scene.getObjectByName(spec.nodeName) ??
    gltf.scene.getObjectByName(spec.nodeName.replace(/\s+/g, '_'));
  if (!sourceNode) return null;

  const variantClone = sourceNode.clone(true);
  // Zero out the side-by-side layout translation from the multi-variant GLB while keeping its 0.348727 scale
  variantClone.position.set(0, 0, 0);
  variantClone.updateMatrixWorld(true);

  const forkCloneRoot = new THREE.Group();
  forkCloneRoot.scale.copy(variantClone.scale);
  forkCloneRoot.quaternion.copy(variantClone.quaternion);

  const thomsonCloneRoot = new THREE.Group();
  thomsonCloneRoot.scale.copy(variantClone.scale);
  thomsonCloneRoot.quaternion.copy(variantClone.quaternion);

  const thomsonShaftCloneRoot = new THREE.Group();
  thomsonShaftCloneRoot.scale.copy(variantClone.scale);
  thomsonShaftCloneRoot.quaternion.copy(variantClone.quaternion);

  const customColor = customTintHex ? new THREE.Color(customTintHex) : null;

  // Identify fork & fork-blade decals, Thomson seatpost, and unwanted fork steerer cylinder across all 5 colorways
  const forkNodes: THREE.Object3D[] = [];
  const forkCylindersToRemove: THREE.Object3D[] = [];
  let thomsonNode: THREE.Object3D | null = null;
  variantClone.traverse((child) => {
    const nm = (child.name || '').toLowerCase();
    if (nm === 'thomson' || nm.startsWith('thomson ') || nm.startsWith('thomson_')) {
      thomsonNode = child;
    } else if (nm === 'cylinder' || nm.startsWith('cylinder ') || nm.startsWith('cylinder_')) {
      _box.setFromObject(child);
      if (!_box.isEmpty() && _box.max.z < -0.5) {
        forkCylindersToRemove.push(child);
      }
    } else if (nm.startsWith('fork')) {
      forkNodes.push(child);
    } else if (nm.startsWith('name 3 ext') || nm.startsWith('name_3_ext')) {
      _box.setFromObject(child);
      if (!_box.isEmpty() && _box.max.z < -1.25) {
        forkNodes.push(child);
      }
    }
  });
  for (const cyl of forkCylindersToRemove) {
    cyl.parent?.remove(cyl);
  }

  // Compute Thomson clamp & frame collar position in aligned framePivot space across all 5 variants
  let thomsonClampY = 0.865;
  let thomsonClampZ = 0.162;
  let thomsonCollarY = 0.79;
  let thomsonCollarZ = 0.144;
  let thomsonHeadChild: THREE.Object3D | null = null;
  if (thomsonNode) {
    const tn: THREE.Object3D = thomsonNode;
    let bestMaxY = -Infinity;
    let bestMinY = Infinity;
    for (const ch of tn.children) {
      const cName = (ch.name || '').toLowerCase();
      if (cName === 'plane' || cName.startsWith('plane ') || cName.startsWith('plane_')) continue;
      _box.setFromObject(ch);
      if (_box.isEmpty()) continue;
      const ctr = _box.getCenter(new THREE.Vector3());
      if (_box.max.y > bestMaxY) {
        bestMaxY = _box.max.y;
        thomsonHeadChild = ch;
        thomsonClampY = _box.max.y * GLB_ALIGN_SCALE + GLB_ALIGN_OFFSET.y;
        thomsonClampZ = ctr.z * GLB_ALIGN_SCALE + GLB_ALIGN_OFFSET.z;
      }
      if (_box.min.y < bestMinY) {
        bestMinY = _box.min.y;
        thomsonCollarY = _box.min.y * GLB_ALIGN_SCALE + GLB_ALIGN_OFFSET.y;
        thomsonCollarZ = ctr.z * GLB_ALIGN_SCALE + GLB_ALIGN_OFFSET.z;
      }
    }
  }

  // Re-parent fork nodes while preserving their exact transform relative to variantClone
  for (const fn of forkNodes) {
    const parent = fn.parent;
    if (parent && parent !== variantClone) {
      const m = new THREE.Matrix4();
      let cur: THREE.Object3D | null = parent;
      const chain: THREE.Object3D[] = [];
      while (cur && cur !== variantClone) {
        chain.unshift(cur);
        cur = cur.parent;
      }
      for (const node of chain) {
        node.updateMatrix();
        m.multiply(node.matrix);
      }
      fn.updateMatrix();
      m.multiply(fn.matrix);
      fn.parent?.remove(fn);
      m.decompose(fn.position, fn.quaternion, fn.scale);
      forkCloneRoot.add(fn);
    } else {
      fn.parent?.remove(fn);
      forkCloneRoot.add(fn);
    }
  }

  // Re-parent Thomson clamp head into thomsonCloneRoot and shaft/decals into thomsonShaftCloneRoot
  if (thomsonNode) {
    const tn: THREE.Object3D = thomsonNode;
    tn.parent?.remove(tn);
    const shaftHolder = new THREE.Group();
    shaftHolder.position.copy(tn.position);
    shaftHolder.quaternion.copy(tn.quaternion);
    shaftHolder.scale.copy(tn.scale);
    const shaftChildren = tn.children.filter((ch) => ch !== thomsonHeadChild);
    for (const sc of shaftChildren) {
      tn.remove(sc);
      shaftHolder.add(sc);
    }
    thomsonCloneRoot.add(tn);
    thomsonShaftCloneRoot.add(shaftHolder);
  }

  // Clone materials (never dispose shared cached geometries/textures!) and polish decals/surfaces
  const polishSubtree = (
    root: THREE.Object3D,
    studioPart: 'frame' | 'fork' | 'saddle' | 'seatpostBase' | 'seatpost' = 'frame'
  ) => {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const nm = (obj.name || '').toLowerCase();
      const isDecal =
        nm.includes('ext') ||
        nm === 'plane' ||
        nm.startsWith('plane ') ||
        nm.startsWith('plane_');
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const clonedMats = mats.map((m) => {
        if (!m) return m;
        const cloned = m.clone();
        disposables.push(cloned);
        if (cloned instanceof THREE.MeshStandardMaterial) {
          if (isDecal) {
            cloned.transparent = true;
            cloned.alphaTest = 0.02;
            cloned.depthWrite = false;
            cloned.polygonOffset = true;
            cloned.polygonOffsetFactor = -2;
            cloned.polygonOffsetUnits = -2;
          } else {
            const isPaintedPart =
              nm.startsWith('frame') ||
              nm.startsWith('fork') ||
              nm.startsWith('mirror') ||
              nm.startsWith('curve') ||
              nm.startsWith('cylinder');
            if (customColor && isPaintedPart && cloned.map) {
              cloned.color.copy(customColor);
            }
            if (nm.startsWith('frame') || nm.startsWith('fork')) {
              cloned.roughness = Math.min(cloned.roughness, 0.38);
              cloned.metalness = Math.max(cloned.metalness, 0.25);
            }
            // Thomson seatpost / clamp & headset hardware look best in dark anodized alloy if untextured white
            if (
              !cloned.map &&
              (nm.startsWith('name0') ||
                nm.startsWith('name ') ||
                nm.startsWith('name_') ||
                nm === 'mirror 1' ||
                nm === 'mirror_1' ||
                nm.startsWith('mirror 3') ||
                nm.startsWith('mirror 5') ||
                nm.startsWith('mirror 7') ||
                nm.startsWith('mirror 9') ||
                nm === 'cylinder' ||
                nm.startsWith('cylinder ') ||
                nm.startsWith('cylinder_'))
            ) {
              cloned.color.setHex(0x1f2228);
              cloned.metalness = 0.65;
              cloned.roughness = 0.28;
            }
          }
          ensureSmoothMaterials(cloned);
          cloned.needsUpdate = true;
        }
        return cloned;
      });
      obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
      if (isDecal) {
        obj.renderOrder = 2;
        obj.castShadow = false;
        obj.receiveShadow = false;
      } else {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
      obj.userData = { ...obj.userData, studioKind: 'part', studioPart };
    });
  };

  polishSubtree(variantClone, 'frame');
  polishSubtree(forkCloneRoot, 'fork');
  polishSubtree(thomsonCloneRoot, 'saddle');
  polishSubtree(thomsonShaftCloneRoot, 'seatpost');

  const frameGroup = new THREE.Group();
  frameGroup.name = 'TsunamiSnm100GlbFrame';
  frameGroup.scale.setScalar(GLB_ALIGN_SCALE);
  frameGroup.position.copy(GLB_ALIGN_OFFSET);
  frameGroup.add(variantClone);

  const forkGroup = new THREE.Group();
  forkGroup.name = 'TsunamiSnm100GlbFork';
  forkGroup.scale.setScalar(GLB_ALIGN_SCALE);
  forkGroup.position.set(
    GLB_ALIGN_OFFSET.x - headTop.x,
    GLB_ALIGN_OFFSET.y - headTop.y,
    GLB_ALIGN_OFFSET.z - headTop.z
  );
  forkGroup.add(forkCloneRoot);

  const thomsonGroup = new THREE.Group();
  thomsonGroup.name = 'TsunamiSnm100GlbThomsonHead';
  thomsonGroup.userData = { studioKind: 'part', studioPart: 'saddle' };
  thomsonGroup.scale.setScalar(GLB_ALIGN_SCALE);
  thomsonGroup.position.copy(GLB_ALIGN_OFFSET);
  thomsonGroup.add(thomsonCloneRoot);

  const thomsonShaftGroup = new THREE.Group();
  thomsonShaftGroup.name = 'TsunamiSnm100GlbThomsonShaft';
  thomsonShaftGroup.userData = { studioKind: 'part', studioPart: 'seatpost' };
  thomsonShaftGroup.scale.setScalar(GLB_ALIGN_SCALE);
  thomsonShaftGroup.position.copy(GLB_ALIGN_OFFSET);
  thomsonShaftGroup.add(thomsonShaftCloneRoot);

  return {
    frameGroup,
    forkGroup,
    thomsonGroup,
    thomsonShaftGroup,
    thomsonBasePos: GLB_ALIGN_OFFSET.clone(),
    thomsonCollarLocalPos: new THREE.Vector3(0, thomsonCollarY, thomsonCollarZ),
    thomsonSeatClampLocalPos: new THREE.Vector3(0, thomsonClampY, thomsonClampZ),
  };
}
