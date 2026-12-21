import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import {
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cloud,
  Copy,
  Crosshair,
  Droplets,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Layers,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer,
  Move,
  Plus,
  Redo2,
  RotateCw,
  Route,
  Save,
  Scaling,
  Scissors,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_HIGHWAY_BUILDER_CONFIG,
  HIGHWAY_OBJECT_PREFIX,
  buildHighwayObjects,
  estimateHighwayStats,
  type CityHighwayLayout,
  type HighwayBuilderConfig,
  type HighwayLaneCount,
} from '../game/highwayBuilder';
import {
  DEFAULT_MAP_STUDIO_CAMERA_SETTINGS,
  MAX_MAP_STUDIO_MOVE_SPEED,
  MAX_MAP_STUDIO_SCROLL_SPEED,
  MIN_MAP_STUDIO_MOVE_SPEED,
  MIN_MAP_STUDIO_SCROLL_SPEED,
  computeMapStudioFlyDelta,
  computeMapStudioScrollDelta,
  loadMapStudioCameraSettings,
  normalizeMapStudioCameraSettings,
  saveMapStudioCameraSettings,
  type MapStudioCameraSettings,
} from '../game/mapStudioCamera';
import {
  buildBufferGeometryFromBakedCsg,
  buildPrimitiveShapeGeometry,
  executeCsgOperation,
  extractMergedGeometryFromObject3D,
  getPrimitiveShapeKind,
  isPrimitiveShapeAssetId,
  PRIMITIVE_SHAPE_SPECS,
  type CsgOperandInput,
} from '../game/csgMath';
import type { DevPublicState, DevStudioState } from '../game/devStudioTypes';
import type {
  MapStudioLeftTab,
  MapStudioMeshAsset,
  MapStudioObject,
  MapStudioScene,
  MapStudioSkyPreset,
  MapStudioTextureAsset,
  MapStudioTransformMode,
  MapStudioTransformSpace,
} from '../game/mapStudioTypes';
import {
  applyBatchTransformField,
  applyWorkspaceSelection,
  BUILTIN_MAP_STUDIO_MESHES,
  BUILTIN_MAP_STUDIO_TEXTURES,
  cloneMapStudioScene,
  createDefaultDirectionalLightProps,
  createDefaultMapStudioScene,
  createDefaultMeshProps,
  createDefaultPointLightProps,
  createDefaultSpawnProps,
  createDefaultWaterProps,
  getMapStudioAnchor,
  getMapStudioTerrainY,
  normalizeMapStudioScene,
  setSceneWaterLevel,
  sunAnglesToDirection,
  type MapStudioAnchor,
} from '../game/mapStudioMath';
import { createSwissAlpsSkyClouds, type SwissAlpsSkyCloudsHandle } from '../game/swissAlpsSkyClouds';
import { loadSwissAlpsFoliageAssets, type SwissAlpsFoliageAssetSet } from '../game/swissAlpsFoliageLoader';
import { buildWorld, type MountainWorld } from '../game/worldBuilder';
import { releaseLcg3CachedAsset } from '../game/lcg3World';
import { releaseCityCachedAsset } from '../game/cityWorld';
import { setTerrainSeed } from '../game/roadMath';
import { MAPS, type MapId } from '../game/types';
import { createProceduralTextures } from '../game/textures';

interface MapBuildingStudioProps {
  authToken: string;
  secondCode: string;
  studioState: DevStudioState;
  onStudioStateSync: (nextStudio: DevStudioState, nextPublic: DevPublicState) => void;
  onExit: () => void;
}

function detectSoftwareWebGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const ren = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|mesa offscreen|software|basic render/i.test(ren);
  } catch {
    return false;
  }
}

function createStudioTextureByKey(builtinKey: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (builtinKey === 'glacier-snow') {
      ctx.fillStyle = '#edf5ff';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(210,230,255,0.45)' : 'rgba(255,255,255,0.6)';
        ctx.fillRect((i * 41) % size, (i * 89) % size, 3, 3);
      }
    } else if (builtinKey === 'alpine-meadow') {
      ctx.fillStyle = '#387639';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = i % 3 === 0 ? '#4a8f47' : '#295b2b';
        ctx.fillRect((i * 53) % size, (i * 97) % size, 2, 4);
      }
    } else if (builtinKey === 'pine-bark') {
      ctx.fillStyle = '#533829';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#3d281c' : '#694a38';
        ctx.fillRect((i * 19) % size, 0, 3, size);
      }
    } else if (builtinKey === 'rock-normal') {
      ctx.fillStyle = '#8080ff';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 900; i++) {
        const nx = 112 + ((i * 23) % 34);
        const ny = 112 + ((i * 47) % 34);
        ctx.fillStyle = `rgb(${nx},${ny},245)`;
        ctx.fillRect((i * 61) % size, (i * 83) % size, 4, 4);
      }
    } else {
      ctx.fillStyle = '#6f7782';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 800; i++) {
        const c = 92 + ((i * 17) % 52);
        ctx.fillStyle = `rgb(${c},${c + 2},${c + 6})`;
        ctx.fillRect((i * 43) % size, (i * 71) % size, 4, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = builtinKey === 'rock-normal' ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export const MapBuildingStudio: React.FC<MapBuildingStudioProps> = ({
  authToken,
  secondCode,
  studioState,
  onStudioStateSync,
  onExit,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const meshInputRef = useRef<HTMLInputElement | null>(null);
  const texInputRef = useRef<HTMLInputElement | null>(null);

  const [activeMapId, setActiveMapId] = useState<MapId>('swiss-alps');
  const initialScene = useMemo(
    () =>
      normalizeMapStudioScene(
        studioState.mapStudioScenes?.[activeMapId],
        activeMapId
      ),
    [activeMapId, studioState.mapStudioScenes]
  );

  const [sceneState, setSceneState] = useState<MapStudioScene>(initialScene);
  const sceneStateRef = useRef<MapStudioScene>(sceneState);
  sceneStateRef.current = sceneState;

  const [importedMeshes, setImportedMeshes] = useState<MapStudioMeshAsset[]>(
    () => studioState.mapStudioMeshes ?? []
  );
  const importedMeshesRef = useRef<MapStudioMeshAsset[]>(importedMeshes);
  importedMeshesRef.current = importedMeshes;

  const [importedTextures, setImportedTextures] = useState<MapStudioTextureAsset[]>(
    () => studioState.mapStudioTextures ?? []
  );
  const importedTexturesRef = useRef<MapStudioTextureAsset[]>(importedTextures);
  importedTexturesRef.current = importedTextures;

  const allMeshAssets = useMemo(
    () => [...BUILTIN_MAP_STUDIO_MESHES, ...importedMeshes],
    [importedMeshes]
  );
  const allTextureAssets = useMemo(
    () => [...BUILTIN_MAP_STUDIO_TEXTURES, ...importedTextures],
    [importedTextures]
  );

  // Undo / Redo History
  const [undoStack, setUndoStack] = useState<MapStudioScene[]>([]);
  const [redoStack, setRedoStack] = useState<MapStudioScene[]>([]);

  // Workspace Multi-Select
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialScene.objects[0] ? [initialScene.objects[0].id] : []
  );
  const [primarySelectedId, setPrimarySelectedId] = useState<string | null>(
    () => initialScene.objects[0]?.id ?? null
  );
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(
    () => initialScene.objects[0]?.id ?? null
  );
  const [multiSelectToggle, setMultiSelectToggle] = useState(false);
  const [workspaceSearch, setWorkspaceSearch] = useState('');

  // Transform / Editor State
  const [toolMode, setToolMode] = useState<MapStudioTransformMode | 'select'>('translate');
  const [transformSpace, setTransformSpace] = useState<MapStudioTransformSpace>('world');
  const [effectsMenuOpen, setEffectsMenuOpen] = useState(false);
  const [camSettingsOpen, setCamSettingsOpen] = useState(false);
  const [camSettings, setCamSettingsState] = useState<MapStudioCameraSettings>(() =>
    loadMapStudioCameraSettings()
  );
  const camSettingsRef = useRef<MapStudioCameraSettings>(camSettings);
  camSettingsRef.current = camSettings;
  const updateCamSettings = useCallback((next: Partial<MapStudioCameraSettings>) => {
    setCamSettingsState((prev) => {
      const merged = normalizeMapStudioCameraSettings({ ...prev, ...next });
      camSettingsRef.current = merged;
      saveMapStudioCameraSettings(merged);
      return merged;
    });
  }, []);

  // Collapsible Panels (Mobile & PC responsive!)
  const isCompactInitial =
    typeof window !== 'undefined' ? window.innerWidth < 860 : false;
  const [topOpen, setTopOpen] = useState(true);
  const [leftOpen, setLeftOpen] = useState(!isCompactInitial);
  const [rightOpen, setRightOpen] = useState(!isCompactInitial);
  const [leftTab, setLeftTab] = useState<MapStudioLeftTab>('meshes');
  const [highwayConfig, setHighwayConfig] = useState<HighwayBuilderConfig>(
    DEFAULT_HIGHWAY_BUILDER_CONFIG
  );
  const [lastHighwayBatchId, setLastHighwayBatchId] = useState<string | null>(null);
  const highwayEstimate = useMemo(
    () => estimateHighwayStats(highwayConfig),
    [highwayConfig]
  );

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [mapLoadStatus, setMapLoadStatus] = useState<{ label: string; progress01: number } | null>(null);

  // Poly Haven Browser State
  const [phType, setPhType] = useState<'textures' | 'models'>('textures');
  const [phQuery, setPhQuery] = useState('');
  const [phCategory, setPhCategory] = useState('all');
  const [phItems, setPhItems] = useState<
    Array<{
      id: string;
      name: string;
      type: 'textures' | 'models';
      categories: string[];
      thumbnailUrl: string;
    }>
  >([]);
  const [phCategories, setPhCategories] = useState<Array<{ name: string; count: number }>>([]);
  const [phLoading, setPhLoading] = useState(false);
  const [phError, setPhError] = useState<string | null>(null);
  const [phImportingId, setPhImportingId] = useState<string | null>(null);

  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const primaryIdRef = useRef(primarySelectedId);
  primaryIdRef.current = primarySelectedId;

  const pushSceneMutation = useCallback(
    (updater: (prev: MapStudioScene) => MapStudioScene, recordUndo = true) => {
      setSceneState((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        if (recordUndo) {
          setUndoStack((u) => [...u.slice(-24), cloneMapStudioScene(prev)]);
          setRedoStack([]);
        }
        return { ...next, updatedAt: new Date().toISOString() };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0) return prevUndo;
      const last = prevUndo[prevUndo.length - 1];
      setRedoStack((r) => [...r, cloneMapStudioScene(sceneStateRef.current)]);
      setSceneState(last);
      return prevUndo.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const next = prevRedo[prevRedo.length - 1];
      setUndoStack((u) => [...u, cloneMapStudioScene(sceneStateRef.current)]);
      setSceneState(next);
      return prevRedo.slice(0, -1);
    });
  }, []);

  const notify = useCallback((msg: string) => {
    setStatusToast(msg);
  }, []);

  useEffect(() => {
    if (!statusToast) return;
    const t = window.setTimeout(() => setStatusToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [statusToast]);

  // Switch active map cleanly
  const handleChangeMap = useCallback(
    (nextMap: MapId) => {
      setActiveMapId(nextMap);
      setMapPickerOpen(false);
      const nextScene = normalizeMapStudioScene(
        studioState.mapStudioScenes?.[nextMap],
        nextMap
      );
      setSceneState(nextScene);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedIds(nextScene.objects[0] ? [nextScene.objects[0].id] : []);
      setPrimarySelectedId(nextScene.objects[0]?.id ?? null);
      const mapLabel = MAPS.find((m) => m.id === nextMap)?.name ?? nextMap;
      setStatusToast(`Loaded ${mapLabel}`);
    },
    [studioState.mapStudioScenes]
  );

  // Chunk uploader sharing server /api/dev/assets/chunk
  const uploadAssetChunks = useCallback(
    async (file: File, prefix: string): Promise<{ payloadUrl: string; ext: string }> => {
      const ext = (file.name.split('.').pop() || 'glb').toLowerCase();
      const assetId = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const CHUNK_SIZE = 4 * 1024 * 1024;
      const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
      let payloadUrl = '';
      for (let i = 0; i < totalChunks; i++) {
        const slice = file.slice(i * CHUNK_SIZE, Math.min(file.size, (i + 1) * CHUNK_SIZE));
        const url = `/api/dev/assets/chunk?assetId=${encodeURIComponent(assetId)}&ext=${encodeURIComponent(ext)}&chunkIndex=${i}&totalChunks=${totalChunks}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            'x-dev-passcode': secondCode,
          },
          body: slice,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || `Upload failed (${res.status})`);
        }
        if (data?.payloadUrl) payloadUrl = data.payloadUrl;
      }
      return { payloadUrl, ext };
    },
    [authToken, secondCode]
  );

  // Three.js Viewport Refs
  const viewportRefs = useRef<{
    renderer?: THREE.WebGLRenderer;
    scene?: THREE.Scene;
    camera?: THREE.PerspectiveCamera;
    orbit?: OrbitControls;
    transform?: TransformControls;
    skyClouds?: SwissAlpsSkyCloudsHandle;
    world?: MountainWorld;
    anchor?: MapStudioAnchor;
    sunLight?: THREE.DirectionalLight;
    hemiLight?: THREE.HemisphereLight;
    objectMap: Map<string, THREE.Object3D>;
    selectionHelpers: THREE.Box3Helper[];
    foliageAssets?: SwissAlpsFoliageAssetSet;
    textureCache: Map<string, THREE.Texture>;
    loadedModelCache: Map<string, THREE.Object3D>;
    particlesMesh?: THREE.Points;
    requestRender?: () => void;
  }>({
    objectMap: new Map(),
    selectionHelpers: [],
    textureCache: new Map(),
    loadedModelCache: new Map(),
  });

  // Resolve Texture asset to THREE.Texture
  const getThreeTexture = useCallback(
    (texId: string | null | undefined): THREE.Texture | null => {
      if (!texId) return null;
      const refs = viewportRefs.current;
      const cached = refs.textureCache.get(texId);
      if (cached) return cached;
      const asset = allTextureAssets.find((t) => t.id === texId);
      if (!asset) return null;

      if (asset.sourceKind === 'builtin' && asset.builtinKey) {
        const tex = createStudioTextureByKey(asset.builtinKey);
        refs.textureCache.set(texId, tex);
        return tex;
      }
      const url = asset.payloadUrl || asset.dataUri;
      if (url) {
        const loader = new THREE.TextureLoader();
        const tex = loader.load(url, () => {
          refs.requestRender?.();
        });
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        const lowerId = (asset.id + ' ' + asset.name).toLowerCase();
        const isDataMap =
          asset.builtinKey === 'rock-normal' ||
          lowerId.includes('normal') ||
          lowerId.includes('rough') ||
          lowerId.includes('metal') ||
          lowerId.includes('(ao)') ||
          lowerId.endsWith('-ao');
        tex.colorSpace = isDataMap ? THREE.NoColorSpace : THREE.SRGBColorSpace;
        refs.textureCache.set(texId, tex);
        return tex;
      }
      return null;
    },
    [allTextureAssets]
  );

  // Build / Init Three.js Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    let disposed = false;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    const isSoft = detectSoftwareWebGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoft,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoft ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoft;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(58, width / height, 0.25, 4800);
    const anchor = getMapStudioAnchor(activeMapId);
    const startX = anchor.x;
    let startY = anchor.y;
    const startZ = anchor.z;
    camera.position.set(
      startX + anchor.camOffset[0],
      startY + anchor.camOffset[1],
      startZ + anchor.camOffset[2]
    );

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoft;
    orbit.dampingFactor = 0.08;
    orbit.target.set(
      startX + anchor.targetOffset[0],
      startY + anchor.targetOffset[1],
      startZ + anchor.targetOffset[2]
    );
    orbit.maxDistance = 1600;
    orbit.minDistance = 2;

    const transform = new TransformControls(camera, renderer.domElement);
    scene.add(transform.getHelper());

    const hemiLight = new THREE.HemisphereLight(0xcbe4ff, 0x3b444f, 0.92);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.65);
    sunLight.castShadow = !isSoft;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.left = -45;
    sunLight.shadow.camera.right = 45;
    sunLight.shadow.camera.top = 45;
    sunLight.shadow.camera.bottom = -45;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 220;
    scene.add(sunLight);
    scene.add(sunLight.target);

    // Build Actual Selected Map World (Alpine Pass, Swiss Alps, Philippines, City, LCG3, Alleycat, Seaside Drag)
    setTerrainSeed(104729, activeMapId);
    const procTex = createProceduralTextures(1);
    const world = buildWorld(activeMapId, procTex, isSoft ? 'low' : 'balanced', {
      occlusionCulling: true,
      renderDistance: 350,
      lcg3LodMode: 'balanced',
      lcg3LodDistance: 140,
      shadowsEnabled: !isSoft,
      isSoftwareGl: isSoft,
    });
    world.setTrafficEnabled?.(false);
    world.resetWorld(startZ, startX);
    world.updateAroundPlayer(startZ, 0, false, startX, startZ);
    world.root.visible = true;
    scene.add(world.root);

    const ownsStandaloneSky = !world.skyClouds;
    const skyClouds = world.skyClouds ?? createSwissAlpsSkyClouds({ isSoftwareGl: isSoft });
    if (ownsStandaloneSky) {
      scene.add(skyClouds.group);
    }
    const envTex = skyClouds.rebuildEnvironment(renderer, sceneStateRef.current.skyPreset);
    if (envTex) scene.environment = envTex;

    // Subtle Grid aligned near active map spawn
    const grid = new THREE.GridHelper(120, 24, 0xfbbf24, 0x334155);
    grid.position.set(startX, startY + anchor.gridYOffset, startZ + anchor.targetOffset[2]);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.22;
    scene.add(grid);

    // Weather Particles Pool (snow / pollen / dust)
    const pCount = 320;
    const pGeo = new THREE.BufferGeometry();
    const pPositions = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pPositions[i * 3 + 0] = startX + (Math.random() - 0.5) * 90;
      pPositions[i * 3 + 1] = startY + Math.random() * 45;
      pPositions[i * 3 + 2] = startZ - Math.random() * 140;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.45,
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
    });
    const particlesMesh = new THREE.Points(pGeo, pMat);
    particlesMesh.visible = false;
    scene.add(particlesMesh);

    const refs = viewportRefs.current;
    refs.renderer = renderer;
    refs.scene = scene;
    refs.camera = camera;
    refs.orbit = orbit;
    refs.transform = transform;
    refs.skyClouds = skyClouds;
    refs.world = world;
    refs.anchor = { ...anchor, y: startY };
    refs.sunLight = sunLight;
    refs.hemiLight = hemiLight;
    refs.particlesMesh = particlesMesh;

    const mapTitle = MAPS.find((m) => m.id === activeMapId)?.name ?? activeMapId;
    let loadPollId = 0;
    if (world.waitUntilReady) {
      const initialProg = world.getLoadProgress?.();
      if (!initialProg?.ready) {
        setMapLoadStatus({
          label: initialProg?.status || `Loading ${mapTitle}…`,
          progress01: initialProg?.progress01 ?? 0.1,
        });
        loadPollId = window.setInterval(() => {
          if (disposed) return;
          const prog = world.getLoadProgress?.();
          if (prog) {
            setMapLoadStatus({
              label: prog.status || `Loading ${mapTitle}…`,
              progress01: prog.progress01,
            });
          }
        }, 120);
      }
      world
        .waitUntilReady()
        .then(() => {
          if (disposed) return;
          window.clearInterval(loadPollId);
          setMapLoadStatus(null);
          world.resetWorld(startZ, startX);
          if (world.getGroundHeightAt) {
            const gY = world.getGroundHeightAt(startX, startZ, 0);
            if (Number.isFinite(gY) && Math.abs(gY - startY) > 0.05) {
              const dy = gY - startY;
              startY = gY;
              refs.anchor = { ...anchor, y: gY };
              camera.position.y += dy;
              orbit.target.y += dy;
              grid.position.y = gY + anchor.gridYOffset;
              orbit.update();
            }
          }
          world.syncCameraOcclusion?.(camera, 0.016, isSoft);
          refs.requestRender?.();
        })
        .catch(() => {
          if (disposed) return;
          window.clearInterval(loadPollId);
          setMapLoadStatus(null);
        });
    } else {
      setMapLoadStatus(null);
    }

    world.syncCameraOcclusion?.(camera, 0.016, isSoft);

    loadSwissAlpsFoliageAssets().then((assets) => {
      if (!disposed) {
        refs.foliageAssets = assets;
        setSceneState((s) => ({ ...s }));
      }
    });

    // TransformControls Drag Handlers
    let dragSnapshot: Record<
      string,
      {
        pos: [number, number, number];
        rotDeg: [number, number, number];
        scale: [number, number, number];
      }
    > = {};
    let primaryStartPos = new THREE.Vector3();
    let primaryStartScale = new THREE.Vector3();

    transform.addEventListener('dragging-changed', (ev: any) => {
      orbit.enabled = !ev.value;
      const pId = primaryIdRef.current;
      if (ev.value && pId) {
        dragSnapshot = {};
        for (const id of selectedIdsRef.current) {
          const objSpec = sceneStateRef.current.objects.find((o) => o.id === id);
          if (objSpec) {
            dragSnapshot[id] = {
              pos: [...objSpec.position],
              rotDeg: [...objSpec.rotationDeg],
              scale: [...objSpec.scale],
            };
          }
        }
        const threeObj = refs.objectMap.get(pId);
        if (threeObj) {
          primaryStartPos.copy(threeObj.position);
          primaryStartScale.copy(threeObj.scale);
        }
      } else if (!ev.value && pId) {
        const threeObj = refs.objectMap.get(pId);
        if (!threeObj) return;
        const deltaPos = [
          threeObj.position.x - primaryStartPos.x,
          threeObj.position.y - primaryStartPos.y,
          threeObj.position.z - primaryStartPos.z,
        ];
        const scaleRatio = [
          primaryStartScale.x !== 0 ? threeObj.scale.x / primaryStartScale.x : 1,
          primaryStartScale.y !== 0 ? threeObj.scale.y / primaryStartScale.y : 1,
          primaryStartScale.z !== 0 ? threeObj.scale.z / primaryStartScale.z : 1,
        ];

        pushSceneMutation((prev) => {
          const selSet = new Set(selectedIdsRef.current);
          return {
            ...prev,
            objects: prev.objects.map((o) => {
              if (!selSet.has(o.id) || o.locked) return o;
              if (o.id === pId) {
                const nextRot: [number, number, number] = [
                  Number(THREE.MathUtils.radToDeg(threeObj.rotation.x).toFixed(2)),
                  Number(THREE.MathUtils.radToDeg(threeObj.rotation.y).toFixed(2)),
                  Number(THREE.MathUtils.radToDeg(threeObj.rotation.z).toFixed(2)),
                ];
                let nextLight = o.lightProps;
                if (o.kind === 'light' && o.lightProps?.lightType === 'sun') {
                  // Derive azimuth & elevation from dragged orbital sun handle
                  const curAnc = refs.anchor ?? anchor;
                  const roadAnchor = new THREE.Vector3(curAnc.x, curAnc.y, curAnc.z);
                  const vec = threeObj.position.clone().sub(roadAnchor);
                  const len = vec.length() || 1;
                  const el = THREE.MathUtils.clamp(
                    THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(vec.y / len, -0.1, 0.99))),
                    2,
                    88
                  );
                  const az = THREE.MathUtils.radToDeg(Math.atan2(vec.x, -vec.z));
                  nextLight = {
                    ...o.lightProps,
                    azimuthDeg: Number(az.toFixed(1)),
                    elevationDeg: Number(el.toFixed(1)),
                  };
                }
                return {
                  ...o,
                  position: [
                    Number(threeObj.position.x.toFixed(2)),
                    Number(threeObj.position.y.toFixed(2)),
                    Number(threeObj.position.z.toFixed(2)),
                  ],
                  rotationDeg: nextRot,
                  scale: [
                    Number(Math.max(0.05, threeObj.scale.x).toFixed(2)),
                    Number(Math.max(0.05, threeObj.scale.y).toFixed(2)),
                    Number(Math.max(0.05, threeObj.scale.z).toFixed(2)),
                  ],
                  ...(nextLight ? { lightProps: nextLight } : {}),
                };
              }
              const snap = dragSnapshot[o.id];
              if (!snap) return o;
              return {
                ...o,
                position: [
                  Number((snap.pos[0] + deltaPos[0]).toFixed(2)),
                  Number((snap.pos[1] + deltaPos[1]).toFixed(2)),
                  Number((snap.pos[2] + deltaPos[2]).toFixed(2)),
                ],
                scale: [
                  Number(Math.max(0.05, snap.scale[0] * scaleRatio[0]).toFixed(2)),
                  Number(Math.max(0.05, snap.scale[1] * scaleRatio[1]).toFixed(2)),
                  Number(Math.max(0.05, snap.scale[2] * scaleRatio[2]).toFixed(2)),
                ],
              };
            }),
          };
        });
      }
    });

    // Raycast click to select in 3D Viewport (supports Shift multi-select!)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPt = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      downPt = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if ((transform as any).dragging) return;
      const moved = Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y);
      if (moved > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const pickTargets = Array.from(refs.objectMap.values());
      const hits = raycaster.intersectObjects(pickTargets, true);
      if (hits.length > 0) {
        let cur: THREE.Object3D | null = hits[0].object;
        let hitId: string | null = null;
        while (cur) {
          if (typeof cur.userData?.studioId === 'string') {
            hitId = cur.userData.studioId;
            break;
          }
          cur = cur.parent;
        }
        if (hitId) {
          const ordered = sceneStateRef.current.objects.map((o) => o.id);
          const mode = e.shiftKey || e.ctrlKey || e.metaKey ? 'toggle' : 'single';
          const nextSel = applyWorkspaceSelection(
            ordered,
            selectedIdsRef.current,
            hitId,
            mode,
            hitId
          );
          setSelectedIds(nextSel.selectedIds);
          setPrimarySelectedId(nextSel.primaryId);
          setSelectionAnchorId(nextSel.anchorId);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // PC Fly Navigation: W/A/S/D move, Q/E down/up, Shift boost, Mouse Wheel fly forward/back
    const flyKeys = new Set<string>();
    const _lookDirVec = new THREE.Vector3();
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };
    const FLY_KEY_CODES = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'KeyQ',
      'KeyE',
      'ShiftLeft',
      'ShiftRight',
    ]);
    const onFlyKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (FLY_KEY_CODES.has(e.code)) {
        flyKeys.add(e.code);
        if (isSoft) requestRender();
      }
    };
    const onFlyKeyUp = (e: KeyboardEvent) => {
      if (FLY_KEY_CODES.has(e.code)) {
        flyKeys.delete(e.code);
      }
    };
    const onWindowBlur = () => {
      flyKeys.clear();
    };
    const onFlyWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      camera.getWorldDirection(_lookDirVec);
      const [dx, dy, dz] = computeMapStudioScrollDelta(
        e.deltaY,
        [_lookDirVec.x, _lookDirVec.y, _lookDirVec.z],
        camSettingsRef.current.scrollSpeed
      );
      if (dx !== 0 || dy !== 0 || dz !== 0) {
        camera.position.x += dx;
        camera.position.y += dy;
        camera.position.z += dz;
        orbit.target.x += dx;
        orbit.target.y += dy;
        orbit.target.z += dz;
        orbit.update();
        if (isSoft) requestRender();
      }
    };
    window.addEventListener('keydown', onFlyKeyDown);
    window.addEventListener('keyup', onFlyKeyUp);
    window.addEventListener('blur', onWindowBlur);
    renderer.domElement.addEventListener('wheel', onFlyWheel, { capture: true, passive: false });

    let rafId = 0;
    let timerId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastT = performance.now();

    const syncFrameAtmosphere = (dt: number, now: number) => {
      if (flyKeys.size > 0) {
        const fwd = (flyKeys.has('KeyW') ? 1 : 0) - (flyKeys.has('KeyS') ? 1 : 0);
        const strafe = (flyKeys.has('KeyD') ? 1 : 0) - (flyKeys.has('KeyA') ? 1 : 0);
        const vert = (flyKeys.has('KeyE') ? 1 : 0) - (flyKeys.has('KeyQ') ? 1 : 0);
        const boost = flyKeys.has('ShiftLeft') || flyKeys.has('ShiftRight');
        if (fwd !== 0 || strafe !== 0 || vert !== 0) {
          camera.getWorldDirection(_lookDirVec);
          const stepDt = dt > 0 ? dt : 0.032;
          const [dx, dy, dz] = computeMapStudioFlyDelta({
            forward: fwd,
            strafe,
            vertical: vert,
            lookDir: [_lookDirVec.x, _lookDirVec.y, _lookDirVec.z],
            moveSpeed: camSettingsRef.current.moveSpeed,
            boost,
            dt: stepDt,
          });
          camera.position.x += dx;
          camera.position.y += dy;
          camera.position.z += dz;
          orbit.target.x += dx;
          orbit.target.y += dy;
          orbit.target.z += dz;
        }
      }
      orbit.update();

      const curScene = sceneStateRef.current;
      const eff = curScene.objects.find((o) => o.kind === 'effects')?.effectsProps;
      const sunObj = curScene.objects.find(
        (o) => o.kind === 'light' && o.lightProps?.lightType === 'sun'
      );
      const sunDirArr = sunObj?.lightProps
        ? sunAnglesToDirection(sunObj.lightProps.azimuthDeg, sunObj.lightProps.elevationDeg)
        : [0.58, 0.72, -0.38];

      skyClouds.update(dt, camera.position, {
        skyPreset: curScene.skyPreset,
        sunDir: new THREE.Vector3(...sunDirArr),
        cloudsEnabled: eff?.cloudsEnabled ?? true,
        cloudCoverage: eff?.cloudCoverage ?? 0.54,
        cloudDensity: eff?.cloudDensity ?? 0.76,
        cloudAltitude: eff?.cloudAltitude ?? 420,
        cloudSpeed: eff?.cloudSpeed ?? 1.0,
      });

      world.updateAroundPlayer(orbit.target.z, dt, false, orbit.target.x, orbit.target.z);
      world.syncCameraPosition?.(camera.position, dt);
      world.syncCameraOcclusion?.(camera, dt, isSoft);

      if (particlesMesh.visible && eff && dt > 0) {
        const attr = pGeo.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const speed = eff.particlesKind === 'snow' ? 3.2 : 1.2;
        const pyFloor = (refs.anchor?.y ?? startY) - 6;
        const pyCeil = (refs.anchor?.y ?? startY) + 38;
        for (let i = 0; i < pCount; i++) {
          arr[i * 3 + 1] -= dt * speed;
          arr[i * 3 + 0] += Math.sin(now * 0.001 + i) * dt * 0.6;
          if (arr[i * 3 + 1] < pyFloor) {
            arr[i * 3 + 1] = pyCeil;
          }
        }
        attr.needsUpdate = true;
      }
    };

    const afterDraw = (cb: () => void) => {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              timerId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              timerId = window.setTimeout(cb, 80);
            }
          };
          timerId = window.setTimeout(poll, 5);
          return;
        }
      } catch {
        // Fallback when fenceSync is unavailable
      }
      timerId = window.setTimeout(cb, 80);
    };

    const requestRender = () => {
      if (disposed || !isSoft) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      rafId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        syncFrameAtmosphere(0, now);
        renderer.render(scene, camera);
        afterDraw(() => {
          if (disposed) return;
          renderBusy = false;
          if (renderDirty) requestRender();
        });
      });
    };

    refs.requestRender = isSoft ? requestRender : undefined;

    const onResize = () => {
      if (disposed || !mountRef.current) return;
      const w = Math.max(300, mountRef.current.clientWidth);
      const h = Math.max(240, mountRef.current.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (isSoft) requestRender();
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    const onOrbitChange = () => {
      if (isSoft) requestRender();
    };
    const onTransformChange = () => {
      if (isSoft) requestRender();
    };

    if (isSoft) {
      orbit.addEventListener('change', onOrbitChange);
      transform.addEventListener('change', onTransformChange);
      transform.addEventListener('objectChange', onTransformChange);
      requestRender();
    } else {
      const animate = (now: number) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
        lastT = now;
        syncFrameAtmosphere(dt, now);
        renderer.render(scene, camera);
        rafId = requestAnimationFrame(animate);
      };
      rafId = requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      window.clearInterval(loadPollId);
      resizeObs.disconnect();
      orbit.removeEventListener('change', onOrbitChange);
      transform.removeEventListener('change', onTransformChange);
      transform.removeEventListener('objectChange', onTransformChange);
      refs.requestRender = undefined;
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onFlyWheel, { capture: true } as EventListenerOptions);
      window.removeEventListener('keydown', onFlyKeyDown);
      window.removeEventListener('keyup', onFlyKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      transform.dispose();
      orbit.dispose();
      if (ownsStandaloneSky) {
        skyClouds.dispose();
      }
      world.dispose();
      if (activeMapId === 'lcg3') {
        releaseLcg3CachedAsset();
      } else if (activeMapId === 'city') {
        releaseCityCachedAsset();
      }
      pGeo.dispose();
      pMat.dispose();
      procTex.dispose();
      renderer.dispose();
      refs.world = undefined;
      refs.scene = undefined;
      refs.skyClouds = undefined;
      refs.objectMap.clear();
    };
  }, [activeMapId, pushSceneMutation]);

  // Synchronize React `sceneState` objects -> Three.js Scene Graph
  useEffect(() => {
    const refs = viewportRefs.current;
    const { scene, renderer, skyClouds, sunLight, hemiLight, transform, particlesMesh } = refs;
    if (!scene || !renderer || !sunLight || !hemiLight || !transform) return;

    const eff = sceneState.objects.find((o) => o.kind === 'effects')?.effectsProps;
    const sunObj = sceneState.objects.find(
      (o) => o.kind === 'light' && o.lightProps?.lightType === 'sun'
    );

    if (eff) {
      renderer.toneMappingExposure = eff.exposure;
      hemiLight.intensity = eff.ambientIntensity;
      scene.fog = eff.fogEnabled
        ? new THREE.FogExp2(eff.fogColorHex, eff.fogDensity)
        : null;
      if (particlesMesh) {
        particlesMesh.visible = eff.particlesKind !== 'none';
        const pm = particlesMesh.material as THREE.PointsMaterial;
        pm.color.set(
          eff.particlesKind === 'snow'
            ? '#f8fafc'
            : eff.particlesKind === 'pollen'
            ? '#fde047'
            : '#d6d3d1'
        );
        pm.opacity = Math.max(0.15, eff.particleDensity);
      }
    }

    if (skyClouds) {
      const nextEnv = skyClouds.rebuildEnvironment(renderer, sceneState.skyPreset);
      if (nextEnv) scene.environment = nextEnv;
    }

    if (sunObj?.lightProps) {
      const lp = sunObj.lightProps;
      const dir = sunAnglesToDirection(lp.azimuthDeg, lp.elevationDeg);
      const anc = refs.anchor ?? getMapStudioAnchor(activeMapId);
      sunLight.position.set(
        anc.x + dir[0] * 100,
        anc.y + dir[1] * 100,
        anc.z + dir[2] * 100
      );
      sunLight.target.position.set(anc.x, anc.y, anc.z);
      sunLight.target.updateMatrixWorld();
      sunLight.color.set(lp.colorHex);
      sunLight.intensity = lp.intensity;
      sunLight.castShadow = lp.castShadow;
    }

    // Reconcile scene object nodes
    const liveIds = new Set(sceneState.objects.map((o) => o.id));
    for (const [id, threeObj] of refs.objectMap.entries()) {
      if (!liveIds.has(id)) {
        scene.remove(threeObj);
        refs.objectMap.delete(id);
      }
    }

    // Remove old selection boxes
    for (const box of refs.selectionHelpers) scene.remove(box);
    refs.selectionHelpers = [];

    const gltfLoader = new GLTFLoader();
    const objLoader = new OBJLoader();

    for (const obj of sceneState.objects) {
      if (obj.kind === 'effects') continue;
      let node = refs.objectMap.get(obj.id);
      const assetSignature =
        obj.kind === 'mesh'
          ? `mesh:${obj.meshProps?.assetId}:csg:${obj.meshProps?.csgOperation ?? ''}:${obj.meshProps?.csgBaked?.positions.length ?? 0}`
          : obj.kind === 'light'
          ? `light:${obj.lightProps?.lightType}`
          : obj.kind;

      if (!node || node.userData.assetSignature !== assetSignature) {
        if (node) scene.remove(node);
        node = new THREE.Group();
        node.userData.studioId = obj.id;
        node.userData.assetSignature = assetSignature;

        if (obj.kind === 'light') {
          const lt = obj.lightProps?.lightType ?? 'point';
          const gizSphere = new THREE.Mesh(
            new THREE.SphereGeometry(lt === 'sun' ? 3.2 : 0.85, 14, 12),
            new THREE.MeshBasicMaterial({
              color: obj.lightProps?.colorHex ?? '#fde68a',
            })
          );
          gizSphere.userData.studioId = obj.id;
          node.add(gizSphere);
          if (lt === 'point') {
            const pl = new THREE.PointLight(
              obj.lightProps?.colorHex ?? '#ffd79a',
              obj.lightProps?.intensity ?? 12,
              obj.lightProps?.distance ?? 45,
              obj.lightProps?.decay ?? 1.5
            );
            node.add(pl);
          } else if (lt === 'directional') {
            const dl = new THREE.DirectionalLight(
              obj.lightProps?.colorHex ?? '#dbeafe',
              obj.lightProps?.intensity ?? 0.9
            );
            node.add(dl);
          }
        } else if (obj.kind === 'water') {
          const wp = obj.waterProps ?? createDefaultWaterProps();
          const wg = new THREE.PlaneGeometry(1, 1);
          wg.rotateX(-Math.PI / 2);
          const wm = new THREE.MeshPhysicalMaterial({
            color: wp.colorHex,
            roughness: wp.roughness,
            reflectivity: wp.reflectivity,
            clearcoat: 0.85,
            transparent: true,
            opacity: wp.opacity,
          });
          const wmMesh = new THREE.Mesh(wg, wm);
          wmMesh.userData.studioId = obj.id;
          wmMesh.userData.isWaterMesh = true;
          node.add(wmMesh);
        } else if (obj.kind === 'spawn') {
          const pad = new THREE.Mesh(
            new THREE.CylinderGeometry(1.1, 1.25, 0.14, 16),
            new THREE.MeshStandardMaterial({
              color: 0x10b981,
              emissive: 0x059669,
              emissiveIntensity: 0.45,
              roughness: 0.4,
            })
          );
          pad.position.y = 0.07;
          pad.userData.studioId = obj.id;
          const arrow = new THREE.Mesh(
            new THREE.ConeGeometry(0.42, 1.4, 8),
            new THREE.MeshStandardMaterial({
              color: 0xfbbf24,
              emissive: 0xd97706,
              emissiveIntensity: 0.4,
            })
          );
          arrow.rotation.x = -Math.PI / 2;
          arrow.position.set(0, 0.65, -0.8);
          arrow.userData.studioId = obj.id;
          node.add(pad, arrow);
        } else if (obj.kind === 'mesh') {
          const assetId = obj.meshProps?.assetId ?? 'builtin:granite-boulder';
          const meshAsset = allMeshAssets.find((m) => m.id === assetId);
          const primKind = getPrimitiveShapeKind(assetId);
          if (obj.meshProps?.csgBaked && obj.meshProps.csgBaked.positions.length >= 9) {
            const csgGeo = buildBufferGeometryFromBakedCsg(obj.meshProps.csgBaked);
            const csgMesh = new THREE.Mesh(
              csgGeo,
              new THREE.MeshStandardMaterial({
                color: obj.meshProps.colorHex,
                roughness: obj.meshProps.roughness,
                metalness: obj.meshProps.metalness,
              })
            );
            csgMesh.castShadow = true;
            csgMesh.receiveShadow = true;
            csgMesh.userData.studioId = obj.id;
            csgMesh.userData.studioMaterialEditable = true;
            node.add(csgMesh);
          } else if (primKind || isPrimitiveShapeAssetId(assetId)) {
            const primGeo = buildPrimitiveShapeGeometry(primKind ?? 'block');
            const primMesh = new THREE.Mesh(
              primGeo,
              new THREE.MeshStandardMaterial({
                color: obj.meshProps?.colorHex ?? '#cbd5e1',
                roughness: obj.meshProps?.roughness ?? 0.65,
                metalness: obj.meshProps?.metalness ?? 0.08,
              })
            );
            primMesh.castShadow = true;
            primMesh.receiveShadow = true;
            primMesh.userData.studioId = obj.id;
            primMesh.userData.studioMaterialEditable = true;
            node.add(primMesh);
          } else if (
            (meshAsset?.sourceKind === 'imported' || meshAsset?.sourceKind === 'polyhaven') &&
            (meshAsset.payloadUrl || meshAsset.payloadData)
          ) {
            const urlOrData =
              meshAsset.payloadUrl ||
              (meshAsset.format === 'glb'
                ? `data:model/gltf-binary;base64,${meshAsset.payloadData}`
                : undefined);
            if (urlOrData && (meshAsset.format === 'glb' || meshAsset.format === 'gltf')) {
              const targetNode = node;
              gltfLoader.load(urlOrData, (gltf) => {
                gltf.scene.traverse((c) => {
                  c.userData.studioId = obj.id;
                  if (c instanceof THREE.Mesh) {
                    c.userData.studioMaterialEditable = true;
                  }
                });
                targetNode.add(gltf.scene);
                refs.requestRender?.();
              });
            } else if (meshAsset.format === 'obj' && meshAsset.payloadData) {
              const parsed = objLoader.parse(meshAsset.payloadData);
              parsed.traverse((c) => {
                c.userData.studioId = obj.id;
                if (c instanceof THREE.Mesh) {
                  c.userData.studioMaterialEditable = true;
                }
              });
              node.add(parsed);
            }
          } else {
            // Build built-in foliage or alpine prop mesh cleanly
            const fol = refs.foliageAssets;
            const foliageMap: Record<string, keyof SwissAlpsFoliageAssetSet['variants']> = {
              'builtin:fir-large': 'fir-large-1',
              'builtin:fir-medium': 'fir-med-1',
              'builtin:stylized-pine': 'stylized-tree-0',
              'builtin:alpine-bush': 'bush-0',
              'builtin:granite-boulder': 'rock-0',
            };
            const mappedKey = foliageMap[assetId];
            if (fol && mappedKey && fol.variants[mappedKey]?.[0]) {
              for (const part of fol.variants[mappedKey][0]) {
                const m = new THREE.Mesh(part.geometry, part.material.clone());
                m.userData.studioId = obj.id;
                m.userData.studioMaterialEditable = true;
                node.add(m);
              }
            } else if (assetId === 'builtin:alpine-chalet') {
              const base = new THREE.Mesh(
                new THREE.BoxGeometry(5.8, 3.2, 4.4),
                new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 })
              );
              base.position.y = 1.6;
              base.userData.studioId = obj.id;
              base.userData.studioMaterialEditable = true;
              const roof = new THREE.Mesh(
                new THREE.ConeGeometry(4.6, 2.2, 4),
                new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 })
              );
              roof.rotation.y = Math.PI * 0.25;
              roof.position.y = 4.2;
              roof.userData.studioId = obj.id;
              node.add(base, roof);
            } else if (assetId === 'builtin:snow-pole') {
              const post = new THREE.Mesh(
                new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8),
                new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.45 })
              );
              post.position.y = 1.1;
              post.userData.studioId = obj.id;
              post.userData.studioMaterialEditable = true;
              node.add(post);
            } else if (assetId === 'builtin:stone-parapet') {
              const wall = new THREE.Mesh(
                new THREE.BoxGeometry(6, 1.0, 0.7),
                new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.86 })
              );
              wall.position.y = 0.5;
              wall.userData.studioId = obj.id;
              wall.userData.studioMaterialEditable = true;
              node.add(wall);
            } else {
              const rock = new THREE.Mesh(
                new THREE.DodecahedronGeometry(1.15, 1),
                new THREE.MeshStandardMaterial({
                  color: obj.meshProps?.colorHex ?? '#828b99',
                  roughness: 0.82,
                  metalness: 0.08,
                })
              );
              rock.position.y = 0.85;
              rock.userData.studioId = obj.id;
              rock.userData.studioMaterialEditable = true;
              node.add(rock);
            }
          }
        }

        scene.add(node);
        refs.objectMap.set(obj.id, node);
      }

      // Sync transform, visibility, and live material/light/water properties
      node.visible = obj.visible;
      node.position.set(...obj.position);
      node.rotation.set(
        THREE.MathUtils.degToRad(obj.rotationDeg[0]),
        THREE.MathUtils.degToRad(obj.rotationDeg[1]),
        THREE.MathUtils.degToRad(obj.rotationDeg[2])
      );
      if (obj.kind === 'water' && obj.waterProps) {
        node.scale.set(
          obj.waterProps.sizeX * obj.scale[0],
          1,
          obj.waterProps.sizeZ * obj.scale[2]
        );
      } else {
        node.scale.set(...obj.scale);
      }

      if (obj.kind === 'light' && obj.lightProps) {
        const lp = obj.lightProps;
        node.traverse((child) => {
          if (child instanceof THREE.PointLight) {
            child.color.set(lp.colorHex);
            child.intensity = lp.intensity;
            child.distance = lp.distance;
            child.decay = lp.decay;
          } else if (child instanceof THREE.DirectionalLight) {
            child.color.set(lp.colorHex);
            child.intensity = lp.intensity;
          } else if (
            child instanceof THREE.Mesh &&
            child.material instanceof THREE.MeshBasicMaterial
          ) {
            child.material.color.set(lp.colorHex);
          }
        });
      } else if (obj.kind === 'water' && obj.waterProps) {
        const wp = obj.waterProps;
        node.traverse((child) => {
          if (
            child instanceof THREE.Mesh &&
            child.material instanceof THREE.MeshPhysicalMaterial
          ) {
            child.material.color.set(wp.colorHex);
            child.material.roughness = wp.roughness;
            child.material.reflectivity = wp.reflectivity;
            child.material.opacity = wp.opacity;
          }
        });
      } else if (obj.kind === 'mesh' && obj.meshProps) {
        const mp = obj.meshProps;
        const cTex = getThreeTexture(mp.textureSlots.mapId);
        const nTex = getThreeTexture(mp.textureSlots.normalMapId);
        const rTex = getThreeTexture(mp.textureSlots.roughnessMapId);
        const mTex = getThreeTexture(mp.textureSlots.metalnessMapId);
        const aTex = getThreeTexture(mp.textureSlots.aoMapId);
        [cTex, nTex, rTex, mTex, aTex].forEach((t) => {
          if (t) t.repeat.set(mp.uvRepeat[0], mp.uvRepeat[1]);
        });
        node.traverse((child) => {
          if (
            child instanceof THREE.Mesh &&
            child.material instanceof THREE.MeshStandardMaterial
          ) {
            if (mp.isNegated) {
              child.material.color.set('#fb7185');
              child.material.emissive.set('#be123c');
              child.material.emissiveIntensity = 0.48;
              child.material.opacity = 0.42;
              child.material.transparent = true;
              child.material.depthWrite = false;
              child.material.needsUpdate = true;
            } else if (child.userData.studioMaterialEditable || cTex || nTex || rTex || mTex || aTex) {
              child.material.color.set(mp.colorHex);
              child.material.roughness = mp.roughness;
              child.material.metalness = mp.metalness;
              child.material.emissive.set(mp.emissiveHex);
              child.material.emissiveIntensity = mp.emissiveIntensity;
              child.material.opacity = mp.opacity;
              child.material.transparent = mp.opacity < 0.99;
              child.material.depthWrite = mp.opacity >= 0.99;
              child.material.map = cTex ?? null;
              child.material.normalMap = nTex ?? null;
              child.material.roughnessMap = rTex ?? null;
              child.material.metalnessMap = mTex ?? null;
              child.material.aoMap = aTex ?? null;
              child.material.needsUpdate = true;
            }
          }
        });
      }
    }

    // Attach TransformControls to primary selected object (if editable & mode !== 'select')
    const pNode = primarySelectedId ? refs.objectMap.get(primarySelectedId) : undefined;
    const pSpec = sceneState.objects.find((o) => o.id === primarySelectedId);
    if (pNode && pSpec && !pSpec.locked && toolMode !== 'select') {
      transform.setMode(toolMode);
      transform.setSpace(transformSpace);
      transform.attach(pNode);
    } else {
      transform.detach();
    }

    // Selection wireframe bounding boxes for ALL multi-selected objects
    for (const id of selectedIds) {
      const target = refs.objectMap.get(id);
      if (!target) continue;
      target.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(target);
      if (!box.isEmpty()) {
        const helper = new THREE.Box3Helper(
          box,
          id === primarySelectedId ? 0xfbbf24 : 0x38bdf8
        );
        scene.add(helper);
        refs.selectionHelpers.push(helper);
      }
    }

    refs.requestRender?.();
  }, [
    allMeshAssets,
    getThreeTexture,
    primarySelectedId,
    sceneState,
    selectedIds,
    toolMode,
    transformSpace,
  ]);

  // Helper: focus camera on currently selected object
  const focusSelected = useCallback(() => {
    const refs = viewportRefs.current;
    if (!refs.orbit || !refs.camera || !primarySelectedId) return;
    const spec = sceneStateRef.current.objects.find((o) => o.id === primarySelectedId);
    if (!spec) return;
    const target = new THREE.Vector3(...spec.position);
    const offset = refs.camera.position.clone().sub(refs.orbit.target);
    if (offset.length() > 80) offset.setLength(28);
    refs.orbit.target.copy(target);
    refs.camera.position.copy(target).add(offset);
    refs.orbit.update();
    refs.requestRender?.();
  }, [primarySelectedId]);

  // Spawn helper positioned right in front of orbit target
  const getSpawnWorldPoint = useCallback((): [number, number, number] => {
    const refs = viewportRefs.current;
    const anc = refs.anchor ?? getMapStudioAnchor(activeMapId);
    const orbit = refs.orbit;
    const x = orbit ? orbit.target.x : anc.x;
    const z = orbit ? orbit.target.z : anc.z;
    const y =
      refs.world?.getGroundHeightAt?.(x, z, anc.y) ??
      getMapStudioTerrainY(activeMapId, x, z, anc.y);
    return [Number(x.toFixed(2)), Number(y.toFixed(2)), Number(z.toFixed(2))];
  }, [activeMapId]);

  const handleSpawnMesh = useCallback(
    (asset: MapStudioMeshAsset) => {
      const pos = getSpawnWorldPoint();
      const primSpec = PRIMITIVE_SHAPE_SPECS.find((s) => s.assetId === asset.id);
      if (primSpec) {
        pos[1] = Number((pos[1] + primSpec.defaultScale[1] * 0.5).toFixed(2));
      }
      const id = `mesh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const obj: MapStudioObject = {
        id,
        name: asset.name,
        kind: 'mesh',
        parentId: null,
        visible: true,
        locked: false,
        position: pos,
        rotationDeg: [0, 0, 0],
        scale: primSpec ? [...primSpec.defaultScale] : [1, 1, 1],
        meshProps: {
          ...createDefaultMeshProps(asset.id),
          ...(primSpec?.previewColorHex ? { colorHex: primSpec.previewColorHex } : {}),
        },
      };
      pushSceneMutation((prev) => ({ ...prev, objects: [...prev.objects, obj] }));
      setSelectedIds([id]);
      setPrimarySelectedId(id);
      setSelectionAnchorId(id);
      notify(`Placed ${asset.name}`);
    },
    [getSpawnWorldPoint, notify, pushSceneMutation]
  );

  // Poly Haven catalog loader & importer
  useEffect(() => {
    if (leftTab !== 'polyhaven') return;
    let cancelled = false;
    setPhLoading(true);
    setPhError(null);
    const params = new URLSearchParams({
      type: phType,
      q: phQuery,
      category: phCategory,
      limit: '48',
    });
    fetch(`/api/polyhaven/assets?${params.toString()}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        setPhItems(Array.isArray(data.items) ? data.items : []);
        setPhCategories(Array.isArray(data.categories) ? data.categories : []);
      })
      .catch((err) => {
        if (!cancelled) {
          setPhError(err instanceof Error ? err.message : 'Unable to browse Poly Haven.');
        }
      })
      .finally(() => {
        if (!cancelled) setPhLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [leftTab, phType, phQuery, phCategory]);

  const handleImportPolyHavenAsset = useCallback(
    async (item: { id: string; name: string; type: 'textures' | 'models' }) => {
      setPhImportingId(item.id);
      try {
        const res = await fetch('/api/polyhaven/import', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            'x-dev-passcode': secondCode,
          },
          body: JSON.stringify({ id: item.id, name: item.name, type: item.type, resolution: '1k' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || `Import failed (HTTP ${res.status})`);

        if (item.type === 'textures') {
          const created = (data.createdTextures ?? []) as MapStudioTextureAsset[];
          const pbr = (data.pbrMapIds ?? {}) as Record<string, string | undefined>;
          setImportedTextures((prev) => {
            const byId = new Map(prev.map((t) => [t.id, t]));
            for (const c of created) byId.set(c.id, c);
            return [...byId.values()];
          });
          const selMeshIds = new Set(
            sceneStateRef.current.objects
              .filter((o) => selectedIdsRef.current.includes(o.id) && o.kind === 'mesh')
              .map((o) => o.id)
          );
          if (selMeshIds.size > 0) {
            pushSceneMutation((prev) => ({
              ...prev,
              objects: prev.objects.map((o) => {
                if (!selMeshIds.has(o.id) || !o.meshProps) return o;
                return {
                  ...o,
                  meshProps: {
                    ...o.meshProps,
                    colorHex: '#ffffff',
                    textureSlots: {
                      mapId: pbr.mapId ?? o.meshProps.textureSlots.mapId,
                      normalMapId: pbr.normalMapId ?? o.meshProps.textureSlots.normalMapId,
                      roughnessMapId: pbr.roughnessMapId ?? o.meshProps.textureSlots.roughnessMapId,
                      metalnessMapId: pbr.metalnessMapId ?? o.meshProps.textureSlots.metalnessMapId,
                      aoMapId: pbr.aoMapId ?? o.meshProps.textureSlots.aoMapId,
                    },
                  },
                };
              }),
            }));
            notify(`Imported & applied "${item.name}" PBR maps to ${selMeshIds.size} object(s)`);
          } else {
            notify(`Imported "${item.name}" PBR textures (select a shape to apply)`);
          }
        } else if (data.meshAsset) {
          const asset = data.meshAsset as MapStudioMeshAsset;
          setImportedMeshes((prev) => {
            const byId = new Map(prev.map((m) => [m.id, m]));
            byId.set(asset.id, asset);
            return [...byId.values()];
          });
          handleSpawnMesh(asset);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Poly Haven import failed.');
      } finally {
        setPhImportingId(null);
      }
    },
    [authToken, handleSpawnMesh, notify, pushSceneMutation, secondCode]
  );

  // Roblox-Studio-style Solid Modeling: Negate, Union, Intersect, Separate
  const handleToggleNegateSelected = useCallback(() => {
    const selSet = new Set(selectedIdsRef.current);
    const targets = sceneStateRef.current.objects.filter(
      (o) => selSet.has(o.id) && o.kind === 'mesh' && o.meshProps
    );
    if (targets.length === 0) {
      notify('Select 1+ mesh or shape to toggle Negate');
      return;
    }
    pushSceneMutation((prev) => ({
      ...prev,
      objects: prev.objects.map((o) =>
        selSet.has(o.id) && o.kind === 'mesh' && o.meshProps
          ? { ...o, meshProps: { ...o.meshProps, isNegated: !o.meshProps.isNegated } }
          : o
      ),
    }));
    notify('Toggled Negate on selected shape(s)');
  }, [notify, pushSceneMutation]);

  const handleRunCsg = useCallback(
    (operation: 'union' | 'intersect') => {
      const selSet = new Set(selectedIdsRef.current);
      const selectedMeshes = sceneStateRef.current.objects.filter(
        (o) => selSet.has(o.id) && o.kind === 'mesh' && o.meshProps
      );
      if (selectedMeshes.length < 2) {
        notify(`Select 2 or more shapes/meshes to ${operation === 'union' ? 'Union' : 'Intersect'}`);
        return;
      }

      const operands: CsgOperandInput[] = [];
      for (const obj of selectedMeshes) {
        const node = viewportRefs.current.objectMap.get(obj.id);
        let geom: THREE.BufferGeometry | null = null;
        if (node) {
          node.updateMatrixWorld(true);
          geom = extractMergedGeometryFromObject3D(node);
        }
        if (!geom && obj.meshProps?.csgBaked) {
          geom = buildBufferGeometryFromBakedCsg(obj.meshProps.csgBaked);
        } else if (!geom && obj.meshProps) {
          const pk = getPrimitiveShapeKind(obj.meshProps.assetId);
          geom = buildPrimitiveShapeGeometry(pk ?? 'block');
        }
        if (!geom) continue;
        const worldMat = node
          ? node.matrixWorld.clone()
          : new THREE.Matrix4().compose(
              new THREE.Vector3(...obj.position),
              new THREE.Quaternion().setFromEuler(
                new THREE.Euler(
                  THREE.MathUtils.degToRad(obj.rotationDeg[0]),
                  THREE.MathUtils.degToRad(obj.rotationDeg[1]),
                  THREE.MathUtils.degToRad(obj.rotationDeg[2])
                )
              ),
              new THREE.Vector3(...obj.scale)
            );
        operands.push({
          geometry: geom,
          worldMatrix: worldMat,
          negated: Boolean(obj.meshProps?.isNegated),
        });
      }

      const baked = executeCsgOperation(operands, operation);
      for (const op of operands) op.geometry.dispose();
      if (!baked) {
        notify('CSG result had empty volume (ensure shapes overlap cleanly and at least 1 is solid)');
        return;
      }

      const primarySolid =
        selectedMeshes.find((m) => !m.meshProps?.isNegated) ?? selectedMeshes[0];
      const baseProps = primarySolid.meshProps!;
      const unionId = `csg-${operation}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

      const sources = selectedMeshes.map((o) => ({
        id: o.id,
        name: o.name,
        position: [...o.position] as [number, number, number],
        rotationDeg: [...o.rotationDeg] as [number, number, number],
        scale: [...o.scale] as [number, number, number],
        meshProps: JSON.parse(JSON.stringify(o.meshProps!)),
      }));

      const unifiedObj: MapStudioObject = {
        id: unionId,
        name: operation === 'union' ? 'Union Part' : 'Intersect Part',
        kind: 'mesh',
        parentId: primarySolid.parentId,
        visible: true,
        locked: false,
        position: baked.center,
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        meshProps: {
          ...JSON.parse(JSON.stringify(baseProps)),
          assetId: 'builtin:csg-baked',
          isNegated: false,
          csgOperation: operation,
          csgBaked: {
            positions: baked.positions,
            normals: baked.normals,
            uvs: baked.uvs,
          },
          csgSources: sources,
        },
      };

      pushSceneMutation((prev) => ({
        ...prev,
        objects: [...prev.objects.filter((o) => !selSet.has(o.id)), unifiedObj],
      }));
      setSelectedIds([unionId]);
      setPrimarySelectedId(unionId);
      setSelectionAnchorId(unionId);
      notify(
        `${operation === 'union' ? 'Unioned' : 'Intersected'} ${selectedMeshes.length} parts (${baked.triangleCount} tris)`
      );
    },
    [notify, pushSceneMutation]
  );

  const handleCsgSeparate = useCallback(() => {
    const selSet = new Set(selectedIdsRef.current);
    const unionObjs = sceneStateRef.current.objects.filter(
      (o) => selSet.has(o.id) && o.kind === 'mesh' && (o.meshProps?.csgSources?.length ?? 0) > 0
    );
    if (unionObjs.length === 0) {
      notify('Select a Union / Intersect object to Separate');
      return;
    }
    const restored: MapStudioObject[] = [];
    for (const u of unionObjs) {
      for (const src of u.meshProps!.csgSources!) {
        const rid = `mesh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        restored.push({
          id: rid,
          name: src.name,
          kind: 'mesh',
          parentId: u.parentId,
          visible: true,
          locked: false,
          position: [...src.position],
          rotationDeg: [...src.rotationDeg],
          scale: [...src.scale],
          meshProps: JSON.parse(JSON.stringify(src.meshProps)),
        });
      }
    }
    pushSceneMutation((prev) => ({
      ...prev,
      objects: [...prev.objects.filter((o) => !selSet.has(o.id)), ...restored],
    }));
    const rIds = restored.map((r) => r.id);
    setSelectedIds(rIds);
    setPrimarySelectedId(rIds[0] ?? null);
    notify(`Separated into ${restored.length} parts`);
  }, [notify, pushSceneMutation]);

  const handleAddSpawnPoint = useCallback(() => {
    const pos = getSpawnWorldPoint();
    const id = `spawn-${Date.now()}`;
    const obj: MapStudioObject = {
      id,
      name: `Spawn Point ${sceneStateRef.current.objects.filter((o) => o.kind === 'spawn').length + 1}`,
      kind: 'spawn',
      parentId: null,
      visible: true,
      locked: false,
      position: pos,
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      spawnProps: createDefaultSpawnProps(),
    };
    pushSceneMutation((prev) => ({ ...prev, objects: [...prev.objects, obj] }));
    setSelectedIds([id]);
    setPrimarySelectedId(id);
    notify('Added Spawn Point');
  }, [getSpawnWorldPoint, notify, pushSceneMutation]);

  const handleGenerateHighway = useCallback(() => {
    const origin = getSpawnWorldPoint();
    const batchId = `${Date.now().toString(36)}`;
    const result = buildHighwayObjects(highwayConfig, origin, batchId);
    pushSceneMutation((prev) => ({
      ...prev,
      objects: [...prev.objects, ...result.objects],
    }));
    setLastHighwayBatchId(batchId);
    if (result.objects[0]) {
      setSelectedIds([result.objects[0].id]);
      setPrimarySelectedId(result.objects[0].id);
    }
    const refs = viewportRefs.current;
    if (refs.camera && refs.orbit) {
      const targetY = origin[1] + highwayConfig.yOffsetM + (highwayConfig.mode === 'stretch' ? highwayConfig.stretch.elevationM : 0);
      if (highwayConfig.mode === 'city') {
        const span = Math.max(result.totalWidthM, result.totalLengthM);
        refs.orbit.target.set(origin[0], targetY, origin[2]);
        refs.camera.position.set(
          origin[0] + span * 0.55,
          targetY + Math.max(38, span * 0.48),
          origin[2] + span * 0.65
        );
      } else {
        const rad = (highwayConfig.headingDeg * Math.PI) / 180;
        const lookDist = Math.min(result.totalLengthM * 0.35, 90);
        const midX = origin[0] - Math.sin(rad) * lookDist;
        const midZ = origin[2] - Math.cos(rad) * lookDist;
        refs.orbit.target.set(midX, targetY + 1, midZ);
        refs.camera.position.set(
          origin[0] + Math.sin(rad) * 28 + Math.cos(rad) * 22,
          targetY + 26,
          origin[2] + Math.cos(rad) * 28 - Math.sin(rad) * 22
        );
      }
      refs.orbit.update();
      refs.requestRender?.();
    }
    notify(
      highwayConfig.mode === 'city'
        ? `Built City Highway (${result.intersectionCount} junctions, ${result.objects.length} parts)`
        : `Built ${Math.round(result.totalLengthM)}m Highway (${result.objects.length} parts)`
    );
  }, [getSpawnWorldPoint, highwayConfig, notify, pushSceneMutation]);

  const handleClearLastHighway = useCallback(() => {
    if (!lastHighwayBatchId) return;
    const prefix = `${HIGHWAY_OBJECT_PREFIX}${lastHighwayBatchId}-`;
    pushSceneMutation((prev) => ({
      ...prev,
      objects: prev.objects.filter((o) => !o.id.startsWith(prefix)),
    }));
    setLastHighwayBatchId(null);
    setSelectedIds([]);
    setPrimarySelectedId(null);
    notify('Cleared last highway batch');
  }, [lastHighwayBatchId, notify, pushSceneMutation]);

  const handleClearAllHighways = useCallback(() => {
    pushSceneMutation((prev) => ({
      ...prev,
      objects: prev.objects.filter((o) => !o.id.startsWith(HIGHWAY_OBJECT_PREFIX)),
    }));
    setLastHighwayBatchId(null);
    setSelectedIds([]);
    setPrimarySelectedId(null);
    notify('Cleared all generated highway parts');
  }, [notify, pushSceneMutation]);

  const handleAddLight = useCallback(
    (lightType: 'directional' | 'point') => {
      const pos = getSpawnWorldPoint();
      pos[1] += lightType === 'point' ? 4.5 : 35;
      const id = `light-${Date.now()}`;
      const obj: MapStudioObject = {
        id,
        name: lightType === 'point' ? 'Point Light' : 'Directional Light',
        kind: 'light',
        parentId: null,
        visible: true,
        locked: false,
        position: pos,
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        lightProps:
          lightType === 'point'
            ? createDefaultPointLightProps()
            : createDefaultDirectionalLightProps(),
      };
      pushSceneMutation((prev) => ({ ...prev, objects: [...prev.objects, obj] }));
      setSelectedIds([id]);
      setPrimarySelectedId(id);
      notify(`Added ${obj.name}`);
    },
    [getSpawnWorldPoint, notify, pushSceneMutation]
  );

  const handleCreateWater = useCallback(() => {
    const pos = getSpawnWorldPoint();
    pos[1] = sceneStateRef.current.waterLevel;
    const id = `water-${Date.now()}`;
    const obj: MapStudioObject = {
      id,
      name: `Water Volume ${sceneStateRef.current.objects.filter((o) => o.kind === 'water').length + 1}`,
      kind: 'water',
      parentId: null,
      visible: true,
      locked: false,
      position: pos,
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      waterProps: { ...createDefaultWaterProps(), sizeX: 120, sizeZ: 120 },
    };
    pushSceneMutation((prev) => ({ ...prev, objects: [...prev.objects, obj] }));
    setSelectedIds([id]);
    setPrimarySelectedId(id);
    notify('Created Water Volume');
  }, [getSpawnWorldPoint, notify, pushSceneMutation]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    const created: MapStudioObject[] = [];
    for (const o of sceneStateRef.current.objects) {
      if (!selSet.has(o.id) || o.kind === 'effects') continue;
      if (o.kind === 'light' && o.lightProps?.lightType === 'sun') continue;
      const clone: MapStudioObject = JSON.parse(JSON.stringify(o));
      clone.id = `${o.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      clone.name = `${o.name} Copy`;
      clone.position = [
        Number((o.position[0] + 3).toFixed(2)),
        o.position[1],
        Number((o.position[2] - 3).toFixed(2)),
      ];
      created.push(clone);
    }
    if (created.length === 0) return;
    pushSceneMutation((prev) => ({ ...prev, objects: [...prev.objects, ...created] }));
    const nextIds = created.map((c) => c.id);
    setSelectedIds(nextIds);
    setPrimarySelectedId(nextIds[0]);
    notify(`Duplicated ${created.length} object(s)`);
  }, [notify, pushSceneMutation, selectedIds]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    pushSceneMutation((prev) => ({
      ...prev,
      objects: prev.objects.filter((o) => {
        if (!selSet.has(o.id)) return true;
        // Keep core Sun & Effects nodes intact
        if (o.kind === 'effects') return true;
        if (o.kind === 'light' && o.lightProps?.lightType === 'sun') return true;
        return false;
      }),
    }));
    setSelectedIds([]);
    setPrimarySelectedId(null);
    notify('Deleted selected');
  }, [notify, pushSceneMutation, selectedIds]);

  // Import Mesh handler (.glb, .gltf, .obj)
  const handleImportMeshFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const { payloadUrl, ext } = await uploadAssetChunks(file, 'map-mesh');
      const format = ext === 'obj' ? 'obj' : ext === 'gltf' ? 'gltf' : 'glb';
      const newAsset: MapStudioMeshAsset = {
        id: `imp-mesh-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        category: 'imported',
        sourceKind: 'imported',
        format,
        payloadUrl,
        previewColorHex: '#38bdf8',
        createdAt: new Date().toISOString(),
      };
      setImportedMeshes((prev) => [newAsset, ...prev]);
      handleSpawnMesh(newAsset);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Mesh import failed');
    } finally {
      setUploading(false);
    }
  };

  // Import Texture handler (.png, .jpg, .webp)
  const handleImportTextureFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const { payloadUrl } = await uploadAssetChunks(file, 'map-tex');
      const newTex: MapStudioTextureAsset = {
        id: `imp-tex-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        category: 'imported',
        sourceKind: 'imported',
        payloadUrl,
        previewHex: '#fbbf24',
        createdAt: new Date().toISOString(),
      };
      setImportedTextures((prev) => [newTex, ...prev]);
      setLeftOpen(true);
      setLeftTab('textures');
      notify(`Imported texture ${newTex.name}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Texture import failed');
    } finally {
      setUploading(false);
    }
  };

  // Save scene & assets to server + DevStudio state
  const handleSaveScene = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/dev/map-studio', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          'x-dev-passcode': secondCode,
        },
        body: JSON.stringify({
          mapId: activeMapId,
          scene: sceneState,
          mapStudioMeshes: importedMeshes,
          mapStudioTextures: importedTextures,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to save Map Studio scene');
      if (data.studioState && data.publicState) {
        onStudioStateSync(data.studioState, data.publicState);
      }
      notify('Map Scene & Assets Saved');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const filteredWorkspaceObjects = useMemo(() => {
    const q = workspaceSearch.trim().toLowerCase();
    if (!q) return sceneState.objects;
    return sceneState.objects.filter(
      (o) => o.name.toLowerCase().includes(q) || o.kind.toLowerCase().includes(q)
    );
  }, [sceneState.objects, workspaceSearch]);

  const primaryObj = useMemo(
    () => sceneState.objects.find((o) => o.id === primarySelectedId) ?? null,
    [primarySelectedId, sceneState.objects]
  );
  const effectsObj = useMemo(
    () => sceneState.objects.find((o) => o.kind === 'effects') ?? null,
    [sceneState.objects]
  );
  const sunObj = useMemo(
    () =>
      sceneState.objects.find(
        (o) => o.kind === 'light' && o.lightProps?.lightType === 'sun'
      ) ?? null,
    [sceneState.objects]
  );

  const updatePrimarySubProps = (updater: (obj: MapStudioObject) => MapStudioObject) => {
    if (!primaryObj) return;
    pushSceneMutation((prev) => ({
      ...prev,
      objects: prev.objects.map((o) => (o.id === primaryObj.id ? updater(o) : o)),
    }));
  };

  const updateEffectsProps = (
    patch: Partial<NonNullable<MapStudioObject['effectsProps']>>
  ) => {
    if (!effectsObj) return;
    pushSceneMutation((prev) => ({
      ...prev,
      objects: prev.objects.map((o) =>
        o.id === effectsObj.id && o.effectsProps
          ? { ...o, effectsProps: { ...o.effectsProps, ...patch } }
          : o
      ),
    }));
  };

  const updateSunProps = (
    patch: Partial<NonNullable<MapStudioObject['lightProps']>>
  ) => {
    if (!sunObj) return;
    pushSceneMutation((prev) => ({
      ...prev,
      objects: prev.objects.map((o) => {
        if (o.id !== sunObj.id || !o.lightProps) return o;
        const nextLp = { ...o.lightProps, ...patch };
        const dir = sunAnglesToDirection(nextLp.azimuthDeg, nextLp.elevationDeg);
        const anc = viewportRefs.current.anchor ?? getMapStudioAnchor(activeMapId);
        return {
          ...o,
          position: [
            Number((anc.x + dir[0] * 60).toFixed(2)),
            Number((anc.y + dir[1] * 60).toFixed(2)),
            Number((anc.z + dir[2] * 60).toFixed(2)),
          ],
          lightProps: nextLp,
        };
      }),
    }));
  };

  const allCollapsed = !topOpen && !leftOpen && !rightOpen;

  return (
    <div
      data-testid="map-building-studio"
      className="fixed inset-0 z-[70] bg-stone-950 text-stone-100 select-none overflow-hidden"
    >
      {/* Hidden File Inputs for Mesh & Texture Import */}
      <input
        ref={meshInputRef}
        type="file"
        accept=".glb,.gltf,.obj"
        onChange={handleImportMeshFile}
        className="hidden"
      />
      <input
        ref={texInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp"
        onChange={handleImportTextureFile}
        className="hidden"
      />

      {/* Full-Bleed 3D Studio Viewport */}
      <div
        ref={mountRef}
        data-testid="map-studio-viewport"
        className="absolute inset-0 w-full h-full cursor-crosshair"
      />

      {/* COLLAPSED TOP BAR PILL */}
      {!topOpen && (
        <button
          type="button"
          data-testid="map-studio-toggle-top"
          onClick={() => setTopOpen(true)}
          className="absolute top-2 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-900/95 border border-stone-700 text-[11px] font-semibold text-amber-300 shadow-xl cursor-pointer hover:bg-stone-800"
        >
          <ChevronDown className="w-3.5 h-3.5" />
          <span>Tools &amp; Import</span>
        </button>
      )}

      {/* COLLAPSIBLE TOP BAR (Transform Tools, Spawn Points, Effects, Import Meshes/Textures, Save) */}
      {topOpen && (
        <header
          data-testid="map-studio-top-bar"
          className="absolute top-0 inset-x-0 z-30 bg-stone-900/95 border-b border-stone-800 px-2 py-1.5 flex items-center gap-1.5 overflow-x-auto"
        >
          <div className="flex items-center gap-1 shrink-0">
            <span className="px-2 py-1 text-[10px] font-bold tracking-wider uppercase rounded bg-amber-400 text-stone-950">
              MAP STUDIO
            </span>
            <select
              value={activeMapId}
              onChange={(e) => handleChangeMap(e.target.value as MapId)}
              aria-label="Active Map Scene"
              data-testid="map-studio-map-select"
              className="px-2 py-1 text-[11px] bg-stone-950 border border-stone-700 rounded text-stone-100"
            >
              {MAPS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="map-studio-open-map-btn"
              onClick={() => setMapPickerOpen((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                mapPickerOpen
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-stone-950 border-stone-700 text-amber-300 hover:border-amber-400'
              }`}
              title="Browse & Open Any Map"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Open Map</span>
            </button>
          </div>

          <div className="h-5 w-px bg-stone-700 shrink-0" />

          {/* Transform Gizmos */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="map-studio-tool-select"
              onClick={() => setToolMode('select')}
              title="Select Only"
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                toolMode === 'select'
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-stone-950 border-stone-700 text-stone-200 hover:border-stone-500'
              }`}
            >
              <MousePointer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Select</span>
            </button>
            <button
              type="button"
              data-testid="map-studio-tool-translate"
              onClick={() => setToolMode('translate')}
              title="Move Tool"
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                toolMode === 'translate'
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-stone-950 border-stone-700 text-stone-200 hover:border-stone-500'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Move</span>
            </button>
            <button
              type="button"
              data-testid="map-studio-tool-rotate"
              onClick={() => setToolMode('rotate')}
              title="Rotate Tool"
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                toolMode === 'rotate'
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-stone-950 border-stone-700 text-stone-200 hover:border-stone-500'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Rotate</span>
            </button>
            <button
              type="button"
              data-testid="map-studio-tool-scale"
              onClick={() => setToolMode('scale')}
              title="Scale Tool"
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                toolMode === 'scale'
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-stone-950 border-stone-700 text-stone-200 hover:border-stone-500'
              }`}
            >
              <Scaling className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Scale</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setTransformSpace((s) => (s === 'world' ? 'local' : 'world'))
              }
              title="Toggle World / Local Transform Axes"
              className="px-2 py-1 rounded text-[10px] font-mono-num font-bold uppercase bg-stone-950 border border-stone-700 text-sky-300 cursor-pointer hover:border-sky-500"
            >
              {transformSpace}
            </button>
          </div>

          <div className="h-5 w-px bg-stone-700 shrink-0" />

          {/* Spawn Points, Effects, Import Mesh & Texture */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="map-studio-add-spawn"
              onClick={handleAddSpawnPoint}
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-emerald-950/90 hover:bg-emerald-900 border border-emerald-600/70 text-emerald-200 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Spawn</span>
            </button>

            <button
              type="button"
              data-testid="map-studio-effects-btn"
              onClick={() => setEffectsMenuOpen((o) => !o)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                effectsMenuOpen
                  ? 'bg-sky-500 border-sky-300 text-stone-950'
                  : 'bg-stone-950 border-stone-700 text-sky-200 hover:border-sky-500'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Effects</span>
            </button>

            <button
              type="button"
              data-testid="map-studio-import-mesh"
              disabled={uploading}
              onClick={() => meshInputRef.current?.click()}
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-amber-300 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Importing…' : 'Import Mesh'}</span>
            </button>

            <button
              type="button"
              data-testid="map-studio-import-texture"
              disabled={uploading}
              onClick={() => texInputRef.current?.click()}
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-purple-300 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Import Tex</span>
            </button>
          </div>

          {/* CSG Solid Modeling: Union / Intersect / Negate / Separate */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="map-studio-csg-union"
              onClick={() => handleRunCsg('union')}
              title="Union Selected Shapes Into One Part (Shared Texture)"
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-emerald-300 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Union</span>
            </button>
            <button
              type="button"
              data-testid="map-studio-csg-intersect"
              onClick={() => handleRunCsg('intersect')}
              title="Intersect Overlapping Shapes"
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-cyan-300 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Intersect</span>
            </button>
            <button
              type="button"
              data-testid="map-studio-csg-negate"
              onClick={handleToggleNegateSelected}
              title="Toggle Negate (Boolean Cutter)"
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                primaryObj?.meshProps?.isNegated
                  ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                  : 'bg-stone-950 hover:bg-stone-800 border-stone-700 text-rose-300'
              }`}
            >
              <Minus className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Negate</span>
            </button>
            <button
              type="button"
              data-testid="map-studio-csg-separate"
              onClick={handleCsgSeparate}
              title="Separate Union/Intersect Back Into Source Parts"
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-amber-200 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Separate</span>
            </button>
          </div>

          <div className="h-5 w-px bg-stone-700 shrink-0" />

          {/* Duplicate / Delete / Focus / Undo / Redo */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleDuplicateSelected}
              title="Duplicate Selected"
              aria-label="Duplicate Selected"
              className="p-1.5 rounded bg-stone-950 border border-stone-700 text-stone-300 hover:text-white cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              title="Delete Selected"
              aria-label="Delete Selected"
              className="p-1.5 rounded bg-stone-950 border border-stone-700 text-rose-300 hover:bg-rose-950 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={focusSelected}
              title="Focus Camera on Selection"
              aria-label="Focus Camera on Selection"
              className="p-1.5 rounded bg-stone-950 border border-stone-700 text-sky-300 hover:text-white cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo"
              aria-label="Undo"
              className="p-1.5 rounded bg-stone-950 border border-stone-700 text-stone-300 disabled:opacity-40 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo"
              aria-label="Redo"
              className="p-1.5 rounded bg-stone-950 border border-stone-700 text-stone-300 disabled:opacity-40 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1" />

          {/* Settings, Save, Collapse Top, Exit */}
          <div className="flex items-center gap-1 shrink-0 relative">
            <button
              type="button"
              data-testid="map-studio-settings-btn"
              onClick={() => setCamSettingsOpen((v) => !v)}
              title="Camera & Controls Settings"
              aria-label="Map Studio Settings"
              aria-expanded={camSettingsOpen}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                camSettingsOpen
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-stone-950 border-stone-700 text-stone-200 hover:border-amber-400'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !allCollapsed;
                setTopOpen(!next);
                setLeftOpen(!next);
                setRightOpen(!next);
              }}
              title="Toggle Clean Canvas Mode"
              aria-label="Toggle Clean Canvas Mode"
              className="p-1.5 rounded bg-stone-950 border border-stone-700 text-stone-300 hover:text-amber-300 cursor-pointer"
            >
              {allCollapsed ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              data-testid="map-studio-save-btn"
              disabled={saving}
              onClick={handleSaveScene}
              className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-stone-950 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving…' : 'Save'}</span>
            </button>
            <button
              type="button"
              data-testid="map-studio-toggle-top"
              onClick={() => setTopOpen(false)}
              title="Collapse Top Bar"
              aria-label="Collapse Top Bar"
              className="p-1.5 rounded bg-stone-800 border border-stone-700 text-stone-300 hover:text-white cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="map-studio-exit-btn"
              onClick={onExit}
              className="px-2.5 py-1 rounded text-[11px] font-semibold bg-stone-800 hover:bg-rose-700 border border-stone-700 text-stone-100 cursor-pointer"
            >
              Exit Studio
            </button>
          </div>
        </header>
      )}

      {/* Map Studio Camera & PC Navigation Settings Popover */}
      {camSettingsOpen && (
        <div
          data-testid="map-studio-settings-panel"
          className="fixed top-12 right-3 z-40 w-72 max-w-[calc(100vw-1.5rem)] bg-stone-950/96 border border-amber-400/50 rounded-xl p-3.5 shadow-2xl space-y-3"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-800">
            <div>
              <div className="text-xs font-bold text-stone-100">Map Studio Controls</div>
              <div className="text-[10px] text-stone-400">PC fly &amp; scroll speed settings</div>
            </div>
            <button
              type="button"
              onClick={() => setCamSettingsOpen(false)}
              className="px-2 py-0.5 text-[11px] rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 cursor-pointer"
            >
              Close
            </button>
          </div>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-stone-200">WASD / Q-E Speed</span>
              <span className="font-mono-num text-amber-400 font-bold">
                {camSettings.moveSpeed.toFixed(0)} m/s
              </span>
            </div>
            <input
              type="range"
              aria-label="WASD move speed"
              min={MIN_MAP_STUDIO_MOVE_SPEED}
              max={MAX_MAP_STUDIO_MOVE_SPEED}
              step={1}
              value={camSettings.moveSpeed}
              onChange={(e) => updateCamSettings({ moveSpeed: Number(e.target.value) })}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-stone-200">Scroll Forward Speed</span>
              <span className="font-mono-num text-amber-400 font-bold">
                {camSettings.scrollSpeed.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              aria-label="Scroll forward speed"
              min={MIN_MAP_STUDIO_SCROLL_SPEED}
              max={MAX_MAP_STUDIO_SCROLL_SPEED}
              step={0.1}
              value={camSettings.scrollSpeed}
              onChange={(e) => updateCamSettings({ scrollSpeed: Number(e.target.value) })}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </label>

          <div className="rounded-lg bg-stone-900/80 border border-stone-800 p-2 text-[10px] text-stone-300 space-y-0.5 leading-snug">
            <div>
              <span className="font-bold text-amber-300">W A S D</span> · Move around camera direction
            </div>
            <div>
              <span className="font-bold text-amber-300">Q / E</span> · Move Down / Up
            </div>
            <div>
              <span className="font-bold text-amber-300">Mouse Scroll</span> · Fly faster forward / back
            </div>
            <div>
              <span className="font-bold text-amber-300">Shift</span> · Hold for 2.2× boost
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => updateCamSettings(DEFAULT_MAP_STUDIO_CAMERA_SETTINGS)}
              className="px-2.5 py-1 text-[10px] font-semibold rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 cursor-pointer"
            >
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={() => setCamSettingsOpen(false)}
              className="px-3 py-1 text-[10px] font-bold rounded bg-amber-400 hover:bg-amber-300 text-stone-950 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* OPEN MAP PICKER POPOVER */}
      {mapPickerOpen && (
        <div
          data-testid="map-studio-map-picker"
          className="absolute top-12 left-3 z-50 w-[min(92vw,420px)] bg-stone-900 border border-stone-700 rounded-xl shadow-2xl p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between border-b border-stone-800 pb-1.5">
            <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <FolderOpen className="w-4 h-4" /> Open Map in Studio
            </span>
            <button
              type="button"
              onClick={() => setMapPickerOpen(false)}
              className="text-[11px] text-stone-400 hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[60vh] overflow-y-auto">
            {MAPS.map((m) => {
              const isCurrent = activeMapId === m.id;
              const hasSaved = Boolean(studioState.mapStudioScenes?.[m.id]);
              return (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`map-studio-pick-${m.id}`}
                  onClick={() => handleChangeMap(m.id)}
                  className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-stone-950/90 border-stone-800 text-stone-200 hover:border-stone-600 hover:bg-stone-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold truncate">{m.name}</span>
                    {hasSaved && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
                        Edited
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-stone-400 truncate mt-0.5">{m.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* STREAMED MAP LOADING OVERLAY */}
      {mapLoadStatus && (
        <div
          data-testid="map-studio-loading-badge"
          className="absolute top-14 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-stone-900/95 border border-amber-400/60 shadow-2xl flex items-center gap-3 text-xs"
        >
          <span className="font-semibold text-amber-200">{mapLoadStatus.label}</span>
          <span className="font-mono-num text-stone-300">
            {Math.round(mapLoadStatus.progress01 * 100)}%
          </span>
        </div>
      )}

      {/* EFFECTS POPOVER MENU */}
      {effectsMenuOpen && effectsObj?.effectsProps && (
        <div
          data-testid="map-studio-effects-popover"
          className="absolute top-12 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,340px)] bg-stone-900 border border-stone-700 rounded-xl shadow-2xl p-3 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between border-b border-stone-800 pb-1.5">
            <span className="font-bold text-sky-300 flex items-center gap-1.5">
              <Cloud className="w-4 h-4" /> Volumetric Clouds &amp; Atmosphere
            </span>
            <button
              type="button"
              onClick={() => setEffectsMenuOpen(false)}
              className="text-[11px] text-stone-400 hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>

          <label className="flex items-center justify-between">
            <span className="text-stone-300">Volumetric Clouds</span>
            <input
              type="checkbox"
              checked={effectsObj.effectsProps.cloudsEnabled}
              onChange={(e) => updateEffectsProps({ cloudsEnabled: e.target.checked })}
              className="accent-amber-400"
            />
          </label>

          <div>
            <div className="flex justify-between text-[11px] text-stone-400">
              <span>Cloud Coverage</span>
              <span>{Math.round(effectsObj.effectsProps.cloudCoverage * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={effectsObj.effectsProps.cloudCoverage}
              onChange={(e) => updateEffectsProps({ cloudCoverage: Number(e.target.value) })}
              className="w-full accent-sky-400"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-stone-400">
              <span>Cloud Altitude</span>
              <span>{Math.round(effectsObj.effectsProps.cloudAltitude)}m</span>
            </div>
            <input
              type="range"
              min={150}
              max={1200}
              step={10}
              value={effectsObj.effectsProps.cloudAltitude}
              onChange={(e) => updateEffectsProps({ cloudAltitude: Number(e.target.value) })}
              className="w-full accent-sky-400"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-stone-400">
              <span>Cloud Wind Speed</span>
              <span>{effectsObj.effectsProps.cloudSpeed.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={0.1}
              value={effectsObj.effectsProps.cloudSpeed}
              onChange={(e) => updateEffectsProps({ cloudSpeed: Number(e.target.value) })}
              className="w-full accent-sky-400"
            />
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-stone-800">
            <span className="text-stone-300">Weather Particles</span>
            <select
              value={effectsObj.effectsProps.particlesKind}
              onChange={(e) =>
                updateEffectsProps({
                  particlesKind: e.target.value as 'none' | 'snow' | 'pollen' | 'dust',
                })
              }
              className="px-2 py-1 bg-stone-950 border border-stone-700 rounded text-stone-100 text-[11px]"
            >
              <option value="none">None</option>
              <option value="snow">Alpine Snow</option>
              <option value="pollen">Meadow Pollen</option>
              <option value="dust">Sun Dust</option>
            </select>
          </div>

          <label className="flex items-center justify-between">
            <span className="text-stone-300">Atmospheric Fog</span>
            <input
              type="checkbox"
              checked={effectsObj.effectsProps.fogEnabled}
              onChange={(e) => updateEffectsProps({ fogEnabled: e.target.checked })}
              className="accent-amber-400"
            />
          </label>
        </div>
      )}

      {/* COLLAPSED LEFT PANEL PILL */}
      {!leftOpen && (
        <button
          type="button"
          data-testid="map-studio-toggle-left"
          onClick={() => {
            setLeftOpen(true);
            if (typeof window !== 'undefined' && window.innerWidth < 720) {
              setRightOpen(false);
            }
          }}
          style={{ top: topOpen ? '52px' : '12px' }}
          className="absolute left-2 z-30 flex items-center gap-1 px-2.5 py-1.5 rounded-r-xl rounded-l-md bg-stone-900/95 border border-stone-700 text-[11px] font-semibold text-amber-300 shadow-lg cursor-pointer hover:bg-stone-800"
        >
          <span>Palette</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      )}

      {/* COLLAPSIBLE LEFT SIDEBAR (Meshes, Textures, Lighting, Environment) */}
      {leftOpen && (
        <aside
          data-testid="map-studio-left-panel"
          style={{ top: topOpen ? '46px' : '44px', bottom: '8px' }}
          className="absolute left-2 z-20 w-[min(78vw,272px)] bg-stone-900/95 border border-stone-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between gap-1 px-1.5 py-1.5 border-b border-stone-800 bg-stone-950/60">
            <div className="grid grid-cols-6 gap-0.5 flex-1 min-w-0">
              {(
                [
                  ['meshes', 'Shapes', Box],
                  ['highway', 'Hwy', Route],
                  ['textures', 'Tex', ImageIcon],
                  ['polyhaven', 'Poly', Globe],
                  ['lighting', 'Lights', Sun],
                  ['environment', 'Env', Droplets],
                ] as const
              ).map(([tabKey, label, Icon]) => (
                <button
                  key={tabKey}
                  type="button"
                  data-testid={`map-studio-left-tab-${tabKey}`}
                  onClick={() => setLeftTab(tabKey)}
                  className={`flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 rounded text-[9px] leading-none font-bold cursor-pointer ${
                    leftTab === tabKey
                      ? 'bg-amber-400 text-stone-950'
                      : 'bg-stone-900 text-stone-300 hover:bg-stone-800'
                  }`}
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  <span className="truncate max-w-full">{label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              data-testid="map-studio-toggle-left"
              onClick={() => setLeftOpen(false)}
              title="Collapse Left Panel"
              aria-label="Collapse Left Panel"
              className="p-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
            {/* SHAPES & MESHES TAB */}
            {leftTab === 'meshes' && (
              <>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-sky-300 font-bold mb-1.5">
                    Roblox-Style Shapes (Texturable)
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {PRIMITIVE_SHAPE_SPECS.map((sp) => (
                      <button
                        key={sp.assetId}
                        type="button"
                        onClick={() =>
                          handleSpawnMesh({
                            id: sp.assetId,
                            name: sp.name,
                            category: 'shapes',
                            sourceKind: 'builtin',
                            builtinKey: sp.kind,
                            previewColorHex: sp.previewColorHex,
                            createdAt: '2026-01-01T00:00:00.000Z',
                          })
                        }
                        className="px-1.5 py-1.5 rounded bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-sky-400/70 text-[10px] font-semibold text-stone-100 truncate cursor-pointer"
                      >
                        + {sp.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => meshInputRef.current?.click()}
                  className="w-full py-1.5 px-2 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/50 text-amber-300 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Import GLB / GLTF / OBJ
                </button>
                <div className="text-[10px] uppercase tracking-wider text-stone-400 font-bold">
                  All Assets &amp; Props ({allMeshAssets.length})
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {allMeshAssets.map((mesh) => (
                    <button
                      key={mesh.id}
                      type="button"
                      onClick={() => handleSpawnMesh(mesh)}
                      className="flex items-center justify-between p-2 rounded-lg bg-stone-950/90 hover:bg-stone-800 border border-stone-800 hover:border-amber-400/60 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-sm shrink-0 border border-white/20"
                          style={{ backgroundColor: mesh.previewColorHex ?? '#38bdf8' }}
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-stone-100 truncate">
                            {mesh.name}
                          </div>
                          <div className="text-[9px] text-stone-400 uppercase">
                            {mesh.sourceKind === 'imported' || mesh.sourceKind === 'polyhaven'
                              ? `${mesh.sourceKind} · ${mesh.format ?? 'glb'}`
                              : mesh.category}
                          </div>
                        </div>
                      </div>
                      <Plus className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    </button>
                  ))}
                </div>
              </>
            )}

            {/* POLY HAVEN API TAB */}
            {leftTab === 'polyhaven' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-1">
                  {(['textures', 'models'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setPhType(t);
                        setPhCategory('all');
                      }}
                      className={`py-1.5 rounded text-[11px] font-bold border capitalize cursor-pointer ${
                        phType === t
                          ? 'bg-amber-400 border-amber-300 text-stone-950'
                          : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-500 absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={phQuery}
                    onChange={(e) => setPhQuery(e.target.value)}
                    placeholder={`Search Poly Haven ${phType}…`}
                    className="w-full pl-7 pr-2 py-1 text-[11px] bg-stone-950 border border-stone-700 rounded text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                  />
                </div>

                {phCategories.length > 0 && (
                  <select
                    value={phCategory}
                    onChange={(e) => setPhCategory(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] bg-stone-950 border border-stone-800 rounded text-stone-200"
                  >
                    <option value="all">All Categories</option>
                    {phCategories.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({c.count})
                      </option>
                    ))}
                  </select>
                )}

                {phError && (
                  <div className="p-2 rounded bg-rose-950/60 border border-rose-500/40 text-[11px] text-rose-200">
                    {phError}
                  </div>
                )}

                {phLoading ? (
                  <div className="py-8 text-center text-xs text-stone-400">
                    Loading Poly Haven {phType}…
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2">
                    {phItems.map((item) => {
                      const importing = phImportingId === item.id;
                      return (
                        <div
                          key={item.id}
                          className="p-2 rounded-lg bg-stone-950 border border-stone-800 flex items-center gap-2"
                        >
                          <img
                            src={item.thumbnailUrl}
                            alt={item.name}
                            loading="lazy"
                            className="w-11 h-11 rounded object-cover bg-stone-900 shrink-0 border border-stone-800"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold text-stone-100 truncate">
                              {item.name}
                            </div>
                            <div className="text-[9px] text-stone-400 truncate">
                              {item.categories.slice(0, 2).join(', ') || item.type}
                            </div>
                            <button
                              type="button"
                              disabled={importing}
                              onClick={() => void handleImportPolyHavenAsset(item)}
                              className="mt-1 w-full py-1 px-2 rounded text-[10px] font-bold bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-200 cursor-pointer disabled:opacity-50"
                            >
                              {importing
                                ? 'Downloading…'
                                : phType === 'textures'
                                  ? selectedIds.length > 0
                                    ? 'Import & Apply to Selected'
                                    : 'Import PBR Textures'
                                  : 'Import & Place Model'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TEXTURES TAB */}
            {leftTab === 'textures' && (
              <>
                <button
                  type="button"
                  onClick={() => texInputRef.current?.click()}
                  className="w-full py-1.5 px-2 rounded-lg bg-purple-400/15 hover:bg-purple-400/25 border border-purple-400/50 text-purple-200 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Import PNG / JPG / WEBP
                </button>
                <div className="text-[10px] text-stone-400">
                  {primaryObj?.kind === 'mesh'
                    ? `Assign to "${primaryObj.name}" texture slot:`
                    : 'Select a Mesh in Workspace to apply a texture.'}
                </div>
                <div className="space-y-1.5">
                  {allTextureAssets.map((tex) => (
                    <div
                      key={tex.id}
                      className="p-2 rounded-lg bg-stone-950/90 border border-stone-800 space-y-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-5 h-5 rounded border border-stone-700 shrink-0"
                          style={{ backgroundColor: tex.previewHex ?? '#64748b' }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-stone-100 truncate">
                            {tex.name}
                          </div>
                          <div className="text-[9px] text-stone-400 uppercase">{tex.category}</div>
                        </div>
                      </div>
                      {primaryObj?.kind === 'mesh' && primaryObj.meshProps && (
                        <div className="flex flex-wrap gap-1">
                          {(
                            [
                              ['mapId', 'Albedo'],
                              ['normalMapId', 'Normal'],
                              ['roughnessMapId', 'Rough'],
                              ['metalnessMapId', 'Metal'],
                              ['aoMapId', 'AO'],
                            ] as const
                          ).map(([slotKey, slotLabel]) => {
                            const active = primaryObj.meshProps?.textureSlots[slotKey] === tex.id;
                            return (
                              <button
                                key={slotKey}
                                type="button"
                                onClick={() =>
                                  updatePrimarySubProps((o) => ({
                                    ...o,
                                    meshProps: {
                                      ...o.meshProps!,
                                      textureSlots: {
                                        ...o.meshProps!.textureSlots,
                                        [slotKey]: active ? null : tex.id,
                                      },
                                    },
                                  }))
                                }
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                                  active
                                    ? 'bg-amber-400 border-amber-300 text-stone-950'
                                    : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                                }`}
                              >
                                {slotLabel}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* LIGHTING TAB (Moveable Sun + Directional & Point Lights) */}
            {leftTab === 'lighting' && (
              <>
                <div className="p-2.5 rounded-lg bg-stone-950 border border-stone-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-300 flex items-center gap-1">
                      <Sun className="w-3.5 h-3.5" /> Moveable Alpine Sun
                    </span>
                    {sunObj && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIds([sunObj.id]);
                          setPrimarySelectedId(sunObj.id);
                          setToolMode('translate');
                        }}
                        className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-400/20 border border-amber-400/50 text-amber-300 cursor-pointer"
                      >
                        Grab 3D Handle
                      </button>
                    )}
                  </div>
                  {sunObj?.lightProps && (
                    <div className="space-y-1.5">
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Sun Azimuth</span>
                          <span>{Math.round(sunObj.lightProps.azimuthDeg)}°</span>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          value={sunObj.lightProps.azimuthDeg}
                          onChange={(e) =>
                            updateSunProps({ azimuthDeg: Number(e.target.value) })
                          }
                          className="w-full accent-amber-400"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Sun Elevation</span>
                          <span>{Math.round(sunObj.lightProps.elevationDeg)}°</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={88}
                          step={1}
                          value={sunObj.lightProps.elevationDeg}
                          onChange={(e) =>
                            updateSunProps({ elevationDeg: Number(e.target.value) })
                          }
                          className="w-full accent-amber-400"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Sun Intensity</span>
                          <span>{sunObj.lightProps.intensity.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={6}
                          step={0.05}
                          value={sunObj.lightProps.intensity}
                          onChange={(e) =>
                            updateSunProps({ intensity: Number(e.target.value) })
                          }
                          className="w-full accent-amber-400"
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-stone-400">Sun Color</span>
                        <input
                          type="color"
                          value={sunObj.lightProps.colorHex}
                          onChange={(e) => updateSunProps({ colorHex: e.target.value })}
                          className="w-7 h-5 bg-transparent cursor-pointer"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Add Scene Lights
                  </div>
                  <button
                    type="button"
                    data-testid="map-studio-add-directional"
                    onClick={() => handleAddLight('directional')}
                    className="w-full py-1.5 px-2 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-sky-300 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Directional Light
                  </button>
                  <button
                    type="button"
                    data-testid="map-studio-add-point"
                    onClick={() => handleAddLight('point')}
                    className="w-full py-1.5 px-2 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-amber-300 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Point Light
                  </button>
                </div>
              </>
            )}

            {/* ENVIRONMENT TAB (Water Level & Create Water & Sky HDRI Presets) */}
            {leftTab === 'environment' && (
              <>
                <div className="p-2.5 rounded-lg bg-stone-950 border border-stone-800 space-y-2">
                  <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5" /> Water Level &amp; Volumes
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-stone-400">
                      <span>Global Water Level (Y)</span>
                      <span className="font-mono-num text-cyan-300">
                        {sceneState.waterLevel.toFixed(1)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="map-studio-water-level-slider"
                      min={-80}
                      max={60}
                      step={0.5}
                      value={sceneState.waterLevel}
                      onChange={(e) =>
                        pushSceneMutation((prev) =>
                          setSceneWaterLevel(prev, Number(e.target.value))
                        )
                      }
                      className="w-full accent-cyan-400"
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="map-studio-create-water-btn"
                    onClick={handleCreateWater}
                    className="w-full py-1.5 px-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-cyan-200 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Create Water Volume
                  </button>
                </div>

                <div className="p-2.5 rounded-lg bg-stone-950 border border-stone-800 space-y-2">
                  <div className="font-bold text-sky-300">PBR HDRI Sky Preset</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['swiss-day', 'Swiss Day'],
                        ['golden-alps', 'Golden Alps'],
                        ['moonlit-alps', 'Moonlit Alps'],
                        ['overcast', 'High Overcast'],
                      ] as Array<[MapStudioSkyPreset, string]>
                    ).map(([presetId, label]) => (
                      <button
                        key={presetId}
                        type="button"
                        onClick={() =>
                          pushSceneMutation((prev) => ({ ...prev, skyPreset: presetId }))
                        }
                        className={`px-2 py-1.5 rounded text-[10px] font-bold border cursor-pointer ${
                          sceneState.skyPreset === presetId
                            ? 'bg-sky-400 border-sky-300 text-stone-950'
                            : 'bg-stone-900 border-stone-700 text-stone-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            {/* HIGHWAY BUILDER TAB (Long Stretch Expressway & City Intersection Network) */}
            {leftTab === 'highway' && (() => {
              const highwayPartCountInScene = sceneState.objects.filter((o) =>
                o.id.startsWith(HIGHWAY_OBJECT_PREFIX)
              ).length;
              const patchStretch = (patch: Partial<HighwayBuilderConfig['stretch']>) =>
                setHighwayConfig((prev) => ({ ...prev, stretch: { ...prev.stretch, ...patch } }));
              const patchCity = (patch: Partial<HighwayBuilderConfig['city']>) =>
                setHighwayConfig((prev) => ({ ...prev, city: { ...prev.city, ...patch } }));
              return (
                <div data-testid="map-studio-highway-panel" className="space-y-2.5">
                  <div className="p-2 rounded-lg bg-stone-950 border border-amber-400/40 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-300 flex items-center gap-1.5 text-[11px]">
                        <Route className="w-3.5 h-3.5" /> Highway Builder
                      </span>
                      <span className="text-[9px] font-mono-num px-1.5 py-0.5 rounded bg-stone-900 border border-stone-700 text-stone-300">
                        {highwayEstimate.partCount} parts
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        data-testid="map-studio-highway-mode-stretch"
                        onClick={() => setHighwayConfig((p) => ({ ...p, mode: 'stretch' }))}
                        className={`py-1.5 px-2 rounded text-[10px] font-bold border cursor-pointer ${
                          highwayConfig.mode === 'stretch'
                            ? 'bg-amber-400 border-amber-300 text-stone-950'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        Long Stretch
                      </button>
                      <button
                        type="button"
                        data-testid="map-studio-highway-mode-city"
                        onClick={() => setHighwayConfig((p) => ({ ...p, mode: 'city' }))}
                        className={`py-1.5 px-2 rounded text-[10px] font-bold border cursor-pointer ${
                          highwayConfig.mode === 'city'
                            ? 'bg-amber-400 border-amber-300 text-stone-950'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        City Network
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                      <label className="space-y-0.5">
                        <div className="flex justify-between text-stone-400">
                          <span>Heading</span>
                          <span className="font-mono-num text-stone-200">{highwayConfig.headingDeg}°</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={315}
                          step={45}
                          value={highwayConfig.headingDeg}
                          onChange={(e) =>
                            setHighwayConfig((p) => ({ ...p, headingDeg: Number(e.target.value) }))
                          }
                          className="w-full accent-amber-400"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <div className="flex justify-between text-stone-400">
                          <span>Y Offset</span>
                          <span className="font-mono-num text-stone-200">{highwayConfig.yOffsetM.toFixed(1)}m</span>
                        </div>
                        <input
                          type="range"
                          min={-4}
                          max={20}
                          step={0.5}
                          value={highwayConfig.yOffsetM}
                          onChange={(e) =>
                            setHighwayConfig((p) => ({ ...p, yOffsetM: Number(e.target.value) }))
                          }
                          className="w-full accent-amber-400"
                        />
                      </label>
                    </div>
                  </div>

                  {highwayConfig.mode === 'stretch' ? (
                    <div className="p-2 rounded-lg bg-stone-950 border border-stone-800 space-y-2 text-[10px]">
                      <div className="font-bold text-stone-200">Long Stretch Settings</div>
                      <div>
                        <div className="text-stone-400 mb-1">Lanes</div>
                        <div className="grid grid-cols-4 gap-1">
                          {([2, 4, 6, 8] as HighwayLaneCount[]).map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => patchStretch({ lanes: n })}
                              className={`py-1 rounded border font-bold cursor-pointer ${
                                highwayConfig.stretch.lanes === n
                                  ? 'bg-sky-400 border-sky-300 text-stone-950'
                                  : 'bg-stone-900 border-stone-700 text-stone-300'
                              }`}
                            >
                              {n}L
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-stone-400">
                          <span>Segments</span>
                          <span className="font-mono-num text-amber-300">
                            {highwayConfig.stretch.segments} ({Math.round(highwayEstimate.totalLengthM)}m)
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={16}
                          step={1}
                          value={highwayConfig.stretch.segments}
                          onChange={(e) => patchStretch({ segments: Number(e.target.value) })}
                          className="w-full accent-amber-400"
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-stone-400">
                          <span>Segment Length</span>
                          <span className="font-mono-num text-stone-200">
                            {highwayConfig.stretch.segmentLengthM}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={20}
                          max={80}
                          step={5}
                          value={highwayConfig.stretch.segmentLengthM}
                          onChange={(e) => patchStretch({ segmentLengthM: Number(e.target.value) })}
                          className="w-full accent-amber-400"
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-stone-400">
                          <span>Grade (Slope)</span>
                          <span className="font-mono-num text-stone-200">
                            {highwayConfig.stretch.gradePct > 0 ? '+' : ''}
                            {highwayConfig.stretch.gradePct}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-8}
                          max={8}
                          step={1}
                          value={highwayConfig.stretch.gradePct}
                          onChange={(e) => patchStretch({ gradePct: Number(e.target.value) })}
                          className="w-full accent-amber-400"
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-stone-400">
                          <span>Viaduct Elevation</span>
                          <span className="font-mono-num text-stone-200">
                            {highwayConfig.stretch.elevationM}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={20}
                          step={1}
                          value={highwayConfig.stretch.elevationM}
                          onChange={(e) => patchStretch({ elevationM: Number(e.target.value) })}
                          className="w-full accent-amber-400"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 pt-1">
                        {(
                          [
                            ['medianBarrier', 'Median'],
                            ['outerGuardrails', 'Guardrails'],
                            ['laneMarkings', 'Lane Lines'],
                            ['streetlights', 'Lights'],
                            ['gantries', 'Gantries'],
                            ['roadSigns', 'Speed Signs'],
                            ['overpassPillars', 'Viaduct Piers'],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="flex items-center gap-1.5 text-stone-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={highwayConfig.stretch[key]}
                              onChange={(e) => patchStretch({ [key]: e.target.checked })}
                              className="accent-amber-400"
                            />
                            <span className="truncate">{label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="p-2 rounded-lg bg-stone-950 border border-stone-800 space-y-2 text-[10px]">
                      <div className="font-bold text-stone-200">City Intersection Builder</div>
                      <div>
                        <div className="text-stone-400 mb-1">Layout Pattern</div>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['grid', 'Grid'],
                              ['boulevard', 'Boulevard'],
                              ['cross', '4-Way'],
                            ] as Array<[CityHighwayLayout, string]>
                          ).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => patchCity({ layout: id })}
                              className={`py-1 rounded border font-bold cursor-pointer ${
                                highwayConfig.city.layout === id
                                  ? 'bg-sky-400 border-sky-300 text-stone-950'
                                  : 'bg-stone-900 border-stone-700 text-stone-300'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="text-stone-400 mb-1">Avenue Lanes</div>
                        <div className="grid grid-cols-3 gap-1">
                          {([2, 4, 6] as const).map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => patchCity({ lanes: n })}
                              className={`py-1 rounded border font-bold cursor-pointer ${
                                highwayConfig.city.lanes === n
                                  ? 'bg-sky-400 border-sky-300 text-stone-950'
                                  : 'bg-stone-900 border-stone-700 text-stone-300'
                              }`}
                            >
                              {n} Lanes
                            </button>
                          ))}
                        </div>
                      </div>
                      {highwayConfig.city.layout !== 'cross' && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="space-y-0.5">
                            <div className="flex justify-between text-stone-400">
                              <span>Columns</span>
                              <span className="font-mono-num text-amber-300">{highwayConfig.city.cols}</span>
                            </div>
                            <input
                              type="range"
                              min={1}
                              max={4}
                              step={1}
                              value={highwayConfig.city.cols}
                              onChange={(e) => patchCity({ cols: Number(e.target.value) })}
                              className="w-full accent-amber-400"
                            />
                          </label>
                          {highwayConfig.city.layout === 'grid' && (
                            <label className="space-y-0.5">
                              <div className="flex justify-between text-stone-400">
                                <span>Rows</span>
                                <span className="font-mono-num text-amber-300">{highwayConfig.city.rows}</span>
                              </div>
                              <input
                                type="range"
                                min={1}
                                max={4}
                                step={1}
                                value={highwayConfig.city.rows}
                                onChange={(e) => patchCity({ rows: Number(e.target.value) })}
                                className="w-full accent-amber-400"
                              />
                            </label>
                          )}
                        </div>
                      )}
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-stone-400">
                          <span>Block Length</span>
                          <span className="font-mono-num text-stone-200">
                            {highwayConfig.city.blockLengthM}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={36}
                          max={90}
                          step={4}
                          value={highwayConfig.city.blockLengthM}
                          onChange={(e) => patchCity({ blockLengthM: Number(e.target.value) })}
                          className="w-full accent-amber-400"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 pt-1">
                        {(
                          [
                            ['crosswalks', 'Crosswalks'],
                            ['trafficLights', 'Traffic Lights'],
                            ['streetlights', 'Streetlights'],
                            ['medianBarrier', 'Medians'],
                            ['gantries', 'Gantries'],
                            ['bollards', 'Bollards'],
                            ['buildingPads', 'City Blocks'],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="flex items-center gap-1.5 text-stone-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={highwayConfig.city[key]}
                              onChange={(e) => patchCity({ [key]: e.target.checked })}
                              className="accent-amber-400"
                            />
                            <span className="truncate">{label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="text-[10px] text-stone-400 flex items-center justify-between px-1">
                    <span>
                      Span: {Math.round(highwayEstimate.totalWidthM)}×{Math.round(highwayEstimate.totalLengthM)}m
                    </span>
                    {highwayConfig.mode === 'city' && (
                      <span className="text-sky-300 font-semibold">
                        {highwayEstimate.intersectionCount} junctions
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    data-testid="map-studio-generate-highway-btn"
                    onClick={handleGenerateHighway}
                    className="w-full py-2 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer shadow"
                  >
                    <Route className="w-3.5 h-3.5" />
                    {highwayConfig.mode === 'city'
                      ? 'Generate City Highway'
                      : 'Generate Long Highway'}
                  </button>

                  {lastHighwayBatchId && (
                    <button
                      type="button"
                      data-testid="map-studio-clear-highway-btn"
                      onClick={handleClearLastHighway}
                      className="w-full py-1.5 px-2 rounded-lg bg-stone-950 hover:bg-rose-950/70 border border-stone-700 text-rose-300 font-semibold text-[10px] cursor-pointer"
                    >
                      Clear Last Highway Batch
                    </button>
                  )}

                  {highwayPartCountInScene > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllHighways}
                      className="w-full py-1 px-2 rounded-lg bg-stone-950/70 hover:bg-rose-950/60 border border-stone-800 text-stone-400 hover:text-rose-200 text-[10px] cursor-pointer"
                    >
                      Remove All Highway Parts ({highwayPartCountInScene})
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </aside>
      )}

      {/* COLLAPSED RIGHT PANEL PILL */}
      {!rightOpen && (
        <button
          type="button"
          data-testid="map-studio-toggle-right"
          onClick={() => {
            setRightOpen(true);
            if (typeof window !== 'undefined' && window.innerWidth < 720) {
              setLeftOpen(false);
            }
          }}
          style={{ top: topOpen ? '52px' : '12px' }}
          className="absolute right-2 z-30 flex items-center gap-1 px-2.5 py-1.5 rounded-l-xl rounded-r-md bg-stone-900/95 border border-stone-700 text-[11px] font-semibold text-amber-300 shadow-lg cursor-pointer hover:bg-stone-800"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Workspace</span>
        </button>
      )}

      {/* COLLAPSIBLE RIGHT SIDEBAR (Top: Workspace Outliner + Multi-Select | Bottom: Properties Inspector) */}
      {rightOpen && (
        <aside
          data-testid="map-studio-right-panel"
          style={{ top: topOpen ? '46px' : '44px', bottom: '8px' }}
          className="absolute right-2 z-20 w-[min(82vw,284px)] bg-stone-900/95 border border-stone-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        >
          {/* TOP HALF: WORKSPACE OUTLINER */}
          <div className="flex-1 min-h-0 flex flex-col border-b border-stone-800">
            <div className="flex items-center justify-between px-2.5 py-1.5 bg-stone-950/70 border-b border-stone-800">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-100">
                <Layers className="w-3.5 h-3.5 text-amber-300" />
                <span>Workspace ({sceneState.objects.length})</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="map-studio-multiselect-toggle"
                  onClick={() => setMultiSelectToggle((m) => !m)}
                  title="Toggle Mobile Multi-Select Mode"
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                    multiSelectToggle
                      ? 'bg-sky-400 border-sky-300 text-stone-950'
                      : 'bg-stone-900 border-stone-700 text-stone-300'
                  }`}
                >
                  Multi {selectedIds.length > 1 ? `(${selectedIds.length})` : ''}
                </button>
                <button
                  type="button"
                  data-testid="map-studio-toggle-right"
                  onClick={() => setRightOpen(false)}
                  title="Collapse Right Panel"
                  aria-label="Collapse Right Panel"
                  className="p-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="px-2 py-1 border-b border-stone-800/80">
              <input
                type="text"
                value={workspaceSearch}
                onChange={(e) => setWorkspaceSearch(e.target.value)}
                placeholder="Filter workspace…"
                className="w-full px-2 py-1 text-[11px] bg-stone-950 border border-stone-800 rounded text-stone-200 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div
              data-testid="map-studio-workspace-list"
              className="flex-1 overflow-y-auto p-1.5 space-y-1"
            >
              {filteredWorkspaceObjects.map((obj) => {
                const isSelected = selectedIds.includes(obj.id);
                const isPrimary = primarySelectedId === obj.id;
                return (
                  <div
                    key={obj.id}
                    data-testid={`workspace-item-${obj.id}`}
                    onClick={(e) => {
                      const ordered = filteredWorkspaceObjects.map((o) => o.id);
                      const mode = e.shiftKey
                        ? 'range'
                        : e.ctrlKey || e.metaKey || multiSelectToggle
                        ? 'toggle'
                        : 'single';
                      const res = applyWorkspaceSelection(
                        ordered,
                        selectedIds,
                        obj.id,
                        mode,
                        selectionAnchorId
                      );
                      setSelectedIds(res.selectedIds);
                      setPrimarySelectedId(res.primaryId);
                      setSelectionAnchorId(res.anchorId);
                    }}
                    className={`flex items-center justify-between px-2 py-1 rounded-md text-[11px] cursor-pointer border ${
                      isPrimary
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200 font-semibold'
                        : isSelected
                        ? 'bg-sky-500/20 border-sky-400/70 text-sky-200'
                        : 'bg-stone-950/60 border-transparent hover:border-stone-700 text-stone-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[9px] uppercase px-1 py-0.5 rounded bg-stone-800 text-stone-400 shrink-0">
                        {obj.kind === 'light'
                          ? obj.lightProps?.lightType === 'sun'
                            ? 'SUN'
                            : 'LGT'
                          : obj.kind.slice(0, 3).toUpperCase()}
                      </span>
                      <span className="truncate">{obj.name}</span>
                    </div>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        aria-label={`Toggle visibility for ${obj.name}`}
                        onClick={() =>
                          pushSceneMutation((prev) => ({
                            ...prev,
                            objects: prev.objects.map((o) =>
                              o.id === obj.id ? { ...o, visible: !o.visible } : o
                            ),
                          }))
                        }
                        className="p-0.5 text-stone-400 hover:text-white cursor-pointer"
                      >
                        {obj.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        aria-label={`Toggle lock for ${obj.name}`}
                        onClick={() =>
                          pushSceneMutation((prev) => ({
                            ...prev,
                            objects: prev.objects.map((o) =>
                              o.id === obj.id ? { ...o, locked: !o.locked } : o
                            ),
                          }))
                        }
                        className="p-0.5 text-stone-400 hover:text-white cursor-pointer"
                      >
                        {obj.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* BOTTOM HALF: PROPERTIES INSPECTOR */}
          <div
            data-testid="map-studio-properties-panel"
            className="flex-[1.15] min-h-0 flex flex-col bg-stone-950/60"
          >
            <div className="px-2.5 py-1.5 border-b border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-100">
                <Sliders className="w-3.5 h-3.5 text-sky-300" />
                <span>
                  Properties
                  {selectedIds.length > 1 ? ` · ${selectedIds.length} Selected` : ''}
                </span>
              </div>
              {primaryObj && (
                <span className="text-[9px] font-mono-num uppercase text-stone-400">
                  {primaryObj.kind}
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-[11px]">
              {!primaryObj ? (
                <div className="text-stone-500 text-center py-6">
                  Select an object in Workspace or 3D viewport to edit properties.
                </div>
              ) : (
                <>
                  {/* Name */}
                  <div>
                    <label className="block text-[9px] uppercase text-stone-400 mb-0.5">
                      Object Name
                    </label>
                    <input
                      type="text"
                      value={primaryObj.name}
                      onChange={(e) =>
                        updatePrimarySubProps((o) => ({ ...o, name: e.target.value }))
                      }
                      className="w-full px-2 py-1 rounded bg-stone-900 border border-stone-700 text-stone-100 text-[11px]"
                    />
                  </div>

                  {/* World Transform (Position / Rotation / Scale) */}
                  {(
                    [
                      ['World Position', 'position', 0.25],
                      ['Rotation (deg)', 'rotationDeg', 1],
                      ['Scale', 'scale', 0.05],
                    ] as const
                  ).map(([label, field, step]) => (
                    <div key={field} className="space-y-1">
                      <div className="text-[9px] uppercase text-stone-400 font-bold">{label}</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(['X', 'Y', 'Z'] as const).map((axisLabel, axisIdx) => (
                          <div
                            key={axisLabel}
                            className="flex items-center bg-stone-900 border border-stone-800 rounded px-1"
                          >
                            <span
                              className={`text-[9px] font-bold mr-1 ${
                                axisIdx === 0
                                  ? 'text-rose-400'
                                  : axisIdx === 1
                                  ? 'text-emerald-400'
                                  : 'text-sky-400'
                              }`}
                            >
                              {axisLabel}
                            </span>
                            <input
                              type="number"
                              step={step}
                              value={Number(primaryObj[field][axisIdx].toFixed(2))}
                              disabled={primaryObj.locked}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val)) return;
                                pushSceneMutation((prev) => ({
                                  ...prev,
                                  objects: applyBatchTransformField(
                                    prev.objects,
                                    selectedIds,
                                    field,
                                    axisIdx as 0 | 1 | 2,
                                    val
                                  ),
                                }));
                              }}
                              className="w-full py-0.5 bg-transparent text-[11px] font-mono-num text-stone-100 focus:outline-none"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  {/* MESH PROPERTIES */}
                  {primaryObj.kind === 'mesh' && primaryObj.meshProps && (
                    <div className="pt-2 border-t border-stone-800 space-y-2">
                      <div className="text-[10px] font-bold uppercase text-amber-300">
                        Mesh &amp; PBR Material
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Albedo Color</span>
                        <input
                          type="color"
                          value={primaryObj.meshProps.colorHex}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              meshProps: { ...o.meshProps!, colorHex: e.target.value },
                            }))
                          }
                          className="w-7 h-5 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Roughness</span>
                          <span>{primaryObj.meshProps.roughness.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={primaryObj.meshProps.roughness}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              meshProps: {
                                ...o.meshProps!,
                                roughness: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-amber-400"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Metalness</span>
                          <span>{primaryObj.meshProps.metalness.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={primaryObj.meshProps.metalness}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              meshProps: {
                                ...o.meshProps!,
                                metalness: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-amber-400"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Emissive Glow</span>
                          <span>{primaryObj.meshProps.emissiveIntensity.toFixed(2)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={primaryObj.meshProps.emissiveHex}
                            onChange={(e) =>
                              updatePrimarySubProps((o) => ({
                                ...o,
                                meshProps: { ...o.meshProps!, emissiveHex: e.target.value },
                              }))
                            }
                            className="w-6 h-5 bg-transparent"
                          />
                          <input
                            type="range"
                            min={0}
                            max={4}
                            step={0.05}
                            value={primaryObj.meshProps.emissiveIntensity}
                            onChange={(e) =>
                              updatePrimarySubProps((o) => ({
                                ...o,
                                meshProps: {
                                  ...o.meshProps!,
                                  emissiveIntensity: Number(e.target.value),
                                },
                              }))
                            }
                            className="flex-1 accent-amber-400"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Cast Baked Shadow</span>
                        <input
                          type="checkbox"
                          checked={primaryObj.meshProps.castBakedShadow}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              meshProps: {
                                ...o.meshProps!,
                                castBakedShadow: e.target.checked,
                              },
                            }))
                          }
                          className="accent-amber-400"
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Collidable</span>
                        <input
                          type="checkbox"
                          checked={primaryObj.meshProps.collidable}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              meshProps: {
                                ...o.meshProps!,
                                collidable: e.target.checked,
                              },
                            }))
                          }
                          className="accent-amber-400"
                        />
                      </div>
                    </div>
                  )}

                  {/* LIGHTING PROPERTIES */}
                  {primaryObj.kind === 'light' && primaryObj.lightProps && (
                    <div className="pt-2 border-t border-stone-800 space-y-2">
                      <div className="text-[10px] font-bold uppercase text-amber-300">
                        Light Parameters ({primaryObj.lightProps.lightType})
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Light Color</span>
                        <input
                          type="color"
                          value={primaryObj.lightProps.colorHex}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              lightProps: { ...o.lightProps!, colorHex: e.target.value },
                            }))
                          }
                          className="w-7 h-5 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Intensity</span>
                          <span>{primaryObj.lightProps.intensity.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={primaryObj.lightProps.lightType === 'point' ? 50 : 8}
                          step={0.1}
                          value={primaryObj.lightProps.intensity}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              lightProps: {
                                ...o.lightProps!,
                                intensity: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-amber-400"
                        />
                      </div>
                      {primaryObj.lightProps.lightType === 'point' && (
                        <>
                          <div>
                            <div className="flex justify-between text-[10px] text-stone-400">
                              <span>Range Distance</span>
                              <span>{Math.round(primaryObj.lightProps.distance)}m</span>
                            </div>
                            <input
                              type="range"
                              min={5}
                              max={250}
                              step={1}
                              value={primaryObj.lightProps.distance}
                              onChange={(e) =>
                                updatePrimarySubProps((o) => ({
                                  ...o,
                                  lightProps: {
                                    ...o.lightProps!,
                                    distance: Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-full accent-amber-400"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] text-stone-400">
                              <span>Decay Falloff</span>
                              <span>{primaryObj.lightProps.decay.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={3}
                              step={0.05}
                              value={primaryObj.lightProps.decay}
                              onChange={(e) =>
                                updatePrimarySubProps((o) => ({
                                  ...o,
                                  lightProps: {
                                    ...o.lightProps!,
                                    decay: Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-full accent-amber-400"
                            />
                          </div>
                        </>
                      )}
                      {primaryObj.lightProps.lightType === 'sun' && (
                        <>
                          <div>
                            <div className="flex justify-between text-[10px] text-stone-400">
                              <span>Azimuth</span>
                              <span>{Math.round(primaryObj.lightProps.azimuthDeg)}°</span>
                            </div>
                            <input
                              type="range"
                              min={-180}
                              max={180}
                              step={1}
                              value={primaryObj.lightProps.azimuthDeg}
                              onChange={(e) =>
                                updateSunProps({ azimuthDeg: Number(e.target.value) })
                              }
                              className="w-full accent-amber-400"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] text-stone-400">
                              <span>Elevation</span>
                              <span>{Math.round(primaryObj.lightProps.elevationDeg)}°</span>
                            </div>
                            <input
                              type="range"
                              min={2}
                              max={88}
                              step={1}
                              value={primaryObj.lightProps.elevationDeg}
                              onChange={(e) =>
                                updateSunProps({ elevationDeg: Number(e.target.value) })
                              }
                              className="w-full accent-amber-400"
                            />
                          </div>
                        </>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Cast Hard Shadow</span>
                        <input
                          type="checkbox"
                          checked={primaryObj.lightProps.castShadow}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              lightProps: { ...o.lightProps!, castShadow: e.target.checked },
                            }))
                          }
                          className="accent-amber-400"
                        />
                      </div>
                    </div>
                  )}

                  {/* WATER PROPERTIES */}
                  {primaryObj.kind === 'water' && primaryObj.waterProps && (
                    <div className="pt-2 border-t border-stone-800 space-y-2">
                      <div className="text-[10px] font-bold uppercase text-cyan-300">
                        Water Volume Settings
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="text-[9px] text-stone-400">Size X (m)</label>
                          <input
                            type="number"
                            value={primaryObj.waterProps.sizeX}
                            onChange={(e) =>
                              updatePrimarySubProps((o) => ({
                                ...o,
                                waterProps: {
                                  ...o.waterProps!,
                                  sizeX: Math.max(4, Number(e.target.value)),
                                },
                              }))
                            }
                            className="w-full px-1.5 py-0.5 rounded bg-stone-900 border border-stone-800 text-stone-100"
                          />
                        </div>
                        <div>
                          <label className="text-[9px] text-stone-400">Size Z (m)</label>
                          <input
                            type="number"
                            value={primaryObj.waterProps.sizeZ}
                            onChange={(e) =>
                              updatePrimarySubProps((o) => ({
                                ...o,
                                waterProps: {
                                  ...o.waterProps!,
                                  sizeZ: Math.max(4, Number(e.target.value)),
                                },
                              }))
                            }
                            className="w-full px-1.5 py-0.5 rounded bg-stone-900 border border-stone-800 text-stone-100"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Water Tint</span>
                        <input
                          type="color"
                          value={primaryObj.waterProps.colorHex}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              waterProps: { ...o.waterProps!, colorHex: e.target.value },
                            }))
                          }
                          className="w-7 h-5 bg-transparent"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Opacity</span>
                          <span>{primaryObj.waterProps.opacity.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.02}
                          value={primaryObj.waterProps.opacity}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              waterProps: {
                                ...o.waterProps!,
                                opacity: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-cyan-400"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Reflectivity</span>
                          <span>{primaryObj.waterProps.reflectivity.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={primaryObj.waterProps.reflectivity}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              waterProps: {
                                ...o.waterProps!,
                                reflectivity: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-cyan-400"
                        />
                      </div>
                    </div>
                  )}

                  {/* SPAWN PROPERTIES */}
                  {primaryObj.kind === 'spawn' && primaryObj.spawnProps && (
                    <div className="pt-2 border-t border-stone-800 space-y-2">
                      <div className="text-[10px] font-bold uppercase text-emerald-300">
                        Spawn Point Setup
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Role</span>
                        <select
                          value={primaryObj.spawnProps.role}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              spawnProps: {
                                ...o.spawnProps!,
                                role: e.target.value as 'player' | 'checkpoint' | 'bot',
                              },
                            }))
                          }
                          className="px-2 py-0.5 rounded bg-stone-900 border border-stone-700 text-stone-100"
                        >
                          <option value="player">Player Start</option>
                          <option value="checkpoint">Checkpoint</option>
                          <option value="bot">Bot / Traffic</option>
                        </select>
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Heading (deg)</span>
                          <span>{Math.round(primaryObj.spawnProps.headingDeg)}°</span>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          value={primaryObj.spawnProps.headingDeg}
                          onChange={(e) =>
                            updatePrimarySubProps((o) => ({
                              ...o,
                              spawnProps: {
                                ...o.spawnProps!,
                                headingDeg: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-emerald-400"
                        />
                      </div>
                    </div>
                  )}

                  {/* EFFECTS PROPERTIES */}
                  {primaryObj.kind === 'effects' && primaryObj.effectsProps && (
                    <div className="pt-2 border-t border-stone-800 space-y-2">
                      <div className="text-[10px] font-bold uppercase text-sky-300">
                        Atmosphere &amp; Exposure
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>HDR Exposure</span>
                          <span>{primaryObj.effectsProps.exposure.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={2.2}
                          step={0.04}
                          value={primaryObj.effectsProps.exposure}
                          onChange={(e) =>
                            updateEffectsProps({ exposure: Number(e.target.value) })
                          }
                          className="w-full accent-sky-400"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-stone-400">
                          <span>Ambient Fill Light</span>
                          <span>{primaryObj.effectsProps.ambientIntensity.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={2.5}
                          step={0.05}
                          value={primaryObj.effectsProps.ambientIntensity}
                          onChange={(e) =>
                            updateEffectsProps({ ambientIntensity: Number(e.target.value) })
                          }
                          className="w-full accent-sky-400"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* STATUS TOAST */}
      {statusToast && (
        <div
          data-testid="map-studio-toast"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-stone-900 border border-amber-400/70 text-xs font-semibold text-amber-200 shadow-2xl"
        >
          {statusToast}
        </div>
      )}
    </div>
  );
};
