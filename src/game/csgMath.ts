import * as THREE from 'three';

export type PrimitiveShapeKind =
  | 'block'
  | 'wedge'
  | 'corner-wedge'
  | 'cylinder'
  | 'sphere'
  | 'cone'
  | 'disk'
  | 'torus'
  | 'truss';

export interface PrimitiveShapeSpec {
  assetId: string;
  kind: PrimitiveShapeKind;
  name: string;
  shortLabel: string;
  previewColorHex: string;
  defaultScale: [number, number, number];
}

export const PRIMITIVE_SHAPE_SPECS: PrimitiveShapeSpec[] = [
  {
    assetId: 'primitive:block',
    kind: 'block',
    name: 'Block Part',
    shortLabel: 'Block',
    previewColorHex: '#94a3b8',
    defaultScale: [4, 2, 4],
  },
  {
    assetId: 'primitive:wedge',
    kind: 'wedge',
    name: 'Wedge Ramp',
    shortLabel: 'Wedge',
    previewColorHex: '#cbd5e1',
    defaultScale: [4, 2, 6],
  },
  {
    assetId: 'primitive:corner-wedge',
    kind: 'corner-wedge',
    name: 'Corner Wedge',
    shortLabel: 'Corner',
    previewColorHex: '#e2e8f0',
    defaultScale: [4, 2, 4],
  },
  {
    assetId: 'primitive:cylinder',
    kind: 'cylinder',
    name: 'Cylinder Part',
    shortLabel: 'Cylinder',
    previewColorHex: '#a8a29e',
    defaultScale: [3, 4, 3],
  },
  {
    assetId: 'primitive:sphere',
    kind: 'sphere',
    name: 'Sphere Part',
    shortLabel: 'Sphere',
    previewColorHex: '#d6d3d1',
    defaultScale: [3, 3, 3],
  },
  {
    assetId: 'primitive:cone',
    kind: 'cone',
    name: 'Cone Part',
    shortLabel: 'Cone',
    previewColorHex: '#fca5a5',
    defaultScale: [3, 4, 3],
  },
  {
    assetId: 'primitive:disk',
    kind: 'disk',
    name: 'Circle / Disk',
    shortLabel: 'Circle',
    previewColorHex: '#7dd3fc',
    defaultScale: [6, 0.4, 6],
  },
  {
    assetId: 'primitive:torus',
    kind: 'torus',
    name: 'Arch / Ring',
    shortLabel: 'Ring',
    previewColorHex: '#fdba74',
    defaultScale: [4, 4, 1.4],
  },
  {
    assetId: 'primitive:truss',
    kind: 'truss',
    name: 'Truss Beam',
    shortLabel: 'Truss',
    previewColorHex: '#eab308',
    defaultScale: [2, 6, 2],
  },
];

export function isPrimitiveShapeAssetId(assetId: string): boolean {
  return assetId.startsWith('primitive:');
}

export function getPrimitiveShapeKind(assetId: string): PrimitiveShapeKind | null {
  if (!assetId.startsWith('primitive:')) return null;
  const raw = assetId.slice('primitive:'.length) as PrimitiveShapeKind;
  return PRIMITIVE_SHAPE_SPECS.some((s) => s.kind === raw) ? raw : 'block';
}

function pushTriangle(
  positions: number[],
  normals: number[],
  uvs: number[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  uva: [number, number],
  uvb: [number, number],
  uvc: [number, number]
): void {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];
  let nx = aby * acz - abz * acy;
  let ny = abz * acx - abx * acz;
  let nz = abx * acy - aby * acx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;

  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  uvs.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
}

function pushQuad(
  positions: number[],
  normals: number[],
  uvs: number[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
  uSpan = 1,
  vSpan = 1
): void {
  pushTriangle(positions, normals, uvs, a, b, c, [0, 0], [uSpan, 0], [uSpan, vSpan]);
  pushTriangle(positions, normals, uvs, a, c, d, [0, 0], [uSpan, vSpan], [0, vSpan]);
}

function buildWedgeGeometry(): THREE.BufferGeometry {
  // Unit wedge (-0.5..0.5 on XYZ): back face at z=+0.5 vertical, slope goes from (y=-0.5, z=-0.5) up to (y=+0.5, z=+0.5)
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const flb: [number, number, number] = [-0.5, -0.5, -0.5];
  const frb: [number, number, number] = [0.5, -0.5, -0.5];
  const blb: [number, number, number] = [-0.5, -0.5, 0.5];
  const brb: [number, number, number] = [0.5, -0.5, 0.5];
  const blt: [number, number, number] = [-0.5, 0.5, 0.5];
  const brt: [number, number, number] = [0.5, 0.5, 0.5];

  // Bottom face (-Y)
  pushQuad(pos, norm, uv, blb, brb, frb, flb);
  // Back face (+Z)
  pushQuad(pos, norm, uv, blb, blt, brt, brb);
  // Sloped top face
  pushQuad(pos, norm, uv, flb, frb, brt, blt);
  // Left triangle (-X)
  pushTriangle(pos, norm, uv, blb, flb, blt, [0, 0], [1, 0], [0, 1]);
  // Right triangle (+X)
  pushTriangle(pos, norm, uv, frb, brb, brt, [0, 0], [1, 0], [1, 1]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

function buildCornerWedgeGeometry(): THREE.BufferGeometry {
  // Unit corner wedge: square base at y=-0.5, vertical corner apex at (+0.5, +0.5, +0.5)
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const fl: [number, number, number] = [-0.5, -0.5, -0.5];
  const fr: [number, number, number] = [0.5, -0.5, -0.5];
  const br: [number, number, number] = [0.5, -0.5, 0.5];
  const bl: [number, number, number] = [-0.5, -0.5, 0.5];
  const top: [number, number, number] = [0.5, 0.5, 0.5];

  // Bottom face (-Y)
  pushQuad(pos, norm, uv, bl, br, fr, fl);
  // Back triangle (+Z)
  pushTriangle(pos, norm, uv, bl, top, br, [0, 0], [1, 1], [1, 0]);
  // Right triangle (+X)
  pushTriangle(pos, norm, uv, br, top, fr, [0, 0], [0, 1], [1, 0]);
  // Diagonal slope 1 (-Z/front-left)
  pushTriangle(pos, norm, uv, fl, fr, top, [0, 0], [1, 0], [1, 1]);
  // Diagonal slope 2 (-X/left-back)
  pushTriangle(pos, norm, uv, bl, fl, top, [0, 0], [1, 0], [1, 1]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

function mergeSimpleBoxParts(boxes: Array<{ pos: [number, number, number]; size: [number, number, number] }>): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const base = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const posAttr = base.getAttribute('position');
  const normAttr = base.getAttribute('normal');
  const uvAttr = base.getAttribute('uv');

  for (const box of boxes) {
    for (let i = 0; i < posAttr.count; i++) {
      positions.push(
        posAttr.getX(i) * box.size[0] + box.pos[0],
        posAttr.getY(i) * box.size[1] + box.pos[1],
        posAttr.getZ(i) * box.size[2] + box.pos[2]
      );
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      uvs.push(uvAttr.getX(i), uvAttr.getY(i));
    }
  }
  base.dispose();
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return merged;
}

function buildTrussGeometry(): THREE.BufferGeometry {
  // Structural unit box frame (-0.5..0.5) with 4 corner posts + top/bottom/mid rings
  const t = 0.14;
  const o = 0.5 - t * 0.5;
  const boxes: Array<{ pos: [number, number, number]; size: [number, number, number] }> = [
    // 4 corner vertical posts
    { pos: [-o, 0, -o], size: [t, 1, t] },
    { pos: [o, 0, -o], size: [t, 1, t] },
    { pos: [-o, 0, o], size: [t, 1, t] },
    { pos: [o, 0, o], size: [t, 1, t] },
  ];
  for (const y of [-o, 0, o]) {
    boxes.push(
      { pos: [0, y, -o], size: [1, t, t] },
      { pos: [0, y, o], size: [1, t, t] },
      { pos: [-o, y, 0], size: [t, t, 1] },
      { pos: [o, y, 0], size: [t, t, 1] }
    );
  }
  return mergeSimpleBoxParts(boxes);
}

/**
 * Builds a clean, UV-mapped unit BufferGeometry centered at origin (-0.5..0.5 bounds)
 * for any integrated Map Studio shape primitive.
 */
export function buildPrimitiveShapeGeometry(
  kind: PrimitiveShapeKind,
  segments = 24
): THREE.BufferGeometry {
  const seg = Math.max(8, Math.min(48, Math.round(segments)));
  switch (kind) {
    case 'wedge':
      return buildWedgeGeometry();
    case 'corner-wedge':
      return buildCornerWedgeGeometry();
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, seg, 1, false);
    case 'disk': {
      // Closed circular disk centered at origin (-0.5..0.5) with planar circular top/bottom UVs
      const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, Math.max(16, seg), 1, false);
      return cyl;
    }
    case 'sphere':
      return new THREE.SphereGeometry(0.5, seg, Math.max(8, Math.floor(seg * 0.75)));
    case 'cone':
      return new THREE.ConeGeometry(0.5, 1, seg, 1, false);
    case 'torus':
      return new THREE.TorusGeometry(0.36, 0.14, 12, seg);
    case 'truss':
      return buildTrussGeometry();
    case 'block':
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

// ---------------------------------------------------------------------------
// Self-contained BSP CSG Boolean Engine (Union, Intersect, Negate / Subtract)
// ---------------------------------------------------------------------------

const CSG_EPSILON = 1e-4;
const COPLANAR = 0;
const FRONT = 1;
const BACK = 2;
const SPANNING = 3;

interface CsgVertex {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  uv: THREE.Vector2;
}

function cloneCsgVertex(v: CsgVertex): CsgVertex {
  return {
    pos: v.pos.clone(),
    normal: v.normal.clone(),
    uv: v.uv.clone(),
  };
}

function flipCsgVertex(v: CsgVertex): CsgVertex {
  return {
    pos: v.pos.clone(),
    normal: v.normal.clone().negate(),
    uv: v.uv.clone(),
  };
}

function lerpCsgVertex(a: CsgVertex, b: CsgVertex, t: number): CsgVertex {
  const normal = a.normal.clone().lerp(b.normal, t);
  if (normal.lengthSq() > 1e-8) normal.normalize();
  return {
    pos: a.pos.clone().lerp(b.pos, t),
    normal,
    uv: a.uv.clone().lerp(b.uv, t),
  };
}

interface CsgPlane {
  normal: THREE.Vector3;
  w: number;
}

function makeCsgPlane(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): CsgPlane | null {
  const ab = b.clone().sub(a);
  const ac = c.clone().sub(a);
  const n = ab.cross(ac);
  const len = n.length();
  if (len <= 1e-7) return null;
  n.divideScalar(len);
  return { normal: n, w: n.dot(a) };
}

interface CsgPolygon {
  vertices: CsgVertex[];
  plane: CsgPlane;
}

function cloneCsgPolygon(poly: CsgPolygon): CsgPolygon {
  return {
    vertices: poly.vertices.map(cloneCsgVertex),
    plane: { normal: poly.plane.normal.clone(), w: poly.plane.w },
  };
}

function flipCsgPolygon(poly: CsgPolygon): CsgPolygon {
  return {
    vertices: poly.vertices.slice().reverse().map(flipCsgVertex),
    plane: { normal: poly.plane.normal.clone().negate(), w: -poly.plane.w },
  };
}

function splitCsgPolygon(
  plane: CsgPlane,
  polygon: CsgPolygon,
  coplanarFront: CsgPolygon[],
  coplanarBack: CsgPolygon[],
  front: CsgPolygon[],
  back: CsgPolygon[]
): void {
  let polygonType = 0;
  const types: number[] = [];
  for (let i = 0; i < polygon.vertices.length; i++) {
    const t = plane.normal.dot(polygon.vertices[i].pos) - plane.w;
    const type = t < -CSG_EPSILON ? BACK : t > CSG_EPSILON ? FRONT : COPLANAR;
    polygonType |= type;
    types.push(type);
  }

  switch (polygonType) {
    case COPLANAR: {
      if (plane.normal.dot(polygon.plane.normal) > 0) {
        coplanarFront.push(polygon);
      } else {
        coplanarBack.push(polygon);
      }
      break;
    }
    case FRONT: {
      front.push(polygon);
      break;
    }
    case BACK: {
      back.push(polygon);
      break;
    }
    case SPANNING: {
      const f: CsgVertex[] = [];
      const b: CsgVertex[] = [];
      const count = polygon.vertices.length;
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count;
        const ti = types[i];
        const tj = types[j];
        const vi = polygon.vertices[i];
        const vj = polygon.vertices[j];
        if (ti !== BACK) f.push(vi);
        if (ti !== FRONT) b.push(ti !== BACK ? cloneCsgVertex(vi) : vi);
        if ((ti | tj) === SPANNING) {
          const denom = plane.normal.dot(vj.pos.clone().sub(vi.pos));
          if (Math.abs(denom) > 1e-8) {
            const t = (plane.w - plane.normal.dot(vi.pos)) / denom;
            const v = lerpCsgVertex(vi, vj, Math.max(0, Math.min(1, t)));
            f.push(v);
            b.push(cloneCsgVertex(v));
          }
        }
      }
      if (f.length >= 3) {
        const p = makeCsgPlane(f[0].pos, f[1].pos, f[2].pos) ?? polygon.plane;
        front.push({ vertices: f, plane: { normal: p.normal.clone(), w: p.w } });
      }
      if (b.length >= 3) {
        const p = makeCsgPlane(b[0].pos, b[1].pos, b[2].pos) ?? polygon.plane;
        back.push({ vertices: b, plane: { normal: p.normal.clone(), w: p.w } });
      }
      break;
    }
  }
}

class CsgBspNode {
  plane: CsgPlane | null = null;
  front: CsgBspNode | null = null;
  back: CsgBspNode | null = null;
  polygons: CsgPolygon[] = [];

  constructor(polygons?: CsgPolygon[]) {
    if (polygons && polygons.length > 0) {
      this.build(polygons);
    }
  }

  clone(): CsgBspNode {
    const node = new CsgBspNode();
    node.plane = this.plane
      ? { normal: this.plane.normal.clone(), w: this.plane.w }
      : null;
    node.polygons = this.polygons.map(cloneCsgPolygon);
    node.front = this.front ? this.front.clone() : null;
    node.back = this.back ? this.back.clone() : null;
    return node;
  }

  invert(): void {
    const stack: CsgBspNode[] = [this];
    while (stack.length > 0) {
      const node = stack.pop()!;
      for (let i = 0; i < node.polygons.length; i++) {
        node.polygons[i] = flipCsgPolygon(node.polygons[i]);
      }
      if (node.plane) {
        node.plane.normal.negate();
        node.plane.w = -node.plane.w;
      }
      const tmp = node.front;
      node.front = node.back;
      node.back = tmp;
      if (node.front) stack.push(node.front);
      if (node.back) stack.push(node.back);
    }
  }

  clipPolygons(polygons: CsgPolygon[]): CsgPolygon[] {
    if (!this.plane) return polygons.slice();
    let front: CsgPolygon[] = [];
    let back: CsgPolygon[] = [];
    for (let i = 0; i < polygons.length; i++) {
      splitCsgPolygon(this.plane, polygons[i], front, back, front, back);
    }
    if (this.front) front = this.front.clipPolygons(front);
    if (this.back) back = this.back.clipPolygons(back);
    else back = [];
    return front.concat(back);
  }

  clipTo(bsp: CsgBspNode): void {
    const stack: CsgBspNode[] = [this];
    while (stack.length > 0) {
      const node = stack.pop()!;
      node.polygons = bsp.clipPolygons(node.polygons);
      if (node.front) stack.push(node.front);
      if (node.back) stack.push(node.back);
    }
  }

  allPolygons(): CsgPolygon[] {
    const result: CsgPolygon[] = [];
    const stack: CsgBspNode[] = [this];
    while (stack.length > 0) {
      const node = stack.pop()!;
      for (let i = 0; i < node.polygons.length; i++) {
        result.push(node.polygons[i]);
      }
      if (node.front) stack.push(node.front);
      if (node.back) stack.push(node.back);
    }
    return result;
  }

  build(inputPolygons: CsgPolygon[]): void {
    const queue: Array<{ node: CsgBspNode; list: CsgPolygon[]; depth: number }> = [
      { node: this, list: inputPolygons, depth: 0 },
    ];
    while (queue.length > 0) {
      const { node, list, depth } = queue.pop()!;
      if (list.length === 0) continue;
      if (depth > 80) {
        node.polygons.push(...list);
        continue;
      }
      // Pick middle polygon to avoid worst-case linear BSP chains on strips
      const pivotIdx = Math.floor(list.length / 2);
      if (!node.plane) {
        const p = list[pivotIdx].plane;
        node.plane = { normal: p.normal.clone(), w: p.w };
      }
      const front: CsgPolygon[] = [];
      const back: CsgPolygon[] = [];
      for (let i = 0; i < list.length; i++) {
        splitCsgPolygon(
          node.plane,
          list[i],
          node.polygons,
          node.polygons,
          front,
          back
        );
      }
      if (front.length > 0) {
        if (!node.front) node.front = new CsgBspNode();
        queue.push({ node: node.front, list: front, depth: depth + 1 });
      }
      if (back.length > 0) {
        if (!node.back) node.back = new CsgBspNode();
        queue.push({ node: node.back, list: back, depth: depth + 1 });
      }
    }
  }
}

function geometryToCsgPolygons(
  geometry: THREE.BufferGeometry,
  worldMatrix?: THREE.Matrix4
): CsgPolygon[] {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const posAttr = geo.getAttribute('position');
  if (!posAttr) {
    if (geo !== geometry) geo.dispose();
    return [];
  }
  const normAttr = geo.getAttribute('normal');
  const uvAttr = geo.getAttribute('uv');

  const normalMat = worldMatrix
    ? new THREE.Matrix3().getNormalMatrix(worldMatrix)
    : null;
  const detSign = worldMatrix && worldMatrix.determinant() < 0 ? -1 : 1;

  const polygons: CsgPolygon[] = [];
  for (let i = 0; i + 2 < posAttr.count; i += 3) {
    const verts: CsgVertex[] = [];
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      const pos = new THREE.Vector3(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
      if (worldMatrix) pos.applyMatrix4(worldMatrix);

      const normal = normAttr
        ? new THREE.Vector3(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx))
        : new THREE.Vector3(0, 1, 0);
      if (normalMat) {
        normal.applyMatrix3(normalMat);
      }
      if (normal.lengthSq() > 1e-8) normal.normalize();

      const uv = uvAttr
        ? new THREE.Vector2(uvAttr.getX(idx), uvAttr.getY(idx))
        : new THREE.Vector2(pos.x * 0.25, pos.z * 0.25);

      verts.push({ pos, normal, uv });
    }
    if (detSign < 0) {
      verts.reverse();
    }
    const plane = makeCsgPlane(verts[0].pos, verts[1].pos, verts[2].pos);
    if (!plane) continue;
    // Keep face normals aligned if source geometry lacked vertex normals
    if (!normAttr) {
      for (const v of verts) v.normal.copy(plane.normal);
    }
    polygons.push({ vertices: verts, plane });
  }
  if (geo !== geometry) geo.dispose();
  return polygons;
}

function csgPolygonsToBakedData(polygons: CsgPolygon[]): {
  positions: number[];
  normals: number[];
  uvs: number[];
  center: [number, number, number];
} {
  const rawPos: number[] = [];
  const rawNorm: number[] = [];
  const rawUv: number[] = [];

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (let p = 0; p < polygons.length; p++) {
    const poly = polygons[p];
    const verts = poly.vertices;
    if (verts.length < 3) continue;
    for (let i = 2; i < verts.length; i++) {
      const tri = [verts[0], verts[i - 1], verts[i]];
      for (const v of tri) {
        rawPos.push(v.pos.x, v.pos.y, v.pos.z);
        rawNorm.push(v.normal.x, v.normal.y, v.normal.z);
        rawUv.push(v.uv.x, v.uv.y);
        if (v.pos.x < minX) minX = v.pos.x;
        if (v.pos.y < minY) minY = v.pos.y;
        if (v.pos.z < minZ) minZ = v.pos.z;
        if (v.pos.x > maxX) maxX = v.pos.x;
        if (v.pos.y > maxY) maxY = v.pos.y;
        if (v.pos.z > maxZ) maxZ = v.pos.z;
      }
    }
  }

  if (rawPos.length === 0) {
    return { positions: [], normals: [], uvs: [], center: [0, 0, 0] };
  }

  const cx = Number(((minX + maxX) * 0.5).toFixed(4));
  const cy = Number(((minY + maxY) * 0.5).toFixed(4));
  const cz = Number(((minZ + maxZ) * 0.5).toFixed(4));

  const positions = new Array<number>(rawPos.length);
  for (let i = 0; i < rawPos.length; i += 3) {
    positions[i] = Number((rawPos[i] - cx).toFixed(4));
    positions[i + 1] = Number((rawPos[i + 1] - cy).toFixed(4));
    positions[i + 2] = Number((rawPos[i + 2] - cz).toFixed(4));
  }
  const normals = rawNorm.map((n) => Number(n.toFixed(4)));
  const uvs = rawUv.map((u) => Number(u.toFixed(4)));

  return { positions, normals, uvs, center: [cx, cy, cz] };
}

function csgUnionNodes(a: CsgBspNode, b: CsgBspNode): CsgBspNode {
  const ac = a.clone();
  const bc = b.clone();
  ac.clipTo(bc);
  bc.clipTo(ac);
  bc.invert();
  bc.clipTo(ac);
  bc.invert();
  ac.build(bc.allPolygons());
  return ac;
}

function csgSubtractNodes(a: CsgBspNode, b: CsgBspNode): CsgBspNode {
  const ac = a.clone();
  const bc = b.clone();
  ac.invert();
  ac.clipTo(bc);
  bc.clipTo(ac);
  bc.invert();
  bc.clipTo(ac);
  bc.invert();
  ac.build(bc.allPolygons());
  ac.invert();
  return ac;
}

function csgIntersectNodes(a: CsgBspNode, b: CsgBspNode): CsgBspNode {
  const ac = a.clone();
  const bc = b.clone();
  ac.invert();
  bc.clipTo(ac);
  bc.invert();
  ac.clipTo(bc);
  bc.clipTo(ac);
  ac.build(bc.allPolygons());
  ac.invert();
  return ac;
}

export type CsgOperationKind = 'union' | 'intersect' | 'subtract';

export interface CsgOperandInput {
  geometry: THREE.BufferGeometry;
  worldMatrix: THREE.Matrix4;
  negated?: boolean;
}

export interface CsgOperationResult {
  positions: number[];
  normals: number[];
  uvs: number[];
  center: [number, number, number];
  triangleCount: number;
}

/**
 * Executes CSG boolean combinations across 1+ solid operands and optional negated cutter operands.
 * Follows Roblox Studio semantics:
 *  - 'union': combines all solids via Union, then subtracts any negated operands.
 *  - 'intersect': intersects all solids sequentially (subtracting any negated operands afterward).
 *  - 'subtract': subtracts operands 2..N from operand 1.
 */
export function executeCsgOperation(
  operands: CsgOperandInput[],
  operation: CsgOperationKind
): CsgOperationResult | null {
  const solids: CsgBspNode[] = [];
  const cutters: CsgBspNode[] = [];

  for (let i = 0; i < operands.length; i++) {
    const op = operands[i];
    const polys = geometryToCsgPolygons(op.geometry, op.worldMatrix);
    if (polys.length === 0) continue;
    const node = new CsgBspNode(polys);
    if (operation === 'subtract') {
      if (i === 0 && !op.negated) solids.push(node);
      else cutters.push(node);
    } else if (op.negated) {
      cutters.push(node);
    } else {
      solids.push(node);
    }
  }

  if (solids.length === 0) return null;
  if (solids.length + cutters.length < 2) return null;

  let acc = solids[0];
  for (let i = 1; i < solids.length; i++) {
    acc =
      operation === 'intersect'
        ? csgIntersectNodes(acc, solids[i])
        : csgUnionNodes(acc, solids[i]);
  }
  for (let i = 0; i < cutters.length; i++) {
    acc = csgSubtractNodes(acc, cutters[i]);
  }

  const outPolys = acc.allPolygons();
  const baked = csgPolygonsToBakedData(outPolys);
  if (baked.positions.length < 9) return null;
  return {
    positions: baked.positions,
    normals: baked.normals,
    uvs: baked.uvs,
    center: baked.center,
    triangleCount: Math.floor(baked.positions.length / 9),
  };
}

export function buildBufferGeometryFromBakedCsg(baked: {
  positions: number[];
  normals: number[];
  uvs: number[];
}): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(baked.positions, 3));
  if (baked.normals.length === baked.positions.length) {
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(baked.normals, 3));
  } else {
    geo.computeVertexNormals();
  }
  if (baked.uvs.length === (baked.positions.length / 3) * 2) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(baked.uvs, 2));
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Extracts a merged single BufferGeometry in local space from any Object3D hierarchy
 * (useful for converting Map Studio built-in props or imported meshes into CSG operands).
 */
export function extractMergedGeometryFromObject3D(root: THREE.Object3D): THREE.BufferGeometry | null {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const relMat = new THREE.Matrix4();
  const normMat = new THREE.Matrix3();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const rawGeo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const posAttr = rawGeo.getAttribute('position');
    if (!posAttr) {
      if (rawGeo !== m.geometry) rawGeo.dispose();
      return;
    }
    const normAttr = rawGeo.getAttribute('normal');
    const uvAttr = rawGeo.getAttribute('uv');
    relMat.multiplyMatrices(invRoot, m.matrixWorld);
    normMat.getNormalMatrix(relMat);
    const detFlip = relMat.determinant() < 0;

    for (let i = 0; i + 2 < posAttr.count; i += 3) {
      const order = detFlip ? [i, i + 2, i + 1] : [i, i + 1, i + 2];
      for (const idx of order) {
        p.set(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx)).applyMatrix4(relMat);
        positions.push(p.x, p.y, p.z);
        if (normAttr) {
          n.set(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx)).applyMatrix3(normMat);
          if (n.lengthSq() > 1e-8) n.normalize();
        } else {
          n.set(0, 1, 0);
        }
        normals.push(n.x, n.y, n.z);
        if (uvAttr) {
          uvs.push(uvAttr.getX(idx), uvAttr.getY(idx));
        } else {
          uvs.push(p.x * 0.25, p.z * 0.25);
        }
      }
    }
    if (rawGeo !== m.geometry) rawGeo.dispose();
  });

  if (positions.length < 9) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}
