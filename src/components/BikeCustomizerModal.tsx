import React, { useEffect, useRef, useState } from 'react';
import {
  MAX_BUILD_NAME_LENGTH,
  SavedBikeBuild,
  areBikeConfigsEqual,
  describeBikeBuild,
  exportBikeBuildToFile,
  exportCurrentBikeBuildToFile,
  findMatchingSavedBuild,
  getBikeConfigRequiredItems,
  getBuildDisplayColors,
  getSavedBuildLoadability,
  parseBikeBuildFromJson,
  suggestBuildName,
} from '../game/bikeBuilds';
import { beginFullscreenPopupGuard } from '../game/fullscreen';
import {
  ACCENT_PALETTE,
  ALL_MTB_FRAMESETS,
  BikeCategory,
  BikeConfig,
  CHAIN_PALETTE,
  CHARACTER_VARIANTS,
  COCKPIT_OBJ_PALETTE,
  CRANKSETS,
  DEFAULT_MTB_HUB_CONFIG,
  DEFAULT_RIDER_CUSTOMIZATION,
  FRAME_PALETTE,
  FRAMESETS,
  GEAR_RATIOS,
  HANDLEBARS,
  MTB_CASSETTE_TEETH,
  MTB_CHAINRING_TEETH,
  MTB_CRANKSETS,
  MTB_FORKS,
  MTB_HANDLEBARS,
  MTB_WHEEL_SIZES,
  MTB_WHEELSETS,
  MtbHubConfig,
  PEDAL_STYLES,
  STEMS,
  TIRE_STYLES,
  TSUNAMI_COLORWAYS,
  WHEELSETS,
  normalizeCharacterVariantId,
  type FreecamControlKey,
} from '../game/types';
import { CustomFrameDesign } from '../game/customFrames';
import { CustomHandlebarDesign } from '../game/customHandlebars';
import { FreecamSpeedControl } from './FreecamSpeedControl';
import { MtbHubPanel } from './MtbHubPanel';
import {
  applyDevBikeToBikeConfig,
  CHAIN_SLACK_COMPAT_OPTIONS,
  formatCatalogPrice,
  getCustomPartCatalogId,
  getCustomWheelsetCatalogId,
  getDevCustomPartSlotLabel,
  getEffectiveFrameSwatchesForDevBike,
  getItemStockInfo,
  getVisibleColorSwatchesForDevBike,
  isBikeFinishDisabled,
  isBikeFrameColorsDisabled,
  isBikeHandlebarDisabled,
  isBikeStemDisabled,
  isCatalogItemAvailableForUser,
  isCompatCategoryRestricted,
  isPartCompatibleWithDevBike,
  resolveCatalogItemPrice,
  resolveFrameWeightKg,
} from '../game/devStudioMath';
import { isItemOwnedOrFree } from '../game/playerStats';
import type {
  DevCustomPartCategory,
  DevCustomPartSpec,
  DevPublicState,
} from '../game/devStudioTypes';

export type { FreecamControlKey };

export type CustomTab =
  | 'frameset'
  | 'wheels'
  | 'hub'
  | 'crankset'
  | 'cockpit'
  | 'stem'
  | 'parts'
  | 'paint'
  | 'character'
  | 'saved';

interface BikeCustomizerModalProps {
  config: BikeConfig;
  savedBuilds: SavedBikeBuild[];
  activeSavedBuildId: string | null;
  raceMtbOnly?: boolean;
  dragFixieOnly?: boolean;
  camMode: 'orbit' | 'freecam';
  montageOpen?: boolean;
  montageShooting?: boolean;
  activeCogIndex: number;
  targetCogIndex: number;
  standSpinning: boolean;
  onChange: (next: BikeConfig) => void;
  onPreviewConfig?: (next: BikeConfig | null) => void;
  onSwitchCategory?: (category: BikeCategory) => void;
  onTabChange?: (tab: CustomTab) => void;
  onSaveBuild: (name: string) => void;
  onLoadBuild: (build: SavedBikeBuild) => void;
  onUpdateSavedBuild: (id: string) => void;
  onRenameSavedBuild: (id: string, name: string) => void;
  onDeleteSavedBuild: (id: string) => void;
  onImportBuild: (build: SavedBikeBuild) => void;
  onSetCogIndex: (idx: number) => void;
  onToggleStandSpin: () => void;
  onChangeCamMode: (mode: 'orbit' | 'freecam') => void;
  onToggleMontage?: () => void;
  followBike?: boolean;
  onToggleFollowBike?: () => void;
  freecamSpeed: number;
  onFreecamSpeedChange: (speed: number) => void;
  onFreecamKey: (key: FreecamControlKey, pressed: boolean) => void;
  onFreecamZoomStep: (delta: number) => void;
  onResetFreecam: () => void;
  customFrames: CustomFrameDesign[];
  customHandlebars: CustomHandlebarDesign[];
  onRegisterCustomHubBlob?: (id: string, blob: Blob) => Promise<void> | void;
  onPreviewHubSound?: (speedKmh: number) => void;
  onStopHubSoundPreview?: () => void;
  devPublicState?: DevPublicState | null;
  isDevUser?: boolean;
  cashBalance?: number;
  ownedItems?: string[];
  onPurchaseItem?: (
    itemId: string,
    price: number
  ) => { ok: boolean; error?: string } | Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
  onPlay: () => void;
}

type SavedFilter = 'all' | 'fixie' | 'mtb';

export const BikeCustomizerModal: React.FC<BikeCustomizerModalProps> = ({
  config,
  savedBuilds,
  activeSavedBuildId,
  raceMtbOnly = false,
  dragFixieOnly = false,
  camMode,
  montageOpen = false,
  montageShooting = false,
  activeCogIndex,
  targetCogIndex,
  standSpinning,
  onChange,
  onPreviewConfig,
  onSwitchCategory,
  onTabChange,
  onSaveBuild,
  onLoadBuild,
  onUpdateSavedBuild,
  onRenameSavedBuild,
  onDeleteSavedBuild,
  onImportBuild,
  onSetCogIndex,
  onToggleStandSpin,
  onChangeCamMode,
  onToggleMontage,
  followBike = false,
  onToggleFollowBike,
  freecamSpeed,
  onFreecamSpeedChange,
  onFreecamKey,
  onFreecamZoomStep,
  onResetFreecam,
  customFrames,
  customHandlebars,
  onRegisterCustomHubBlob,
  onPreviewHubSound,
  onStopHubSoundPreview,
  devPublicState = null,
  isDevUser = false,
  cashBalance = 0,
  ownedItems = [],
  onPurchaseItem,
  onClose,
  onPlay,
}) => {
  const [tab, setTab] = useState<CustomTab>('frameset');
  const [collapsed, setCollapsed] = useState(false);
  const [discUrlDraft, setDiscUrlDraft] = useState<string>(config.discImageUrl ?? '');
  const [buildNameDraft, setBuildNameDraft] = useState<string>('');
  const [savedFilter, setSavedFilter] = useState<SavedFilter>('all');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const [pendingPurchase, setPendingPurchase] = useState<{
    itemId: string;
    name: string;
    price: number;
    soldOut?: boolean;
    stockLabel?: string;
    apply: () => void;
  } | null>(null);
  const [purchasing, setPurchasing] = useState(false);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [previewingItemId, setPreviewingItemId] = useState<string | null>(null);
  const [previewConfig, setPreviewConfig] = useState<BikeConfig | null>(null);
  const rawOnChange = onChange;
  const onPreviewConfigRef = useRef(onPreviewConfig);
  onPreviewConfigRef.current = onPreviewConfig;
  const previewInterceptRef = useRef<((next: BikeConfig) => void) | null>(null);
  const emitConfigChange = (next: BikeConfig) => {
    if (previewInterceptRef.current) {
      previewInterceptRef.current(next);
      return;
    }
    rawOnChange(next);
  };
  onChange = emitConfigChange;
  const clearTryOnPreview = () => {
    setPreviewingItemId(null);
    setPreviewConfig(null);
    onPreviewConfigRef.current?.(null);
  };
  const importFileRef = useRef<HTMLInputElement>(null);
  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === 'string') {
        const parsedBuild = parseBikeBuildFromJson(text);
        if (parsedBuild) {
          onImportBuild(parsedBuild);
        }
      }
      if (importFileRef.current) {
        importFileRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  useEffect(() => {
    setDiscUrlDraft(config.discImageUrl ?? '');
  }, [config.discImageUrl]);

  const isMtb = config.category === 'mtb';
  const avail = devPublicState?.availability;
  const pricingMap = devPublicState?.pricing;
  const activeDevBike = config.devBikeId
    ? devPublicState?.customBikes.find((b) => b.id === config.devBikeId) ?? null
    : devPublicState?.stockBikeOverrides?.[isMtb ? config.mtbFrameset : config.frameset] ?? null;
  const stemDisabled = isBikeStemDisabled(activeDevBike);
  const handlebarDisabled = isBikeHandlebarDisabled(activeDevBike);
  const finishDisabled = isBikeFinishDisabled(activeDevBike);
  const frameColorsDisabled = isBikeFrameColorsDisabled(activeDevBike);
  useEffect(() => {
    if (
      (tab === 'stem' && stemDisabled) ||
      (tab === 'cockpit' && handlebarDisabled) ||
      (tab === 'paint' && finishDisabled)
    ) {
      setTab('frameset');
      onTabChange?.('frameset');
    }
  }, [tab, stemDisabled, handlebarDisabled, finishDisabled, onTabChange]);
  const customHubAvail = isCatalogItemAvailableForUser(
    avail,
    'feature:custom-hub-sound',
    isDevUser,
    true
  );
  const discArtAvail = isCatalogItemAvailableForUser(
    avail,
    'feature:disc-wheel-artwork',
    isDevUser,
    true
  );
  const fixieCatAvail = isCatalogItemAvailableForUser(
    avail,
    'feature:category-fixie',
    isDevUser,
    true
  );
  const mtbCatAvail = isCatalogItemAvailableForUser(
    avail,
    'feature:category-mtb',
    isDevUser,
    true
  );
  const isTabAvailable = (tabId: CustomTab) =>
    isCatalogItemAvailableForUser(avail, `feature:customizer-tab-${tabId}`, isDevUser, true);

  const visibleAutoRigCharacters = (devPublicState?.autoRigCharacters ?? []).filter((ch) =>
    isCatalogItemAvailableForUser(
      avail,
      `char:autorig:${ch.id}`,
      isDevUser,
      ch.available !== false
    )
  );
  const visibleCharacterVariants = [
    ...CHARACTER_VARIANTS.filter(
      (variant) =>
        !variant.featureId || isCatalogItemAvailableForUser(avail, variant.featureId, isDevUser, true)
    ),
    ...visibleAutoRigCharacters.map((ch) => ({
      id: `custom:${ch.id}` as const,
      name: ch.name,
      spec: `Auto-Rig (${ch.clothing.length} clothing)`,
      description: 'Custom auto-rigged character mesh with arm, head, and finger rigging.',
      helmetHex: '#f59e0b',
      primaryHex: '#334155',
      accentHex: '#f59e0b',
    })),
  ];
  const activeCharacterVariant = normalizeCharacterVariantId(config.rider?.characterVariant);
  const devBikesForCategory = (devPublicState?.customBikes ?? []).filter(
    (b) =>
      b.chassis === config.category &&
      isCatalogItemAvailableForUser(
        avail,
        `bike:dev:${b.id}`,
        isDevUser,
        Boolean(b.available)
      )
  );

  const customPartsFor = (cat: DevCustomPartCategory): DevCustomPartSpec[] => {
    const compatKey =
      cat === 'fork'
        ? 'forks'
        : cat === 'crankset'
        ? 'cranksets'
        : cat === 'handlebar'
        ? 'handlebars'
        : cat === 'stem'
        ? 'stems'
        : cat === 'pedals'
        ? 'pedals'
        : 'customParts';
    return (devPublicState?.customParts ?? []).filter(
      (cp) =>
        cp.category === cat &&
        (cp.chassis === 'all' || cp.chassis === config.category) &&
        isCatalogItemAvailableForUser(
          avail,
          getCustomPartCatalogId(cp),
          isDevUser,
          cp.available !== false
        ) &&
        isPartCompatibleWithDevBike(activeDevBike, compatKey, `custom:${cp.id}`)
    );
  };
  const customForksList = customPartsFor('fork');
  const customCranksetsList = customPartsFor('crankset');
  const customPedalsList = customPartsFor('pedals');
  const customHandlebarsList = customPartsFor('handlebar');
  const customStemsList = customPartsFor('stem');
  const customGeneralPartsList = customPartsFor('part');

  const frameColorsRestricted = isCompatCategoryRestricted(
    activeDevBike,
    'frameColors',
    FRAME_PALETTE.map((c) => c.hex)
  );
  const visibleFrameSwatches = getEffectiveFrameSwatchesForDevBike(
    FRAME_PALETTE,
    activeDevBike
  );
  const visibleAccentSwatches = getVisibleColorSwatchesForDevBike(
    ACCENT_PALETTE,
    activeDevBike,
    'accentColors'
  );
  const cockpitColorRestricted = isCompatCategoryRestricted(
    activeDevBike,
    'cockpitColors',
    COCKPIT_OBJ_PALETTE.map((c) => c.hex)
  );
  const visibleCockpitSwatches = getVisibleColorSwatchesForDevBike(
    COCKPIT_OBJ_PALETTE,
    activeDevBike,
    'cockpitColors'
  );
  const visibleChainSwatches = getVisibleColorSwatchesForDevBike(
    CHAIN_PALETTE,
    activeDevBike,
    'chainColors'
  );
  const visibleTsunamiColorways = TSUNAMI_COLORWAYS.filter((cw) =>
    isPartCompatibleWithDevBike(activeDevBike, 'tsunamiColorways', cw.id)
  );
  const visibleChainStyles = (
    [
      { id: 'standard' as const, label: 'Standard Link' },
      { id: 'olive' as const, label: 'Olive Chain' },
    ] as const
  ).filter((st) => isPartCompatibleWithDevBike(activeDevBike, 'chainStyles', st.id));
  const chainSlackRestricted = isCompatCategoryRestricted(
    activeDevBike,
    'chainSlacks',
    CHAIN_SLACK_COMPAT_OPTIONS.map((s) => s.id)
  );
  const visibleChainSlacks = CHAIN_SLACK_COMPAT_OPTIONS.filter((s) =>
    isPartCompatibleWithDevBike(activeDevBike, 'chainSlacks', s.id)
  );
  const mtbAllowFade = isPartCompatibleWithDevBike(activeDevBike, 'mtbPaintModes', 'fade');
  const mtbAllowCustomPaint = isPartCompatibleWithDevBike(activeDevBike, 'mtbPaintModes', 'custom');

  const getItemPrice = (itemId: string, fallbackPrice?: number) =>
    resolveCatalogItemPrice(pricingMap, itemId, fallbackPrice);

  const getStockInfo = (itemId: string) =>
    getItemStockInfo(itemId, devPublicState?.stockLimits, devPublicState?.stockClaimed);

  const isUnlocked = (itemId: string, fallbackPrice?: number) => {
    const stock = getStockInfo(itemId);
    if (stock.isLimited && !isDevUser) {
      return ownedItems.includes(itemId);
    }
    const price = getItemPrice(itemId, fallbackPrice);
    return isItemOwnedOrFree({ ownedItems }, itemId, price);
  };

  const renderPriceBadge = (itemId: string, fallbackPrice?: number) => {
    const price = getItemPrice(itemId, fallbackPrice);
    const stock = getStockInfo(itemId);
    const alreadyOwned = ownedItems.includes(itemId);
    const stockBadge = stock.isLimited ? (
      <span
        data-testid={`shop-stock-badge-${itemId}`}
        className={`px-1.5 py-0.5 text-[9px] font-mono-num font-bold uppercase rounded border shrink-0 ${
          stock.soldOut && !alreadyOwned
            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
            : 'bg-amber-500/15 text-amber-200 border-amber-500/40'
        }`}
      >
        {stock.soldOut && !alreadyOwned ? 'SOLD OUT' : `${stock.remaining}/${stock.limit} LEFT`}
      </span>
    ) : null;

    let pricePill: React.ReactNode;
    if (alreadyOwned) {
      pricePill = (
        <span className="px-1.5 py-0.5 text-[9px] font-mono-num font-bold uppercase rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 shrink-0">
          Owned
        </span>
      );
    } else if (price <= 0) {
      pricePill = (
        <span className="px-1.5 py-0.5 text-[9px] font-mono-num font-bold uppercase rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
          {stock.isLimited ? 'CLAIM' : 'FREE'}
        </span>
      );
    } else {
      pricePill = (
        <span className="px-1.5 py-0.5 text-[9px] font-mono-num font-bold rounded bg-amber-400/20 text-amber-300 border border-amber-400/40 shrink-0">
          {formatCatalogPrice(price)}
        </span>
      );
    }

    if (!stockBadge) return pricePill;
    return (
      <div className="flex items-center gap-1 shrink-0">
        {stockBadge}
        {pricePill}
      </div>
    );
  };

  const handleSelectCatalogOption = (
    itemId: string,
    name: string,
    fallbackPrice: number | undefined,
    apply: () => void
  ) => {
    const price = getItemPrice(itemId, fallbackPrice);
    const stock = getStockInfo(itemId);
    const alreadyOwned = ownedItems.includes(itemId);

    const startTryOnPreview = (
      purchaseState: {
        itemId: string;
        name: string;
        price: number;
        soldOut?: boolean;
        stockLabel?: string;
        apply: () => void;
      }
    ) => {
      let capturedPreview: BikeConfig | null = null;
      previewInterceptRef.current = (nextCfg) => {
        capturedPreview = nextCfg;
      };
      try {
        apply();
      } finally {
        previewInterceptRef.current = null;
      }
      setPreviewingItemId(itemId);
      if (capturedPreview) {
        setPreviewConfig(capturedPreview);
        onPreviewConfig?.(capturedPreview);
      }
      setPendingPurchase(purchaseState);
    };

    if (stock.isLimited && !isDevUser) {
      if (alreadyOwned) {
        clearTryOnPreview();
        setPendingPurchase(null);
        setPurchaseError(null);
        apply();
        return;
      }
      if (stock.soldOut) {
        setPurchaseError(`${name} is SOLD OUT (${stock.claimed}/${stock.limit} claimed).`);
        startTryOnPreview({
          itemId,
          name,
          price,
          soldOut: true,
          stockLabel: `0/${stock.limit} remaining`,
          apply,
        });
        return;
      }
      setPurchaseError(null);
      startTryOnPreview({
        itemId,
        name,
        price,
        stockLabel: `${stock.remaining}/${stock.limit} remaining`,
        apply,
      });
      return;
    }
    if (isItemOwnedOrFree({ ownedItems }, itemId, price)) {
      clearTryOnPreview();
      setPendingPurchase(null);
      setPurchaseError(null);
      apply();
      return;
    }
    setPurchaseError(null);
    startTryOnPreview({ itemId, name, price, apply });
  };

  const handleConfirmPendingPurchase = async () => {
    if (!pendingPurchase || !onPurchaseItem || purchasing || pendingPurchase.soldOut) return;
    setPurchasing(true);
    setPurchaseError(null);
    try {
      const res = await onPurchaseItem(pendingPurchase.itemId, pendingPurchase.price);
      if (!res.ok) {
        setPurchaseError(res.error || 'Could not complete purchase.');
        return;
      }
      const applyFn = pendingPurchase.apply;
      previewInterceptRef.current = null;
      setPreviewingItemId(null);
      setPreviewConfig(null);
      setPendingPurchase(null);
      setPurchaseError(null);
      onPreviewConfig?.(null);
      applyFn();
      if (activeSavedBuildId) {
        onUpdateSavedBuild(activeSavedBuildId);
      } else {
        onSaveBuild(suggestedName);
      }
    } finally {
      setPurchasing(false);
    }
  };

  const applyFreeFallbackForItemId = (itemId: string) => {
    if (itemId.startsWith('bike:')) {
      if (isMtb) {
        const freeFs =
          ALL_MTB_FRAMESETS.find(
            (fs) =>
              isCatalogItemAvailableForUser(
                avail,
                `bike:${fs.id}`,
                isDevUser,
                fs.id === 'elves-nandor'
              ) &&
              getItemPrice(`bike:${fs.id}`, devPublicState?.stockBikeOverrides?.[fs.id]?.price) <= 0
          ) ?? ALL_MTB_FRAMESETS[0];
        const freeDev = devBikesForCategory.find(
          (db) =>
            isCatalogItemAvailableForUser(avail, `bike:dev:${db.id}`, isDevUser, Boolean(db.available)) &&
            getItemPrice(`bike:dev:${db.id}`, db.price) <= 0
        );
        if (
          getItemPrice(
            `bike:${freeFs.id}`,
            devPublicState?.stockBikeOverrides?.[freeFs.id]?.price
          ) <= 0
        ) {
          const stockOverride = devPublicState?.stockBikeOverrides?.[freeFs.id];
          const nextBase: BikeConfig = {
            ...config,
            devBikeId: null,
            mtbFrameset: freeFs.id,
          };
          onChange(
            stockOverride ? applyDevBikeToBikeConfig(nextBase, stockOverride) : nextBase
          );
        } else if (freeDev) {
          onChange(applyDevBikeToBikeConfig(config, freeDev));
        } else {
          onChange({ ...config, devBikeId: null, mtbFrameset: freeFs.id });
        }
      } else {
        const freeFs =
          FRAMESETS.find(
            (fs) =>
              isCatalogItemAvailableForUser(avail, `bike:${fs.id}`, isDevUser, true) &&
              getItemPrice(`bike:${fs.id}`, devPublicState?.stockBikeOverrides?.[fs.id]?.price) <= 0
          ) ?? FRAMESETS[0];
        const freeDev = devBikesForCategory.find(
          (db) =>
            isCatalogItemAvailableForUser(avail, `bike:dev:${db.id}`, isDevUser, Boolean(db.available)) &&
            getItemPrice(`bike:dev:${db.id}`, db.price) <= 0
        );
        if (
          getItemPrice(
            `bike:${freeFs.id}`,
            devPublicState?.stockBikeOverrides?.[freeFs.id]?.price
          ) <= 0
        ) {
          const stockOverride = devPublicState?.stockBikeOverrides?.[freeFs.id];
          const tsunamiHex =
            freeFs.id === 'tsunami-snm100'
              ? TSUNAMI_COLORWAYS.find((c) => c.id === config.tsunamiColorway)?.hex ??
                freeFs.factoryHex
              : freeFs.factoryHex;
          const nextBase: BikeConfig = {
            ...config,
            devBikeId: null,
            frameset: freeFs.id,
            frameColor: tsunamiHex,
          };
          onChange(
            stockOverride
              ? applyDevBikeToBikeConfig(nextBase, stockOverride, {
                  preserveColor: freeFs.id === 'tsunami-snm100',
                })
              : nextBase
          );
        } else if (freeDev) {
          onChange(applyDevBikeToBikeConfig(config, freeDev));
        } else {
          onChange({
            ...config,
            devBikeId: null,
            frameset: freeFs.id,
            frameColor: freeFs.factoryHex,
          });
        }
      }
      return;
    }

    if (itemId.startsWith('part:fixie-fork:') || itemId.startsWith('part:mtb-fork:')) {
      if (isMtb) {
        const freeStock = MTB_FORKS.find(
          (fk) =>
            isCatalogItemAvailableForUser(avail, `part:mtb-fork:${fk.id}`, isDevUser, true) &&
            isPartCompatibleWithDevBike(activeDevBike, 'forks', fk.id) &&
            getItemPrice(`part:mtb-fork:${fk.id}`) <= 0
        );
        if (freeStock) {
          onChange({ ...config, mtbFork: freeStock.id });
          return;
        }
        const freeCustom = customForksList.find((cp) => {
          const cid = getCustomPartCatalogId(cp);
          return getItemPrice(cid, cp.price) <= 0;
        });
        onChange({
          ...config,
          mtbFork: freeCustom ? (`custom:${freeCustom.id}` as const) : MTB_FORKS[0].id,
        });
      } else {
        onChange({ ...config, fixieFork: 'stock' });
      }
      return;
    }

    if (itemId.startsWith('part:mtb-wheelset:')) {
      const freeStock = MTB_WHEELSETS.find(
        (w) =>
          isCatalogItemAvailableForUser(avail, `part:mtb-wheelset:${w.id}`, isDevUser, true) &&
          isPartCompatibleWithDevBike(activeDevBike, 'wheelsets', w.id) &&
          getItemPrice(`part:mtb-wheelset:${w.id}`) <= 0
      );
      if (freeStock) {
        onChange({ ...config, mtbWheelset: freeStock.id });
        return;
      }
      const freeCustom = (devPublicState?.customWheelsets ?? []).find(
        (ws) =>
          ws.chassis === 'mtb' &&
          isCatalogItemAvailableForUser(
            avail,
            getCustomWheelsetCatalogId(ws),
            isDevUser,
            ws.available !== false
          ) &&
          isPartCompatibleWithDevBike(activeDevBike, 'wheelsets', `custom:${ws.id}`) &&
          getItemPrice(getCustomWheelsetCatalogId(ws), ws.price) <= 0
      );
      onChange({
        ...config,
        mtbWheelset: freeCustom ? (`custom:${freeCustom.id}` as const) : MTB_WHEELSETS[0].id,
      });
      return;
    }

    if (itemId.startsWith('part:wheelset:')) {
      const freeStock = WHEELSETS.find(
        (w) =>
          isCatalogItemAvailableForUser(avail, `part:wheelset:${w.id}`, isDevUser, true) &&
          isPartCompatibleWithDevBike(activeDevBike, 'wheelsets', w.id) &&
          getItemPrice(`part:wheelset:${w.id}`) <= 0
      );
      if (freeStock) {
        onChange({ ...config, wheelset: freeStock.id });
        return;
      }
      const freeCustom = (devPublicState?.customWheelsets ?? []).find(
        (ws) =>
          ws.chassis === 'fixie' &&
          isCatalogItemAvailableForUser(
            avail,
            getCustomWheelsetCatalogId(ws),
            isDevUser,
            ws.available !== false
          ) &&
          isPartCompatibleWithDevBike(activeDevBike, 'wheelsets', `custom:${ws.id}`) &&
          getItemPrice(getCustomWheelsetCatalogId(ws), ws.price) <= 0
      );
      onChange({
        ...config,
        wheelset: freeCustom ? (`custom:${freeCustom.id}` as const) : WHEELSETS[0].id,
      });
      return;
    }

    if (itemId.startsWith('part:mtb-crankset:') || itemId.startsWith('part:crankset:')) {
      if (isMtb) {
        const freeStock = MTB_CRANKSETS.find(
          (cs) =>
            isCatalogItemAvailableForUser(avail, `part:mtb-crankset:${cs.id}`, isDevUser, true) &&
            isPartCompatibleWithDevBike(activeDevBike, 'cranksets', cs.id) &&
            getItemPrice(`part:mtb-crankset:${cs.id}`) <= 0
        );
        if (freeStock) {
          onChange({ ...config, mtbCrankset: freeStock.id });
          return;
        }
        const freeCustom = customCranksetsList.find((cp) => {
          const cid = getCustomPartCatalogId(cp);
          return getItemPrice(cid, cp.price) <= 0;
        });
        onChange({
          ...config,
          mtbCrankset: freeCustom ? (`custom:${freeCustom.id}` as const) : MTB_CRANKSETS[0].id,
        });
      } else {
        const freeStock = CRANKSETS.find(
          (cs) =>
            isCatalogItemAvailableForUser(avail, `part:crankset:${cs.id}`, isDevUser, true) &&
            isPartCompatibleWithDevBike(activeDevBike, 'cranksets', cs.id) &&
            getItemPrice(`part:crankset:${cs.id}`) <= 0
        );
        if (freeStock) {
          onChange({ ...config, crankset: freeStock.id });
          return;
        }
        const freeCustom = customCranksetsList.find((cp) => {
          const cid = getCustomPartCatalogId(cp);
          return getItemPrice(cid, cp.price) <= 0;
        });
        onChange({
          ...config,
          crankset: freeCustom ? (`custom:${freeCustom.id}` as const) : CRANKSETS[0].id,
        });
      }
      return;
    }

    if (itemId.startsWith('part:mtb-handlebar:') || itemId.startsWith('part:handlebar:')) {
      if (isMtb) {
        const freeStock = MTB_HANDLEBARS.find(
          (hb) =>
            hb.id !== 'custom' &&
            isCatalogItemAvailableForUser(avail, `part:mtb-handlebar:${hb.id}`, isDevUser, true) &&
            isPartCompatibleWithDevBike(activeDevBike, 'handlebars', hb.id) &&
            getItemPrice(`part:mtb-handlebar:${hb.id}`) <= 0
        );
        if (freeStock) {
          onChange({ ...config, mtbHandlebar: freeStock.id });
          return;
        }
        const freeCustom = customHandlebarsList.find((cp) => {
          const cid = getCustomPartCatalogId(cp);
          return getItemPrice(cid, cp.price) <= 0;
        });
        onChange({
          ...config,
          mtbHandlebar: freeCustom ? (`custom:${freeCustom.id}` as const) : MTB_HANDLEBARS[0].id,
        });
      } else {
        const freeStock = HANDLEBARS.find(
          (hb) =>
            hb.id !== 'custom' &&
            isCatalogItemAvailableForUser(avail, `part:handlebar:${hb.id}`, isDevUser, true) &&
            isPartCompatibleWithDevBike(activeDevBike, 'handlebars', hb.id) &&
            getItemPrice(`part:handlebar:${hb.id}`) <= 0
        );
        if (freeStock) {
          onChange({ ...config, handlebar: freeStock.id });
          return;
        }
        const freeCustom = customHandlebarsList.find((cp) => {
          const cid = getCustomPartCatalogId(cp);
          return getItemPrice(cid, cp.price) <= 0;
        });
        onChange({
          ...config,
          handlebar: freeCustom ? (`custom:${freeCustom.id}` as const) : HANDLEBARS[0].id,
        });
      }
      return;
    }

    if (itemId.startsWith('part:stem:')) {
      const freeStem = STEMS.find(
        (st) =>
          isCatalogItemAvailableForUser(avail, `part:stem:${st.id}`, isDevUser, true) &&
          isPartCompatibleWithDevBike(activeDevBike, 'stems', st.id) &&
          getItemPrice(`part:stem:${st.id}`) <= 0
      );
      if (freeStem) {
        onChange({ ...config, stem: freeStem.id });
        return;
      }
      const freeCustom = customStemsList.find((cp) => {
        const cid = getCustomPartCatalogId(cp);
        return getItemPrice(cid, cp.price) <= 0;
      });
      onChange({
        ...config,
        stem: freeCustom ? (`custom:${freeCustom.id}` as const) : STEMS[0].id,
      });
      return;
    }

    if (itemId.startsWith('part:pedal:')) {
      const freePedal = PEDAL_STYLES.find(
        (ps) =>
          isCatalogItemAvailableForUser(avail, `part:pedal:${ps.id}`, isDevUser, true) &&
          isPartCompatibleWithDevBike(activeDevBike, 'pedals', ps.id) &&
          getItemPrice(`part:pedal:${ps.id}`) <= 0
      );
      if (freePedal) {
        onChange({ ...config, pedalStyle: freePedal.id });
        return;
      }
      const freeCustom = customPedalsList.find((cp) => {
        const cid = getCustomPartCatalogId(cp);
        return getItemPrice(cid, cp.price) <= 0;
      });
      onChange({
        ...config,
        pedalStyle: freeCustom ? (`custom:${freeCustom.id}` as const) : PEDAL_STYLES[0].id,
      });
      return;
    }

    if (itemId.startsWith('part:custom-part:')) {
      const partToken = itemId.slice('part:custom-part:'.length);
      const rawPartId = partToken.startsWith('custom:') ? partToken.slice(7) : partToken;
      const matchesToken = (v?: string) => v === partToken || v === rawPartId;
      const nextPartIds = { ...(config.customPartIds ?? {}) };
      for (const [slotKey, val] of Object.entries(nextPartIds)) {
        if (matchesToken(val)) {
          delete nextPartIds[slotKey as keyof typeof nextPartIds];
        }
      }
      const nextExtras = (config.extraCustomParts ?? []).filter((t) => !matchesToken(t));
      onChange({
        ...config,
        customPartIds: nextPartIds,
        extraCustomParts: nextExtras,
      });
    }
  };

  const handleCancelPendingPurchase = () => {
    clearTryOnPreview();
    setPendingPurchase(null);
    setPurchaseError(null);
  };

  const getBuildRequiredCatalogIds = (buildCfg: BikeConfig): Array<{ id: string; price: number }> =>
    getBikeConfigRequiredItems(
      buildCfg,
      (id) => getItemPrice(id),
      ownedItems,
      isDevUser,
      devPublicState?.customParts
    );

  useEffect(() => {
    if (isMtb && !mtbCatAvail && fixieCatAvail && !raceMtbOnly) {
      if (onSwitchCategory) onSwitchCategory('fixie');
      else onChange({ ...config, category: 'fixie' });
    } else if (!isMtb && !fixieCatAvail && mtbCatAvail && !dragFixieOnly) {
      if (onSwitchCategory) onSwitchCategory('mtb');
      else onChange({ ...config, category: 'mtb' });
    }
  }, [isMtb, fixieCatAvail, mtbCatAvail, raceMtbOnly, dragFixieOnly, onSwitchCategory, onChange, config]);

  useEffect(() => {
    const tabHidden =
      !isCatalogItemAvailableForUser(avail, `feature:customizer-tab-${tab}`, isDevUser, true) ||
      (!isMtb && tab === 'hub') ||
      (tab === 'parts' && customGeneralPartsList.length === 0) ||
      (tab === 'cockpit' && handlebarDisabled) ||
      (tab === 'stem' && stemDisabled) ||
      (tab === 'paint' && finishDisabled);
    if (tabHidden) {
      const candidateOrder: CustomTab[] = [
        'frameset',
        'wheels',
        'crankset',
        'cockpit',
        'stem',
        'parts',
        'paint',
        'character',
        'saved',
      ];
      const fallback =
        candidateOrder.find((cand) => {
          if (cand === 'cockpit' && handlebarDisabled) return false;
          if (cand === 'stem' && stemDisabled) return false;
          if (cand === 'paint' && finishDisabled) return false;
          if (cand === 'parts' && customGeneralPartsList.length === 0) return false;
          return isCatalogItemAvailableForUser(
            avail,
            `feature:customizer-tab-${cand}`,
            isDevUser,
            true
          );
        }) ?? 'frameset';
      if (fallback !== tab) {
        setTab(fallback);
        onTabChange?.(fallback);
      }
      onStopHubSoundPreview?.();
    } else if (tab !== 'hub') {
      onStopHubSoundPreview?.();
    }
  }, [
    isMtb,
    tab,
    avail,
    isDevUser,
    customGeneralPartsList.length,
    handlebarDisabled,
    stemDisabled,
    finishDisabled,
    onTabChange,
    onStopHubSoundPreview,
  ]);

  useEffect(() => {
    return () => {
      onStopHubSoundPreview?.();
      onPreviewConfigRef.current?.(null);
    };
  }, [onStopHubSoundPreview]);

  const hasDiscWheel =
    config.wheelset === 'trispoke-disc' || config.wheelset === 'dual-disc';
  const matchingBuild = findMatchingSavedBuild(savedBuilds, config, activeSavedBuildId);
  const selectedSavedBuild = activeSavedBuildId
    ? savedBuilds.find((b) => b.id === activeSavedBuildId) ?? null
    : null;
  const canOverwriteSelected =
    selectedSavedBuild !== null && !areBikeConfigsEqual(selectedSavedBuild.config, config);
  const fixieBuildCount = savedBuilds.filter((b) => b.category === 'fixie').length;
  const mtbBuildCount = savedBuilds.filter((b) => b.category === 'mtb').length;
  const filteredSavedBuilds = savedBuilds.filter((b) =>
    savedFilter === 'all' ? true : b.category === savedFilter
  );
  const suggestedName = suggestBuildName(config);

  const handleSaveNewBuild = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    onSaveBuild(buildNameDraft);
    setBuildNameDraft('');
  };

  const handleApplyDiscUrl = () => {
    const cleaned = discUrlDraft.trim();
    if (hasDiscWheel) {
      onChange({
        ...config,
        discImageUrl: cleaned,
      });
      return;
    }
    handleSelectCatalogOption(
      'part:wheelset:trispoke-disc',
      'Pro 3-Spoke + Carbon Disc',
      undefined,
      () =>
        onChange({
          ...config,
          discImageUrl: cleaned,
          wheelset: 'trispoke-disc',
        })
    );
  };

  const handleClearDiscUrl = () => {
    setDiscUrlDraft('');
    onChange({ ...config, discImageUrl: '' });
  };

  const holdCamProps = (key: FreecamControlKey) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onFreecamKey(key, true);
    },
    onPointerUp: () => onFreecamKey(key, false),
    onPointerCancel: () => onFreecamKey(key, false),
    onPointerLeave: () => onFreecamKey(key, false),
  });

  if (montageShooting) {
    return null;
  }

  return (
    <>
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-5 [@media(max-height:500px)]:p-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.625rem,env(safe-area-inset-bottom))]">
      {/* Top Bar: Build Title + Camera Mode + Back / Play */}
      <div className="flex items-center justify-between gap-2 sm:gap-3 pointer-events-auto min-w-0">
        <div className="bg-stone-950/90 border border-stone-800 rounded-lg px-2.5 py-1.5 sm:px-4 sm:py-2 shadow-lg min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-display text-sm sm:text-lg font-bold text-stone-100 leading-tight truncate">
              {isMtb ? 'MTB Crit 1×9 Build' : 'Fixie Track Build'}
            </h2>
            <span
              data-testid="customizer-wallet-cash"
              className="px-2 py-0.5 text-[11px] font-mono-num font-bold bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 rounded shrink-0"
            >
              ₱{cashBalance.toLocaleString()}
              {isDevUser ? ' · Dev' : ''}
            </span>
            {matchingBuild && (
              <span className="hidden sm:inline-block px-2 py-0.5 text-[11px] font-semibold bg-amber-400/15 border border-amber-400/40 text-amber-300 rounded truncate max-w-[180px]">
                {matchingBuild.name}
              </span>
            )}
          </div>
          <p className="hidden md:block text-xs text-stone-400 truncate [@media(max-height:500px)]:hidden">
            {camMode === 'freecam'
              ? 'Freecam active · Drag look · WASD / I J K L fly · Q/E height · = / - Zoom'
              : isMtb
              ? 'Rigid XC Crit framesets, 1×9 Shimano XT drivetrain & hydraulic disc rotors'
              : 'Drag upper viewport to orbit & inspect frame geometry, cranks, and straps'}
          </p>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            aria-pressed={camMode === 'freecam'}
            onClick={() => onChangeCamMode(camMode === 'orbit' ? 'freecam' : 'orbit')}
            className={`px-2.5 sm:px-3.5 py-1.5 min-h-[36px] sm:min-h-[40px] text-xs sm:text-sm font-semibold border rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              camMode === 'freecam'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-900/95 hover:bg-stone-800 border-stone-700 text-stone-200'
            }`}
          >
            {camMode === 'freecam' ? 'Freecam On' : 'Freecam'}
          </button>
          {camMode === 'freecam' && onToggleFollowBike && (
            <button
              type="button"
              aria-pressed={followBike}
              onClick={onToggleFollowBike}
              className={`px-2.5 sm:px-3.5 py-1.5 min-h-[36px] sm:min-h-[40px] text-xs sm:text-sm font-semibold border rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                followBike
                  ? 'bg-emerald-400 border-emerald-300 text-stone-950 font-bold'
                  : 'bg-stone-900/95 hover:bg-stone-800 border-emerald-400/60 text-emerald-300'
              }`}
            >
              {followBike ? 'Follow ON' : 'Follow Bike'}
            </button>
          )}
          {onToggleMontage && (
            <button
              type="button"
              aria-pressed={montageOpen}
              onClick={onToggleMontage}
              className={`px-2.5 sm:px-3.5 py-1.5 min-h-[36px] sm:min-h-[40px] text-xs sm:text-sm font-semibold border rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                montageOpen
                  ? 'bg-rose-600 border-rose-400 text-white font-bold'
                  : 'bg-stone-900/95 hover:bg-stone-800 border-amber-400/70 text-amber-300'
              }`}
            >
              {montageOpen ? 'Montage On' : 'Montage'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              clearTryOnPreview();
              onClose();
            }}
            className="px-2.5 sm:px-4 py-1.5 min-h-[36px] sm:min-h-[40px] text-xs sm:text-sm font-semibold text-stone-200 bg-stone-900/95 hover:bg-stone-800 border border-stone-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Back
          </button>
          <button
            type="button"
            data-start="true"
            onClick={() => {
              clearTryOnPreview();
              onPlay();
            }}
            className="font-display px-3 sm:px-5 py-1.5 min-h-[36px] sm:min-h-[40px] text-xs sm:text-sm font-bold text-stone-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Ride Build
          </button>
        </div>
      </div>

      {/* Side-Docked Customization Rails: Tabs on Left, Parts on Right, Open Bike Viewport in Center */}
      {(() => {
        const customizerTabs = [
          ...(isTabAvailable('frameset')
            ? [
                {
                  id: 'frameset' as const,
                  label: isMtb || customForksList.length > 0 ? 'Frames & Forks' : 'Frames',
                  shortLabel: 'Frames',
                },
              ]
            : []),
          ...(isTabAvailable('wheels')
            ? [{ id: 'wheels' as const, label: 'Wheels', shortLabel: 'Wheels' }]
            : []),
          ...(isMtb && customHubAvail && isTabAvailable('hub')
            ? [{ id: 'hub' as const, label: 'Hub', shortLabel: 'Hub' }]
            : []),
          ...(isTabAvailable('crankset')
            ? [
                {
                  id: 'crankset' as const,
                  label: isMtb ? '1x Drivetrain' : 'Cranks',
                  shortLabel: isMtb ? '1x Gear' : 'Cranks',
                },
              ]
            : []),
          ...(!handlebarDisabled && isTabAvailable('cockpit')
            ? [{ id: 'cockpit' as const, label: 'Handlebars', shortLabel: 'Bars' }]
            : []),
          ...(!stemDisabled && isTabAvailable('stem')
            ? [{ id: 'stem' as const, label: 'Stem', shortLabel: 'Stem' }]
            : []),
          ...(customGeneralPartsList.length > 0 && isTabAvailable('parts')
            ? [
                {
                  id: 'parts' as const,
                  label: `Parts (${customGeneralPartsList.length})`,
                  shortLabel: `Parts (${customGeneralPartsList.length})`,
                },
              ]
            : []),
          ...(!finishDisabled && isTabAvailable('paint')
            ? [{ id: 'paint' as const, label: 'Finish', shortLabel: 'Finish' }]
            : []),
          ...(isTabAvailable('character')
            ? [{ id: 'character' as const, label: 'Character', shortLabel: 'Rider' }]
            : []),
          ...(isTabAvailable('saved')
            ? [
                {
                  id: 'saved' as const,
                  label: `Builds (${savedBuilds.length})`,
                  shortLabel: `Builds (${savedBuilds.length})`,
                },
              ]
            : []),
        ] as const;
        const activeTabMeta =
          customizerTabs.find((t) => t.id === tab) ?? customizerTabs[0] ?? null;

        return (
          <div className="flex-1 min-h-0 flex items-stretch justify-between gap-2 sm:gap-3 [@media(max-height:500px)]:gap-2 mt-2 sm:mt-3 [@media(max-height:500px)]:mt-1.5 pointer-events-none">
            {/* LEFT SIDEBAR: Scrollable Category & Tab Menu */}
            {!montageOpen && (
              <aside
                data-testid="customizer-tabs-rail"
                aria-label="Customization categories"
                className="w-[126px] sm:w-[154px] [@media(max-height:500px)]:w-[116px] shrink-0 max-h-full flex flex-col gap-1.5 [@media(max-height:500px)]:gap-1 bg-stone-950/90 backdrop-blur-md border border-stone-800 rounded-xl p-1.5 sm:p-2 [@media(max-height:500px)]:p-1 shadow-2xl pointer-events-auto"
              >
                {(fixieCatAvail || mtbCatAvail) && (
                  <div
                    role="group"
                    aria-label="Bike category"
                    className="grid grid-cols-1 gap-1 p-1 bg-stone-900 border border-stone-800 rounded-lg shrink-0"
                  >
                    {fixieCatAvail && (
                      <button
                        type="button"
                        data-category="fixie"
                        aria-pressed={!isMtb}
                        disabled={raceMtbOnly}
                        title={raceMtbOnly ? 'Criterium Race allows MTBs only' : undefined}
                        onClick={() => {
                          if (!raceMtbOnly) {
                            if (onSwitchCategory) onSwitchCategory('fixie');
                            else onChange({ ...config, category: 'fixie' });
                          }
                        }}
                        className={`w-full px-2 py-1.5 [@media(max-height:500px)]:py-1 text-[11px] font-display font-bold rounded-md transition-colors whitespace-nowrap ${
                          raceMtbOnly
                            ? 'text-stone-600 cursor-not-allowed line-through'
                            : !isMtb
                            ? 'bg-amber-400 text-stone-950 cursor-pointer'
                            : 'text-stone-300 hover:text-white cursor-pointer'
                        }`}
                      >
                        {dragFixieOnly ? 'Fixie Only' : 'Fixie'}
                      </button>
                    )}
                    {mtbCatAvail && (
                      <button
                        type="button"
                        data-category="mtb"
                        aria-pressed={isMtb}
                        disabled={dragFixieOnly}
                        title={dragFixieOnly ? '200m Drag Sprint allows Fixies only' : undefined}
                        onClick={() => {
                          if (!dragFixieOnly) {
                            if (onSwitchCategory) onSwitchCategory('mtb');
                            else onChange({ ...config, category: 'mtb' });
                          }
                        }}
                        className={`w-full px-2 py-1.5 [@media(max-height:500px)]:py-1 text-[11px] font-display font-bold rounded-md transition-colors whitespace-nowrap ${
                          dragFixieOnly
                            ? 'text-stone-600 cursor-not-allowed line-through'
                            : isMtb
                            ? 'bg-amber-400 text-stone-950 cursor-pointer'
                            : 'text-stone-300 hover:text-white cursor-pointer'
                        }`}
                      >
                        {raceMtbOnly ? 'MTB Only' : 'MTB Crit'}
                      </button>
                    )}
                  </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 pr-0.5">
                  {customizerTabs.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-tab={item.id}
                      onClick={() => {
                        setTab(item.id);
                        onTabChange?.(item.id);
                        if (collapsed) setCollapsed(false);
                      }}
                      className={`w-full text-left px-2.5 py-2 [@media(max-height:500px)]:px-2 [@media(max-height:500px)]:py-1.5 text-[11px] sm:text-xs [@media(max-height:500px)]:text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap truncate shrink-0 ${
                        tab === item.id && !collapsed
                          ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold shadow'
                          : 'bg-stone-900/70 border-stone-800/80 text-stone-300 hover:text-white hover:bg-stone-800 hover:border-stone-700'
                      }`}
                    >
                      <span className="sm:hidden [@media(max-height:500px)]:inline">{item.shortLabel}</span>
                      <span className="hidden sm:inline [@media(max-height:500px)]:hidden">{item.label}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  aria-expanded={!collapsed}
                  aria-label={collapsed ? 'Show customization parts' : 'Collapse parts panel to inspect bike'}
                  onClick={() => setCollapsed((prev) => !prev)}
                  className="w-full shrink-0 px-2 py-2 [@media(max-height:500px)]:py-1.5 text-[11px] font-semibold text-stone-200 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {collapsed ? 'Show Parts' : 'Inspect Bike'}
                </button>
              </aside>
            )}

            {/* CENTER: Open unobstructed 3D Bike Viewport (optional Freecam controls sit tucked at bottom/top edges) */}
            <div className="flex-1 min-w-0 flex flex-col justify-between pointer-events-none">
              {camMode === 'freecam' && (
                <>
                  <div className="self-center mt-0.5 pointer-events-none">
                    <FreecamSpeedControl
                      compact
                      speed={freecamSpeed}
                      onChange={onFreecamSpeedChange}
                    />
                  </div>
                  <div className="flex items-end justify-between gap-2 pb-1 pointer-events-none">
            <div className="flex flex-col items-center gap-1 pointer-events-auto">
            <button
              type="button"
              aria-label="Freecam move forward"
              {...holdCamProps('fwd')}
              className="w-10 h-9 sm:w-11 sm:h-10 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-lg text-[11px] font-bold text-stone-100 shadow-lg select-none touch-none cursor-pointer"
            >
              FWD
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Freecam move left"
                {...holdCamProps('left')}
                className="w-10 h-9 sm:w-11 sm:h-10 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-lg text-[11px] font-bold text-stone-100 shadow-lg select-none touch-none cursor-pointer"
              >
                L
              </button>
              <button
                type="button"
                aria-label="Freecam move back"
                {...holdCamProps('back')}
                className="w-10 h-9 sm:w-11 sm:h-10 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-lg text-[11px] font-bold text-stone-100 shadow-lg select-none touch-none cursor-pointer"
              >
                BK
              </button>
              <button
                type="button"
                aria-label="Freecam move right"
                {...holdCamProps('right')}
                className="w-10 h-9 sm:w-11 sm:h-10 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-lg text-[11px] font-bold text-stone-100 shadow-lg select-none touch-none cursor-pointer"
              >
                R
              </button>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1 pointer-events-auto">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Rotate camera left"
                title="Hold to rotate camera left (360°)"
                {...holdCamProps('tiltLeft')}
                className="h-8 sm:h-9 px-2.5 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-lg text-[11px] font-bold text-amber-300 shadow-lg select-none touch-none cursor-pointer"
              >
                ↺ L
              </button>
              <button
                type="button"
                aria-label="Rotate camera right"
                title="Hold to rotate camera right (360°)"
                {...holdCamProps('tiltRight')}
                className="h-8 sm:h-9 px-2.5 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-lg text-[11px] font-bold text-amber-300 shadow-lg select-none touch-none cursor-pointer"
              >
                R ↻
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Zoom out"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onFreecamZoomStep(-0.34);
                  onFreecamKey('zoomOut', true);
                }}
                onPointerUp={() => onFreecamKey('zoomOut', false)}
                onPointerCancel={() => onFreecamKey('zoomOut', false)}
                onPointerLeave={() => onFreecamKey('zoomOut', false)}
                className="h-9 sm:h-10 px-2.5 sm:px-3 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-lg text-xs font-bold text-stone-100 shadow-lg select-none touch-none cursor-pointer"
              >
                Zoom -
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onFreecamZoomStep(0.34);
                  onFreecamKey('zoomIn', true);
                }}
                onPointerUp={() => onFreecamKey('zoomIn', false)}
                onPointerCancel={() => onFreecamKey('zoomIn', false)}
                onPointerLeave={() => onFreecamKey('zoomIn', false)}
                className="h-9 sm:h-10 px-2.5 sm:px-3 flex items-center justify-center bg-amber-400/95 active:bg-amber-300 border border-amber-300 rounded-lg text-xs font-bold text-stone-950 shadow-lg select-none touch-none cursor-pointer"
              >
                Zoom +
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Freecam move down"
                {...holdCamProps('down')}
                className="h-9 sm:h-10 px-2.5 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-lg text-[11px] font-bold text-stone-200 shadow-lg select-none touch-none cursor-pointer"
              >
                DN
              </button>
              <button
                type="button"
                aria-label="Freecam move up"
                {...holdCamProps('up')}
                className="h-9 sm:h-10 px-2.5 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-lg text-[11px] font-bold text-stone-200 shadow-lg select-none touch-none cursor-pointer"
              >
                UP
              </button>
              <button
                type="button"
                aria-label="Reset freecam view"
                onClick={onResetFreecam}
                className="h-9 sm:h-10 px-2.5 flex items-center justify-center bg-stone-900/90 hover:bg-stone-800 border border-stone-700 rounded-lg text-[11px] font-semibold text-stone-300 shadow-lg cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>
                  </div>
                </>
              )}
            </div>

            {/* RIGHT SIDEBAR: Scrollable Bike Parts & Options Menu */}
            {!montageOpen && !collapsed && (
              <aside
                data-testid="customizer-parts-rail"
                aria-label="Bike parts and options"
                className="customizer-parts-rail w-[228px] sm:w-[276px] md:w-[304px] lg:w-[324px] [@media(max-height:500px)]:w-[218px] shrink-0 max-h-full flex flex-col bg-stone-950/92 backdrop-blur-md border border-stone-800 rounded-xl shadow-2xl pointer-events-auto overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 px-3 py-2 [@media(max-height:500px)]:px-2.5 [@media(max-height:500px)]:py-1.5 border-b border-stone-800 bg-stone-900/70 shrink-0">
                  <span className="font-display text-xs sm:text-sm font-bold text-amber-400 truncate">
                    {activeTabMeta?.label ?? 'Customize'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCollapsed(true)}
                    className="px-2 py-0.5 text-[10px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 rounded cursor-pointer shrink-0"
                  >
                    Hide
                  </button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3 [@media(max-height:500px)]:p-2 space-y-2.5 [@media(max-height:500px)]:space-y-2">
        {!collapsed && tab === 'frameset' && !isMtb && (
          <div className="mt-2.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Framesets
              </span>
            </div>
            <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:overflow-visible sm:pb-0">
              {FRAMESETS.filter((fs) =>
                isCatalogItemAvailableForUser(avail, `bike:${fs.id}`, isDevUser, true)
              ).map((fs) => {
                const active = !config.devBikeId && config.frameset === fs.id;
                const stockOverride = devPublicState?.stockBikeOverrides?.[fs.id];
                const catalogId = `bike:${fs.id}`;
                const displayName = stockOverride?.name || fs.name;
                const unlocked = isUnlocked(catalogId, stockOverride?.price);
                return (
                  <button
                    key={fs.id}
                    type="button"
                    onClick={() => {
                      const tsunamiHex =
                        fs.id === 'tsunami-snm100'
                          ? TSUNAMI_COLORWAYS.find((c) => c.id === config.tsunamiColorway)?.hex ??
                            fs.factoryHex
                          : fs.factoryHex;
                      const nextBase: BikeConfig = {
                        ...config,
                        devBikeId: null,
                        frameset: fs.id,
                        frameColor: tsunamiHex,
                      };
                      handleSelectCatalogOption(catalogId, displayName, stockOverride?.price, () =>
                        onChange(
                          stockOverride
                            ? applyDevBikeToBikeConfig(nextBase, stockOverride, {
                                preserveColor: fs.id === 'tsunami-snm100',
                              })
                            : nextBase
                        )
                      );
                    }}
                    className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {displayName}
                      </div>
                      {renderPriceBadge(catalogId, stockOverride?.price)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                      {(() => {
                        const tunedWeight = resolveFrameWeightKg(
                          `stock:${fs.id}`,
                          devPublicState?.bikeTunes,
                          'fixie'
                        );
                        return stockOverride
                          ? `Studio Tuned · ${tunedWeight.toFixed(1)} kg · ${stockOverride.importedParts.length} 3D assets`
                          : `${fs.material} · ${tunedWeight.toFixed(1)} kg`;
                      })()}
                    </div>
                  </button>
                );
              })}
              {devBikesForCategory.map((db) => {
                const active = config.devBikeId === db.id;
                const catalogId = `bike:dev:${db.id}`;
                const unlocked = isUnlocked(catalogId, db.price);
                const tunedWeight = resolveFrameWeightKg(
                  `dev:${db.id}`,
                  devPublicState?.bikeTunes,
                  'fixie'
                );
                const desc = db.description?.trim();
                return (
                  <button
                    key={db.id}
                    type="button"
                    data-dev-bike={db.id}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, db.name, db.price, () =>
                        onChange(applyDevBikeToBikeConfig(config, db))
                      )
                    }
                    className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {db.name}
                      </div>
                      {renderPriceBadge(catalogId, db.price)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                      {desc ? `${desc} · ${tunedWeight.toFixed(1)} kg` : `Track Frameset · ${tunedWeight.toFixed(1)} kg`}
                    </div>
                  </button>
                );
              })}
            </div>

            {config.frameset === 'tsunami-snm100' &&
              !frameColorsDisabled &&
              visibleTsunamiColorways.length > 0 && (
              <div className="pt-2 border-t border-stone-800/80 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Tsunami SNM100 Colorways (3D GLB)
                    {visibleTsunamiColorways.length === 1 ? ' · Only Option' : ''}
                  </span>
                  <span className="text-[11px] text-stone-400">
                    {TSUNAMI_COLORWAYS.find((c) => c.id === config.tsunamiColorway)?.name ?? 'Crimson Red'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {visibleTsunamiColorways.map((cw) => {
                    const active = config.tsunamiColorway === cw.id && (frameColorsRestricted || config.frameColor.toLowerCase() === cw.hex.toLowerCase());
                    return (
                      <button
                        key={cw.id}
                        type="button"
                        data-tsunami-colorway={cw.id}
                        onClick={() =>
                          onChange({
                            ...config,
                            tsunamiColorway: cw.id,
                            ...(frameColorsRestricted ? {} : { frameColor: cw.hex }),
                          })
                        }
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-stone-800 border-amber-400 text-white'
                            : 'bg-stone-900/80 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-4 h-4 rounded-sm border border-stone-500 shrink-0"
                          style={{ backgroundColor: cw.hex }}
                        />
                        <span>{cw.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!frameColorsDisabled &&
              visibleFrameSwatches.length > 0 &&
              (config.frameset !== 'tsunami-snm100' ||
                (activeDevBike?.customFrameColorVariants?.length ?? 0) > 0 ||
                frameColorsRestricted) && (
              <div
                data-testid="frames-tab-color-variants"
                className="pt-2 border-t border-stone-800/80 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Frame Colors{visibleFrameSwatches.length === 1 ? ' · 1 Color Only' : ''}
                  </span>
                  <span className="text-[11px] text-stone-400">
                    {visibleFrameSwatches.find(
                      (sw) => sw.hex.toLowerCase() === config.frameColor.toLowerCase()
                    )?.name ?? config.frameColor.toUpperCase()}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {visibleFrameSwatches.map((swatch) => {
                    const active = config.frameColor.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        title={swatch.name}
                        aria-label={`Frame color ${swatch.name}`}
                        onClick={() => {
                          if (previewConfig) {
                            const nextPreview = { ...previewConfig, frameColor: swatch.hex };
                            setPreviewConfig(nextPreview);
                            onPreviewConfig?.(nextPreview);
                          } else {
                            rawOnChange({ ...config, frameColor: swatch.hex });
                          }
                        }}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-stone-800 border-amber-400 text-white'
                            : 'bg-stone-900/80 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-3.5 h-3.5 rounded-sm border border-stone-500 shrink-0"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        <span>{swatch.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {customFrames.length > 0 && (
              <div className="pt-2 space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Your Custom Framesets ({customFrames.length})
                </span>
                <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible sm:pb-0">
                  {customFrames.map((cf) => {
                    const active = config.frameset === 'custom' && config.customFrameId === cf.id;
                    return (
                      <button
                        key={cf.id}
                        type="button"
                        onClick={() =>
                          onChange({
                            ...config,
                            frameset: 'custom',
                            customFrameId: cf.id,
                          })
                        }
                        className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-stone-800 border-amber-400 text-white'
                            : 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        }`}
                      >
                        <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug">
                          {cf.name}
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                          {`${resolveFrameWeightKg(
                            'stock:custom',
                            devPublicState?.bikeTunes,
                            'fixie'
                          ).toFixed(1)} kg · Custom XYZ · ${cf.description}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {customForksList.length > 0 && (
              <div className="pt-2 border-t border-stone-800 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  3D Track Fork ({customForksList.length + (isCatalogItemAvailableForUser(avail, 'part:fixie-fork:stock', isDevUser, true) && isPartCompatibleWithDevBike(activeDevBike, 'forks', 'stock') ? 1 : 0)})
                </div>
                <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible sm:pb-0">
                  {isCatalogItemAvailableForUser(avail, 'part:fixie-fork:stock', isDevUser, true) &&
                    isPartCompatibleWithDevBike(activeDevBike, 'forks', 'stock') && (
                    <button
                      type="button"
                      data-testid="fork-option-stock"
                      onClick={() =>
                        handleSelectCatalogOption('part:fixie-fork:stock', 'Stock Frameset Fork', 0, () =>
                          onChange({ ...config, fixieFork: 'stock' })
                        )
                      }
                      className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        (config.fixieFork ?? 'stock') === 'stock'
                          ? 'bg-stone-800 border-amber-400 text-white'
                          : 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                          Stock Frameset Fork
                        </div>
                        {renderPriceBadge('part:fixie-fork:stock', 0)}
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                        Matched frameset fork
                      </div>
                    </button>
                  )}
                  {customForksList.map((cp) => {
                    const customKey = `custom:${cp.id}` as const;
                    const active = config.fixieFork === customKey;
                    const catalogId = getCustomPartCatalogId(cp);
                    const unlocked = isUnlocked(catalogId, cp.price);
                    return (
                      <button
                        key={catalogId}
                        type="button"
                        data-testid={`fork-option-${customKey}`}
                        onClick={() =>
                          handleSelectCatalogOption(catalogId, cp.name, cp.price, () =>
                            onChange({ ...config, fixieFork: customKey })
                          )
                        }
                        className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-stone-800 border-amber-400 text-white'
                            : unlocked
                            ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                            : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                            {cp.name}
                          </div>
                          {renderPriceBadge(catalogId, cp.price)}
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                          {cp.spec || 'Studio Custom 3D Fork'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {!collapsed && tab === 'frameset' && isMtb && (
          <div className="mt-2.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                MTB Crit Framesets
              </span>
            </div>
            <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:overflow-visible sm:pb-0">
              {ALL_MTB_FRAMESETS.filter((fs) =>
                isCatalogItemAvailableForUser(
                  avail,
                  `bike:${fs.id}`,
                  isDevUser,
                  fs.id === 'elves-nandor'
                )
              ).map((fs) => {
                const active = !config.devBikeId && config.mtbFrameset === fs.id;
                const stockOverride = devPublicState?.stockBikeOverrides?.[fs.id];
                const catalogId = `bike:${fs.id}`;
                const displayName = stockOverride?.name || fs.name;
                const unlocked = isUnlocked(catalogId, stockOverride?.price);
                return (
                  <button
                    key={fs.id}
                    type="button"
                    onClick={() => {
                      const nextBase: BikeConfig = {
                        ...config,
                        devBikeId: null,
                        mtbFrameset: fs.id,
                      };
                      handleSelectCatalogOption(catalogId, displayName, stockOverride?.price, () =>
                        onChange(
                          stockOverride
                            ? applyDevBikeToBikeConfig(nextBase, stockOverride)
                            : nextBase
                        )
                      );
                    }}
                    className={`shrink-0 w-[188px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {displayName}
                      </div>
                      {renderPriceBadge(catalogId, stockOverride?.price)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                      {(() => {
                        const tunedWeight = resolveFrameWeightKg(
                          `stock:${fs.id}`,
                          devPublicState?.bikeTunes,
                          'mtb'
                        );
                        return stockOverride
                          ? `Studio Tuned · ${tunedWeight.toFixed(1)} kg · ${stockOverride.importedParts.length} 3D assets`
                          : `${fs.material} · ${tunedWeight.toFixed(1)} kg`;
                      })()}
                    </div>
                  </button>
                );
              })}
              {devBikesForCategory.map((db) => {
                const active = config.devBikeId === db.id;
                const catalogId = `bike:dev:${db.id}`;
                const unlocked = isUnlocked(catalogId, db.price);
                const tunedWeight = resolveFrameWeightKg(
                  `dev:${db.id}`,
                  devPublicState?.bikeTunes,
                  'mtb'
                );
                const desc = db.description?.trim();
                return (
                  <button
                    key={db.id}
                    type="button"
                    data-dev-bike={db.id}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, db.name, db.price, () =>
                        onChange(applyDevBikeToBikeConfig(config, db))
                      )
                    }
                    className={`shrink-0 w-[188px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {db.name}
                      </div>
                      {renderPriceBadge(catalogId, db.price)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                      {desc ? `${desc} · ${tunedWeight.toFixed(1)} kg` : `MTB Frameset · ${tunedWeight.toFixed(1)} kg`}
                    </div>
                  </button>
                );
              })}
            </div>

            {!frameColorsDisabled && visibleFrameSwatches.length > 0 && (
              <div
                data-testid="mtb-frames-tab-color-variants"
                className="pt-2 border-t border-stone-800/80 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Frame Colors{visibleFrameSwatches.length === 1 ? ' · 1 Color Only' : ''}
                  </span>
                  <span className="text-[11px] text-stone-400">
                    {visibleFrameSwatches.find(
                      (sw) => sw.hex.toLowerCase() === config.frameColor.toLowerCase()
                    )?.name ?? config.frameColor.toUpperCase()}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {visibleFrameSwatches.map((swatch) => {
                    const active = config.frameColor.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        title={swatch.name}
                        aria-label={`Frame color ${swatch.name}`}
                        onClick={() => {
                          if (previewConfig) {
                            const nextPreview = {
                              ...previewConfig,
                              frameColor: swatch.hex,
                              mtbCustomPaint: true,
                            };
                            setPreviewConfig(nextPreview);
                            onPreviewConfig?.(nextPreview);
                          } else {
                            rawOnChange({
                              ...config,
                              frameColor: swatch.hex,
                              mtbCustomPaint: true,
                            });
                          }
                        }}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-stone-800 border-amber-400 text-white'
                            : 'bg-stone-900/80 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-3.5 h-3.5 rounded-sm border border-stone-500 shrink-0"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        <span>{swatch.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-stone-800">
              <div className="text-xs font-medium text-stone-300 mb-1.5">
                3D Fork Selection (Disc Ready)
              </div>
              <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0">
                {MTB_FORKS.filter(
                  (fk) =>
                    isCatalogItemAvailableForUser(avail, `part:mtb-fork:${fk.id}`, isDevUser, true) &&
                    isPartCompatibleWithDevBike(activeDevBike, 'forks', fk.id)
                ).map((fk) => {
                  const active = config.mtbFork === fk.id;
                  const catalogId = `part:mtb-fork:${fk.id}`;
                  const unlocked = isUnlocked(catalogId);
                  return (
                    <button
                      key={fk.id}
                      type="button"
                      onClick={() =>
                        handleSelectCatalogOption(catalogId, fk.name, undefined, () =>
                          onChange({ ...config, mtbFork: fk.id })
                        )
                      }
                      className={`shrink-0 w-[200px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-stone-800 border-amber-400 text-white'
                          : unlocked
                          ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                          : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                          {fk.name}
                        </div>
                        {renderPriceBadge(catalogId)}
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5 truncate">{fk.spec}</div>
                    </button>
                  );
                })}
                {customForksList.map((cp) => {
                  const customKey = `custom:${cp.id}` as const;
                  const active = config.mtbFork === customKey;
                  const catalogId = getCustomPartCatalogId(cp);
                  const unlocked = isUnlocked(catalogId, cp.price);
                  return (
                    <button
                      key={catalogId}
                      type="button"
                      data-testid={`fork-option-${customKey}`}
                      onClick={() =>
                        handleSelectCatalogOption(catalogId, cp.name, cp.price, () =>
                          onChange({ ...config, mtbFork: customKey })
                        )
                      }
                      className={`shrink-0 w-[200px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-stone-800 border-amber-400 text-white'
                          : unlocked
                          ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                          : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                          {cp.name}
                        </div>
                        {renderPriceBadge(catalogId, cp.price)}
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                        {cp.spec || 'Studio Custom 3D Fork'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab: Wheels */}
        {!collapsed && tab === 'wheels' && !isMtb && (
          <div className="mt-2.5 space-y-2.5">
            <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible sm:pb-0">
              {WHEELSETS.filter(
                (ws) =>
                  isCatalogItemAvailableForUser(avail, `part:wheelset:${ws.id}`, isDevUser, true) &&
                  isPartCompatibleWithDevBike(activeDevBike, 'wheelsets', ws.id)
              ).map((ws) => {
                const active = config.wheelset === ws.id;
                const catalogId = `part:wheelset:${ws.id}`;
                const unlocked = isUnlocked(catalogId);
                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, ws.name, undefined, () =>
                        onChange({ ...config, wheelset: ws.id })
                      )
                    }
                    className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {ws.name}
                      </div>
                      {renderPriceBadge(catalogId)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">{ws.spec}</div>
                  </button>
                );
              })}
              {(devPublicState?.customWheelsets ?? [])
                .filter(
                  (ws) =>
                    ws.chassis === 'fixie' &&
                    isCatalogItemAvailableForUser(
                      avail,
                      getCustomWheelsetCatalogId(ws),
                      isDevUser,
                      ws.available !== false
                    ) &&
                    isPartCompatibleWithDevBike(activeDevBike, 'wheelsets', `custom:${ws.id}`)
                )
                .map((ws) => {
                  const customKey = `custom:${ws.id}` as const;
                  const active = config.wheelset === customKey;
                  const catalogId = getCustomWheelsetCatalogId(ws);
                  const unlocked = isUnlocked(catalogId, ws.price);
                  return (
                    <button
                      key={catalogId}
                      type="button"
                      data-testid={`wheelset-option-${customKey}`}
                      onClick={() =>
                        handleSelectCatalogOption(catalogId, ws.name, ws.price, () =>
                          onChange({ ...config, wheelset: customKey })
                        )
                      }
                      className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-stone-800 border-amber-400 text-white'
                          : unlocked
                          ? 'bg-stone-900/80 border-amber-500/35 text-stone-300 hover:border-amber-400'
                          : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                          {ws.name}
                        </div>
                        {renderPriceBadge(catalogId, ws.price)}
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                        {ws.spec || 'Studio Custom 3D Wheelset'}
                      </div>
                    </button>
                  );
                })}
            </div>

            {discArtAvail && (
            <div className="pt-2 border-t border-stone-800 flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="sm:w-52 shrink-0">
                <label
                  htmlFor="disc-image-url-input"
                  className="block text-xs font-semibold text-stone-200"
                >
                  Disc Wheel Artwork URL
                </label>
                <p className="text-[11px] text-stone-400 leading-snug hidden sm:block">
                  Auto-cropped 1:1 to fill carbon disc wheels
                </p>
              </div>

              <div className="flex-1 flex items-center gap-2">
                <input
                  id="disc-image-url-input"
                  type="url"
                  value={discUrlDraft}
                  onChange={(e) => setDiscUrlDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyDiscUrl();
                    }
                  }}
                  placeholder="https://example.com/wheel-graphic.png"
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-stone-900 border border-stone-700 focus:border-amber-400 focus:outline-none rounded-md text-stone-100 placeholder:text-stone-500"
                />
                <button
                  type="button"
                  onClick={handleApplyDiscUrl}
                  disabled={!discUrlDraft.trim()}
                  className="px-3 py-1.5 text-xs font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Apply
                </button>
                {config.discImageUrl && (
                  <button
                    type="button"
                    onClick={handleClearDiscUrl}
                    className="px-3 py-1.5 text-xs font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-800">
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                <span className="text-xs font-medium text-stone-400 mr-1 shrink-0">Sidewall:</span>
                {TIRE_STYLES.filter((ts) =>
                  isPartCompatibleWithDevBike(activeDevBike, 'tireStyles', ts.id)
                ).map((ts) => {
                  const active = config.tireStyle === ts.id;
                  return (
                    <button
                      key={ts.id}
                      type="button"
                      onClick={() => onChange({ ...config, tireStyle: ts.id })}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-amber-400 border-amber-400 text-stone-950'
                          : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                      }`}
                    >
                      {ts.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {!collapsed && tab === 'wheels' && isMtb && (
          <div className="mt-2.5 space-y-2.5">
            <div>
              <div className="text-xs font-medium text-stone-300 mb-1.5">
                MTB Wheel Size (Strictly 25mm Rim Width · 160mm 6-Bolt Rotors)
              </div>
              <div className="grid grid-cols-3 gap-2">
                {MTB_WHEEL_SIZES.filter((sz) =>
                  isPartCompatibleWithDevBike(activeDevBike, 'wheelSizes', sz.id)
                ).map((sz) => {
                  const active = config.mtbWheelSize === sz.id;
                  return (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => onChange({ ...config, mtbWheelSize: sz.id })}
                      className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-stone-800 border-amber-400 text-white'
                          : 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                      }`}
                    >
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug">
                        {sz.name}
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5 truncate">{sz.spec}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-stone-800">
              <div className="text-xs font-medium text-stone-300 mb-1.5">
                MTB 32H 25mm Wheelset (9-Speed 11–32T Cassette)
              </div>
              <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible sm:pb-0">
                {MTB_WHEELSETS.filter(
                  (ws) =>
                    isCatalogItemAvailableForUser(
                      avail,
                      `part:mtb-wheelset:${ws.id}`,
                      isDevUser,
                      true
                    ) &&
                    isPartCompatibleWithDevBike(activeDevBike, 'wheelsets', ws.id)
                ).map((ws) => {
                  const active = config.mtbWheelset === ws.id;
                  const catalogId = `part:mtb-wheelset:${ws.id}`;
                  const unlocked = isUnlocked(catalogId);
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() =>
                        handleSelectCatalogOption(catalogId, ws.name, undefined, () =>
                          onChange({ ...config, mtbWheelset: ws.id })
                        )
                      }
                      className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-stone-800 border-amber-400 text-white'
                          : unlocked
                          ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                          : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                          {ws.name}
                        </div>
                        {renderPriceBadge(catalogId)}
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5 truncate">{ws.spec}</div>
                    </button>
                  );
                })}
                {(devPublicState?.customWheelsets ?? [])
                  .filter(
                    (ws) =>
                      ws.chassis === 'mtb' &&
                      isCatalogItemAvailableForUser(
                        avail,
                        getCustomWheelsetCatalogId(ws),
                        isDevUser,
                        ws.available !== false
                      ) &&
                      isPartCompatibleWithDevBike(activeDevBike, 'wheelsets', `custom:${ws.id}`)
                  )
                  .map((ws) => {
                    const customKey = `custom:${ws.id}` as const;
                    const active = config.mtbWheelset === customKey;
                    const catalogId = getCustomWheelsetCatalogId(ws);
                    const unlocked = isUnlocked(catalogId, ws.price);
                    return (
                      <button
                        key={catalogId}
                        type="button"
                        data-testid={`wheelset-option-${customKey}`}
                        onClick={() =>
                          handleSelectCatalogOption(catalogId, ws.name, ws.price, () =>
                            onChange({ ...config, mtbWheelset: customKey })
                          )
                        }
                        className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-stone-800 border-amber-400 text-white'
                            : unlocked
                            ? 'bg-stone-900/80 border-amber-500/35 text-stone-300 hover:border-amber-400'
                            : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                            {ws.name}
                          </div>
                          {renderPriceBadge(catalogId, ws.price)}
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                          {ws.spec || 'Studio Custom 3D Wheelset'}
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-800">
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                <span className="text-xs font-medium text-stone-400 mr-1 shrink-0">Sidewall:</span>
                {TIRE_STYLES.filter((ts) =>
                  isPartCompatibleWithDevBike(activeDevBike, 'tireStyles', ts.id)
                ).map((ts) => {
                  const active = config.tireStyle === ts.id;
                  return (
                    <button
                      key={ts.id}
                      type="button"
                      onClick={() => onChange({ ...config, tireStyle: ts.id })}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-amber-400 border-amber-400 text-stone-950'
                          : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                      }`}
                    >
                      {ts.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab: Custom Freehub Sound (MTB Only) */}
        {!collapsed && tab === 'hub' && isMtb && (
          <MtbHubPanel
            hubConfig={config.mtbHub ?? DEFAULT_MTB_HUB_CONFIG}
            onChangeHub={(nextHub: MtbHubConfig) => onChange({ ...config, mtbHub: nextHub })}
            onRegisterCustomHubBlob={(id, blob) => onRegisterCustomHubBlob?.(id, blob)}
            onPreviewHubSpeed={(speedKmh) => onPreviewHubSound?.(speedKmh)}
            onStopHubPreview={() => onStopHubSoundPreview?.()}
          />
        )}

        {/* Tab: Crankset & Drivetrain */}
        {!collapsed && tab === 'crankset' && !isMtb && (
          <div className="mt-2.5 space-y-2.5">
            <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-5 sm:overflow-visible sm:pb-0">
              {CRANKSETS.filter(
                (cs) =>
                  isCatalogItemAvailableForUser(avail, `part:crankset:${cs.id}`, isDevUser, true) &&
                  isPartCompatibleWithDevBike(activeDevBike, 'cranksets', cs.id)
              ).map((cs) => {
                const active = config.crankset === cs.id;
                const catalogId = `part:crankset:${cs.id}`;
                const unlocked = isUnlocked(catalogId);
                return (
                  <button
                    key={cs.id}
                    type="button"
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, cs.name, undefined, () =>
                        onChange({ ...config, crankset: cs.id })
                      )
                    }
                    className={`shrink-0 w-[180px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {cs.name}
                      </div>
                      {renderPriceBadge(catalogId)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">{cs.bcd}</div>
                  </button>
                );
              })}
              {customCranksetsList.map((cp) => {
                const customKey = `custom:${cp.id}` as const;
                const active = config.crankset === customKey;
                const catalogId = getCustomPartCatalogId(cp);
                const unlocked = isUnlocked(catalogId, cp.price);
                return (
                  <button
                    key={catalogId}
                    type="button"
                    data-testid={`crankset-option-${customKey}`}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, cp.name, cp.price, () =>
                        onChange({ ...config, crankset: customKey })
                      )
                    }
                    className={`shrink-0 w-[180px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {cp.name}
                      </div>
                      {renderPriceBadge(catalogId, cp.price)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                      {cp.spec || 'Studio Custom 3D Crankset'}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-stone-800 overflow-x-auto pb-0.5">
              <span className="text-xs font-medium text-stone-400 mr-1 shrink-0">Gear Ratio:</span>
              {GEAR_RATIOS.filter((gr) =>
                isPartCompatibleWithDevBike(activeDevBike, 'gearRatios', gr.id)
              ).map((gr) => {
                const active = config.gearRatioId === gr.id;
                return (
                  <button
                    key={gr.id}
                    type="button"
                    onClick={() => onChange({ ...config, gearRatioId: gr.id })}
                    className={`px-3 py-1.5 text-xs font-mono-num font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                    }`}
                  >
                    {gr.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-stone-800 overflow-x-auto pb-0.5">
              <span className="text-xs font-medium text-stone-400 mr-1 shrink-0">Pedals &amp; Straps:</span>
              {PEDAL_STYLES.filter(
                (ps) =>
                  isCatalogItemAvailableForUser(avail, `part:pedal:${ps.id}`, isDevUser, true) &&
                  isPartCompatibleWithDevBike(activeDevBike, 'pedals', ps.id)
              ).map((ps) => {
                const active = config.pedalStyle === ps.id;
                const catalogId = `part:pedal:${ps.id}`;
                return (
                  <button
                    key={ps.id}
                    type="button"
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, ps.name, 0, () =>
                        onChange({ ...config, pedalStyle: ps.id })
                      )
                    }
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                    }`}
                  >
                    <span>{ps.name}</span>
                    {getItemPrice(catalogId) > 0 && renderPriceBadge(catalogId)}
                  </button>
                );
              })}
              {customPedalsList.map((cp) => {
                const customKey = `custom:${cp.id}` as const;
                const active = config.pedalStyle === customKey;
                const catalogId = getCustomPartCatalogId(cp);
                return (
                  <button
                    key={catalogId}
                    type="button"
                    data-testid={`pedal-option-${customKey}`}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, cp.name, cp.price, () =>
                        onChange({ ...config, pedalStyle: customKey })
                      )
                    }
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                    }`}
                  >
                    <span>{cp.name}</span>
                    {renderPriceBadge(catalogId, cp.price)}
                  </button>
                );
              })}
            </div>

            {(visibleChainSwatches.length > 0 || visibleChainStyles.length > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-stone-800">
                {visibleChainSwatches.length > 0 ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-medium text-stone-400 mr-1 shrink-0">
                      Chain Finish{visibleChainSwatches.length === 1 ? ' (1 Color)' : ''}:
                    </span>
                    {visibleChainSwatches.map((sw) => {
                      const active = (config.chainColor ?? '#d4d4d8').toLowerCase() === sw.hex.toLowerCase();
                      return (
                        <button
                          key={sw.hex}
                          type="button"
                          title={sw.name}
                          aria-label={`Chain color ${sw.name}`}
                          onClick={() => onChange({ ...config, chainColor: sw.hex })}
                          className={`w-6 h-6 rounded-md border-2 transition-transform cursor-pointer ${
                            active ? 'border-amber-400 scale-110' : 'border-stone-700 hover:border-stone-500'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <span className="text-xs text-stone-500">Chain finishes disabled for this bike.</span>
                )}

                {visibleChainStyles.length > 0 && (
                  <div className="flex items-center gap-1 bg-stone-900 p-0.5 rounded-lg border border-stone-800 shrink-0">
                    {visibleChainStyles.map((st) => {
                      const active = (config.chainStyle ?? 'standard') === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => onChange({ ...config, chainStyle: st.id })}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-400 text-stone-950 font-bold'
                              : 'text-stone-300 hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="pt-2.5 border-t border-stone-800 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-stone-200">Roller Chain Slack</div>
                <div className="text-[11px] text-stone-400">
                  {chainSlackRestricted
                    ? 'Allowed tension presets for this bike (tightens while pedaling)'
                    : '0% (Taut track chain) to 100% (Loose street slack when stopped)'}
                </div>
              </div>
              {chainSlackRestricted ? (
                visibleChainSlacks.length > 0 ? (
                  <div className="flex items-center gap-1 bg-stone-900 p-0.5 rounded-lg border border-stone-800 shrink-0">
                    {visibleChainSlacks.map((opt) => {
                      const active = Math.abs((config.chainSlack ?? 0) - opt.value) < 0.01;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChange({ ...config, chainSlack: opt.value })}
                          className={`px-2.5 py-1 text-xs font-mono-num font-semibold rounded-md transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-400 text-stone-950 font-bold'
                              : 'text-stone-300 hover:text-white'
                          }`}
                        >
                          {Math.round(opt.value * 100)}%
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <span className="text-xs text-stone-500 shrink-0">Disabled</span>
                )
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.chainSlack ?? 0}
                    onChange={(e) => onChange({ ...config, chainSlack: Number(e.target.value) })}
                    className="w-28 sm:w-36 accent-amber-400 cursor-pointer"
                  />
                  <span className="text-xs font-mono-num font-bold text-amber-300 w-10 text-right">
                    {Math.round((config.chainSlack ?? 0) * 100)}%
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {!collapsed && tab === 'crankset' && isMtb && (
          <div className="mt-2.5 space-y-2.5">
            <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-5 sm:overflow-visible sm:pb-0">
              {MTB_CRANKSETS.filter(
                (cs) =>
                  isCatalogItemAvailableForUser(
                    avail,
                    `part:mtb-crankset:${cs.id}`,
                    isDevUser,
                    true
                  ) &&
                  isPartCompatibleWithDevBike(activeDevBike, 'cranksets', cs.id)
              ).map((cs) => {
                const active = config.mtbCrankset === cs.id;
                const catalogId = `part:mtb-crankset:${cs.id}`;
                const unlocked = isUnlocked(catalogId);
                return (
                  <button
                    key={cs.id}
                    type="button"
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, cs.name, undefined, () =>
                        onChange({ ...config, mtbCrankset: cs.id })
                      )
                    }
                    className={`shrink-0 w-[180px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {cs.name}
                      </div>
                      {renderPriceBadge(catalogId)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">{cs.spec}</div>
                  </button>
                );
              })}
              {customCranksetsList.map((cp) => {
                const customKey = `custom:${cp.id}` as const;
                const active = config.mtbCrankset === customKey;
                const catalogId = getCustomPartCatalogId(cp);
                const unlocked = isUnlocked(catalogId, cp.price);
                return (
                  <button
                    key={catalogId}
                    type="button"
                    data-testid={`crankset-option-${customKey}`}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, cp.name, cp.price, () =>
                        onChange({ ...config, mtbCrankset: customKey })
                      )
                    }
                    className={`shrink-0 w-[180px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {cp.name}
                      </div>
                      {renderPriceBadge(catalogId, cp.price)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                      {cp.spec || 'Studio Custom 3D Crankset'}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-stone-800 overflow-x-auto pb-0.5">
              <span className="text-xs font-medium text-stone-400 mr-1 shrink-0">
                1× Chainring (No Front Mech):
              </span>
              {MTB_CHAINRING_TEETH.map((teeth) => {
                const active = config.mtbChainringTeeth === teeth;
                return (
                  <button
                    key={teeth}
                    type="button"
                    onClick={() => onChange({ ...config, mtbChainringTeeth: teeth })}
                    className={`px-3 py-1.5 text-xs font-mono-num font-bold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                    }`}
                  >
                    {teeth}T
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-stone-800">
              <button
                type="button"
                aria-pressed={standSpinning}
                onClick={onToggleStandSpin}
                className={`px-2.5 py-1 text-xs font-display font-bold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  standSpinning
                    ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                    : 'bg-stone-900 hover:bg-stone-800 border-stone-600 text-stone-100'
                }`}
              >
                {standSpinning ? 'Cranks Spinning' : 'Spin Cranks'}
              </button>
              <span className="text-xs font-medium text-stone-400 mr-1 shrink-0">
                XT Shifter (11–32T):
              </span>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {MTB_CASSETTE_TEETH.map((cog, idx) => {
                  const engaged = activeCogIndex === idx;
                  const queued = targetCogIndex === idx && targetCogIndex !== activeCogIndex;
                  return (
                    <button
                      key={cog}
                      type="button"
                      onClick={() => onSetCogIndex(idx)}
                      className={`px-2.5 py-1 text-xs font-mono-num font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        engaged
                          ? 'bg-amber-400 border-amber-400 text-stone-950 font-bold'
                          : queued
                          ? 'bg-stone-800 border-cyan-400 text-cyan-300 font-bold'
                          : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                      }`}
                    >
                      {idx + 1}·{cog}T
                    </button>
                  );
                })}
              </div>
              {targetCogIndex !== activeCogIndex && !standSpinning && (
                <span className="text-[11px] font-medium text-cyan-300 whitespace-nowrap">
                  Queued {targetCogIndex + 1}·{MTB_CASSETTE_TEETH[targetCogIndex]}T — Spin Cranks to shift chain
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-stone-800 overflow-x-auto pb-0.5">
              <span className="text-xs font-medium text-stone-400 mr-1 shrink-0">Pedals &amp; Straps:</span>
              {PEDAL_STYLES.filter(
                (ps) =>
                  isCatalogItemAvailableForUser(avail, `part:pedal:${ps.id}`, isDevUser, true) &&
                  isPartCompatibleWithDevBike(activeDevBike, 'pedals', ps.id)
              ).map((ps) => {
                const active = config.pedalStyle === ps.id;
                const catalogId = `part:pedal:${ps.id}`;
                return (
                  <button
                    key={ps.id}
                    type="button"
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, ps.name, 0, () =>
                        onChange({ ...config, pedalStyle: ps.id })
                      )
                    }
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                    }`}
                  >
                    <span>{ps.name}</span>
                    {getItemPrice(catalogId) > 0 && renderPriceBadge(catalogId)}
                  </button>
                );
              })}
              {customPedalsList.map((cp) => {
                const customKey = `custom:${cp.id}` as const;
                const active = config.pedalStyle === customKey;
                const catalogId = getCustomPartCatalogId(cp);
                return (
                  <button
                    key={catalogId}
                    type="button"
                    data-testid={`pedal-option-${customKey}`}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, cp.name, cp.price, () =>
                        onChange({ ...config, pedalStyle: customKey })
                      )
                    }
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                    }`}
                  >
                    <span>{cp.name}</span>
                    {renderPriceBadge(catalogId, cp.price)}
                  </button>
                );
              })}
            </div>

            {(visibleChainSwatches.length > 0 || visibleChainStyles.length > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-stone-800">
                {visibleChainSwatches.length > 0 ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-medium text-stone-400 mr-1 shrink-0">
                      Chain Finish{visibleChainSwatches.length === 1 ? ' (1 Color)' : ''}:
                    </span>
                    {visibleChainSwatches.map((sw) => {
                      const active = (config.chainColor ?? '#d4d4d8').toLowerCase() === sw.hex.toLowerCase();
                      return (
                        <button
                          key={sw.hex}
                          type="button"
                          title={sw.name}
                          aria-label={`Chain color ${sw.name}`}
                          onClick={() => onChange({ ...config, chainColor: sw.hex })}
                          className={`w-6 h-6 rounded-md border-2 transition-transform cursor-pointer ${
                            active ? 'border-amber-400 scale-110' : 'border-stone-700 hover:border-stone-500'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <span className="text-xs text-stone-500">Chain finishes disabled for this bike.</span>
                )}

                {visibleChainStyles.length > 0 && (
                  <div className="flex items-center gap-1 bg-stone-900 p-0.5 rounded-lg border border-stone-800 shrink-0">
                    {visibleChainStyles.map((st) => {
                      const active = (config.chainStyle ?? 'standard') === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => onChange({ ...config, chainStyle: st.id })}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-400 text-stone-950 font-bold'
                              : 'text-stone-300 hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="pt-2.5 border-t border-stone-800 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-stone-200">Roller Chain Slack</div>
                <div className="text-[11px] text-stone-400">
                  {chainSlackRestricted
                    ? 'Allowed tension presets for this bike (tightens while pedaling)'
                    : '0% (Taut chain) to 100% (Loose slack when stopped)'}
                </div>
              </div>
              {chainSlackRestricted ? (
                visibleChainSlacks.length > 0 ? (
                  <div className="flex items-center gap-1 bg-stone-900 p-0.5 rounded-lg border border-stone-800 shrink-0">
                    {visibleChainSlacks.map((opt) => {
                      const active = Math.abs((config.chainSlack ?? 0) - opt.value) < 0.01;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChange({ ...config, chainSlack: opt.value })}
                          className={`px-2.5 py-1 text-xs font-mono-num font-semibold rounded-md transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-400 text-stone-950 font-bold'
                              : 'text-stone-300 hover:text-white'
                          }`}
                        >
                          {Math.round(opt.value * 100)}%
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <span className="text-xs text-stone-500 shrink-0">Disabled</span>
                )
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.chainSlack ?? 0}
                    onChange={(e) => onChange({ ...config, chainSlack: Number(e.target.value) })}
                    className="w-28 sm:w-36 accent-amber-400 cursor-pointer"
                  />
                  <span className="text-xs font-mono-num font-bold text-amber-300 w-10 text-right">
                    {Math.round((config.chainSlack ?? 0) * 100)}%
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: Handlebars */}
        {!collapsed && tab === 'cockpit' && !handlebarDisabled && !isMtb && (
          <div className="mt-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                3D Track &amp; Aero Handlebars ({HANDLEBARS.length})
              </span>
            </div>
            <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible sm:pb-0">
              {HANDLEBARS.filter(
                (hb) =>
                  hb.id !== 'custom' &&
                  isCatalogItemAvailableForUser(avail, `part:handlebar:${hb.id}`, isDevUser, true) &&
                  isPartCompatibleWithDevBike(activeDevBike, 'handlebars', hb.id)
              ).map((hb) => {
                const active = config.handlebar === hb.id;
                const catalogId = `part:handlebar:${hb.id}`;
                const unlocked = isUnlocked(catalogId);
                return (
                  <button
                    key={hb.id}
                    type="button"
                    data-handlebar={hb.id}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, hb.name, undefined, () =>
                        onChange({ ...config, handlebar: hb.id })
                      )
                    }
                    className={`shrink-0 w-[195px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {hb.name}
                      </div>
                      {renderPriceBadge(catalogId)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">{hb.spec}</div>
                  </button>
                );
              })}
              {customHandlebarsList.map((cp) => {
                const customKey = `custom:${cp.id}` as const;
                const active = config.handlebar === customKey;
                const catalogId = getCustomPartCatalogId(cp);
                const unlocked = isUnlocked(catalogId, cp.price);
                return (
                  <button
                    key={catalogId}
                    type="button"
                    data-handlebar={customKey}
                    data-testid={`handlebar-option-${customKey}`}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, cp.name, cp.price, () =>
                        onChange({ ...config, handlebar: customKey })
                      )
                    }
                    className={`shrink-0 w-[195px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {cp.name}
                      </div>
                      {renderPriceBadge(catalogId, cp.price)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                      {cp.spec || 'Studio Custom 3D Handlebar'}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-stone-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-stone-300 shrink-0">
                  OBJ Color (Dropbar 1){visibleCockpitSwatches.length === 1 ? ' · 1 Option' : ''}:
                </span>
                {!cockpitColorRestricted && (
                  <label className="flex items-center gap-1.5 bg-stone-900 border border-stone-700 rounded-md px-2 py-1 cursor-pointer">
                    <input
                      type="color"
                      aria-label="Handlebar OBJ color picker"
                      value={config.handlebarColor || '#1f2328'}
                      onChange={(e) => onChange({ ...config, handlebarColor: e.target.value })}
                      className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                    />
                    <span className="text-[11px] font-mono-num text-stone-200 uppercase">
                      {config.handlebarColor || '#1f2328'}
                    </span>
                  </label>
                )}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {visibleCockpitSwatches.map((sw) => {
                    const active = (config.handlebarColor || '#1f2328').toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.name}
                        aria-label={`Handlebar color ${sw.name}`}
                        onClick={() => onChange({ ...config, handlebarColor: sw.hex })}
                        className={`w-6 h-6 rounded-md border-2 transition-transform cursor-pointer ${
                          active ? 'border-amber-400 scale-110' : 'border-stone-700 hover:border-stone-500'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(!cockpitColorRestricted ||
                  isPartCompatibleWithDevBike(activeDevBike, 'cockpitColors', config.frameColor)) && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, handlebarColor: config.frameColor })}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 rounded-md transition-colors cursor-pointer"
                  >
                    Match Frame
                  </button>
                )}
                {(!cockpitColorRestricted ||
                  isPartCompatibleWithDevBike(activeDevBike, 'cockpitColors', config.accentColor)) && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, handlebarColor: config.accentColor })}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 rounded-md transition-colors cursor-pointer"
                  >
                    Match Accent
                  </button>
                )}
              </div>
            </div>

            {customHandlebars.length > 0 && (
              <div className="pt-2 space-y-2 border-t border-stone-800/70">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Your Custom Handlebars ({customHandlebars.length})
                </span>
                <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible sm:pb-0">
                  {customHandlebars.map((cb) => {
                    const active = config.handlebar === 'custom' && config.customHandlebarId === cb.id;
                    return (
                      <button
                        key={cb.id}
                        type="button"
                        onClick={() =>
                          onChange({
                            ...config,
                            handlebar: 'custom',
                            customHandlebarId: cb.id,
                          })
                        }
                        className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-stone-800 border-amber-400 text-white'
                            : 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        }`}
                      >
                        <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug">
                          {cb.name}
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                          {Math.round(cb.gripX * 200)}cm · {cb.finishStyle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-stone-800">
              <div>
                <div className="text-xs font-semibold text-stone-200">Blinking Rear Tail Light</div>
                <div className="text-[11px] text-stone-400 hidden sm:block">
                  High-visibility red strobe mounted beneath the track saddle
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.rearTailLight}
                onClick={() => onChange({ ...config, rearTailLight: !config.rearTailLight })}
                className={`px-4 py-1.5 text-xs font-bold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  config.rearTailLight
                    ? 'bg-rose-600 border-rose-500 text-white'
                    : 'bg-stone-900 border-stone-700 text-stone-300'
                }`}
              >
                {config.rearTailLight ? 'Strobe On' : 'Removed'}
              </button>
            </div>
          </div>
        )}

        {!collapsed && tab === 'cockpit' && !handlebarDisabled && isMtb && (
          <div className="mt-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                MTB Crit Handlebars
              </span>
            </div>
            <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-5 sm:overflow-visible sm:pb-0">
              {MTB_HANDLEBARS.filter(
                (hb) =>
                  hb.id !== 'custom' &&
                  isCatalogItemAvailableForUser(
                    avail,
                    `part:mtb-handlebar:${hb.id}`,
                    isDevUser,
                    true
                  ) &&
                  isPartCompatibleWithDevBike(activeDevBike, 'handlebars', hb.id)
              ).map((hb) => {
                const active = config.mtbHandlebar === hb.id;
                const catalogId = `part:mtb-handlebar:${hb.id}`;
                const unlocked = isUnlocked(catalogId);
                return (
                  <button
                    key={hb.id}
                    type="button"
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, hb.name, undefined, () =>
                        onChange({ ...config, mtbHandlebar: hb.id })
                      )
                    }
                    className={`shrink-0 w-[188px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {hb.name}
                      </div>
                      {renderPriceBadge(catalogId)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">{hb.spec}</div>
                  </button>
                );
              })}
              {customHandlebarsList.map((cp) => {
                const customKey = `custom:${cp.id}` as const;
                const active = config.mtbHandlebar === customKey;
                const catalogId = getCustomPartCatalogId(cp);
                const unlocked = isUnlocked(catalogId, cp.price);
                return (
                  <button
                    key={catalogId}
                    type="button"
                    data-handlebar={customKey}
                    data-testid={`handlebar-option-${customKey}`}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, cp.name, cp.price, () =>
                        onChange({ ...config, mtbHandlebar: customKey })
                      )
                    }
                    className={`shrink-0 w-[188px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {cp.name}
                      </div>
                      {renderPriceBadge(catalogId, cp.price)}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                      {cp.spec || 'Studio Custom 3D Handlebar'}
                    </div>
                  </button>
                );
              })}
            </div>

            {customHandlebars.length > 0 && (
              <div className="pt-2 space-y-2 border-t border-stone-800/70">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Your Custom Handlebars ({customHandlebars.length})
                </span>
                <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible sm:pb-0">
                  {customHandlebars.map((cb) => {
                    const active = config.mtbHandlebar === 'custom' && config.customHandlebarId === cb.id;
                    return (
                      <button
                        key={cb.id}
                        type="button"
                        onClick={() =>
                          onChange({
                            ...config,
                            mtbHandlebar: 'custom',
                            customHandlebarId: cb.id,
                          })
                        }
                        className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-stone-800 border-amber-400 text-white'
                            : 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        }`}
                      >
                        <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug">
                          {cb.name}
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                          {Math.round(cb.gripX * 200)}cm · {cb.finishStyle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-stone-800">
              <div>
                <div className="text-xs font-semibold text-stone-200">
                  Shimano DEORE XT 9-Speed Trigger &amp; Hydraulic Disc Levers
                </div>
                <div className="text-[11px] text-stone-400 hidden sm:block">
                  Includes right-hand rapid-fire trigger shifter, dual hydraulic levers &amp; rear tail strobe
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.rearTailLight}
                onClick={() => onChange({ ...config, rearTailLight: !config.rearTailLight })}
                className={`px-4 py-1.5 text-xs font-bold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  config.rearTailLight
                    ? 'bg-rose-600 border-rose-500 text-white'
                    : 'bg-stone-900 border-stone-700 text-stone-300'
                }`}
              >
                {config.rearTailLight ? 'Strobe On' : 'Removed'}
              </button>
            </div>
          </div>
        )}

        {/* Tab: Stem (Stem_1 3D OBJ) */}
        {!collapsed && tab === 'stem' && !stemDisabled && (
          <div className="mt-2.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                3D Cockpit Stem (OBJ)
              </span>
              <span className="text-[11px] text-stone-400">
                Stem 1 · Color-customizable 3D model
              </span>
            </div>

            {isMtb && config.mtbHandlebar === 'mtb-integrated-cockpit' && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-stone-900 border border-amber-500/40 text-xs text-stone-300">
                <span>
                  Integrated 1-piece MTB cockpit includes a molded stem. Switch MTB bars to show Stem 1.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const separateBar = MTB_HANDLEBARS.find(
                      (h) =>
                        h.id !== 'mtb-integrated-cockpit' &&
                        isCatalogItemAvailableForUser(avail, `part:mtb-handlebar:${h.id}`, isDevUser, true) &&
                        isPartCompatibleWithDevBike(activeDevBike, 'handlebars', h.id) &&
                        isUnlocked(`part:mtb-handlebar:${h.id}`)
                    );
                    if (separateBar) {
                      onChange({ ...config, mtbHandlebar: separateBar.id });
                      return;
                    }
                    const fallbackBar =
                      MTB_HANDLEBARS.find(
                        (h) =>
                          h.id !== 'mtb-integrated-cockpit' &&
                          isCatalogItemAvailableForUser(avail, `part:mtb-handlebar:${h.id}`, isDevUser, true) &&
                          isPartCompatibleWithDevBike(activeDevBike, 'handlebars', h.id)
                      ) ??
                      MTB_HANDLEBARS.find((h) => h.id === 'mtb-riser-low') ??
                      MTB_HANDLEBARS[0];
                    if (
                      !isCatalogItemAvailableForUser(
                        avail,
                        `part:mtb-handlebar:${fallbackBar.id}`,
                        isDevUser,
                        true
                      )
                    ) {
                      return;
                    }
                    handleSelectCatalogOption(
                      `part:mtb-handlebar:${fallbackBar.id}`,
                      fallbackBar.name,
                      undefined,
                      () => onChange({ ...config, mtbHandlebar: fallbackBar.id })
                    );
                  }}
                  className="px-2.5 py-1 text-[11px] font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-md cursor-pointer shrink-0"
                >
                  Use Separate Bar + Stem 1
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {STEMS.filter(
                (st) =>
                  isCatalogItemAvailableForUser(avail, `part:stem:${st.id}`, isDevUser, true) &&
                  isPartCompatibleWithDevBike(activeDevBike, 'stems', st.id)
              ).map((st) => {
                const active = config.stem === st.id;
                const catalogId = `part:stem:${st.id}`;
                const unlocked = isUnlocked(catalogId);
                return (
                  <button
                    key={st.id}
                    type="button"
                    data-stem={st.id}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, st.name, undefined, () =>
                        onChange({ ...config, stem: st.id })
                      )
                    }
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-sm text-stone-100 truncate">{st.name}</div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {renderPriceBadge(catalogId)}
                        <span
                          aria-hidden="true"
                          className="w-4 h-4 rounded-sm border border-stone-500 shrink-0"
                          style={{ backgroundColor: config.stemColor || '#1f2328' }}
                        />
                      </div>
                    </div>
                    <div className="text-[11px] text-amber-300 mt-0.5">{st.spec}</div>
                    <div className="text-[11px] text-stone-400 mt-1">{st.description}</div>
                  </button>
                );
              })}
              {customStemsList.map((cp) => {
                const customKey = `custom:${cp.id}` as const;
                const active = config.stem === customKey;
                const catalogId = getCustomPartCatalogId(cp);
                const unlocked = isUnlocked(catalogId, cp.price);
                return (
                  <button
                    key={catalogId}
                    type="button"
                    data-stem={customKey}
                    data-testid={`stem-option-${customKey}`}
                    onClick={() =>
                      handleSelectCatalogOption(catalogId, cp.name, cp.price, () =>
                        onChange({ ...config, stem: customKey })
                      )
                    }
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : unlocked
                        ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                        : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-sm text-stone-100 truncate">
                        {cp.name}
                      </div>
                      {renderPriceBadge(catalogId, cp.price)}
                    </div>
                    <div className="text-[11px] text-amber-300 mt-0.5 truncate">
                      Custom 3D Stem
                    </div>
                    <div className="text-[11px] text-stone-400 mt-1 truncate">
                      {cp.spec || 'Pre-fitted in Developer Studio'}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-stone-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-stone-300 shrink-0">
                  Stem Color (OBJ){visibleCockpitSwatches.length === 1 ? ' · 1 Option' : ''}:
                </span>
                {!cockpitColorRestricted && (
                  <label className="flex items-center gap-1.5 bg-stone-900 border border-stone-700 rounded-md px-2 py-1 cursor-pointer">
                    <input
                      type="color"
                      aria-label="Stem color picker"
                      value={config.stemColor || '#1f2328'}
                      onChange={(e) => onChange({ ...config, stemColor: e.target.value })}
                      className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                    />
                    <span className="text-[11px] font-mono-num text-stone-200 uppercase">
                      {config.stemColor || '#1f2328'}
                    </span>
                  </label>
                )}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {visibleCockpitSwatches.map((sw) => {
                    const active = (config.stemColor || '#1f2328').toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.name}
                        aria-label={`Stem color ${sw.name}`}
                        onClick={() => onChange({ ...config, stemColor: sw.hex })}
                        className={`w-6 h-6 rounded-md border-2 transition-transform cursor-pointer ${
                          active ? 'border-amber-400 scale-110' : 'border-stone-700 hover:border-stone-500'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(!cockpitColorRestricted ||
                  isPartCompatibleWithDevBike(activeDevBike, 'cockpitColors', config.frameColor)) && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, stemColor: config.frameColor })}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 rounded-md transition-colors cursor-pointer"
                  >
                    Match Frame
                  </button>
                )}
                {(!cockpitColorRestricted ||
                  isPartCompatibleWithDevBike(activeDevBike, 'cockpitColors', config.accentColor)) && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, stemColor: config.accentColor })}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 rounded-md transition-colors cursor-pointer"
                  >
                    Match Accent
                  </button>
                )}
              </div>
            </div>

            <div className="pt-2.5 border-t border-stone-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-stone-200">
                    Max Steering Angle ({config.maxSteerAngleDeg ?? 45}°)
                  </div>
                  <div className="text-[11px] text-stone-400">
                    Low-speed lock angle (35° sharp crit up to 55° wide countersteer)
                  </div>
                </div>
                <div className="flex items-center gap-1 bg-stone-900 p-0.5 rounded-lg border border-stone-800 shrink-0">
                  {[35, 40, 45, 50, 55].map((deg) => {
                    const active = (config.maxSteerAngleDeg ?? 45) === deg;
                    return (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => onChange({ ...config, maxSteerAngleDeg: deg })}
                        className={`px-2.5 py-1 text-xs font-mono-num font-semibold rounded-md transition-colors cursor-pointer ${
                          active ? 'bg-amber-400 text-stone-950 font-bold' : 'text-stone-300 hover:text-white'
                        }`}
                      >
                        {deg}°
                      </button>
                    );
                  })}
                </div>
              </div>
              <input
                type="range"
                min={35}
                max={55}
                step={1}
                aria-label="Max Steering Angle"
                value={config.maxSteerAngleDeg ?? 45}
                onChange={(e) => onChange({ ...config, maxSteerAngleDeg: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <div
              data-testid="stem-fitment-locked"
              className="pt-2.5 border-t border-stone-800"
            >
              <div className="px-3 py-2 rounded-lg bg-stone-900/70 border border-stone-800 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-stone-300">
                    Stem Fitment Locked
                  </div>
                  <div className="text-[11px] text-stone-400">
                    Stem placement, rotation, and scale are pre-fitted in Developer Studio.
                  </div>
                </div>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-stone-800 text-stone-400 border border-stone-700 shrink-0">
                  Read-Only
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Tab: Custom 3D Parts (Saddles, Seatposts, Levers, Shifters, Accessories) */}
        {!collapsed && tab === 'parts' && (
          <div className="mt-2.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Custom 3D Parts ({customGeneralPartsList.length})
              </span>
              <span className="text-[11px] text-stone-400">
                Saddles, seatposts, controls &amp; accessories
              </span>
            </div>

            {(() => {
              const slotGroups = Array.from(
                customGeneralPartsList.reduce((acc, cp) => {
                  const arr = acc.get(cp.part.slot) ?? [];
                  arr.push(cp);
                  acc.set(cp.part.slot, arr);
                  return acc;
                }, new Map<DevCustomPartSpec['part']['slot'], DevCustomPartSpec[]>())
              );
              return slotGroups.map(([slotKey, items]) => {
                const selectedVal = config.customPartIds?.[slotKey];
                return (
                  <div key={slotKey} className="pt-2 border-t border-stone-800/80 first:pt-0 first:border-t-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-200">
                        {getDevCustomPartSlotLabel(slotKey)} ({items.length})
                      </span>
                      {selectedVal && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextMap = { ...(config.customPartIds ?? {}) };
                            delete nextMap[slotKey];
                            onChange({ ...config, customPartIds: nextMap });
                          }}
                          className="px-2 py-0.5 text-[10px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 rounded cursor-pointer"
                        >
                          Revert to Stock
                        </button>
                      )}
                    </div>
                    <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible sm:pb-0">
                      {items.map((cp) => {
                        const customKey = `custom:${cp.id}`;
                        const active =
                          selectedVal === customKey ||
                          (config.extraCustomParts ?? []).includes(customKey);
                        const catalogId = getCustomPartCatalogId(cp);
                        const unlocked = isUnlocked(catalogId, cp.price);
                        return (
                          <button
                            key={catalogId}
                            type="button"
                            data-testid={`custom-part-option-${customKey}`}
                            onClick={() => {
                              if (active) {
                                const nextMap = { ...(config.customPartIds ?? {}) };
                                if (nextMap[slotKey] === customKey) {
                                  delete nextMap[slotKey];
                                }
                                const nextExtras = (config.extraCustomParts ?? []).filter(
                                  (t) => t !== customKey
                                );
                                onChange({
                                  ...config,
                                  customPartIds: nextMap,
                                  extraCustomParts: nextExtras,
                                });
                                return;
                              }
                              handleSelectCatalogOption(catalogId, cp.name, cp.price, () =>
                                onChange({
                                  ...config,
                                  customPartIds: {
                                    ...(config.customPartIds ?? {}),
                                    [slotKey]: customKey,
                                  },
                                })
                              );
                            }}
                            className={`shrink-0 w-[184px] sm:w-auto snap-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                              active
                                ? 'bg-stone-800 border-amber-400 text-white'
                                : unlocked
                                ? 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                                : 'bg-stone-900/60 border-amber-500/35 text-stone-300 hover:border-amber-400'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                                {cp.name}
                              </div>
                              {renderPriceBadge(catalogId, cp.price)}
                            </div>
                            <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                              {cp.spec || getDevCustomPartSlotLabel(slotKey)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}

        {/* Tab: Finish */}
        {!collapsed && tab === 'paint' && (
          <div className="mt-2.5 space-y-3">
            {isMtb && (mtbAllowFade || mtbAllowCustomPaint) && (
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-stone-800">
                <div>
                  <div className="text-xs font-semibold text-stone-200">
                    Factory Team Fade vs Custom Paint
                  </div>
                  <div className="text-[11px] text-stone-400 hidden sm:block">
                    Keep the factory ELVES Nandor Black-Silver-White fade or apply a custom paint finish
                  </div>
                </div>
                <div className="flex items-center gap-1 bg-stone-900 p-1 rounded-lg border border-stone-800 shrink-0">
                  {mtbAllowFade && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...config, mtbCustomPaint: false })}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        !config.mtbCustomPaint
                          ? 'bg-amber-400 text-stone-950 font-bold'
                          : 'text-stone-300 hover:text-white'
                      }`}
                    >
                      Factory Fade
                    </button>
                  )}
                  {mtbAllowCustomPaint && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...config, mtbCustomPaint: true })}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        config.mtbCustomPaint
                          ? 'bg-amber-400 text-stone-950 font-bold'
                          : 'text-stone-300 hover:text-white'
                      }`}
                    >
                      Custom Paint
                    </button>
                  )}
                </div>
              </div>
            )}

            {!isMtb && config.frameset === 'tsunami-snm100' && visibleTsunamiColorways.length > 0 && (
              <div className="pb-2 border-b border-stone-800 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-stone-200">
                    Tsunami SNM100 Factory GLB Colorways
                    {visibleTsunamiColorways.length === 1 ? ' · Only Option' : ''}
                  </div>
                  <span className="text-[11px] text-amber-300">
                    {TSUNAMI_COLORWAYS.find((c) => c.id === config.tsunamiColorway)?.name ?? 'Crimson Red'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {visibleTsunamiColorways.map((cw) => {
                    const active = config.tsunamiColorway === cw.id && (frameColorsRestricted || config.frameColor.toLowerCase() === cw.hex.toLowerCase());
                    return (
                      <button
                        key={cw.id}
                        type="button"
                        onClick={() =>
                          onChange({
                            ...config,
                            tsunamiColorway: cw.id,
                            ...(frameColorsRestricted ? {} : { frameColor: cw.hex }),
                          })
                        }
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-stone-800 border-amber-400 text-white'
                            : 'bg-stone-900/80 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-4 h-4 rounded-sm border border-stone-500 shrink-0"
                          style={{ backgroundColor: cw.hex }}
                        />
                        <span>{cw.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {(!isMtb || mtbAllowCustomPaint) && !frameColorsDisabled && visibleFrameSwatches.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-stone-400 mb-1.5">
                    Frameset Paint{visibleFrameSwatches.length === 1 ? ' · 1 Color Only' : ''}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {visibleFrameSwatches.map((swatch) => {
                      const active = config.frameColor.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.name}
                          aria-label={`Frame color ${swatch.name}`}
                          onClick={() =>
                            onChange({
                              ...config,
                              frameColor: swatch.hex,
                              ...(isMtb ? { mtbCustomPaint: true } : {}),
                            })
                          }
                          className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg border-2 transition-transform cursor-pointer ${
                            active ? 'border-amber-400 scale-105' : 'border-stone-700 hover:border-stone-500'
                          }`}
                          style={{ backgroundColor: swatch.hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {visibleAccentSwatches.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-stone-400 mb-1.5">
                    Anodized Hubs &amp; Trim{visibleAccentSwatches.length === 1 ? ' · 1 Color Only' : ''}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {visibleAccentSwatches.map((swatch) => {
                      const active = config.accentColor.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.name}
                          aria-label={`Accent color ${swatch.name}`}
                          onClick={() => onChange({ ...config, accentColor: swatch.hex })}
                          className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg border-2 transition-transform cursor-pointer ${
                            active ? 'border-white scale-105' : 'border-stone-700 hover:border-stone-500'
                          }`}
                          style={{ backgroundColor: swatch.hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: Character */}
        {!collapsed && tab === 'character' && (
          <div className="mt-2.5 space-y-3" data-testid="customizer-character-panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Rider Character
              </span>
              <span className="text-[11px] text-stone-400">
                Previewed live on the bike · {visibleCharacterVariants.length} available
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {visibleCharacterVariants.map((variant) => {
                const active = activeCharacterVariant === variant.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    data-character-variant={variant.id}
                    data-testid={`character-variant-${variant.id}`}
                    aria-pressed={active}
                    onClick={() =>
                      onChange({
                        ...config,
                        rider: {
                          ...(config.rider ?? DEFAULT_RIDER_CUSTOMIZATION),
                          characterVariant: variant.id,
                        },
                      })
                    }
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-white'
                        : 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-xs sm:text-sm text-stone-100 leading-snug truncate">
                        {variant.name}
                      </div>
                      <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                        <span
                          className="w-3.5 h-3.5 rounded-sm border border-stone-600"
                          style={{ backgroundColor: variant.helmetHex }}
                        />
                        <span
                          className="w-3.5 h-3.5 rounded-sm border border-stone-600"
                          style={{ backgroundColor: variant.primaryHex }}
                        />
                        <span
                          className="w-3.5 h-3.5 rounded-sm border border-stone-600"
                          style={{ backgroundColor: variant.accentHex }}
                        />
                      </div>
                    </div>
                    <div className="text-[11px] font-medium text-amber-300 mt-1 truncate">
                      {variant.spec}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 line-clamp-2">
                      {variant.description}
                    </div>
                    {active && (
                      <div className="mt-2 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        Equipped
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab: Saved Builds (Fixie & MTB Instant Switching) */}
        {!collapsed && tab === 'saved' && (
          <div className="mt-2.5 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-stone-800">
              <form
                onSubmit={handleSaveNewBuild}
                className="flex flex-1 items-center gap-1.5 min-w-0"
              >
                <input
                  type="text"
                  value={buildNameDraft}
                  maxLength={MAX_BUILD_NAME_LENGTH}
                  onChange={(e) => setBuildNameDraft(e.target.value)}
                  placeholder={`Name build (e.g. ${suggestedName})`}
                  aria-label="Build name"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-stone-900 border border-stone-700 rounded-lg text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Save New
                </button>
                {canOverwriteSelected && selectedSavedBuild && (
                  <button
                    type="button"
                    onClick={() => onUpdateSavedBuild(selectedSavedBuild.id)}
                    title={`Overwrite "${selectedSavedBuild.name}" with current bike`}
                    className="px-2.5 py-1.5 text-xs font-semibold bg-stone-800 hover:bg-stone-700 border border-amber-400/60 text-amber-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Update Slot
                  </button>
                )}
              </form>

              <div
                role="group"
                aria-label="Filter saved builds"
                className="flex items-center gap-1 p-1 bg-stone-900 border border-stone-800 rounded-lg shrink-0 self-start sm:self-auto"
              >
                {(
                  [
                    { id: 'all', label: `All (${savedBuilds.length})` },
                    { id: 'fixie', label: `Fixie (${fixieBuildCount})` },
                    { id: 'mtb', label: `MTB (${mtbBuildCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSavedFilter(f.id)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      savedFilter === f.id
                        ? 'bg-stone-700 text-white'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-0.5 pb-1">
              <button
                type="button"
                onClick={() => exportCurrentBikeBuildToFile(config, buildNameDraft)}
                className="px-2.5 py-1 text-[11px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 rounded-lg transition-colors cursor-pointer"
              >
                Export Current Build (.bkbd)
              </button>
              <button
                type="button"
                onClick={() => {
                  beginFullscreenPopupGuard();
                  importFileRef.current?.click();
                }}
                className="px-2.5 py-1 text-[11px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 rounded-lg transition-colors cursor-pointer"
              >
                Import Build (.bkbd)
              </button>
              <input
                ref={importFileRef}
                type="file"
                accept=".bkbd,.json"
                className="hidden"
                onChange={handleImportFileChange}
              />
            </div>

            {filteredSavedBuilds.length === 0 ? (
              <div className="py-5 text-center text-xs text-stone-400 border border-dashed border-stone-800 rounded-lg">
                No {savedFilter === 'all' ? '' : savedFilter === 'mtb' ? 'MTB ' : 'Fixie '}saved builds yet. Customize your bike and click <span className="text-amber-300 font-semibold">Save New</span> above.
              </div>
            ) : (
              <div className="flex overflow-x-auto gap-2 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:overflow-visible sm:pb-0">
                {filteredSavedBuilds.map((build) => {
                  const isEquipped = areBikeConfigsEqual(build.config, config);
                  const { loadable: modeLoadable, reason: modeReason } = getSavedBuildLoadability(
                    build,
                    raceMtbOnly,
                    dragFixieOnly
                  );
                  const missingItems = getBuildRequiredCatalogIds(build.config);
                  const missingCost = missingItems.reduce((sum, item) => sum + item.price, 0);
                  const loadable = modeLoadable && missingItems.length === 0;
                  const reason = !modeLoadable
                    ? modeReason
                    : missingItems.length > 0
                    ? `Unlock ${missingItems.length} part(s) (${formatCatalogPrice(missingCost)}) to equip`
                    : undefined;
                  const colors = getBuildDisplayColors(build.config);
                  const isRenaming = renamingId === build.id;

                  return (
                    <div
                      key={build.id}
                      data-saved-build={build.id}
                      className={`shrink-0 w-[238px] sm:w-auto snap-start rounded-lg border p-2.5 transition-colors flex flex-col justify-between gap-2 ${
                        isEquipped
                          ? 'bg-stone-800/95 border-amber-400'
                          : loadable
                          ? 'bg-stone-900/90 border-stone-800 hover:border-stone-600'
                          : 'bg-stone-900/50 border-stone-800/80 opacity-65'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!loadable}
                        title={reason}
                        onClick={() => {
                          if (loadable && !isRenaming) {
                            onLoadBuild(build);
                          }
                        }}
                        className={`text-left w-full flex items-start gap-2.5 ${
                          loadable ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-8 h-8 rounded-md border border-stone-600 shrink-0 relative overflow-hidden mt-0.5"
                          style={{ backgroundColor: colors.frameHex }}
                        >
                          <span
                            className="absolute right-0 bottom-0 w-3.5 h-3.5 rounded-tl-md border-t border-l border-stone-950/60"
                            style={{ backgroundColor: colors.accentHex }}
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded ${
                                build.category === 'mtb'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              }`}
                            >
                              {build.category === 'mtb' ? 'MTB' : 'Fixie'}
                            </span>
                            {isEquipped && (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded bg-amber-400 text-stone-950">
                                Equipped
                              </span>
                            )}
                            {!loadable && (
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-stone-800 text-amber-300 font-mono-num">
                                {!modeLoadable
                                  ? dragFixieOnly
                                    ? 'Fixie Only in Drag'
                                    : 'MTB Only in Race'
                                  : `Locked (${formatCatalogPrice(missingCost)})`}
                              </span>
                            )}
                          </div>

                          {!isRenaming && (
                            <div className="font-semibold text-xs sm:text-sm text-stone-100 truncate mt-1">
                              {build.name}
                            </div>
                          )}
                          <div className="text-[11px] text-stone-400 truncate mt-0.5">
                            {describeBikeBuild(build.config, devPublicState?.customWheelsets)}
                          </div>
                        </div>
                      </button>

                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            onRenameSavedBuild(build.id, renameDraft);
                            setRenamingId(null);
                          }}
                          className="flex items-center gap-1 pt-1 border-t border-stone-800"
                        >
                          <input
                            type="text"
                            value={renameDraft}
                            maxLength={MAX_BUILD_NAME_LENGTH}
                            autoFocus
                            onChange={(e) => setRenameDraft(e.target.value)}
                            aria-label={`Rename ${build.name}`}
                            className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-stone-950 border border-amber-400 rounded text-stone-100 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="px-2 py-1 text-[11px] font-bold bg-amber-400 text-stone-950 rounded cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="px-2 py-1 text-[11px] font-semibold bg-stone-800 text-stone-300 rounded cursor-pointer"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-stone-800/80">
                          <button
                            type="button"
                            disabled={!loadable}
                            onClick={() => loadable && onLoadBuild(build)}
                            className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors ${
                              isEquipped
                                ? 'bg-amber-400/20 text-amber-300 cursor-pointer'
                                : loadable
                                ? 'bg-stone-800 hover:bg-amber-400 hover:text-stone-950 text-stone-200 cursor-pointer'
                                : 'bg-stone-800/50 text-stone-500 cursor-not-allowed'
                            }`}
                          >
                            {isEquipped ? 'Active' : loadable ? 'Use Build' : 'Locked'}
                          </button>
                          <div className="flex items-center gap-1">
                            {!isEquipped && (
                              <button
                                type="button"
                                onClick={() => onUpdateSavedBuild(build.id)}
                                title="Overwrite this saved build with current customization"
                                className="px-2 py-1 text-[11px] font-semibold bg-stone-800 hover:bg-stone-700 text-stone-300 rounded transition-colors cursor-pointer"
                              >
                                Overwrite
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => exportBikeBuildToFile(build)}
                              title="Export build as .bkbd file"
                              className="px-2 py-1 text-[11px] font-semibold bg-stone-800 hover:bg-stone-700 text-stone-300 rounded transition-colors cursor-pointer"
                            >
                              Export
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(build.id);
                                setRenameDraft(build.name);
                              }}
                              className="px-2 py-1 text-[11px] font-semibold bg-stone-800 hover:bg-stone-700 text-stone-300 rounded transition-colors cursor-pointer"
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${build.name}`}
                              onClick={() => onDeleteSavedBuild(build.id)}
                              className="px-2 py-1 text-[11px] font-semibold bg-stone-800 hover:bg-rose-600 text-stone-300 hover:text-white rounded transition-colors cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
                </div>
              </aside>
            )}
          </div>
        );
      })()}
    </div>
      {/* Non-blocking Floating Preview & Purchase Bar so players can inspect the 3D bike before buying */}
      {pendingPurchase && (
        <div
          data-testid="shop-purchase-banner"
          className="fixed top-[82px] left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-1.5rem)] max-w-[380px] pointer-events-auto"
        >
          <div className="bg-stone-900/95 backdrop-blur-md border border-amber-400/75 rounded-xl px-3 py-2 shadow-2xl space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-amber-400/20 text-amber-300 border border-amber-400/50 shrink-0">
                  Preview
                </span>
                <span className="font-display text-xs sm:text-sm font-bold text-stone-100 truncate">
                  {pendingPurchase.name}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {pendingPurchase.stockLabel && (
                  <span
                    className={`px-1.5 py-0.5 text-[9px] font-mono-num font-bold rounded border shrink-0 ${
                      pendingPurchase.soldOut
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : 'bg-amber-500/15 text-amber-200 border-amber-500/40'
                    }`}
                  >
                    {pendingPurchase.stockLabel}
                  </span>
                )}
                <span className="px-1.5 py-0.5 text-[10px] font-mono-num font-bold rounded bg-amber-400/20 text-amber-300 border border-amber-400/40 shrink-0">
                  {formatCatalogPrice(pendingPurchase.price)}
                </span>
              </div>
            </div>

            {purchaseError && (
              <div className="text-[10px] font-semibold text-rose-300 bg-rose-500/15 border border-rose-500/35 rounded px-2 py-1">
                {purchaseError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-800">
              <span className="text-[10px] text-stone-400 font-mono-num truncate">
                Wallet: <span className="font-bold text-emerald-400">₱{cashBalance.toLocaleString()}</span>
                {!pendingPurchase.soldOut && cashBalance < pendingPurchase.price && !purchaseError
                  ? ` · Need ₱${(pendingPurchase.price - cashBalance).toLocaleString()}`
                  : ''}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="shop-cancel-preview-btn"
                  disabled={purchasing}
                  onClick={handleCancelPendingPurchase}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="shop-confirm-buy-btn"
                  disabled={
                    purchasing ||
                    Boolean(pendingPurchase.soldOut) ||
                    cashBalance < pendingPurchase.price
                  }
                  onClick={() => void handleConfirmPendingPurchase()}
                  className="px-2.5 py-1 text-[11px] font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 rounded-md transition-colors cursor-pointer"
                >
                  {pendingPurchase.soldOut
                    ? 'Sold Out'
                    : purchasing
                    ? 'Buying…'
                    : cashBalance < pendingPurchase.price
                    ? 'Need Cash'
                    : pendingPurchase.price <= 0
                    ? 'Claim & Equip'
                    : `Buy (${formatCatalogPrice(pendingPurchase.price)})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
