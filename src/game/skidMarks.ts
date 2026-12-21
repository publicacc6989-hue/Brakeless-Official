import * as THREE from 'three';

export interface SkidRibbonOptions {
  maxQuads?: number;
  halfWidth?: number;
  minStepDist?: number;
  maxStepDist?: number;
  yOffset?: number;
}

/**
 * Pure geometry ring-buffer writer for a continuous, world-anchored tire skid ribbon.
 * Each added rear-tire contact point extends the ribbon along its actual world travel vector
 * rather than stamping overlapping rectangles aligned to bike yaw.
 */
export class SkidRibbonBuffer {
  public readonly maxQuads: number;
  public readonly halfWidth: number;
  public readonly minStepDist: number;
  public readonly maxStepDist: number;
  public readonly yOffset: number;
  public readonly positions: Float32Array;
  public readonly uvs: Float32Array;

  public quadCursor = 0;
  public totalQuadsWritten = 0;
  public strokeActive = false;
  public hasPrevEdge = false;

  private lastX = 0;
  private lastY = 0;
  private lastZ = 0;
  private prevLX = 0;
  private prevLY = 0;
  private prevLZ = 0;
  private prevRX = 0;
  private prevRY = 0;
  private prevRZ = 0;
  private prevDirX = 0;
  private prevDirZ = -1;
  private accumV = 0;

  constructor(opts: SkidRibbonOptions = {}) {
    this.maxQuads = opts.maxQuads ?? 1200;
    this.halfWidth = opts.halfWidth ?? 0.034;
    this.minStepDist = opts.minStepDist ?? 0.08;
    this.maxStepDist = opts.maxStepDist ?? 3.0;
    this.yOffset = opts.yOffset ?? 0.026;
    this.positions = new Float32Array(this.maxQuads * 6 * 3);
    this.uvs = new Float32Array(this.maxQuads * 6 * 2);
  }

  public clear(): void {
    this.quadCursor = 0;
    this.totalQuadsWritten = 0;
    this.strokeActive = false;
    this.hasPrevEdge = false;
    this.accumV = 0;
    this.positions.fill(0);
    this.uvs.fill(0);
  }

  public endStroke(): void {
    this.strokeActive = false;
    this.hasPrevEdge = false;
  }

  /**
   * Appends a rear-tire world contact sample.
   * Returns true if a new quad was written into the ring buffer.
   */
  public addPoint(x: number, y: number, z: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return false;
    }

    if (!this.strokeActive) {
      this.strokeActive = true;
      this.hasPrevEdge = false;
      this.lastX = x;
      this.lastY = y;
      this.lastZ = z;
      return false;
    }

    const dx = x - this.lastX;
    const dz = z - this.lastZ;
    const dist = Math.hypot(dx, dz);

    if (dist < this.minStepDist) {
      return false;
    }

    // Break stroke cleanly on world wrap / respawn jump instead of drawing across map
    if (dist > this.maxStepDist) {
      this.hasPrevEdge = false;
      this.lastX = x;
      this.lastY = y;
      this.lastZ = z;
      return false;
    }

    const invDist = 1 / dist;
    const dirX = dx * invDist;
    const dirZ = dz * invDist;

    // Perpendicular right vector in XZ plane: for forward -Z, right is +X
    const sideX = -dirZ * this.halfWidth;
    const sideZ = dirX * this.halfWidth;

    const currLX = x - sideX;
    const currLY = y + this.yOffset;
    const currLZ = z - sideZ;
    const currRX = x + sideX;
    const currRY = y + this.yOffset;
    const currRZ = z + sideZ;

    // Reuse exact previous edge vertices so consecutive quads stitch seamlessly
    // with zero gaps, zero overlap, and zero yaw snapping.
    const canStitch =
      this.hasPrevEdge && this.prevDirX * dirX + this.prevDirZ * dirZ >= 0.25;

    const p0LX = canStitch ? this.prevLX : this.lastX - sideX;
    const p0LY = canStitch ? this.prevLY : this.lastY + this.yOffset;
    const p0LZ = canStitch ? this.prevLZ : this.lastZ - sideZ;
    const p0RX = canStitch ? this.prevRX : this.lastX + sideX;
    const p0RY = canStitch ? this.prevRY : this.lastY + this.yOffset;
    const p0RZ = canStitch ? this.prevRZ : this.lastZ + sideZ;

    const v0 = this.accumV;
    const v1 = v0 + dist * 1.4;
    this.accumV = v1 > 100 ? v1 - 100 : v1;

    const pBase = this.quadCursor * 18;
    const uBase = this.quadCursor * 12;

    // Triangle 1: L0, R0, L1
    this.positions[pBase + 0] = p0LX;
    this.positions[pBase + 1] = p0LY;
    this.positions[pBase + 2] = p0LZ;
    this.positions[pBase + 3] = p0RX;
    this.positions[pBase + 4] = p0RY;
    this.positions[pBase + 5] = p0RZ;
    this.positions[pBase + 6] = currLX;
    this.positions[pBase + 7] = currLY;
    this.positions[pBase + 8] = currLZ;

    // Triangle 2: R0, R1, L1
    this.positions[pBase + 9] = p0RX;
    this.positions[pBase + 10] = p0RY;
    this.positions[pBase + 11] = p0RZ;
    this.positions[pBase + 12] = currRX;
    this.positions[pBase + 13] = currRY;
    this.positions[pBase + 14] = currRZ;
    this.positions[pBase + 15] = currLX;
    this.positions[pBase + 16] = currLY;
    this.positions[pBase + 17] = currLZ;

    this.uvs[uBase + 0] = 0;
    this.uvs[uBase + 1] = v0;
    this.uvs[uBase + 2] = 1;
    this.uvs[uBase + 3] = v0;
    this.uvs[uBase + 4] = 0;
    this.uvs[uBase + 5] = v1;

    this.uvs[uBase + 6] = 1;
    this.uvs[uBase + 7] = v0;
    this.uvs[uBase + 8] = 1;
    this.uvs[uBase + 9] = v1;
    this.uvs[uBase + 10] = 0;
    this.uvs[uBase + 11] = v1;

    this.quadCursor = (this.quadCursor + 1) % this.maxQuads;
    this.totalQuadsWritten += 1;

    this.prevLX = currLX;
    this.prevLY = currLY;
    this.prevLZ = currLZ;
    this.prevRX = currRX;
    this.prevRY = currRY;
    this.prevRZ = currRZ;
    this.prevDirX = dirX;
    this.prevDirZ = dirZ;
    this.hasPrevEdge = true;
    this.lastX = x;
    this.lastY = y;
    this.lastZ = z;

    return true;
  }
}

function createSkidRibbonTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 64;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  for (let y = 0; y < h; y++) {
    const vNoise = 0.96 + 0.04 * Math.sin((y / h) * Math.PI * 4);
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const edgeDist = Math.min(u, 1 - u);
      const edgeFeather = Math.min(1, Math.max(0, edgeDist / 0.1));
      const smoothEdge = edgeFeather * edgeFeather * (3 - 2 * edgeFeather);
      // Subtle center rubber density so the streak reads like a single solid drawn tire mark
      const centerShade = 0.92 + 0.08 * (1 - Math.abs(u * 2 - 1));
      const alpha = Math.round(230 * smoothEdge * centerShade * vNoise);
      const idx = (y * w + x) * 4;
      data[idx + 0] = 8;
      data[idx + 1] = 8;
      data[idx + 2] = 10;
      data[idx + 3] = alpha;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface SkidMarkRibbon {
  mesh: THREE.Mesh;
  addPoint: (x: number, y: number, z: number) => void;
  endStroke: () => void;
  clear: () => void;
}

export function createSkidMarkRibbon(
  disposables: Array<{ dispose: () => void }>,
  opts: SkidRibbonOptions = {}
): SkidMarkRibbon {
  const buffer = new SkidRibbonBuffer(opts);
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(buffer.positions, 3);
  const uvAttr = new THREE.BufferAttribute(buffer.uvs, 2);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  uvAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', uvAttr);

  const tex = createSkidRibbonTexture();
  if (tex) disposables.push(tex);

  const mat = new THREE.MeshBasicMaterial({
    color: tex ? 0xffffff : 0x070709,
    map: tex,
    transparent: true,
    opacity: tex ? 0.88 : 0.76,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  disposables.push(geo, mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'SkidMarkRibbon';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;

  return {
    mesh,
    addPoint: (x, y, z) => {
      if (buffer.addPoint(x, y, z)) {
        posAttr.needsUpdate = true;
        uvAttr.needsUpdate = true;
      }
    },
    endStroke: () => {
      buffer.endStroke();
    },
    clear: () => {
      buffer.clear();
      posAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
    },
  };
}
