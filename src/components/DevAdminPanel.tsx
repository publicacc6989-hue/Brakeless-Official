import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { AdminPlayerSummary, PlayerAccountPublic } from '../game/accountTypes';
import { DEV_ACCOUNT_USERNAME } from '../game/devStudioTypes';
import type { DevAvailabilityItem, DevPublicState, DevStudioState } from '../game/devStudioTypes';
import { getRankTier } from '../game/playerStats';

interface DevAdminPanelProps {
  authHeaders: () => Record<string, string>;
  studioState: DevStudioState;
  onStudioStateSync: (studioState: DevStudioState, publicState: DevPublicState) => void;
  onAccountUpdated?: (account: PlayerAccountPublic) => void;
}

type PlayerFilter = 'all' | 'online' | 'offline' | 'banned';
type AdminSubTab = 'players' | 'grants';

export const DevAdminPanel: React.FC<DevAdminPanelProps> = ({
  authHeaders,
  studioState,
  onStudioStateSync,
  onAccountUpdated,
}) => {
  const [subTab, setSubTab] = useState<AdminSubTab>('players');
  const [players, setPlayers] = useState<AdminPlayerSummary[]>([]);
  const [catalogItems, setCatalogItems] = useState<DevAvailabilityItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [filter, setFilter] = useState<PlayerFilter>('all');
  const [search, setSearch] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string>('');

  // Custom grant / moderation form state
  const [cashInput, setCashInput] = useState<string>('5000');
  const [spInput, setSpInput] = useState<string>('5');
  const [rpInput, setRpInput] = useState<string>('500');
  const [grantItemId, setGrantItemId] = useState<string>('');
  const [banReasonInput, setBanReasonInput] = useState<string>('');
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  const loadPlayers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/dev/players', {
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data?.players)) {
        setErrorMsg(typeof data?.error === 'string' ? data.error : 'Failed to load players list.');
        return;
      }
      const nextPlayers = data.players as AdminPlayerSummary[];
      setPlayers(nextPlayers);
      if (Array.isArray(data.catalogItems)) {
        setCatalogItems(data.catalogItems as DevAvailabilityItem[]);
      }
      setSelectedId((prev) => {
        if (prev && nextPlayers.some((p) => p.account.id === prev)) return prev;
        return nextPlayers[0]?.account.id ?? '';
      });
    } catch {
      setErrorMsg('Network error loading players.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void loadPlayers();
  }, [loadPlayers]);

  const catalogById = useMemo(() => {
    const map = new Map<string, DevAvailabilityItem>();
    for (const item of catalogItems) {
      map.set(item.id, item);
    }
    return map;
  }, [catalogItems]);

  const bikeAndPartOptions = useMemo(() => {
    const list = catalogItems.filter((i) => i.kind === 'bike' || i.kind === 'part');
    return list.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'bike' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [catalogItems]);

  useEffect(() => {
    if (!grantItemId && bikeAndPartOptions.length > 0) {
      setGrantItemId(bikeAndPartOptions[0].id);
    }
  }, [bikeAndPartOptions, grantItemId]);

  const counts = useMemo(() => {
    let online = 0;
    let offline = 0;
    let banned = 0;
    for (const p of players) {
      if (p.online) online += 1;
      else offline += 1;
      if (p.account.banned) banned += 1;
    }
    return { total: players.length, online, offline, banned };
  }, [players]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (filter === 'online' && !p.online) return false;
      if (filter === 'offline' && p.online) return false;
      if (filter === 'banned' && !p.account.banned) return false;
      if (q) {
        const matchUser = p.account.username.toLowerCase().includes(q);
        const matchSlot = `#${p.account.betaSlot}`.includes(q) || String(p.account.betaSlot) === q;
        const matchItem = p.account.progression.ownedItems.some((id) =>
          id.toLowerCase().includes(q)
        );
        if (!matchUser && !matchSlot && !matchItem) return false;
      }
      return true;
    });
  }, [players, filter, search]);

  const selectedPlayer = useMemo(
    () => players.find((p) => p.account.id === selectedId) ?? filteredPlayers[0] ?? null,
    [players, selectedId, filteredPlayers]
  );

  const selectedAccount = selectedPlayer?.account ?? null;
  const selectedIsDev =
    selectedAccount?.username.toLowerCase() === DEV_ACCOUNT_USERNAME.toLowerCase();

  useEffect(() => {
    setConfirmReset(false);
    setBanReasonInput(selectedAccount?.bannedReason ?? '');
  }, [selectedAccount?.id, selectedAccount?.bannedReason]);

  const applyServerPlayersUpdate = (data: Record<string, unknown>) => {
    if (Array.isArray(data.players)) {
      setPlayers(data.players as AdminPlayerSummary[]);
    }
    if (data.studioState && data.publicState) {
      onStudioStateSync(data.studioState as DevStudioState, data.publicState as DevPublicState);
    } else if (data.studioState) {
      onStudioStateSync(data.studioState as DevStudioState, {
        availability: studioState.availability,
        pricing: studioState.pricing,
        stockLimits: studioState.stockLimits,
        stockClaimed: studioState.stockClaimed,
        customBikes: studioState.customBikes,
        customWheelsets: studioState.customWheelsets,
        customParts: studioState.customParts,
        stockBikeOverrides: studioState.stockBikeOverrides,
        mapHdris: studioState.mapHdris,
        customArtworks: studioState.customArtworks,
        sprintConfig: studioState.sprintConfig,
        mtbSprintConfig: studioState.mtbSprintConfig,
        characterConfig: studioState.characterConfig,
        cameraConfig: studioState.cameraConfig,
        bikeTunes: studioState.bikeTunes,
        versionState: studioState.versionState,
        catalogItems,
        updatedAt: (data.studioState as DevStudioState).updatedAt,
      });
    }
    if (data.account && typeof data.account === 'object') {
      const updatedAcct = data.account as PlayerAccountPublic;
      onAccountUpdated?.(updatedAcct);
    }
  };

  const runGrant = async (
    targetKey: string,
    payload: {
      cashDelta?: number;
      spDelta?: number;
      rpDelta?: number;
      grantItemIds?: string[];
      removeItemIds?: string[];
      resetProgression?: boolean;
    },
    successLabel: string
  ) => {
    if (busy || !targetKey) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/dev/players/${encodeURIComponent(targetKey)}/grant`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setErrorMsg(typeof data?.error === 'string' ? data.error : 'Grant failed.');
        return;
      }
      applyServerPlayersUpdate(data);
      setNoticeMsg(successLabel);
    } catch {
      setErrorMsg('Network error sending admin grant.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBan = async (targetAccount: PlayerAccountPublic, nextBanned: boolean) => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/dev/players/${encodeURIComponent(targetAccount.id)}/ban`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          banned: nextBanned,
          reason: nextBanned ? banReasonInput.trim() || 'Banned by Developer Admin.' : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setErrorMsg(typeof data?.error === 'string' ? data.error : 'Ban action failed.');
        return;
      }
      applyServerPlayersUpdate(data);
      const kickedCount = Number(data.kickedCount) || 0;
      setNoticeMsg(
        nextBanned
          ? `Banned @${targetAccount.username}${kickedCount > 0 ? ` and kicked ${kickedCount} active session(s)` : ''}.`
          : `Unbanned @${targetAccount.username}.`
      );
    } catch {
      setErrorMsg('Network error updating ban status.');
    } finally {
      setBusy(false);
    }
  };

  const handleKickPlayer = async (targetAccount: PlayerAccountPublic) => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/dev/players/${encodeURIComponent(targetAccount.id)}/kick`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ reason: 'Kicked by Developer Admin.' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setErrorMsg(typeof data?.error === 'string' ? data.error : 'Kick failed.');
        return;
      }
      applyServerPlayersUpdate(data);
      const kickedCount = Number(data.kickedCount) || 0;
      setNoticeMsg(
        kickedCount > 0
          ? `Kicked @${targetAccount.username} (${kickedCount} active connection${kickedCount === 1 ? '' : 's'} closed).`
          : `@${targetAccount.username} had no active WebSocket connections.`
      );
    } catch {
      setErrorMsg('Network error kicking player.');
    } finally {
      setBusy(false);
    }
  };

  const describeItem = (id: string): { title: string; badge: string } => {
    const found = catalogById.get(id);
    if (found) {
      return {
        title: found.name,
        badge: found.kind.toUpperCase(),
      };
    }
    return {
      title: id.replace(/^bike:(dev:)?|^part:/, ''),
      badge: id.startsWith('bike:') ? 'BIKE' : 'ITEM',
    };
  };

  const formatEquippedBike = (acct: PlayerAccountPublic): string => {
    const cfg = acct.bikeConfig;
    if (!cfg) return 'Default Build';
    if (cfg.devBikeId) {
      const devMatch = studioState.customBikes.find((b) => b.id === cfg.devBikeId);
      return `${cfg.category.toUpperCase()} · ${devMatch?.name || cfg.devBikeId}`;
    }
    return `${cfg.category.toUpperCase()} · ${cfg.category === 'mtb' ? cfg.mtbFrameset : cfg.frameset}`;
  };

  return (
    <div
      data-testid="dev-admin-panel"
      className="flex-1 flex flex-col min-h-0 min-w-0 bg-stone-950 overflow-hidden"
    >
      {/* Top Admin Header & KPI Strip */}
      <div className="shrink-0 px-4 py-3 border-b border-stone-800 bg-stone-900/70 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="admin-subtab-players"
              onClick={() => setSubTab('players')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer transition-colors ${
                subTab === 'players'
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
              }`}
            >
              Players ({counts.total})
            </button>
            <button
              type="button"
              data-testid="admin-subtab-grants"
              onClick={() => setSubTab('grants')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer transition-colors ${
                subTab === 'grants'
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
              }`}
            >
              Currency &amp; Bike Grants
            </button>
          </div>

          <button
            type="button"
            data-testid="admin-refresh-players"
            disabled={loading}
            onClick={() => void loadPlayers()}
            className="px-3 py-1.5 text-xs font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-lg text-stone-200 cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Refreshing…' : 'Refresh Players'}
          </button>
        </div>

        {/* Summary Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="bg-stone-950 border border-stone-800 rounded-lg px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-stone-400">All Accounts</div>
            <div className="text-base font-mono-num font-bold text-stone-100 mt-0.5 tabular-nums">
              {counts.total}
            </div>
          </div>
          <div className="bg-stone-950 border border-emerald-500/35 rounded-lg px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-emerald-400">Online Now</div>
            <div className="text-base font-mono-num font-bold text-emerald-300 mt-0.5 tabular-nums">
              {counts.online}
            </div>
          </div>
          <div className="bg-stone-950 border border-stone-800 rounded-lg px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-stone-400">Offline</div>
            <div className="text-base font-mono-num font-bold text-stone-300 mt-0.5 tabular-nums">
              {counts.offline}
            </div>
          </div>
          <div className="bg-stone-950 border border-rose-500/35 rounded-lg px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-rose-400">Banned</div>
            <div className="text-base font-mono-num font-bold text-rose-300 mt-0.5 tabular-nums">
              {counts.banned}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="text-xs text-rose-200 bg-rose-950/70 border border-rose-500/40 rounded-lg px-3 py-2">
            {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div className="text-xs text-emerald-200 bg-emerald-950/70 border border-emerald-500/40 rounded-lg px-3 py-2">
            {noticeMsg}
          </div>
        )}
      </div>

      {/* Main Admin Workspace */}
      {subTab === 'players' ? (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Left: Players List */}
          <div className="flex-1 flex flex-col min-h-0 min-w-0 border-b lg:border-b-0 lg:border-r border-stone-800 p-3 space-y-2.5 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    { id: 'all', label: `All (${counts.total})` },
                    { id: 'online', label: `Online (${counts.online})` },
                    { id: 'offline', label: `Offline (${counts.offline})` },
                    { id: 'banned', label: `Banned (${counts.banned})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`admin-filter-${item.id}`}
                    onClick={() => setFilter(item.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                      filter === item.id
                        ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                        : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-600'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <input
                type="search"
                data-testid="admin-player-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search username, slot #, item…"
                className="w-56 sm:w-64 px-2.5 py-1 text-xs bg-stone-900 border border-stone-700 rounded-md text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {loading && players.length === 0 ? (
                <div className="py-12 text-center text-xs text-stone-400">
                  Loading registered players…
                </div>
              ) : filteredPlayers.length === 0 ? (
                <div className="py-12 text-center text-xs text-stone-400 border border-dashed border-stone-800 rounded-xl">
                  No players match this filter.
                </div>
              ) : (
                filteredPlayers.map((entry) => {
                  const acct = entry.account;
                  const rank = getRankTier(acct.progression.rankPoints);
                  const active = selectedAccount?.id === acct.id;
                  const isDevAcct =
                    acct.username.toLowerCase() === DEV_ACCOUNT_USERNAME.toLowerCase();
                  return (
                    <button
                      key={acct.id}
                      type="button"
                      data-testid={`admin-player-row-${acct.username}`}
                      onClick={() => setSelectedId(acct.id)}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        active
                          ? 'bg-stone-800/95 border-amber-400'
                          : acct.banned
                          ? 'bg-stone-900/70 border-rose-500/40 hover:border-rose-400'
                          : 'bg-stone-900/80 border-stone-800 hover:border-stone-600'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-stone-100 truncate">
                            @{acct.username}
                          </span>
                          <span className="px-1.5 py-0.5 text-[10px] font-mono-num rounded bg-stone-950 border border-stone-700 text-stone-300">
                            #{acct.betaSlot}
                          </span>
                          {isDevAcct && (
                            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-amber-400/20 text-amber-300 border border-amber-400/40">
                              DEV
                            </span>
                          )}
                          {acct.banned ? (
                            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-rose-500/20 text-rose-300 border border-rose-500/40">
                              Banned
                            </span>
                          ) : entry.online ? (
                            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                              Online
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-stone-800 text-stone-400 border border-stone-700">
                              Offline
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-stone-400 truncate">
                          {rank.name} · {formatEquippedBike(acct)}
                        </div>
                      </div>

                      <div className="text-right shrink-0 space-y-0.5">
                        <div className="text-xs font-mono-num font-bold text-amber-300 tabular-nums">
                          ₱{acct.progression.cash.toLocaleString()}
                        </div>
                        <div className="text-[10px] font-mono-num text-stone-300 tabular-nums">
                          <span className="text-emerald-400">{acct.progression.skillPoints} SP</span>
                          {' · '}
                          <span>{acct.progression.ownedItems.length} owned</span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Selected Player Inspector, Inventory & Moderation */}
          <aside className="w-full lg:w-[400px] xl:w-[440px] shrink-0 bg-stone-900/90 p-3.5 overflow-y-auto space-y-3.5">
            {selectedAccount ? (
              <>
                <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm font-display font-bold text-stone-100 truncate">
                          @{selectedAccount.username}
                        </h3>
                        <span className="text-[10px] font-mono-num text-stone-400">
                          Rider #{selectedAccount.betaSlot}
                          {selectedAccount.betaCode ? ` · ${selectedAccount.betaCode}` : ''}
                        </span>
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5">
                        {getRankTier(selectedAccount.progression.rankPoints).name} ·{' '}
                        <span className="font-mono-num text-stone-200 tabular-nums">
                          {selectedAccount.progression.rankPoints.toLocaleString()} RP
                        </span>{' '}
                        · Best {selectedAccount.bestScore.toLocaleString()}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded shrink-0 ${
                        selectedAccount.banned
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : selectedPlayer?.online
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-stone-800 text-stone-300 border border-stone-700'
                      }`}
                    >
                      {selectedAccount.banned
                        ? 'Banned'
                        : selectedPlayer?.online
                        ? `Online (${selectedPlayer.activeSessions})`
                        : 'Offline'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-stone-800/80 text-center">
                    <div className="bg-stone-900 rounded-lg py-1.5 px-2">
                      <div className="text-[9px] uppercase text-stone-400">Money</div>
                      <div
                        data-testid="admin-inspector-cash"
                        className="text-xs font-mono-num font-bold text-amber-300 tabular-nums"
                      >
                        ₱{selectedAccount.progression.cash.toLocaleString()}
                      </div>
                    </div>
                    <div className="bg-stone-900 rounded-lg py-1.5 px-2">
                      <div className="text-[9px] uppercase text-stone-400">Skill Points</div>
                      <div
                        data-testid="admin-inspector-sp"
                        className="text-xs font-mono-num font-bold text-emerald-400 tabular-nums"
                      >
                        {selectedAccount.progression.skillPoints} SP
                      </div>
                    </div>
                    <div className="bg-stone-900 rounded-lg py-1.5 px-2">
                      <div className="text-[9px] uppercase text-stone-400">Owned Items</div>
                      <div
                        data-testid="admin-inspector-owned-count"
                        className="text-xs font-mono-num font-bold text-sky-300 tabular-nums"
                      >
                        {selectedAccount.progression.ownedItems.length}
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] text-stone-400 flex flex-wrap gap-x-3 gap-y-1 pt-1">
                    <span>
                      Equipped:{' '}
                      <strong className="text-stone-200">{formatEquippedBike(selectedAccount)}</strong>
                    </span>
                    <span>
                      DS:{' '}
                      <strong className="font-mono-num text-stone-200 tabular-nums">
                        {selectedAccount.progression.dsWins}W-{selectedAccount.progression.dsLosses}L
                      </strong>
                    </span>
                  </div>

                  {selectedAccount.banned && (
                    <div className="p-2 rounded-lg bg-rose-950/60 border border-rose-500/40 text-[11px] text-rose-200">
                      Ban Reason: {selectedAccount.bannedReason || 'Banned by administrator.'}
                    </div>
                  )}
                </div>

                {/* Quick Currency & Item Grants */}
                <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    Give Money, SP &amp; Bikes to @{selectedAccount.username}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runGrant(
                          selectedAccount.id,
                          { cashDelta: 1000 },
                          `Added ₱1,000 to @${selectedAccount.username}.`
                        )
                      }
                      className="py-1.5 px-1.5 text-[11px] font-mono-num font-bold bg-stone-900 hover:bg-stone-800 border border-emerald-500/40 text-emerald-300 rounded-md cursor-pointer"
                    >
                      +₱1,000
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runGrant(
                          selectedAccount.id,
                          { cashDelta: 10000 },
                          `Added ₱10,000 to @${selectedAccount.username}.`
                        )
                      }
                      className="py-1.5 px-1.5 text-[11px] font-mono-num font-bold bg-stone-900 hover:bg-stone-800 border border-emerald-500/40 text-emerald-300 rounded-md cursor-pointer"
                    >
                      +₱10k
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runGrant(
                          selectedAccount.id,
                          { spDelta: 5 },
                          `Added +5 SP to @${selectedAccount.username}.`
                        )
                      }
                      className="py-1.5 px-1.5 text-[11px] font-mono-num font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-md cursor-pointer"
                    >
                      +5 SP
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runGrant(
                          selectedAccount.id,
                          { spDelta: 60 },
                          `Added +60 SP to @${selectedAccount.username}.`
                        )
                      }
                      className="py-1.5 px-1.5 text-[11px] font-mono-num font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-md cursor-pointer"
                    >
                      +60 SP
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Select bike or item to grant"
                      data-testid="admin-inspector-grant-item-select"
                      value={grantItemId}
                      onChange={(e) => setGrantItemId(e.target.value)}
                      className="flex-1 min-w-0 px-2 py-1.5 text-xs bg-stone-900 border border-stone-700 rounded-md text-stone-100 focus:outline-none focus:border-amber-400"
                    >
                      {bikeAndPartOptions.map((item) => (
                        <option key={item.id} value={item.id}>
                          [{item.kind.toUpperCase()}] {item.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-testid="admin-inspector-grant-item-btn"
                      disabled={busy || !grantItemId}
                      onClick={() => {
                        const meta = describeItem(grantItemId);
                        void runGrant(
                          selectedAccount.id,
                          { grantItemIds: [grantItemId] },
                          `Granted ${meta.title} to @${selectedAccount.username}.`
                        );
                      }}
                      className="px-3 py-1.5 text-xs font-bold bg-sky-600 hover:bg-sky-500 disabled:bg-stone-800 text-white rounded-md cursor-pointer shrink-0"
                    >
                      Give Bike/Part
                    </button>
                  </div>
                </div>

                {/* Inventory Viewer */}
                <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-stone-300">
                      Inventory ({selectedAccount.progression.ownedItems.length})
                    </span>
                    <span className="text-[10px] text-stone-500">Owned bikes &amp; parts</span>
                  </div>
                  {selectedAccount.progression.ownedItems.length === 0 ? (
                    <div className="text-xs text-stone-500 py-2">
                      No purchased or granted items yet (uses free stock starter parts).
                    </div>
                  ) : (
                    <div
                      data-testid="admin-inspector-inventory"
                      className="max-h-44 overflow-y-auto space-y-1 pr-1"
                    >
                      {selectedAccount.progression.ownedItems.map((itemId) => {
                        const info = describeItem(itemId);
                        return (
                          <div
                            key={itemId}
                            className="flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-stone-900 border border-stone-800 text-xs"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-stone-800 text-amber-300 shrink-0">
                                {info.badge}
                              </span>
                              <span className="text-stone-100 truncate">{info.title}</span>
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runGrant(
                                  selectedAccount.id,
                                  { removeItemIds: [itemId] },
                                  `Removed ${info.title} from @${selectedAccount.username}.`
                                )
                              }
                              className="px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 hover:text-white bg-stone-950 hover:bg-rose-700 border border-stone-700 rounded cursor-pointer shrink-0"
                            >
                              Remove
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Kick, Ban & Reset */}
                <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                    Moderation &amp; Session Control
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="admin-kick-player"
                      disabled={busy}
                      onClick={() => void handleKickPlayer(selectedAccount)}
                      className="flex-1 py-2 px-3 text-xs font-bold bg-stone-800 hover:bg-amber-500 hover:text-stone-950 border border-stone-700 text-stone-100 rounded-lg cursor-pointer transition-colors"
                    >
                      Kick Player{selectedPlayer?.online ? ' (Online)' : ''}
                    </button>
                    {!confirmReset ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmReset(true)}
                        className="py-2 px-3 text-xs font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 rounded-lg cursor-pointer"
                      >
                        Reset Stats
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmReset(false);
                          void runGrant(
                            selectedAccount.id,
                            { resetProgression: true },
                            `Reset progression & stats for @${selectedAccount.username}.`
                          );
                        }}
                        className="py-2 px-3 text-xs font-bold bg-rose-700 hover:bg-rose-600 text-white rounded-lg cursor-pointer"
                      >
                        Confirm Reset
                      </button>
                    )}
                  </div>

                  {!selectedIsDev ? (
                    <div className="space-y-1.5 pt-1 border-t border-stone-800">
                      <input
                        type="text"
                        data-testid="admin-ban-reason-input"
                        value={banReasonInput}
                        onChange={(e) => setBanReasonInput(e.target.value)}
                        placeholder="Ban reason (optional)…"
                        className="w-full px-2.5 py-1.5 text-xs bg-stone-900 border border-stone-700 rounded-md text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-rose-400"
                      />
                      {selectedAccount.banned ? (
                        <button
                          type="button"
                          data-testid="admin-unban-player"
                          disabled={busy}
                          onClick={() => void handleToggleBan(selectedAccount, false)}
                          className="w-full py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
                        >
                          Unban @{selectedAccount.username}
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid="admin-ban-player"
                          disabled={busy}
                          onClick={() => void handleToggleBan(selectedAccount, true)}
                          className="w-full py-2 text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white rounded-lg cursor-pointer"
                        >
                          Ban @{selectedAccount.username}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="text-[11px] text-stone-500 pt-1">
                      Developer account (@{DEV_ACCOUNT_USERNAME}) cannot be banned.
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="py-12 text-center text-xs text-stone-500">
                Select a player from the roster to view inventory and admin controls.
              </div>
            )}
          </aside>
        </div>
      ) : (
        /* Direct Currency & Bike Grant by Existing Username */
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="max-w-2xl space-y-4">
            <div className="bg-stone-900 border border-stone-800 rounded-xl p-4 space-y-3">
              <div>
                <h3 className="text-sm font-display font-bold text-amber-400">
                  Target Existing In-Game Player
                </h3>
                <p className="text-xs text-stone-400 mt-0.5">
                  Pick any registered username to grant cash, skill points (SP), rank points (RP), or bikes/parts directly.
                </p>
              </div>
              <select
                aria-label="Target player username"
                data-testid="admin-grant-target-select"
                value={selectedAccount?.id ?? ''}
                onChange={(e) => setSelectedId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-stone-950 border border-stone-700 rounded-lg text-stone-100 focus:outline-none focus:border-amber-400"
              >
                {players.map((p) => (
                  <option key={p.account.id} value={p.account.id}>
                    @{p.account.username} (Rider #{p.account.betaSlot}) · ₱
                    {p.account.progression.cash.toLocaleString()} · {p.account.progression.skillPoints} SP
                    {p.online ? ' [ONLINE]' : ''}
                    {p.account.banned ? ' [BANNED]' : ''}
                  </option>
                ))}
              </select>
            </div>

            {selectedAccount && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Money & SP & RP */}
                <div className="bg-stone-900 border border-stone-800 rounded-xl p-4 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                    Cash, SP &amp; Rank Points
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] text-stone-400">Cash Amount (₱)</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        data-testid="admin-direct-cash-input"
                        value={cashInput}
                        onChange={(e) => setCashInput(e.target.value)}
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-sm font-mono-num bg-stone-950 border border-stone-700 rounded-md text-stone-100 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        data-testid="admin-direct-cash-btn"
                        disabled={busy}
                        onClick={() => {
                          const amt = Math.trunc(Number(cashInput) || 0);
                          if (!amt) return;
                          void runGrant(
                            selectedAccount.id,
                            { cashDelta: amt },
                            `Granted ₱${amt.toLocaleString()} to @${selectedAccount.username}.`
                          );
                        }}
                        className="px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-md cursor-pointer shrink-0"
                      >
                        Give Cash
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] text-stone-400">Skill Points (SP)</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        data-testid="admin-direct-sp-input"
                        value={spInput}
                        onChange={(e) => setSpInput(e.target.value)}
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-sm font-mono-num bg-stone-950 border border-stone-700 rounded-md text-stone-100 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        data-testid="admin-direct-sp-btn"
                        disabled={busy}
                        onClick={() => {
                          const amt = Math.trunc(Number(spInput) || 0);
                          if (!amt) return;
                          void runGrant(
                            selectedAccount.id,
                            { spDelta: amt },
                            `Granted ${amt} SP to @${selectedAccount.username}.`
                          );
                        }}
                        className="px-3 py-1.5 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-md cursor-pointer shrink-0"
                      >
                        Give SP
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] text-stone-400">Rank Points (RP)</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        data-testid="admin-direct-rp-input"
                        value={rpInput}
                        onChange={(e) => setRpInput(e.target.value)}
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-sm font-mono-num bg-stone-950 border border-stone-700 rounded-md text-stone-100 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        data-testid="admin-direct-rp-btn"
                        disabled={busy}
                        onClick={() => {
                          const amt = Math.trunc(Number(rpInput) || 0);
                          if (!amt) return;
                          void runGrant(
                            selectedAccount.id,
                            { rpDelta: amt },
                            `Granted ${amt} RP to @${selectedAccount.username}.`
                          );
                        }}
                        className="px-3 py-1.5 text-xs font-bold bg-stone-700 hover:bg-stone-600 text-stone-100 rounded-md cursor-pointer shrink-0"
                      >
                        Give RP
                      </button>
                    </div>
                  </div>
                </div>

                {/* Give Bike / Catalog Item */}
                <div className="bg-stone-900 border border-stone-800 rounded-xl p-4 space-y-3 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-sky-400">
                      Give Bike or Part to @{selectedAccount.username}
                    </div>
                    <select
                      aria-label="Bike or part to grant"
                      data-testid="admin-direct-item-select"
                      value={grantItemId}
                      onChange={(e) => setGrantItemId(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs bg-stone-950 border border-stone-700 rounded-md text-stone-100 focus:outline-none focus:border-amber-400"
                    >
                      {bikeAndPartOptions.map((item) => (
                        <option key={item.id} value={item.id}>
                          [{item.kind.toUpperCase()}] {item.name}
                        </option>
                      ))}
                    </select>
                    <div className="text-[11px] text-stone-400">
                      Grants ownership directly to @{selectedAccount.username} and pushes the update immediately if they are online.
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="admin-direct-grant-item-btn"
                    disabled={busy || !grantItemId}
                    onClick={() => {
                      const meta = describeItem(grantItemId);
                      void runGrant(
                        selectedAccount.id,
                        { grantItemIds: [grantItemId] },
                        `Granted ${meta.title} to @${selectedAccount.username}.`
                      );
                    }}
                    className="w-full py-2.5 text-xs font-display font-bold bg-sky-600 hover:bg-sky-500 disabled:bg-stone-800 text-white rounded-lg cursor-pointer"
                  >
                    Grant Bike / Part
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
