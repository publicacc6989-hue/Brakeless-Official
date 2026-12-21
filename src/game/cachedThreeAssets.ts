import * as THREE from 'three';
import {
  fetchCachedOrNetworkArrayBuffer,
  fetchCachedOrNetworkText,
} from './localAssetCache';

export function inferImageMimeFromUrl(url: string): string {
  const clean = (url || '').split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.avif')) return 'image/avif';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

export function isCacheableAssetUrl(url: string | null | undefined): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return false;
  return (
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  );
}

export function resolveAssetBasePath(url: string): string {
  const clean = (url || '').split('?')[0];
  const lastSlash = clean.lastIndexOf('/');
  return lastSlash >= 0 ? clean.slice(0, lastSlash + 1) : '';
}

/**
 * Loads an image URL from IndexedDB first (caching it on first network fetch),
 * decodes it into `targetTex` via a temporary Blob URL, and always revokes the URL.
 * Falls back to direct TextureLoader/ImageLoader if Blob decode fails.
 */
export function loadCachedTextureInto(
  loader: THREE.TextureLoader,
  targetTex: THREE.Texture,
  url: string,
  options: {
    onDone?: () => void;
    isDisposed?: () => boolean;
  } = {}
): void {
  const finish = () => options.onDone?.();

  const loadViaNetworkFallback = () => {
    if (options.isDisposed?.()) {
      finish();
      return;
    }
    const imgLoader = new THREE.ImageLoader(loader.manager);
    imgLoader.load(
      url,
      (img) => {
        if (!options.isDisposed?.()) {
          targetTex.image = img;
          targetTex.needsUpdate = true;
        }
        finish();
      },
      undefined,
      () => finish()
    );
  };

  if (!isCacheableAssetUrl(url)) {
    loadViaNetworkFallback();
    return;
  }

  void fetchCachedOrNetworkArrayBuffer(url, { format: 'binary' })
    .then((buf) => {
      if (options.isDisposed?.()) {
        finish();
        return;
      }
      const mime = inferImageMimeFromUrl(url);
      const blobUrl = URL.createObjectURL(new Blob([buf], { type: mime }));
      const revoke = () => {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore
        }
      };
      const imgLoader = new THREE.ImageLoader(loader.manager);
      imgLoader.load(
        blobUrl,
        (img) => {
          if (!options.isDisposed?.()) {
            targetTex.image = img;
            targetTex.needsUpdate = true;
          }
          revoke();
          finish();
        },
        undefined,
        () => {
          revoke();
          loadViaNetworkFallback();
        }
      );
    })
    .catch(() => {
      loadViaNetworkFallback();
    });
}

/**
 * Convenience wrapper creating a Three.js Texture populated from IndexedDB first
 * (downloading & persisting on first miss).
 */
export function createCachedTexture(
  loader: THREE.TextureLoader,
  url: string,
  isColor: boolean,
  anisotropy: number,
  options: {
    onDone?: () => void;
    isDisposed?: () => boolean;
    flipY?: boolean;
  } = {}
): THREE.Texture {
  const placeholderData = new Uint8Array(
    isColor ? [184, 184, 184, 255] : [128, 128, 255, 255]
  );
  const tex = new THREE.DataTexture(placeholderData, 1, 1, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.flipY = options.flipY ?? true;
  tex.needsUpdate = true;

  loadCachedTextureInto(loader, tex, url, {
    onDone: options.onDone,
    isDisposed: options.isDisposed,
  });

  return tex;
}

export async function fetchCachedGlbBuffer(
  url: string,
  onProgress?: (progress01: number) => void
): Promise<ArrayBuffer | null> {
  if (!isCacheableAssetUrl(url)) return null;
  try {
    return await fetchCachedOrNetworkArrayBuffer(url, {
      format: 'glb',
      onDeltaBytes: onProgress ? () => onProgress(0.85) : undefined,
    });
  } catch {
    return null;
  }
}

export async function fetchCachedObjString(url: string): Promise<string | null> {
  if (!isCacheableAssetUrl(url)) return null;
  try {
    return await fetchCachedOrNetworkText(url, { format: 'obj' });
  } catch {
    return null;
  }
}
