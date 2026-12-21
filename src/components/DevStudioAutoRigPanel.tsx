import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  autoDetectRigFromObject,
  inferModelFormatFromName,
  instantiateAutoRigCharacter,
  loadCharacterAssetObject,
  type AutoRiggedCharacterInstance,
} from '../game/customCharacterRig';
import {
  createDefaultAutoRigFingers,
  createDefaultAutoRigJoints,
  normalizeDevAutoRigCharacterSpec,
} from '../game/devStudioMath';
import type {
  DevAutoRigCharacterSpec,
  DevCharacterJointKey,
  DevClothingAttachment,
  DevFingerBoneName,
  DevPublicState,
  DevStudioState,
} from '../game/devStudioTypes';

interface DevStudioAutoRigPanelProps {
  studioState: DevStudioState;
  authHeaders: () => Record<string, string>;
  uploadRawAssetInChunks: (
    assetId: string,
    ext: string,
    rawData: Blob | ArrayBuffer | string
  ) => Promise<{ filename: string; payloadUrl: string }>;
  onStudioStateSync: (nextStudio: DevStudioState, nextPublic: DevPublicState) => void;
}

const JOINT_LABELS: Array<{ key: DevCharacterJointKey; label: string }> = [
  { key: 'head', label: 'Head Top' },
  { key: 'neck', label: 'Neck' },
  { key: 'chest', label: 'Chest' },
  { key: 'spine', label: 'Spine / Waist' },
  { key: 'hips', label: 'Hips / Pelvis' },
  { key: 'shoulderL', label: 'Left Shoulder' },
  { key: 'elbowL', label: 'Left Elbow' },
  { key: 'wristL', label: 'Left Wrist' },
  { key: 'shoulderR', label: 'Right Shoulder' },
  { key: 'elbowR', label: 'Right Elbow' },
  { key: 'wristR', label: 'Right Wrist' },
  { key: 'hipL', label: 'Left Hip' },
  { key: 'kneeL', label: 'Left Knee' },
  { key: 'ankleL', label: 'Left Ankle' },
  { key: 'hipR', label: 'Right Hip' },
  { key: 'kneeR', label: 'Right Knee' },
  { key: 'ankleR', label: 'Right Ankle' },
];

const FINGER_LIST: DevFingerBoneName[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];
const CLOTHING_SLOTS: Array<{ id: DevClothingAttachment['slot']; label: string }> = [
  { id: 'top', label: 'Top / Jersey' },
  { id: 'bottom', label: 'Bottom / Shorts' },
  { id: 'helmet', label: 'Helmet / Hat' },
  { id: 'gloves', label: 'Gloves' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'backpack', label: 'Backpack' },
  { id: 'accessory', label: 'Accessory' },
];

function makeNewBlankCharacter(): DevAutoRigCharacterSpec {
  const now = new Date().toISOString();
  return {
    id: `char-${Date.now().toString(36)}`,
    name: 'Custom Cyclist Rig',
    format: 'glb',
    payloadData: '',
    payloadUrl: '/models/cyclist.glb',
    scale: 1,
    rootOffset: [0, 0, 0],
    rootRotationDeg: [0, 0, 0],
    available: true,
    autoDetectedBones: [],
    joints: createDefaultAutoRigJoints(),
    fingers: createDefaultAutoRigFingers(),
    fingerCurlGrip: 0.72,
    clothing: [],
    createdAt: now,
    updatedAt: now,
  };
}

export const DevStudioAutoRigPanel: React.FC<DevStudioAutoRigPanelProps> = ({
  studioState,
  authHeaders,
  uploadRawAssetInChunks,
  onStudioStateSync,
}) => {
  const savedChars = studioState.autoRigCharacters ?? [];
  const [selectedId, setSelectedId] = useState<string>(() => savedChars[0]?.id ?? '');
  const [draft, setDraft] = useState<DevAutoRigCharacterSpec>(() =>
    savedChars[0]
      ? (normalizeDevAutoRigCharacterSpec(savedChars[0]) ?? makeNewBlankCharacter())
      : makeNewBlankCharacter()
  );
  const [rightSubTab, setRightSubTab] = useState<'joints' | 'fingers' | 'clothing'>('joints');
  const [activeJoint, setActiveJoint] = useState<DevCharacterJointKey>('wristL');
  const [fingerSide, setFingerSide] = useState<'L' | 'R'>('L');
  const [testPose, setTestPose] = useState<'ride' | 'sprint' | 'grip' | 'rest'>('ride');
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [newClothingSlot, setNewClothingSlot] = useState<DevClothingAttachment['slot']>('top');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const charFileRef = useRef<HTMLInputElement | null>(null);
  const clothFileRef = useRef<HTMLInputElement | null>(null);

  const activeSaved = useMemo(
    () => savedChars.find((c) => c.id === selectedId) ?? null,
    [savedChars, selectedId]
  );

  useEffect(() => {
    if (activeSaved) {
      const norm = normalizeDevAutoRigCharacterSpec(activeSaved);
      if (norm) setDraft(norm);
    }
  }, [activeSaved?.id, activeSaved?.updatedAt]);

  // 3D Live Auto-Rig + Skeleton + Grouped Clothing Preview
  useEffect(() => {
    const host = viewportRef.current;
    if (!host) return;
    let disposed = false;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(host.clientWidth || 640, host.clientHeight || 420);
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c0a09');

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.05,
      60
    );
    camera.position.set(1.35, 0.45, -1.65);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0.1, 0);
    controls.update();

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x292524, 1.35);
    const key = new THREE.DirectionalLight(0xfffbeb, 1.9);
    key.position.set(2.5, 4.0, -2.5);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rim.position.set(-2.5, 1.5, 2.2);
    scene.add(hemi, key, rim);

    const grid = new THREE.GridHelper(4, 16, 0x44403c, 0x1c1917);
    grid.position.y = -0.88;
    scene.add(grid);

    const charContainer = new THREE.Group();
    scene.add(charContainer);
    let currentInst: AutoRiggedCharacterInstance | null = null;
    let currentOverlay: THREE.Group | null = null;

    const applyPreviewPose = (inst: AutoRiggedCharacterInstance, tSec: number) => {
      if (testPose === 'rest') {
        inst.applyPose({
          hips: { x: 0, y: draft.joints.hips[1], z: 0 },
          torsoQuat: new THREE.Quaternion(),
          headWorldQuat: new THREE.Quaternion(),
          headOffset: { x: 0, y: 0, z: 0 },
          spineBendRad: 0,
          hipL: { x: draft.joints.hipL[0], y: draft.joints.hipL[1], z: draft.joints.hipL[2] },
          kneeL: { x: draft.joints.kneeL[0], y: draft.joints.kneeL[1], z: draft.joints.kneeL[2] },
          ankleL: { x: draft.joints.ankleL[0], y: draft.joints.ankleL[1], z: draft.joints.ankleL[2] },
          hipR: { x: draft.joints.hipR[0], y: draft.joints.hipR[1], z: draft.joints.hipR[2] },
          kneeR: { x: draft.joints.kneeR[0], y: draft.joints.kneeR[1], z: draft.joints.kneeR[2] },
          ankleR: { x: draft.joints.ankleR[0], y: draft.joints.ankleR[1], z: draft.joints.ankleR[2] },
          shoulderL: { x: draft.joints.shoulderL[0], y: draft.joints.shoulderL[1], z: draft.joints.shoulderL[2] },
          elbowL: { x: draft.joints.elbowL[0], y: draft.joints.elbowL[1], z: draft.joints.elbowL[2] },
          wristL: { x: draft.joints.wristL[0], y: draft.joints.wristL[1], z: draft.joints.wristL[2] },
          shoulderR: { x: draft.joints.shoulderR[0], y: draft.joints.shoulderR[1], z: draft.joints.shoulderR[2] },
          elbowR: { x: draft.joints.elbowR[0], y: draft.joints.elbowR[1], z: draft.joints.elbowR[2] },
          wristR: { x: draft.joints.wristR[0], y: draft.joints.wristR[1], z: draft.joints.wristR[2] },
          barRightDir: { x: 1, y: 0, z: 0 },
          handPronation: 0.4,
          gripAmount: 0.25,
          spec: draft,
        });
        return;
      }

      const isSprint = testPose === 'sprint';
      const isGrip = testPose === 'grip';
      const lean = isSprint ? -0.78 : -0.58;
      const sway = isSprint ? Math.sin(tSec * 4.5) * 0.06 : 0;
      const torsoQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(lean, sway * 0.5, sway, 'YXZ')
      );
      const headWorldQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(-0.08, Math.sin(tSec * 0.9) * 0.08, 0, 'YXZ')
      );
      const crankPhase = tSec * (isSprint ? 6.5 : 3.2);
      const crankR = 0.165;
      const pedalLY = -0.55 + Math.sin(crankPhase) * crankR;
      const pedalLZ = -0.08 + Math.cos(crankPhase) * crankR;
      const pedalRY = -0.55 - Math.sin(crankPhase) * crankR;
      const pedalRZ = -0.08 - Math.cos(crankPhase) * crankR;

      const barZ = isSprint ? -0.52 : -0.45;
      const barY = isGrip ? 0.34 : isSprint ? 0.16 : 0.2;
      inst.applyPose({
        hips: { x: sway * 0.3, y: isSprint ? 0.1 : 0.02, z: isSprint ? 0.05 : 0.12 },
        torsoQuat,
        headWorldQuat,
        headOffset: { x: 0, y: 0, z: 0 },
        spineBendRad: 0.2,
        hipL: { x: -0.095, y: 0.0, z: 0.1 },
        kneeL: { x: -0.11, y: (pedalLY - 0.02) * 0.48, z: pedalLZ - 0.22 },
        ankleL: { x: -0.115, y: pedalLY, z: pedalLZ },
        hipR: { x: 0.095, y: 0.0, z: 0.1 },
        kneeR: { x: 0.11, y: (pedalRY - 0.02) * 0.48, z: pedalRZ - 0.22 },
        ankleR: { x: 0.115, y: pedalRY, z: pedalRZ },
        shoulderL: { x: -0.18 + sway * 0.4, y: isSprint ? 0.42 : 0.36, z: -0.18 },
        elbowL: { x: -0.24 + sway * 0.2, y: (0.38 + barY) * 0.48, z: (barZ - 0.18) * 0.5 },
        wristL: { x: -0.22, y: barY, z: barZ },
        shoulderR: { x: 0.18 + sway * 0.4, y: isSprint ? 0.42 : 0.36, z: -0.18 },
        elbowR: { x: 0.24 + sway * 0.2, y: (0.38 + barY) * 0.48, z: (barZ - 0.18) * 0.5 },
        wristR: { x: 0.22, y: barY, z: barZ },
        barRightDir: { x: 1, y: 0, z: 0 },
        handPronation: 0.85,
        gripAmount: isGrip ? 1.0 : 0.85,
        spec: draft,
      });
    };

    void instantiateAutoRigCharacter(draft)
      .then((inst) => {
        if (disposed) {
          inst.dispose();
          return;
        }
        currentInst = inst;
        charContainer.add(inst.root);
        if (showSkeleton) {
          currentOverlay = inst.buildSkeletonOverlay();
          charContainer.add(currentOverlay);
        }
        applyPreviewPose(inst, 0);
      })
      .catch((err) => {
        if (!disposed) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to preview 3D model.');
        }
      });

    let rafId = 0;
    const startMs = performance.now();
    const renderLoop = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(renderLoop);
      if (currentInst) {
        applyPreviewPose(currentInst, (performance.now() - startMs) * 0.001);
      }
      controls.update();
      renderer.render(scene, camera);
    };
    renderLoop();

    const ro = new ResizeObserver(() => {
      if (!host || disposed) return;
      const w = Math.max(100, host.clientWidth);
      const h = Math.max(100, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(host);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      currentInst?.dispose();
      if (currentOverlay) charContainer.remove(currentOverlay);
      renderer.dispose();
    };
  }, [draft, testPose, showSkeleton]);

  const handleUploadCharacterModel = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      setBusyMsg(`Uploading & Auto-Rigging "${file.name}"…`);
      setErrorMsg(null);
      setStatusMsg(null);
      try {
        const format = inferModelFormatFromName(file.name);
        const uploaded = await uploadRawAssetInChunks(`char-${draft.id}`, format, file);
        const obj = await loadCharacterAssetObject(uploaded.payloadUrl, format);
        const autoRig = autoDetectRigFromObject(obj);
        const cleanName = file.name.replace(/\.(glb|gltf|obj)$/i, '').replace(/[_-]+/g, ' ');
        setDraft((prev) => ({
          ...prev,
          name: prev.name === 'Custom Cyclist Rig' ? cleanName : prev.name,
          format,
          payloadData: '',
          payloadUrl: uploaded.payloadUrl,
          autoDetectedBones: autoRig.detectedNames,
          joints: autoRig.joints,
          fingers: autoRig.fingers,
        }));
        setStatusMsg(
          autoRig.hadNativeSkeleton
            ? `Auto-detected ${autoRig.detectedBoneCount} bones (${autoRig.detectedFingerBoneCount} finger bones) for arms, head, spine, legs & hands!`
            : `Generated 36-bone humanoid + 10-finger auto-rig fitted to "${file.name}".`
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed importing character model.');
      } finally {
        setBusyMsg(null);
      }
    },
    [draft.id, uploadRawAssetInChunks]
  );

  const handleRunAutoDetect = useCallback(async () => {
    setBusyMsg('Scanning character mesh & joints…');
    setErrorMsg(null);
    try {
      const obj = await loadCharacterAssetObject(
        draft.payloadUrl || draft.payloadData,
        draft.format
      );
      const res = autoDetectRigFromObject(obj);
      setDraft((prev) => ({
        ...prev,
        autoDetectedBones: res.detectedNames,
        joints: res.joints,
        fingers: res.fingers,
      }));
      setStatusMsg(
        res.hadNativeSkeleton
          ? `Re-mapped ${res.detectedBoneCount} skeleton bones (${res.detectedFingerBoneCount} fingers).`
          : 'Auto-fitted full humanoid + 10-finger rig from mesh proportions.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Auto-detect failed.');
    } finally {
      setBusyMsg(null);
    }
  }, [draft.payloadUrl, draft.payloadData, draft.format]);

  const handleUploadClothing = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      setBusyMsg(`Uploading & Auto-Grouping "${file.name}"…`);
      setErrorMsg(null);
      try {
        const format = inferModelFormatFromName(file.name);
        const clothId = `cloth-${Date.now().toString(36)}`;
        const uploaded = await uploadRawAssetInChunks(`charcloth-${draft.id}-${clothId}`, format, file);
        const attachment: DevClothingAttachment = {
          id: clothId,
          name: file.name.replace(/\.(glb|gltf|obj)$/i, '').replace(/[_-]+/g, ' '),
          slot: newClothingSlot,
          format,
          payloadData: '',
          payloadUrl: uploaded.payloadUrl,
          autoGroupWithCharacter: true,
          bindToBones: true,
          visible: true,
          offset: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
        };
        setDraft((prev) => ({
          ...prev,
          clothing: [...prev.clothing, attachment],
        }));
        setStatusMsg(`Grouped "${attachment.name}" (${newClothingSlot}) directly into character rig & skeleton.`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Clothing upload failed.');
      } finally {
        setBusyMsg(null);
      }
    },
    [draft.id, newClothingSlot, uploadRawAssetInChunks]
  );

  const handleSaveCharacter = useCallback(async () => {
    setBusyMsg('Saving Auto-Rigged Character…');
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/dev/characters', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ character: draft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Save failed (HTTP ${res.status}).`);
      }
      if (data.studioState && data.publicState) {
        onStudioStateSync(data.studioState, data.publicState);
      }
      if (data.character) {
        setSelectedId(data.character.id);
        setDraft(data.character);
      }
      setStatusMsg(`Saved "${draft.name}" (${draft.clothing.length} grouped clothing items). Available under Customizer → Character!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed saving character.');
    } finally {
      setBusyMsg(null);
    }
  }, [authHeaders, draft, onStudioStateSync]);

  const handleDeleteCharacter = useCallback(async () => {
    if (!activeSaved) return;
    setBusyMsg(`Deleting "${activeSaved.name}"…`);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/dev/characters/${encodeURIComponent(activeSaved.id)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Delete failed (HTTP ${res.status}).`);
      }
      if (data.studioState && data.publicState) {
        onStudioStateSync(data.studioState, data.publicState);
      }
      const remaining = (data.studioState?.autoRigCharacters ?? []) as DevAutoRigCharacterSpec[];
      if (remaining[0]) {
        setSelectedId(remaining[0].id);
        setDraft(remaining[0]);
      } else {
        setSelectedId('');
        setDraft(makeNewBlankCharacter());
      }
      setStatusMsg('Character removed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed deleting character.');
    } finally {
      setBusyMsg(null);
    }
  }, [activeSaved, authHeaders, onStudioStateSync]);

  const activeJointVec = draft.joints[activeJoint] ?? [0, 0, 0];

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row bg-stone-950 overflow-hidden">
      {/* Center 3D Auto-Rig Viewport + Toolbar */}
      <div className="flex-1 min-w-0 flex flex-col border-b lg:border-b-0 lg:border-r border-stone-800">
        <div className="px-3 py-2 bg-stone-900/90 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              ref={charFileRef}
              type="file"
              accept=".glb,.gltf,.obj"
              onChange={handleUploadCharacterModel}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => charFileRef.current?.click()}
              className="px-2.5 py-1 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-md cursor-pointer"
            >
              + Import Character (GLB / OBJ)
            </button>
            <button
              type="button"
              onClick={() => void handleRunAutoDetect()}
              className="px-2.5 py-1 text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 rounded-md cursor-pointer"
            >
              Auto-Rig Arms / Head / Fingers
            </button>
            <button
              type="button"
              onClick={() => setShowSkeleton((s) => !s)}
              className={`px-2 py-1 text-xs font-semibold rounded-md border cursor-pointer ${
                showSkeleton
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : 'bg-stone-800 border-stone-700 text-stone-300'
              }`}
            >
              {showSkeleton ? 'Bones: ON' : 'Bones: OFF'}
            </button>
          </div>

          <div className="flex items-center gap-1">
            {(['rest', 'ride', 'sprint', 'grip'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setTestPose(p)}
                className={`px-2 py-1 text-[11px] font-semibold uppercase rounded border cursor-pointer ${
                  testPose === p
                    ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                    : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {(busyMsg || statusMsg || errorMsg) && (
          <div
            className={`px-3 py-1.5 text-xs border-b ${
              errorMsg
                ? 'bg-rose-950/70 border-rose-500/40 text-rose-200'
                : 'bg-stone-900 border-stone-800 text-amber-200'
            }`}
          >
            {busyMsg || errorMsg || statusMsg}
          </div>
        )}

        <div ref={viewportRef} className="flex-1 min-h-[260px] w-full bg-stone-950" />

        {/* Bottom Character Roster Bar */}
        <div className="px-3 py-2 bg-stone-900/95 border-t border-stone-800 flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              const fresh = makeNewBlankCharacter();
              setSelectedId('');
              setDraft(fresh);
            }}
            className="shrink-0 px-2.5 py-1 text-[11px] font-bold bg-stone-800 hover:bg-stone-700 border border-stone-600 text-amber-300 rounded cursor-pointer"
          >
            + New Rig Slot
          </button>
          {savedChars.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              className={`shrink-0 px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                selectedId === c.id
                  ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                  : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
              }`}
            >
              {c.name} ({c.clothing.length} cloth)
            </button>
          ))}
        </div>
      </div>

      {/* Right Inspector */}
      <aside className="w-full lg:w-96 shrink-0 bg-stone-900/90 flex flex-col min-h-0 overflow-hidden">
        <div className="p-3 border-b border-stone-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
              placeholder="Character Name"
              className="flex-1 px-2.5 py-1 text-xs font-bold bg-stone-950 border border-stone-700 rounded text-stone-100 focus:outline-none focus:border-amber-400"
            />
            <button
              type="button"
              onClick={() => void handleSaveCharacter()}
              className="px-3 py-1 text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-stone-950 rounded cursor-pointer shrink-0"
            >
              Save Rig
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <label className="flex flex-col gap-0.5 text-stone-300">
              <span>Scale ({draft.scale.toFixed(2)}x)</span>
              <input
                type="range"
                min={0.65}
                max={1.35}
                step={0.01}
                value={draft.scale}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, scale: Number(e.target.value) }))
                }
                className="accent-amber-400"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-stone-300">
              <span>Model Facing Yaw ({draft.rootRotationDeg[1]}°)</span>
              <input
                type="range"
                min={-180}
                max={180}
                step={15}
                value={draft.rootRotationDeg[1]}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    rootRotationDeg: [p.rootRotationDeg[0], Number(e.target.value), p.rootRotationDeg[2]],
                  }))
                }
                className="accent-amber-400"
              />
            </label>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <label className="flex items-center gap-1.5 text-stone-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.available}
                onChange={(e) => setDraft((p) => ({ ...p, available: e.target.checked }))}
                className="accent-amber-400"
              />
              <span>Usable in Bike Customizer</span>
            </label>
            {activeSaved && (
              <button
                type="button"
                onClick={() => void handleDeleteCharacter()}
                className="px-2 py-0.5 text-[10px] font-semibold bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-rose-200 rounded cursor-pointer"
              >
                Delete
              </button>
            )}
          </div>
        </div>

        {/* Sub-tabs: Skeleton Joints / 10 Fingers / Grouped Clothing */}
        <div className="grid grid-cols-3 gap-1 p-2 border-b border-stone-800 bg-stone-950/60">
          {(
            [
              { id: 'joints', label: 'Arms & Head' },
              { id: 'fingers', label: '10 Fingers' },
              { id: 'clothing', label: `Clothing (${draft.clothing.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setRightSubTab(t.id)}
              className={`py-1.5 text-[11px] font-bold rounded border cursor-pointer ${
                rightSubTab === t.id
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {rightSubTab === 'joints' && (
            <>
              <div className="grid grid-cols-2 gap-1">
                {JOINT_LABELS.map((j) => (
                  <button
                    key={j.key}
                    type="button"
                    onClick={() => setActiveJoint(j.key)}
                    className={`px-2 py-1 text-left text-[11px] rounded border cursor-pointer truncate ${
                      activeJoint === j.key
                        ? 'bg-sky-500/25 border-sky-400 text-sky-100 font-bold'
                        : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
                    }`}
                  >
                    {j.label}
                  </button>
                ))}
              </div>
              <div className="p-2.5 rounded-lg bg-stone-950 border border-stone-800 space-y-2">
                <div className="text-xs font-bold text-amber-300">
                  Joint Position: {JOINT_LABELS.find((x) => x.key === activeJoint)?.label}
                </div>
                {(['X (Side)', 'Y (Height)', 'Z (Depth)'] as const).map((axisLabel, axisIdx) => (
                  <label key={axisLabel} className="block text-[11px] text-stone-300">
                    <div className="flex justify-between">
                      <span>{axisLabel}</span>
                      <span className="font-mono-num">{activeJointVec[axisIdx].toFixed(3)} m</span>
                    </div>
                    <input
                      type="range"
                      min={-1.1}
                      max={1.1}
                      step={0.005}
                      value={activeJointVec[axisIdx]}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDraft((prev) => {
                          const cur = [...prev.joints[activeJoint]] as [number, number, number];
                          cur[axisIdx] = val;
                          return {
                            ...prev,
                            joints: { ...prev.joints, [activeJoint]: cur },
                          };
                        });
                      }}
                      className="w-full accent-sky-400"
                    />
                  </label>
                ))}
              </div>
            </>
          )}

          {rightSubTab === 'fingers' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                {(['L', 'R'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setFingerSide(s)}
                    className={`py-1 text-xs font-bold uppercase rounded border cursor-pointer ${
                      fingerSide === s
                        ? 'bg-pink-500/25 border-pink-400 text-pink-100'
                        : 'bg-stone-950 border-stone-800 text-stone-400'
                    }`}
                  >
                    {s === 'L' ? 'Left' : 'Right'} Hand (5 Fingers)
                  </button>
                ))}
              </div>
              {FINGER_LIST.map((fingerName) => {
                const f = draft.fingers.find(
                  (item) => item.side === fingerSide && item.finger === fingerName
                );
                if (!f) return null;
                const updateFinger = (patch: Partial<typeof f>) => {
                  setDraft((prev) => ({
                    ...prev,
                    fingers: prev.fingers.map((item) =>
                      item.side === fingerSide && item.finger === fingerName
                        ? { ...item, ...patch }
                        : item
                    ),
                  }));
                };
                const dx = f.tipPos[0] - f.basePos[0];
                const dy = f.tipPos[1] - f.basePos[1];
                const dz = f.tipPos[2] - f.basePos[2];
                const fingerLen = Math.max(0.025, Math.hypot(dx, dy, dz));
                return (
                  <div
                    key={`${fingerSide}-${fingerName}`}
                    className="p-2 rounded-lg bg-stone-950 border border-stone-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-pink-200 capitalize">
                      <span>{fingerName} Finger</span>
                      <span className="font-mono-num text-[10px] text-stone-400">
                        Curl {Math.round(f.curlDeg)}°
                      </span>
                    </div>
                    <label className="block text-[10px] text-stone-300">
                      Curl ({Math.round(f.curlDeg)}°)
                      <input
                        type="range"
                        min={0}
                        max={90}
                        step={1}
                        value={f.curlDeg}
                        onChange={(e) => updateFinger({ curlDeg: Number(e.target.value) })}
                        className="w-full accent-pink-400"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-[10px] text-stone-300">
                        Spread ({f.spreadDeg}°)
                        <input
                          type="range"
                          min={-35}
                          max={35}
                          step={1}
                          value={f.spreadDeg}
                          onChange={(e) => updateFinger({ spreadDeg: Number(e.target.value) })}
                          className="w-full accent-pink-400"
                        />
                      </label>
                      <label className="block text-[10px] text-stone-300">
                        Len ({(fingerLen * 100).toFixed(1)}cm)
                        <input
                          type="range"
                          min={0.025}
                          max={0.13}
                          step={0.002}
                          value={fingerLen}
                          onChange={(e) => {
                            const nextLen = Number(e.target.value);
                            const ux = fingerLen > 1e-4 ? dx / fingerLen : 0;
                            const uy = fingerLen > 1e-4 ? dy / fingerLen : -1;
                            const uz = fingerLen > 1e-4 ? dz / fingerLen : 0;
                            updateFinger({
                              tipPos: [
                                Number((f.basePos[0] + ux * nextLen).toFixed(4)),
                                Number((f.basePos[1] + uy * nextLen).toFixed(4)),
                                Number((f.basePos[2] + uz * nextLen).toFixed(4)),
                              ],
                            });
                          }}
                          className="w-full accent-pink-400"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {rightSubTab === 'clothing' && (
            <div className="space-y-3">
              <div className="p-2.5 rounded-lg bg-stone-950 border border-stone-800 space-y-2">
                <div className="text-[11px] font-bold text-emerald-300">
                  Add Grouped Clothing Layer
                </div>
                <p className="text-[10px] text-stone-400 leading-relaxed">
                  Uploaded clothing meshes automatically group under this character and bind to the matching skeleton bones.
                </p>
                <div className="flex items-center gap-1.5">
                  <select
                    value={newClothingSlot}
                    onChange={(e) => setNewClothingSlot(e.target.value as DevClothingAttachment['slot'])}
                    className="flex-1 px-2 py-1 text-xs bg-stone-900 border border-stone-700 rounded text-stone-100"
                  >
                    {CLOTHING_SLOTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={clothFileRef}
                    type="file"
                    accept=".glb,.gltf,.obj"
                    onChange={handleUploadClothing}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => clothFileRef.current?.click()}
                    className="px-2.5 py-1 text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-stone-950 rounded cursor-pointer shrink-0"
                  >
                    + Add Mesh
                  </button>
                </div>
              </div>

              {draft.clothing.length === 0 ? (
                <div className="text-center py-6 text-xs text-stone-500 border border-dashed border-stone-800 rounded-lg">
                  No clothing items grouped yet. Choose a slot above and upload a GLB/OBJ mesh.
                </div>
              ) : (
                draft.clothing.map((cloth) => {
                  const updateCloth = (patch: Partial<DevClothingAttachment>) => {
                    setDraft((prev) => ({
                      ...prev,
                      clothing: prev.clothing.map((item) =>
                        item.id === cloth.id ? { ...item, ...patch } : item
                      ),
                    }));
                  };
                  return (
                    <div
                      key={cloth.id}
                      className="p-2.5 rounded-lg bg-stone-950 border border-stone-800 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-stone-100 truncate">
                            {cloth.name}
                          </div>
                          <div className="text-[10px] text-emerald-300 uppercase font-semibold">
                            Slot: {cloth.slot} · Auto-Grouped
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              clothing: prev.clothing.filter((x) => x.id !== cloth.id),
                            }))
                          }
                          className="px-2 py-0.5 text-[10px] bg-rose-950/70 border border-rose-500/40 text-rose-200 rounded cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <label className="flex items-center gap-1.5 text-stone-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cloth.autoGroupWithCharacter}
                            onChange={(e) =>
                              updateCloth({ autoGroupWithCharacter: e.target.checked })
                            }
                            className="accent-amber-400"
                          />
                          <span>Group with Character</span>
                        </label>
                        <label className="flex items-center gap-1.5 text-stone-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cloth.bindToBones}
                            onChange={(e) => updateCloth({ bindToBones: e.target.checked })}
                            className="accent-amber-400"
                          />
                          <span>Bind to Bones</span>
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[10px] text-stone-300">
                        <label>
                          Y Offset ({cloth.offset[1].toFixed(2)}m)
                          <input
                            type="range"
                            min={-0.6}
                            max={0.6}
                            step={0.01}
                            value={cloth.offset[1]}
                            onChange={(e) =>
                              updateCloth({
                                offset: [cloth.offset[0], Number(e.target.value), cloth.offset[2]],
                              })
                            }
                            className="w-full accent-emerald-400"
                          />
                        </label>
                        <label>
                          Uniform Scale ({cloth.scale[0].toFixed(2)}x)
                          <input
                            type="range"
                            min={0.5}
                            max={1.6}
                            step={0.01}
                            value={cloth.scale[0]}
                            onChange={(e) => {
                              const s = Number(e.target.value);
                              updateCloth({ scale: [s, s, s] });
                            }}
                            className="w-full accent-emerald-400"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
