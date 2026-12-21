import * as THREE from 'three';

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const DOF_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec2 uTexelSize;
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uFocusDist;
uniform float uDof;
uniform float uMaxBlurPx;
uniform int uTaps;
varying vec2 vUv;

float linearizeDepth(float d) {
  return (uCameraNear * uCameraFar) / max(0.0001, uCameraFar - d * (uCameraFar - uCameraNear));
}

float computeCoC(float dist, float sharpHalf) {
  if (dist >= uFocusDist - sharpHalf && dist <= uFocusDist + sharpHalf) {
    return 0.0;
  }
  float curve = pow(clamp(uDof, 0.0, 1.0), 0.72);
  if (dist > uFocusDist + sharpHalf) {
    float farFalloff = max(1.1, uFocusDist * mix(2.6, 0.52, curve));
    return clamp((dist - (uFocusDist + sharpHalf)) / farFalloff, 0.0, 1.0);
  }
  float nearFalloff = max(0.6, uFocusDist * mix(1.4, 0.42, curve));
  return clamp(((uFocusDist - sharpHalf) - dist) / nearFalloff, 0.0, 0.85);
}

void main() {
  vec3 centerColor = texture2D(tScene, vUv).rgb;
  float centerDepth = texture2D(tDepth, vUv).r;
  float centerDist = linearizeDepth(centerDepth);

  float sharpHalf = mix(max(0.55, uFocusDist * 0.36), max(0.28, uFocusDist * 0.14), clamp(uDof, 0.0, 1.0));
  float coc = computeCoC(centerDist, sharpHalf);

  vec3 outColor = centerColor;
  if (coc > 0.02 && uMaxBlurPx > 0.15 && uTaps > 0) {
    float radiusPx = coc * uMaxBlurPx;
    float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    vec3 acc = centerColor;
    float wSum = 1.0;
    float fTaps = float(uTaps);

    for (int i = 0; i < 16; i++) {
      if (i >= uTaps) break;
      float fi = float(i) + 0.5;
      float r = sqrt(fi / fTaps) * radiusPx;
      float theta = fi * 2.39996323 + ang;
      vec2 suv = clamp(vUv + vec2(cos(theta), sin(theta)) * r * uTexelSize, vec2(0.001), vec2(0.999));

      float sDepth = texture2D(tDepth, suv).r;
      float sDist = linearizeDepth(sDepth);
      vec3 sc = texture2D(tScene, suv).rgb;

      float w = 1.0;
      // Guard sharp foreground bike/rider from bleeding into blurred background
      if (centerDist > uFocusDist + sharpHalf && sDist < uFocusDist + sharpHalf * 0.85) {
        w = 0.06;
      } else {
        float lum = dot(sc, vec3(0.299, 0.587, 0.114));
        w += max(0.0, lum - 0.85) * 0.28 * uDof;
      }

      acc += sc * w;
      wSum += w;
    }

    outColor = acc / wSum;
  }

  gl_FragColor = vec4(max(outColor, vec3(0.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface MontageDofRenderParams {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  focusWorld: THREE.Vector3;
  dof01: number;
  dtSec: number;
  snapFocus: boolean;
  isSoftwareGl: boolean;
  isLowEnd: boolean;
}

const _drawSize = new THREE.Vector2();
const _savedClearColor = new THREE.Color();
const _camFwd = new THREE.Vector3();
const _toSubject = new THREE.Vector3();

export class MontageDofPass {
  private fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private fsGeo: THREE.BufferGeometry;
  private fsScene = new THREE.Scene();
  private fsMesh: THREE.Mesh;
  private dofMat: THREE.ShaderMaterial;

  private sceneRt: THREE.WebGLRenderTarget | null = null;
  private depthTex: THREE.DepthTexture | null = null;
  private targetW = 0;
  private targetH = 0;
  private smoothedFocusDist = 3.2;

  constructor() {
    this.fsGeo = new THREE.BufferGeometry();
    this.fsGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
    );
    this.dofMat = new THREE.ShaderMaterial({
      name: 'MontageDofPass',
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        uTexelSize: { value: new THREE.Vector2(1, 1) },
        uCameraNear: { value: 0.15 },
        uCameraFar: { value: 350 },
        uFocusDist: { value: 3.2 },
        uDof: { value: 0 },
        uMaxBlurPx: { value: 0 },
        uTaps: { value: 12 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: DOF_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });
    this.fsMesh = new THREE.Mesh(this.fsGeo, this.dofMat);
    this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);
  }

  private ensureTargets(renderer: THREE.WebGLRenderer, w: number, h: number): void {
    const safeW = Math.max(2, Math.floor(w));
    const safeH = Math.max(2, Math.floor(h));
    if (this.sceneRt && this.targetW === safeW && this.targetH === safeH) {
      return;
    }

    this.releaseTargets();
    this.targetW = safeW;
    this.targetH = safeH;

    const isWebGL2 = renderer.capabilities.isWebGL2;
    const supportsFloatRt =
      isWebGL2 &&
      (renderer.extensions.has('EXT_color_buffer_float') ||
        renderer.extensions.has('EXT_color_buffer_half_float'));

    this.depthTex = new THREE.DepthTexture(
      safeW,
      safeH,
      isWebGL2 ? THREE.UnsignedIntType : THREE.UnsignedShortType
    );
    this.depthTex.format = THREE.DepthFormat;
    this.depthTex.minFilter = THREE.NearestFilter;
    this.depthTex.magFilter = THREE.NearestFilter;

    this.sceneRt = new THREE.WebGLRenderTarget(safeW, safeH, {
      type: supportsFloatRt ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      colorSpace: THREE.LinearSRGBColorSpace,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: this.depthTex,
    });

    this.dofMat.uniforms.tScene.value = this.sceneRt.texture;
    this.dofMat.uniforms.tDepth.value = this.depthTex;
    this.dofMat.uniforms.uTexelSize.value.set(1 / safeW, 1 / safeH);
  }

  /**
   * Renders `scene` with real 3D Depth of Field when `dof01 > 0.001`.
   * Returns `false` if DOF is disabled so caller can render directly without extra FBO overhead.
   */
  public render(params: MontageDofRenderParams): boolean {
    const {
      renderer,
      scene,
      camera,
      focusWorld,
      dof01,
      dtSec,
      snapFocus,
      isSoftwareGl,
      isLowEnd,
    } = params;

    const clampedDof = Math.max(0, Math.min(1, Number.isFinite(dof01) ? dof01 : 0));
    if (clampedDof <= 0.001) {
      return false;
    }

    renderer.getDrawingBufferSize(_drawSize);
    if (_drawSize.x < 2 || _drawSize.y < 2) {
      return false;
    }

    this.ensureTargets(renderer, _drawSize.x, _drawSize.y);
    if (!this.sceneRt) return false;

    camera.getWorldDirection(_camFwd);
    _toSubject.subVectors(focusWorld, camera.position);
    const projDist = _toSubject.dot(_camFwd);
    const directDist = camera.position.distanceTo(focusWorld);
    const targetFocus = THREE.MathUtils.clamp(
      projDist > 0.35 ? projDist : directDist,
      Math.max(0.25, camera.near + 0.05),
      Math.max(1.0, camera.far * 0.85)
    );

    if (snapFocus) {
      this.smoothedFocusDist = targetFocus;
    } else {
      const safeDt = Math.min(0.1, Math.max(0.001, dtSec || 0.016));
      this.smoothedFocusDist = THREE.MathUtils.damp(this.smoothedFocusDist, targetFocus, 16, safeDt);
    }

    const resScale = _drawSize.y / 1080;
    const baseMaxAt1080 = isSoftwareGl ? 18.0 : 26.0;
    const maxBlurPx = Math.max(10.0 * clampedDof, baseMaxAt1080 * clampedDof * resScale);
    const taps = isSoftwareGl ? 8 : isLowEnd ? 10 : clampedDof > 0.35 ? 16 : 12;

    const u = this.dofMat.uniforms;
    u.uCameraNear.value = camera.near;
    u.uCameraFar.value = camera.far;
    u.uFocusDist.value = this.smoothedFocusDist;
    u.uDof.value = clampedDof;
    u.uMaxBlurPx.value = maxBlurPx;
    u.uTaps.value = taps;

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.getClearColor(_savedClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    try {
      renderer.setRenderTarget(this.sceneRt);
      renderer.setClearColor(_savedClearColor, prevClearAlpha);
      renderer.autoClear = true;
      renderer.render(scene, camera);

      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(_savedClearColor, prevClearAlpha);
      renderer.render(this.fsScene, this.fsCam);
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(_savedClearColor, prevClearAlpha);
      renderer.autoClear = prevAutoClear;
    }

    return true;
  }

  public releaseTargets(): void {
    this.sceneRt?.dispose();
    this.sceneRt = null;
    this.depthTex?.dispose();
    this.depthTex = null;
    this.targetW = 0;
    this.targetH = 0;
  }

  public dispose(): void {
    this.releaseTargets();
    this.fsGeo.dispose();
    this.dofMat.dispose();
  }
}
