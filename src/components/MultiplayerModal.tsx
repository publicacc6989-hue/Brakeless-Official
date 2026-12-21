import React, { useEffect, useState } from 'react';
import { Lock, Globe, RefreshCw, Users, Zap, PlusCircle } from 'lucide-react';
import {
  MP_ROOM_MAX_PLAYERS_CAP,
  MP_ROOM_MIN_PLAYERS_FLOOR,
  MP_ROOM_NAME_MAX_LENGTH,
  MP_ROOM_PASSWORD_MAX_LENGTH,
  MultiplayerRoomSummary,
} from '../game/multiplayerTypes';

type LobbyTab = 'host' | 'rooms';

interface MultiplayerModalProps {
  rooms: MultiplayerRoomSummary[];
  defaultHostName: string;
  connected: boolean;
  busy?: boolean;
  errorMessage?: string | null;
  onRefreshRooms: () => void;
  onHostRoom: (params: {
    name: string;
    minPlayers: number;
    maxPlayers: number;
    isPrivate: boolean;
    password?: string;
  }) => void;
  onJoinRoom: (roomId: string, password?: string) => void;
  onQuickJoin: () => void;
  onClearError?: () => void;
  onClose: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  rooms,
  defaultHostName,
  connected,
  busy = false,
  errorMessage = null,
  onRefreshRooms,
  onHostRoom,
  onJoinRoom,
  onQuickJoin,
  onClearError,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LobbyTab>('host');
  const [roomName, setRoomName] = useState(() => `${defaultHostName}'s NYC Ride`);
  const [minPlayers, setMinPlayers] = useState<number>(MP_ROOM_MIN_PLAYERS_FLOOR);
  const [maxPlayers, setMaxPlayers] = useState<number>(MP_ROOM_MAX_PLAYERS_CAP);
  const [isPrivate, setIsPrivate] = useState<boolean>(false);
  const [password, setPassword] = useState<string>('');
  const [localError, setLocalError] = useState<string | null>(null);

  // Selected private room awaiting password prompt
  const [passwordPromptRoom, setPasswordPromptRoom] = useState<MultiplayerRoomSummary | null>(null);
  const [joinPassword, setJoinPassword] = useState<string>('');

  useEffect(() => {
    onRefreshRooms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const displayedError = localError || errorMessage;

  const handleMinPlayersChange = (nextMinRaw: number) => {
    const clampedMin = Math.max(
      MP_ROOM_MIN_PLAYERS_FLOOR,
      Math.min(MP_ROOM_MAX_PLAYERS_CAP, Math.round(nextMinRaw))
    );
    setMinPlayers(clampedMin);
    if (maxPlayers < clampedMin) {
      setMaxPlayers(clampedMin);
    }
  };

  const handleMaxPlayersChange = (nextMaxRaw: number) => {
    const clampedMax = Math.max(
      minPlayers,
      Math.min(MP_ROOM_MAX_PLAYERS_CAP, Math.round(nextMaxRaw))
    );
    setMaxPlayers(clampedMax);
  };

  const handleHostSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError?.();
    const trimmedName = roomName.trim() || `${defaultHostName}'s NYC Ride`;
    const trimmedPassword = password.trim();
    if (isPrivate && !trimmedPassword) {
      setLocalError('Please enter a room password for a Private room.');
      return;
    }
    onHostRoom({
      name: trimmedName,
      minPlayers,
      maxPlayers,
      isPrivate,
      password: isPrivate ? trimmedPassword : undefined,
    });
  };

  const handleRoomJoinClick = (room: MultiplayerRoomSummary) => {
    setLocalError(null);
    onClearError?.();
    if (room.playerCount >= room.maxPlayers) {
      setLocalError('That room is already full.');
      return;
    }
    if (room.isPrivate) {
      setPasswordPromptRoom(room);
      setJoinPassword('');
      return;
    }
    onJoinRoom(room.id);
  };

  const handlePrivateJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordPromptRoom) return;
    if (!joinPassword.trim()) {
      setLocalError('Enter the password to join this private room.');
      return;
    }
    setLocalError(null);
    onClearError?.();
    onJoinRoom(passwordPromptRoom.id, joinPassword.trim());
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/65"
      data-no-fullscreen-trigger="true"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="multiplayer-lobby-title"
        className="w-full max-w-lg bg-stone-950/95 border border-stone-800 rounded-2xl p-5 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="multiplayer-lobby-title"
              className="font-display text-2xl font-bold text-stone-100 leading-tight"
            >
              Multiplayer · New York City
            </h2>
            <p className="text-xs text-stone-400 mt-0.5">
              {connected ? 'Live server connected' : 'Connecting to server…'} · Max{' '}
              {MP_ROOM_MAX_PLAYERS_CAP} players per room · Player LOD defaults to Aggressive
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-stone-200 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-lg cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>

        {/* 3 Primary Lobby Options: Host, Rooms, Quick Join */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            data-testid="mp-tab-host"
            onClick={() => {
              setActiveTab('host');
              setPasswordPromptRoom(null);
              setLocalError(null);
              onClearError?.();
            }}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-2 min-h-[42px] text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
              activeTab === 'host'
                ? 'bg-amber-400 border-amber-400 text-stone-950'
                : 'bg-stone-900 border-stone-700 text-stone-200 hover:border-stone-500'
            }`}
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>Host Room</span>
          </button>

          <button
            type="button"
            data-testid="mp-tab-rooms"
            onClick={() => {
              setActiveTab('rooms');
              setPasswordPromptRoom(null);
              setLocalError(null);
              onClearError?.();
              onRefreshRooms();
            }}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-2 min-h-[42px] text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
              activeTab === 'rooms'
                ? 'bg-amber-400 border-amber-400 text-stone-950'
                : 'bg-stone-900 border-stone-700 text-stone-200 hover:border-stone-500'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>Rooms ({rooms.length})</span>
          </button>

          <button
            type="button"
            data-testid="mp-quick-join-btn"
            disabled={busy}
            onClick={() => {
              setLocalError(null);
              onClearError?.();
              onQuickJoin();
            }}
            className="flex items-center justify-center gap-1.5 py-2.5 px-2 min-h-[42px] text-xs font-bold rounded-lg border border-emerald-500/70 bg-emerald-600/90 hover:bg-emerald-500 disabled:opacity-50 text-stone-950 transition-colors cursor-pointer"
          >
            <Zap className="w-4 h-4 shrink-0" />
            <span>{busy ? 'Joining…' : 'Quick Join'}</span>
          </button>
        </div>

        {displayedError && (
          <div
            role="alert"
            className="px-3 py-2 rounded-lg bg-rose-950/75 border border-rose-500/60 text-xs text-rose-200"
          >
            {displayedError}
          </div>
        )}

        {/* Host Room Form */}
        {activeTab === 'host' && (
          <form onSubmit={handleHostSubmit} className="space-y-3.5 pt-1">
            <label className="block">
              <span className="block text-xs font-semibold text-stone-200 mb-1">Room Name</span>
              <input
                type="text"
                maxLength={MP_ROOM_NAME_MAX_LENGTH}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="e.g. Midtown Alleycat"
                className="w-full px-3 py-2 text-sm text-stone-100 bg-stone-900 border border-stone-700 rounded-lg focus:outline-none focus:border-amber-400"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <div className="flex justify-between text-xs text-stone-300 mb-1">
                  <span>Min Players</span>
                  <span className="font-mono-num text-amber-400 font-bold">{minPlayers}</span>
                </div>
                <input
                  type="range"
                  min={MP_ROOM_MIN_PLAYERS_FLOOR}
                  max={MP_ROOM_MAX_PLAYERS_CAP}
                  step={1}
                  aria-label="Minimum players"
                  value={minPlayers}
                  onChange={(e) => handleMinPlayersChange(Number(e.target.value))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <div className="text-[10px] text-stone-500 mt-0.5">
                  Floor {MP_ROOM_MIN_PLAYERS_FLOOR} · Max {MP_ROOM_MAX_PLAYERS_CAP}
                </div>
              </label>

              <label className="block">
                <div className="flex justify-between text-xs text-stone-300 mb-1">
                  <span>Max Players</span>
                  <span className="font-mono-num text-amber-400 font-bold">{maxPlayers}</span>
                </div>
                <input
                  type="range"
                  min={minPlayers}
                  max={MP_ROOM_MAX_PLAYERS_CAP}
                  step={1}
                  aria-label="Maximum players"
                  value={maxPlayers}
                  onChange={(e) => handleMaxPlayersChange(Number(e.target.value))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <div className="text-[10px] text-stone-500 mt-0.5">
                  Cap {MP_ROOM_MAX_PLAYERS_CAP} per room
                </div>
              </label>
            </div>

            {/* Public vs Private Toggle */}
            <div>
              <div className="text-xs font-semibold text-stone-200 mb-1.5">Room Visibility</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsPrivate(false);
                    setLocalError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    !isPrivate
                      ? 'bg-amber-400 border-amber-400 text-stone-950'
                      : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Public Room</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPrivate(true);
                    setLocalError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    isPrivate
                      ? 'bg-amber-400 border-amber-400 text-stone-950'
                      : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Private (Password)</span>
                </button>
              </div>
            </div>

            {isPrivate && (
              <label className="block">
                <span className="block text-xs font-semibold text-stone-200 mb-1">
                  Room Password
                </span>
                <input
                  type="password"
                  maxLength={MP_ROOM_PASSWORD_MAX_LENGTH}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password for private room"
                  className="w-full px-3 py-2 text-sm text-stone-100 bg-stone-900 border border-stone-700 rounded-lg focus:outline-none focus:border-amber-400"
                />
              </label>
            )}

            <button
              type="submit"
              data-testid="mp-create-room-submit"
              disabled={busy}
              className="w-full py-2.5 px-4 min-h-[44px] font-display text-sm font-bold tracking-wide text-stone-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg shadow-lg transition-colors cursor-pointer"
            >
              {busy ? 'Creating Room…' : 'Host & Ride New York City'}
            </button>
          </form>
        )}

        {/* Rooms Browser */}
        {activeTab === 'rooms' && (
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-300">
                Available NYC Rooms ({rooms.length})
              </span>
              <button
                type="button"
                onClick={onRefreshRooms}
                className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-stone-200 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-md cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Refresh</span>
              </button>
            </div>

            {passwordPromptRoom && (
              <form
                onSubmit={handlePrivateJoinSubmit}
                className="p-3 rounded-xl bg-stone-900 border border-amber-500/60 space-y-2"
              >
                <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Password for "{passwordPromptRoom.name}"</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    autoFocus
                    maxLength={MP_ROOM_PASSWORD_MAX_LENGTH}
                    value={joinPassword}
                    onChange={(e) => setJoinPassword(e.target.value)}
                    placeholder="Enter room password"
                    className="flex-1 px-2.5 py-1.5 text-xs text-stone-100 bg-stone-950 border border-stone-700 rounded-md focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3 py-1.5 text-xs font-bold text-stone-950 bg-amber-400 hover:bg-amber-300 rounded-md cursor-pointer"
                  >
                    Join
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasswordPromptRoom(null)}
                    className="px-2.5 py-1.5 text-xs text-stone-300 bg-stone-800 hover:bg-stone-700 rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {rooms.length === 0 ? (
              <div className="p-5 rounded-xl bg-stone-900/70 border border-stone-800 text-center space-y-2">
                <p className="text-xs text-stone-300">No active NYC multiplayer rooms right now.</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('host')}
                  className="px-3 py-1.5 text-xs font-bold text-stone-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
                >
                  Host the First Room
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {rooms.map((room) => {
                  const full = room.playerCount >= room.maxPlayers;
                  return (
                    <div
                      key={room.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-stone-900/85 border border-stone-800"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {room.isPrivate ? (
                            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          ) : (
                            <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                          <span className="text-xs font-bold text-stone-100 truncate">
                            {room.name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                              room.status === 'active'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                                : 'bg-stone-800 text-stone-300 border border-stone-700'
                            }`}
                          >
                            {room.status === 'active' ? 'Active' : `Need ${room.minPlayers}`}
                          </span>
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5 flex items-center gap-2 font-mono-num">
                          <span className="truncate">Host: {room.hostName}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {room.playerCount}/{room.maxPlayers} riders
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={full || busy}
                        onClick={() => handleRoomJoinClick(room)}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg shrink-0 transition-colors ${
                          full
                            ? 'bg-stone-800 text-stone-500 cursor-not-allowed'
                            : 'bg-amber-400 hover:bg-amber-300 text-stone-950 cursor-pointer'
                        }`}
                      >
                        {full ? 'Full' : 'Join'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
