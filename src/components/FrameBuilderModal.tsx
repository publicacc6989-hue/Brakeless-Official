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
  User,
  X,
} from 'lucide-react';
import { buildTrackBike, BuiltTrackBike } from '../game/bikeBuilder';
import { buildRiderRig, RiderRig } from '../game/riderRig';
import { applySmoothShading } from '../game/smoothShading';
import { onTsunamiGlbReady } from '../game/tsunamiGlb';
import { onJayJoGlbReady } from '../game/jayjoCharacterGlb';
import { onAnyCockpitModelReady } from '../game/cockpitModels';
import { onAnyMtbModelReady } from '../game/mtbModels';
import {
  CustomFrameDesign,
  CustomFramePrimitive,
  FRAME_TUBE_LABELS,
  FrameTubeKey,
  PRIMITIVE_COLOR_SWATCHES,
  PRIMITIVE_MATERIAL_OPTIONS,
  PRIMITIVE_PARENT_OPTIONS,
  PRIMITIVE_SHAPE_OPTIONS,
  PrimitiveMaterialStyle,
  PrimitiveParentPart,
  PrimitiveShape,
  TubeTransform3D,
  createCustomPrimitive,
  createDefaultCustomFrame,
  createIdentityTubeTransform,
  duplicateCustomFrameDesign,
  duplicateCustomPrimitive,
  duplicateStockFrameset,
  normalizePrimitiveTransform,
  normalizeTubeTransform,
  saveCustomFrames,
} from '../game/customFrames';
import { createProceduralTextures, ProceduralTextures } from '../game/textures';
import { BikeConfig, CableEndKey, DEFAULT_FITMENT, FRAMESETS, FitmentConfig, FramesetId } from '../game/types';
import { PrecisionNumberInput } from './PrecisionNumberInput';

type GizmoMode = 'translate' | 'rotate' | 'scale';
type GizmoSpace = 'local' | 'world';
type MobileStudioPane = 'viewport' | 'outliner' | 'inspector';

export type StudioSelection =
  | {
      kind: 'part';
      part:
        | 'frame'
        | 'frontWheel'
        | 'rearWheel'
        | 'crankset'
        | 'saddle'
        | 'seatpostBase'
        | 'stem'
        | 'fork'
        | 'handlebar'
        | 'leftBrakeLever'
        | 'rightBrakeLever'
        | 'shifter';
    }
  | { kind: 'cableEnd'; key: CableEndKey }
  | { kind: 'tube'; key: FrameTubeKey }
  | { kind: 'primitive'; id: string };

const CABLE_END_META: Record<CableEndKey, { label: string; subtitle: string; badge: string }> = {
  frontCableStart: {
    label: 'Front Brake Lever Out',
    subtitle: 'Left brake lever ferrule (moves with left brake lever)',
    badge: 'START',
  },
  frontCableEnd: {
    label: 'Front Caliper Banjo',
    subtitle: 'Front fork disc caliper port (moves with fork)',
    badge: 'END',
  },
  rearBrakeHeadStart: {
    label: 'Rear Brake Lever Out',
    subtitle: 'Right brake lever ferrule (moves with right brake lever)',
    badge: 'START',
  },
  rearBrakeHeadEnd: {
    label: 'Rear Brake Frame Port',
    subtitle: 'Downtube left entry port (moves with frame)',
    badge: 'PORT',
  },
  rearBrakeTailStart: {
    label: 'Rear Brake Stay Exit',
    subtitle: 'Left chainstay exit port (moves with frame)',
    badge: 'EXIT',
  },
  rearBrakeTailEnd: {
    label: 'Rear Caliper Banjo',
    subtitle: 'Rear brake disc caliper hose port',
    badge: 'END',
  },
  shiftHeadStart: {
    label: 'XT Shifter Barrel Out',
    subtitle: 'Right XT shifter cable port (moves with shifter)',
    badge: 'START',
  },
  shiftHeadEnd: {
    label: 'Shift Cable Frame Port',
    subtitle: 'Downtube right entry port (moves with frame)',
    badge: 'PORT',
  },
  shiftTailStart: {
    label: 'Shift Stay Exit',
    subtitle: 'Drive-side chainstay exit port (moves with frame)',
    badge: 'EXIT',
  },
  shiftTailEnd: {
    label: 'XT Derailleur Stop',
    subtitle: 'Shimano XT rear derailleur housing stop',
    badge: 'END',
  },
};

const CABLE_END_KEYS = Object.keys(CABLE_END_META) as CableEndKey[];

function isUnclampedFitmentKey(key: keyof FitmentConfig): boolean {
  return (
    key.startsWith('fork') ||
    key.startsWith('handlebar') ||
    key.startsWith('leftBrakeLever') ||
    key.startsWith('rightBrakeLever') ||
    key.startsWith('shifter') ||
    key.startsWith('frontCable') ||
    key.startsWith('rearBrake') ||
    key.startsWith('shiftHead') ||
    key.startsWith('shiftTail')
  );
}

interface FrameBuilderModalProps {
  bikeConfig: BikeConfig;
  customFrames: CustomFrameDesign[];
  activeCustomFrameId: string | null;
  initialPart?: 'frame' | 'stem';
  onSaveFrames: (next: CustomFrameDesign[]) => void;
  onSelectCustomFrame: (frameId: string) => void;
  onUpdateBikeConfig: (next: BikeConfig) => void;
  onClose: () => void;
}

const CAMERA_PRESETS = {
  studio: { pos: [-1.45, 0.92, 1.45] as [number, number, number], target: [0, 0.56, -0.06] as [number, number, number] },
  side: { pos: [-2.15, 0.62, -0.06] as [number, number, number], target: [0, 0.56, -0.06] as [number, number, number] },
  front: { pos: [0, 0.68, -2.15] as [number, number, number], target: [0, 0.54, -0.06] as [number, number, number] },
  top: { pos: [-0.01, 2.35, -0.06] as [number, number, number], target: [0, 0.45, -0.06] as [number, number, number] },
};

const RIDER_CAMERA_PRESETS = {
  studio: { pos: [-1.95, 1.18, 1.95] as [number, number, number], target: [0, 0.82, -0.06] as [number, number, number] },
  side: { pos: [-2.85, 0.92, -0.06] as [number, number, number], target: [0, 0.84, -0.06] as [number, number, number] },
  front: { pos: [0, 0.98, -2.85] as [number, number, number], target: [0, 0.82, -0.06] as [number, number, number] },
  top: { pos: [-0.01, 2.75, -0.06] as [number, number, number], target: [0, 0.55, -0.06] as [number, number, number] },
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

export const FrameBuilderModal: React.FC<FrameBuilderModalProps> = ({
  bikeConfig,
  customFrames,
  activeCustomFrameId,
  initialPart = 'frame',
  onSaveFrames,
  onSelectCustomFrame,
  onUpdateBikeConfig,
  onClose,
}) => {
  const [framesList, setFramesList] = useState<CustomFrameDesign[]>(() => {
    if (customFrames.length > 0) return customFrames;
    const seed = createDefaultCustomFrame();
    saveCustomFrames([seed]);
    return [seed];
  });
  const [selectedFrameId, setSelectedFrameId] = useState<string>(() =>
    activeCustomFrameId && framesList.some((f) => f.id === activeCustomFrameId)
      ? activeCustomFrameId
      : framesList[0]?.id ?? ''
  );

  const activeFrame = useMemo(
    () => framesList.find((f) => f.id === selectedFrameId) ?? framesList[0],
    [framesList, selectedFrameId]
  );

  const [selection, setSelection] = useState<StudioSelection>({
    kind: 'part',
    part: initialPart === 'stem' ? 'frame' : initialPart,
  });
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [gizmoSpace, setGizmoSpace] = useState<GizmoSpace>('local');
  const [addParentPart, setAddParentPart] = useState<PrimitiveParentPart>('frame');
  const [mobilePane, setMobilePane] = useState<MobileStudioPane>('viewport');
  const [showRider, setShowRider] = useState<boolean>(false);
  const riderManualToggleRef = useRef<boolean>(false);
  const showRiderRef = useRef<boolean>(showRider);
  showRiderRef.current = showRider;
  const [duplicateStockId, setDuplicateStockId] = useState<Exclude<FramesetId, 'custom'>>(() =>
    bikeConfig.frameset !== 'custom' ? bikeConfig.frameset : 'tsunami-snm100'
  );

  // Keep all callback and state refs synced so Three.js mounts ONCE and never resets mid-drag
  const bikeConfigRef = useRef(bikeConfig);
  bikeConfigRef.current = bikeConfig;
  const activeFrameRef = useRef(activeFrame);
  activeFrameRef.current = activeFrame;
  const framesListRef = useRef(framesList);
  framesListRef.current = framesList;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const onSaveFramesRef = useRef(onSaveFrames);
  onSaveFramesRef.current = onSaveFrames;
  const onSelectCustomFrameRef = useRef(onSelectCustomFrame);
  onSelectCustomFrameRef.current = onSelectCustomFrame;
  const onUpdateBikeConfigRef = useRef(onUpdateBikeConfig);
  onUpdateBikeConfigRef.current = onUpdateBikeConfig;

  // Ensure bikeConfig.customFrameId is linked to activeFrame without triggering extra loops
  useEffect(() => {
    if (
      activeFrame &&
      bikeConfigRef.current.frameset === 'custom' &&
      bikeConfigRef.current.customFrameId !== activeFrame.id
    ) {
      onUpdateBikeConfigRef.current({
        ...bikeConfigRef.current,
        customFrameId: activeFrame.id,
      });
    }
  }, [activeFrame]);

  const commitFrames = useCallback((next: CustomFrameDesign[]) => {
    const saved = saveCustomFrames(next);
    setFramesList(saved);
    framesListRef.current = saved;
    onSaveFramesRef.current(saved);
    return saved;
  }, []);

  const updateActiveFrame = useCallback(
    (updater: (draft: CustomFrameDesign) => CustomFrameDesign, activateCustomFrameset = false) => {
      const currentActive = activeFrameRef.current;
      if (!currentActive) return;
      const updated = framesListRef.current.map((f) =>
        f.id === currentActive.id ? updater({ ...f, updatedAt: Date.now() }) : f
      );
      commitFrames(updated);
      if (
        activateCustomFrameset &&
        bikeConfigRef.current.category === 'fixie' &&
        (bikeConfigRef.current.frameset !== 'custom' ||
          bikeConfigRef.current.customFrameId !== currentActive.id)
      ) {
        onUpdateBikeConfigRef.current({
          ...bikeConfigRef.current,
          frameset: 'custom',
          customFrameId: currentActive.id,
        });
      }
    },
    [commitFrames]
  );

  const handleCreateNewFrame = () => {
    const newFrame = createDefaultCustomFrame(`Custom Proto ${framesList.length + 1}`);
    const updated = commitFrames([newFrame, ...framesList]);
    const targetId = updated[0]?.id ?? newFrame.id;
    setSelectedFrameId(targetId);
    onSelectCustomFrameRef.current(targetId);
    setSelection({ kind: 'part', part: 'frame' });
  };

  const handleDuplicateStockFrame = (baseId: Exclude<FramesetId, 'custom'>) => {
    const cloned = duplicateStockFrameset(baseId);
    const updated = commitFrames([cloned, ...framesList]);
    const targetId = updated[0]?.id ?? cloned.id;
    setSelectedFrameId(targetId);
    onUpdateBikeConfigRef.current({
      ...bikeConfigRef.current,
      category: 'fixie',
      frameset: 'custom',
      customFrameId: targetId,
    });
    setSelection({ kind: 'part', part: 'frame' });
  };

  const handleDuplicateCustomFrame = (source: CustomFrameDesign) => {
    const cloned = duplicateCustomFrameDesign(source);
    const updated = commitFrames([cloned, ...framesList]);
    const targetId = updated[0]?.id ?? cloned.id;
    setSelectedFrameId(targetId);
    onUpdateBikeConfigRef.current({
      ...bikeConfigRef.current,
      category: 'fixie',
      frameset: 'custom',
      customFrameId: targetId,
    });
    setSelection({ kind: 'part', part: 'frame' });
  };

  const handleDeleteFrame = (id: string) => {
    if (framesList.length <= 1) return;
    const updated = commitFrames(framesList.filter((f) => f.id !== id));
    if (selectedFrameId === id && updated[0]) {
      setSelectedFrameId(updated[0].id);
      onSelectCustomFrameRef.current(updated[0].id);
    }
  };

  const handleAddPrimitive = useCallback(
    (shape: PrimitiveShape) => {
      const current = activeFrameRef.current;
      if (!current) return;
      const prim = createCustomPrimitive(shape, addParentPart, current.primitives.length);
      updateActiveFrame((f) => ({
        ...f,
        primitives: [...f.primitives, prim],
      }));
      if (bikeConfigRef.current.customFrameId !== current.id) {
        onUpdateBikeConfigRef.current({
          ...bikeConfigRef.current,
          customFrameId: current.id,
        });
      }
      setSelection({ kind: 'primitive', id: prim.id });
      setGizmoMode('translate');
      setMobilePane('viewport');
    },
    [addParentPart, updateActiveFrame]
  );

  const handleDeletePrimitive = useCallback(
    (primId: string) => {
      updateActiveFrame((f) => ({
        ...f,
        primitives: f.primitives.filter((p) => p.id !== primId),
      }));
      if (selectionRef.current.kind === 'primitive' && selectionRef.current.id === primId) {
        setSelection({ kind: 'part', part: 'frame' });
      }
    },
    [updateActiveFrame]
  );

  const handleDuplicatePrimitive = useCallback(
    (primId: string) => {
      const current = activeFrameRef.current;
      const target = current?.primitives.find((p) => p.id === primId);
      if (!target) return;
      const copy = duplicateCustomPrimitive(target);
      updateActiveFrame((f) => ({
        ...f,
        primitives: [...f.primitives, copy],
      }));
      setSelection({ kind: 'primitive', id: copy.id });
    },
    [updateActiveFrame]
  );

  // ---------------------------------------------------------------------------
  // Three.js Blender-Style 3D Studio Scene + OrbitControls + TransformControls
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
    rider: RiderRig | null;
    frameGizmoProxy: THREE.Group;
    isDraggingGizmo: boolean;
    requestRender: () => void;
    snapCamera: (preset: keyof typeof CAMERA_PRESETS) => void;
  } | null>(null);

  const syncStudioRiderPose = useCallback(
    (bike: BuiltTrackBike | null, rider: RiderRig | null, visible: boolean, isMtb: boolean) => {
      if (!bike || !rider) return;
      rider.root.visible = visible;
      if (!visible) return;
      rider.updatePose({
        leftPedal: bike.leftPedalLocalPos,
        rightPedal: bike.rightPedalLocalPos,
        leftGrip: bike.leftGripLocalPos,
        rightGrip: bike.rightGripLocalPos,
        saddlePos: bike.saddleTopLocalPos,
        tuckAmount: 0,
        sprintAmount: 0,
        skidAmount: 0,
        leanAngle: 0,
        isMtb,
      });
    },
    []
  );

  const attachGizmoToSelection = useCallback(
    (
      sel: StudioSelection,
      bike: BuiltTrackBike | null,
      transform: TransformControls,
      frameGizmoProxy: THREE.Group
    ) => {
      const handles = bike?.studioHandles;
      if (!handles) {
        transform.detach();
        return;
      }
      if (sel.kind === 'cableEnd') {
        const ce = handles.cableEnds?.[sel.key];
        if (ce) {
          transform.attach(ce.group);
          return;
        }
      } else if (sel.kind === 'primitive') {
        const mesh = handles.primitives.get(sel.id);
        if (mesh) {
          transform.attach(mesh);
          return;
        }
      } else if (sel.kind === 'tube') {
        const tube = handles.tubes[sel.key];
        if (tube) {
          transform.attach(tube.group);
          return;
        }
      } else if (sel.kind === 'part') {
        if (sel.part === 'frontWheel') {
          transform.attach(handles.frontWheelGroup);
          return;
        }
        if (sel.part === 'rearWheel') {
          transform.attach(handles.rearWheelGroup);
          return;
        }
        if (sel.part === 'crankset') {
          transform.attach(handles.crankGroup);
          return;
        }
        if (sel.part === 'saddle' && handles.saddleGroup) {
          transform.attach(handles.saddleGroup);
          return;
        }
        if (sel.part === 'seatpostBase' && handles.seatpostBaseGroup) {
          transform.attach(handles.seatpostBaseGroup);
          return;
        }
        if (sel.part === 'stem') {
          transform.detach();
          return;
        }
        if (sel.part === 'fork' && handles.forkGroup) {
          transform.attach(handles.forkGroup);
          return;
        }
        if (sel.part === 'handlebar' && handles.handlebarGroup) {
          transform.attach(handles.handlebarGroup);
          return;
        }
        if (sel.part === 'leftBrakeLever' && handles.leftBrakeLeverGroup) {
          transform.attach(handles.leftBrakeLeverGroup);
          return;
        }
        if (sel.part === 'rightBrakeLever' && handles.rightBrakeLeverGroup) {
          transform.attach(handles.rightBrakeLeverGroup);
          return;
        }
        if (sel.part === 'shifter' && handles.shifterGroup) {
          transform.attach(handles.shifterGroup);
          return;
        }
        frameGizmoProxy.position.set(
          handles.frameGroup.position.x,
          handles.frameGroup.position.y + 0.56,
          handles.frameGroup.position.z - 0.1
        );
        frameGizmoProxy.rotation.copy(handles.frameGroup.rotation);
        frameGizmoProxy.scale.copy(handles.frameGroup.scale);
        transform.attach(frameGizmoProxy);
        return;
      }
      transform.detach();
    },
    []
  );

  // Sync gizmo object transform back into React/localStorage cleanly using stable refs
  const syncAttachedObjectToState = useCallback(
    (isFinalCommit: boolean) => {
      const ctx = sceneCtxRef.current;
      const handles = ctx?.bike?.studioHandles;
      const obj = ctx?.transform.object;
      if (!ctx || !handles || !obj) return;

      const safeFin = (n: number, fb = 0) => (Number.isFinite(n) ? n : fb);
      const safeScale = (n: number) => Math.max(0.05, Number.isFinite(n) ? n : 1);
      const sel = selectionRef.current;

      if (sel.kind === 'primitive') {
        obj.scale.set(safeScale(obj.scale.x), safeScale(obj.scale.y), safeScale(obj.scale.z));
        const nextTx: TubeTransform3D = normalizePrimitiveTransform({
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
        });
        if (isFinalCommit) {
          updateActiveFrame((f) => ({
            ...f,
            primitives: f.primitives.map((p) => (p.id === sel.id ? { ...p, transform: nextTx } : p)),
          }));
        }
        return;
      }

      if (sel.kind === 'tube') {
        const tube = handles.tubes[sel.key];
        if (!tube) return;
        obj.scale.set(safeScale(obj.scale.x), safeScale(obj.scale.y), safeScale(obj.scale.z));
        const nextTx: TubeTransform3D = normalizeTubeTransform({
          pos: [
            Number(safeFin(obj.position.x - tube.center.x).toFixed(3)),
            Number(safeFin(obj.position.y - tube.center.y).toFixed(3)),
            Number(safeFin(obj.position.z - tube.center.z).toFixed(3)),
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
        });
        if (isFinalCommit) {
          updateActiveFrame(
            (f) => ({
              ...f,
              tubes: { ...f.tubes, [sel.key]: nextTx },
            }),
            true
          );
        }
        return;
      }

      if (sel.kind === 'cableEnd' && isFinalCommit) {
        const ce = handles.cableEnds?.[sel.key];
        if (!ce) return;
        const cfg = bikeConfigRef.current;
        const xKey = `${sel.key}X` as keyof FitmentConfig;
        const yKey = `${sel.key}Y` as keyof FitmentConfig;
        const zKey = `${sel.key}Z` as keyof FitmentConfig;
        const rxKey = `${sel.key}RotX` as keyof FitmentConfig;
        const ryKey = `${sel.key}RotY` as keyof FitmentConfig;
        const rzKey = `${sel.key}RotZ` as keyof FitmentConfig;
        const degClamp = (rad: number) =>
          Math.max(-180, Math.min(180, Number(safeFin(THREE.MathUtils.radToDeg(rad)).toFixed(1))));
        onUpdateBikeConfigRef.current({
          ...cfg,
          fitment: {
            ...cfg.fitment,
            [xKey]: Number(safeFin(ce.group.position.x - ce.basePos.x).toFixed(3)),
            [yKey]: Number(safeFin(ce.group.position.y - ce.basePos.y).toFixed(3)),
            [zKey]: Number(safeFin(ce.group.position.z - ce.basePos.z).toFixed(3)),
            [rxKey]: degClamp(ce.group.rotation.x),
            [ryKey]: degClamp(ce.group.rotation.y),
            [rzKey]: degClamp(ce.group.rotation.z),
          },
        });
        return;
      }

      if (sel.kind === 'part' && isFinalCommit) {
        const cfg = bikeConfigRef.current;
        const clampFit = (n: number) =>
          Math.max(-0.25, Math.min(0.25, Number(safeFin(n).toFixed(3))));
        if (sel.part === 'frontWheel') {
          const base = handles.frontWheelBasePos;
          onUpdateBikeConfigRef.current({
            ...cfg,
            fitment: {
              ...cfg.fitment,
              frontWheelX: clampFit(obj.position.x - base.x),
              frontWheelY: clampFit(obj.position.y - base.y),
              frontWheelZ: clampFit(obj.position.z - base.z),
            },
          });
        } else if (sel.part === 'rearWheel') {
          const base = handles.rearWheelBasePos;
          onUpdateBikeConfigRef.current({
            ...cfg,
            fitment: {
              ...cfg.fitment,
              rearWheelX: clampFit(obj.position.x - base.x),
              rearWheelY: clampFit(obj.position.y - base.y),
              rearWheelZ: clampFit(obj.position.z - base.z),
            },
          });
        } else if (sel.part === 'crankset') {
          const base = handles.crankBasePos;
          onUpdateBikeConfigRef.current({
            ...cfg,
            fitment: {
              ...cfg.fitment,
              crankX: clampFit(obj.position.x - base.x),
              crankY: clampFit(obj.position.y - base.y),
              crankZ: clampFit(obj.position.z - base.z),
            },
          });
        } else if (sel.part === 'saddle' && handles.saddleBasePos) {
          const base = handles.saddleBasePos;
          onUpdateBikeConfigRef.current({
            ...cfg,
            fitment: {
              ...cfg.fitment,
              saddleX: clampFit(obj.position.x - base.x),
              saddleY: clampFit(obj.position.y - base.y),
              saddleZ: clampFit(obj.position.z - base.z),
            },
          });
        } else if (sel.part === 'seatpostBase' && handles.seatpostBaseDefaultPos) {
          const base = handles.seatpostBaseDefaultPos;
          onUpdateBikeConfigRef.current({
            ...cfg,
            fitment: {
              ...cfg.fitment,
              seatpostBaseX: clampFit(obj.position.x - base.x),
              seatpostBaseY: clampFit(obj.position.y - base.y),
              seatpostBaseZ: clampFit(obj.position.z - base.z),
            },
          });
        } else if (sel.part === 'fork' && handles.forkGroup && handles.forkBasePos) {
          const forkObj = handles.forkGroup;
          forkObj.scale.set(
            safeScale(forkObj.scale.x),
            safeScale(forkObj.scale.y),
            safeScale(forkObj.scale.z)
          );
          const base = handles.forkBasePos;
          onUpdateBikeConfigRef.current({
            ...cfg,
            fitment: {
              ...cfg.fitment,
              forkX: Number(safeFin(forkObj.position.x - base.x).toFixed(3)),
              forkY: Number(safeFin(forkObj.position.y - base.y).toFixed(3)),
              forkZ: Number(safeFin(forkObj.position.z - base.z).toFixed(3)),
              forkRotX: Number(safeFin(THREE.MathUtils.radToDeg(forkObj.rotation.x)).toFixed(2)),
              forkRotY: Number(safeFin(THREE.MathUtils.radToDeg(forkObj.rotation.y)).toFixed(2)),
              forkRotZ: Number(safeFin(THREE.MathUtils.radToDeg(forkObj.rotation.z)).toFixed(2)),
              forkScaleX: Number(safeScale(forkObj.scale.x).toFixed(3)),
              forkScaleY: Number(safeScale(forkObj.scale.y).toFixed(3)),
              forkScaleZ: Number(safeScale(forkObj.scale.z).toFixed(3)),
            },
          });
        } else if (sel.part === 'handlebar' && handles.handlebarGroup && handles.handlebarBasePos) {
          const barObj = handles.handlebarGroup;
          const base = handles.handlebarBasePos;
          onUpdateBikeConfigRef.current({
            ...cfg,
            fitment: {
              ...cfg.fitment,
              handlebarX: Number(safeFin(barObj.position.x - base.x - cfg.fitment.stemX).toFixed(3)),
              handlebarY: Number(safeFin(barObj.position.y - base.y - cfg.fitment.stemY).toFixed(3)),
              handlebarZ: Number(safeFin(barObj.position.z - base.z - cfg.fitment.stemZ).toFixed(3)),
              handlebarRotX: Number(safeFin(THREE.MathUtils.radToDeg(barObj.rotation.x)).toFixed(2)),
              handlebarRotY: Number(safeFin(THREE.MathUtils.radToDeg(barObj.rotation.y)).toFixed(2)),
              handlebarRotZ: Number(safeFin(THREE.MathUtils.radToDeg(barObj.rotation.z)).toFixed(2)),
            },
          });
        } else if (
          sel.part === 'leftBrakeLever' &&
          handles.leftBrakeLeverGroup &&
          handles.leftBrakeLeverBasePos
        ) {
          const lObj = handles.leftBrakeLeverGroup;
          const base = handles.leftBrakeLeverBasePos;
          onUpdateBikeConfigRef.current({
            ...cfg,
            fitment: {
              ...cfg.fitment,
              leftBrakeLeverX: Number(safeFin(lObj.position.x - base.x).toFixed(3)),
              leftBrakeLeverY: Number(safeFin(lObj.position.y - base.y).toFixed(3)),
              leftBrakeLeverZ: Number(safeFin(lObj.position.z - base.z).toFixed(3)),
              leftBrakeLeverRotX: Number(safeFin(THREE.MathUtils.radToDeg(lObj.rotation.x)).toFixed(2)),
              leftBrakeLeverRotY: Number(safeFin(THREE.MathUtils.radToDeg(lObj.rotation.y)).toFixed(2)),
              leftBrakeLeverRotZ: Number(safeFin(THREE.MathUtils.radToDeg(lObj.rotation.z)).toFixed(2)),
            },
          });
        } else if (
          sel.part === 'rightBrakeLever' &&
          handles.rightBrakeLeverGroup &&
          handles.rightBrakeLeverBasePos
        ) {
          const rObj = handles.rightBrakeLeverGroup;
          const base = handles.rightBrakeLeverBasePos;
          onUpdateBikeConfigRef.current({
            ...cfg,
            fitment: {
              ...cfg.fitment,
              rightBrakeLeverX: Number(safeFin(rObj.position.x - base.x).toFixed(3)),
              rightBrakeLeverY: Number(safeFin(rObj.position.y - base.y).toFixed(3)),
              rightBrakeLeverZ: Number(safeFin(rObj.position.z - base.z).toFixed(3)),
              rightBrakeLeverRotX: Number(safeFin(THREE.MathUtils.radToDeg(rObj.rotation.x)).toFixed(2)),
              rightBrakeLeverRotY: Number(safeFin(THREE.MathUtils.radToDeg(rObj.rotation.y)).toFixed(2)),
              rightBrakeLeverRotZ: Number(safeFin(THREE.MathUtils.radToDeg(rObj.rotation.z)).toFixed(2)),
            },
          });
        } else if (sel.part === 'shifter' && handles.shifterGroup && handles.shifterBasePos) {
          const sObj = handles.shifterGroup;
          const base = handles.shifterBasePos;
          onUpdateBikeConfigRef.current({
            ...cfg,
            fitment: {
              ...cfg.fitment,
              shifterX: Number(safeFin(sObj.position.x - base.x).toFixed(3)),
              shifterY: Number(safeFin(sObj.position.y - base.y).toFixed(3)),
              shifterZ: Number(safeFin(sObj.position.z - base.z).toFixed(3)),
              shifterRotX: Number(safeFin(THREE.MathUtils.radToDeg(sObj.rotation.x)).toFixed(2)),
              shifterRotY: Number(safeFin(THREE.MathUtils.radToDeg(sObj.rotation.y)).toFixed(2)),
              shifterRotZ: Number(safeFin(THREE.MathUtils.radToDeg(sObj.rotation.z)).toFixed(2)),
            },
          });
        } else if (sel.part === 'stem') {
          return;
        } else {
          const frameObj = handles.frameGroup;
          frameObj.scale.set(
            safeScale(frameObj.scale.x),
            safeScale(frameObj.scale.y),
            safeScale(frameObj.scale.z)
          );
          const isCustom = cfg.frameset === 'custom' && cfg.category === 'fixie';
          if (isCustom) {
            const nextChassis = normalizeTubeTransform({
              pos: [
                Number(safeFin(frameObj.position.x - cfg.fitment.frameX).toFixed(3)),
                Number(safeFin(frameObj.position.y - cfg.fitment.frameY).toFixed(3)),
                Number(safeFin(frameObj.position.z - cfg.fitment.frameZ).toFixed(3)),
              ],
              rot: [
                Number(safeFin(THREE.MathUtils.radToDeg(frameObj.rotation.x)).toFixed(3)),
                Number(safeFin(THREE.MathUtils.radToDeg(frameObj.rotation.y)).toFixed(3)),
                Number(safeFin(THREE.MathUtils.radToDeg(frameObj.rotation.z)).toFixed(3)),
              ],
              scale: [
                Number(safeScale(frameObj.scale.x).toFixed(3)),
                Number(safeScale(frameObj.scale.y).toFixed(3)),
                Number(safeScale(frameObj.scale.z).toFixed(3)),
              ],
            });
            updateActiveFrame((f) => ({ ...f, chassisTransform: nextChassis }));
          } else {
            onUpdateBikeConfigRef.current({
              ...cfg,
              fitment: {
                ...cfg.fitment,
                frameX: clampFit(frameObj.position.x),
                frameY: clampFit(frameObj.position.y),
                frameZ: clampFit(frameObj.position.z),
              },
            });
          }
        }
      }
    },
    [updateActiveFrame]
  );

  const syncAttachedObjectToStateRef = useRef(syncAttachedObjectToState);
  syncAttachedObjectToStateRef.current = syncAttachedObjectToState;

  // Mount Three.js Studio Scene once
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

    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x1c1917, 0.65);
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    keyLight.position.set(-2.5, 4.2, 2.8);
    keyLight.castShadow = !isSoftwareGl && !isInIframe && !isMobileViewport;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(2.8, 2.2, -2.5);
    scene.add(hemi, keyLight, rimLight);

    // Blender-like reference floor & metric grid
    const floorGeo = new THREE.CircleGeometry(4.5, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x16171c,
      roughness: 0.9,
      metalness: 0.08,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -0.002;
    floorMesh.receiveShadow = true;
    const gridHelper = new THREE.GridHelper(4.0, 20, 0x52525b, 0x27272a);
    gridHelper.position.y = 0;
    const axesHelper = new THREE.AxesHelper(0.35);
    axesHelper.position.set(0, 0.002, 0);
    scene.add(floorMesh, gridHelper, axesHelper);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 50);
    camera.position.set(...CAMERA_PRESETS.studio.pos);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(...CAMERA_PRESETS.studio.target);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.08;
    orbit.minDistance = 0.45;
    orbit.maxDistance = 6.0;
    orbit.maxPolarAngle = Math.PI * 0.49;
    orbit.update();

    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.95);
    const gizmoHelper = transform.getHelper();
    const frameGizmoProxy = new THREE.Group();
    scene.add(gizmoHelper, frameGizmoProxy);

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
      const p = (showRiderRef.current ? RIDER_CAMERA_PRESETS : CAMERA_PRESETS)[preset];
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
    transform.addEventListener('objectChange', () => {
      const ctx = sceneCtxRef.current;
      const handles = ctx?.bike?.studioHandles;
      const sel = selectionRef.current;
      if (ctx && ctx.bike && handles && sel.kind === 'tube' && sel.key === 'seatTube') {
        ctx.bike.updateFitmentPreview?.(bikeConfigRef.current.fitment);
      } else if (ctx && ctx.bike && handles && sel.kind === 'cableEnd') {
        const ce = handles.cableEnds?.[sel.key];
        if (ce) {
          const baseFit = bikeConfigRef.current.fitment;
          const xKey = `${sel.key}X` as keyof FitmentConfig;
          const yKey = `${sel.key}Y` as keyof FitmentConfig;
          const zKey = `${sel.key}Z` as keyof FitmentConfig;
          ctx.bike.updateFitmentPreview?.({
            ...baseFit,
            [xKey]: Number((ce.group.position.x - ce.basePos.x).toFixed(3)),
            [yKey]: Number((ce.group.position.y - ce.basePos.y).toFixed(3)),
            [zKey]: Number((ce.group.position.z - ce.basePos.z).toFixed(3)),
          });
        }
      } else if (ctx && ctx.bike && handles && sel.kind === 'part') {
        const clampLive = (n: number) =>
          Math.max(-0.25, Math.min(0.25, Number.isFinite(n) ? n : 0));
        if (sel.part === 'frame') {
          handles.frameGroup.position.set(
            Number.isFinite(frameGizmoProxy.position.x) ? frameGizmoProxy.position.x : 0,
            (Number.isFinite(frameGizmoProxy.position.y) ? frameGizmoProxy.position.y : 0.56) - 0.56,
            (Number.isFinite(frameGizmoProxy.position.z) ? frameGizmoProxy.position.z : -0.1) + 0.1
          );
          handles.frameGroup.rotation.copy(frameGizmoProxy.rotation);
          handles.frameGroup.scale.set(
            Math.max(0.05, frameGizmoProxy.scale.x),
            Math.max(0.05, frameGizmoProxy.scale.y),
            Math.max(0.05, frameGizmoProxy.scale.z)
          );
          const baseFit = bikeConfigRef.current.fitment;
          const isCustom =
            bikeConfigRef.current.frameset === 'custom' &&
            bikeConfigRef.current.category === 'fixie';
          ctx.bike.updateFitmentPreview?.(
            isCustom
              ? baseFit
              : {
                  ...baseFit,
                  frameX: clampLive(handles.frameGroup.position.x),
                  frameY: clampLive(handles.frameGroup.position.y),
                  frameZ: clampLive(handles.frameGroup.position.z),
                }
          );
        } else if (
          sel.part === 'rearWheel' ||
          sel.part === 'crankset' ||
          sel.part === 'frontWheel' ||
          sel.part === 'saddle' ||
          sel.part === 'seatpostBase' ||
          sel.part === 'stem' ||
          sel.part === 'fork' ||
          sel.part === 'handlebar' ||
          sel.part === 'leftBrakeLever' ||
          sel.part === 'rightBrakeLever' ||
          sel.part === 'shifter'
        ) {
          const baseFit = bikeConfigRef.current.fitment;
          const nextStemX =
            handles.stemGroup && handles.stemBasePos
              ? clampLive(handles.stemGroup.position.x - handles.stemBasePos.x)
              : baseFit.stemX;
          const nextStemY =
            handles.stemGroup && handles.stemBasePos
              ? clampLive(handles.stemGroup.position.y - handles.stemBasePos.y)
              : baseFit.stemY;
          const nextStemZ =
            handles.stemGroup && handles.stemBasePos
              ? clampLive(handles.stemGroup.position.z - handles.stemBasePos.z)
              : baseFit.stemZ;
          const liveFit: FitmentConfig = {
            ...baseFit,
            frontWheelX: clampLive(handles.frontWheelGroup.position.x - handles.frontWheelBasePos.x),
            frontWheelY: clampLive(handles.frontWheelGroup.position.y - handles.frontWheelBasePos.y),
            frontWheelZ: clampLive(handles.frontWheelGroup.position.z - handles.frontWheelBasePos.z),
            rearWheelX: clampLive(handles.rearWheelGroup.position.x - handles.rearWheelBasePos.x),
            rearWheelY: clampLive(handles.rearWheelGroup.position.y - handles.rearWheelBasePos.y),
            rearWheelZ: clampLive(handles.rearWheelGroup.position.z - handles.rearWheelBasePos.z),
            crankX: clampLive(handles.crankGroup.position.x - handles.crankBasePos.x),
            crankY: clampLive(handles.crankGroup.position.y - handles.crankBasePos.y),
            crankZ: clampLive(handles.crankGroup.position.z - handles.crankBasePos.z),
            saddleX:
              handles.saddleGroup && handles.saddleBasePos
                ? clampLive(handles.saddleGroup.position.x - handles.saddleBasePos.x)
                : baseFit.saddleX,
            saddleY:
              handles.saddleGroup && handles.saddleBasePos
                ? clampLive(handles.saddleGroup.position.y - handles.saddleBasePos.y)
                : baseFit.saddleY,
            saddleZ:
              handles.saddleGroup && handles.saddleBasePos
                ? clampLive(handles.saddleGroup.position.z - handles.saddleBasePos.z)
                : baseFit.saddleZ,
            seatpostBaseX:
              handles.seatpostBaseGroup && handles.seatpostBaseDefaultPos
                ? clampLive(
                    handles.seatpostBaseGroup.position.x - handles.seatpostBaseDefaultPos.x
                  )
                : baseFit.seatpostBaseX,
            seatpostBaseY:
              handles.seatpostBaseGroup && handles.seatpostBaseDefaultPos
                ? clampLive(
                    handles.seatpostBaseGroup.position.y - handles.seatpostBaseDefaultPos.y
                  )
                : baseFit.seatpostBaseY,
            seatpostBaseZ:
              handles.seatpostBaseGroup && handles.seatpostBaseDefaultPos
                ? clampLive(
                    handles.seatpostBaseGroup.position.z - handles.seatpostBaseDefaultPos.z
                  )
                : baseFit.seatpostBaseZ,
            stemX: nextStemX,
            stemY: nextStemY,
            stemZ: nextStemZ,
            forkX:
              handles.forkGroup && handles.forkBasePos
                ? Number((handles.forkGroup.position.x - handles.forkBasePos.x).toFixed(3))
                : baseFit.forkX,
            forkY:
              handles.forkGroup && handles.forkBasePos
                ? Number((handles.forkGroup.position.y - handles.forkBasePos.y).toFixed(3))
                : baseFit.forkY,
            forkZ:
              handles.forkGroup && handles.forkBasePos
                ? Number((handles.forkGroup.position.z - handles.forkBasePos.z).toFixed(3))
                : baseFit.forkZ,
            forkRotX:
              handles.forkGroup
                ? Number(THREE.MathUtils.radToDeg(handles.forkGroup.rotation.x).toFixed(2))
                : baseFit.forkRotX,
            forkRotY:
              handles.forkGroup
                ? Number(THREE.MathUtils.radToDeg(handles.forkGroup.rotation.y).toFixed(2))
                : baseFit.forkRotY,
            forkRotZ:
              handles.forkGroup
                ? Number(THREE.MathUtils.radToDeg(handles.forkGroup.rotation.z).toFixed(2))
                : baseFit.forkRotZ,
            forkScaleX:
              handles.forkGroup ? Number(handles.forkGroup.scale.x.toFixed(3)) : baseFit.forkScaleX,
            forkScaleY:
              handles.forkGroup ? Number(handles.forkGroup.scale.y.toFixed(3)) : baseFit.forkScaleY,
            forkScaleZ:
              handles.forkGroup ? Number(handles.forkGroup.scale.z.toFixed(3)) : baseFit.forkScaleZ,
            handlebarX:
              handles.handlebarGroup && handles.handlebarBasePos
                ? Number(
                    (handles.handlebarGroup.position.x - handles.handlebarBasePos.x - nextStemX).toFixed(3)
                  )
                : baseFit.handlebarX,
            handlebarY:
              handles.handlebarGroup && handles.handlebarBasePos
                ? Number(
                    (handles.handlebarGroup.position.y - handles.handlebarBasePos.y - nextStemY).toFixed(3)
                  )
                : baseFit.handlebarY,
            handlebarZ:
              handles.handlebarGroup && handles.handlebarBasePos
                ? Number(
                    (handles.handlebarGroup.position.z - handles.handlebarBasePos.z - nextStemZ).toFixed(3)
                  )
                : baseFit.handlebarZ,
            handlebarRotX: handles.handlebarGroup
              ? Number(THREE.MathUtils.radToDeg(handles.handlebarGroup.rotation.x).toFixed(2))
              : baseFit.handlebarRotX,
            handlebarRotY: handles.handlebarGroup
              ? Number(THREE.MathUtils.radToDeg(handles.handlebarGroup.rotation.y).toFixed(2))
              : baseFit.handlebarRotY,
            handlebarRotZ: handles.handlebarGroup
              ? Number(THREE.MathUtils.radToDeg(handles.handlebarGroup.rotation.z).toFixed(2))
              : baseFit.handlebarRotZ,
            leftBrakeLeverX:
              handles.leftBrakeLeverGroup && handles.leftBrakeLeverBasePos
                ? Number((handles.leftBrakeLeverGroup.position.x - handles.leftBrakeLeverBasePos.x).toFixed(3))
                : baseFit.leftBrakeLeverX,
            leftBrakeLeverY:
              handles.leftBrakeLeverGroup && handles.leftBrakeLeverBasePos
                ? Number((handles.leftBrakeLeverGroup.position.y - handles.leftBrakeLeverBasePos.y).toFixed(3))
                : baseFit.leftBrakeLeverY,
            leftBrakeLeverZ:
              handles.leftBrakeLeverGroup && handles.leftBrakeLeverBasePos
                ? Number((handles.leftBrakeLeverGroup.position.z - handles.leftBrakeLeverBasePos.z).toFixed(3))
                : baseFit.leftBrakeLeverZ,
            leftBrakeLeverRotX: handles.leftBrakeLeverGroup
              ? Number(THREE.MathUtils.radToDeg(handles.leftBrakeLeverGroup.rotation.x).toFixed(2))
              : baseFit.leftBrakeLeverRotX,
            leftBrakeLeverRotY: handles.leftBrakeLeverGroup
              ? Number(THREE.MathUtils.radToDeg(handles.leftBrakeLeverGroup.rotation.y).toFixed(2))
              : baseFit.leftBrakeLeverRotY,
            leftBrakeLeverRotZ: handles.leftBrakeLeverGroup
              ? Number(THREE.MathUtils.radToDeg(handles.leftBrakeLeverGroup.rotation.z).toFixed(2))
              : baseFit.leftBrakeLeverRotZ,
            rightBrakeLeverX:
              handles.rightBrakeLeverGroup && handles.rightBrakeLeverBasePos
                ? Number((handles.rightBrakeLeverGroup.position.x - handles.rightBrakeLeverBasePos.x).toFixed(3))
                : baseFit.rightBrakeLeverX,
            rightBrakeLeverY:
              handles.rightBrakeLeverGroup && handles.rightBrakeLeverBasePos
                ? Number((handles.rightBrakeLeverGroup.position.y - handles.rightBrakeLeverBasePos.y).toFixed(3))
                : baseFit.rightBrakeLeverY,
            rightBrakeLeverZ:
              handles.rightBrakeLeverGroup && handles.rightBrakeLeverBasePos
                ? Number((handles.rightBrakeLeverGroup.position.z - handles.rightBrakeLeverBasePos.z).toFixed(3))
                : baseFit.rightBrakeLeverZ,
            rightBrakeLeverRotX: handles.rightBrakeLeverGroup
              ? Number(THREE.MathUtils.radToDeg(handles.rightBrakeLeverGroup.rotation.x).toFixed(2))
              : baseFit.rightBrakeLeverRotX,
            rightBrakeLeverRotY: handles.rightBrakeLeverGroup
              ? Number(THREE.MathUtils.radToDeg(handles.rightBrakeLeverGroup.rotation.y).toFixed(2))
              : baseFit.rightBrakeLeverRotY,
            rightBrakeLeverRotZ: handles.rightBrakeLeverGroup
              ? Number(THREE.MathUtils.radToDeg(handles.rightBrakeLeverGroup.rotation.z).toFixed(2))
              : baseFit.rightBrakeLeverRotZ,
            shifterX:
              handles.shifterGroup && handles.shifterBasePos
                ? Number((handles.shifterGroup.position.x - handles.shifterBasePos.x).toFixed(3))
                : baseFit.shifterX,
            shifterY:
              handles.shifterGroup && handles.shifterBasePos
                ? Number((handles.shifterGroup.position.y - handles.shifterBasePos.y).toFixed(3))
                : baseFit.shifterY,
            shifterZ:
              handles.shifterGroup && handles.shifterBasePos
                ? Number((handles.shifterGroup.position.z - handles.shifterBasePos.z).toFixed(3))
                : baseFit.shifterZ,
            shifterRotX: handles.shifterGroup
              ? Number(THREE.MathUtils.radToDeg(handles.shifterGroup.rotation.x).toFixed(2))
              : baseFit.shifterRotX,
            shifterRotY: handles.shifterGroup
              ? Number(THREE.MathUtils.radToDeg(handles.shifterGroup.rotation.y).toFixed(2))
              : baseFit.shifterRotY,
            shifterRotZ: handles.shifterGroup
              ? Number(THREE.MathUtils.radToDeg(handles.shifterGroup.rotation.z).toFixed(2))
              : baseFit.shifterRotZ,
          };
          ctx.bike.updateFitmentPreview?.(liveFit);
          syncStudioRiderPose(
            ctx.bike,
            ctx.rider,
            showRiderRef.current,
            bikeConfigRef.current.category === 'mtb'
          );
        }
      }
      requestRender();
    });

    // Raycaster click-to-select bike parts, frame tubes, crankset, or added 3D shapes directly in 3D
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
      const hits = raycaster.intersectObjects(ctx.bike.root.children, true);
      for (const hit of hits) {
        let cur: THREE.Object3D | null = hit.object;
        while (cur && cur !== ctx.bike.root) {
          const ud = cur.userData;
          if (ud?.studioKind === 'cableEnd' && typeof ud.cableEndKey === 'string') {
            setSelection({ kind: 'cableEnd', key: ud.cableEndKey as CableEndKey });
            return;
          }
          if (ud?.studioKind === 'primitive' && typeof ud.primitiveId === 'string') {
            setSelection({ kind: 'primitive', id: ud.primitiveId });
            return;
          }
          if (ud?.studioKind === 'tube' && typeof ud.tubeKey === 'string') {
            setSelection({ kind: 'tube', key: ud.tubeKey as FrameTubeKey });
            return;
          }
          if (ud?.studioKind === 'part' && ud.studioPart) {
            const pickedPart = ud.studioPart as
              | 'frame'
              | 'frontWheel'
              | 'rearWheel'
              | 'crankset'
              | 'saddle'
              | 'seatpostBase'
              | 'stem'
              | 'fork'
              | 'handlebar'
              | 'leftBrakeLever'
              | 'rightBrakeLever'
              | 'shifter';
            if (pickedPart === 'stem') {
              cur = cur.parent;
              continue;
            }
            if (pickedPart === 'saddle' && !riderManualToggleRef.current) {
              setShowRider(true);
            }
            setSelection({
              kind: 'part',
              part: pickedPart,
            });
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
      rider: null,
      frameGizmoProxy,
      isDraggingGizmo: false,
      requestRender,
      snapCamera,
    };

    const syncModelsAndRender = () => {
      const c = sceneCtxRef.current;
      if (!c || !c.bike) return;
      applySmoothShading(c.bike.root);
      syncStudioRiderPose(
        c.bike,
        c.rider,
        showRiderRef.current,
        bikeConfigRef.current.category === 'mtb'
      );
      requestRender();
    };
    const cancelGlbRender = onTsunamiGlbReady(syncModelsAndRender);
    const cancelJayJoRender = onJayJoGlbReady(syncModelsAndRender);
    const cancelCockpitRender = onAnyCockpitModelReady(syncModelsAndRender);
    const cancelMtbModelRender = onAnyMtbModelReady(syncModelsAndRender);

    requestRender();

    return () => {
      disposed = true;
      cancelGlbRender();
      cancelJayJoRender();
      cancelCockpitRender();
      cancelMtbModelRender();
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      transform.detach();
      transform.dispose();
      orbit.dispose();
      if (sceneCtxRef.current?.rider) {
        sceneCtxRef.current.rider.dispose();
        sceneCtxRef.current.rider = null;
      }
      if (sceneCtxRef.current?.bike) {
        scene.remove(sceneCtxRef.current.bike.root);
        sceneCtxRef.current.bike.dispose();
      }
      textures.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      gridHelper.dispose();
      axesHelper.dispose();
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

  // Structural key: rebuild bike geometry ONLY when parts/materials/shape/parent change (not on drag/slider transforms!)
  const structuralKey = useMemo(() => {
    const primSig = (activeFrame?.primitives ?? [])
      .map((p) => `${p.id}:${p.shape}:${p.parentPart}:${p.materialStyle}:${p.color}`)
      .join('|');
    return [
      bikeConfig.category,
      bikeConfig.frameset,
      bikeConfig.tsunamiColorway,
      bikeConfig.customFrameId ?? '',
      activeFrame?.baseFramesetId ?? '',
      bikeConfig.wheelset,
      bikeConfig.crankset,
      bikeConfig.gearRatioId,
      bikeConfig.handlebar,
      bikeConfig.handlebarColor,
      bikeConfig.stem,
      bikeConfig.stemColor,
      bikeConfig.customHandlebarId ?? '',
      bikeConfig.tireStyle,
      bikeConfig.frameColor,
      bikeConfig.accentColor,
      bikeConfig.rearTailLight ? '1' : '0',
      bikeConfig.rider.jerseyId,
      bikeConfig.rider.helmetId,
      bikeConfig.rider.helmetColor,
      bikeConfig.rider.shadesId,
      bikeConfig.rider.shadesTint,
      bikeConfig.rider.skinTone,
      bikeConfig.mtbFrameset,
      bikeConfig.mtbFork,
      bikeConfig.mtbCrankset,
      bikeConfig.mtbChainringTeeth,
      bikeConfig.mtbWheelSize,
      bikeConfig.mtbWheelset,
      bikeConfig.mtbHandlebar,
      bikeConfig.mtbCustomPaint ? '1' : '0',
      activeFrame?.id ?? '',
      primSig,
    ].join('::');
  }, [bikeConfig, activeFrame]);

  // Rebuild bike mesh & rider rig when structural key changes
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    ctx.transform.detach();
    if (ctx.rider) {
      ctx.rider.dispose();
      ctx.rider = null;
    }
    if (ctx.bike) {
      ctx.scene.remove(ctx.bike.root);
      ctx.bike.dispose();
      ctx.bike = null;
    }

    // Save current frames so buildTrackBike loads latest primitives synchronously
    saveCustomFrames(framesListRef.current);
    const cfg = bikeConfigRef.current;
    const built = buildTrackBike(
      {
        ...cfg,
        customFrameId: activeFrameRef.current?.id ?? cfg.customFrameId,
      },
      ctx.textures
    );
    const rider = buildRiderRig(cfg.accentColor, cfg.rider);
    rider.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.raycast = () => {};
      }
    });
    built.framePivot.add(rider.root);
    if (built.studioHandles?.cableEnds) {
      for (const ce of Object.values(built.studioHandles.cableEnds)) {
        if (!ce) continue;
        ce.group.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.visible = true;
          }
        });
      }
    }
    applySmoothShading(built.root);
    ctx.scene.add(built.root);
    ctx.bike = built;
    ctx.rider = rider;
    syncStudioRiderPose(built, rider, showRiderRef.current, cfg.category === 'mtb');
    attachGizmoToSelection(selectionRef.current, built, ctx.transform, ctx.frameGizmoProxy);
    ctx.requestRender();
  }, [structuralKey, attachGizmoToSelection, syncStudioRiderPose]);

  // Toggle Rider preview visibility & pose cleanly without rebuilding bike
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || !ctx.bike || !ctx.rider) return;
    syncStudioRiderPose(ctx.bike, ctx.rider, showRider, bikeConfigRef.current.category === 'mtb');
    ctx.requestRender();
  }, [showRider, syncStudioRiderPose]);

  // Live-update transforms & dynamic chain-link layout in place when Inspector sliders/inputs change (zero flicker!)
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    const handles = ctx?.bike?.studioHandles;
    if (!ctx || !handles || ctx.isDraggingGizmo) return;

    const fit = bikeConfig.fitment;
    const isCustom = bikeConfig.frameset === 'custom' && bikeConfig.category === 'fixie';

    // Frame chassis scale & rotation
    if (isCustom && activeFrame) {
      const ct = activeFrame.chassisTransform;
      handles.frameGroup.position.set(
        ct.pos[0] + fit.frameX,
        ct.pos[1] + fit.frameY,
        ct.pos[2] + fit.frameZ
      );
      handles.frameGroup.rotation.set(
        THREE.MathUtils.degToRad(ct.rot[0]),
        THREE.MathUtils.degToRad(ct.rot[1]),
        THREE.MathUtils.degToRad(ct.rot[2])
      );
      handles.frameGroup.scale.set(
        Math.max(0.05, ct.scale[0]),
        Math.max(0.05, ct.scale[1]),
        Math.max(0.05, ct.scale[2])
      );
    } else {
      handles.frameGroup.position.set(fit.frameX, fit.frameY, fit.frameZ);
      handles.frameGroup.rotation.set(0, 0, 0);
      handles.frameGroup.scale.set(1, 1, 1);
    }

    if (handles.forkGroup && handles.forkBasePos) {
      handles.forkGroup.position.set(
        handles.forkBasePos.x + fit.forkX,
        handles.forkBasePos.y + fit.forkY,
        handles.forkBasePos.z + fit.forkZ
      );
      handles.forkGroup.rotation.set(
        THREE.MathUtils.degToRad(fit.forkRotX),
        THREE.MathUtils.degToRad(fit.forkRotY),
        THREE.MathUtils.degToRad(fit.forkRotZ)
      );
      handles.forkGroup.scale.set(
        Math.max(0.05, fit.forkScaleX),
        Math.max(0.05, fit.forkScaleY),
        Math.max(0.05, fit.forkScaleZ)
      );
    }

    // Tube transforms
    for (const [key, handle] of Object.entries(handles.tubes)) {
      if (!handle) continue;
      const tx = isCustom && activeFrame ? activeFrame.tubes[key as FrameTubeKey] : null;
      if (tx) {
        handle.group.position.set(
          handle.center.x + tx.pos[0],
          handle.center.y + tx.pos[1],
          handle.center.z + tx.pos[2]
        );
        handle.group.rotation.set(
          THREE.MathUtils.degToRad(tx.rot[0]),
          THREE.MathUtils.degToRad(tx.rot[1]),
          THREE.MathUtils.degToRad(tx.rot[2])
        );
        handle.group.scale.set(
          Math.max(0.05, tx.scale[0]),
          Math.max(0.05, tx.scale[1]),
          Math.max(0.05, tx.scale[2])
        );
      } else {
        handle.group.position.copy(handle.center);
        handle.group.rotation.set(0, 0, 0);
        handle.group.scale.set(1, 1, 1);
      }
    }

    // Update wheel/crank/saddle/seatpost-base/frame fitment + constant-pitch chain geometry cleanly in place
    ctx.bike?.updateFitmentPreview?.(fit);
    syncStudioRiderPose(ctx.bike, ctx.rider, showRiderRef.current, bikeConfig.category === 'mtb');

    // Primitive transforms
    for (const prim of activeFrame?.primitives ?? []) {
      const mesh = handles.primitives.get(prim.id);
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

    if (selectionRef.current.kind === 'part' && selectionRef.current.part === 'frame') {
      ctx.frameGizmoProxy.position.set(
        handles.frameGroup.position.x,
        handles.frameGroup.position.y + 0.56,
        handles.frameGroup.position.z - 0.1
      );
      ctx.frameGizmoProxy.rotation.copy(handles.frameGroup.rotation);
      ctx.frameGizmoProxy.scale.copy(handles.frameGroup.scale);
    }

    ctx.requestRender();
  }, [bikeConfig.fitment, bikeConfig.frameset, bikeConfig.category, activeFrame]);

  // Attach gizmo & configure mode/space whenever selection, gizmoMode, or gizmoSpace changes
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const isTranslateOnly =
      selection.kind === 'cableEnd' ||
      (selection.kind === 'part' &&
        (selection.part === 'frontWheel' ||
          selection.part === 'rearWheel' ||
          selection.part === 'crankset' ||
          selection.part === 'saddle' ||
          selection.part === 'seatpostBase' ||
          selection.part === 'stem'));
    const isNoScale =
      selection.kind === 'part' &&
      (selection.part === 'handlebar' ||
        selection.part === 'leftBrakeLever' ||
        selection.part === 'rightBrakeLever' ||
        selection.part === 'shifter');
    const effectiveMode: GizmoMode = isTranslateOnly
      ? 'translate'
      : isNoScale && gizmoMode === 'scale'
      ? 'translate'
      : gizmoMode;
    ctx.transform.setMode(effectiveMode);
    ctx.transform.setSpace(gizmoSpace);
    attachGizmoToSelection(selection, ctx.bike, ctx.transform, ctx.frameGizmoProxy);
    ctx.requestRender();
  }, [selection, gizmoMode, gizmoSpace, attachGizmoToSelection]);

  // Blender-like keyboard shortcuts (G Move, R Rotate, S Scale, X/Delete remove primitive, Shift+D duplicate)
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

  // Helper to update Fitment XYZ from numeric inspector safely (NaN guarded)
  const updateFitmentAxis = (key: keyof FitmentConfig, val: number) => {
    if (!Number.isFinite(val)) return;
    const clamped = isUnclampedFitmentKey(key) ? val : Math.max(-0.25, Math.min(0.25, val));
    onUpdateBikeConfigRef.current({
      ...bikeConfigRef.current,
      fitment: {
        ...bikeConfigRef.current.fitment,
        [key]: clamped,
      },
    });
  };

  const selectedPrimitive: CustomFramePrimitive | null =
    selection.kind === 'primitive'
      ? activeFrame?.primitives.find((p) => p.id === selection.id) ?? null
      : null;

  const isWheelsOnlyTranslate =
    selection.kind === 'part' &&
    (selection.part === 'frontWheel' ||
      selection.part === 'rearWheel' ||
      selection.part === 'crankset' ||
      selection.part === 'saddle' ||
      selection.part === 'seatpostBase' ||
      selection.part === 'stem');

  const isScaleDisabled =
    selection.kind === 'cableEnd' ||
    isWheelsOnlyTranslate ||
    (selection.kind === 'part' &&
      (selection.part === 'handlebar' ||
        selection.part === 'leftBrakeLever' ||
        selection.part === 'rightBrakeLever' ||
        selection.part === 'shifter'));

  // Resolve active Inspector transform values & updater
  const inspectorInfo = (() => {
    if (selection.kind === 'primitive' && selectedPrimitive) {
      return {
        title: selectedPrimitive.name,
        subtitle: `3D Figure · Attached to ${
          PRIMITIVE_PARENT_OPTIONS.find((p) => p.value === selectedPrimitive.parentPart)?.label ??
          'Frame'
        }`,
        allowRotScale: true,
        posRange: { min: -1.25, max: 1.25, step: 0.001 },
        scaleRange: { min: 0.08, max: 6.0, step: 0.001 },
        rotRange: { min: -180, max: 180, step: 0.001 },
        tx: selectedPrimitive.transform,
        onFieldChange: (field: 'pos' | 'rot' | 'scale', idx: number, val: number) => {
          if (!Number.isFinite(val)) return;
          updateActiveFrame((f) => ({
            ...f,
            primitives: f.primitives.map((p) => {
              if (p.id !== selectedPrimitive.id) return p;
              const nextTx = { ...p.transform };
              nextTx[field] = [...nextTx[field]] as [number, number, number];
              nextTx[field][idx] = field === 'scale' ? Math.max(0.08, val) : val;
              return { ...p, transform: normalizePrimitiveTransform(nextTx) };
            }),
          }));
        },
        onReset: () => {
          updateActiveFrame((f) => ({
            ...f,
            primitives: f.primitives.map((p) =>
              p.id === selectedPrimitive.id
                ? {
                    ...p,
                    transform: {
                      pos: [0, p.parentPart === 'frame' ? 0.7 : 0, 0],
                      scale: [1, 1, 1],
                      rot: [0, 0, 0],
                    },
                  }
                : p
            ),
          }));
        },
      };
    }

    if (selection.kind === 'tube' && activeFrame) {
      const label =
        FRAME_TUBE_LABELS.find((t) => t.key === selection.key)?.label ?? selection.key;
      return {
        title: label,
        subtitle:
          bikeConfig.category === 'mtb'
            ? 'Tube edits apply on Fixie Custom framesets'
            : bikeConfig.frameset === 'custom'
            ? 'Custom Frame Tube Geometry'
            : 'Editing will switch to Custom Frame Mode',
        allowRotScale: true,
        posRange: { min: -0.45, max: 0.45, step: 0.001 },
        scaleRange: { min: 0.25, max: 2.5, step: 0.001 },
        rotRange: { min: -90, max: 90, step: 0.001 },
        tx: activeFrame.tubes[selection.key],
        onFieldChange: (field: 'pos' | 'rot' | 'scale', idx: number, val: number) => {
          if (!Number.isFinite(val)) return;
          updateActiveFrame((f) => {
            const nextTubes = { ...f.tubes };
            const cur = { ...nextTubes[selection.key] };
            cur[field] = [...cur[field]] as [number, number, number];
            cur[field][idx] = field === 'scale' ? Math.max(0.25, val) : val;
            nextTubes[selection.key] = normalizeTubeTransform(cur);
            return { ...f, tubes: nextTubes };
          }, true);
        },
        onReset: () => {
          updateActiveFrame((f) => ({
            ...f,
            tubes: { ...f.tubes, [selection.key]: createIdentityTubeTransform() },
          }));
        },
      };
    }

    if (selection.kind === 'cableEnd') {
      const meta = CABLE_END_META[selection.key];
      const xKey = `${selection.key}X` as keyof FitmentConfig;
      const yKey = `${selection.key}Y` as keyof FitmentConfig;
      const zKey = `${selection.key}Z` as keyof FitmentConfig;
      const rxKey = `${selection.key}RotX` as keyof FitmentConfig;
      const ryKey = `${selection.key}RotY` as keyof FitmentConfig;
      const rzKey = `${selection.key}RotZ` as keyof FitmentConfig;
      return {
        title: meta.label,
        subtitle: meta.subtitle,
        allowRotScale: true,
        allowScale: false,
        posRange: { min: -2.5, max: 2.5, step: 0.001 },
        scaleRange: { min: 1, max: 1, step: 0.001 },
        rotRange: { min: -180, max: 180, step: 0.5 },
        tx: {
          pos: [
            bikeConfig.fitment[xKey],
            bikeConfig.fitment[yKey],
            bikeConfig.fitment[zKey],
          ] as [number, number, number],
          rot: [
            bikeConfig.fitment[rxKey] ?? 0,
            bikeConfig.fitment[ryKey] ?? 0,
            bikeConfig.fitment[rzKey] ?? 0,
          ] as [number, number, number],
          scale: [1, 1, 1] as [number, number, number],
        },
        onFieldChange: (field: 'pos' | 'rot' | 'scale', idx: number, val: number) => {
          if (field === 'scale' || !Number.isFinite(val)) return;
          if (field === 'pos') {
            const keys = [xKey, yKey, zKey] as const;
            updateFitmentAxis(keys[idx], Number(val.toFixed(3)));
          } else {
            const rotKeys = [rxKey, ryKey, rzKey] as const;
            const clamped = Math.max(-180, Math.min(180, Number(val.toFixed(1))));
            updateFitmentAxis(rotKeys[idx], clamped);
          }
        },
        onReset: () => {
          onUpdateBikeConfigRef.current({
            ...bikeConfigRef.current,
            fitment: {
              ...bikeConfigRef.current.fitment,
              [xKey]: 0,
              [yKey]: 0,
              [zKey]: 0,
              [rxKey]: 0,
              [ryKey]: 0,
              [rzKey]: 0,
            },
          });
        },
      };
    }

    if (selection.kind === 'part' && selection.part === 'fork') {
      return {
        title: 'Front Fork Fitment',
        subtitle: 'Move, rotate, & resize the front fork assembly',
        allowRotScale: true,
        allowScale: true,
        posRange: { min: -2.5, max: 2.5, step: 0.001 },
        scaleRange: { min: 0.5, max: 2.0, step: 0.001 },
        rotRange: { min: -180, max: 180, step: 0.1 },
        tx: {
          pos: [bikeConfig.fitment.forkX, bikeConfig.fitment.forkY, bikeConfig.fitment.forkZ],
          rot: [bikeConfig.fitment.forkRotX, bikeConfig.fitment.forkRotY, bikeConfig.fitment.forkRotZ],
          scale: [bikeConfig.fitment.forkScaleX, bikeConfig.fitment.forkScaleY, bikeConfig.fitment.forkScaleZ],
        },
        onFieldChange: (field: 'pos' | 'rot' | 'scale', idx: number, val: number) => {
          if (!Number.isFinite(val)) return;
          const nextFit = { ...bikeConfigRef.current.fitment };
          if (field === 'pos') {
            const keys = ['forkX', 'forkY', 'forkZ'] as const;
            nextFit[keys[idx]] = Number(val.toFixed(3));
          } else if (field === 'rot') {
            const keys = ['forkRotX', 'forkRotY', 'forkRotZ'] as const;
            nextFit[keys[idx]] = Number(val.toFixed(2));
          } else if (field === 'scale') {
            const keys = ['forkScaleX', 'forkScaleY', 'forkScaleZ'] as const;
            nextFit[keys[idx]] = Math.max(0.1, Number(val.toFixed(3)));
          }
          onUpdateBikeConfigRef.current({
            ...bikeConfigRef.current,
            fitment: nextFit,
          });
        },
        onReset: () => {
          onUpdateBikeConfigRef.current({
            ...bikeConfigRef.current,
            fitment: {
              ...bikeConfigRef.current.fitment,
              forkX: 0,
              forkY: 0,
              forkZ: 0,
              forkRotX: 0,
              forkRotY: 0,
              forkRotZ: 0,
              forkScaleX: 1,
              forkScaleY: 1,
              forkScaleZ: 1,
            },
          });
        },
      };
    }

    if (
      selection.kind === 'part' &&
      (selection.part === 'handlebar' ||
        selection.part === 'leftBrakeLever' ||
        selection.part === 'rightBrakeLever' ||
        selection.part === 'shifter')
    ) {
      const prefix = selection.part;
      const xKey = `${prefix}X` as keyof FitmentConfig;
      const yKey = `${prefix}Y` as keyof FitmentConfig;
      const zKey = `${prefix}Z` as keyof FitmentConfig;
      const rxKey = `${prefix}RotX` as keyof FitmentConfig;
      const ryKey = `${prefix}RotY` as keyof FitmentConfig;
      const rzKey = `${prefix}RotZ` as keyof FitmentConfig;
      const meta =
        prefix === 'handlebar'
          ? {
              title: 'Handlebar Placement',
              subtitle: 'Move & angle handlebar — brake levers & shifter move together',
            }
          : prefix === 'leftBrakeLever'
          ? {
              title: 'Left Brake Lever',
              subtitle: 'Adjust position & tilt on handlebar; front hose stretches smoothly',
            }
          : prefix === 'rightBrakeLever'
          ? {
              title: 'Right Brake Lever',
              subtitle: 'Adjust position & tilt on handlebar; rear hose stretches smoothly',
            }
          : {
              title: 'XT Trigger Shifter',
              subtitle: 'Adjust position & tilt on handlebar; shift housing stretches smoothly',
            };

      return {
        title: meta.title,
        subtitle: meta.subtitle,
        allowRotScale: true,
        allowScale: false,
        posRange: { min: -2.5, max: 2.5, step: 0.001 },
        scaleRange: { min: 1, max: 1, step: 0.001 },
        rotRange: { min: -180, max: 180, step: 0.1 },
        tx: {
          pos: [bikeConfig.fitment[xKey], bikeConfig.fitment[yKey], bikeConfig.fitment[zKey]] as [
            number,
            number,
            number
          ],
          rot: [bikeConfig.fitment[rxKey], bikeConfig.fitment[ryKey], bikeConfig.fitment[rzKey]] as [
            number,
            number,
            number
          ],
          scale: [1, 1, 1] as [number, number, number],
        },
        onFieldChange: (field: 'pos' | 'rot' | 'scale', idx: number, val: number) => {
          if (!Number.isFinite(val)) return;
          if (field === 'pos') {
            const keys = [xKey, yKey, zKey] as const;
            updateFitmentAxis(keys[idx], Number(val.toFixed(3)));
          } else if (field === 'rot') {
            const keys = [rxKey, ryKey, rzKey] as const;
            updateFitmentAxis(keys[idx], Number(val.toFixed(2)));
          }
        },
        onReset: () => {
          onUpdateBikeConfigRef.current({
            ...bikeConfigRef.current,
            fitment: {
              ...bikeConfigRef.current.fitment,
              [xKey]: 0,
              [yKey]: 0,
              [zKey]: 0,
              [rxKey]: 0,
              [ryKey]: 0,
              [rzKey]: 0,
            },
          });
        },
      };
    }

    if (
      selection.kind === 'part' &&
      (selection.part === 'frontWheel' ||
        selection.part === 'rearWheel' ||
        selection.part === 'crankset' ||
        selection.part === 'saddle' ||
        selection.part === 'seatpostBase' ||
        selection.part === 'stem')
    ) {
      const isFront = selection.part === 'frontWheel';
      const isCrank = selection.part === 'crankset';
      const isSaddle = selection.part === 'saddle';
      const isSeatpostBase = selection.part === 'seatpostBase';
      const isStem = selection.part === 'stem';
      const xKey = isStem
        ? 'stemX'
        : isSeatpostBase
        ? 'seatpostBaseX'
        : isSaddle
        ? 'saddleX'
        : isCrank
        ? 'crankX'
        : isFront
        ? 'frontWheelX'
        : 'rearWheelX';
      const yKey = isStem
        ? 'stemY'
        : isSeatpostBase
        ? 'seatpostBaseY'
        : isSaddle
        ? 'saddleY'
        : isCrank
        ? 'crankY'
        : isFront
        ? 'frontWheelY'
        : 'rearWheelY';
      const zKey = isStem
        ? 'stemZ'
        : isSeatpostBase
        ? 'seatpostBaseZ'
        : isSaddle
        ? 'saddleZ'
        : isCrank
        ? 'crankZ'
        : isFront
        ? 'frontWheelZ'
        : 'rearWheelZ';
      return {
        title: isStem
          ? 'Stem Placement'
          : isSeatpostBase
          ? 'Seatpost Bottom'
          : isSaddle
          ? 'Saddle & Seatpost'
          : isCrank
          ? 'Crankset & BB Fitment'
          : isFront
          ? 'Front Wheel Fitment'
          : 'Rear Wheel Fitment',
        subtitle: isStem
          ? 'Move Stem_1 (X/Y/Z) to align cleanly with the headtube steerer & handlebars'
          : isSeatpostBase
          ? 'Move bottom of seatpost (X/Y/Z) to align cleanly with the frame seatclamp'
          : isSaddle
          ? 'Set ride height (Y) & fore/aft setback (Z) — character rig auto-adjusts'
          : isCrank
          ? 'Move crankset XYZ — fixed-pitch chain links auto-add/remove & stay connected'
          : isFront
          ? 'Drag X/Y/Z gizmo arrows to align front wheel offset'
          : 'Drag rear wheel closer/farther — chain automatically adjusts link count',
        allowRotScale: false,
        posRange: { min: -0.25, max: 0.25, step: 0.001 },
        scaleRange: { min: 1, max: 1, step: 0.001 },
        rotRange: { min: 0, max: 0, step: 0.001 },
        tx: {
          pos: [bikeConfig.fitment[xKey], bikeConfig.fitment[yKey], bikeConfig.fitment[zKey]] as [
            number,
            number,
            number
          ],
          scale: [1, 1, 1] as [number, number, number],
          rot: [0, 0, 0] as [number, number, number],
        },
        onFieldChange: (field: 'pos' | 'rot' | 'scale', idx: number, val: number) => {
          if (field !== 'pos') return;
          const keys = [xKey, yKey, zKey] as const;
          updateFitmentAxis(keys[idx], val);
        },
        onReset: () => {
          onUpdateBikeConfigRef.current({
            ...bikeConfigRef.current,
            fitment: {
              ...bikeConfigRef.current.fitment,
              [xKey]: 0,
              [yKey]: 0,
              [zKey]: 0,
            },
          });
        },
      };
    }

    // Frame Assembly (fitment + optional custom chassis scale/rot)
    const ct = activeFrame?.chassisTransform ?? createIdentityTubeTransform();
    const isCustomFixie = bikeConfig.category === 'fixie' && bikeConfig.frameset === 'custom';
    return {
      title: 'Frame Assembly',
      subtitle: isCustomFixie
        ? 'Global Fitment XYZ + Custom Chassis Scale/Rot'
        : 'Global Frame Fitment XYZ Offset',
      allowRotScale: isCustomFixie,
      posRange: { min: -0.25, max: 0.25, step: 0.001 },
      scaleRange: { min: 0.25, max: 2.5, step: 0.001 },
      rotRange: { min: -90, max: 90, step: 0.001 },
      tx: {
        pos: [
          bikeConfig.fitment.frameX + (isCustomFixie ? ct.pos[0] : 0),
          bikeConfig.fitment.frameY + (isCustomFixie ? ct.pos[1] : 0),
          bikeConfig.fitment.frameZ + (isCustomFixie ? ct.pos[2] : 0),
        ] as [number, number, number],
        scale: isCustomFixie ? ct.scale : ([1, 1, 1] as [number, number, number]),
        rot: isCustomFixie ? ct.rot : ([0, 0, 0] as [number, number, number]),
      },
      onFieldChange: (field: 'pos' | 'rot' | 'scale', idx: number, val: number) => {
        if (field === 'pos') {
          const keys = ['frameX', 'frameY', 'frameZ'] as const;
          if (isCustomFixie) {
            updateFitmentAxis(keys[idx], val - ct.pos[idx]);
          } else {
            updateFitmentAxis(keys[idx], val);
          }
        } else if (isCustomFixie) {
          updateActiveFrame((f) => {
            const nextCt = { ...f.chassisTransform };
            nextCt[field] = [...nextCt[field]] as [number, number, number];
            nextCt[field][idx] = val;
            return { ...f, chassisTransform: normalizeTubeTransform(nextCt) };
          });
        }
      },
      onReset: () => {
        onUpdateBikeConfig({
          ...bikeConfig,
          fitment: {
            ...bikeConfig.fitment,
            frameX: 0,
            frameY: 0,
            frameZ: 0,
          },
        });
        if (isCustomFixie) {
          updateActiveFrame((f) => ({
            ...f,
            chassisTransform: createIdentityTubeTransform(),
          }));
        }
      },
    };
  })();

  const outlinerPanel = (
    <div className="flex flex-col h-full overflow-y-auto p-3 space-y-4">
      {/* Saved Custom Builds & Duplicate Existing Framesets */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
            Studio Projects ({framesList.length})
          </span>
          <button
            type="button"
            onClick={handleCreateNewFrame}
            className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer flex items-center gap-0.5"
          >
            <Plus className="w-3 h-3" /> New
          </button>
        </div>

        <div className="flex items-center gap-1 bg-stone-950/80 border border-stone-800 rounded-lg p-1">
          <select
            aria-label="Duplicate stock frameset"
            value={duplicateStockId}
            onChange={(e) => setDuplicateStockId(e.target.value as Exclude<FramesetId, 'custom'>)}
            className="flex-1 min-w-0 bg-stone-900 border border-stone-700 rounded px-1.5 py-1 text-[10px] text-stone-200 focus:outline-none cursor-pointer"
          >
            {FRAMESETS.filter((fs) => fs.id !== 'custom').map((fs) => (
              <option key={fs.id} value={fs.id}>
                {fs.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleDuplicateStockFrame(duplicateStockId)}
            title="Duplicate this stock frameset to edit its tubes & decals"
            className="px-2 py-1 rounded bg-amber-400/20 hover:bg-amber-400/30 border border-amber-500/50 text-[10px] font-semibold text-amber-300 cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1"
          >
            <Copy className="w-3 h-3" /> Clone
          </button>
        </div>

        <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
          {framesList.map((f) => {
            const active = f.id === activeFrame?.id;
            return (
              <div
                key={f.id}
                onClick={() => {
                  setSelectedFrameId(f.id);
                  onSelectCustomFrameRef.current(f.id);
                }}
                className={`px-2 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-stone-800 border-amber-400 text-stone-100'
                    : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                }`}
              >
                <span className="truncate font-medium flex-1">{f.name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Duplicate ${f.name}`}
                    title={`Duplicate ${f.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDuplicateCustomFrame(f);
                    }}
                    className="text-stone-400 hover:text-amber-300 cursor-pointer p-0.5"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  {framesList.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Delete ${f.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteFrame(f.id);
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

      {/* Bike Fitment Nodes */}
      <div className="space-y-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
          Bike, Saddle &amp; Wheel Fitment
        </div>
        {(
          [
            { part: 'frame', label: 'Frame Assembly', badge: 'XYZ' },
            { part: 'fork', label: 'Front Fork', badge: 'XYZ/ROT' },
            { part: 'stem', label: 'Stem Placement', badge: 'LOCKED' },
            { part: 'handlebar', label: 'Handlebar', badge: 'XYZ/ROT' },
            { part: 'saddle', label: 'Saddle & Seatpost', badge: 'HEIGHT' },
            { part: 'seatpostBase', label: 'Seatpost Bottom', badge: 'CLAMP' },
            { part: 'crankset', label: 'Crankset & BB', badge: 'CHAIN' },
            { part: 'frontWheel', label: 'Front Wheel', badge: 'FIT' },
            { part: 'rearWheel', label: 'Rear Wheel', badge: 'CHAIN' },
          ] as const
        ).map((item) => {
          const isStemLocked = item.part === 'stem';
          const isSelected = !isStemLocked && selection.kind === 'part' && selection.part === item.part;
          return (
            <button
              key={item.part}
              type="button"
              disabled={isStemLocked}
              onClick={() => {
                if (isStemLocked) return;
                if (item.part === 'saddle' && !riderManualToggleRef.current) {
                  setShowRider(true);
                }
                setSelection({ kind: 'part', part: item.part });
                setMobilePane('viewport');
              }}
              className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between transition-colors ${
                isStemLocked
                  ? 'bg-stone-950/30 text-stone-500 border border-stone-800/50 cursor-not-allowed'
                  : isSelected
                  ? 'bg-amber-400 text-stone-950 font-semibold cursor-pointer'
                  : 'bg-stone-950/60 text-stone-300 hover:bg-stone-800 border border-stone-800/80 cursor-pointer'
              }`}
            >
              <span>{item.label}</span>
              <span className="text-[10px] opacity-75">{item.badge}</span>
            </button>
          );
        })}
      </div>

      {/* MTB Cockpit Controls & Editable Bezier Cable Endpoints */}
      {bikeConfig.category === 'mtb' && (
        <>
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Cockpit Levers &amp; Shifter
            </div>
            {(
              [
                { part: 'leftBrakeLever', label: 'Left Brake Lever', badge: 'XYZ/ROT' },
                { part: 'rightBrakeLever', label: 'Right Brake Lever', badge: 'XYZ/ROT' },
                { part: 'shifter', label: 'XT Shifter Pod', badge: 'XYZ/ROT' },
              ] as const
            ).map((item) => {
              const isSelected = selection.kind === 'part' && selection.part === item.part;
              return (
                <button
                  key={item.part}
                  type="button"
                  onClick={() => {
                    setSelection({ kind: 'part', part: item.part });
                    setMobilePane('viewport');
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400 text-stone-950 font-semibold'
                      : 'bg-stone-950/60 text-stone-300 hover:bg-stone-800 border border-stone-800/80'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="text-[10px] opacity-75">{item.badge}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Cable Endpoints (Bezier)
            </div>
            {CABLE_END_KEYS.map((key) => {
              const meta = CABLE_END_META[key];
              const isSelected = selection.kind === 'cableEnd' && selection.key === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setSelection({ kind: 'cableEnd', key });
                    setMobilePane('viewport');
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400 text-stone-950 font-semibold'
                      : 'bg-stone-950/60 text-stone-300 hover:bg-stone-800 border border-stone-800/80'
                  }`}
                >
                  <span className="truncate pr-1">{meta.label}</span>
                  <span className="text-[10px] opacity-75 shrink-0">{meta.badge}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Individual Frame Tubes (for Fixie Custom Frameset) */}
      {bikeConfig.category === 'fixie' && (
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Frame Tubes
            </span>
            {bikeConfig.frameset !== 'custom' && activeFrame && (
              <button
                type="button"
                onClick={() =>
                  onUpdateBikeConfig({
                    ...bikeConfig,
                    frameset: 'custom',
                    customFrameId: activeFrame.id,
                  })
                }
                className="text-[10px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
              >
                Use Custom
              </button>
            )}
          </div>
          <div className="space-y-1">
            {FRAME_TUBE_LABELS.map((t) => {
              const isSelected = selection.kind === 'tube' && selection.key === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    setSelection({ kind: 'tube', key: t.key });
                    setMobilePane('viewport');
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400 text-stone-950 font-semibold'
                      : 'bg-stone-950/60 text-stone-300 hover:bg-stone-800 border border-stone-800/80'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="text-[10px] opacity-70">TUBE</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Added 3D Primitive Figures */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
            Added 3D Figures ({activeFrame?.primitives.length ?? 0})
          </span>
        </div>
        {(activeFrame?.primitives ?? []).length === 0 ? (
          <p className="text-[11px] text-stone-500 bg-stone-950/60 border border-stone-800/70 rounded-lg p-2.5 leading-snug">
            Use the toolbar (+ Cube, + Cylinder, + Sphere...) to add 3D shapes to the frame or wheels.
          </p>
        ) : (
          <div className="space-y-1">
            {(activeFrame?.primitives ?? []).map((prim) => {
              const isSelected = selection.kind === 'primitive' && selection.id === prim.id;
              const badge =
                PRIMITIVE_PARENT_OPTIONS.find((o) => o.value === prim.parentPart)?.badge ?? 'FRAME';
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
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`text-[9px] font-bold px-1 py-0.5 rounded ${
                        isSelected ? 'bg-stone-950/20 text-stone-950' : 'bg-stone-800 text-stone-400'
                      }`}
                    >
                      {badge}
                    </span>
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
      {/* Selection Banner */}
      <div className="p-2.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 truncate">
              {inspectorInfo.title}
            </h3>
            <p className="text-[11px] text-stone-400 leading-snug">{inspectorInfo.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={inspectorInfo.onReset}
            title="Reset selected transform"
            className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {selectedPrimitive && (
          <div className="flex items-center gap-1.5 pt-1.5 border-t border-stone-800/80">
            <button
              type="button"
              onClick={() => handleDuplicatePrimitive(selectedPrimitive.id)}
              className="flex-1 py-1 px-2 rounded-md bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[11px] font-semibold text-stone-200 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" /> Duplicate
            </button>
            <button
              type="button"
              onClick={() => handleDeletePrimitive(selectedPrimitive.id)}
              className="flex-1 py-1 px-2 rounded-md bg-red-950/50 hover:bg-red-900/60 border border-red-800/70 text-[11px] font-semibold text-red-300 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Delete
            </button>
          </div>
        )}
      </div>

      {/* Selected Primitive Specific Properties: Name, Parent, Shape, Material & Color */}
      {selectedPrimitive && (
        <div className="space-y-2 bg-stone-950/60 border border-stone-800 rounded-xl p-2.5">
          <label className="block text-[11px] font-semibold text-stone-300">
            Figure Name
            <input
              type="text"
              maxLength={28}
              value={selectedPrimitive.name}
              onChange={(e) => {
                const val = e.target.value;
                updateActiveFrame((f) => ({
                  ...f,
                  primitives: f.primitives.map((p) =>
                    p.id === selectedPrimitive.id ? { ...p, name: val } : p
                  ),
                }));
              }}
              className="mt-1 w-full px-2.5 py-1.5 bg-stone-900 border border-stone-700 rounded-lg text-xs text-stone-100 focus:outline-none focus:border-amber-400"
            />
          </label>

          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-stone-300">Attach To</span>
            <div className="grid grid-cols-3 gap-1">
              {PRIMITIVE_PARENT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    updateActiveFrame((f) => ({
                      ...f,
                      primitives: f.primitives.map((p) =>
                        p.id === selectedPrimitive.id
                          ? {
                              ...p,
                              parentPart: opt.value,
                              transform: {
                                ...p.transform,
                                pos: opt.value === 'frame' ? [0, 0.7, 0] : [0, 0, 0],
                              },
                            }
                          : p
                      ),
                    }));
                  }}
                  className={`py-1.5 px-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                    selectedPrimitive.parentPart === opt.value
                      ? 'bg-amber-400 border-amber-400 text-stone-950'
                      : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                  }`}
                >
                  {opt.badge}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-stone-300">3D Shape</span>
            <div className="grid grid-cols-3 gap-1">
              {PRIMITIVE_SHAPE_OPTIONS.map((opt) => (
                <button
                  key={opt.shape}
                  type="button"
                  onClick={() => {
                    updateActiveFrame((f) => ({
                      ...f,
                      primitives: f.primitives.map((p) =>
                        p.id === selectedPrimitive.id ? { ...p, shape: opt.shape } : p
                      ),
                    }));
                  }}
                  className={`py-1 px-1.5 text-[11px] font-semibold rounded-md border flex items-center justify-center gap-1 cursor-pointer ${
                    selectedPrimitive.shape === opt.shape
                      ? 'bg-amber-400 border-amber-400 text-stone-950'
                      : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                  }`}
                >
                  {renderShapeIcon(opt.shape)}
                  <span>{opt.short}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-stone-300">Material Finish</span>
            <div className="grid grid-cols-2 gap-1">
              {PRIMITIVE_MATERIAL_OPTIONS.map((mat) => (
                <button
                  key={mat.value}
                  type="button"
                  onClick={() => {
                    updateActiveFrame((f) => ({
                      ...f,
                      primitives: f.primitives.map((p) =>
                        p.id === selectedPrimitive.id ? { ...p, materialStyle: mat.value } : p
                      ),
                    }));
                  }}
                  className={`py-1 px-2 text-[11px] font-semibold rounded-md border cursor-pointer ${
                    selectedPrimitive.materialStyle === mat.value
                      ? 'bg-amber-400 border-amber-400 text-stone-950'
                      : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                  }`}
                >
                  {mat.label}
                </button>
              ))}
            </div>
          </div>

          {selectedPrimitive.materialStyle === 'custom' && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-stone-300">Figure Color</span>
              <div className="flex flex-wrap gap-1.5">
                {PRIMITIVE_COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Color ${hex}`}
                    onClick={() => {
                      updateActiveFrame((f) => ({
                        ...f,
                        primitives: f.primitives.map((p) =>
                          p.id === selectedPrimitive.id ? { ...p, color: hex } : p
                        ),
                      }));
                    }}
                    style={{ backgroundColor: hex }}
                    className={`w-6 h-6 rounded-md border cursor-pointer ${
                      selectedPrimitive.color.toLowerCase() === hex.toLowerCase()
                        ? 'border-amber-400 ring-2 ring-amber-400/50'
                        : 'border-stone-600'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Ride Height Quick Control (Saddle & Seatpost + Auto Rider Fit) */}
      <div className="space-y-2 bg-stone-950/70 border border-stone-800 rounded-xl p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 block">
              Ride Height (Saddle &amp; Seatpost)
            </span>
            <span className="text-[10px] text-stone-400">
              {Math.round(bikeConfig.fitment.saddleY * 1000) >= 0 ? '+' : ''}
              {Math.round(bikeConfig.fitment.saddleY * 1000)} mm · Rider rig auto-adjusts
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              riderManualToggleRef.current = true;
              setShowRider((v) => !v);
            }}
            className={`px-2 py-1 text-[11px] font-semibold rounded-md border flex items-center gap-1 cursor-pointer transition-colors ${
              showRider
                ? 'bg-amber-400 border-amber-400 text-stone-950'
                : 'bg-stone-900 border-stone-700 text-stone-300 hover:text-white'
            }`}
          >
            <User className="w-3 h-3" />
            <span>{showRider ? 'Rider On' : 'Show Rider'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-4 text-[11px] font-bold text-emerald-400">H</span>
          <input
            aria-label="Ride Height (m)"
            type="range"
            min={-0.25}
            max={0.25}
            step={0.002}
            value={bikeConfig.fitment.saddleY}
            onChange={(e) => {
              if (!riderManualToggleRef.current) {
                setShowRider(true);
              }
              updateFitmentAxis('saddleY', Number(e.target.value));
            }}
            className="flex-1 accent-amber-400 cursor-pointer"
          />
          <PrecisionNumberInput
            ariaLabel="Ride Height Value"
            step={0.002}
            min={-0.25}
            max={0.25}
            value={bikeConfig.fitment.saddleY}
            onChange={(v) => {
              if (!riderManualToggleRef.current) {
                setShowRider(true);
              }
              updateFitmentAxis('saddleY', v);
            }}
            className="w-20 px-1.5 py-0.5 text-[11px] font-mono-num bg-stone-900 border border-stone-700 rounded text-stone-100 text-right"
          />
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {!(selection.kind === 'part' && selection.part === 'saddle') && (
            <button
              type="button"
              onClick={() => {
                if (!riderManualToggleRef.current) {
                  setShowRider(true);
                }
                setSelection({ kind: 'part', part: 'saddle' });
              }}
              className="w-full py-1 text-[11px] font-semibold rounded-md bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 cursor-pointer"
            >
              Place Saddle &amp; Seatpost with 3D Gizmo
            </button>
          )}
          {!(selection.kind === 'part' && selection.part === 'seatpostBase') && (
            <button
              type="button"
              onClick={() => {
                setSelection({ kind: 'part', part: 'seatpostBase' });
              }}
              className="w-full py-1 text-[11px] font-semibold rounded-md bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 cursor-pointer"
            >
              Align Seatpost Bottom with Seatclamp
            </button>
          )}
        </div>
      </div>

      {/* Transform XYZ Controls (Position, Rotation, Scale) */}
      <div className="space-y-2 bg-stone-950/60 border border-stone-800 rounded-xl p-2.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-300">
              Position (X, Y, Z m)
            </span>
          </div>
          {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
            <div key={`pos-${axis}`} className="flex items-center gap-2">
              <span
                className={`w-4 text-[11px] font-bold ${
                  idx === 0 ? 'text-red-400' : idx === 1 ? 'text-emerald-400' : 'text-sky-400'
                }`}
              >
                {axis}
              </span>
              <input
                type="range"
                min={inspectorInfo.posRange.min}
                max={inspectorInfo.posRange.max}
                step={inspectorInfo.posRange.step}
                value={inspectorInfo.tx.pos[idx]}
                onChange={(e) => inspectorInfo.onFieldChange('pos', idx, Number(e.target.value))}
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <PrecisionNumberInput
                ariaLabel={`Position ${axis}`}
                step={0.001}
                min={inspectorInfo.posRange.min}
                max={inspectorInfo.posRange.max}
                value={inspectorInfo.tx.pos[idx]}
                onChange={(v) => inspectorInfo.onFieldChange('pos', idx, v)}
                className="w-20 px-1.5 py-0.5 text-[11px] font-mono-num bg-stone-900 border border-stone-700 rounded text-stone-100 text-right"
              />
            </div>
          ))}
        </div>

        {inspectorInfo.allowRotScale && (
          <>
            <div className="space-y-1.5 pt-2 border-t border-stone-800/80">
              <span className="text-[11px] font-bold uppercase tracking-wider text-stone-300">
                Rotation (X, Y, Z °)
              </span>
              {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                <div key={`rot-${axis}`} className="flex items-center gap-2">
                  <span
                    className={`w-4 text-[11px] font-bold ${
                      idx === 0 ? 'text-red-400' : idx === 1 ? 'text-emerald-400' : 'text-sky-400'
                    }`}
                  >
                    {axis}
                  </span>
                  <input
                    type="range"
                    min={inspectorInfo.rotRange.min}
                    max={inspectorInfo.rotRange.max}
                    step={inspectorInfo.rotRange.step}
                    value={inspectorInfo.tx.rot[idx]}
                    onChange={(e) =>
                      inspectorInfo.onFieldChange('rot', idx, Number(e.target.value))
                    }
                    className="flex-1 accent-amber-400 cursor-pointer"
                  />
                  <PrecisionNumberInput
                    ariaLabel={`Rotation ${axis}`}
                    step={0.001}
                    min={inspectorInfo.rotRange.min}
                    max={inspectorInfo.rotRange.max}
                    value={inspectorInfo.tx.rot[idx]}
                    onChange={(v) => inspectorInfo.onFieldChange('rot', idx, v)}
                    className="w-20 px-1.5 py-0.5 text-[11px] font-mono-num bg-stone-900 border border-stone-700 rounded text-stone-100 text-right"
                  />
                </div>
              ))}
            </div>

            {((inspectorInfo as { allowScale?: boolean }).allowScale ?? inspectorInfo.allowRotScale) && (
              <div className="space-y-1.5 pt-2 border-t border-stone-800/80">
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-300">
                  Scale (X, Y, Z ×)
                </span>
                {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                  <div key={`scale-${axis}`} className="flex items-center gap-2">
                    <span
                      className={`w-4 text-[11px] font-bold ${
                        idx === 0 ? 'text-red-400' : idx === 1 ? 'text-emerald-400' : 'text-sky-400'
                      }`}
                    >
                      {axis}
                    </span>
                    <input
                      type="range"
                      min={inspectorInfo.scaleRange.min}
                      max={inspectorInfo.scaleRange.max}
                      step={inspectorInfo.scaleRange.step}
                      value={inspectorInfo.tx.scale[idx]}
                      onChange={(e) =>
                        inspectorInfo.onFieldChange('scale', idx, Number(e.target.value))
                      }
                      className="flex-1 accent-amber-400 cursor-pointer"
                    />
                    <PrecisionNumberInput
                      ariaLabel={`Scale ${axis}`}
                      step={0.001}
                      min={inspectorInfo.scaleRange.min}
                      max={inspectorInfo.scaleRange.max}
                      value={inspectorInfo.tx.scale[idx]}
                      onChange={(v) => inspectorInfo.onFieldChange('scale', idx, v)}
                      className="w-20 px-1.5 py-0.5 text-[11px] font-mono-num bg-stone-900 border border-stone-700 rounded text-stone-100 text-right"
                    />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Frame Name & Global Fitment Reset */}
      {activeFrame && (
        <div className="space-y-2.5 bg-stone-950/60 border border-stone-800 rounded-xl p-3">
          <label className="block text-[11px] font-semibold text-stone-300">
            Project Name
            <input
              type="text"
              maxLength={32}
              value={activeFrame.name}
              onChange={(e) => {
                const val = e.target.value;
                updateActiveFrame((f) => ({ ...f, name: val }));
              }}
              className="mt-1 w-full px-2.5 py-1.5 bg-stone-900 border border-stone-700 rounded-lg text-xs text-stone-100 focus:outline-none focus:border-amber-400"
            />
          </label>
          <button
            type="button"
            onClick={() =>
              onUpdateBikeConfig({
                ...bikeConfig,
                fitment: { ...DEFAULT_FITMENT },
              })
            }
            className="w-full py-1.5 text-[11px] font-semibold rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 cursor-pointer"
          >
            Reset All Wheel & Frame Fitment
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div
      data-testid="frame-builder-studio"
      className="fixed inset-0 z-50 flex flex-col bg-stone-950 text-stone-100 select-none"
    >
      {/* Top Studio Header & Blender Toolbar */}
      <div className="px-3 sm:px-4 py-2.5 bg-stone-900 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-stone-100 leading-tight">
              3D Frame & Fitment Studio
            </h2>
            <p className="text-[11px] text-stone-400 hidden sm:block">
              Click parts in 3D, drag gizmo arrows/rings, or add shapes to frame & wheels
            </p>
          </div>
        </div>

        {/* Center: Transform Gizmo Mode + Add 3D Shape Bar */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Mode Switcher: Move / Rotate / Scale */}
          <div
            role="group"
            aria-label="Transform Gizmo Mode"
            className="flex items-center bg-stone-950 border border-stone-800 rounded-lg p-0.5"
          >
            <button
              type="button"
              onClick={() => setGizmoMode('translate')}
              title="Move (G)"
              className={`px-2 py-1 text-xs font-semibold rounded-md flex items-center gap-1 cursor-pointer ${
                gizmoMode === 'translate'
                  ? 'bg-amber-400 text-stone-950'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Move</span>
            </button>
            <button
              type="button"
              disabled={isWheelsOnlyTranslate}
              onClick={() => setGizmoMode('rotate')}
              title="Rotate (R)"
              className={`px-2 py-1 text-xs font-semibold rounded-md flex items-center gap-1 ${
                isWheelsOnlyTranslate
                  ? 'text-stone-600 cursor-not-allowed'
                  : gizmoMode === 'rotate'
                  ? 'bg-amber-400 text-stone-950 cursor-pointer'
                  : 'text-stone-300 hover:text-white cursor-pointer'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Rotate</span>
            </button>
            <button
              type="button"
              disabled={isScaleDisabled}
              onClick={() => setGizmoMode('scale')}
              title="Scale (S)"
              className={`px-2 py-1 text-xs font-semibold rounded-md flex items-center gap-1 ${
                isScaleDisabled
                  ? 'text-stone-600 cursor-not-allowed'
                  : gizmoMode === 'scale'
                  ? 'bg-amber-400 text-stone-950 cursor-pointer'
                  : 'text-stone-300 hover:text-white cursor-pointer'
              }`}
            >
              <Expand className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Scale</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setGizmoSpace((s) => (s === 'local' ? 'world' : 'local'))}
            className="px-2 py-1 text-xs font-semibold rounded-lg bg-stone-950 border border-stone-800 text-stone-300 hover:text-white cursor-pointer"
          >
            {gizmoSpace === 'local' ? 'Local' : 'World'}
          </button>

          <button
            type="button"
            aria-pressed={showRider}
            onClick={() => {
              riderManualToggleRef.current = true;
              setShowRider((v) => !v);
            }}
            title="Toggle character rig preview to check fitment & ride height"
            className={`px-2.5 py-1 text-xs font-semibold rounded-lg border flex items-center gap-1 cursor-pointer transition-colors ${
              showRider
                ? 'bg-amber-400 border-amber-400 text-stone-950 font-bold'
                : 'bg-stone-950 border-stone-800 text-stone-300 hover:text-white'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{showRider ? 'Rider On' : 'Rider'}</span>
          </button>

          {/* Add Primitive Target + Buttons */}
          <div className="flex items-center gap-1 bg-stone-950 border border-stone-800 rounded-lg px-1.5 py-0.5">
            <select
              aria-label="Attach new 3D figure to"
              value={addParentPart}
              onChange={(e) => setAddParentPart(e.target.value as PrimitiveParentPart)}
              className="bg-stone-900 text-amber-400 text-[11px] font-semibold px-1.5 py-1 rounded border border-stone-700 focus:outline-none cursor-pointer"
            >
              {PRIMITIVE_PARENT_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  +{p.badge}
                </option>
              ))}
            </select>
            {PRIMITIVE_SHAPE_OPTIONS.map((opt) => (
              <button
                key={opt.shape}
                type="button"
                data-add-shape={opt.shape}
                onClick={() => handleAddPrimitive(opt.shape)}
                title={`Add ${opt.label} to ${addParentPart}`}
                className="px-1.5 py-1 text-[11px] font-semibold rounded bg-stone-800 hover:bg-stone-700 text-stone-200 flex items-center gap-1 cursor-pointer transition-colors"
              >
                {renderShapeIcon(opt.shape)}
                <span className="hidden lg:inline">{opt.short}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-bold rounded-lg bg-amber-400 text-stone-950 hover:bg-amber-300 transition-colors cursor-pointer"
          >
            Done & Apply
          </button>
        </div>
      </div>

      {/* Main 3-Pane Studio Workspace */}
      <div className="flex-1 min-h-0 flex relative">
        {/* Left Scene Outliner (Desktop) */}
        <aside className="hidden md:flex w-56 lg:w-60 bg-stone-900 border-r border-stone-800 flex-col shrink-0">
          {outlinerPanel}
        </aside>

        {/* Center Interactive 3D Viewport */}
        <div
          className={`flex-1 relative min-w-0 min-h-0 bg-stone-950 ${
            mobilePane !== 'viewport' ? 'hidden md:block' : 'block'
          }`}
        >
          <div ref={viewportRef} data-testid="studio-viewport" className="w-full h-full" />

          {/* Subtle Blender Shortcuts Hint */}
          <div className="pointer-events-none absolute top-3 left-3 text-[11px] text-stone-300 bg-stone-900/90 border border-stone-800 rounded-lg px-2.5 py-1.5">
            Drag gizmo arrows · Click any part/wheel · Orbit drag ·{' '}
            <span className="text-amber-400 font-semibold">G</span> Move ·{' '}
            <span className="text-amber-400 font-semibold">R</span> Rotate ·{' '}
            <span className="text-amber-400 font-semibold">S</span> Scale
          </div>

          {/* Camera Preset Snap Buttons */}
          <div className="absolute bottom-3 left-3 flex items-center gap-1 bg-stone-900/90 border border-stone-800 rounded-lg p-1">
            {(
              [
                { id: 'studio', label: '3/4' },
                { id: 'side', label: 'Side' },
                { id: 'front', label: 'Front' },
                { id: 'top', label: 'Top' },
              ] as const
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => sceneCtxRef.current?.snapCamera(cam.id)}
                className="px-2 py-1 text-[11px] font-semibold rounded bg-stone-800 hover:bg-stone-700 text-stone-200 cursor-pointer"
              >
                {cam.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Overlay Panes when Outliner or Inspector tab picked */}
        {mobilePane === 'outliner' && (
          <div className="md:hidden flex-1 bg-stone-900 overflow-hidden">{outlinerPanel}</div>
        )}
        {mobilePane === 'inspector' && (
          <div className="md:hidden flex-1 bg-stone-900 overflow-hidden">{inspectorPanel}</div>
        )}

        {/* Right Properties Inspector (Desktop) */}
        <aside className="hidden md:flex w-64 lg:w-72 bg-stone-900 border-l border-stone-800 flex-col shrink-0">
          {inspectorPanel}
        </aside>
      </div>

      {/* Mobile Bottom Pane Switcher */}
      <div className="md:hidden flex items-center border-t border-stone-800 bg-stone-900 shrink-0">
        {(
          [
            { id: 'viewport', label: '3D Viewport' },
            { id: 'outliner', label: `Parts (${activeFrame?.primitives.length ?? 0})` },
            { id: 'inspector', label: 'Transform XYZ' },
          ] as const
        ).map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setMobilePane(tabItem.id)}
            className={`flex-1 py-2.5 text-xs font-semibold cursor-pointer ${
              mobilePane === tabItem.id
                ? 'bg-amber-400 text-stone-950'
                : 'text-stone-300 hover:bg-stone-800'
            }`}
          >
            {tabItem.label}
          </button>
        ))}
      </div>
    </div>
  );
};
