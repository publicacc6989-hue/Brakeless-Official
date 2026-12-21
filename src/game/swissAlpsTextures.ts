import * as THREE from 'three';

export interface SwissAlpsPolyHavenTextures {
  asphaltDiff: THREE.Texture;
  asphaltNormal: THREE.Texture;
  asphaltRough: THREE.Texture;
  rockDiff: THREE.Texture;
  rockNormal: THREE.Texture;
  grassDiff: THREE.Texture;
  grassNormal: THREE.Texture;
  waitUntilLoaded: () => Promise<void>;
}

let cachedTextures: SwissAlpsPolyHavenTextures | null = null;
let cachedReadyPromise: Promise<void> | null = null;

function getSafeAnisotropy(): number {
  if (typeof navigator === 'undefined') return 4;
  const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (
    (typeof devMem === 'number' && devMem <= 4) ||
    navigator.hardwareConcurrency <= 4
  ) {
    return 4;
  }
  return 8;
}

function load1kTexture(
  loader: THREE.TextureLoader,
  url: string,
  isColor: boolean,
  pending: Promise<void>[]
): THREE.Texture {
  let resolveTex!: () => void;
  const p = new Promise<void>((resolve) => {
    resolveTex = resolve;
  });
  pending.push(p);

  const tex = loader.load(
    url,
    () => resolveTex(),
    undefined,
    () => resolveTex()
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = getSafeAnisotropy();
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Loads and warms the 1024x1024 (`1k`) Poly Haven PBR texture suite for Swiss Alps:
 * - Asphalt (`asphalt_02` 1K diffuse, normal, roughness)
 * - Gotthard Granite (`lichen_rock` 1K diffuse, normal)
 * - Alpine Slope Tussock (`aerial_grass_rock` 1K diffuse, normal)
 */
export function getSwissAlpsPolyHavenTextures(): SwissAlpsPolyHavenTextures {
  if (cachedTextures) return cachedTextures;

  const loader = new THREE.TextureLoader();
  const pending: Promise<void>[] = [];

  const asphaltDiff = load1kTexture(
    loader,
    '/textures/swiss-alps/asphalt_02_diff_1k.jpg',
    true,
    pending
  );
  asphaltDiff.repeat.set(2.2, 2.2);
  const asphaltNormal = load1kTexture(
    loader,
    '/textures/swiss-alps/asphalt_02_nor_gl_1k.jpg',
    false,
    pending
  );
  asphaltNormal.repeat.set(2.2, 2.2);
  const asphaltRough = load1kTexture(
    loader,
    '/textures/swiss-alps/asphalt_02_rough_1k.jpg',
    false,
    pending
  );
  asphaltRough.repeat.set(2.2, 2.2);
  const rockDiff = load1kTexture(
    loader,
    '/textures/swiss-alps/lichen_rock_diff_1k.jpg',
    true,
    pending
  );
  const rockNormal = load1kTexture(
    loader,
    '/textures/swiss-alps/lichen_rock_nor_gl_1k.jpg',
    false,
    pending
  );
  const grassDiff = load1kTexture(
    loader,
    '/textures/swiss-alps/aerial_grass_rock_diff_1k.jpg',
    true,
    pending
  );
  const grassNormal = load1kTexture(
    loader,
    '/textures/swiss-alps/aerial_grass_rock_nor_gl_1k.jpg',
    false,
    pending
  );

  cachedReadyPromise = Promise.all(pending).then(() => undefined);

  cachedTextures = {
    asphaltDiff,
    asphaltNormal,
    asphaltRough,
    rockDiff,
    rockNormal,
    grassDiff,
    grassNormal,
    waitUntilLoaded: () => cachedReadyPromise ?? Promise.resolve(),
  };

  return cachedTextures;
}
