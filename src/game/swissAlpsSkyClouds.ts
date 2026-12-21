import * as THREE from 'three';
import type { MapStudioSkyPreset } from './mapStudioTypes';

export interface SwissAlpsSkyCloudsParams {
  sunDir: THREE.Vector3;
  sunColorHex: number;
  skyTopHex: number;
  skyHorizonHex: number;
  cloudsEnabled: boolean;
  cloudCoverage: number;
  cloudDensity: number;
  cloudAltitude: number;
  cloudSpeed: number;
  skyPreset: MapStudioSkyPreset;
}

export interface SwissAlpsSkyCloudsHandle {
  group: THREE.Group;
  getEnvTexture: () => THREE.Texture | null;
  rebuildEnvironment: (renderer: THREE.WebGLRenderer, preset?: MapStudioSkyPreset) => THREE.Texture | null;
  update: (
    dt: number,
    cameraPos: THREE.Vector3,
    params: Partial<SwissAlpsSkyCloudsParams>
  ) => void;
  dispose: () => void;
}

function getPresetPalette(preset: MapStudioSkyPreset) {
  if (preset === 'golden-alps') {
    return {
      zenith: new THREE.Color(0x1f497a),
      horizon: new THREE.Color(0xf6b98b),
      groundBounce: new THREE.Color(0x4b3f39),
      sunColor: new THREE.Color(0xffcfa0),
      cloudTint: new THREE.Color(0xfff1e0),
      cloudShadow: new THREE.Color(0x7c7489),
    };
  }
  if (preset === 'moonlit-alps') {
    return {
      zenith: new THREE.Color(0x060b18),
      horizon: new THREE.Color(0x1b2d4f),
      groundBounce: new THREE.Color(0x111827),
      sunColor: new THREE.Color(0xa6c5f5),
      cloudTint: new THREE.Color(0x9cb3d6),
      cloudShadow: new THREE.Color(0x1f2b44),
    };
  }
  if (preset === 'overcast') {
    return {
      zenith: new THREE.Color(0x6d8299),
      horizon: new THREE.Color(0xc2ced9),
      groundBounce: new THREE.Color(0x4a5562),
      sunColor: new THREE.Color(0xe5edf5),
      cloudTint: new THREE.Color(0xe6ecf2),
      cloudShadow: new THREE.Color(0x7e8d9e),
    };
  }
  return {
    zenith: new THREE.Color(0x1b5ec6),
    horizon: new THREE.Color(0x7eb7f6),
    groundBounce: new THREE.Color(0x5a5848),
    sunColor: new THREE.Color(0xfff7e8),
    cloudTint: new THREE.Color(0xffffff),
    cloudShadow: new THREE.Color(0x88a4c4),
  };
}

/**
 * Generates a real float HDR equirectangular texture representing the Swiss Alps sky dome
 * + high-energy solar disk + alpine glacier lower hemisphere bounce for PBR reflections.
 */
function buildEquirectangularHdrTexture(
  sunDir: THREE.Vector3,
  preset: MapStudioSkyPreset,
  width = 64,
  height = 32
): THREE.DataTexture {
  const palette = getPresetPalette(preset);
  const data = new Uint16Array(width * height * 4);
  const dir = new THREE.Vector3();
  const sDir = sunDir.clone().normalize();
  const col = new THREE.Color();
  const oneHalf = THREE.DataUtils.toHalfFloat(1.0);

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const phi = (1 - v) * Math.PI; // 0 = +Y zenith, PI = -Y nadir
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = u * Math.PI * 2;
      dir.set(
        -sinPhi * Math.sin(theta),
        cosPhi,
        -sinPhi * Math.cos(theta)
      );

      if (dir.y >= 0) {
        const horizonPow = Math.pow(1 - Math.min(1, dir.y), 2.15);
        col.copy(palette.zenith).lerp(palette.horizon, horizonPow);
        col.multiplyScalar(1.28);
      } else {
        const downFrac = Math.min(1, -dir.y * 2.4);
        col.copy(palette.horizon).lerp(palette.groundBounce, downFrac);
        col.multiplyScalar(0.65);
      }

      const sunCos = Math.max(0, dir.dot(sDir));
      const halo = Math.pow(sunCos, 16) * 0.65;
      const solarDisc = Math.pow(sunCos, 240) * 14.0;
      const boost = halo + solarDisc;

      const idx = (y * width + x) * 4;
      data[idx + 0] = THREE.DataUtils.toHalfFloat(col.r + palette.sunColor.r * boost);
      data[idx + 1] = THREE.DataUtils.toHalfFloat(col.g + palette.sunColor.g * boost);
      data[idx + 2] = THREE.DataUtils.toHalfFloat(col.b + palette.sunColor.b * boost);
      data[idx + 3] = oneHalf;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const SKY_VERT = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vWorldDir = position;
  mat4 viewRot = mat4(mat3(viewMatrix));
  vec4 clipPos = projectionMatrix * viewRot * vec4(position, 1.0);
  gl_Position = clipPos.xyww;
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uSunColor;
varying vec3 vWorldDir;

void main() {
  vec3 dir = normalize(vWorldDir);
  float elev = clamp(dir.y, -0.25, 1.0);
  float hMix = pow(1.0 - max(0.0, elev), 2.35);
  vec3 sky = mix(uSkyTop, uSkyHorizon, hMix);

  if (dir.y < 0.0) {
    sky = mix(uSkyHorizon, uSkyHorizon * 0.58, clamp(-dir.y * 5.0, 0.0, 1.0));
  }

  float sunCos = max(0.0, dot(dir, normalize(uSunDir)));
  float mieGlow = pow(sunCos, 12.0) * 0.34;
  float sunCore = smoothstep(0.9985, 0.9996, sunCos) * 1.65;
  sky += uSunColor * (mieGlow + sunCore);

  gl_FragColor = vec4(sky, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const VOLUMETRIC_CLOUD_VERT = /* glsl */ `
varying vec3 vRayDir;
void main() {
  vRayDir = position;
  mat4 viewRot = mat4(mat3(viewMatrix));
  vec4 clipPos = projectionMatrix * viewRot * vec4(position, 1.0);
  gl_Position = clipPos.xyww;
}
`;

function createFastAlpineCloudFrag(): string {
  return /* glsl */ `
uniform float uTime;
uniform vec3 uCameraPos;
uniform vec3 uSunDir;
uniform vec3 uCloudLit;
uniform vec3 uCloudShadow;
uniform float uCoverage;
uniform float uDensity;
uniform float uAltitude;
uniform float uSpeed;
varying vec3 vRayDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm2(vec2 p) {
  float v = 0.62 * noise2D(p);
  v += 0.38 * noise2D(p * 2.13 + vec2(7.3, 3.1));
  return v;
}

void main() {
  vec3 rd = normalize(vRayDir);
  if (rd.y < 0.04) discard;

  float t = min(4400.0, uAltitude / max(0.04, rd.y));
  vec2 p = (uCameraPos.xz + rd.xz * t + vec2(uTime * 11.0 * uSpeed, uTime * 4.5 * uSpeed)) * 0.00145;
  float n = fbm2(p);
  float thresh = mix(0.68, 0.36, clamp(uCoverage, 0.0, 1.0));
  float dens = smoothstep(thresh, thresh + 0.28, n) * clamp(uDensity, 0.0, 1.2);
  if (dens < 0.015) discard;

  vec3 sunD = normalize(uSunDir);
  float nSun = fbm2(p + sunD.xz * 0.14);
  float litFactor = clamp(0.62 + (n - nSun) * 1.9, 0.15, 1.0);
  float silver = pow(max(0.0, dot(rd, sunD)), 6.0) * 0.28;
  vec3 col = mix(uCloudShadow, uCloudLit, litFactor) + uCloudLit * silver;

  float horizonFade = smoothstep(0.04, 0.22, rd.y);
  float alpha = clamp(dens * 0.85 * horizonFade, 0.0, 0.92);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
}

function createVolumetricCloudFrag(raySteps: number): string {
  return /* glsl */ `
uniform float uTime;
uniform vec3 uCameraPos;
uniform vec3 uSunDir;
uniform vec3 uCloudLit;
uniform vec3 uCloudShadow;
uniform float uCoverage;
uniform float uDensity;
uniform float uAltitude;
uniform float uSpeed;
varying vec3 vRayDir;

float hash31(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise3D(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
      mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x),
      f.y
    ),
    mix(
      mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
      mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x),
      f.y
    ),
    f.z
  );
}

float fbmCloud(vec3 p) {
  return 0.65 * noise3D(p) + 0.35 * noise3D(p * 2.12 + vec3(11.3, 4.7, 8.9));
}

float sampleCloudDensity(vec3 pos, float baseAlt, float topAlt, bool cheapOcc) {
  float h = clamp((pos.y - baseAlt) / max(1.0, topAlt - baseAlt), 0.0, 1.0);
  float heightProfile = smoothstep(0.0, 0.22, h) * (1.0 - smoothstep(0.45, 1.0, h));
  if (heightProfile <= 0.001) return 0.0;

  vec3 windOffset = vec3(uTime * 11.0 * uSpeed, 0.0, uTime * 4.5 * uSpeed);
  vec3 sampleCoord = (pos + windOffset) * vec3(0.0016, 0.0042, 0.0016);
  float baseShape = cheapOcc ? noise3D(sampleCoord) : fbmCloud(sampleCoord);
  float coverageThresh = mix(0.68, 0.34, clamp(uCoverage, 0.0, 1.0));
  float d = smoothstep(coverageThresh, coverageThresh + 0.30, baseShape) * heightProfile;
  return d * uDensity;
}

void main() {
  vec3 rd = normalize(vRayDir);
  if (rd.y < 0.04) discard;

  float baseAlt = uCameraPos.y + uAltitude;
  float thickness = 210.0;
  float topAlt = baseAlt + thickness;

  float tStart = max(60.0, (baseAlt - uCameraPos.y) / max(0.04, rd.y));
  float tEnd = min(4600.0, (topAlt - uCameraPos.y) / max(0.04, rd.y));
  if (tEnd <= tStart) discard;

  float stepLen = (tEnd - tStart) / float(${raySteps});
  vec3 sunD = normalize(uSunDir);
  float sunCos = dot(rd, sunD);
  float hgPhase = mix(0.25, 1.35, pow(max(0.0, sunCos), 6.0));

  float transmittance = 1.0;
  vec3 accumLight = vec3(0.0);

  for (int i = 0; i < ${raySteps}; i++) {
    if (transmittance < 0.05) break;
    float t = tStart + (float(i) + 0.45) * stepLen;
    vec3 p = uCameraPos + rd * t;
    float dens = sampleCloudDensity(p, baseAlt, topAlt, false);
    if (dens > 0.008) {
      float sunOcc = sampleCloudDensity(p + sunD * 78.0, baseAlt, topAlt, true);
      float sunVis = exp(-sunOcc * 2.1);
      float powder = 1.0 - exp(-dens * 3.2);
      vec3 litCol = mix(uCloudShadow, uCloudLit, clamp(sunVis * 0.85 + 0.15, 0.0, 1.0));
      litCol *= 0.82 + 0.35 * hgPhase * powder;

      float alphaStep = 1.0 - exp(-dens * stepLen * 0.0155);
      accumLight += transmittance * litCol * alphaStep;
      transmittance *= (1.0 - alphaStep);
    }
  }

  float horizonFade = smoothstep(0.04, 0.20, rd.y);
  float finalAlpha = (1.0 - transmittance) * horizonFade;
  if (finalAlpha < 0.01) discard;

  gl_FragColor = vec4(accumLight * horizonFade, finalAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
}

export function createSwissAlpsSkyClouds(options?: {
  isSoftwareGl?: boolean;
  isLowEnd?: boolean;
}): SwissAlpsSkyCloudsHandle {
  const isSoftwareGl = Boolean(options?.isSoftwareGl);
  const devMem =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined;
  const isLowEndHardware =
    Boolean(options?.isLowEnd) ||
    isSoftwareGl ||
    (typeof devMem === 'number' && devMem <= 4) ||
    (typeof navigator !== 'undefined' && navigator.hardwareConcurrency <= 4);

  const group = new THREE.Group();
  group.name = 'SwissAlpsSkyAndClouds';

  const defaultSunDir = new THREE.Vector3(0.55, 0.68, -0.48).normalize();
  let currentPreset: MapStudioSkyPreset = 'swiss-day';
  let palette = getPresetPalette(currentPreset);

  const skyGeo = new THREE.SphereGeometry(1, 20, 12);
  const skyUniforms = {
    uSunDir: { value: defaultSunDir.clone() },
    uSkyTop: { value: palette.zenith.clone() },
    uSkyHorizon: { value: palette.horizon.clone() },
    uSunColor: { value: palette.sunColor.clone() },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = 10;
  group.add(skyMesh);

  const cloudGeo = new THREE.SphereGeometry(1, 20, 10);
  const cloudUniforms = {
    uTime: { value: 0 },
    uCameraPos: { value: new THREE.Vector3() },
    uSunDir: { value: defaultSunDir.clone() },
    uCloudLit: { value: palette.cloudTint.clone() },
    uCloudShadow: { value: palette.cloudShadow.clone() },
    uCoverage: { value: 0.34 },
    uDensity: { value: 0.72 },
    uAltitude: { value: 760 },
    uSpeed: { value: 1.0 },
  };
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: cloudUniforms,
    vertexShader: VOLUMETRIC_CLOUD_VERT,
    fragmentShader: isLowEndHardware
      ? createFastAlpineCloudFrag()
      : createVolumetricCloudFrag(4),
    side: THREE.BackSide,
    transparent: true,
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    depthWrite: false,
    fog: false,
  });
  const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
  cloudMesh.frustumCulled = false;
  cloudMesh.renderOrder = -1;
  group.add(cloudMesh);

  let pmremRT: THREE.WebGLRenderTarget | null = null;
  let lastBuiltPreset: MapStudioSkyPreset | null = null;
  let lastSunHash = '';

  const rebuildEnvironment = (
    renderer: THREE.WebGLRenderer,
    preset: MapStudioSkyPreset = currentPreset
  ): THREE.Texture | null => {
    const sunKey = `${preset}:${cloudUniforms.uSunDir.value.x.toFixed(1)}:${cloudUniforms.uSunDir.value.y.toFixed(1)}`;
    if (pmremRT && lastBuiltPreset === preset && lastSunHash === sunKey) {
      return pmremRT.texture;
    }
    try {
      const equirect = buildEquirectangularHdrTexture(
        cloudUniforms.uSunDir.value,
        preset
      );
      const pmremGen = new THREE.PMREMGenerator(renderer);
      pmremGen.compileEquirectangularShader();
      const nextRT = pmremGen.fromEquirectangular(equirect);
      equirect.dispose();
      pmremGen.dispose();
      if (pmremRT) pmremRT.dispose();
      pmremRT = nextRT;
      lastBuiltPreset = preset;
      lastSunHash = sunKey;
      return pmremRT.texture;
    } catch {
      return null;
    }
  };

  const update = (
    dt: number,
    cameraPos: THREE.Vector3,
    params: Partial<SwissAlpsSkyCloudsParams>
  ) => {
    if (params.skyPreset && params.skyPreset !== currentPreset) {
      currentPreset = params.skyPreset;
      palette = getPresetPalette(currentPreset);
      skyUniforms.uSkyTop.value.copy(palette.zenith);
      skyUniforms.uSkyHorizon.value.copy(palette.horizon);
      skyUniforms.uSunColor.value.copy(palette.sunColor);
      cloudUniforms.uCloudLit.value.copy(palette.cloudTint);
      cloudUniforms.uCloudShadow.value.copy(palette.cloudShadow);
    }
    if (params.sunDir) {
      skyUniforms.uSunDir.value.copy(params.sunDir).normalize();
      cloudUniforms.uSunDir.value.copy(skyUniforms.uSunDir.value);
    }
    if (typeof params.sunColorHex === 'number') {
      skyUniforms.uSunColor.value.setHex(params.sunColorHex);
    }
    if (typeof params.skyTopHex === 'number') {
      skyUniforms.uSkyTop.value.setHex(params.skyTopHex);
    }
    if (typeof params.skyHorizonHex === 'number') {
      skyUniforms.uSkyHorizon.value.setHex(params.skyHorizonHex);
    }
    if (typeof params.cloudsEnabled === 'boolean') {
      cloudMesh.visible = params.cloudsEnabled;
    }
    if (typeof params.cloudCoverage === 'number') {
      cloudUniforms.uCoverage.value = params.cloudCoverage;
    }
    if (typeof params.cloudDensity === 'number') {
      cloudUniforms.uDensity.value = params.cloudDensity;
    }
    if (typeof params.cloudAltitude === 'number') {
      cloudUniforms.uAltitude.value = params.cloudAltitude;
    }
    if (typeof params.cloudSpeed === 'number') {
      cloudUniforms.uSpeed.value = params.cloudSpeed;
    }

    cloudUniforms.uTime.value += Math.max(0, dt);
    cloudUniforms.uCameraPos.value.copy(cameraPos);
    skyMesh.position.copy(cameraPos);
    cloudMesh.position.copy(cameraPos);
  };

  const dispose = () => {
    skyGeo.dispose();
    skyMat.dispose();
    cloudGeo.dispose();
    cloudMat.dispose();
    if (pmremRT) {
      pmremRT.dispose();
      pmremRT = null;
    }
  };

  return {
    group,
    getEnvTexture: () => pmremRT?.texture ?? null,
    rebuildEnvironment,
    update,
    dispose,
  };
}
