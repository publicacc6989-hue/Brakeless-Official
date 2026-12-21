import * as THREE from 'three';
import { getSwissAlpsPolyHavenTextures } from './swissAlpsTextures';

export interface SwissAlpsMountainMaterialOptions {
  sunDir?: THREE.Vector3;
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
}

/**
 * Poly Haven 1024x1024 Triplanar PBR mountain & valley material (`MeshStandardMaterial` + `onBeforeCompile`).
 * - True world-space triplanar mapping eliminates vertical cliff & valley slope UV smearing.
 * - Sharp ~4.5m near/mid scale (`0.22`) paired with macro anti-tiling break removes muddy blobs & repeating grids.
 * - Real view-space normal perturbation in `#include <normal_fragment_maps>` drives directional sun + IBL highlights.
 * - Uses `aTerrainMeta` (`relY, distFromRoad, wetBedMask, gorgeAo`) for crisp alpine grass, granite crags, wet riverbanks & snow caps.
 */
export function createSwissAlpsMountainMaterial(
  options: SwissAlpsMountainMaterialOptions = {}
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: false,
    roughness: options.roughness ?? 0.9,
    metalness: options.metalness ?? 0.03,
    envMapIntensity: options.envMapIntensity ?? 0.72,
  });

  const phTex = getSwissAlpsPolyHavenTextures();
  const sunUniform = {
    value: (options.sunDir ?? new THREE.Vector3(0.62, 0.68, -0.39)).clone().normalize(),
  };
  const rockDiffU = { value: phTex.rockDiff };
  const rockNormU = { value: phTex.rockNormal };
  const grassDiffU = { value: phTex.grassDiff };
  const grassNormU = { value: phTex.grassNormal };
  mat.userData.uSunDir = sunUniform;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = sunUniform;
    shader.uniforms.uRockDiff = rockDiffU;
    shader.uniforms.uRockNorm = rockNormU;
    shader.uniforms.uGrassDiff = grassDiffU;
    shader.uniforms.uGrassNorm = grassNormU;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute vec4 aTerrainMeta;
        varying vec3 vSwissWorldPos;
        varying vec3 vSwissWorldNormal;
        varying vec4 vSwissMeta;
        varying vec3 vSwissViewX;
        varying vec3 vSwissViewY;
        varying vec3 vSwissViewZ;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vec4 swissWp = modelMatrix * vec4(transformed, 1.0);
        vSwissWorldPos = swissWp.xyz;
        vSwissWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vSwissMeta = aTerrainMeta;
        mat3 swissViewRot = mat3(viewMatrix);
        vSwissViewX = normalize(swissViewRot * vec3(1.0, 0.0, 0.0));
        vSwissViewY = normalize(swissViewRot * vec3(0.0, 1.0, 0.0));
        vSwissViewZ = normalize(swissViewRot * vec3(0.0, 0.0, 1.0));
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform vec3 uSunDir;
        uniform sampler2D uRockDiff;
        uniform sampler2D uRockNorm;
        uniform sampler2D uGrassDiff;
        uniform sampler2D uGrassNorm;
        varying vec3 vSwissWorldPos;
        varying vec3 vSwissWorldNormal;
        varying vec4 vSwissMeta;
        varying vec3 vSwissViewX;
        varying vec3 vSwissViewY;
        varying vec3 vSwissViewZ;

        float swissHash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float swissValNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(swissHash21(i), swissHash21(i + vec2(1.0, 0.0)), f.x),
            mix(swissHash21(i + vec2(0.0, 1.0)), swissHash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        vec3 sampleTriplanarColor(sampler2D tex, vec3 wp, vec3 w, float freq) {
          vec3 col = vec3(0.0);
          if (w.y > 0.03) col += texture2D(tex, wp.xz * freq).rgb * w.y;
          if (w.x > 0.03) col += texture2D(tex, wp.zy * freq).rgb * w.x;
          if (w.z > 0.03) col += texture2D(tex, wp.xy * freq).rgb * w.z;
          return col;
        }

        vec3 sampleTriplanarNormalWorld(sampler2D tex, vec3 wp, vec3 w, vec3 wNorm, float freq) {
          vec3 nPerturb = vec3(0.0);
          if (w.y > 0.04) {
            vec3 nY = texture2D(tex, wp.xz * freq).xyz * 2.0 - 1.0;
            nPerturb += vec3(nY.x, 0.0, nY.y) * w.y;
          }
          if (w.x > 0.04) {
            vec3 nX = texture2D(tex, wp.zy * freq).xyz * 2.0 - 1.0;
            nPerturb += vec3(0.0, nX.y, nX.x * sign(wNorm.x)) * w.x;
          }
          if (w.z > 0.04) {
            vec3 nZ = texture2D(tex, wp.xy * freq).xyz * 2.0 - 1.0;
            nPerturb += vec3(nZ.x * sign(wNorm.z), nZ.y, 0.0) * w.z;
          }
          return nPerturb;
        }
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        vec3 wp = vSwissWorldPos;
        vec3 wNorm = normalize(vSwissWorldNormal);
        float upness = clamp(wNorm.y, 0.0, 1.0);
        float slopeSteep = 1.0 - upness;

        // Sharp world-space triplanar axis blend (eliminates vertical wall stretching)
        vec3 triW = abs(wNorm);
        triW = triW * triW;
        triW = triW * triW;
        triW /= max(0.0001, triW.x + triW.y + triW.z);

        // Zero-texture procedural macro noise breaks distant mountain tiling
        float macroN = swissValNoise(wp.xz * 0.017) * 0.65 + swissValNoise(wp.xz * 0.058) * 0.35;
        float camDist = length(cameraPosition - wp);
        float distMacroBlend = smoothstep(110.0, 380.0, camDist);

        float relY = vSwissMeta.x;
        float distRoad = vSwissMeta.y;
        float wetBed = clamp(vSwissMeta.z, 0.0, 1.0);
        float gorgeAo = clamp(vSwissMeta.w > 0.01 ? vSwissMeta.w : 1.0, 0.55, 1.0);

        float snowAlt = smoothstep(138.0, 295.0, relY + (macroN - 0.5) * 58.0);
        float snowSlope = smoothstep(0.42, 0.74, upness);
        float snowW = clamp(snowAlt * snowSlope, 0.0, 1.0);

        float rockSlope = smoothstep(0.16, 0.38, slopeSteep + (macroN - 0.5) * 0.14);
        float rockAlt = smoothstep(46.0, 128.0, relY) * (0.48 + 0.44 * macroN);
        float rockW = clamp(max(rockSlope, rockAlt), 0.0, 1.0) * (1.0 - snowW);

        // Crushed granite gravel verge right alongside road shoulder
        float vergeW = (1.0 - smoothstep(5.6, 9.6, distRoad)) * (1.0 - smoothstep(-0.6, 2.2, relY));
        rockW = max(rockW, vergeW * 0.88 * (1.0 - snowW));
        rockW = max(rockW, wetBed * 0.92);

        float grassW = clamp(1.0 - snowW - rockW, 0.0, 1.0);

        vec3 albedo = vec3(0.0);
        vec3 swissWorldPerturb = vec3(0.0);

        // 1. Alpine valley & bench grass (near 0.22 / far 0.045 blended cleanly without UV shear)
        if (grassW > 0.015) {
          vec3 gDiff = distMacroBlend < 0.96
            ? sampleTriplanarColor(uGrassDiff, wp, triW, 0.22)
            : vec3(0.0);
          if (distMacroBlend > 0.04) {
            vec3 gMacro = sampleTriplanarColor(uGrassDiff, wp, triW, 0.045);
            gDiff = distMacroBlend > 0.96 ? gMacro : mix(gDiff, gMacro, distMacroBlend);
          }
          vec3 gNorm = distMacroBlend < 0.7
            ? sampleTriplanarNormalWorld(uGrassNorm, wp, triW, wNorm, 0.22)
            : vec3(0.0);
          float upperDry = smoothstep(24.0, 108.0, relY + (macroN - 0.5) * 24.0);
          vec3 meadowTint = mix(vec3(0.78, 1.06, 0.68), vec3(0.96, 0.94, 0.72), upperDry);
          vec3 grassCol = gDiff * meadowTint * (0.94 + 0.34 * macroN);
          albedo += grassCol * grassW;
          swissWorldPerturb += gNorm * (grassW * 0.52 * (1.0 - distMacroBlend * 0.6));
        }

        // 2. Gotthard granite cliffs, roadside scree & wet riverbed cobbles
        if (rockW > 0.015) {
          vec3 rDiff = distMacroBlend < 0.96
            ? sampleTriplanarColor(uRockDiff, wp, triW, 0.20)
            : vec3(0.0);
          if (distMacroBlend > 0.04) {
            vec3 rMacro = sampleTriplanarColor(uRockDiff, wp, triW, 0.045);
            rDiff = distMacroBlend > 0.96 ? rMacro : mix(rDiff, rMacro, distMacroBlend);
          }
          vec3 rNorm = distMacroBlend < 0.7
            ? sampleTriplanarNormalWorld(uRockNorm, wp, triW, wNorm, 0.20)
            : vec3(0.0);
          float rLuma = dot(rDiff, vec3(0.299, 0.587, 0.114));
          vec3 graniteBase = mix(rDiff, vec3(rLuma), 0.72) * vec3(1.36, 1.40, 1.46);
          vec3 rockCol = graniteBase * (0.82 + 0.34 * macroN);
          if (wetBed > 0.02) {
            rockCol = mix(rockCol, rockCol * vec3(0.46, 0.50, 0.54), wetBed);
          }
          albedo += rockCol * rockW;
          swissWorldPerturb += rNorm * (rockW * mix(0.82, 0.45, vergeW) * (1.0 - distMacroBlend * 0.5));
        }

        // 3. Clean high-peak alpine snow caps
        if (snowW > 0.015) {
          float snowMicro = 0.93 + 0.07 * macroN;
          vec3 snowCol = vec3(0.90, 0.94, 0.98) * snowMicro;
          albedo += snowCol * snowW;
          swissWorldPerturb += vec3(macroN - 0.5, 0.0, 0.5 - macroN) * (snowW * 0.08);
        }

        // Subtle atmospheric alpine haze only on distant >750m peaks
        float farHaze = smoothstep(750.0, 2500.0, camDist) * 0.36;
        albedo = mix(albedo * gorgeAo, vec3(0.66, 0.79, 0.93), farHaze);

        diffuseColor.rgb = albedo;
        float swissTargetRough = clamp(
          mix(0.88, mix(0.76, 0.32, wetBed), rockW) * (1.0 - snowW) + 0.72 * snowW,
          0.26,
          0.96
        );
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = swissTargetRough;
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        vec3 swissViewPerturb =
          vSwissViewX * swissWorldPerturb.x +
          vSwissViewY * swissWorldPerturb.y +
          vSwissViewZ * swissWorldPerturb.z;
        normal = normalize(normal + swissViewPerturb * 0.68);
        `
      );
  };

  mat.customProgramCacheKey = () => 'swiss-alps-polyhaven-1k-triplanar-pbr-v4';
  return mat;
}

/**
 * Poly Haven 1024x1024 `asphalt_02` PBR road material with crisp Swiss white edge lines
 * and dashed center centerline overlaid in shader space.
 */
export function createSwissAlpsRoadMaterial(
  options: { envMapIntensity?: number } = {}
): THREE.MeshStandardMaterial {
  const phTex = getSwissAlpsPolyHavenTextures();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: phTex.asphaltDiff,
    normalMap: phTex.asphaltNormal,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap: phTex.asphaltRough,
    roughness: 0.92,
    metalness: 0.04,
    envMapIntensity: options.envMapIntensity ?? 0.86,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec2 vRoadStripUv;
        varying vec3 vRoadWorldPos;
        `
      )
      .replace(
        '#include <uv_vertex>',
        /* glsl */ `
        #include <uv_vertex>
        vRoadStripUv = uv;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec2 vRoadStripUv;
        varying vec3 vRoadWorldPos;
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        // Slightly darken weathered asphalt albedo for crisp contrast against white Swiss road markings
        diffuseColor.rgb *= 0.84;

        float u = vRoadStripUv.x;
        float leftEdge = smoothstep(0.036, 0.041, u) * (1.0 - smoothstep(0.064, 0.069, u));
        float rightEdge = smoothstep(0.931, 0.936, u) * (1.0 - smoothstep(0.959, 0.964, u));
        float centerWidth = 1.0 - smoothstep(0.011, 0.015, abs(u - 0.5));
        float centerDash = step(0.46, fract(-vRoadWorldPos.z * 0.105));
        float paintMask = clamp(leftEdge + rightEdge + centerWidth * centerDash, 0.0, 1.0) * 0.88;

        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.93, 0.91), paintMask);
        `
      );
  };

  mat.customProgramCacheKey = () => 'swiss-alps-polyhaven-1k-asphalt-v1';
  return mat;
}
