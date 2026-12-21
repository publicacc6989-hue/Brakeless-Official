import * as THREE from 'three';
import { JERSEY_DESIGNS, JerseyId } from './types';

export interface ProceduralTextures {
  roadColorMap: THREE.CanvasTexture;
  phHighwayRoadMap: THREE.CanvasTexture;
  manilaRoadColorMap: THREE.CanvasTexture;
  manilaFacadeMap: THREE.CanvasTexture;
  potholeMap: THREE.CanvasTexture;
  hazardStripeMap: THREE.CanvasTexture;
  workshopFloorMap: THREE.CanvasTexture;
  roadBumpMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates crisp 256x256 procedural cycling jersey texture (<= 1024px budget)
 * mapped cleanly around the human torso mesh.
 */
export function buildJerseyCanvasTexture(jerseyId: JerseyId): THREE.CanvasTexture {
  const design = JERSEY_DESIGNS.find((j) => j.id === jerseyId) ?? JERSEY_DESIGNS[0];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = design.primary;
  ctx.fillRect(0, 0, 256, 256);

  // Micro-weave athletic mesh texture
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = 0; y < 256; y += 6) {
    ctx.fillRect(0, y, 256, 1);
  }

  switch (design.pattern) {
    case 'chest-band': {
      ctx.fillStyle = design.secondary;
      ctx.fillRect(0, 82, 256, 46);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, 128, 256, 6);
      break;
    }
    case 'mondrian': {
      const blocks = [
        { x: 0, y: 20, w: 96, h: 74, c: '#ef4444' },
        { x: 96, y: 20, w: 72, h: 74, c: '#eab308' },
        { x: 168, y: 20, w: 88, h: 74, c: '#2563eb' },
        { x: 0, y: 94, w: 128, h: 64, c: '#f8fafc' },
        { x: 128, y: 94, w: 128, h: 64, c: '#111827' },
      ];
      for (const b of blocks) {
        ctx.fillStyle = b.c;
        ctx.fillRect(b.x, b.y, b.w, b.h);
      }
      ctx.fillStyle = '#09090b';
      ctx.fillRect(94, 0, 5, 256);
      ctx.fillRect(166, 0, 5, 256);
      ctx.fillRect(0, 92, 256, 5);
      break;
    }
    case 'diagonal': {
      ctx.fillStyle = design.secondary;
      ctx.beginPath();
      ctx.moveTo(-20, 180);
      ctx.lineTo(276, 30);
      ctx.lineTo(276, 86);
      ctx.lineTo(-20, 236);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'chevron': {
      ctx.fillStyle = design.secondary;
      for (const base of [64, 120]) {
        ctx.beginPath();
        ctx.moveTo(0, base);
        ctx.lineTo(128, base + 44);
        ctx.lineTo(256, base);
        ctx.lineTo(256, base + 22);
        ctx.lineTo(128, base + 66);
        ctx.lineTo(0, base + 22);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'polka': {
      ctx.fillStyle = design.secondary;
      for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 6; col++) {
          const cx = 22 + col * 42 + (row % 2 === 0 ? 0 : 21);
          const cy = 24 + row * 42;
          ctx.beginPath();
          ctx.arc(cx % 256, cy, 12, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'gradient': {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, design.primary);
      grad.addColorStop(1, design.secondary);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, 110, 256, 10);
      break;
    }
    case 'jeepney': {
      const stripeColors = ['#ef4444', '#facc15', '#22c55e', '#ffffff'];
      stripeColors.forEach((sc, idx) => {
        ctx.fillStyle = sc;
        ctx.fillRect(0, 48 + idx * 24, 256, 16);
      });
      break;
    }
    case 'grid': {
      ctx.strokeStyle = design.secondary;
      ctx.lineWidth = 3;
      for (let p = 0; p <= 256; p += 32) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(256, p);
        ctx.stroke();
      }
      break;
    }
    case 'tricolor': {
      ctx.fillStyle = design.secondary;
      ctx.fillRect(0, 68, 256, 18);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(0, 92, 256, 18);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(0, 116, 256, 18);
      break;
    }
    case 'rainbow': {
      const bands = ['#2563eb', '#dc2626', '#111827', '#facc15', '#16a34a'];
      bands.forEach((bc, i) => {
        ctx.fillStyle = bc;
        ctx.fillRect(0, 74 + i * 13, 256, 13);
      });
      break;
    }
    case 'checker': {
      ctx.fillStyle = design.secondary;
      for (let y = 0; y < 256; y += 32) {
        for (let x = 0; x < 256; x += 32) {
          if (((x / 32 + y / 32) & 1) === 0) {
            ctx.fillRect(x, y, 32, 32);
          }
        }
      }
      break;
    }
    case 'camo': {
      const camoCols = ['#18181b', '#3f3f46', '#71717a', '#166534'];
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = camoCols[i % camoCols.length];
        ctx.beginPath();
        ctx.ellipse(
          (i * 53) % 256,
          (i * 89) % 256,
          24 + (i % 18),
          14 + (i % 12),
          (i * 0.7) % Math.PI,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      break;
    }
    case 'bolt': {
      ctx.fillStyle = design.secondary;
      ctx.beginPath();
      ctx.moveTo(150, 12);
      ctx.lineTo(86, 118);
      ctx.lineTo(132, 118);
      ctx.lineTo(94, 240);
      ctx.lineTo(182, 102);
      ctx.lineTo(136, 102);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'splatter': {
      const cols = ['#2dd4bf', '#f472b6', '#facc15', '#ffffff'];
      for (let i = 0; i < 55; i++) {
        ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath();
        ctx.arc((i * 47 + 19) % 256, (i * 73 + 31) % 256, 5 + (i % 9), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'plaid': {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.52)';
      for (let x = 0; x < 256; x += 48) ctx.fillRect(x, 0, 12, 256);
      for (let y = 0; y < 256; y += 48) ctx.fillRect(0, y, 256, 12);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      for (let x = 22; x < 256; x += 48) ctx.fillRect(x, 0, 8, 256);
      break;
    }
  }

  // Front full-length zipper & collar trim
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.fillRect(126, 0, 4, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(0, 0, 256, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  // 1. Mountain Asphalt Road Texture (512x512, strictly <= 1024px)
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 512;
  roadCanvas.height = 512;
  const rctx = roadCanvas.getContext('2d')!;

  rctx.fillStyle = '#292a2e';
  rctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 32 + Math.floor(Math.random() * 28);
    rctx.fillStyle = `rgb(${shade},${shade},${shade + 2})`;
    rctx.fillRect(x, y, 2, 2);
  }

  rctx.fillStyle = 'rgba(16, 16, 19, 0.25)';
  rctx.fillRect(102, 0, 32, 512);
  rctx.fillRect(166, 0, 32, 512);
  rctx.fillRect(314, 0, 32, 512);
  rctx.fillRect(378, 0, 32, 512);

  rctx.fillStyle = '#e7e5e4';
  rctx.fillRect(22, 0, 10, 512);
  rctx.fillRect(480, 0, 10, 512);

  rctx.fillStyle = '#f59e0b';
  for (let y = 16; y < 512; y += 128) {
    rctx.fillRect(247, y, 7, 72);
    rctx.fillRect(258, y, 7, 72);
  }

  const roadColorMap = new THREE.CanvasTexture(roadCanvas);
  roadColorMap.colorSpace = THREE.SRGBColorSpace;
  roadColorMap.wrapS = THREE.ClampToEdgeWrapping;
  roadColorMap.wrapT = THREE.RepeatWrapping;
  roadColorMap.anisotropy = maxAnisotropy;

  // 1a-PH. Philippine 6-Lane Highway Texture (1024x512, strictly <= 1024px)
  const phCanvas = document.createElement('canvas');
  phCanvas.width = 1024;
  phCanvas.height = 512;
  const pctx = phCanvas.getContext('2d')!;

  pctx.fillStyle = '#2b2d31';
  pctx.fillRect(0, 0, 1024, 512);

  for (let i = 0; i < 11000; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 512;
    const shade = 34 + Math.floor(Math.random() * 26);
    pctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 2})`;
    pctx.fillRect(x, y, 2, 2);
  }

  pctx.fillStyle = 'rgba(18, 18, 22, 0.22)';
  const laneXs = [108, 250, 392, 632, 774, 916];
  for (const lx of laneXs) {
    pctx.fillRect(lx - 26, 0, 16, 512);
    pctx.fillRect(lx + 10, 0, 16, 512);
  }

  pctx.fillStyle = '#f5f5f4';
  pctx.fillRect(36, 0, 10, 512);
  pctx.fillRect(978, 0, 10, 512);

  pctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
  pctx.fillRect(0, 0, 36, 512);
  pctx.fillRect(988, 0, 36, 512);

  pctx.fillStyle = '#f59e0b';
  pctx.fillRect(502, 0, 7, 512);
  pctx.fillRect(515, 0, 7, 512);

  pctx.fillStyle = '#e7e5e4';
  const dividerXs = [182, 342, 682, 842];
  for (let y = 18; y < 512; y += 128) {
    for (const dx of dividerXs) {
      pctx.fillRect(dx - 4, y, 8, 66);
    }
  }

  const phHighwayRoadMap = new THREE.CanvasTexture(phCanvas);
  phHighwayRoadMap.colorSpace = THREE.SRGBColorSpace;
  phHighwayRoadMap.wrapS = THREE.ClampToEdgeWrapping;
  phHighwayRoadMap.wrapT = THREE.RepeatWrapping;
  phHighwayRoadMap.anisotropy = maxAnisotropy;

  // 1b. Manila 6-Lane Urban Highway Texture (512x512, <= 1024px)
  // World width = 18.6m (-9.3 .. +9.3), lane centers [-7.5, -4.8, -2.1, 2.1, 4.8, 7.5]
  const mRoadCanvas = document.createElement('canvas');
  mRoadCanvas.width = 512;
  mRoadCanvas.height = 512;
  const mctx = mRoadCanvas.getContext('2d')!;

  mctx.fillStyle = '#25272d';
  mctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 26 + Math.floor(Math.random() * 26);
    mctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    mctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire-wear tracks down all 6 highway lanes
  mctx.fillStyle = 'rgba(14, 15, 20, 0.24)';
  for (const lanePx of [50, 124, 198, 314, 388, 462]) {
    mctx.fillRect(lanePx - 14, 0, 9, 512);
    mctx.fillRect(lanePx + 5, 0, 9, 512);
  }

  // Painted yellow/black Manila concrete curb strips
  for (let y = 0; y < 512; y += 64) {
    const yellow = (y / 64) % 2 === 0;
    mctx.fillStyle = yellow ? '#eab308' : '#18181b';
    mctx.fillRect(0, y, 10, 64);
    mctx.fillRect(502, y, 10, 64);
  }

  // Outer shoulder lines & green cycling shoulder strips
  mctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
  mctx.fillRect(10, 0, 12, 512);
  mctx.fillRect(490, 0, 12, 512);
  mctx.fillStyle = '#e5e7eb';
  mctx.fillRect(10, 0, 4, 512);
  mctx.fillRect(498, 0, 4, 512);

  // Manila yellow solid double center median line
  mctx.fillStyle = '#facc15';
  mctx.fillRect(247, 0, 6, 512);
  mctx.fillRect(259, 0, 6, 512);

  // Dashed lane lines separating 3 oncoming lanes (left) & 3 forward lanes (right)
  mctx.fillStyle = '#e5e7eb';
  const manilaDividerXs = [87, 161, 351, 425];
  for (let y = 16; y < 512; y += 128) {
    for (const dx of manilaDividerXs) {
      mctx.fillRect(dx - 3, y, 6, 66);
    }
  }

  const manilaRoadColorMap = new THREE.CanvasTexture(mRoadCanvas);
  manilaRoadColorMap.colorSpace = THREE.SRGBColorSpace;
  manilaRoadColorMap.wrapS = THREE.ClampToEdgeWrapping;
  manilaRoadColorMap.wrapT = THREE.RepeatWrapping;
  manilaRoadColorMap.anisotropy = maxAnisotropy;

  // 1c. Manila High-Rise Condominium & Commercial Facade (256x512, <= 1024px)
  const facCanvas = document.createElement('canvas');
  facCanvas.width = 256;
  facCanvas.height = 512;
  const fctx = facCanvas.getContext('2d')!;
  fctx.fillStyle = '#2d333d';
  fctx.fillRect(0, 0, 256, 512);
  fctx.fillStyle = '#202630';
  for (let y = 0; y < 512; y += 48) {
    fctx.fillRect(0, y, 256, 4);
  }
  for (let row = 0; row < 8; row++) {
    const wy = 16 + row * 50;
    for (let col = 0; col < 4; col++) {
      const wx = 14 + col * 60;
      const lit = (row * 5 + col * 3) % 4 === 0 || (row + col) % 5 === 1;
      fctx.fillStyle = '#141923';
      fctx.fillRect(wx - 2, wy - 2, 44, 34);
      fctx.fillStyle = lit ? '#fde68a' : '#334155';
      fctx.fillRect(wx + 2, wy + 2, 36, 26);
      // AC unit louver detail
      fctx.fillStyle = '#64748b';
      fctx.fillRect(wx + 26, wy + 18, 10, 8);
    }
  }
  // Ground-floor sari-sari / convenience awning & signage
  fctx.fillStyle = '#ef4444';
  fctx.fillRect(8, 424, 240, 14);
  fctx.fillStyle = '#fef3c7';
  fctx.fillRect(14, 442, 228, 62);
  fctx.fillStyle = '#0f172a';
  fctx.fillRect(98, 448, 56, 56);

  const manilaFacadeMap = new THREE.CanvasTexture(facCanvas);
  manilaFacadeMap.colorSpace = THREE.SRGBColorSpace;
  manilaFacadeMap.wrapS = THREE.RepeatWrapping;
  manilaFacadeMap.wrapT = THREE.RepeatWrapping;
  manilaFacadeMap.anisotropy = maxAnisotropy;

  // 1d. Asphalt Pothole Decal Texture (256x256, <= 1024px)
  const potCanvas = document.createElement('canvas');
  potCanvas.width = 256;
  potCanvas.height = 256;
  const ptctx = potCanvas.getContext('2d')!;
  ptctx.clearRect(0, 0, 256, 256);
  const pGrad = ptctx.createRadialGradient(128, 128, 18, 128, 128, 114);
  pGrad.addColorStop(0, 'rgba(8, 9, 12, 0.96)');
  pGrad.addColorStop(0.55, 'rgba(20, 22, 26, 0.88)');
  pGrad.addColorStop(0.8, 'rgba(72, 74, 80, 0.65)');
  pGrad.addColorStop(1, 'rgba(40, 40, 44, 0)');
  ptctx.fillStyle = pGrad;
  ptctx.beginPath();
  ptctx.ellipse(128, 128, 116, 94, 0.18, 0, Math.PI * 2);
  ptctx.fill();
  // Cracks radiating outward
  ptctx.strokeStyle = 'rgba(10, 10, 14, 0.72)';
  ptctx.lineWidth = 3;
  for (let c = 0; c < 7; c++) {
    const a = (c / 7) * Math.PI * 2 + 0.3;
    ptctx.beginPath();
    ptctx.moveTo(128 + Math.cos(a) * 58, 128 + Math.sin(a) * 48);
    ptctx.lineTo(128 + Math.cos(a + 0.14) * 114, 128 + Math.sin(a + 0.14) * 96);
    ptctx.stroke();
  }
  const potholeMap = new THREE.CanvasTexture(potCanvas);
  potholeMap.colorSpace = THREE.SRGBColorSpace;
  potholeMap.anisotropy = maxAnisotropy;

  // 1e. Road Construction Hazard Stripe Texture (256x256, <= 1024px)
  const hazCanvas = document.createElement('canvas');
  hazCanvas.width = 256;
  hazCanvas.height = 256;
  const hctx = hazCanvas.getContext('2d')!;
  hctx.fillStyle = '#f97316';
  hctx.fillRect(0, 0, 256, 256);
  hctx.fillStyle = '#f8fafc';
  for (let i = -256; i < 512; i += 64) {
    hctx.beginPath();
    hctx.moveTo(i, 0);
    hctx.lineTo(i + 32, 0);
    hctx.lineTo(i + 288, 256);
    hctx.lineTo(i + 256, 256);
    hctx.closePath();
    hctx.fill();
  }
  const hazardStripeMap = new THREE.CanvasTexture(hazCanvas);
  hazardStripeMap.colorSpace = THREE.SRGBColorSpace;
  hazardStripeMap.wrapS = THREE.RepeatWrapping;
  hazardStripeMap.wrapT = THREE.RepeatWrapping;
  hazardStripeMap.anisotropy = maxAnisotropy;

  // 2. Road Bump Map (256x256, <= 1024px)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const v = 90 + Math.floor(Math.random() * 80);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const roadBumpMap = new THREE.CanvasTexture(bumpCanvas);
  roadBumpMap.wrapS = THREE.RepeatWrapping;
  roadBumpMap.wrapT = THREE.RepeatWrapping;
  roadBumpMap.anisotropy = maxAnisotropy;

  // 3. Carbon Fiber 2x2 Twill Texture (64x64)
  const carbonCanvas = document.createElement('canvas');
  carbonCanvas.width = 64;
  carbonCanvas.height = 64;
  const cctx = carbonCanvas.getContext('2d')!;
  cctx.fillStyle = '#18181b';
  cctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const alt = ((x + y) / 8) % 2 === 0;
      cctx.fillStyle = alt ? '#27272a' : '#111113';
      cctx.fillRect(x, y, 7, 7);
    }
  }
  const carbonMap = new THREE.CanvasTexture(carbonCanvas);
  carbonMap.colorSpace = THREE.SRGBColorSpace;
  carbonMap.wrapS = THREE.RepeatWrapping;
  carbonMap.wrapT = THREE.RepeatWrapping;
  carbonMap.repeat.set(8, 8);
  carbonMap.anisotropy = maxAnisotropy;

  // 4. Radial Contact Shadow Disc (128x128)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d')!;
  const grad = sctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(shadowCanvas);

  // 4b. Workshop Tiled Concrete Floor Texture (512x512, <= 1024px)
  const wsCanvas = document.createElement('canvas');
  wsCanvas.width = 512;
  wsCanvas.height = 512;
  const wctx = wsCanvas.getContext('2d')!;
  wctx.fillStyle = '#9ca3af';
  wctx.fillRect(0, 0, 512, 512);
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const shade = 148 + (((tx * 7 + ty * 13) % 5) - 2) * 5;
      wctx.fillStyle = `rgb(${shade + 4},${shade + 1},${shade - 4})`;
      wctx.fillRect(tx * 128 + 3, ty * 128 + 3, 122, 122);
    }
  }
  for (let i = 0; i < 2800; i++) {
    const v = 125 + Math.floor(Math.random() * 45);
    wctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
    wctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  wctx.fillStyle = '#6b7280';
  for (let g = 0; g <= 512; g += 128) {
    wctx.fillRect(g - 2, 0, 4, 512);
    wctx.fillRect(0, g - 2, 512, 4);
  }
  const workshopFloorMap = new THREE.CanvasTexture(wsCanvas);
  workshopFloorMap.colorSpace = THREE.SRGBColorSpace;
  workshopFloorMap.wrapS = THREE.RepeatWrapping;
  workshopFloorMap.wrapT = THREE.RepeatWrapping;
  workshopFloorMap.repeat.set(5, 5);
  workshopFloorMap.anisotropy = maxAnisotropy;

  return {
    roadColorMap,
    phHighwayRoadMap,
    manilaRoadColorMap,
    manilaFacadeMap,
    potholeMap,
    hazardStripeMap,
    workshopFloorMap,
    roadBumpMap,
    carbonMap,
    contactShadowMap,
    dispose: () => {
      roadColorMap.dispose();
      phHighwayRoadMap.dispose();
      manilaRoadColorMap.dispose();
      manilaFacadeMap.dispose();
      potholeMap.dispose();
      hazardStripeMap.dispose();
      workshopFloorMap.dispose();
      roadBumpMap.dispose();
      carbonMap.dispose();
      contactShadowMap.dispose();
    },
  };
}
