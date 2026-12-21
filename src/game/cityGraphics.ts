/**
 * Optimized graphics pipeline for the New York City map:
 *  - Procedural HalfFloat HDRI sky cubemap + PMREM IBL environment (rebuilt only on mood change).
 *  - Real-time directional soft shadow for the character & bike (256x256 silhouette + 9-tap Vogel blur).
 *  - Texel-snapped screen-forward shadow frustum helper for crisp hard GLB map shadows.
 *  - Single-pass HDR beauty+depth capture shared across:
 *      * 4-level quarter/eighth-res Dual-Kawase Bloom
 *      * Quarter-res radial depth-occluded Sunrays (crepuscular god rays)
 *      * Half-res bike-only Screen-Space Reflections (SSR) with instant early-out on non-bike pixels
 *      * Single-pass rotated Vogel-disk Depth of Field (DOF) with auto-focus on the bike & rider
 *      * Unified ACES Filmic tone-mapping & sRGB output pass (only 1 extra full-res pass total).
 *
 * Zero external asset fetches and zero per-frame heap allocations.
 */
import * as THREE from 'three';
import type { EnvironmentAtmosphere } from './environmentMath';
import { CitySkyMood, snapValueToStep } from './cityOcclusionMath';
import type { CameraPreset, QualityLevel } from './types';

export interface CityHdriBundle {
  mood: CitySkyMood;
  skyTexture: THREE.CubeTexture;
  pmremEnvTexture: THREE.Texture;
  horizonHex: number;
  sunColorHex: number;
  sunrayColorHex: number;
  sunrayBaseStrength: number;
}

interface CityMoodPalette {
  zenith: number;
  midSky: number;
  horizon: number;
  groundHorizon: number;
  groundNadir: number;
  sunColor: number;
  sunEnergy: number;
  cloudLit: number;
  cloudShadow: number;
  cloudCoverage: number;
  sunrayColor: number;
  sunrayStrength: number;
}

const CITY_MOOD_PALETTES: Record<CitySkyMood, CityMoodPalette> = {
  day: {
    zenith: 0x164ea6,
    midSky: 0x458be0,
    horizon: 0xc2dcf2,
    groundHorizon: 0x5c6775,
    groundNadir: 0x242930,
    sunColor: 0xfff0d4,
    sunEnergy: 7.5,
    cloudLit: 0xffffff,
    cloudShadow: 0x6f8fb8,
    cloudCoverage: 0.5,
    sunrayColor: 0xffe4b5,
    sunrayStrength: 0.28,
  },
  golden: {
    zenith: 0x183a6e,
    midSky: 0x5d78a8,
    horizon: 0xf2b072,
    groundHorizon: 0x61524b,
    groundNadir: 0x221e21,
    sunColor: 0xffbe75,
    sunEnergy: 9.0,
    cloudLit: 0xffdfb8,
    cloudShadow: 0x5c5770,
    cloudCoverage: 0.52,
    sunrayColor: 0xffb86b,
    sunrayStrength: 0.44,
  },
  dusk: {
    zenith: 0x0f1e42,
    midSky: 0x424470,
    horizon: 0xd97d52,
    groundHorizon: 0x403740,
    groundNadir: 0x17151c,
    sunColor: 0xff9257,
    sunEnergy: 6.5,
    cloudLit: 0xffb894,
    cloudShadow: 0x39344c,
    cloudCoverage: 0.46,
    sunrayColor: 0xff8f59,
    sunrayStrength: 0.36,
  },
  rain: {
    zenith: 0x324050,
    midSky: 0x586778,
    horizon: 0x8e9ba8,
    groundHorizon: 0x3e464f,
    groundNadir: 0x1d2126,
    sunColor: 0xd4dde6,
    sunEnergy: 1.6,
    cloudLit: 0xc2cbd4,
    cloudShadow: 0x434c57,
    cloudCoverage: 0.82,
    sunrayColor: 0xcfd9e3,
    sunrayStrength: 0.05,
  },
  night: {
    zenith: 0x040917,
    midSky: 0x0c1932,
    horizon: 0x203252,
    groundHorizon: 0x141a26,
    groundNadir: 0x090c12,
    sunColor: 0x9ec0f5,
    sunEnergy: 3.8,
    cloudLit: 0x455a7d,
    cloudShadow: 0x0f1726,
    cloudCoverage: 0.36,
    sunrayColor: 0x85ade8,
    sunrayStrength: 0.12,
  },
};

function createFullscreenTriangleGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
  );
  return geo;
}

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BIKE_NORMAL_VERT = /* glsl */ `
varying vec3 vViewNormal;
varying float vViewDepth;
void main() {
  vViewNormal = normalize(normalMatrix * normal);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewDepth = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const BIKE_NORMAL_FRAG = /* glsl */ `
varying vec3 vViewNormal;
varying float vViewDepth;
void main() {
  gl_FragColor = vec4(normalize(vViewNormal) * 0.5 + 0.5, vViewDepth);
}
`;

const HDRI_BAKE_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HDRI_BAKE_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uMidSky;
uniform vec3 uHorizon;
uniform vec3 uGroundHorizon;
uniform vec3 uGroundNadir;
uniform vec3 uSunColor;
uniform float uSunEnergy;
uniform vec3 uCloudLit;
uniform vec3 uCloudShadow;
uniform float uCloudCoverage;
varying vec3 vDir;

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

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise2D(p);
    p = rot * p * 2.07 + vec2(11.3, 5.7);
    a *= 0.48;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  vec3 sDir = normalize(uSunDir);
  vec3 col;

  if (d.y >= 0.0) {
    float t1 = smoothstep(0.0, 0.28, d.y);
    float t2 = smoothstep(0.18, 0.92, d.y);
    col = mix(uHorizon, uMidSky, t1);
    col = mix(col, uZenith, t2);
    // Balanced HDR sky radiance so blue sky and clouds keep crisp contrast
    col *= mix(0.96, 0.86, t2);

    // Subtle Mie atmospheric scatter near the sun & horizon
    float sunCos = max(0.0, dot(d, sDir));
    float horizonBand = pow(1.0 - min(1.0, d.y), 3.0);
    col += uSunColor * (pow(sunCos, 8.0) * 0.14 + pow(sunCos, 32.0) * 0.22) * (0.4 + 0.6 * horizonBand);

    // Procedural sunlit cumulus + cirrus clouds baked once into the HDRI cubemap
    if (d.y > 0.025) {
      vec2 cloudUv = d.xz / (d.y + 0.16) * 0.92;
      float n = fbm(cloudUv + vec2(1.7, -2.4));
      float detail = fbm(cloudUv * 2.5 - vec2(4.2, 1.9));
      float shape = n * 0.70 + detail * 0.30;
      float thresh = mix(0.68, 0.36, clamp(uCloudCoverage, 0.0, 1.0));
      float dens = smoothstep(thresh, thresh + 0.18, shape);
      float hFade = smoothstep(0.025, 0.19, d.y);
      dens *= hFade * 0.92;
      if (dens > 0.005) {
        vec2 sunStep = sDir.xz / max(0.25, sDir.y + 0.2) * 0.16;
        float nSun = fbm(cloudUv + vec2(1.7, -2.4) + sunStep);
        float lit = clamp(0.56 + (n - nSun) * 2.4, 0.10, 1.0);
        float silver = pow(sunCos, 10.0) * 0.38;
        vec3 cCol = mix(uCloudShadow, uCloudLit, lit) * 1.02 + uSunColor * silver;
        col = mix(col, cCol, dens);
      }
    }

    // High-energy solar disc & tight corona (drives Bloom & specular glints)
    float corona = pow(sunCos, 220.0) * 1.5;
    float disc = smoothstep(0.9989, 0.9997, sunCos) * uSunEnergy;
    col += uSunColor * (corona + disc);
  } else {
    // Lower hemisphere: soft urban skyline silhouette bounce + dark asphalt nadir
    float az = atan(d.z, d.x);
    float bldg = 0.03 + 0.06 * step(0.45, fract(sin(floor(az * 14.0) * 78.233) * 43758.5453));
    float down = clamp(-d.y * 2.8, 0.0, 1.0);
    vec3 bounce = mix(uGroundHorizon, uGroundNadir, pow(down, 0.7));
    float cityBand = smoothstep(bldg + 0.03, bldg, -d.y);
    col = mix(bounce, uHorizon * 0.52, cityBand * 0.42);
    // Subtle sunlit window glint bands in lower-hemisphere IBL for metallic bike tubes
    float glint = pow(max(0.0, sin(az * 24.0) * cos(d.y * 38.0)), 10.0) * (1.0 - down) * 0.22;
    col += uSunColor * glint;
  }

  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const HERO_SHADOW_RECV_VERT = /* glsl */ `
uniform mat4 uHeroShadowMatrix;
varying vec2 vShadowUv;
varying vec2 vQuadUv;
void main() {
  vQuadUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 sp = uHeroShadowMatrix * wp;
  vShadowUv = (sp.xy / max(0.0001, sp.w)) * 0.5 + 0.5;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const HERO_SHADOW_RECV_FRAG = /* glsl */ `
uniform sampler2D uHeroShadowMap;
uniform vec2 uTexelSize;
uniform float uBlurRadius;
uniform vec3 uShadowColor;
uniform float uOpacity;
uniform vec2 uContactUv;
uniform float uContactStrength;
varying vec2 vShadowUv;
varying vec2 vQuadUv;

void main() {
  float shadow = 0.0;
  float edge = min(min(vShadowUv.x, 1.0 - vShadowUv.x), min(vShadowUv.y, 1.0 - vShadowUv.y));
  if (edge > 0.002) {
    vec2 r = uTexelSize * uBlurRadius;
    // 9-tap soft Poisson/Vogel disc (rotated slightly via screen coords to eliminate rings)
    float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    float ca = cos(ang);
    float sa = sin(ang);
    mat2 rot = mat2(ca, -sa, sa, ca);

    float acc = 0.0;
    acc += texture2D(uHeroShadowMap, vShadowUv).r * 1.4;
    acc += texture2D(uHeroShadowMap, vShadowUv + rot * vec2( 0.35,  0.00) * r).r;
    acc += texture2D(uHeroShadowMap, vShadowUv + rot * vec2(-0.18,  0.48) * r).r;
    acc += texture2D(uHeroShadowMap, vShadowUv + rot * vec2(-0.42, -0.36) * r).r;
    acc += texture2D(uHeroShadowMap, vShadowUv + rot * vec2( 0.56, -0.44) * r).r;
    acc += texture2D(uHeroShadowMap, vShadowUv + rot * vec2( 0.72,  0.48) * r).r;
    acc += texture2D(uHeroShadowMap, vShadowUv + rot * vec2(-0.08,  0.88) * r).r;
    acc += texture2D(uHeroShadowMap, vShadowUv + rot * vec2(-0.88,  0.14) * r).r;
    acc += texture2D(uHeroShadowMap, vShadowUv + rot * vec2(-0.22, -0.94) * r).r;
    shadow = (acc / 9.4) * smoothstep(0.002, 0.06, edge);
  }

  // Soft ambient contact pool directly beneath the tires so the bike always sits grounded
  vec2 dc = (vQuadUv - uContactUv) * vec2(7.0, 3.6);
  float contact = exp(-dot(dc, dc)) * uContactStrength;

  // Smooth fade along quad border so the receiver plane can never show a hard edge
  float qEdge = min(min(vQuadUv.x, 1.0 - vQuadUv.x), min(vQuadUv.y, 1.0 - vQuadUv.y));
  float borderFade = smoothstep(0.0, 0.14, qEdge);

  float alpha = clamp(max(shadow * uOpacity, contact) * borderFade, 0.0, 0.64);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uShadowColor, alpha);
}
`;

const BLOOM_PREFILTER_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform vec2 uTexelSize;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;

void main() {
  vec2 o = uTexelSize * 0.5;
  vec3 c =
    texture2D(tScene, vUv + vec2(-o.x, -o.y)).rgb +
    texture2D(tScene, vUv + vec2( o.x, -o.y)).rgb +
    texture2D(tScene, vUv + vec2(-o.x,  o.y)).rgb +
    texture2D(tScene, vUv + vec2( o.x,  o.y)).rgb;
  c = min(c * 0.25, vec3(4.0));
  float br = max(c.r, max(c.g, c.b));
  float rq = clamp(br - uThreshold + uKnee, 0.0, uKnee * 2.0);
  rq = (rq * rq) / max(0.0001, 4.0 * uKnee);
  float weight = max(rq, br - uThreshold) / max(br, 0.0001);
  gl_FragColor = vec4(c * weight, 1.0);
}
`;

const KAWASE_DOWN_FRAG = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uTexelSize;
varying vec2 vUv;

void main() {
  vec2 o = uTexelSize * 1.25;
  vec3 sum = texture2D(tInput, vUv).rgb * 0.5;
  sum += texture2D(tInput, vUv + vec2(-o.x, -o.y)).rgb * 0.125;
  sum += texture2D(tInput, vUv + vec2( o.x, -o.y)).rgb * 0.125;
  sum += texture2D(tInput, vUv + vec2(-o.x,  o.y)).rgb * 0.125;
  sum += texture2D(tInput, vUv + vec2( o.x,  o.y)).rgb * 0.125;
  gl_FragColor = vec4(sum, 1.0);
}
`;

const KAWASE_UP_FRAG = /* glsl */ `
uniform sampler2D tLow;
uniform sampler2D tHigh;
uniform vec2 uLowTexel;
uniform vec2 uHighTexel;
varying vec2 vUv;

void main() {
  vec2 o = uLowTexel * 1.5;
  vec3 low =
    texture2D(tLow, vUv + vec2(-o.x, 0.0)).rgb +
    texture2D(tLow, vUv + vec2( o.x, 0.0)).rgb +
    texture2D(tLow, vUv + vec2(0.0, -o.y)).rgb +
    texture2D(tLow, vUv + vec2(0.0,  o.y)).rgb +
    texture2D(tLow, vUv + vec2(-o.x, -o.y)).rgb * 0.5 +
    texture2D(tLow, vUv + vec2( o.x, -o.y)).rgb * 0.5 +
    texture2D(tLow, vUv + vec2(-o.x,  o.y)).rgb * 0.5 +
    texture2D(tLow, vUv + vec2( o.x,  o.y)).rgb * 0.5;
  low /= 6.0;

  vec2 h = uHighTexel * 0.75;
  vec3 high = (
    texture2D(tHigh, vUv).rgb * 2.0 +
    texture2D(tHigh, vUv + vec2(-h.x, -h.y)).rgb +
    texture2D(tHigh, vUv + vec2( h.x, -h.y)).rgb +
    texture2D(tHigh, vUv + vec2(-h.x,  h.y)).rgb +
    texture2D(tHigh, vUv + vec2( h.x,  h.y)).rgb
  ) / 6.0;

  gl_FragColor = vec4(low * 0.72 + high * 0.42, 1.0);
}
`;

const SUNRAY_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform sampler2D tScene;
uniform vec2 uSunUv;
uniform vec3 uSunColor;
uniform float uAspect;
uniform int uSamples;
varying vec2 vUv;

void main() {
  vec2 delta = (vUv - uSunUv);
  float distToSun = length(vec2(delta.x * uAspect, delta.y));
  if (distToSun > 1.12) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float density = 0.98;
  float decay = 0.945;
  int steps = uSamples;
  float fSteps = float(steps);
  vec2 stepUv = delta * (density / fSteps);

  // Interleaved gradient noise dither removes banding with fewer taps
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 uv = vUv - stepUv * dither;

  float illum = 1.0;
  float accum = 0.0;
  for (int i = 0; i < 24; i++) {
    if (i >= steps) break;
    uv -= stepUv;
    if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
      float d = texture2D(tDepth, uv).r;
      // Sky pixels sit strictly on the far clip plane (depth == 1.0); reject buildings up to ~0.95 * far
      float isSky = smoothstep(0.99996, 0.999995, d);
      if (isSky > 0.01) {
        vec2 sd = uv - uSunUv;
        float r = length(vec2(sd.x * uAspect, sd.y));
        float halo = exp(-r * r * 11.5) + exp(-r * 3.8) * 0.16;
        vec3 sc = min(texture2D(tScene, uv).rgb, vec3(2.8));
        float lum = dot(sc, vec3(0.299, 0.587, 0.114));
        float tapFade = 1.0 - (float(i) / fSteps) * 0.35;
        accum += isSky * halo * clamp(lum * 0.45 + 0.25, 0.15, 1.5) * illum * tapFade;
      }
    }
    illum *= decay;
  }

  float radialFade = smoothstep(1.08, 0.14, distToSun);
  float val = (accum / fSteps) * 1.15 * radialFade;
  gl_FragColor = vec4(uSunColor * val, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform sampler2D tBikeNormal;
uniform sampler2D tBloom;
uniform sampler2D tSunrays;
uniform vec2 uTexelSize;
uniform float uCameraNear;
uniform float uCameraFar;
uniform mat4 uProjMatrix;
uniform mat4 uInvProjMatrix;
uniform float uFocusDist;
uniform float uFocusRange;
uniform float uMaxBlurPx;
uniform float uDofOverride;
uniform int uDofTaps;
uniform int uSsrSteps;
uniform float uSsrStrength;
uniform float uBloomStrength;
uniform float uSunrayStrength;
varying vec2 vUv;

float linearizeDepth(float d) {
  return (uCameraNear * uCameraFar) / max(0.0001, uCameraFar - d * (uCameraFar - uCameraNear));
}

vec3 reconstructViewPos(vec2 uv, float d) {
  vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 vp = uInvProjMatrix * clip;
  return vp.xyz / vp.w;
}

float computeCoC(float dist) {
  if (uDofOverride >= 0.0) {
    if (uDofOverride <= 0.001) return 0.0;
    float curve = pow(clamp(uDofOverride, 0.0, 1.0), 0.72);
    float sharpHalf = mix(max(0.55, uFocusDist * 0.36), max(0.28, uFocusDist * 0.14), clamp(uDofOverride, 0.0, 1.0));
    if (dist >= uFocusDist - sharpHalf && dist <= uFocusDist + sharpHalf) {
      return 0.0;
    }
    if (dist > uFocusDist + sharpHalf) {
      float farFalloff = max(1.1, uFocusDist * mix(2.6, 0.52, curve));
      return clamp((dist - (uFocusDist + sharpHalf)) / farFalloff, 0.0, 1.0);
    }
    float nearFalloff = max(0.6, uFocusDist * mix(1.4, 0.42, curve));
    return clamp(((uFocusDist - sharpHalf) - dist) / nearFalloff, 0.0, 0.85);
  }
  // Keep bike, rider, and nearby road sharp; gently blur distant skyline
  if (dist >= uFocusDist - 1.8 && dist <= uFocusDist + uFocusRange) {
    return 0.0;
  }
  if (dist > uFocusDist + uFocusRange) {
    return clamp((dist - (uFocusDist + uFocusRange)) / 105.0, 0.0, 1.0);
  }
  return clamp(((uFocusDist - 1.8) - dist) / max(1.0, uFocusDist * 0.75), 0.0, 0.55);
}

void main() {
  float centerDepth = texture2D(tDepth, vUv).r;
  float centerDist = linearizeDepth(centerDepth);
  vec3 color = texture2D(tScene, vUv).rgb;

  // 1. Optimized Depth of Field (skips gathering completely for in-focus pixels)
  float coc = computeCoC(centerDist);
  if (coc > 0.02 && uMaxBlurPx > 0.1 && uDofTaps > 0) {
    float radiusPx = coc * uMaxBlurPx;
    float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    vec3 acc = color;
    float wSum = 1.0;
    float fTaps = float(uDofTaps);
    float guardBound = uDofOverride >= 0.0
      ? (uFocusDist + mix(max(0.55, uFocusDist * 0.36), max(0.28, uFocusDist * 0.14), clamp(uDofOverride, 0.0, 1.0)))
      : (uFocusDist + uFocusRange);
    for (int i = 0; i < 12; i++) {
      if (i >= uDofTaps) break;
      float fi = float(i) + 0.5;
      float r = sqrt(fi / fTaps) * radiusPx;
      float theta = fi * 2.39996323 + ang;
      vec2 suv = clamp(vUv + vec2(cos(theta), sin(theta)) * r * uTexelSize, vec2(0.001), vec2(0.999));
      float sDepth = texture2D(tDepth, suv).r;
      float sDist = linearizeDepth(sDepth);
      // Prevent sharp foreground bike/rider from bleeding into blurred distant background
      float w = 1.0;
      if (centerDist > guardBound && sDist < guardBound * 0.88) {
        w = 0.06;
      }
      acc += texture2D(tScene, suv).rgb * w;
      wSum += w;
    }
    color = acc / wSum;
  }

  // 2. Bike-Only Screen-Space Reflections (instant early-out for ~95% of screen pixels)
  if (uSsrSteps > 0 && uSsrStrength > 0.01 && centerDepth < 0.999) {
    vec4 bikeInfo = texture2D(tBikeNormal, vUv);
    float bikeDepthDelta = abs(bikeInfo.a - centerDist);
    if (bikeInfo.a > 0.05 && centerDist < 28.0 && bikeDepthDelta < 0.16) {
      vec3 viewPos = reconstructViewPos(vUv, centerDepth);
      vec3 N = normalize(bikeInfo.rgb * 2.0 - 1.0);
      vec3 V = normalize(-viewPos);
      float NdotV = clamp(dot(N, V), 0.0, 1.0);
      vec3 R = reflect(-V, N);
      if (R.z < 0.7) {
        float fresnel = 0.16 + 0.84 * pow(1.0 - NdotV, 2.8);
        float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float marchT = 0.14 + dither * 0.09;
        float stride = 0.24;
        bool hit = false;
        vec2 hitUv = vUv;
        float prevT = marchT;

        for (int i = 0; i < 16; i++) {
          if (i >= uSsrSteps) break;
          vec3 samplePos = viewPos + R * marchT;
          if (samplePos.z >= -uCameraNear) break;
          vec4 proj = uProjMatrix * vec4(samplePos, 1.0);
          vec2 suv = (proj.xy / proj.w) * 0.5 + 0.5;
          if (suv.x < 0.005 || suv.x > 0.995 || suv.y < 0.005 || suv.y > 0.995) break;
          float sceneDist = linearizeDepth(texture2D(tDepth, suv).r);
          float rayDist = -samplePos.z;
          float diff = rayDist - sceneDist;
          float thickness = 0.28 + stride * 0.95;
          if (diff > 0.03 && diff < thickness) {
            // 2-step binary refinement for crisp glossy frame/rim reflections
            float lo = prevT;
            float hi = marchT;
            for (int b = 0; b < 2; b++) {
              float mid = (lo + hi) * 0.5;
              vec3 mp = viewPos + R * mid;
              vec4 mpr = uProjMatrix * vec4(mp, 1.0);
              vec2 muv = clamp((mpr.xy / mpr.w) * 0.5 + 0.5, vec2(0.001), vec2(0.999));
              float md = linearizeDepth(texture2D(tDepth, muv).r);
              if (-mp.z > md) {
                hi = mid;
                hitUv = muv;
              } else {
                lo = mid;
              }
            }
            hit = true;
            break;
          }
          prevT = marchT;
          marchT += stride;
          stride *= 1.30;
        }

        if (hit) {
          vec3 ssrCol = min(texture2D(tScene, hitUv).rgb, vec3(3.2));
          float edge = min(min(hitUv.x, 1.0 - hitUv.x), min(hitUv.y, 1.0 - hitUv.y));
          float edgeFade = smoothstep(0.005, 0.12, edge);
          float distFade = 1.0 - smoothstep(10.0, 26.0, marchT);
          float backFade = smoothstep(0.7, 0.15, R.z);
          float maskFade = smoothstep(0.16, 0.04, bikeDepthDelta);
          float blend = clamp(fresnel * edgeFade * distFade * backFade * maskFade * uSsrStrength, 0.0, 0.58);
          color = mix(color, ssrCol, blend);
        }
      }
    }
  }

  // 3. Additive Bloom & 4-tap silky-blurred Sunrays in linear HDR space
  color += texture2D(tBloom, vUv).rgb * uBloomStrength;
  if (uSunrayStrength > 0.002) {
    vec2 srOff = uTexelSize * 3.0;
    vec3 sr = (
      texture2D(tSunrays, vUv + vec2(-srOff.x, -srOff.y)).rgb +
      texture2D(tSunrays, vUv + vec2( srOff.x, -srOff.y)).rgb +
      texture2D(tSunrays, vUv + vec2(-srOff.x,  srOff.y)).rgb +
      texture2D(tSunrays, vUv + vec2( srOff.x,  srOff.y)).rgb
    ) * 0.25;
    // Keep foreground rider & bike crisp and high-contrast while shafts sweep past the city
    float rayDepthWeight = mix(0.24, 1.0, smoothstep(1.6, 18.0, centerDist));
    color += sr * uSunrayStrength * rayDepthWeight;
  }

  gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface CityGraphicsRenderParams {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sunLight: THREE.DirectionalLight;
  sunDir: THREE.Vector3;
  bikeRoot: THREE.Object3D;
  riderRoot: THREE.Object3D;
  worldRoot: THREE.Object3D;
  workshopRoot: THREE.Object3D;
  hdriSkyboxMesh: THREE.Object3D;
  contactShadow: THREE.Object3D;
  bikeAnchor: THREE.Object3D;
  roamY: number;
  roamGradePercent: number;
  airClearanceM: number;
  cameraPreset: CameraPreset;
  quality: QualityLevel;
  isLowEnd: boolean;
  env: EnvironmentAtmosphere;
  mood: CitySkyMood;
  dtSec: number;
  dofOverride01?: number | null;
  snapFocus?: boolean;
  bloomEnabled?: boolean;
  bloomStrength?: number;
  sunraysEnabled?: boolean;
  dofEnabled?: boolean;
  reflectionsEnabled?: boolean;
}

const _drawSize = new THREE.Vector2();
const _savedClearColor = new THREE.Color();
const _focusWorld = new THREE.Vector3();
const _sunWorldPos = new THREE.Vector3();
const _sunProj = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _shadowRight = new THREE.Vector3();
const _shadowUp = new THREE.Vector3();
const _shadowForward = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _heroMatrix = new THREE.Matrix4();
const _bikeWorldPos = new THREE.Vector3();
const _quadInvQuat = new THREE.Quaternion();
const _contactLocal = new THREE.Vector3();

function isMatteBikeMaterial(mat: THREE.Material | THREE.Material[] | undefined): boolean {
  if (!mat) return true;
  const m = Array.isArray(mat) ? mat[0] : mat;
  if (!m) return true;
  const std = m as THREE.MeshStandardMaterial;
  if (typeof std.roughness === 'number') {
    const metal = typeof std.metalness === 'number' ? std.metalness : 0;
    // Skip matte rubber tires, bar tape, and suede/cloth saddles so only glossy/metallic bike parts reflect
    return std.roughness > 0.72 && metal < 0.25;
  }
  return true;
}

export class CityGraphicsSystem {
  // Cached procedural HDRI bundle
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private hdriCubeTarget: THREE.WebGLCubeRenderTarget | null = null;
  private hdriPmremTarget: THREE.WebGLRenderTarget | null = null;
  private hdriBundle: CityHdriBundle | null = null;
  private hdriFaceSize = 0;
  private hdriSunKey = '';

  // Dedicated real-time soft shadow for bike + character
  private heroShadowRt: THREE.WebGLRenderTarget | null = null;
  private heroShadowSize = 0;
  private heroShadowCam = new THREE.OrthographicCamera(-2.2, 2.2, 2.2, -2.2, 0.5, 22);
  private heroMaskMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  private heroQuadGeo: THREE.PlaneGeometry;
  private heroQuadMat: THREE.ShaderMaterial;
  public readonly heroShadowQuad: THREE.Mesh;

  // Shared full-screen post-processing resources
  private fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private fsGeo: THREE.BufferGeometry;
  private fsScene = new THREE.Scene();
  private fsMesh: THREE.Mesh;
  private bikeNormalMat = new THREE.ShaderMaterial({
    name: 'CityBikeNormalDepth',
    vertexShader: BIKE_NORMAL_VERT,
    fragmentShader: BIKE_NORMAL_FRAG,
    side: THREE.FrontSide,
    fog: false,
    toneMapped: false,
  });

  private prefilterMat: THREE.ShaderMaterial;
  private kawaseDownMat: THREE.ShaderMaterial;
  private kawaseUpMat: THREE.ShaderMaterial;
  private sunrayMat: THREE.ShaderMaterial;
  private compositeMat: THREE.ShaderMaterial;

  private sceneRt: THREE.WebGLRenderTarget | null = null;
  private sceneDepthTex: THREE.DepthTexture | null = null;
  private bikeNormalRt: THREE.WebGLRenderTarget | null = null;
  private bloomARt: THREE.WebGLRenderTarget | null = null;
  private bloomBRt: THREE.WebGLRenderTarget | null = null;
  private bloomCRt: THREE.WebGLRenderTarget | null = null;
  private sunrayRt: THREE.WebGLRenderTarget | null = null;
  private targetW = 0;
  private targetH = 0;
  private smoothedFocusDist = 3.6;

  // Cached bike mesh lists (avoids scene.traverse every frame)
  private cachedBikeRoot: THREE.Object3D | null = null;
  private cachedHeroMeshes: THREE.Mesh[] = [];
  private cachedHeroCastSaved: boolean[] = [];
  private cachedMatteBikeMeshes: THREE.Mesh[] = [];
  private cachedMatteVisSaved: boolean[] = [];

  constructor(scene: THREE.Scene) {
    this.heroQuadGeo = new THREE.PlaneGeometry(1, 1);
    this.heroQuadGeo.rotateX(-Math.PI / 2);
    this.heroQuadMat = new THREE.ShaderMaterial({
      name: 'CityHeroSoftShadowRecv',
      uniforms: {
        uHeroShadowMap: { value: null },
        uHeroShadowMatrix: { value: new THREE.Matrix4() },
        uTexelSize: { value: new THREE.Vector2(1 / 256, 1 / 256) },
        uBlurRadius: { value: 4.8 },
        uShadowColor: { value: new THREE.Color(0x162030) },
        uOpacity: { value: 0.44 },
        uContactUv: { value: new THREE.Vector2(0.5, 0.5) },
        uContactStrength: { value: 0.28 },
      },
      vertexShader: HERO_SHADOW_RECV_VERT,
      fragmentShader: HERO_SHADOW_RECV_FRAG,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      fog: false,
      toneMapped: false,
    });
    this.heroShadowQuad = new THREE.Mesh(this.heroQuadGeo, this.heroQuadMat);
    this.heroShadowQuad.name = 'city_hero_soft_shadow';
    this.heroShadowQuad.visible = false;
    this.heroShadowQuad.frustumCulled = false;
    this.heroShadowQuad.renderOrder = 2;
    scene.add(this.heroShadowQuad);

    this.fsGeo = createFullscreenTriangleGeometry();
    this.prefilterMat = new THREE.ShaderMaterial({
      name: 'CityBloomPrefilter',
      uniforms: {
        tScene: { value: null },
        uTexelSize: { value: new THREE.Vector2(1, 1) },
        uThreshold: { value: 1.65 },
        uKnee: { value: 0.45 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLOOM_PREFILTER_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.kawaseDownMat = new THREE.ShaderMaterial({
      name: 'CityKawaseDown',
      uniforms: {
        tInput: { value: null },
        uTexelSize: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: KAWASE_DOWN_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.kawaseUpMat = new THREE.ShaderMaterial({
      name: 'CityKawaseUp',
      uniforms: {
        tLow: { value: null },
        tHigh: { value: null },
        uLowTexel: { value: new THREE.Vector2(1, 1) },
        uHighTexel: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: KAWASE_UP_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.sunrayMat = new THREE.ShaderMaterial({
      name: 'CitySunrays',
      uniforms: {
        tDepth: { value: null },
        tScene: { value: null },
        uSunUv: { value: new THREE.Vector2(0.5, 0.7) },
        uSunColor: { value: new THREE.Color(0xffe9c2) },
        uAspect: { value: 16 / 9 },
        uSamples: { value: 18 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: SUNRAY_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.compositeMat = new THREE.ShaderMaterial({
      name: 'CityComposite',
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        tBikeNormal: { value: null },
        tBloom: { value: null },
        tSunrays: { value: null },
        uTexelSize: { value: new THREE.Vector2(1, 1) },
        uCameraNear: { value: 0.15 },
        uCameraFar: { value: 350 },
        uProjMatrix: { value: new THREE.Matrix4() },
        uInvProjMatrix: { value: new THREE.Matrix4() },
        uFocusDist: { value: 3.6 },
        uFocusRange: { value: 20.0 },
        uMaxBlurPx: { value: 3.2 },
        uDofOverride: { value: -1.0 },
        uDofTaps: { value: 10 },
        uSsrSteps: { value: 12 },
        uSsrStrength: { value: 0.72 },
        uBloomStrength: { value: 0.36 },
        uSunrayStrength: { value: 0.42 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });
    this.fsMesh = new THREE.Mesh(this.fsGeo, this.compositeMat);
    this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);
  }

  public invalidateBikeCache(): void {
    this.cachedBikeRoot = null;
    this.cachedHeroMeshes.length = 0;
    this.cachedHeroCastSaved.length = 0;
    this.cachedMatteBikeMeshes.length = 0;
    this.cachedMatteVisSaved.length = 0;
  }

  public hideHeroShadow(): void {
    this.heroShadowQuad.visible = false;
  }

  public getHdriBundle(
    renderer: THREE.WebGLRenderer,
    mood: CitySkyMood,
    sunDir: THREE.Vector3,
    isLowEnd: boolean
  ): CityHdriBundle {
    const faceSize = isLowEnd ? 256 : 512;
    // Bucket sun direction slightly so minor continuous drags don't rebake PMREM every tick
    const sunKey = `${Math.round(sunDir.x * 20)},${Math.round(sunDir.y * 20)},${Math.round(sunDir.z * 20)}`;
    if (
      this.hdriBundle &&
      this.hdriBundle.mood === mood &&
      this.hdriFaceSize === faceSize &&
      this.hdriSunKey === sunKey
    ) {
      return this.hdriBundle;
    }

    const pal = CITY_MOOD_PALETTES[mood];
    if (!this.hdriCubeTarget || this.hdriFaceSize !== faceSize) {
      this.hdriCubeTarget?.dispose();
      this.hdriCubeTarget = new THREE.WebGLCubeRenderTarget(faceSize, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        type: THREE.HalfFloatType,
        colorSpace: THREE.LinearSRGBColorSpace,
        depthBuffer: false,
        stencilBuffer: false,
      });
      this.hdriFaceSize = faceSize;
    }

    const boxGeo = new THREE.BoxGeometry(10, 10, 10);
    const bakeMat = new THREE.ShaderMaterial({
      name: 'CityHdriSkyBake',
      uniforms: {
        uSunDir: { value: sunDir.clone().normalize() },
        uZenith: { value: new THREE.Color(pal.zenith) },
        uMidSky: { value: new THREE.Color(pal.midSky) },
        uHorizon: { value: new THREE.Color(pal.horizon) },
        uGroundHorizon: { value: new THREE.Color(pal.groundHorizon) },
        uGroundNadir: { value: new THREE.Color(pal.groundNadir) },
        uSunColor: { value: new THREE.Color(pal.sunColor) },
        uSunEnergy: { value: pal.sunEnergy },
        uCloudLit: { value: new THREE.Color(pal.cloudLit) },
        uCloudShadow: { value: new THREE.Color(pal.cloudShadow) },
        uCloudCoverage: { value: pal.cloudCoverage },
      },
      vertexShader: HDRI_BAKE_VERT,
      fragmentShader: HDRI_BAKE_FRAG,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: false,
    });
    const bakeScene = new THREE.Scene();
    const bakeMesh = new THREE.Mesh(boxGeo, bakeMat);
    bakeScene.add(bakeMesh);
    const cubeCam = new THREE.CubeCamera(0.5, 25, this.hdriCubeTarget);
    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    try {
      cubeCam.update(renderer, bakeScene);
      if (!this.pmremGenerator) {
        this.pmremGenerator = new THREE.PMREMGenerator(renderer);
        this.pmremGenerator.compileCubemapShader();
      }
      this.hdriPmremTarget?.dispose();
      this.hdriPmremTarget = this.pmremGenerator.fromCubemap(this.hdriCubeTarget.texture);
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      boxGeo.dispose();
      bakeMat.dispose();
    }

    this.hdriSunKey = sunKey;
    this.hdriBundle = {
      mood,
      skyTexture: this.hdriCubeTarget.texture,
      pmremEnvTexture: this.hdriPmremTarget.texture,
      horizonHex: pal.horizon,
      sunColorHex: pal.sunColor,
      sunrayColorHex: pal.sunrayColor,
      sunrayBaseStrength: pal.sunrayStrength,
    };
    return this.hdriBundle;
  }

  /**
   * Aligns `sunLight`'s orthographic shadow frustum forward of the camera
   * (covering on-screen city geometry) and snaps it in light space to texel
   * increments to eliminate shadow-edge crawling during motion.
   */
  public syncSunShadowCamera(
    sunLight: THREE.DirectionalLight,
    camera: THREE.Camera,
    sunDir: THREE.Vector3,
    groundY: number,
    halfExtent: number
  ): void {
    camera.getWorldDirection(_camFwd);
    let fx = _camFwd.x;
    let fz = _camFwd.z;
    const fLen = Math.hypot(fx, fz);
    if (fLen > 1e-4) {
      fx /= fLen;
      fz /= fLen;
    } else {
      fx = 0;
      fz = -1;
    }

    const forwardBias = halfExtent * 0.62;
    let tx = camera.position.x + fx * forwardBias;
    let ty = groundY;
    let tz = camera.position.z + fz * forwardBias;

    const mapSize = Math.max(256, sunLight.shadow.mapSize.width || 1024);
    const texelWorld = (halfExtent * 2) / mapSize;

    _shadowForward.copy(sunDir).normalize();
    _shadowRight.crossVectors(_worldUp, _shadowForward);
    if (_shadowRight.lengthSq() < 1e-5) {
      _shadowRight.set(1, 0, 0);
    } else {
      _shadowRight.normalize();
    }
    _shadowUp.crossVectors(_shadowForward, _shadowRight).normalize();

    const projR = tx * _shadowRight.x + ty * _shadowRight.y + tz * _shadowRight.z;
    const projU = tx * _shadowUp.x + ty * _shadowUp.y + tz * _shadowUp.z;
    const projF = tx * _shadowForward.x + ty * _shadowForward.y + tz * _shadowForward.z;
    const snapR = snapValueToStep(projR, texelWorld);
    const snapU = snapValueToStep(projU, texelWorld);

    tx = _shadowRight.x * snapR + _shadowUp.x * snapU + _shadowForward.x * projF;
    ty = _shadowRight.y * snapR + _shadowUp.y * snapU + _shadowForward.y * projF;
    tz = _shadowRight.z * snapR + _shadowUp.z * snapU + _shadowForward.z * projF;

    const sunDist = Math.max(76, halfExtent * 1.85);
    sunLight.target.position.set(tx, ty, tz);
    sunLight.position.set(
      tx + _shadowForward.x * sunDist,
      ty + _shadowForward.y * sunDist,
      tz + _shadowForward.z * sunDist
    );
    sunLight.target.updateMatrixWorld();
  }

  private ensureBikeCache(bikeRoot: THREE.Object3D, riderRoot: THREE.Object3D): void {
    if (this.cachedBikeRoot === bikeRoot && this.cachedHeroMeshes.length > 0) return;
    this.cachedBikeRoot = bikeRoot;
    this.cachedHeroMeshes.length = 0;
    this.cachedHeroCastSaved.length = 0;
    this.cachedMatteBikeMeshes.length = 0;
    this.cachedMatteVisSaved.length = 0;

    bikeRoot.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      this.cachedHeroMeshes.push(m);
      this.cachedHeroCastSaved.push(m.castShadow);

      // Determine whether this mesh belongs strictly to the bike (not inside riderRoot)
      let p: THREE.Object3D | null = obj;
      let isRider = false;
      while (p) {
        if (p === riderRoot) {
          isRider = true;
          break;
        }
        p = p.parent;
      }
      if (!isRider && isMatteBikeMaterial(m.material)) {
        this.cachedMatteBikeMeshes.push(m);
        this.cachedMatteVisSaved.push(m.visible);
      }
    });
  }

  private ensureRenderTargets(w: number, h: number, quality: QualityLevel, isLowEnd: boolean): void {
    const safeW = Math.max(2, Math.floor(w));
    const safeH = Math.max(2, Math.floor(h));
    const wantHeroSize = quality === 'low' || isLowEnd ? 192 : 256;

    if (!this.heroShadowRt || this.heroShadowSize !== wantHeroSize) {
      this.heroShadowRt?.dispose();
      this.heroShadowRt = new THREE.WebGLRenderTarget(wantHeroSize, wantHeroSize, {
        type: THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
      });
      this.heroShadowSize = wantHeroSize;
      this.heroQuadMat.uniforms.uHeroShadowMap.value = this.heroShadowRt.texture;
      this.heroQuadMat.uniforms.uTexelSize.value.set(1 / wantHeroSize, 1 / wantHeroSize);
    }

    if (this.sceneRt && this.targetW === safeW && this.targetH === safeH) {
      return;
    }

    this.releasePostTargets();
    this.targetW = safeW;
    this.targetH = safeH;

    this.sceneDepthTex = new THREE.DepthTexture(safeW, safeH, THREE.UnsignedIntType);
    this.sceneDepthTex.format = THREE.DepthFormat;
    this.sceneDepthTex.minFilter = THREE.NearestFilter;
    this.sceneDepthTex.magFilter = THREE.NearestFilter;

    this.sceneRt = new THREE.WebGLRenderTarget(safeW, safeH, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      colorSpace: THREE.LinearSRGBColorSpace,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: this.sceneDepthTex,
    });

    const halfW = Math.max(2, Math.floor(safeW / 2));
    const halfH = Math.max(2, Math.floor(safeH / 2));
    this.bikeNormalRt = new THREE.WebGLRenderTarget(halfW, halfH, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });

    const qW = Math.max(2, Math.floor(safeW / 4));
    const qH = Math.max(2, Math.floor(safeH / 4));
    const eW = Math.max(2, Math.floor(safeW / 8));
    const eH = Math.max(2, Math.floor(safeH / 8));
    const hdrOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      colorSpace: THREE.LinearSRGBColorSpace,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.bloomARt = new THREE.WebGLRenderTarget(qW, qH, hdrOpts);
    this.bloomBRt = new THREE.WebGLRenderTarget(eW, eH, hdrOpts);
    this.bloomCRt = new THREE.WebGLRenderTarget(qW, qH, hdrOpts);
    this.sunrayRt = new THREE.WebGLRenderTarget(qW, qH, hdrOpts);

    this.prefilterMat.uniforms.tScene.value = this.sceneRt.texture;
    this.prefilterMat.uniforms.uTexelSize.value.set(1 / qW, 1 / qH);
    this.kawaseDownMat.uniforms.tInput.value = this.bloomARt.texture;
    this.kawaseDownMat.uniforms.uTexelSize.value.set(1 / qW, 1 / qH);
    this.kawaseUpMat.uniforms.tLow.value = this.bloomBRt.texture;
    this.kawaseUpMat.uniforms.tHigh.value = this.bloomARt.texture;
    this.kawaseUpMat.uniforms.uLowTexel.value.set(1 / eW, 1 / eH);
    this.kawaseUpMat.uniforms.uHighTexel.value.set(1 / qW, 1 / qH);
    this.sunrayMat.uniforms.tDepth.value = this.sceneDepthTex;
    this.sunrayMat.uniforms.tScene.value = this.sceneRt.texture;
    this.compositeMat.uniforms.tScene.value = this.sceneRt.texture;
    this.compositeMat.uniforms.tDepth.value = this.sceneDepthTex;
    this.compositeMat.uniforms.tBikeNormal.value = this.bikeNormalRt.texture;
    this.compositeMat.uniforms.tBloom.value = this.bloomCRt.texture;
    this.compositeMat.uniforms.tSunrays.value = this.sunrayRt.texture;
    this.compositeMat.uniforms.uTexelSize.value.set(1 / safeW, 1 / safeH);
  }

  public render(params: CityGraphicsRenderParams): void {
    const {
      renderer,
      scene,
      camera,
      sunLight,
      sunDir,
      bikeRoot,
      riderRoot,
      worldRoot,
      workshopRoot,
      hdriSkyboxMesh,
      contactShadow,
      bikeAnchor,
      roamY,
      roamGradePercent,
      airClearanceM,
      cameraPreset,
      quality,
      isLowEnd,
      env,
      mood,
      dtSec,
      dofOverride01,
      snapFocus,
      bloomEnabled = true,
      bloomStrength = 0.35,
      sunraysEnabled = true,
      dofEnabled = true,
      reflectionsEnabled = true,
    } = params;

    renderer.getDrawingBufferSize(_drawSize);
    if (_drawSize.x < 2 || _drawSize.y < 2) return;

    this.ensureRenderTargets(_drawSize.x, _drawSize.y, quality, isLowEnd);
    this.ensureBikeCache(bikeRoot, riderRoot);

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevBg = scene.background;
    const prevOverride = scene.overrideMaterial;
    const prevWorldVis = worldRoot.visible;
    const prevWorkshopVis = workshopRoot.visible;
    const prevSkyVis = hdriSkyboxMesh.visible;
    const prevContactVis = contactShadow.visible;
    const prevRiderVis = riderRoot.visible;
    renderer.getClearColor(_savedClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    const safeSunY = Math.max(0.28, sunDir.y);
    const isHigh = quality === 'high' && !isLowEnd;
    const isLow = quality === 'low' || isLowEnd;
    let heroCastOverridden = false;
    let matteVisOverridden = false;

    try {
      // ------------------------------------------------------------------
      // PASS 0: Real-time soft directional shadow silhouette (bike + rider)
      // ------------------------------------------------------------------
      bikeAnchor.getWorldPosition(_bikeWorldPos);
      const focusY = _bikeWorldPos.y + 0.85;
      const heroExtent = 2.15 + Math.min(1.0, airClearanceM * 0.35);
      this.heroShadowCam.left = -heroExtent;
      this.heroShadowCam.right = heroExtent;
      this.heroShadowCam.top = heroExtent;
      this.heroShadowCam.bottom = -heroExtent;
      this.heroShadowCam.updateProjectionMatrix();

      this.heroShadowCam.position.set(
        _bikeWorldPos.x + sunDir.x * 8.5,
        focusY + sunDir.y * 8.5,
        _bikeWorldPos.z + sunDir.z * 8.5
      );
      this.heroShadowCam.lookAt(_bikeWorldPos.x, focusY, _bikeWorldPos.z);
      this.heroShadowCam.updateMatrixWorld();
      _heroMatrix.multiplyMatrices(
        this.heroShadowCam.projectionMatrix,
        this.heroShadowCam.matrixWorldInverse
      );

      renderer.shadowMap.autoUpdate = false;
      worldRoot.visible = false;
      workshopRoot.visible = false;
      hdriSkyboxMesh.visible = false;
      contactShadow.visible = false;
      this.heroShadowQuad.visible = false;
      scene.background = null;
      scene.overrideMaterial = this.heroMaskMat;

      renderer.setRenderTarget(this.heroShadowRt);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = true;
      renderer.render(scene, this.heroShadowCam);

      // Position & orient soft shadow receiver quad flush with the road beneath the bike
      const horizLen = Math.hypot(sunDir.x, sunDir.z);
      const rawShift = (0.85 * horizLen) / safeSunY;
      const clampedShift = Math.min(2.2, rawShift);
      const dirX = horizLen > 1e-4 ? -sunDir.x / horizLen : 0;
      const dirZ = horizLen > 1e-4 ? -sunDir.z / horizLen : 1;
      const quadX = _bikeWorldPos.x + dirX * clampedShift;
      const quadZ = _bikeWorldPos.z + dirZ * clampedShift;
      const quadSpan = Math.max(6.4, Math.min(11.0, 4.8 + clampedShift * 2.2 + airClearanceM * 0.9));
      this.heroShadowQuad.position.set(quadX, roamY + 0.014, quadZ);
      const pitchRad = THREE.MathUtils.clamp(Math.atan(roamGradePercent / 100), -0.35, 0.35);
      this.heroShadowQuad.rotation.set(pitchRad, 0, 0);
      this.heroShadowQuad.scale.set(quadSpan, 1, quadSpan);
      this.heroShadowQuad.updateMatrixWorld();

      // Project exact tire contact point into quad UV so ambient pool stays directly under bike
      _quadInvQuat.copy(this.heroShadowQuad.quaternion).invert();
      _contactLocal
        .set(_bikeWorldPos.x - quadX, 0, _bikeWorldPos.z - quadZ)
        .applyQuaternion(_quadInvQuat);
      this.heroQuadMat.uniforms.uContactUv.value.set(
        0.5 + _contactLocal.x / quadSpan,
        0.5 - _contactLocal.z / quadSpan
      );
      this.heroQuadMat.uniforms.uHeroShadowMatrix.value.copy(_heroMatrix);
      const airFade = Math.max(0.18, 1 - airClearanceM * 0.36);
      const moodShadowOpacity =
        mood === 'rain' ? 0.16 : mood === 'night' ? 0.24 : mood === 'dusk' ? 0.40 : 0.52;
      this.heroQuadMat.uniforms.uOpacity.value = moodShadowOpacity * airFade;
      this.heroQuadMat.uniforms.uContactStrength.value = 0.34 * airFade;
      this.heroQuadMat.uniforms.uBlurRadius.value =
        (isLow ? 3.8 : 5.2) + airClearanceM * 1.8 + (1.0 - safeSunY) * 2.2;
      this.heroQuadMat.uniforms.uShadowColor.value.setHex(
        mood === 'golden' || mood === 'dusk' ? 0x1b1f33 : 0x152030
      );

      // ------------------------------------------------------------------
      // PASS 1: Main HDR beauty + hardware depth (with screen-only hard GLB shadows)
      // ------------------------------------------------------------------
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;
      worldRoot.visible = prevWorldVis;
      workshopRoot.visible = prevWorkshopVis;
      hdriSkyboxMesh.visible = prevSkyVis;
      contactShadow.visible = false; // Replaced by real-time soft shadow on City
      this.heroShadowQuad.visible = true;

      // Disable hero castShadow for sunLight so bike/rider don't duplicate a hard shadow over their soft shadow
      const heroMeshes = this.cachedHeroMeshes;
      for (let i = 0; i < heroMeshes.length; i++) {
        this.cachedHeroCastSaved[i] = heroMeshes[i].castShadow;
        heroMeshes[i].castShadow = false;
      }
      heroCastOverridden = true;

      renderer.shadowMap.autoUpdate = prevShadowAuto;
      if (sunLight.castShadow && renderer.shadowMap.enabled) {
        renderer.shadowMap.needsUpdate = true;
      }
      renderer.setRenderTarget(this.sceneRt);
      renderer.setClearColor(_savedClearColor, prevClearAlpha);
      renderer.render(scene, camera);

      for (let i = 0; i < heroMeshes.length; i++) {
        heroMeshes[i].castShadow = this.cachedHeroCastSaved[i];
      }
      heroCastOverridden = false;

      // ------------------------------------------------------------------
      // PASS 2: Half-res bike-only view-space normal + linear depth for SSR
      // ------------------------------------------------------------------
      if (!isLow && reflectionsEnabled) {
        renderer.shadowMap.autoUpdate = false;
        worldRoot.visible = false;
        workshopRoot.visible = false;
        hdriSkyboxMesh.visible = false;
        this.heroShadowQuad.visible = false;
        riderRoot.visible = false;
        const matteMeshes = this.cachedMatteBikeMeshes;
        for (let i = 0; i < matteMeshes.length; i++) {
          this.cachedMatteVisSaved[i] = matteMeshes[i].visible;
          matteMeshes[i].visible = false;
        }
        matteVisOverridden = true;
        scene.background = null;
        scene.overrideMaterial = this.bikeNormalMat;

        renderer.setRenderTarget(this.bikeNormalRt);
        renderer.setClearColor(0x000000, 0);
        renderer.render(scene, camera);

        for (let i = 0; i < matteMeshes.length; i++) {
          matteMeshes[i].visible = this.cachedMatteVisSaved[i];
        }
        matteVisOverridden = false;
        riderRoot.visible = prevRiderVis;
        worldRoot.visible = prevWorldVis;
        workshopRoot.visible = prevWorkshopVis;
        hdriSkyboxMesh.visible = prevSkyVis;
        scene.background = prevBg;
        scene.overrideMaterial = prevOverride;
      }

      // ------------------------------------------------------------------
      // PASS 3 & 4: Dual-Kawase Bloom (quarter-res -> eighth-res -> quarter-res)
      // ------------------------------------------------------------------
      const bloomActive = bloomEnabled && bloomStrength > 0.005;
      if (bloomActive) {
        this.prefilterMat.uniforms.uThreshold.value = mood === 'night' ? 1.15 : 1.65;
        this.fsMesh.material = this.prefilterMat;
        renderer.setRenderTarget(this.bloomARt);
        renderer.render(this.fsScene, this.fsCam);

        this.fsMesh.material = this.kawaseDownMat;
        renderer.setRenderTarget(this.bloomBRt);
        renderer.render(this.fsScene, this.fsCam);

        this.fsMesh.material = this.kawaseUpMat;
        renderer.setRenderTarget(this.bloomCRt);
        renderer.render(this.fsScene, this.fsCam);
      } else {
        renderer.setRenderTarget(this.bloomCRt);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, false, false);
      }

      // ------------------------------------------------------------------
      // PASS 5: Quarter-res depth-occluded Sunrays (crepuscular god rays)
      // ------------------------------------------------------------------
      camera.getWorldDirection(_camFwd);
      const sunFacing = _camFwd.dot(sunDir);
      const pal = CITY_MOOD_PALETTES[mood];
      let sunrayStrength = 0;
      if (sunraysEnabled && sunFacing > 0.08 && pal.sunrayStrength > 0.01) {
        _sunWorldPos.copy(camera.position).addScaledVector(sunDir, 200);
        _sunProj.copy(_sunWorldPos).project(camera);
        const sunU = _sunProj.x * 0.5 + 0.5;
        const sunV = _sunProj.y * 0.5 + 0.5;
        const offScreen = Math.max(Math.abs(_sunProj.x) - 1.0, Math.abs(_sunProj.y) - 1.0, 0);
        const screenFade = Math.max(0, 1 - offScreen / 1.15);
        const facingFade = THREE.MathUtils.smoothstep(sunFacing, 0.08, 0.55);
        sunrayStrength = pal.sunrayStrength * screenFade * facingFade * (isLow ? 0.85 : 1.0);
        if (sunrayStrength > 0.005) {
          this.sunrayMat.uniforms.uSunUv.value.set(sunU, sunV);
          this.sunrayMat.uniforms.uSunColor.value.setHex(pal.sunrayColor);
          this.sunrayMat.uniforms.uAspect.value = _drawSize.x / _drawSize.y;
          this.sunrayMat.uniforms.uSamples.value = isHigh ? 24 : isLow ? 12 : 18;
          this.fsMesh.material = this.sunrayMat;
          renderer.setRenderTarget(this.sunrayRt);
          renderer.render(this.fsScene, this.fsCam);
        } else {
          renderer.setRenderTarget(this.sunrayRt);
          renderer.setClearColor(0x000000, 0);
          renderer.clear(true, false, false);
        }
      } else {
        renderer.setRenderTarget(this.sunrayRt);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, false, false);
      }

      // ------------------------------------------------------------------
      // PASS 6: Unified Composite (DOF + Bike SSR + Bloom + Sunrays + ACES)
      // ------------------------------------------------------------------
      const isPov =
        cameraPreset === 'firstperson' || cameraPreset === 'chest' || cameraPreset === 'cockpit';
      _focusWorld.set(_bikeWorldPos.x, _bikeWorldPos.y + 0.78, _bikeWorldPos.z);
      const hasDofOverride =
        typeof dofOverride01 === 'number' && Number.isFinite(dofOverride01);
      const clampedOverride = hasDofOverride
        ? Math.max(0, Math.min(1, dofOverride01))
        : -1.0;
      let targetFocus = isPov ? 22.0 : Math.max(1.4, camera.position.distanceTo(_focusWorld));
      if (hasDofOverride) {
        camera.getWorldDirection(_camFwd);
        const proj =
          (_focusWorld.x - camera.position.x) * _camFwd.x +
          (_focusWorld.y - camera.position.y) * _camFwd.y +
          (_focusWorld.z - camera.position.z) * _camFwd.z;
        targetFocus = THREE.MathUtils.clamp(
          proj > 0.35 ? proj : camera.position.distanceTo(_focusWorld),
          Math.max(0.25, camera.near + 0.05),
          Math.max(1.0, camera.far * 0.85)
        );
      }
      if (snapFocus) {
        this.smoothedFocusDist = targetFocus;
      } else {
        const safeDt = Math.min(0.1, Math.max(0.001, dtSec || 0.016));
        this.smoothedFocusDist = THREE.MathUtils.damp(this.smoothedFocusDist, targetFocus, 14, safeDt);
      }

      const cu = this.compositeMat.uniforms;
      cu.uCameraNear.value = camera.near;
      cu.uCameraFar.value = camera.far;
      cu.uProjMatrix.value.copy(camera.projectionMatrix);
      cu.uInvProjMatrix.value.copy(camera.projectionMatrixInverse);
      cu.uFocusDist.value = this.smoothedFocusDist;
      cu.uFocusRange.value = isPov ? 55.0 : 18.0;
      cu.uDofOverride.value = clampedOverride;
      cu.uMaxBlurPx.value = hasDofOverride
        ? clampedOverride <= 0.001
          ? 0.0
          : Math.max(10.0 * clampedOverride, 26.0 * clampedOverride * (_drawSize.y / 1080))
        : !dofEnabled
        ? 0.0
        : isPov
        ? 1.8
        : isHigh
        ? 4.8
        : isLow
        ? 2.6
        : 3.8;
      cu.uDofTaps.value = !dofEnabled && !hasDofOverride ? 0 : isHigh ? 12 : isLow ? 8 : 10;
      cu.uSsrSteps.value = isLow || !reflectionsEnabled ? 0 : isHigh ? 16 : 12;
      cu.uSsrStrength.value =
        isLow || !reflectionsEnabled ? 0.0 : 0.72 + env.wetRoad01 * 0.14;
      const baseBloomScale = mood === 'rain' ? 0.10 : mood === 'night' ? 0.30 : 0.18;
      cu.uBloomStrength.value = bloomActive
        ? baseBloomScale * (Math.max(0, Math.min(1.5, bloomStrength)) / 0.35)
        : 0.0;
      cu.uSunrayStrength.value = sunraysEnabled ? sunrayStrength : 0.0;

      this.fsMesh.material = this.compositeMat;
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(_savedClearColor, prevClearAlpha);
      renderer.render(this.fsScene, this.fsCam);
    } finally {
      if (heroCastOverridden) {
        const heroMeshes = this.cachedHeroMeshes;
        for (let i = 0; i < heroMeshes.length; i++) {
          heroMeshes[i].castShadow = this.cachedHeroCastSaved[i];
        }
      }
      if (matteVisOverridden) {
        const matteMeshes = this.cachedMatteBikeMeshes;
        for (let i = 0; i < matteMeshes.length; i++) {
          matteMeshes[i].visible = this.cachedMatteVisSaved[i];
        }
      }
      worldRoot.visible = prevWorldVis;
      workshopRoot.visible = prevWorkshopVis;
      hdriSkyboxMesh.visible = prevSkyVis;
      contactShadow.visible = prevContactVis;
      riderRoot.visible = prevRiderVis;
      this.heroShadowQuad.visible = false;
      scene.background = prevBg;
      scene.overrideMaterial = prevOverride;
      renderer.setClearColor(_savedClearColor, prevClearAlpha);
      renderer.autoClear = prevAutoClear;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.setRenderTarget(prevTarget);
    }
  }

  private releasePostTargets(): void {
    this.sceneRt?.dispose();
    this.sceneRt = null;
    this.sceneDepthTex?.dispose();
    this.sceneDepthTex = null;
    this.bikeNormalRt?.dispose();
    this.bikeNormalRt = null;
    this.bloomARt?.dispose();
    this.bloomARt = null;
    this.bloomBRt?.dispose();
    this.bloomBRt = null;
    this.bloomCRt?.dispose();
    this.bloomCRt = null;
    this.sunrayRt?.dispose();
    this.sunrayRt = null;
    this.targetW = 0;
    this.targetH = 0;
  }

  /** Frees offscreen render targets when leaving the City map to save VRAM on 4GB devices. */
  public releaseTransientTargets(): void {
    this.heroShadowQuad.visible = false;
    this.releasePostTargets();
    this.heroShadowRt?.dispose();
    this.heroShadowRt = null;
    this.heroShadowSize = 0;
  }

  public dispose(): void {
    this.releaseTransientTargets();
    this.hdriCubeTarget?.dispose();
    this.hdriCubeTarget = null;
    this.hdriPmremTarget?.dispose();
    this.hdriPmremTarget = null;
    this.hdriBundle = null;
    this.pmremGenerator?.dispose();
    this.pmremGenerator = null;
    this.heroShadowQuad.parent?.remove(this.heroShadowQuad);
    this.heroQuadGeo.dispose();
    this.heroQuadMat.dispose();
    this.heroMaskMat.dispose();
    this.bikeNormalMat.dispose();
    this.fsGeo.dispose();
    this.prefilterMat.dispose();
    this.kawaseDownMat.dispose();
    this.kawaseUpMat.dispose();
    this.sunrayMat.dispose();
    this.compositeMat.dispose();
    this.invalidateBikeCache();
  }
}
