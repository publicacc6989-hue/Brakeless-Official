import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  disposeRendererHdriCache,
  inferHdriFormatFromFilename,
  loadDevHdriBundle,
  preloadHdriFileIntoRendererCache,
} from '../game/devHdriSky';
import { createDefaultMapHdriSpec } from '../game/devStudioMath';
import type {
  DevHdriFogMode,
  DevMapHdriSpec,
  DevPublicState,
  DevStudioState,
} from '../game/devStudioTypes';
import { MAPS, MapId } from '../game/types';
import { PrecisionNumberInput } from './PrecisionNumberInput';

interface DevHdriStudioPanelProps {
  studioState: DevStudioState;
  authHeaders: () => Record<string, string>;
  uploadRawAssetInChunks: (
    assetId: string,
    ext: string,
    rawData: Blob | ArrayBuffer | string
  ) => Promise<{ filename: string; payloadUrl: string }>;
  onStudioStateSync: (studioState: DevStudioState, publicState: DevPublicState) => void;
}

const FOG_MODE_OPTIONS: Array<{ id: DevHdriFogMode; label: string; desc: string }> = [
  { id: 'horizon', label: 'Horizon Match', desc: 'Tints distance fog to match HDRI horizon' },
  { id: 'map', label: 'Stock Map Fog', desc: 'Keeps the map default atmospheric fog' },
  { id: 'off', label: 'Fog Off', desc: 'Clear long-range HDRI vista' },
];

export const DevHdriStudioPanel: React.FC<DevHdriStudioPanelProps> = ({
  studioState,
  authHeaders,
  uploadRawAssetInChunks,
  onStudioStateSync,
}) => {
  const [selectedMapId, setSelectedMapId] = useState<MapId>(MAPS[0].id);
  const [draftHdri, setDraftHdri] = useState<DevMapHdriSpec>(() => {
    const existing = studioState.mapHdris?.[MAPS[0].id];
    return existing ? { ...existing } : createDefaultMapHdriSpec(MAPS[0].id);
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewInfo, setPreviewInfo] = useState<{
    status: 'stock' | 'loading' | 'ready' | 'error';
    resolution?: string;
    horizonCss?: string;
    error?: string;
  }>({ status: 'stock' });
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    fallbackEnvTexture: THREE.Texture;
    applyToken: number;
    requestRender: () => void;
  } | null>(null);

  const selectedMapMeta = useMemo(
    () => MAPS.find((m) => m.id === selectedMapId) ?? MAPS[0],
    [selectedMapId]
  );

  // Sync draft when switching map or when external studioState (e.g. .brks import) changes
  useEffect(() => {
    const saved = studioState.mapHdris?.[selectedMapId];
    setDraftHdri(saved ? { ...saved } : createDefaultMapHdriSpec(selectedMapId));
  }, [selectedMapId, studioState.mapHdris]);

  // Initialize WebGL 360 HDRI preview viewport
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const isInIframe = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isInIframe,
      preserveDrawingBuffer: false,
      powerPreference: isInIframe ? 'default' : 'high-performance',
    });
    const isSoftwareGl = (() => {
      try {
        const gl = renderer.getContext();
        if (!gl) return false;
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const param = dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl || isInIframe ? 1 : 1.5));

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141418);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const fallbackEnvRt = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();
    scene.environment = fallbackEnvRt.texture;

    const camera = new THREE.PerspectiveCamera(56, width / height, 0.05, 200);
    camera.position.set(0, 1.35, 3.8);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.85, 0);
    controls.minDistance = 1.6;
    controls.maxDistance = 10;
    controls.update();

    // Preview lighting + PBR probe spheres (chrome, brushed alloy, frame red matte + ground disc)
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);
    scene.add(new THREE.HemisphereLight(0xdce8f8, 0x26262a, 0.55));

    const disposables: Array<{ dispose: () => void }> = [];

    const sphereGeo = new THREE.SphereGeometry(0.42, 40, 28);
    disposables.push(sphereGeo);

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 1.0,
      roughness: 0.04,
    });
    const alloyMat = new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      metalness: 0.85,
      roughness: 0.28,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xd92b2b,
      metalness: 0.12,
      roughness: 0.42,
    });
    disposables.push(chromeMat, alloyMat, frameMat);

    const chromeSphere = new THREE.Mesh(sphereGeo, chromeMat);
    chromeSphere.position.set(-1.05, 0.92, 0);
    const alloySphere = new THREE.Mesh(sphereGeo, alloyMat);
    alloySphere.position.set(0, 0.92, 0);
    const frameSphere = new THREE.Mesh(sphereGeo, frameMat);
    frameSphere.position.set(1.05, 0.92, 0);
    scene.add(chromeSphere, alloySphere, frameSphere);

    const baseGeo = new THREE.CylinderGeometry(1.75, 1.85, 0.14, 48);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.65,
      metalness: 0.25,
    });
    const ringGeo = new THREE.RingGeometry(1.88, 1.94, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
    });
    disposables.push(baseGeo, baseMat, ringGeo, ringMat);

    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = 0.07;
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.01;
    scene.add(baseMesh, ringMesh);

    const grid = new THREE.GridHelper(16, 16, 0x44403c, 0x292524);
    disposables.push(grid);
    scene.add(grid);

    let disposed = false;
    let renderPending = false;
    let rafId = 0;
    let timerId = 0;

    const scheduleFrame = (fn: () => void) => {
      if (disposed) return;
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(fn);
        return;
      }
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || gl.isContextLost?.() || !gl.fenceSync) {
        timerId = window.setTimeout(fn, 60);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed || gl.isContextLost?.()) {
          if (sync && !gl.isContextLost?.()) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(fn, 50);
        }
      };
      timerId = window.setTimeout(poll, 5);
    };

    const renderFrame = () => {
      renderPending = false;
      if (disposed) return;
      const moved = controls.enableDamping ? controls.update() : false;
      renderer.render(scene, camera);
      if (moved && !disposed) {
        renderPending = true;
        scheduleFrame(renderFrame);
      }
    };

    const requestRender = () => {
      if (disposed || renderPending) return;
      renderPending = true;
      if (isSoftwareGl) {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    threeRef.current = {
      renderer,
      scene,
      camera,
      controls,
      fallbackEnvTexture: fallbackEnvRt.texture,
      applyToken: 0,
      requestRender,
    };

    controls.addEventListener('change', requestRender);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      requestRender();
    });
    resizeObserver.observe(container);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      controls.removeEventListener('change', requestRender);
      resizeObserver.disconnect();
      controls.dispose();
      for (const d of disposables) {
        d.dispose();
      }
      fallbackEnvRt.dispose();
      disposeRendererHdriCache(renderer);
      renderer.dispose();
      renderer.domElement.width = 0;
      renderer.domElement.height = 0;
      threeRef.current = null;
      container.innerHTML = '';
    };
  }, []);

  // Apply draft HDRI settings live in preview scene
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;

    const { renderer, scene, fallbackEnvTexture } = ctx;
    const token = ++ctx.applyToken;
    const hasAsset = Boolean(draftHdri.payloadUrl || draftHdri.payloadData);

    const applyFallback = () => {
      scene.background = new THREE.Color(0x141418);
      scene.backgroundIntensity = 1;
      scene.backgroundBlurriness = 0;
      scene.backgroundRotation.set(0, 0, 0);
      scene.environment = fallbackEnvTexture;
      scene.environmentIntensity = 1;
      scene.environmentRotation.set(0, 0, 0);
      scene.fog = null;
      renderer.toneMappingExposure = 1.05;
    };

    if (!hasAsset) {
      applyFallback();
      ctx.requestRender();
      setPreviewInfo({ status: 'stock' });
      return;
    }

    setPreviewInfo((prev) => ({ ...prev, status: 'loading', error: undefined }));
    void loadDevHdriBundle(renderer, draftHdri)
      .then((bundle) => {
        if (!threeRef.current || threeRef.current.applyToken !== token) return;

        if (!draftHdri.enabled) {
          applyFallback();
        } else {
          const rotRad = THREE.MathUtils.degToRad(draftHdri.rotationDeg);
          scene.background = bundle.skyTexture;
          scene.backgroundIntensity = draftHdri.backgroundIntensity;
          scene.backgroundBlurriness = draftHdri.backgroundBlurriness;
          scene.backgroundRotation.set(0, rotRad, 0);

          scene.environment = draftHdri.useAsEnvironment
            ? bundle.pmremEnvTexture
            : fallbackEnvTexture;
          scene.environmentIntensity = draftHdri.useAsEnvironment ? draftHdri.envIntensity : 1;
          scene.environmentRotation.set(0, rotRad, 0);

          renderer.toneMappingExposure = 1.05 * draftHdri.exposure;
          scene.fog =
            draftHdri.fogMode === 'horizon'
              ? new THREE.FogExp2(bundle.horizonHex, 0.0045)
              : null;
        }

        const hexStr = `#${bundle.horizonHex.toString(16).padStart(6, '0')}`;
        threeRef.current.requestRender();
        setPreviewInfo({
          status: 'ready',
          resolution:
            bundle.width > 0 && bundle.height > 0
              ? `${bundle.width} × ${bundle.height} ${draftHdri.format.toUpperCase()}`
              : draftHdri.format.toUpperCase(),
          horizonCss: hexStr,
        });
      })
      .catch((err) => {
        if (!threeRef.current || threeRef.current.applyToken !== token) return;
        applyFallback();
        threeRef.current.requestRender();
        setPreviewInfo({
          status: 'error',
          error: err instanceof Error ? err.message : 'Failed to decode HDRI file.',
        });
      });
  }, [draftHdri]);

  const handleSaveSingle = useCallback(
    async (specToSave: DevMapHdriSpec, customMessage?: string) => {
      setSaving(true);
      setBanner(null);
      try {
        const res = await fetch('/api/dev/hdris', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ hdri: specToSave }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.studioState) {
          setBanner({
            kind: 'err',
            text: typeof data?.error === 'string' ? data.error : 'Failed to save HDRI sky map.',
          });
          return;
        }
        const nextStudio = data.studioState as DevStudioState;
        const nextPublic = data.publicState as DevPublicState;
        onStudioStateSync(nextStudio, nextPublic);
        setBanner({
          kind: 'ok',
          text: customMessage ?? `Saved HDRI sky map for ${selectedMapMeta.name}.`,
        });
      } catch (err) {
        setBanner({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Network error saving HDRI.',
        });
      } finally {
        setSaving(false);
      }
    },
    [authHeaders, onStudioStateSync, selectedMapMeta.name]
  );

  const handleUploadHdriFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setBanner(null);
    const format = inferHdriFormatFromFilename(file.name);
    const assetId = `hdri-${selectedMapId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      const uploaded = await uploadRawAssetInChunks(assetId, format, file);
      const nextSpec: DevMapHdriSpec = {
        ...draftHdri,
        mapId: selectedMapId,
        enabled: true,
        name: file.name,
        format,
        payloadData: '',
        payloadUrl: uploaded.payloadUrl,
        updatedAt: new Date().toISOString(),
      };
      if (threeRef.current) {
        await preloadHdriFileIntoRendererCache(threeRef.current.renderer, file, nextSpec).catch(
          () => {}
        );
      }
      setDraftHdri(nextSpec);
      await handleSaveSingle(
        nextSpec,
        `Uploaded & activated ${file.name} for ${selectedMapMeta.name}!`
      );
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to upload HDRI sky map.',
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleApplyToAllMaps = async () => {
    if (!draftHdri.payloadUrl && !draftHdri.payloadData) {
      setBanner({
        kind: 'err',
        text: 'Upload an HDRI or sky image before applying to all maps.',
      });
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      const nowIso = new Date().toISOString();
      const hdris: DevMapHdriSpec[] = MAPS.map((m) => ({
        ...draftHdri,
        mapId: m.id,
        updatedAt: nowIso,
      }));
      const res = await fetch('/api/dev/hdris', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ hdris }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.studioState) {
        setBanner({
          kind: 'err',
          text: typeof data?.error === 'string' ? data.error : 'Failed to apply HDRI to all maps.',
        });
        return;
      }
      onStudioStateSync(data.studioState as DevStudioState, data.publicState as DevPublicState);
      setBanner({
        kind: 'ok',
        text: `Applied ${draftHdri.name || 'HDRI sky map'} to all ${MAPS.length} in-game maps!`,
      });
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Network error applying HDRI to all maps.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMapHdri = async () => {
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/dev/hdris/${encodeURIComponent(selectedMapId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.studioState) {
        setBanner({
          kind: 'err',
          text: typeof data?.error === 'string' ? data.error : 'Failed to remove map HDRI.',
        });
        return;
      }
      onStudioStateSync(data.studioState as DevStudioState, data.publicState as DevPublicState);
      setDraftHdri(createDefaultMapHdriSpec(selectedMapId));
      setBanner({
        kind: 'ok',
        text: `Reset ${selectedMapMeta.name} back to stock procedural sky.`,
      });
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Network error resetting map HDRI.',
      });
    } finally {
      setSaving(false);
    }
  };

  const hasSavedOrDraftAsset = Boolean(draftHdri.payloadUrl || draftHdri.payloadData);

  return (
    <>
      {/* MIDDLE WORKSPACE: Live 360° HDRI Sky & Reflection Viewport */}
      <section className="flex-1 relative min-w-0 min-h-0 flex flex-col bg-stone-950 overflow-hidden">
        <div ref={viewportRef} data-testid="dev-hdri-viewport" className="w-full h-full" />

        {/* Top-left Map & HDRI Resolution Badge */}
        <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2">
          <div className="px-2.5 py-1.5 rounded-lg bg-stone-950/90 border border-stone-700/80 shadow-lg">
            <div className="text-[10px] font-mono-num uppercase tracking-wider text-amber-400">
              {selectedMapMeta.name} · {selectedMapMeta.id}
            </div>
            <div className="text-[11px] font-semibold text-stone-200 mt-0.5">
              {!hasSavedOrDraftAsset
                ? 'Stock Procedural Sky (No custom HDRI loaded)'
                : !draftHdri.enabled
                ? `${draftHdri.name || 'Custom HDRI'} (Disabled — Stock Sky Active)`
                : previewInfo.status === 'loading'
                ? `Decoding ${draftHdri.name || 'HDRI'}…`
                : previewInfo.status === 'error'
                ? `Decode error: ${previewInfo.error}`
                : `${draftHdri.name || 'Custom HDRI'}${
                    previewInfo.resolution ? ` · ${previewInfo.resolution}` : ''
                  }`}
            </div>
          </div>

          {previewInfo.horizonCss && draftHdri.enabled && hasSavedOrDraftAsset && (
            <div className="px-2.5 py-1.5 rounded-lg bg-stone-950/90 border border-stone-700/80 flex items-center gap-2">
              <span
                className="w-3.5 h-3.5 rounded-sm border border-white/25 inline-block"
                style={{ backgroundColor: previewInfo.horizonCss }}
              />
              <span className="text-[10px] font-mono-num text-stone-300">
                Horizon {previewInfo.horizonCss.toUpperCase()}
              </span>
            </div>
          )}
        </div>

        {/* Bottom-left camera hint */}
        <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1 rounded bg-stone-950/85 border border-stone-800 text-[10px] text-stone-400">
          Drag to orbit 360° sky &amp; inspect Chrome / Alloy / Frame PBR reflections · Scroll to zoom
        </div>
      </section>

      {/* RIGHT INSPECTOR: Map Selector, Upload & Lighting Controls */}
      <aside className="w-64 sm:w-80 shrink-0 bg-stone-900/95 border-l border-stone-800 flex flex-col min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* Map Selector for ALL 6 in-game maps */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Target In-Game Map ({MAPS.length})
              </span>
              <span className="text-[9px] text-stone-400">Exported in .brks</span>
            </div>
            <div className="grid grid-cols-1 gap-1">
              {MAPS.map((m) => {
                const spec = studioState.mapHdris?.[m.id];
                const hasMapAsset = Boolean(spec && (spec.payloadUrl || spec.payloadData));
                const isMapEnabled = Boolean(hasMapAsset && spec?.enabled);
                const isSelected = selectedMapId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`hdri-map-btn-${m.id}`}
                    onClick={() => {
                      setBanner(null);
                      setSelectedMapId(m.id);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-amber-400/15 border-amber-400 text-stone-100'
                        : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold truncate">{m.name}</div>
                      <div className="text-[9px] text-stone-400 truncate">
                        {hasMapAsset ? spec?.name || m.subtitle : m.subtitle}
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 text-[9px] font-bold uppercase rounded shrink-0 ${
                        isMapEnabled
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : hasMapAsset
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-stone-800 text-stone-400'
                      }`}
                    >
                      {isMapEnabled ? 'HDRI ON' : hasMapAsset ? 'Paused' : 'Stock'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Upload HDR / EXR / Panorama */}
          <div className="pt-2 border-t border-stone-800 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
              Sky Map File (.hdr / .exr / Image)
            </div>
            <input
              ref={fileInputRef}
              type="file"
              data-testid="hdri-file-input"
              accept=".hdr,.exr,.png,.jpg,.jpeg,.webp"
              onChange={(e) => void handleUploadHdriFile(e)}
              className="hidden"
            />
            <button
              type="button"
              data-testid="hdri-upload-btn"
              disabled={uploading || saving}
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-2 px-3 text-xs font-display font-bold bg-sky-500 hover:bg-sky-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 rounded-lg cursor-pointer"
            >
              {uploading
                ? 'Uploading HDRI…'
                : hasSavedOrDraftAsset
                ? `Replace Sky for ${selectedMapMeta.name}`
                : `Upload HDRI for ${selectedMapMeta.name}`}
            </button>
            <p className="text-[9px] text-stone-400 leading-snug">
              Supports 32-bit float <span className="text-stone-300">.hdr</span>,{' '}
              <span className="text-stone-300">.exr</span>, and equirectangular{' '}
              <span className="text-stone-300">.png/.jpg/.webp</span> with no MB size limit.
            </p>
          </div>

          {/* Toggles & Sliders */}
          <div className="pt-2 border-t border-stone-800 space-y-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
              Atmosphere &amp; Reflections
            </div>

            <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-stone-950 border border-stone-800 cursor-pointer">
              <span className="text-[11px] font-semibold text-stone-200">
                Enable Custom HDRI Sky
              </span>
              <input
                type="checkbox"
                data-testid="hdri-enabled-toggle"
                checked={draftHdri.enabled}
                onChange={(e) =>
                  setDraftHdri((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="w-4 h-4 accent-amber-400 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-stone-950 border border-stone-800 cursor-pointer">
              <span className="text-[11px] font-semibold text-stone-200">
                Light Bike &amp; World (IBL)
              </span>
              <input
                type="checkbox"
                data-testid="hdri-ibl-toggle"
                checked={draftHdri.useAsEnvironment}
                onChange={(e) =>
                  setDraftHdri((prev) => ({ ...prev, useAsEnvironment: e.target.checked }))
                }
                className="w-4 h-4 accent-amber-400 cursor-pointer"
              />
            </label>

            {/* Numeric & Slider Controls */}
            <div className="space-y-2">
              <div>
                <div className="flex items-center justify-between text-[10px] text-stone-300 mb-0.5">
                  <span>Sky Brightness</span>
                  <PrecisionNumberInput
                    value={draftHdri.backgroundIntensity}
                    min={0.05}
                    max={4}
                    step={0.05}
                    decimals={2}
                    onChange={(v) =>
                      setDraftHdri((prev) => ({ ...prev, backgroundIntensity: v }))
                    }
                    className="w-16 px-1.5 py-0.5 text-[10px] font-mono-num bg-stone-950 border border-stone-700 rounded text-right text-stone-100"
                  />
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={4}
                  step={0.05}
                  value={draftHdri.backgroundIntensity}
                  onChange={(e) =>
                    setDraftHdri((prev) => ({
                      ...prev,
                      backgroundIntensity: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] text-stone-300 mb-0.5">
                  <span>PBR Environment Intensity</span>
                  <PrecisionNumberInput
                    value={draftHdri.envIntensity}
                    min={0}
                    max={4}
                    step={0.05}
                    decimals={2}
                    onChange={(v) => setDraftHdri((prev) => ({ ...prev, envIntensity: v }))}
                    className="w-16 px-1.5 py-0.5 text-[10px] font-mono-num bg-stone-950 border border-stone-700 rounded text-right text-stone-100"
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.05}
                  value={draftHdri.envIntensity}
                  onChange={(e) =>
                    setDraftHdri((prev) => ({ ...prev, envIntensity: Number(e.target.value) }))
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] text-stone-300 mb-0.5">
                  <span>Sky Rotation (Yaw °)</span>
                  <PrecisionNumberInput
                    value={draftHdri.rotationDeg}
                    min={-180}
                    max={180}
                    step={1}
                    decimals={0}
                    onChange={(v) => setDraftHdri((prev) => ({ ...prev, rotationDeg: v }))}
                    className="w-16 px-1.5 py-0.5 text-[10px] font-mono-num bg-stone-950 border border-stone-700 rounded text-right text-stone-100"
                  />
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={draftHdri.rotationDeg}
                  onChange={(e) =>
                    setDraftHdri((prev) => ({ ...prev, rotationDeg: Number(e.target.value) }))
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] text-stone-300 mb-0.5">
                  <span>Exposure Multiplier</span>
                  <PrecisionNumberInput
                    value={draftHdri.exposure}
                    min={0.2}
                    max={3}
                    step={0.05}
                    decimals={2}
                    onChange={(v) => setDraftHdri((prev) => ({ ...prev, exposure: v }))}
                    className="w-16 px-1.5 py-0.5 text-[10px] font-mono-num bg-stone-950 border border-stone-700 rounded text-right text-stone-100"
                  />
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={3}
                  step={0.05}
                  value={draftHdri.exposure}
                  onChange={(e) =>
                    setDraftHdri((prev) => ({ ...prev, exposure: Number(e.target.value) }))
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] text-stone-300 mb-0.5">
                  <span>Backdrop Softness / Blur</span>
                  <PrecisionNumberInput
                    value={draftHdri.backgroundBlurriness}
                    min={0}
                    max={1}
                    step={0.02}
                    decimals={2}
                    onChange={(v) =>
                      setDraftHdri((prev) => ({ ...prev, backgroundBlurriness: v }))
                    }
                    className="w-16 px-1.5 py-0.5 text-[10px] font-mono-num bg-stone-950 border border-stone-700 rounded text-right text-stone-100"
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={draftHdri.backgroundBlurriness}
                  onChange={(e) =>
                    setDraftHdri((prev) => ({
                      ...prev,
                      backgroundBlurriness: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <span className="block text-[10px] text-stone-300 mb-1">Distance Fog Mode</span>
                <div className="grid grid-cols-3 gap-1">
                  {FOG_MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.desc}
                      onClick={() => setDraftHdri((prev) => ({ ...prev, fogMode: opt.id }))}
                      className={`py-1 px-1.5 text-[10px] font-bold rounded border cursor-pointer ${
                        draftHdri.fogMode === opt.id
                          ? 'bg-amber-400 border-amber-300 text-stone-950'
                          : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
                      }`}
                    >
                      {opt.label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {banner && (
            <div
              className={`text-[11px] rounded-md p-2 border ${
                banner.kind === 'ok'
                  ? 'text-emerald-300 bg-emerald-950/60 border-emerald-500/40'
                  : 'text-rose-300 bg-rose-950/60 border-rose-500/40'
              }`}
            >
              {banner.text}
            </div>
          )}
        </div>

        {/* Bottom Actions */}
        <div className="p-3 border-t border-stone-800 space-y-1.5 bg-stone-900">
          <button
            type="button"
            data-testid="hdri-save-map-btn"
            disabled={saving || uploading || !hasSavedOrDraftAsset}
            onClick={() => void handleSaveSingle(draftHdri)}
            className="w-full py-2 text-xs font-display font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 rounded-lg cursor-pointer"
          >
            {saving ? 'Saving…' : `Save HDRI for ${selectedMapMeta.name}`}
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="hdri-apply-all-btn"
              disabled={saving || uploading || !hasSavedOrDraftAsset}
              onClick={() => void handleApplyToAllMaps()}
              className="py-1.5 px-2 text-[10px] font-bold bg-stone-800 hover:bg-stone-700 disabled:opacity-40 border border-stone-700 text-stone-200 rounded-md cursor-pointer"
            >
              Apply to All {MAPS.length} Maps
            </button>
            <button
              type="button"
              data-testid="hdri-reset-map-btn"
              disabled={saving || uploading || !studioState.mapHdris?.[selectedMapId]}
              onClick={() => void handleDeleteMapHdri()}
              className="py-1.5 px-2 text-[10px] font-bold bg-rose-950/70 hover:bg-rose-800 disabled:opacity-40 border border-rose-700/50 text-rose-200 rounded-md cursor-pointer"
            >
              Reset Stock Sky
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
