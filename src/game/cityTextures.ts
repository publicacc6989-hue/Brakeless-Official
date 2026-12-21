/**
 * Poly Haven 1024x1024 (`1k`, CC0) PBR texture suite and world-space shader
 * patching for the New York City map (`cityWorld.ts`).
 *
 * Uses `THREE.MeshStandardMaterial` + `onBeforeCompile` (mirroring the Swiss Alps
 * triplanar PBR pipeline) so:
 *  - Every road strip (`t_76`, `t_77`, `t_78`, `t_79`, `t_80`, `t_81`, `t_82`, `t_83`, `t_84`)
 *    shares seamless world-space XZ 1K asphalt (diffuse + normal + roughness) with zero
 *    UV stretching or seams between adjacent strips.
 *  - Marked roads retain their crisp painted lane lines, double center lines, crosswalks,
 *    turn arrows, and text directly from the original tiny GLB mask texture.
 *  - Overpass/bridge concrete (`t_26`, `t_59`), curbs (`t_74`), walls, brick facades,
 *    and tree bark use world-space triplanar mapping to eliminate UV smearing on vertical
 *    and angled faces.
 *  - Sidewalks (`t_75`, `t_86`), plazas (`t_85`), and grass (`t_27`, `t_32`) use
 *    physically-scaled world-space XZ planar tiling with macro anti-tiling variation.
 */
import * as THREE from 'three';
import {
  CityPolyHavenMode,
  CityPolyHavenOverride,
  CityPolyHavenSlot,
} from './cityOcclusionMath';

export interface CityPolyHavenSlotTextures {
  diff: THREE.Texture;
  normal: THREE.Texture;
  rough: THREE.Texture | null;
}

export interface CityPolyHavenTextureSet {
  slots: Record<CityPolyHavenSlot, CityPolyHavenSlotTextures>;
  flatNormal: THREE.DataTexture;
  wetRoadUniform: { value: number };
  waitForCore: () => Promise<void>;
  waitForAll: () => Promise<void>;
  setAnisotropy: (anisotropy: number) => void;
  dispose: () => void;
}

interface SlotAssetDef {
  diff: string;
  normal: string;
  rough?: string;
  core: boolean;
  keepNormalOnLowEnd: boolean;
}

const SLOT_ASSET_DEFS: Record<CityPolyHavenSlot, SlotAssetDef> = {
  asphalt: {
    diff: '/textures/city/asphalt_04_diff_1k.jpg',
    normal: '/textures/city/asphalt_04_nor_gl_1k.jpg',
    rough: '/textures/city/asphalt_04_rough_1k.jpg',
    core: true,
    keepNormalOnLowEnd: true,
  },
  concreteLayers: {
    diff: '/textures/city/concrete_layers_diff_1k.jpg',
    normal: '/textures/city/concrete_layers_nor_gl_1k.jpg',
    core: true,
    keepNormalOnLowEnd: true,
  },
  brushedConcrete: {
    diff: '/textures/city/brushed_concrete_diff_1k.jpg',
    normal: '/textures/city/brushed_concrete_nor_gl_1k.jpg',
    core: true,
    keepNormalOnLowEnd: false,
  },
  concretePavers: {
    diff: '/textures/city/concrete_pavers_diff_1k.jpg',
    normal: '/textures/city/concrete_pavers_nor_gl_1k.jpg',
    core: true,
    keepNormalOnLowEnd: true,
  },
  concreteTiles: {
    diff: '/textures/city/concrete_pavement_02_diff_1k.jpg',
    normal: '/textures/city/concrete_pavement_02_nor_gl_1k.jpg',
    core: true,
    keepNormalOnLowEnd: true,
  },
  cobblestone: {
    diff: '/textures/city/cobblestone_pavement_diff_1k.jpg',
    normal: '/textures/city/cobblestone_pavement_nor_gl_1k.jpg',
    core: false,
    keepNormalOnLowEnd: false,
  },
  redBrick: {
    diff: '/textures/city/red_brick_03_diff_1k.jpg',
    normal: '/textures/city/red_brick_03_nor_gl_1k.jpg',
    core: false,
    keepNormalOnLowEnd: true,
  },
  grass: {
    diff: '/textures/city/grass_ground_diff_1k.jpg',
    normal: '/textures/city/grass_ground_nor_gl_1k.jpg',
    core: false,
    keepNormalOnLowEnd: false,
  },
  bark: {
    diff: '/textures/city/bark_brown_02_diff_1k.jpg',
    normal: '/textures/city/bark_brown_02_nor_gl_1k.jpg',
    core: false,
    keepNormalOnLowEnd: false,
  },
};

export const CITY_POLYHAVEN_TEXTURE_FILES: readonly string[] = Object.values(
  SLOT_ASSET_DEFS
).flatMap((def) => (def.rough ? [def.diff, def.normal, def.rough] : [def.diff, def.normal]));

function createFlatNormalTexture(): THREE.DataTexture {
  const data = new Uint8Array([128, 128, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createNeutralPlaceholderCanvas(isColor: boolean): HTMLCanvasElement | Uint8Array {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = isColor ? '#8c8c8c' : '#8080ff';
      ctx.fillRect(0, 0, 1, 1);
    }
    return c;
  }
  return new Uint8Array([isColor ? 140 : 128, isColor ? 140 : 128, isColor ? 140 : 255, 255]);
}

function loadTiled1kTexture(
  loader: THREE.TextureLoader,
  url: string,
  isColor: boolean,
  anisotropy: number,
  targetPromises: Promise<void>[],
  allLoaded: THREE.Texture[],
  deferAfter?: Promise<void>,
  isDisposed?: () => boolean
): THREE.Texture {
  let resolveDone!: () => void;
  const p = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  targetPromises.push(p);

  const startLoad = (existingTex?: THREE.Texture) => {
    if (isDisposed?.()) {
      resolveDone();
      return;
    }
    if (!existingTex) {
      const loadedTex = loader.load(
        url,
        (loaded) => {
          loaded.needsUpdate = true;
          resolveDone();
        },
        undefined,
        () => {
          resolveDone();
        }
      );
      loadedTex.wrapS = THREE.RepeatWrapping;
      loadedTex.wrapT = THREE.RepeatWrapping;
      loadedTex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      loadedTex.anisotropy = anisotropy;
      loadedTex.generateMipmaps = true;
      loadedTex.minFilter = THREE.LinearMipmapLinearFilter;
      loadedTex.magFilter = THREE.LinearFilter;
      loadedTex.flipY = true;
      allLoaded.push(loadedTex);
      return loadedTex;
    }
    const imgLoader = new THREE.ImageLoader(loader.manager);
    imgLoader.load(
      url,
      (img) => {
        if (!isDisposed?.()) {
          existingTex.image = img;
          existingTex.needsUpdate = true;
        }
        resolveDone();
      },
      undefined,
      () => {
        resolveDone();
      }
    );
    return existingTex;
  };

  if (!deferAfter) {
    return startLoad()!;
  }

  const placeholder = createNeutralPlaceholderCanvas(isColor);
  const tex =
    placeholder instanceof Uint8Array
      ? new THREE.DataTexture(placeholder, 1, 1, THREE.RGBAFormat)
      : new THREE.Texture(placeholder);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.flipY = true;
  tex.needsUpdate = true;
  allLoaded.push(tex);

  void deferAfter.then(() => {
    if (isDisposed?.()) {
      resolveDone();
      return;
    }
    setTimeout(() => startLoad(tex), 60);
  });
  return tex;
}

export function createCityPolyHavenTextureSet(
  loader: THREE.TextureLoader,
  anisotropy: number,
  isLowEnd: boolean
): CityPolyHavenTextureSet {
  const flatNormal = createFlatNormalTexture();
  const corePromises: Promise<void>[] = [];
  const allPromises: Promise<void>[] = [];
  const ownedTextures: THREE.Texture[] = [];
  let disposed = false;

  let resolveCoreGate!: () => void;
  const coreGate = new Promise<void>((r) => {
    resolveCoreGate = r;
  });

  const buildSlot = (slot: CityPolyHavenSlot): CityPolyHavenSlotTextures => {
    const def = SLOT_ASSET_DEFS[slot];
    const bucket = def.core ? corePromises : allPromises;
    const defer = def.core ? undefined : coreGate;
    const diff = loadTiled1kTexture(
      loader,
      def.diff,
      true,
      anisotropy,
      bucket,
      ownedTextures,
      defer,
      () => disposed
    );
    const loadNormal = !isLowEnd || def.keepNormalOnLowEnd;
    const normal = loadNormal
      ? loadTiled1kTexture(
          loader,
          def.normal,
          false,
          anisotropy,
          bucket,
          ownedTextures,
          defer,
          () => disposed
        )
      : flatNormal;
    const rough = def.rough
      ? loadTiled1kTexture(
          loader,
          def.rough,
          false,
          anisotropy,
          bucket,
          ownedTextures,
          defer,
          () => disposed
        )
      : null;
    return { diff, normal, rough };
  };

  const slots: Record<CityPolyHavenSlot, CityPolyHavenSlotTextures> = {
    asphalt: buildSlot('asphalt'),
    concreteLayers: buildSlot('concreteLayers'),
    brushedConcrete: buildSlot('brushedConcrete'),
    concretePavers: buildSlot('concretePavers'),
    concreteTiles: buildSlot('concreteTiles'),
    cobblestone: buildSlot('cobblestone'),
    redBrick: buildSlot('redBrick'),
    grass: buildSlot('grass'),
    bark: buildSlot('bark'),
  };

  const coreReady = Promise.all(corePromises).then(() => {
    resolveCoreGate();
  });
  const allReady = Promise.all([...corePromises, ...allPromises]).then(() => undefined);
  const wetRoadUniform = { value: 0 };

  return {
    slots,
    flatNormal,
    wetRoadUniform,
    waitForCore: () => coreReady,
    waitForAll: () => allReady,
    setAnisotropy: (nextAniso: number) => {
      for (let i = 0; i < ownedTextures.length; i++) {
        if (ownedTextures[i].anisotropy !== nextAniso) {
          ownedTextures[i].anisotropy = nextAniso;
          ownedTextures[i].needsUpdate = true;
        }
      }
    },
    dispose: () => {
      disposed = true;
      resolveCoreGate();
      for (let i = 0; i < ownedTextures.length; i++) {
        const tex = ownedTextures[i];
        const img = tex.image as { close?: () => void } | undefined;
        tex.dispose();
        if (img && typeof img.close === 'function') {
          try {
            img.close();
          } catch {
            // ignore already closed ImageBitmap
          }
        }
      }
      ownedTextures.length = 0;
      flatNormal.dispose();
    },
  };
}

function modeToCode(mode: CityPolyHavenMode): number {
  switch (mode) {
    case 'road-plain':
      return 0;
    case 'road-marked':
      return 1;
    case 'road-bike-lane':
      return 2;
    case 'planar':
      return 3;
    case 'triplanar':
    default:
      return 4;
  }
}

const CITY_WORLD_NOISE_GLSL = /* glsl */ `
float cityPhHash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

float cityPhValNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(cityPhHash21(i), cityPhHash21(i + vec2(1.0, 0.0)), f.x),
    mix(cityPhHash21(i + vec2(0.0, 1.0)), cityPhHash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
`;

/**
 * Patches a City `THREE.MeshStandardMaterial` to sample its assigned Poly Haven
 * 1024x1024 PBR texture set in world space (planar XZ for roads/sidewalks/grass,
 * triplanar for overpass concrete, curbs, brick, and bark).
 *
 * Uses only two `customProgramCacheKey` variants (`road` and `surface`) so
 * WebGL compiles only two shader programs across all replaced City materials.
 */
export function applyCityPolyHavenShader(
  mat: THREE.MeshStandardMaterial,
  override: CityPolyHavenOverride,
  texSet: CityPolyHavenTextureSet,
  isLowEnd: boolean
): void {
  const slotTex = texSet.slots[override.slot];
  const isRoad =
    override.mode === 'road-plain' ||
    override.mode === 'road-marked' ||
    override.mode === 'road-bike-lane';
  const modeCode = modeToCode(override.mode);
  const hasNormal = slotTex.normal !== texSet.flatNormal;
  const effectiveNormalStrength = hasNormal ? override.normalStrength : 0;
  const normalFadeFar = isLowEnd ? 26.0 : 58.0;

  const uPhDiff = { value: slotTex.diff };
  const uPhNorm = { value: slotTex.normal };
  const uPhRough = { value: slotTex.rough ?? texSet.flatNormal };
  const uHasRough = { value: slotTex.rough ? 1.0 : 0.0 };
  const uPhTint = {
    value: new THREE.Vector3(override.tint[0], override.tint[1], override.tint[2]),
  };
  const uPhParams = {
    value: new THREE.Vector4(
      override.worldFreq,
      override.macroFreq ?? override.worldFreq * 0.34,
      effectiveNormalStrength,
      normalFadeFar
    ),
  };
  const uPhMode = { value: modeCode };
  const uWetRoad = texSet.wetRoadUniform;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPhDiff = uPhDiff;
    shader.uniforms.uPhNorm = uPhNorm;
    shader.uniforms.uPhRough = uPhRough;
    shader.uniforms.uHasRough = uHasRough;
    shader.uniforms.uPhTint = uPhTint;
    shader.uniforms.uPhParams = uPhParams;
    shader.uniforms.uPhMode = uPhMode;
    shader.uniforms.uWetRoad = uWetRoad;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vCityWorldPos;
        varying vec3 vCityWorldNormal;
        varying vec3 vCityViewX;
        varying vec3 vCityViewY;
        varying vec3 vCityViewZ;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vec4 cityWp = modelMatrix * vec4(transformed, 1.0);
        vCityWorldPos = cityWp.xyz;
        vCityWorldNormal = normalize(mat3(modelMatrix) * objectNormal + vec3(0.0, 1e-5, 0.0));
        mat3 cityViewRot = mat3(viewMatrix);
        vCityViewX = normalize(cityViewRot * vec3(1.0, 0.0, 0.0));
        vCityViewY = normalize(cityViewRot * vec3(0.0, 1.0, 0.0));
        vCityViewZ = normalize(cityViewRot * vec3(0.0, 0.0, 1.0));
        `
      );

    if (isRoad) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform sampler2D uPhDiff;
          uniform sampler2D uPhNorm;
          uniform sampler2D uPhRough;
          uniform float uHasRough;
          uniform vec3 uPhTint;
          uniform vec4 uPhParams;
          uniform float uPhMode;
          uniform float uWetRoad;
          varying vec3 vCityWorldPos;
          varying vec3 vCityWorldNormal;
          varying vec3 vCityViewX;
          varying vec3 vCityViewY;
          varying vec3 vCityViewZ;
          ${CITY_WORLD_NOISE_GLSL}
          `
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          vec3 origMaskRgb = diffuseColor.rgb;
          vec2 rUv = vCityWorldPos.xz * uPhParams.x;
          float rCamDist = length(cameraPosition - vCityWorldPos);
          float rFarBlend = smoothstep(26.0, 105.0, rCamDist);

          vec3 aspNear = texture2D(uPhDiff, rUv).rgb;
          vec3 aspCol = aspNear;
          if (!${isLowEnd ? 'true' : 'false'} && rFarBlend > 0.02) {
            // Rotated low-frequency macro tap eliminates repeating asphalt stripes down long avenues
            vec2 mUv = mat2(0.8, -0.6, 0.6, 0.8) * (vCityWorldPos.xz * uPhParams.y) + vec2(3.7, 1.9);
            vec3 aspFar = texture2D(uPhDiff, mUv).rgb;
            aspCol = mix(aspNear, aspFar, rFarBlend * 0.62);
          }

          float rMacro = cityPhValNoise(vCityWorldPos.xz * 0.042) * 0.65
                       + cityPhValNoise(vCityWorldPos.xz * 0.13) * 0.35;
          float rVar = 0.88 + 0.24 * rMacro;

          float cityPaintMask = 0.0;
          vec3 roadRgb;
          if (uPhMode > 1.5) {
            // Red bike/bus lane: preserve real asphalt aggregate grain & wear through crimson paint
            float aspLuma = dot(aspCol, vec3(0.299, 0.587, 0.114));
            float grain = clamp(aspLuma / 0.205, 0.58, 1.42);
            roadRgb = uPhTint * grain * (0.92 + 0.16 * rMacro);
          } else {
            roadRgb = aspCol * uPhTint * rVar;
            if (uPhMode > 0.5) {
              // Extract crisp white thermoplastic lane lines, arrows, crosswalks & text from original mask
              float maskLuma = dot(origMaskRgb, vec3(0.299, 0.587, 0.114));
              cityPaintMask = smoothstep(0.25, 0.56, maskLuma);
              float aspLuma = dot(aspNear, vec3(0.299, 0.587, 0.114));
              float paintGrain = clamp(aspLuma / 0.205, 0.82, 1.12);
              vec3 paintCol = vec3(0.86, 0.87, 0.84) * paintGrain * (0.95 + 0.08 * rMacro);
              roadRgb = mix(roadRgb, paintCol, cityPaintMask * 0.92);
            }
          }

          // Rain wetness subtly darkens asphalt pores (less so on solid thermoplastic paint)
          float wetDark = mix(1.0, mix(0.68, 0.86, cityPaintMask), clamp(uWetRoad, 0.0, 1.0));
          diffuseColor.rgb = roadRgb * wetDark;

          float cityRoughSample = uHasRough > 0.5 ? texture2D(uPhRough, rUv).g : 0.78;
          float cityNormFade = (1.0 - smoothstep(14.0, uPhParams.w, rCamDist)) * uPhParams.z;
          cityNormFade *= mix(1.0, 0.38, cityPaintMask);
          vec3 cityWorldPerturb = vec3(0.0);
          if (cityNormFade > 0.01) {
            vec3 nTap = texture2D(uPhNorm, rUv).xyz * 2.0 - 1.0;
            cityWorldPerturb = vec3(nTap.x, 0.0, nTap.y) * cityNormFade;
          }
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          roughnessFactor *= mix(0.68, 1.18, cityRoughSample);
          roughnessFactor = mix(roughnessFactor, 0.54, cityPaintMask * 0.55);
          roughnessFactor = clamp(roughnessFactor, 0.16, 0.98);
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          #include <normal_fragment_maps>
          if (cityNormFade > 0.01) {
            vec3 cViewP = vCityViewX * cityWorldPerturb.x + vCityViewZ * cityWorldPerturb.z;
            normal = normalize(normal + cViewP);
          }
          `
        );
    } else {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform sampler2D uPhDiff;
          uniform sampler2D uPhNorm;
          uniform vec3 uPhTint;
          uniform vec4 uPhParams;
          uniform float uPhMode;
          varying vec3 vCityWorldPos;
          varying vec3 vCityWorldNormal;
          varying vec3 vCityViewX;
          varying vec3 vCityViewY;
          varying vec3 vCityViewZ;
          ${CITY_WORLD_NOISE_GLSL}
          `
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          vec3 sWp = vCityWorldPos;
          float sFreq = uPhParams.x;
          float sCamDist = length(cameraPosition - sWp);
          float sNormFade = (1.0 - smoothstep(14.0, uPhParams.w, sCamDist)) * uPhParams.z;
          vec3 sDiff = vec3(0.0);
          vec3 sWorldPerturb = vec3(0.0);

          if (uPhMode < 3.5) {
            // World-space XZ planar mapping (sidewalks, plazas, grass)
            vec2 pUv = sWp.xz * sFreq;
            sDiff = texture2D(uPhDiff, pUv).rgb;
            if (sNormFade > 0.01) {
              vec3 nY = texture2D(uPhNorm, pUv).xyz * 2.0 - 1.0;
              sWorldPerturb = vec3(nY.x, 0.0, nY.y) * sNormFade;
            }
          } else {
            // Sharp world-space triplanar mapping (overpass concrete, curbs, brick, bark)
            vec3 wN = normalize(vCityWorldNormal + vec3(0.0, 1e-5, 0.0));
            vec3 tw = abs(wN);
            tw = tw * tw;
            tw = tw * tw;
            tw /= max(0.0001, tw.x + tw.y + tw.z);

            if (tw.y > 0.04) {
              vec2 uvY = sWp.xz * sFreq;
              sDiff += texture2D(uPhDiff, uvY).rgb * tw.y;
              if (sNormFade > 0.01) {
                vec3 nY = texture2D(uPhNorm, uvY).xyz * 2.0 - 1.0;
                sWorldPerturb += vec3(nY.x, 0.0, nY.y) * (tw.y * sNormFade);
              }
            }
            if (tw.x > 0.04) {
              vec2 uvX = sWp.zy * sFreq;
              sDiff += texture2D(uPhDiff, uvX).rgb * tw.x;
              if (sNormFade > 0.01) {
                vec3 nX = texture2D(uPhNorm, uvX).xyz * 2.0 - 1.0;
                sWorldPerturb += vec3(0.0, nX.y, nX.x) * (tw.x * sNormFade);
              }
            }
            if (tw.z > 0.04) {
              vec2 uvZ = sWp.xy * sFreq;
              sDiff += texture2D(uPhDiff, uvZ).rgb * tw.z;
              if (sNormFade > 0.01) {
                vec3 nZ = texture2D(uPhNorm, uvZ).xyz * 2.0 - 1.0;
                sWorldPerturb += vec3(nZ.x, nZ.y, 0.0) * (tw.z * sNormFade);
              }
            }
          }

          float sMacro = cityPhValNoise((sWp.xz + sWp.xy * 0.35) * 0.055) * 0.65
                       + cityPhValNoise((sWp.xz - sWp.zy * 0.35) * 0.17) * 0.35;
          diffuseColor.rgb = sDiff * uPhTint * (0.90 + 0.20 * sMacro);
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          #include <normal_fragment_maps>
          if (sNormFade > 0.01) {
            vec3 sViewP =
              vCityViewX * sWorldPerturb.x +
              vCityViewY * sWorldPerturb.y +
              vCityViewZ * sWorldPerturb.z;
            normal = normalize(normal + sViewP);
          }
          `
        );
    }
  };

  mat.customProgramCacheKey = () =>
    isRoad
      ? `city-ph-road-v1-${override.usesOriginalMapAsMask ? 'm' : 'p'}`
      : 'city-ph-surface-v1';
  mat.needsUpdate = true;
}
