import * as THREE from 'three';

export interface PhilippinesPolyHavenTextures {
  asphaltDiff: THREE.Texture;
  asphaltNormal: THREE.Texture;
  asphaltRough: THREE.Texture;
  grassDiff: THREE.Texture;
  grassNormal: THREE.Texture;
  rockDiff: THREE.Texture;
  rockNormal: THREE.Texture;
  concreteDiff: THREE.Texture;
  concreteNormal: THREE.Texture;
  barkDiff: THREE.Texture;
  barkNormal: THREE.Texture;
  ironDiff: THREE.Texture;
  ironNormal: THREE.Texture;
  flatNormal: THREE.DataTexture;
  wetRoadUniform: { value: number };
  waitUntilLoaded: () => Promise<void>;
  dispose: () => void;
}

function getSafeAnisotropy(isLowEnd: boolean): number {
  if (isLowEnd || typeof navigator === 'undefined') return 2;
  const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (
    (typeof devMem === 'number' && devMem <= 4) ||
    navigator.hardwareConcurrency <= 4
  ) {
    return 4;
  }
  return 8;
}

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

function load1kTexture(
  loader: THREE.TextureLoader,
  url: string,
  isColor: boolean,
  anisotropy: number,
  pending: Promise<void>[],
  owned: THREE.Texture[]
): THREE.Texture {
  let resolveTex!: () => void;
  const p = new Promise<void>((resolve) => {
    resolveTex = resolve;
  });
  pending.push(p);

  const tex = loader.load(
    url,
    (loaded) => {
      loaded.needsUpdate = true;
      resolveTex();
    },
    undefined,
    () => resolveTex()
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.flipY = true;
  owned.push(tex);
  return tex;
}

const PH_WORLD_NOISE_GLSL = /* glsl */ `
float phHash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

float phValNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(phHash21(i), phHash21(i + vec2(1.0, 0.0)), f.x),
    mix(phHash21(i + vec2(0.0, 1.0)), phHash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
`;

/**
 * Loads the 1024x1024 (`1k`, CC0) Poly Haven PBR texture suite for the Philippines maps:
 * - Asphalt (`asphalt_01` 1K diffuse, normal, roughness)
 * - Tropical grass ground (`leafy_grass` 1K diffuse, normal)
 * - Limestone cliff rock (`rock_face_03` 1K diffuse, normal)
 * - Highway concrete jersey/curb (`concrete_floor_02` 1K diffuse, normal)
 * - Palm / broadleaf bark (`bark_brown_01` 1K diffuse, normal)
 * - Barangay corrugated iron roofs (`corrugated_iron` 1K diffuse, normal)
 */
export function createPhilippinesPolyHavenTextures(
  quality: 'low' | 'balanced' | 'high'
): PhilippinesPolyHavenTextures {
  const isLowEnd = quality === 'low';
  const aniso = getSafeAnisotropy(isLowEnd);
  const loader = new THREE.TextureLoader();
  const pending: Promise<void>[] = [];
  const owned: THREE.Texture[] = [];
  const flatNormal = createFlatNormalTexture();

  const asphaltDiff = load1kTexture(
    loader,
    '/textures/philippines/asphalt_01_diff_1k.jpg',
    true,
    aniso,
    pending,
    owned
  );
  const asphaltNormal = isLowEnd
    ? flatNormal
    : load1kTexture(
        loader,
        '/textures/philippines/asphalt_01_nor_gl_1k.jpg',
        false,
        aniso,
        pending,
        owned
      );
  const asphaltRough = load1kTexture(
    loader,
    '/textures/philippines/asphalt_01_rough_1k.jpg',
    false,
    aniso,
    pending,
    owned
  );

  const grassDiff = load1kTexture(
    loader,
    '/textures/philippines/grass_diff_1k.jpg',
    true,
    aniso,
    pending,
    owned
  );
  const grassNormal = isLowEnd
    ? flatNormal
    : load1kTexture(
        loader,
        '/textures/philippines/grass_nor_gl_1k.jpg',
        false,
        aniso,
        pending,
        owned
      );

  const rockDiff = load1kTexture(
    loader,
    '/textures/philippines/rock_face_03_diff_1k.jpg',
    true,
    aniso,
    pending,
    owned
  );
  rockDiff.repeat.set(3.5, 3.5);
  const rockNormal = isLowEnd
    ? flatNormal
    : load1kTexture(
        loader,
        '/textures/philippines/rock_face_03_nor_gl_1k.jpg',
        false,
        aniso,
        pending,
        owned
      );
  if (rockNormal !== flatNormal) rockNormal.repeat.set(3.5, 3.5);

  const concreteDiff = load1kTexture(
    loader,
    '/textures/philippines/concrete_floor_02_diff_1k.jpg',
    true,
    aniso,
    pending,
    owned
  );
  const concreteNormal = isLowEnd
    ? flatNormal
    : load1kTexture(
        loader,
        '/textures/philippines/concrete_floor_02_nor_gl_1k.jpg',
        false,
        aniso,
        pending,
        owned
      );

  const barkDiff = load1kTexture(
    loader,
    '/textures/philippines/bark_brown_01_diff_1k.jpg',
    true,
    aniso,
    pending,
    owned
  );
  barkDiff.repeat.set(1.5, 3.5);
  const barkNormal = isLowEnd
    ? flatNormal
    : load1kTexture(
        loader,
        '/textures/philippines/bark_brown_01_nor_gl_1k.jpg',
        false,
        aniso,
        pending,
        owned
      );
  if (barkNormal !== flatNormal) barkNormal.repeat.set(1.5, 3.5);

  const ironDiff = load1kTexture(
    loader,
    '/textures/philippines/corrugated_iron_diff_1k.jpg',
    true,
    aniso,
    pending,
    owned
  );
  ironDiff.repeat.set(2.0, 2.0);
  const ironNormal = isLowEnd
    ? flatNormal
    : load1kTexture(
        loader,
        '/textures/philippines/corrugated_iron_nor_gl_1k.jpg',
        false,
        aniso,
        pending,
        owned
      );
  if (ironNormal !== flatNormal) ironNormal.repeat.set(2.0, 2.0);

  const readyPromise = Promise.all(pending).then(() => undefined);
  const wetRoadUniform = { value: 0 };

  return {
    asphaltDiff,
    asphaltNormal,
    asphaltRough,
    grassDiff,
    grassNormal,
    rockDiff,
    rockNormal,
    concreteDiff,
    concreteNormal,
    barkDiff,
    barkNormal,
    ironDiff,
    ironNormal,
    flatNormal,
    wetRoadUniform,
    waitUntilLoaded: () => readyPromise,
    dispose: () => {
      for (let i = 0; i < owned.length; i++) {
        const tex = owned[i];
        const img = tex.image as { close?: () => void } | undefined;
        tex.dispose();
        if (img && typeof img.close === 'function') {
          try {
            img.close();
          } catch {
            // ignore
          }
        }
      }
      owned.length = 0;
      flatNormal.dispose();
    },
  };
}

/**
 * Patches the Philippines 6-lane/4-lane highway material with world-space XZ 1024x1024
 * Poly Haven asphalt (`asphalt_01`) while keeping the crisp lane markings, double yellow
 * centerlines, and emerald cycling shoulders from `textures.phHighwayRoadMap`.
 */
export function applyPhilippinesRoadShader(
  mat: THREE.MeshStandardMaterial,
  texSet: PhilippinesPolyHavenTextures,
  isLowEnd: boolean
): void {
  const hasNormal = texSet.asphaltNormal !== texSet.flatNormal;
  const uDiff = { value: texSet.asphaltDiff };
  const uNorm = { value: texSet.asphaltNormal };
  const uRough = { value: texSet.asphaltRough };
  const uWet = texSet.wetRoadUniform;
  const normalStrength = hasNormal ? (isLowEnd ? 0.0 : 0.42) : 0.0;
  const normalFadeFar = isLowEnd ? 28.0 : 58.0;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPhRoadDiff = uDiff;
    shader.uniforms.uPhRoadNorm = uNorm;
    shader.uniforms.uPhRoadRough = uRough;
    shader.uniforms.uPhWetRoad = uWet;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vPhRoadWp;
        varying vec3 vPhViewX;
        varying vec3 vPhViewZ;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vPhRoadWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
        mat3 phVr = mat3(viewMatrix);
        vPhViewX = normalize(phVr * vec3(1.0, 0.0, 0.0));
        vPhViewZ = normalize(phVr * vec3(0.0, 0.0, 1.0));
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform sampler2D uPhRoadDiff;
        uniform sampler2D uPhRoadNorm;
        uniform sampler2D uPhRoadRough;
        uniform float uPhWetRoad;
        varying vec3 vPhRoadWp;
        varying vec3 vPhViewX;
        varying vec3 vPhViewZ;
        ${PH_WORLD_NOISE_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        vec3 origLaneSample = diffuseColor.rgb;
        vec2 phUv = vPhRoadWp.xz * 0.24;
        float phDist = length(cameraPosition - vPhRoadWp);
        float phFar = smoothstep(26.0, 108.0, phDist);

        vec3 aspNear = texture2D(uPhRoadDiff, phUv).rgb;
        vec3 aspCol = aspNear;
        if (phFar > 0.02) {
          vec2 phMacroUv = mat2(0.8, -0.6, 0.6, 0.8) * (vPhRoadWp.xz * 0.082) + vec2(4.1, 2.3);
          vec3 aspFar = texture2D(uPhRoadDiff, phMacroUv).rgb;
          aspCol = mix(aspNear, aspFar, phFar * 0.62);
        }

        float phMacro = phValNoise(vPhRoadWp.xz * 0.045) * 0.65 + phValNoise(vPhRoadWp.xz * 0.14) * 0.35;
        vec3 roadBase = aspCol * vec3(0.92, 0.94, 0.97) * (0.86 + 0.26 * phMacro);

        // Preserve emerald cycling shoulder tint on outer strips
        float greenMask = smoothstep(0.015, 0.055, origLaneSample.g - origLaneSample.r);
        roadBase = mix(roadBase, roadBase * vec3(0.76, 1.18, 0.92), greenMask * 0.72);

        // Preserve sharp double-yellow centerlines & white dashed lane markings
        float laneLuma = dot(origLaneSample, vec3(0.299, 0.587, 0.114));
        float paintMask = smoothstep(0.26, 0.50, laneLuma);
        float aspGrain = clamp(dot(aspNear, vec3(0.299, 0.587, 0.114)) / 0.22, 0.82, 1.14);
        vec3 paintCol = origLaneSample * aspGrain;

        float wetDark = mix(1.0, mix(0.68, 0.88, paintMask), clamp(uPhWetRoad, 0.0, 1.0));
        diffuseColor.rgb = mix(roadBase, paintCol, paintMask * 0.94) * wetDark;

        float phRoughSample = texture2D(uPhRoadRough, phUv).g;
        float phNormFade = (1.0 - smoothstep(14.0, ${normalFadeFar.toFixed(1)}, phDist)) * ${normalStrength.toFixed(3)};
        phNormFade *= mix(1.0, 0.38, paintMask);
        vec3 phWorldPerturb = vec3(0.0);
        if (phNormFade > 0.005) {
          vec3 nTap = texture2D(uPhRoadNorm, phUv).xyz * 2.0 - 1.0;
          phWorldPerturb = vec3(nTap.x, 0.0, nTap.y) * phNormFade;
        }
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor *= mix(0.70, 1.18, phRoughSample);
        roughnessFactor = mix(roughnessFactor, 0.52, paintMask * 0.52);
        roughnessFactor = clamp(roughnessFactor, 0.16, 0.98);
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        if (phNormFade > 0.005) {
          vec3 phVp = vPhViewX * phWorldPerturb.x + vPhViewZ * phWorldPerturb.z;
          normal = normalize(normal + phVp);
        }
        `
      );
  };
  mat.customProgramCacheKey = () => `ph-road-1k-v1-${hasNormal && !isLowEnd ? 'n' : 'f'}`;
  mat.needsUpdate = true;
}

/**
 * Patches the Philippines tropical terrain material with world-space triplanar 1024x1024
 * Poly Haven grass (`leafy_grass`), mountain limestone (`rock_face_03`), and road shoulder
 * concrete (`concrete_floor_02`), blended organically by slope normal and vertex color bands.
 */
export function applyPhilippinesTerrainShader(
  mat: THREE.MeshStandardMaterial,
  texSet: PhilippinesPolyHavenTextures,
  isLowEnd: boolean
): void {
  const hasNormal = texSet.grassNormal !== texSet.flatNormal && texSet.rockNormal !== texSet.flatNormal;
  const uGrassDiff = { value: texSet.grassDiff };
  const uGrassNorm = { value: texSet.grassNormal };
  const uRockDiff = { value: texSet.rockDiff };
  const uRockNorm = { value: texSet.rockNormal };
  const uConcreteDiff = { value: texSet.concreteDiff };
  const normFadeFar = isLowEnd ? 24.0 : 56.0;
  const normStrength = hasNormal ? (isLowEnd ? 0.0 : 0.45) : 0.0;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPhGrassDiff = uGrassDiff;
    shader.uniforms.uPhGrassNorm = uGrassNorm;
    shader.uniforms.uPhRockDiff = uRockDiff;
    shader.uniforms.uPhRockNorm = uRockNorm;
    shader.uniforms.uPhConcDiff = uConcreteDiff;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vPhTerWp;
        varying vec3 vPhTerWn;
        varying vec3 vPhTerViewX;
        varying vec3 vPhTerViewY;
        varying vec3 vPhTerViewZ;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vPhTerWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vPhTerWn = normalize(mat3(modelMatrix) * objectNormal + vec3(0.0, 1e-5, 0.0));
        mat3 phTvr = mat3(viewMatrix);
        vPhTerViewX = normalize(phTvr * vec3(1.0, 0.0, 0.0));
        vPhTerViewY = normalize(phTvr * vec3(0.0, 1.0, 0.0));
        vPhTerViewZ = normalize(phTvr * vec3(0.0, 0.0, 1.0));
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform sampler2D uPhGrassDiff;
        uniform sampler2D uPhGrassNorm;
        uniform sampler2D uPhRockDiff;
        uniform sampler2D uPhRockNorm;
        uniform sampler2D uPhConcDiff;
        varying vec3 vPhTerWp;
        varying vec3 vPhTerWn;
        varying vec3 vPhTerViewX;
        varying vec3 vPhTerViewY;
        varying vec3 vPhTerViewZ;
        ${PH_WORLD_NOISE_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        vec3 baseVCol = diffuseColor.rgb;
        vec3 wp = vPhTerWp;
        vec3 wn = normalize(vPhTerWn + vec3(0.0, 1e-5, 0.0));
        float camD = length(cameraPosition - wp);

        // Identify shoulder gravel vs lowland tropical grass vs mountain cliff rock from slope & baked vColor
        float shoulderW = smoothstep(0.055, 0.015, abs(baseVCol.g - baseVCol.r) + abs(baseVCol.r - baseVCol.b) * 0.5);
        float steepness = 1.0 - clamp(abs(wn.y), 0.0, 1.0);
        float rockW = clamp(smoothstep(0.14, 0.44, steepness) + (1.0 - smoothstep(0.06, 0.16, baseVCol.g - baseVCol.r)) * 0.55, 0.0, 1.0);
        rockW *= (1.0 - shoulderW);

        vec2 gUv = wp.xz * 0.14;
        vec3 grassCol = texture2D(uPhGrassDiff, gUv).rgb;
        vec3 shCol = texture2D(uPhConcDiff, wp.xz * 0.28).rgb;

        // Sharp world-space triplanar rock sampling for cliff walls
        vec3 tw = abs(wn);
        tw = tw * tw;
        tw /= max(0.0001, tw.x + tw.y + tw.z);
        vec3 rockCol =
          texture2D(uPhRockDiff, wp.xz * 0.095).rgb * tw.y +
          texture2D(uPhRockDiff, wp.zy * 0.095).rgb * tw.x +
          texture2D(uPhRockDiff, wp.xy * 0.095).rgb * tw.z;

        float macro = phValNoise(wp.xz * 0.038) * 0.65 + phValNoise(wp.xz * 0.12) * 0.35;
        vec3 grassTinted = grassCol * mix(vec3(0.62, 0.88, 0.52), vec3(0.84, 1.04, 0.66), macro);
        vec3 rockTinted = rockCol * mix(vec3(0.72, 0.74, 0.66), vec3(0.56, 0.68, 0.50), baseVCol.g * 0.8);
        vec3 shTinted = shCol * vec3(0.56, 0.54, 0.50);

        vec3 terRgb = mix(grassTinted, rockTinted, rockW);
        terRgb = mix(terRgb, shTinted, shoulderW);
        diffuseColor.rgb = terRgb * (0.86 + 0.24 * macro);

        float tNormFade = (1.0 - smoothstep(14.0, ${normFadeFar.toFixed(1)}, camD)) * ${normStrength.toFixed(3)};
        vec3 terPerturb = vec3(0.0);
        if (tNormFade > 0.005) {
          vec3 gn = texture2D(uPhGrassNorm, gUv).xyz * 2.0 - 1.0;
          vec3 grassPerturb = vec3(gn.x, 0.0, gn.y);
          vec3 rnY = texture2D(uPhRockNorm, wp.xz * 0.095).xyz * 2.0 - 1.0;
          vec3 rnX = texture2D(uPhRockNorm, wp.zy * 0.095).xyz * 2.0 - 1.0;
          vec3 rnZ = texture2D(uPhRockNorm, wp.xy * 0.095).xyz * 2.0 - 1.0;
          vec3 rockPerturb =
            vec3(rnY.x, 0.0, rnY.y) * tw.y +
            vec3(0.0, rnX.y, rnX.x) * tw.x +
            vec3(rnZ.x, rnZ.y, 0.0) * tw.z;
          terPerturb = mix(grassPerturb, rockPerturb, rockW) * tNormFade * (1.0 - shoulderW * 0.5);
        }
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        if (tNormFade > 0.005) {
          vec3 terVp =
            vPhTerViewX * terPerturb.x +
            vPhTerViewY * terPerturb.y +
            vPhTerViewZ * terPerturb.z;
          normal = normalize(normal + terVp);
        }
        `
      );
  };
  mat.customProgramCacheKey = () => `ph-terrain-1k-v1-${hasNormal && !isLowEnd ? 'n' : 'f'}`;
  mat.needsUpdate = true;
}

/**
 * Patches highway guardrails with world-space triplanar 1024x1024 concrete texture (`concrete_floor_02`).
 */
export function applyPhilippinesBarrierShader(
  mat: THREE.MeshStandardMaterial,
  texSet: PhilippinesPolyHavenTextures,
  isLowEnd: boolean
): void {
  const hasNormal = texSet.concreteNormal !== texSet.flatNormal;
  const uDiff = { value: texSet.concreteDiff };
  const uNorm = { value: texSet.concreteNormal };
  const normStrength = hasNormal ? (isLowEnd ? 0.0 : 0.35) : 0.0;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPhBarDiff = uDiff;
    shader.uniforms.uPhBarNorm = uNorm;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vPhBarWp;
        varying vec3 vPhBarViewZ;
        varying vec3 vPhBarViewY;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vPhBarWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
        mat3 phBvr = mat3(viewMatrix);
        vPhBarViewZ = normalize(phBvr * vec3(0.0, 0.0, 1.0));
        vPhBarViewY = normalize(phBvr * vec3(0.0, 1.0, 0.0));
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform sampler2D uPhBarDiff;
        uniform sampler2D uPhBarNorm;
        varying vec3 vPhBarWp;
        varying vec3 vPhBarViewZ;
        varying vec3 vPhBarViewY;
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        vec2 barUv = vPhBarWp.zy * 0.65;
        vec3 barTex = texture2D(uPhBarDiff, barUv).rgb;
        diffuseColor.rgb *= barTex * 1.35;
        vec3 barN = texture2D(uPhBarNorm, barUv).xyz * 2.0 - 1.0;
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        if (${normStrength.toFixed(3)} > 0.005) {
          vec3 barVp = (vPhBarViewZ * barN.x + vPhBarViewY * barN.y) * ${normStrength.toFixed(3)};
          normal = normalize(normal + barVp);
        }
        `
      );
  };
  mat.customProgramCacheKey = () => `ph-barrier-1k-v1-${hasNormal && !isLowEnd ? 'n' : 'f'}`;
  mat.needsUpdate = true;
}
