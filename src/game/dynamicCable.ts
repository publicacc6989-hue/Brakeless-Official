import * as THREE from 'three';
import {
  CableColliderCapsule,
  CableCollisionOptions,
  resolveCableSpineFrameCollisions,
} from './cableCollisionMath';

const _tan0 = new THREE.Vector3();
const _tan1 = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _prevTan = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _binormal = new THREE.Vector3();
const _rotQuat = new THREE.Quaternion();
const _rotAxis = new THREE.Vector3();
const _upRef = new THREE.Vector3(0, 1, 0);
const _sideRef = new THREE.Vector3(1, 0, 0);
const _ringDir = new THREE.Vector3();

/**
 * Pre-allocated dynamic Cubic Bezier tube mesh (zero per-frame allocations).
 * Smoothly connects two moving endpoints (e.g. steering handlebar levers <-> stationary frame ports)
 * using parallel-transport Frenet frames and optional frame/fork capsule collision push-out.
 */
export class DynamicBezierCable {
  public readonly mesh: THREE.Mesh;
  public readonly geometry: THREE.BufferGeometry;
  private readonly tubularSegments: number;
  private readonly radialSegments: number;
  private readonly radius: number;
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly normAttr: THREE.BufferAttribute;
  private readonly spinePoints: THREE.Vector3[];

  constructor(
    material: THREE.Material,
    radius = 0.0026,
    tubularSegments = 20,
    radialSegments = 6,
    disposables?: Array<{ dispose: () => void }>
  ) {
    this.radius = radius;
    this.tubularSegments = Math.max(4, tubularSegments);
    this.radialSegments = Math.max(4, radialSegments);

    const ringCount = this.tubularSegments + 1;
    const vertsPerRing = this.radialSegments + 1;
    const vertCount = ringCount * vertsPerRing;

    this.positions = new Float32Array(vertCount * 3);
    this.normals = new Float32Array(vertCount * 3);
    this.spinePoints = Array.from({ length: ringCount }, () => new THREE.Vector3());

    const indices: number[] = [];
    for (let i = 0; i < this.tubularSegments; i++) {
      for (let j = 0; j < this.radialSegments; j++) {
        const a = i * vertsPerRing + j;
        const b = (i + 1) * vertsPerRing + j;
        const c = (i + 1) * vertsPerRing + (j + 1);
        const d = i * vertsPerRing + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.normAttr = new THREE.BufferAttribute(this.normals, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.normAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('normal', this.normAttr);
    this.geometry.setIndex(indices);

    if (disposables) disposables.push(this.geometry);

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
  }

  public update(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3,
    colliders?: readonly CableColliderCapsule[],
    collisionOptions?: CableCollisionOptions
  ): void {
    const segs = this.tubularSegments;
    const radSegs = this.radialSegments;
    const vertsPerRing = radSegs + 1;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const u = 1 - t;
      const uu = u * u;
      const tt = t * t;

      const b0 = uu * u;
      const b1 = 3 * uu * t;
      const b2 = 3 * u * tt;
      const b3 = tt * t;
      this.spinePoints[i].set(
        b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
        b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
        b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z
      );
    }

    const hasColliders = colliders !== undefined && colliders.length > 0;
    if (hasColliders) {
      resolveCableSpineFrameCollisions(
        this.spinePoints,
        this.radius,
        colliders,
        collisionOptions
      );
    }

    for (let i = 0; i <= segs; i++) {
      const pt = this.spinePoints[i];
      if (hasColliders) {
        if (i === 0) {
          _tangent.subVectors(this.spinePoints[1], this.spinePoints[0]);
        } else if (i === segs) {
          _tangent.subVectors(this.spinePoints[segs], this.spinePoints[segs - 1]);
        } else {
          _tangent.subVectors(this.spinePoints[i + 1], this.spinePoints[i - 1]);
        }
      } else {
        const t = i / segs;
        const u = 1 - t;
        const d0 = 3 * u * u;
        const d1 = 6 * u * t;
        const d2 = 3 * t * t;
        _tangent.set(
          d0 * (p1.x - p0.x) + d1 * (p2.x - p1.x) + d2 * (p3.x - p2.x),
          d0 * (p1.y - p0.y) + d1 * (p2.y - p1.y) + d2 * (p3.y - p2.y),
          d0 * (p1.z - p0.z) + d1 * (p2.z - p1.z) + d2 * (p3.z - p2.z)
        );
      }

      if (_tangent.lengthSq() < 1e-10) {
        _tangent.subVectors(p3, p0);
        if (_tangent.lengthSq() < 1e-10) _tangent.set(0, 1, 0);
      }
      _tangent.normalize();

      if (i === 0) {
        const ref = Math.abs(_tangent.y) < 0.9 ? _upRef : _sideRef;
        _normal.crossVectors(_tangent, ref).normalize();
        _binormal.crossVectors(_tangent, _normal).normalize();
      } else {
        _rotAxis.crossVectors(_prevTan, _tangent);
        const axisLen = _rotAxis.length();
        if (axisLen > 1e-5) {
          _rotAxis.divideScalar(axisLen);
          const dot = Math.max(-1, Math.min(1, _prevTan.dot(_tangent)));
          const angle = Math.acos(dot);
          _rotQuat.setFromAxisAngle(_rotAxis, angle);
          _normal.applyQuaternion(_rotQuat).normalize();
        }
        _binormal.crossVectors(_tangent, _normal).normalize();
      }
      _prevTan.copy(_tangent);

      for (let j = 0; j <= radSegs; j++) {
        const theta = (j / radSegs) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        _ringDir.set(
          _normal.x * cosT + _binormal.x * sinT,
          _normal.y * cosT + _binormal.y * sinT,
          _normal.z * cosT + _binormal.z * sinT
        );

        const idx = (i * vertsPerRing + j) * 3;
        this.normals[idx] = _ringDir.x;
        this.normals[idx + 1] = _ringDir.y;
        this.normals[idx + 2] = _ringDir.z;

        this.positions[idx] = pt.x + this.radius * _ringDir.x;
        this.positions[idx + 1] = pt.y + this.radius * _ringDir.y;
        this.positions[idx + 2] = pt.z + this.radius * _ringDir.z;
      }
    }

    this.posAttr.needsUpdate = true;
    this.normAttr.needsUpdate = true;
  }

  /**
   * Convenience update from endpoint positions + leaving/arriving tangent directions.
   * Handle length scales smoothly with endpoint distance so cables keep a natural loop.
   */
  public updateFromTangents(
    start: THREE.Vector3,
    startDir: THREE.Vector3,
    startHandleScale: number,
    end: THREE.Vector3,
    endDir: THREE.Vector3,
    endHandleScale: number,
    colliders?: readonly CableColliderCapsule[],
    collisionOptions?: CableCollisionOptions
  ): void {
    const dist = Math.max(0.05, start.distanceTo(end));
    _tan0.copy(startDir).normalize().multiplyScalar(dist * startHandleScale).add(start);
    _tan1.copy(endDir).normalize().multiplyScalar(dist * endHandleScale).add(end);
    this.update(start, _tan0, _tan1, end, colliders, collisionOptions);
  }
}
