import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Box,
  Circle,
  Copy,
  Cylinder,
  Expand,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Triangle,
  X,
} from 'lucide-react';
import { buildTrackBike, BuiltTrackBike } from '../game/bikeBuilder';
import { onAnyCockpitModelReady } from '../game/cockpitModels';
import { applySmoothShading } from '../game/smoothShading';
import { onTsunamiGlbReady } from '../game/tsunamiGlb';
import { onAnyMtbModelReady } from '../game/mtbModels';
import {
  CustomFramePrimitive,
  PRIMITIVE_COLOR_SWATCHES,
  PRIMITIVE_MATERIAL_OPTIONS,
  PRIMITIVE_SHAPE_OPTIONS,
  PrimitiveMaterialStyle,
  PrimitiveShape,
  TubeTransform3D,
  createCustomPrimitive,
  createIdentityTubeTransform,
  duplicateCustomPrimitive,
  normalizePrimitiveTransform,
  normalizeTubeTransform,
} from '../game/customFrames';
import {
  CustomHandlebarDesign,
  HANDLEBAR_FINISH_OPTIONS,
  HandlebarFinishStyle,
  createDefaultCustomHandlebar,
  duplicateCustomHandlebarDesign,
  duplicateStockHandlebar,
  saveCustomHandlebars,
} from '../game/customHandlebars';
import { createProceduralTextures, ProceduralTextures } from '../game/textures';
import {
  BikeConfig,
  HANDLEBARS,
  HandlebarId,
  MTB_HANDLEBARS,
  MtbHandlebarId,
} from '../game/types';
import { PrecisionNumberInput } from './PrecisionNumberInput';

type GizmoMode = 'translate' | 'rotate' | 'scale';
type GizmoSpace = 'local' | 'world';
type MobileStudioPane = 'viewport' | 'outliner' | 'inspector';

type BarStudioSelection =
  | { kind: 'barAssembly' }
  | { kind: 'primitive'; id: string };

interface HandlebarBuilderModalProps {
  bikeConfig: BikeConfig;
  customHandlebars: CustomHandlebarDesign[];
  activeCustomHandlebarId?: string;
  onSaveHandlebars: (next: CustomHandlebarDesign[]) => void;
  onSelectCustomHandlebar: (barId: string) => void;
  onUpdateBikeConfig: (next: BikeConfig) => void;
  onClose: () => void;
}

const CAMERA_PRESETS = {
  cockpit: { pos: [-0.62, 1.18, 0.25] as [number, number, number], target: [0, 0.88, -0.45] as [number, number, number] },
  front: { pos: [0, 0.96, -1.35] as [number, number, number], target: [0, 0.88, -0.45] as [number, number, number] },
  side: { pos: [-1.1, 0.92, -0.45] as [number, number, number], target: [0, 0.88, -0.45] as [number, number, number] },
  top: { pos: [-0.01, 1.75, -0.45] as [number, number, number], target: [0, 0.86, -0.45] as [number, number, number] },
};

function renderShapeIcon(shape: PrimitiveShape) {
  switch (shape) {
    case 'cylinder':
      return <Cylinder className="w-3.5 h-3.5" />;
    case 'sphere':
      return <Circle className="w-3.5 h-3.5" />;
    case 'cone':
      return <Triangle className="w-3.5 h-3.5" />;
    case 'torus':
      return <Circle className="w-3.5 h-3.5 stroke-[2.5]" />;
    case 'capsule':
      return <Cylinder className="w-3.5 h-3.5 rounded" />;
    case 'box':
    default:
      return <Box className="w-3.5 h-3.5" />;
  }
}

export const HandlebarBuilderModal: React.FC<HandlebarBuilderModalProps> = ({
  bikeConfig,
  customHandlebars,
  activeCustomHandlebarId,
  onSaveHandlebars,
  onSelectCustomHandlebar,
  onUpdateBikeConfig,
  onClose,
}) => {
  const isMtb = bikeConfig.category === 'mtb';

  const [barsList, setBarsList] = useState<CustomHandlebarDesign[]>(() => {
    if (customHandlebars.length > 0) return customHandlebars;
    const seedBase: Exclude<HandlebarId, 'custom'> | Exclude<MtbHandlebarId, 'custom'> = isMtb
      ? bikeConfig.mtbHandlebar !== 'custom'
        ? bikeConfig.mtbHandlebar
        : 'mtb-riser-low'
      : bikeConfig.handlebar !== 'custom'
      ? bikeConfig.handlebar
      : 'dropbar-2-velobike-skat';
    const seed = duplicateStockHandlebar(seedBase, 'Custom Cockpit Bar');
    saveCustomHandlebars([seed]);
    return [seed];
  });

  const [selectedBarId, setSelectedBarId] = useState<string>(() =>
    activeCustomHandlebarId && barsList.some((b) => b.id === activeCustomHandlebarId)
      ? activeCustomHandlebarId
      : barsList[0]?.id ?? ''
  );

  const activeBar = useMemo(
    () => barsList.find((b) => b.id === selectedBarId) ?? barsList[0],
    [barsList, selectedBarId]
  );

  const [selection, setSelection] = useState<BarStudioSelection>({ kind: 'barAssembly' });
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [gizmoSpace, setGizmoSpace] = useState<GizmoSpace>('local');
  const [mobilePane, setMobilePane] = useState<MobileStudioPane>('viewport');
  const [duplicateStockId, setDuplicateStockId] = useState<
    Exclude<HandlebarId, 'custom'> | Exclude<MtbHandlebarId, 'custom'>
  >(() =>
    isMtb
      ? bikeConfig.mtbHandlebar !== 'custom'
        ? bikeConfig.mtbHandlebar
        : 'mtb-riser-low'
      : bikeConfig.handlebar !== 'custom'
      ? bikeConfig.handlebar
      : 'dropbar-2-velobike-skat'
  );

  // Refs to keep Three.js mounted once without losing drag/slider continuity
  const bikeConfigRef = useRef(bikeConfig);
  bikeConfigRef.current = bikeConfig;
  const activeBarRef = useRef(activeBar);
  activeBarRef.current = activeBar;
  const barsListRef = useRef(barsList);
  barsListRef.current = barsList;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const onSaveHandlebarsRef = useRef(onSaveHandlebars);
  onSaveHandlebarsRef.current = onSaveHandlebars;
  const onSelectCustomHandlebarRef = useRef(onSelectCustomHandlebar);
  onSelectCustomHandlebarRef.current = onSelectCustomHandlebar;
  const onUpdateBikeConfigRef = useRef(onUpdateBikeConfig);
  onUpdateBikeConfigRef.current = onUpdateBikeConfig;

  const commitBars = useCallback((next: CustomHandlebarDesign[]) => {
    const saved = saveCustomHandlebars(next);
    setBarsList(saved);
    barsListRef.current = saved;
    onSaveHandlebarsRef.current(saved);
    return saved;
  }, []);

  const activateCustomBarConfig = useCallback((barId: string) => {
    const cfg = bikeConfigRef.current;
    if (cfg.category === 'mtb') {
      if (cfg.mtbHandlebar !== 'custom' || cfg.customHandlebarId !== barId) {
        onUpdateBikeConfigRef.current({
          ...cfg,
          mtbHandlebar: 'custom',
          customHandlebarId: barId,
        });
      }
    } else if (cfg.handlebar !== 'custom' || cfg.customHandlebarId !== barId) {
      onUpdateBikeConfigRef.current({
        ...cfg,
        handlebar: 'custom',
        customHandlebarId: barId,
      });
    }
  }, []);

  useEffect(() => {
    if (activeBar && bikeConfigRef.current.customHandlebarId !== activeBar.id) {
      const usingCustom = isMtb
        ? bikeConfigRef.current.mtbHandlebar === 'custom'
        : bikeConfigRef.current.handlebar === 'custom';
      if (usingCustom) {
        activateCustomBarConfig(activeBar.id);
      }
    }
  }, [activeBar, isMtb, activateCustomBarConfig]);

  const updateActiveBar = useCallback(
    (updater: (draft: CustomHandlebarDesign) => CustomHandlebarDesign, activateCustom = true) => {
      const current = activeBarRef.current;
      if (!current) return;
      const updated = barsListRef.current.map((b) =>
        b.id === current.id ? updater({ ...b, updatedAt: Date.now() }) : b
      );
      commitBars(updated);
      if (activateCustom) {
        activateCustomBarConfig(current.id);
      }
    },
    [commitBars, activateCustomBarConfig]
  );

  const handleCreateNewBar = () => {
    const newBar = createDefaultCustomHandlebar(`Custom Bar ${barsList.length + 1}`);
    const updated = commitBars([newBar, ...barsList]);
    const targetId = updated[0]?.id ?? newBar.id;
    setSelectedBarId(targetId);
    onSelectCustomHandlebarRef.current(targetId);
    setSelection({ kind: 'barAssembly' });
  };

  const handleDuplicateStock = (
    baseId: Exclude<HandlebarId, 'custom'> | Exclude<MtbHandlebarId, 'custom'>
  ) => {
    const cloned = duplicateStockHandlebar(baseId);
    const updated = commitBars([cloned, ...barsList]);
    const targetId = updated[0]?.id ?? cloned.id;
    setSelectedBarId(targetId);
    activateCustomBarConfig(targetId);
    setSelection({ kind: 'barAssembly' });
  };

  const handleDuplicateCustomBar = (source: CustomHandlebarDesign) => {
    const cloned = duplicateCustomHandlebarDesign(source);
    const updated = commitBars([cloned, ...barsList]);
    const targetId = updated[0]?.id ?? cloned.id;
    setSelectedBarId(targetId);
    activateCustomBarConfig(targetId);
    setSelection({ kind: 'barAssembly' });
  };

  const handleDeleteBar = (id: string) => {
    if (barsList.length <= 1) return;
    const updated = commitBars(barsList.filter((b) => b.id !== id));
    if (selectedBarId === id && updated[0]) {
      setSelectedBarId(updated[0].id);
      onSelectCustomHandlebarRef.current(updated[0].id);
    }
  };

  const handleAddPrimitive = useCallback(
    (shape: PrimitiveShape) => {
      const current = activeBarRef.current;
      if (!current) return;
      const prim = createCustomPrimitive(shape, 'frame', current.primitives.length);
      prim.transform = normalizePrimitiveTransform({
        pos: [0, 0.02, -0.08],
        rot: [0, 0, 0],
        scale: [0.55, 0.55, 0.55],
      });
      prim.materialStyle = current.finishStyle === 'chrome' ? 'chrome' : 'carbon';
      updateActiveBar((b) => ({
        ...b,
        primitives: [...b.primitives, prim],
      }));
      setSelection({ kind: 'primitive', id: prim.id });
      setGizmoMode('translate');
      setMobilePane('viewport');
    },
    [updateActiveBar]
  );

  const handleDeletePrimitive = useCallback(
    (primId: string) => {
      updateActiveBar((b) => ({
        ...b,
        primitives: b.primitives.filter((p) => p.id !== primId),
      }));
      if (selectionRef.current.kind === 'primitive' && selectionRef.current.id === primId) {
        setSelection({ kind: 'barAssembly' });
      }
    },
    [updateActiveBar]
  );

  const handleDuplicatePrimitive = useCallback(
    (primId: string) => {
      const current = activeBarRef.current;
      const target = current?.primitives.find((p) => p.id === primId);
      if (!target) return;
      const copy = duplicateCustomPrimitive(target);
      updateActiveBar((b) => ({
        ...b,
        primitives: [...b.primitives, copy],
      }));
      setSelection({ kind: 'primitive', id: copy.id });
    },
    [updateActiveBar]
  );

  // ---------------------------------------------------------------------------
  // Three.js Cockpit 3D Studio Scene + OrbitControls + TransformControls
  // ---------------------------------------------------------------------------
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneCtxRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    orbit: OrbitControls;
    transform: TransformControls;
    textures: ProceduralTextures;
    bike: BuiltTrackBike | null;
    leftGripMarker: THREE.Mesh;
    rightGripMarker: THREE.Mesh;
    isDraggingGizmo: boolean;
    requestRender: () => void;
    snapCamera: (preset: keyof typeof CAMERA_PRESETS) => void;
  } | null>(null);

  const attachGizmoToSelection = useCallback(
    (
      sel: BarStudioSelection,
      bike: BuiltTrackBike | null,
      transform: TransformControls
    ) => {
      const handles = bike?.studioHandles;
      if (!handles) {
        transform.detach();
        return;
      }
      if (sel.kind === 'primitive') {
        const mesh = handles.barPrimitives?.get(sel.id);
        if (mesh) {
          transform.attach(mesh);
          return;
        }
      }
      if (handles.baseBarPivot) {
        transform.attach(handles.baseBarPivot);
        return;
      }
      transform.detach();
    },
    []
  );

  const syncAttachedObjectToState = useCallback(
    (isFinalCommit: boolean) => {
      const ctx = sceneCtxRef.current;
      const obj = ctx?.transform.object;
      if (!ctx || !obj) return;
      const safeFin = (n: number, fb = 0) => (Number.isFinite(n) ? n : fb);
      const safeScale = (n: number) => Math.max(0.05, Number.isFinite(n) ? n : 1);

      obj.scale.set(safeScale(obj.scale.x), safeScale(obj.scale.y), safeScale(obj.scale.z));

      const rawTx: TubeTransform3D = {
        pos: [
          Number(safeFin(obj.position.x).toFixed(3)),
          Number(safeFin(obj.position.y).toFixed(3)),
          Number(safeFin(obj.position.z).toFixed(3)),
        ],
        rot: [
          Number(safeFin(THREE.MathUtils.radToDeg(obj.rotation.x)).toFixed(3)),
          Number(safeFin(THREE.MathUtils.radToDeg(obj.rotation.y)).toFixed(3)),
          Number(safeFin(THREE.MathUtils.radToDeg(obj.rotation.z)).toFixed(3)),
        ],
        scale: [
          Number(safeScale(obj.scale.x).toFixed(3)),
          Number(safeScale(obj.scale.y).toFixed(3)),
          Number(safeScale(obj.scale.z).toFixed(3)),
        ],
      };

      if (!isFinalCommit) return;

      const sel = selectionRef.current;
      if (sel.kind === 'primitive') {
        const nextPrimTx = normalizePrimitiveTransform(rawTx);
        updateActiveBar((b) => ({
          ...b,
          primitives: b.primitives.map((p) =>
            p.id === sel.id ? { ...p, transform: nextPrimTx } : p
          ),
        }));
      } else {
        const nextTx = normalizeTubeTransform(rawTx);
        updateActiveBar((b) => ({
          ...b,
          barTransform: nextTx,
        }));
      }
    },
    [updateActiveBar]
  );

  const syncAttachedObjectToStateRef = useRef(syncAttachedObjectToState);
  syncAttachedObjectToStateRef.current = syncAttachedObjectToState;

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
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();
    const isMobileViewport =
      typeof navigator !== 'undefined' &&
      (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') || window.innerWidth < 768);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl && !isInIframe && !isMobileViewport;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl || isInIframe ? 1 : 1.5));
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111216);

    const roomEnv = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x1c1917, 0.7);
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    keyLight.position.set(-2.2, 4.0, 2.6);
    keyLight.castShadow = !isSoftwareGl && !isInIframe && !isMobileViewport;
    keyLight.shadow.mapSize.set(1024, 1024);
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(2.4, 2.2, -2.5);
    scene.add(hemi, keyLight, rimLight);

    const floorGeo = new THREE.CircleGeometry(4.0, 40);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x16171c,
      roughness: 0.9,
      metalness: 0.08,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -0.002;
    floorMesh.receiveShadow = true;
    const gridHelper = new THREE.GridHelper(3.6, 18, 0x52525b, 0x27272a);
    gridHelper.position.y = 0;
    scene.add(floorMesh, gridHelper);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.03, 40);
    camera.position.set(...CAMERA_PRESETS.cockpit.pos);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(...CAMERA_PRESETS.cockpit.target);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.08;
    orbit.minDistance = 0.28;
    orbit.maxDistance = 4.5;
    orbit.maxPolarAngle = Math.PI * 0.49;
    orbit.update();

    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.85);
    scene.add(transform.getHelper());

    // Live IK grip target spheres attached to bike barGroup
    const gripGeo = new THREE.SphereGeometry(0.017, 14, 12);
    const gripMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
    });
    const leftGripMarker = new THREE.Mesh(gripGeo, gripMat);
    const rightGripMarker = new THREE.Mesh(gripGeo, gripMat);

    const maxAniso = isSoftwareGl ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const textures = createProceduralTextures(maxAniso);

    let rafId = 0;
    let renderPending = false;
    let disposed = false;

    const renderFrame = () => {
      renderPending = false;
      if (disposed) return;
      if (orbit.enableDamping) orbit.update();
      renderer.render(scene, camera);
    };

    const requestRender = () => {
      if (disposed || renderPending) return;
      renderPending = true;
      rafId = window.requestAnimationFrame(renderFrame);
    };

    const snapCamera = (preset: keyof typeof CAMERA_PRESETS) => {
      const p = CAMERA_PRESETS[preset];
      camera.position.set(...p.pos);
      orbit.target.set(...p.target);
      orbit.update();
      requestRender();
    };

    orbit.addEventListener('change', requestRender);
    transform.addEventListener('change', requestRender);
    transform.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean(ev.value);
      orbit.enabled = !dragging;
      if (sceneCtxRef.current) {
        sceneCtxRef.current.isDraggingGizmo = dragging;
      }
      if (!dragging) {
        syncAttachedObjectToStateRef.current(true);
      }
      requestRender();
    });
    transform.addEventListener('objectChange', requestRender);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      const ctx = sceneCtxRef.current;
      if (!ctx || !ctx.bike || ctx.isDraggingGizmo || transform.dragging) return;

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const barRoot = ctx.bike.studioHandles?.barGroup;
      if (!barRoot) return;
      const hits = raycaster.intersectObjects(barRoot.children, true);
      for (const hit of hits) {
        let cur: THREE.Object3D | null = hit.object;
        while (cur && cur !== barRoot) {
          const ud = cur.userData;
          if (ud?.studioKind === 'primitive' && typeof ud.primitiveId === 'string') {
            setSelection({ kind: 'primitive', id: ud.primitiveId });
            return;
          }
          if (ud?.studioKind === 'barAssembly') {
            setSelection({ kind: 'barAssembly' });
            return;
          }
          cur = cur.parent;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resizeObs = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, Math.floor(entry.contentRect.width));
      const h = Math.max(1, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObs.observe(container);

    sceneCtxRef.current = {
      scene,
      camera,
      renderer,
      orbit,
      transform,
      textures,
      bike: null,
      leftGripMarker,
      rightGripMarker,
      isDraggingGizmo: false,
      requestRender,
      snapCamera,
    };

    const handleAsyncModelReady = () => {
      const c = sceneCtxRef.current;
      if (!c?.bike) return;
      applySmoothShading(c.bike.root);
      requestRender();
    };
    const cancelCockpitReady = onAnyCockpitModelReady(handleAsyncModelReady);
    const cancelTsunamiReady = onTsunamiGlbReady(handleAsyncModelReady);
    const cancelMtbModelReady = onAnyMtbModelReady(handleAsyncModelReady);

    requestRender();

    return () => {
      disposed = true;
      cancelCockpitReady();
      cancelTsunamiReady();
      cancelMtbModelReady();
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      transform.detach();
      transform.dispose();
      orbit.dispose();
      if (sceneCtxRef.current?.bike) {
        scene.remove(sceneCtxRef.current.bike.root);
        sceneCtxRef.current.bike.dispose();
      }
      gripGeo.dispose();
      gripMat.dispose();
      textures.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      gridHelper.dispose();
      envTarget.dispose();
      renderer.dispose();
      renderer.domElement.width = 0;
      renderer.domElement.height = 0;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneCtxRef.current = null;
    };
  }, []);

  const structuralKey = useMemo(() => {
    const primSig = (activeBar?.primitives ?? [])
      .map((p) => `${p.id}:${p.shape}:${p.materialStyle}:${p.color}`)
      .join('|');
    return [
      bikeConfig.category,
      bikeConfig.frameset,
      bikeConfig.customFrameId ?? '',
      bikeConfig.mtbFrameset,
      bikeConfig.mtbFork,
      bikeConfig.frameColor,
      bikeConfig.accentColor,
      bikeConfig.handlebarColor,
      bikeConfig.stem,
      bikeConfig.stemColor,
      activeBar?.id ?? '',
      activeBar?.baseHandlebarId ?? '',
      activeBar?.finishStyle ?? 'carbon',
      primSig,
    ].join('::');
  }, [bikeConfig, activeBar]);

  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    ctx.transform.detach();
    ctx.leftGripMarker.removeFromParent();
    ctx.rightGripMarker.removeFromParent();

    if (ctx.bike) {
      ctx.scene.remove(ctx.bike.root);
      ctx.bike.dispose();
      ctx.bike = null;
    }

    saveCustomHandlebars(barsListRef.current);
    const cfg = bikeConfigRef.current;
    const barId = activeBarRef.current?.id ?? cfg.customHandlebarId;
    const built = buildTrackBike(
      cfg.category === 'mtb'
        ? { ...cfg, mtbHandlebar: 'custom', customHandlebarId: barId }
        : { ...cfg, handlebar: 'custom', customHandlebarId: barId },
      ctx.textures
    );
    applySmoothShading(built.root);
    ctx.scene.add(built.root);
    ctx.bike = built;

    if (built.studioHandles?.barGroup && activeBarRef.current) {
      const b = activeBarRef.current;
      ctx.leftGripMarker.position.set(-b.gripX, b.gripOffsetY, b.gripOffsetZ);
      ctx.rightGripMarker.position.set(b.gripX, b.gripOffsetY, b.gripOffsetZ);
      built.studioHandles.barGroup.add(ctx.leftGripMarker, ctx.rightGripMarker);
    }

    attachGizmoToSelection(selectionRef.current, built, ctx.transform);
    ctx.requestRender();
  }, [structuralKey, attachGizmoToSelection]);

  // Live-update transforms & cyan IK grip markers without rebuilding geometry
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    const handles = ctx?.bike?.studioHandles;
    if (!ctx || !handles || !activeBar || ctx.isDraggingGizmo) return;

    if (handles.baseBarPivot) {
      const tx = activeBar.barTransform;
      handles.baseBarPivot.position.set(tx.pos[0], tx.pos[1], tx.pos[2]);
      handles.baseBarPivot.rotation.set(
        THREE.MathUtils.degToRad(tx.rot[0]),
        THREE.MathUtils.degToRad(tx.rot[1]),
        THREE.MathUtils.degToRad(tx.rot[2])
      );
      handles.baseBarPivot.scale.set(
        Math.max(0.05, tx.scale[0]),
        Math.max(0.05, tx.scale[1]),
        Math.max(0.05, tx.scale[2])
      );
    }

    for (const prim of activeBar.primitives) {
      const mesh = handles.barPrimitives?.get(prim.id);
      if (!mesh) continue;
      mesh.position.set(prim.transform.pos[0], prim.transform.pos[1], prim.transform.pos[2]);
      mesh.rotation.set(
        THREE.MathUtils.degToRad(prim.transform.rot[0]),
        THREE.MathUtils.degToRad(prim.transform.rot[1]),
        THREE.MathUtils.degToRad(prim.transform.rot[2])
      );
      mesh.scale.set(
        Math.max(0.05, prim.transform.scale[0]),
        Math.max(0.05, prim.transform.scale[1]),
        Math.max(0.05, prim.transform.scale[2])
      );
    }

    ctx.leftGripMarker.position.set(-activeBar.gripX, activeBar.gripOffsetY, activeBar.gripOffsetZ);
    ctx.rightGripMarker.position.set(activeBar.gripX, activeBar.gripOffsetY, activeBar.gripOffsetZ);
    ctx.requestRender();
  }, [activeBar]);

  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    ctx.transform.setMode(gizmoMode);
    ctx.transform.setSpace(gizmoSpace);
    attachGizmoToSelection(selection, ctx.bike, ctx.transform);
    ctx.requestRender();
  }, [selection, gizmoMode, gizmoSpace, attachGizmoToSelection]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) {
        return;
      }
      if (e.code === 'KeyG') {
        e.preventDefault();
        setGizmoMode('translate');
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        setGizmoMode('rotate');
      } else if (e.code === 'KeyS') {
        e.preventDefault();
        setGizmoMode('scale');
      } else if (
        (e.code === 'Delete' || e.code === 'KeyX') &&
        selectionRef.current.kind === 'primitive'
      ) {
        e.preventDefault();
        handleDeletePrimitive(selectionRef.current.id);
      } else if (e.shiftKey && e.code === 'KeyD' && selectionRef.current.kind === 'primitive') {
        e.preventDefault();
        handleDuplicatePrimitive(selectionRef.current.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleDeletePrimitive, handleDuplicatePrimitive]);

  const selectedPrimitive: CustomFramePrimitive | null =
    selection.kind === 'primitive'
      ? activeBar?.primitives.find((p) => p.id === selection.id) ?? null
      : null;

  const inspectorTx: TubeTransform3D =
    selection.kind === 'primitive' && selectedPrimitive
      ? selectedPrimitive.transform
      : activeBar?.barTransform ?? createIdentityTubeTransform();

  const updateInspectorField = (field: 'pos' | 'rot' | 'scale', idx: number, val: number) => {
    if (!Number.isFinite(val)) return;
    if (selection.kind === 'primitive' && selectedPrimitive) {
      updateActiveBar((b) => ({
        ...b,
        primitives: b.primitives.map((p) => {
          if (p.id !== selectedPrimitive.id) return p;
          const nextTx = { ...p.transform };
          nextTx[field] = [...nextTx[field]] as [number, number, number];
          nextTx[field][idx] = field === 'scale' ? Math.max(0.05, val) : val;
          return { ...p, transform: normalizePrimitiveTransform(nextTx) };
        }),
      }));
    } else {
      updateActiveBar((b) => {
        const nextTx = { ...b.barTransform };
        nextTx[field] = [...nextTx[field]] as [number, number, number];
        nextTx[field][idx] = field === 'scale' ? Math.max(0.05, val) : val;
        return { ...b, barTransform: normalizeTubeTransform(nextTx) };
      });
    }
  };

  const resetInspectorTx = () => {
    if (selection.kind === 'primitive' && selectedPrimitive) {
      updateActiveBar((b) => ({
        ...b,
        primitives: b.primitives.map((p) =>
          p.id === selectedPrimitive.id
            ? {
                ...p,
                transform: normalizePrimitiveTransform({
                  pos: [0, 0.02, -0.08],
                  rot: [0, 0, 0],
                  scale: [0.55, 0.55, 0.55],
                }),
              }
            : p
        ),
      }));
    } else {
      updateActiveBar((b) => ({
        ...b,
        barTransform: createIdentityTubeTransform(),
      }));
    }
  };

  const stockBarOptions = isMtb
    ? MTB_HANDLEBARS.filter((h) => h.id !== 'custom')
    : HANDLEBARS.filter((h) => h.id !== 'custom');

  const outlinerPanel = (
    <div className="flex flex-col h-full overflow-y-auto p-3 space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
            Handlebar Projects ({barsList.length})
          </span>
          <button
            type="button"
            onClick={handleCreateNewBar}
            className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer flex items-center gap-0.5"
          >
            <Plus className="w-3 h-3" /> New
          </button>
        </div>

        <div className="flex items-center gap-1 bg-stone-950/80 border border-stone-800 rounded-lg p-1">
          <select
            aria-label="Duplicate stock handlebar"
            value={duplicateStockId}
            onChange={(e) =>
              setDuplicateStockId(
                e.target.value as Exclude<HandlebarId, 'custom'> | Exclude<MtbHandlebarId, 'custom'>
              )
            }
            className="flex-1 min-w-0 bg-stone-900 border border-stone-700 rounded px-1.5 py-1 text-[10px] text-stone-200 focus:outline-none cursor-pointer"
          >
            {stockBarOptions.map((hb) => (
              <option key={hb.id} value={hb.id}>
                {hb.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleDuplicateStock(duplicateStockId)}
            title="Clone stock handlebar to edit shape, finish & hand grips"
            className="px-2 py-1 rounded bg-amber-400/20 hover:bg-amber-400/30 border border-amber-500/50 text-[10px] font-semibold text-amber-300 cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1"
          >
            <Copy className="w-3 h-3" /> Clone
          </button>
        </div>

        <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
          {barsList.map((b) => {
            const active = b.id === activeBar?.id;
            return (
              <div
                key={b.id}
                onClick={() => {
                  setSelectedBarId(b.id);
                  activateCustomBarConfig(b.id);
                }}
                className={`px-2 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-stone-800 border-amber-400 text-stone-100'
                    : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                }`}
              >
                <span className="truncate font-medium flex-1">{b.name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Duplicate ${b.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDuplicateCustomBar(b);
                    }}
                    className="text-stone-400 hover:text-amber-300 cursor-pointer p-0.5"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  {barsList.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Delete ${b.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteBar(b.id);
                      }}
                      className="text-stone-500 hover:text-red-400 cursor-pointer p-0.5"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Hierarchy Nodes */}
      <div className="space-y-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
          Cockpit Assembly
        </div>
        <button
          type="button"
          onClick={() => {
            setSelection({ kind: 'barAssembly' });
            setMobilePane('viewport');
          }}
          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
            selection.kind === 'barAssembly'
              ? 'bg-amber-400 text-stone-950 font-semibold'
              : 'bg-stone-950/60 text-stone-300 hover:bg-stone-800 border border-stone-800/80'
          }`}
        >
          <span>Base Handlebar Tube</span>
          <span className="text-[10px] opacity-75">BAR</span>
        </button>
      </div>

      {/* Added 3D Handlebar Extensions / Aero Parts */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
          Added Bar Extensions ({activeBar?.primitives.length ?? 0})
        </div>
        {(activeBar?.primitives ?? []).length === 0 ? (
          <p className="text-[11px] text-stone-500 bg-stone-950/60 border border-stone-800/70 rounded-lg p-2.5 leading-snug">
            Add 3D cubes, cylinders, aero wings, or horns from the top bar to sculpt custom aero extensions or risers.
          </p>
        ) : (
          <div className="space-y-1">
            {(activeBar?.primitives ?? []).map((prim) => {
              const isSelected = selection.kind === 'primitive' && selection.id === prim.id;
              return (
                <div
                  key={prim.id}
                  onClick={() => {
                    setSelection({ kind: 'primitive', id: prim.id });
                    setMobilePane('viewport');
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-amber-400 text-stone-950 font-semibold'
                      : 'bg-stone-950/70 text-stone-200 hover:bg-stone-800 border border-stone-800'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {renderShapeIcon(prim.shape)}
                    <span className="truncate">{prim.name}</span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${prim.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeletePrimitive(prim.id);
                    }}
                    className={`p-0.5 rounded cursor-pointer ${
                      isSelected
                        ? 'hover:bg-stone-950/20 text-stone-950'
                        : 'text-stone-500 hover:text-red-400'
                    }`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const inspectorPanel = (
    <div className="flex flex-col h-full overflow-y-auto p-2.5 space-y-2.5">
      <div className="bg-stone-950/80 border border-stone-800 rounded-lg p-2 space-y-1.5">
        <label className="block">
          <span className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
            Handlebar Name
          </span>
          <input
            type="text"
            maxLength={32}
            value={activeBar?.name ?? ''}
            onChange={(e) => updateActiveBar((b) => ({ ...b, name: e.target.value }))}
            className="mt-1 w-full bg-stone-900 border border-stone-700 rounded-md px-2 py-1 text-xs text-white focus:outline-none focus:border-amber-400"
          />
        </label>

        <label className="block">
          <span className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
            Finish Material
          </span>
          <select
            value={activeBar?.finishStyle ?? 'carbon'}
            onChange={(e) =>
              updateActiveBar((b) => ({
                ...b,
                finishStyle: e.target.value as HandlebarFinishStyle,
              }))
            }
            className="mt-1 w-full bg-stone-900 border border-stone-700 rounded-md px-2 py-1 text-xs text-stone-100 focus:outline-none focus:border-amber-400 cursor-pointer"
          >
            {HANDLEBAR_FINISH_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Active Transform Inspector */}
      <div className="bg-stone-950/80 border border-stone-800 rounded-lg p-2.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-amber-400">
              {selection.kind === 'primitive' && selectedPrimitive
                ? selectedPrimitive.name
                : 'Base Handlebar'}
            </div>
            <div className="text-[10px] text-stone-400">
              {selection.kind === 'primitive' ? '3D Extension Part' : 'Stem Clamp Pivot'}
            </div>
          </div>
          <button
            type="button"
            onClick={resetInspectorTx}
            className="text-[10px] text-stone-400 hover:text-stone-200 flex items-center gap-0.5 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        </div>

        {/* Position XYZ */}
        <div className="space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
            Position (m)
          </div>
          {(['X Width', 'Y Height', 'Z Reach'] as const).map((axisLabel, idx) => (
            <div key={axisLabel} className="grid grid-cols-[54px_1fr_68px] items-center gap-1.5">
              <span className="text-[10px] font-semibold text-stone-300">{axisLabel}</span>
              <input
                type="range"
                min={-0.6}
                max={0.6}
                step={0.001}
                value={inspectorTx.pos[idx]}
                onChange={(e) => updateInspectorField('pos', idx, parseFloat(e.target.value))}
                className="w-full accent-amber-400 cursor-pointer"
              />
              <PrecisionNumberInput
                ariaLabel={`Position ${axisLabel}`}
                step={0.001}
                min={-0.6}
                max={0.6}
                value={inspectorTx.pos[idx]}
                onChange={(v) => updateInspectorField('pos', idx, v)}
                className="w-full bg-stone-900 border border-stone-700 rounded px-1 py-0.5 text-[10px] font-mono-num text-white text-right"
              />
            </div>
          ))}
        </div>

        {/* Rotation XYZ */}
        <div className="space-y-1 pt-1 border-t border-stone-800/80">
          <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
            Rotation (°)
          </div>
          {(['X Pitch', 'Y Yaw', 'Z Roll'] as const).map((axisLabel, idx) => (
            <div key={axisLabel} className="grid grid-cols-[54px_1fr_68px] items-center gap-1.5">
              <span className="text-[10px] font-semibold text-stone-300">{axisLabel}</span>
              <input
                type="range"
                min={selection.kind === 'primitive' ? -180 : -90}
                max={selection.kind === 'primitive' ? 180 : 90}
                step={0.001}
                value={inspectorTx.rot[idx]}
                onChange={(e) => updateInspectorField('rot', idx, parseFloat(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer"
              />
              <PrecisionNumberInput
                ariaLabel={`Rotation ${axisLabel}`}
                step={0.001}
                min={selection.kind === 'primitive' ? -180 : -90}
                max={selection.kind === 'primitive' ? 180 : 90}
                value={inspectorTx.rot[idx]}
                onChange={(v) => updateInspectorField('rot', idx, v)}
                className="w-full bg-stone-900 border border-stone-700 rounded px-1 py-0.5 text-[10px] font-mono-num text-white text-right"
              />
            </div>
          ))}
        </div>

        {/* Scale XYZ */}
        <div className="space-y-1 pt-1 border-t border-stone-800/80">
          <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
            Scale
          </div>
          {(['Width X', 'Height Y', 'Depth Z'] as const).map((axisLabel, idx) => (
            <div key={axisLabel} className="grid grid-cols-[54px_1fr_68px] items-center gap-1.5">
              <span className="text-[10px] font-semibold text-stone-300">{axisLabel}</span>
              <input
                type="range"
                min={0.05}
                max={selection.kind === 'primitive' ? 6.0 : 2.5}
                step={0.001}
                value={inspectorTx.scale[idx]}
                onChange={(e) => updateInspectorField('scale', idx, parseFloat(e.target.value))}
                className="w-full accent-emerald-400 cursor-pointer"
              />
              <PrecisionNumberInput
                ariaLabel={`Scale ${axisLabel}`}
                min={0.05}
                max={selection.kind === 'primitive' ? 6.0 : 2.5}
                step={0.001}
                value={inspectorTx.scale[idx]}
                onChange={(v) => updateInspectorField('scale', idx, Math.max(0.05, v))}
                className="w-full bg-stone-900 border border-stone-700 rounded px-1 py-0.5 text-[10px] font-mono-num text-white text-right"
              />
            </div>
          ))}
        </div>

        {/* Primitive material + duplicate controls */}
        {selection.kind === 'primitive' && selectedPrimitive && (
          <div className="pt-2 border-t border-stone-800 space-y-2">
            <label className="block">
              <span className="text-[10px] text-stone-400">Part Name</span>
              <input
                type="text"
                maxLength={24}
                value={selectedPrimitive.name}
                onChange={(e) =>
                  updateActiveBar((b) => ({
                    ...b,
                    primitives: b.primitives.map((p) =>
                      p.id === selectedPrimitive.id ? { ...p, name: e.target.value } : p
                    ),
                  }))
                }
                className="mt-0.5 w-full bg-stone-900 border border-stone-700 rounded px-2 py-1 text-xs text-white"
              />
            </label>

            <div className="space-y-1">
              <span className="text-[10px] text-stone-400">Finish Style</span>
              <div className="grid grid-cols-3 gap-1">
                {PRIMITIVE_MATERIAL_OPTIONS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() =>
                      updateActiveBar((b) => ({
                        ...b,
                        primitives: b.primitives.map((p) =>
                          p.id === selectedPrimitive.id ? { ...p, materialStyle: m.value as PrimitiveMaterialStyle } : p
                        ),
                      }))
                    }
                    className={`px-1.5 py-1 rounded text-[10px] font-medium border cursor-pointer ${
                      selectedPrimitive.materialStyle === m.value
                        ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                        : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-600'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {selectedPrimitive.materialStyle === 'custom' && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {PRIMITIVE_COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Color ${hex}`}
                    onClick={() =>
                      updateActiveBar((b) => ({
                        ...b,
                        primitives: b.primitives.map((p) =>
                          p.id === selectedPrimitive.id ? { ...p, color: hex } : p
                        ),
                      }))
                    }
                    className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                      selectedPrimitive.color === hex ? 'border-white scale-110' : 'border-stone-700'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            )}

            <div className="flex gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => handleDuplicatePrimitive(selectedPrimitive.id)}
                className="flex-1 px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[11px] font-semibold text-stone-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" /> Duplicate
              </button>
              <button
                type="button"
                onClick={() => handleDeletePrimitive(selectedPrimitive.id)}
                className="flex-1 px-2 py-1 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-[11px] font-semibold text-red-300 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Delete
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Rider Hand Grip Targets (Cyan Spheres) */}
      <div className="bg-stone-950/80 border border-sky-500/30 rounded-lg p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-sky-300">Rider Hand Grips (IK)</div>
            <div className="text-[10px] text-stone-400">Cyan dots show exact hand placement</div>
          </div>
        </div>

        {activeBar && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-[62px_1fr_54px] items-center gap-1.5">
              <span className="text-[10px] font-semibold text-stone-300">Half Width</span>
              <input
                type="range"
                min={0.08}
                max={0.44}
                step={0.001}
                value={activeBar.gripX}
                onChange={(e) =>
                  updateActiveBar((b) => ({ ...b, gripX: parseFloat(e.target.value) || 0.2 }))
                }
                className="w-full accent-sky-400 cursor-pointer"
              />
              <span className="text-[10px] font-mono-num text-sky-300 text-right">
                {activeBar.gripX.toFixed(3)}m
              </span>
            </div>

            <div className="grid grid-cols-[62px_1fr_54px] items-center gap-1.5">
              <span className="text-[10px] font-semibold text-stone-300">Grip Drop</span>
              <input
                type="range"
                min={-0.22}
                max={0.22}
                step={0.001}
                value={activeBar.gripOffsetY}
                onChange={(e) =>
                  updateActiveBar((b) => ({
                    ...b,
                    gripOffsetY: parseFloat(e.target.value) || 0,
                  }))
                }
                className="w-full accent-sky-400 cursor-pointer"
              />
              <span className="text-[10px] font-mono-num text-stone-300 text-right">
                {activeBar.gripOffsetY.toFixed(3)}m
              </span>
            </div>

            <div className="grid grid-cols-[62px_1fr_54px] items-center gap-1.5">
              <span className="text-[10px] font-semibold text-stone-300">Grip Reach</span>
              <input
                type="range"
                min={-0.36}
                max={0.22}
                step={0.001}
                value={activeBar.gripOffsetZ}
                onChange={(e) =>
                  updateActiveBar((b) => ({
                    ...b,
                    gripOffsetZ: parseFloat(e.target.value) || 0,
                  }))
                }
                className="w-full accent-sky-400 cursor-pointer"
              />
              <span className="text-[10px] font-mono-num text-stone-300 text-right">
                {activeBar.gripOffsetZ.toFixed(3)}m
              </span>
            </div>

            <div className="grid grid-cols-[62px_1fr_54px] items-center gap-1.5">
              <span className="text-[10px] font-semibold text-stone-300">Torso Tuck</span>
              <input
                type="range"
                min={-0.22}
                max={0.3}
                step={0.001}
                value={activeBar.pitchBias}
                onChange={(e) =>
                  updateActiveBar((b) => ({
                    ...b,
                    pitchBias: parseFloat(e.target.value) || 0,
                  }))
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
              <span className="text-[10px] font-mono-num text-stone-300 text-right">
                {activeBar.pitchBias.toFixed(3)}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      data-testid="handlebar-builder-studio"
      className="fixed inset-0 z-40 bg-stone-950/95 flex flex-col text-stone-100 select-none"
    >
      {/* Top Bar */}
      <div className="shrink-0 border-b border-stone-800 bg-stone-900/95 px-2.5 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="font-display text-sm sm:text-base font-bold text-amber-400 tracking-wide">
            3D HANDLEBAR MAKER
          </div>
          <span className="hidden 2xl:inline text-[11px] text-stone-400">
            Drag Gizmo or Sculpt Cockpit
          </span>
        </div>

        {/* Transform Mode + Add 3D Part Bar */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center bg-stone-950 border border-stone-800 rounded-lg p-0.5">
            {(
              [
                { mode: 'translate' as GizmoMode, label: 'Move', Icon: Move },
                { mode: 'rotate' as GizmoMode, label: 'Rotate', Icon: RotateCw },
                { mode: 'scale' as GizmoMode, label: 'Scale', Icon: Expand },
              ] as const
            ).map(({ mode, label, Icon }) => (
              <button
                key={mode}
                type="button"
                onClick={() => setGizmoMode(mode)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                  gizmoMode === mode
                    ? 'bg-amber-400 text-stone-950'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setGizmoSpace((s) => (s === 'local' ? 'world' : 'local'))}
            className="px-2 py-1 rounded-lg bg-stone-950 border border-stone-800 text-[11px] font-semibold text-stone-300 hover:text-white cursor-pointer"
          >
            Space: <span className="text-amber-400 uppercase">{gizmoSpace}</span>
          </button>

          <div className="flex items-center gap-1 bg-stone-950 border border-stone-800 rounded-lg p-0.5 overflow-x-auto max-w-full">
            <span className="text-[10px] font-bold uppercase text-stone-500 px-1.5 hidden lg:inline">
              Add 3D:
            </span>
            {PRIMITIVE_SHAPE_OPTIONS.map((opt) => (
              <button
                key={opt.shape}
                type="button"
                onClick={() => handleAddPrimitive(opt.shape)}
                className="px-2 py-1 rounded-md text-[11px] font-medium text-stone-200 hover:bg-amber-400 hover:text-stone-950 flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                title={`Add ${opt.label} to Handlebar`}
              >
                {renderShapeIcon(opt.shape)}
                <span className="hidden xl:inline">+{opt.short}</span>
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (activeBar) {
              activateCustomBarConfig(activeBar.id);
              saveCustomHandlebars(barsListRef.current);
            }
            onClose();
          }}
          className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-bold cursor-pointer flex items-center gap-1.5 shrink-0"
        >
          Done &amp; Apply
        </button>
      </div>

      {/* Mobile Pane Switcher */}
      <div className="flex lg:hidden border-b border-stone-800 bg-stone-900 text-xs font-semibold">
        {(
          [
            { id: 'viewport', label: '3D Viewport' },
            { id: 'outliner', label: 'Bars & Parts' },
            { id: 'inspector', label: 'Transforms & Grips' },
          ] as const
        ).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setMobilePane(p.id)}
            className={`flex-1 py-2 text-center border-b-2 cursor-pointer ${
              mobilePane === p.id
                ? 'border-amber-400 text-amber-400 bg-stone-950/50'
                : 'border-transparent text-stone-400'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Main 3-Pane Studio */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <aside
          className={`${
            mobilePane === 'outliner' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-64 xl:w-72 shrink-0 flex-col border-r border-stone-800 bg-stone-900/90`}
        >
          {outlinerPanel}
        </aside>

        <div
          className={`${
            mobilePane === 'viewport' ? 'flex' : 'hidden'
          } lg:flex flex-1 min-w-0 relative bg-[#111216]`}
        >
          <div ref={viewportRef} className="w-full h-full" />

          <div className="absolute top-2.5 left-2.5 flex items-center gap-1 pointer-events-auto">
            {(
              [
                { id: 'cockpit', label: 'Cockpit' },
                { id: 'front', label: 'Front' },
                { id: 'side', label: 'Side' },
                { id: 'top', label: 'Top' },
              ] as const
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => sceneCtxRef.current?.snapCamera(cam.id)}
                className="px-2 py-1 rounded bg-stone-900/85 hover:bg-stone-800 border border-stone-700/80 text-[10px] font-semibold text-stone-200 cursor-pointer"
              >
                {cam.label}
              </button>
            ))}
          </div>

          <div className="hidden sm:flex absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-md bg-stone-950/80 border border-stone-800 text-[10px] text-stone-400 gap-2 pointer-events-none">
            <span>G: Move</span>
            <span>·</span>
            <span>R: Rotate</span>
            <span>·</span>
            <span>S: Scale</span>
            <span>·</span>
            <span>Cyan Dots: Hand IK Targets</span>
          </div>
        </div>

        <aside
          className={`${
            mobilePane === 'inspector' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-72 xl:w-80 shrink-0 flex-col border-l border-stone-800 bg-stone-900/90`}
        >
          {inspectorPanel}
        </aside>
      </div>
    </div>
  );
};
