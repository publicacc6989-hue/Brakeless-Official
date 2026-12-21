import * as THREE from 'three';
import type { ParticlesQualityLevel } from './types';

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x: number, y: number): number {
  let sum = 0;
  let amp = 0.52;
  let px = x;
  let py = y;
  for (let i = 0; i < 4; i++) {
    sum += amp * valueNoise2D(px, py);
    px = px * 2.04 + 13.7;
    py = py * 2.04 - 7.3;
    amp *= 0.5;
  }
  return sum;
}

/**
 * Generates a soft volumetric-style tire smoke puff texture with radial falloff
 * and multi-octave turbulent wisps.
 */
function createSkidSmokeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const invHalf = 2 / size;

  for (let py = 0; py < size; py++) {
    const ny = py * invHalf - 1;
    for (let px = 0; px < size; px++) {
      const nx = px * invHalf - 1;
      const dist = Math.hypot(nx, ny);
      const idx = (py * size + px) * 4;
      if (dist >= 1) {
        data[idx + 0] = 235;
        data[idx + 1] = 238;
        data[idx + 2] = 242;
        data[idx + 3] = 0;
        continue;
      }

      const turb = fbm2D(nx * 2.6 + 5.1, ny * 2.6 + 3.4);
      const wisp = fbm2D(nx * 5.2 - 1.7, ny * 5.2 + 8.9);
      const radial = Math.max(0, 1 - dist);
      const softEdge = Math.pow(radial, 1.55);
      const density = THREE.MathUtils.clamp(
        softEdge * (0.48 + turb * 0.72 + wisp * 0.25) * 1.15,
        0,
        1
      );

      // Subtle warm-bright core and cool smoky rim
      const shade = Math.round(218 + radial * 24 + turb * 12);
      data[idx + 0] = Math.min(255, shade);
      data[idx + 1] = Math.min(255, shade + 2);
      data[idx + 2] = Math.min(255, shade + 6);
      data[idx + 3] = Math.round(density * 220);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 3 intersecting billboarded smoke cards at 60deg azimuth + tilted horizon disk
 * so each smoke puff reads volumetrically from side, rear, and top-down angles.
 */
function createCrossedPuffGeometry(): THREE.BufferGeometry {
  const planes: THREE.PlaneGeometry[] = [];
  const p1 = new THREE.PlaneGeometry(0.42, 0.42);
  planes.push(p1);

  const p2 = new THREE.PlaneGeometry(0.42, 0.42);
  p2.rotateY(Math.PI / 3);
  planes.push(p2);

  const p3 = new THREE.PlaneGeometry(0.42, 0.42);
  p3.rotateY((Math.PI * 2) / 3);
  planes.push(p3);

  const p4 = new THREE.PlaneGeometry(0.38, 0.38);
  p4.rotateX(Math.PI / 2.25);
  planes.push(p4);

  const vertPerPlane = 4;
  const idxPerPlane = 6;
  const positions = new Float32Array(planes.length * vertPerPlane * 3);
  const normals = new Float32Array(planes.length * vertPerPlane * 3);
  const uvs = new Float32Array(planes.length * vertPerPlane * 2);
  const indices: number[] = [];

  for (let i = 0; i < planes.length; i++) {
    const g = planes[i];
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const norm = g.getAttribute('normal') as THREE.BufferAttribute;
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const idx = g.getIndex();

    positions.set(pos.array as Float32Array, i * vertPerPlane * 3);
    normals.set(norm.array as Float32Array, i * vertPerPlane * 3);
    uvs.set(uv.array as Float32Array, i * vertPerPlane * 2);

    const vOffset = i * vertPerPlane;
    if (idx) {
      for (let k = 0; k < idxPerPlane; k++) {
        indices.push(idx.getX(k) + vOffset);
      }
    }
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

export interface SkidSmokePoolHandle {
  mesh: THREE.InstancedMesh;
  spawn: (x: number, y: number, z: number, kickVx?: number, kickVz?: number) => void;
  update: (dt: number) => void;
  clear: () => void;
  setQuality: (quality: ParticlesQualityLevel) => void;
  dispose: () => void;
}

export function createSkidSmokePool(options?: {
  maxParticles?: number;
  quality?: ParticlesQualityLevel;
}): SkidSmokePoolHandle {
  const maxParticles = Math.max(48, options?.maxParticles ?? 192);
  let activeQuality: ParticlesQualityLevel = options?.quality ?? 'high';

  const geo = createCrossedPuffGeometry();
  const smokeTex = createSkidSmokeTexture();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xf1f5f9,
    map: smokeTex ?? undefined,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    side: THREE.DoubleSide,
    alphaTest: 0.015,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, maxParticles);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;

  const life = new Float32Array(maxParticles);
  const maxLife = new Float32Array(maxParticles);
  const pos = new Float32Array(maxParticles * 3);
  const vel = new Float32Array(maxParticles * 3);
  const rot = new Float32Array(maxParticles * 3);
  const rotVel = new Float32Array(maxParticles * 3);
  const baseScale = new Float32Array(maxParticles);
  const growth = new Float32Array(maxParticles);
  const phase = new Float32Array(maxParticles);

  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const tmpScale = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();
  const tmpColor = new THREE.Color();

  let cursor = 0;
  let elapsed = 0;

  for (let i = 0; i < maxParticles; i++) {
    tmpMat.makeScale(0, 0, 0);
    mesh.setMatrixAt(i, tmpMat);
    tmpColor.setRGB(0.92, 0.94, 0.96);
    mesh.setColorAt(i, tmpColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const emitSinglePuff = (
    x: number,
    y: number,
    z: number,
    kickVx: number,
    kickVz: number,
    tier: 'core' | 'wisp'
  ) => {
    const idx = cursor;
    cursor = (cursor + 1) % maxParticles;

    const ttl = tier === 'core' ? 0.85 + Math.random() * 0.45 : 0.65 + Math.random() * 0.38;
    life[idx] = ttl;
    maxLife[idx] = ttl;

    const spreadXZ = tier === 'core' ? 0.12 : 0.22;
    pos[idx * 3 + 0] = x + (Math.random() - 0.5) * spreadXZ;
    pos[idx * 3 + 1] = y + (tier === 'core' ? 0.09 : 0.14) + Math.random() * 0.06;
    pos[idx * 3 + 2] = z + (Math.random() - 0.5) * spreadXZ;

    vel[idx * 3 + 0] = kickVx * 0.35 + (Math.random() - 0.5) * (tier === 'core' ? 1.15 : 1.85);
    vel[idx * 3 + 1] = (tier === 'core' ? 0.65 : 0.95) + Math.random() * 0.95;
    vel[idx * 3 + 2] = kickVz * 0.35 + (Math.random() - 0.5) * (tier === 'core' ? 1.15 : 1.85);

    rot[idx * 3 + 0] = Math.random() * Math.PI * 2;
    rot[idx * 3 + 1] = Math.random() * Math.PI * 2;
    rot[idx * 3 + 2] = Math.random() * Math.PI * 2;

    rotVel[idx * 3 + 0] = (Math.random() - 0.5) * 1.4;
    rotVel[idx * 3 + 1] = (Math.random() - 0.5) * 1.9;
    rotVel[idx * 3 + 2] = (Math.random() - 0.5) * 1.6;

    baseScale[idx] = tier === 'core' ? 0.55 + Math.random() * 0.3 : 0.42 + Math.random() * 0.25;
    growth[idx] = tier === 'core' ? 1.65 + Math.random() * 0.95 : 1.35 + Math.random() * 0.85;
    phase[idx] = Math.random() * Math.PI * 2;

    const shade = tier === 'core' ? 0.90 + Math.random() * 0.08 : 0.82 + Math.random() * 0.12;
    tmpColor.setRGB(shade, shade + 0.01, shade + 0.025);
    mesh.setColorAt(idx, tmpColor);
  };

  const spawn = (x: number, y: number, z: number, kickVx = 0, kickVz = 0) => {
    const puffCount =
      activeQuality === 'high' ? 3 : activeQuality === 'medium' ? 2 : 1;
    emitSinglePuff(x, y, z, kickVx, kickVz, 'core');
    for (let i = 1; i < puffCount; i++) {
      emitSinglePuff(x, y, z, kickVx, kickVz, 'wisp');
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  const update = (dt: number) => {
    if (dt <= 0) return;
    elapsed += dt;
    const airDrag = Math.exp(-2.6 * dt);
    let anyActive = false;

    for (let i = 0; i < maxParticles; i++) {
      if (life[i] <= 0) {
        tmpScale.set(0, 0, 0);
        tmpPos.set(0, -600, 0);
        tmpQuat.identity();
      } else {
        anyActive = true;
        life[i] -= dt;
        const maxL = maxLife[i] || 1;
        const ageNorm = 1 - Math.max(0, life[i] / maxL);

        // Curl-like crosswind turbulence + thermal rise
        const curlAngle = elapsed * 2.4 + phase[i] + ageNorm * 3.1;
        vel[i * 3 + 0] = vel[i * 3 + 0] * airDrag + Math.cos(curlAngle) * 0.48 * dt;
        vel[i * 3 + 1] = vel[i * 3 + 1] * airDrag + 0.92 * dt;
        vel[i * 3 + 2] = vel[i * 3 + 2] * airDrag + Math.sin(curlAngle) * 0.48 * dt;

        pos[i * 3 + 0] += vel[i * 3 + 0] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;

        rot[i * 3 + 0] += rotVel[i * 3 + 0] * dt;
        rot[i * 3 + 1] += rotVel[i * 3 + 1] * dt;
        rot[i * 3 + 2] += rotVel[i * 3 + 2] * dt;

        // Expand rapidly as plume billows, then pinch out cleanly at tail of lifespan
        const expand = baseScale[i] + ageNorm * growth[i];
        const fadeOut = ageNorm > 0.72 ? Math.max(0, 1 - (ageNorm - 0.72) / 0.28) : 1;
        const s = Math.max(0.001, expand * fadeOut);

        tmpPos.set(pos[i * 3 + 0], pos[i * 3 + 1], pos[i * 3 + 2]);
        tmpEuler.set(rot[i * 3 + 0], rot[i * 3 + 1], rot[i * 3 + 2], 'YXZ');
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.set(s * 1.12, s * 0.86, s * 1.12);
      }

      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      mesh.setMatrixAt(i, tmpMat);
    }

    if (anyActive || cursor > 0) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  const clear = () => {
    for (let i = 0; i < maxParticles; i++) {
      life[i] = 0;
      tmpMat.makeScale(0, 0, 0);
      mesh.setMatrixAt(i, tmpMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  const setQuality = (quality: ParticlesQualityLevel) => {
    activeQuality = quality;
    mat.opacity = quality === 'high' ? 0.58 : quality === 'medium' ? 0.50 : 0.42;
  };

  const dispose = () => {
    mesh.removeFromParent();
    geo.dispose();
    mat.dispose();
    smokeTex?.dispose();
  };

  return {
    mesh,
    spawn,
    update,
    clear,
    setQuality,
    dispose,
  };
}
