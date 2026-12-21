import crypto from 'node:crypto';
import {
  MP_CHAT_MAX_LENGTH,
  MP_CHAT_MAX_MESSAGES,
  MP_DISCONNECT_GRACE_MS,
  MP_ROOM_MAX_PLAYERS_CAP,
  MP_ROOM_MIN_PLAYERS_FLOOR,
  MP_ROOM_NAME_MAX_LENGTH,
  MP_ROOM_PASSWORD_MAX_LENGTH,
  type MultiplayerBikeAppearance,
  type MultiplayerChatMessage,
  type MultiplayerPlayerState,
  type MultiplayerPlayerTransform,
  type MultiplayerRoomDetail,
  type MultiplayerRoomSummary,
} from './multiplayerTypes.ts';
import { normalizeCharacterVariantId } from './types.ts';

interface InternalRoom {
  id: string;
  name: string;
  hostClientId: string;
  hostName: string;
  minPlayers: number;
  maxPlayers: number;
  isPrivate: boolean;
  password: string;
  createdAtMs: number;
  players: Map<string, MultiplayerPlayerState>;
  chat: MultiplayerChatMessage[];
}

export type RoomActionErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'INVALID_PASSWORD'
  | 'NO_PUBLIC_ROOMS'
  | 'INVALID_INPUT'
  | 'NOT_IN_ROOM'
  | 'RATE_LIMITED';

export function clampRoomMinPlayers(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return MP_ROOM_MIN_PLAYERS_FLOOR;
  return Math.max(MP_ROOM_MIN_PLAYERS_FLOOR, Math.min(MP_ROOM_MAX_PLAYERS_CAP, n));
}

export function clampRoomMaxPlayers(raw: unknown, minPlayers = MP_ROOM_MIN_PLAYERS_FLOOR): number {
  const clampedMin = clampRoomMinPlayers(minPlayers);
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return MP_ROOM_MAX_PLAYERS_CAP;
  return Math.max(clampedMin, Math.min(MP_ROOM_MAX_PLAYERS_CAP, n));
}

export function sanitizeRoomText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t\0<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

export function sanitizeRoomPassword(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t\0]/g, '').trim().slice(0, MP_ROOM_PASSWORD_MAX_LENGTH);
}

export function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\r\n\t\0<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MP_CHAT_MAX_LENGTH);
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

export function sanitizeAppearance(raw: unknown): MultiplayerBikeAppearance {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    category: obj.category === 'mtb' ? 'mtb' : 'fixie',
    frameset: sanitizeRoomText(obj.frameset, 'tsunami-snm100', 48),
    mtbFrameset: sanitizeRoomText(obj.mtbFrameset, 'nandor-hardtail', 48),
    frameColor: sanitizeHexColor(obj.frameColor, '#dc2626'),
    accentColor: sanitizeHexColor(obj.accentColor, '#f59e0b'),
    wheelset: sanitizeRoomText(obj.wheelset, 'alloy-track', 48),
    mtbWheelset: sanitizeRoomText(obj.mtbWheelset, 'ffwd-carbon-mtb', 48),
    handlebar: sanitizeRoomText(obj.handlebar, 'dropbar-1', 48),
    mtbHandlebar: sanitizeRoomText(obj.mtbHandlebar, 'mtb-riser-760', 48),
    jerseyId: sanitizeRoomText(obj.jerseyId, 'apex-factory-red', 48),
    helmetColor: sanitizeHexColor(obj.helmetColor, '#f8fafc'),
    characterVariant: normalizeCharacterVariantId(obj.characterVariant),
  };
}

function clampFinite(raw: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeTransform(raw: unknown): MultiplayerPlayerTransform {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    x: clampFinite(obj.x, -4500, 4500, 0),
    y: clampFinite(obj.y, -250, 500, 0),
    z: clampFinite(obj.z, -4500, 4500, 0),
    heading: clampFinite(obj.heading, -100, 100, 0),
    speedMps: clampFinite(obj.speedMps, -25, 65, 0),
    crankAngle: clampFinite(obj.crankAngle, -1e6, 1e6, 0.35),
    wheelAngle: clampFinite(obj.wheelAngle, -1e6, 1e6, 0),
    steerAngle: clampFinite(obj.steerAngle, -1.2, 1.2, 0),
    leanAngle: clampFinite(obj.leanAngle, -1.2, 1.2, 0),
    sprintAmount: clampFinite(obj.sprintAmount, 0, 1, 0),
    isPedaling: Boolean(obj.isPedaling),
    isSkidding: Boolean(obj.isSkidding),
    wheeliePitchRad: clampFinite(obj.wheeliePitchRad, -1.2, 1.2, 0),
  };
}

export interface LeaveRoomOutcome {
  roomId: string;
  deleted: boolean;
  newHostClientId: string | null;
  systemMessage: MultiplayerChatMessage | null;
  remainingPlayerIds: string[];
}

export class MultiplayerRoomManager {
  private rooms = new Map<string, InternalRoom>();
  private clientToRoom = new Map<string, string>();
  private clientResumeTokens = new Map<string, string>();
  private disconnectedClients = new Map<
    string,
    { roomId: string; resumeToken: string; disconnectedAtMs: number }
  >();
  private lastChatSentMs = new Map<string, number>();

  private toSummary(room: InternalRoom): MultiplayerRoomSummary {
    return {
      id: room.id,
      name: room.name,
      hostClientId: room.hostClientId,
      hostName: room.hostName,
      mapId: 'city',
      playerCount: room.players.size,
      minPlayers: room.minPlayers,
      maxPlayers: room.maxPlayers,
      isPrivate: room.isPrivate,
      status: room.players.size >= room.minPlayers ? 'active' : 'waiting',
      createdAtMs: room.createdAtMs,
    };
  }

  private toDetail(room: InternalRoom): MultiplayerRoomDetail {
    return {
      summary: this.toSummary(room),
      players: Array.from(room.players.values()),
      chat: [...room.chat],
    };
  }

  private appendChat(room: InternalRoom, msg: MultiplayerChatMessage): MultiplayerChatMessage {
    room.chat.push(msg);
    if (room.chat.length > MP_CHAT_MAX_MESSAGES) {
      room.chat.splice(0, room.chat.length - MP_CHAT_MAX_MESSAGES);
    }
    return msg;
  }

  public listRooms(): MultiplayerRoomSummary[] {
    return Array.from(this.rooms.values())
      .map((r) => this.toSummary(r))
      .sort((a, b) => {
        if (b.playerCount !== a.playerCount) return b.playerCount - a.playerCount;
        return b.createdAtMs - a.createdAtMs;
      });
  }

  public getRoomIdForClient(clientId: string): string | null {
    return this.clientToRoom.get(clientId) ?? null;
  }

  public getRoomMemberIds(roomId: string): string[] {
    const room = this.rooms.get(roomId);
    return room ? Array.from(room.players.keys()) : [];
  }

  public getRoomDetail(roomId: string): MultiplayerRoomDetail | null {
    const room = this.rooms.get(roomId);
    return room ? this.toDetail(room) : null;
  }

  public createRoom(params: {
    hostClientId: string;
    hostName: string;
    name?: unknown;
    minPlayers?: unknown;
    maxPlayers?: unknown;
    isPrivate?: unknown;
    password?: unknown;
    appearance?: unknown;
    betaSlot?: number;
    rankName?: string;
    nowMs?: number;
  }):
    | {
        ok: true;
        detail: MultiplayerRoomDetail;
        resumeToken: string;
        previousLeave: LeaveRoomOutcome | null;
      }
    | { ok: false; code: RoomActionErrorCode; error: string } {
    const isPrivate = Boolean(params.isPrivate);
    const password = sanitizeRoomPassword(params.password);
    if (isPrivate && password.length < 1) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        error: 'Private rooms require a password.',
      };
    }

    const previousLeave = this.leaveRoom(params.hostClientId, params.nowMs);
    const minPlayers = clampRoomMinPlayers(params.minPlayers ?? MP_ROOM_MIN_PLAYERS_FLOOR);
    const maxPlayers = clampRoomMaxPlayers(params.maxPlayers ?? MP_ROOM_MAX_PLAYERS_CAP, minPlayers);
    const safeHostName = sanitizeRoomText(params.hostName, 'Track Rider', 24);
    const roomName = sanitizeRoomText(
      params.name,
      `${safeHostName}'s NYC Ride`,
      MP_ROOM_NAME_MAX_LENGTH
    );
    const nowMs = params.nowMs ?? Date.now();
    const roomId = `ny-${crypto.randomUUID().slice(0, 8)}`;

    const hostState: MultiplayerPlayerState = {
      clientId: params.hostClientId,
      name: safeHostName,
      ...(params.betaSlot !== undefined ? { betaSlot: params.betaSlot } : {}),
      ...(params.rankName ? { rankName: params.rankName } : {}),
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
      speedMps: 0,
      crankAngle: 0.35,
      wheelAngle: 0,
      steerAngle: 0,
      leanAngle: 0,
      sprintAmount: 0,
      isPedaling: false,
      isSkidding: false,
      wheeliePitchRad: 0,
      updatedAtMs: nowMs,
      appearance: sanitizeAppearance(params.appearance),
    };

    const room: InternalRoom = {
      id: roomId,
      name: roomName,
      hostClientId: params.hostClientId,
      hostName: safeHostName,
      minPlayers,
      maxPlayers,
      isPrivate,
      password: isPrivate ? password : '',
      createdAtMs: nowMs,
      players: new Map([[params.hostClientId, hostState]]),
      chat: [],
    };
    this.appendChat(room, {
      id: `sys-${crypto.randomUUID().slice(0, 8)}`,
      roomId,
      clientId: 'system',
      senderName: 'NYC Lobby',
      text: `${safeHostName} opened "${roomName}" (Min ${minPlayers}, Max ${maxPlayers}).`,
      createdAtMs: nowMs,
      system: true,
    });

    const resumeToken = crypto.randomUUID();
    this.rooms.set(roomId, room);
    this.clientToRoom.set(params.hostClientId, roomId);
    this.clientResumeTokens.set(params.hostClientId, resumeToken);
    this.disconnectedClients.delete(params.hostClientId);
    return { ok: true, detail: this.toDetail(room), resumeToken, previousLeave };
  }

  public joinRoom(params: {
    roomId: string;
    clientId: string;
    playerName: string;
    password?: unknown;
    appearance?: unknown;
    betaSlot?: number;
    rankName?: string;
    nowMs?: number;
  }):
    | {
        ok: true;
        detail: MultiplayerRoomDetail;
        joinedPlayer: MultiplayerPlayerState;
        systemMessage: MultiplayerChatMessage;
        resumeToken: string;
        previousLeave: LeaveRoomOutcome | null;
      }
    | { ok: false; code: RoomActionErrorCode; error: string } {
    const room = this.rooms.get(params.roomId);
    if (!room) {
      return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Room not found or already closed.' };
    }

    const alreadyInTargetRoom = room.players.has(params.clientId);
    if (!alreadyInTargetRoom) {
      if (room.players.size >= room.maxPlayers || room.players.size >= MP_ROOM_MAX_PLAYERS_CAP) {
        return {
          ok: false,
          code: 'ROOM_FULL',
          error: `Room is full (${room.players.size}/${room.maxPlayers}).`,
        };
      }
      if (room.isPrivate) {
        const submitted = sanitizeRoomPassword(params.password);
        if (!submitted || submitted !== room.password) {
          return { ok: false, code: 'INVALID_PASSWORD', error: 'Incorrect room password.' };
        }
      }
    }

    const previousLeave =
      alreadyInTargetRoom ? null : this.leaveRoom(params.clientId, params.nowMs);
    const nowMs = params.nowMs ?? Date.now();
    const safeName = sanitizeRoomText(params.playerName, 'Track Rider', 24);
    const slotOffset = room.players.size;
    const spawnOffsetX = ((slotOffset % 3) - 1) * 1.45;
    const spawnOffsetZ = Math.floor(slotOffset / 3) * 2.2;

    const playerState: MultiplayerPlayerState = {
      clientId: params.clientId,
      name: safeName,
      ...(params.betaSlot !== undefined ? { betaSlot: params.betaSlot } : {}),
      ...(params.rankName ? { rankName: params.rankName } : {}),
      x: spawnOffsetX,
      y: 0,
      z: spawnOffsetZ,
      heading: 0,
      speedMps: 0,
      crankAngle: 0.35,
      wheelAngle: 0,
      steerAngle: 0,
      leanAngle: 0,
      sprintAmount: 0,
      isPedaling: false,
      isSkidding: false,
      wheeliePitchRad: 0,
      updatedAtMs: nowMs,
      appearance: sanitizeAppearance(params.appearance),
    };

    const resumeToken =
      (alreadyInTargetRoom ? this.clientResumeTokens.get(params.clientId) : null) ??
      crypto.randomUUID();
    room.players.set(params.clientId, playerState);
    this.clientToRoom.set(params.clientId, room.id);
    this.clientResumeTokens.set(params.clientId, resumeToken);
    this.disconnectedClients.delete(params.clientId);

    const systemMessage = this.appendChat(room, {
      id: `sys-${crypto.randomUUID().slice(0, 8)}`,
      roomId: room.id,
      clientId: 'system',
      senderName: 'NYC Lobby',
      text: `${safeName} joined (${room.players.size}/${room.maxPlayers}).`,
      createdAtMs: nowMs,
      system: true,
    });

    return {
      ok: true,
      detail: this.toDetail(room),
      joinedPlayer: playerState,
      systemMessage,
      resumeToken,
      previousLeave,
    };
  }

  public quickJoinRandomPublicRoom(params: {
    clientId: string;
    playerName: string;
    appearance?: unknown;
    betaSlot?: number;
    rankName?: string;
    nowMs?: number;
    rng?: () => number;
  }):
    | {
        ok: true;
        detail: MultiplayerRoomDetail;
        joinedPlayer: MultiplayerPlayerState;
        systemMessage: MultiplayerChatMessage;
        resumeToken: string;
        previousLeave: LeaveRoomOutcome | null;
      }
    | { ok: false; code: RoomActionErrorCode; error: string } {
    const currentRoomId = this.clientToRoom.get(params.clientId);
    const candidates = Array.from(this.rooms.values()).filter(
      (r) =>
        !r.isPrivate &&
        r.id !== currentRoomId &&
        r.players.size < r.maxPlayers &&
        r.players.size < MP_ROOM_MAX_PLAYERS_CAP
    );
    if (candidates.length === 0) {
      return {
        ok: false,
        code: 'NO_PUBLIC_ROOMS',
        error: 'No open public rooms available right now. Host a room to get started!',
      };
    }
    const r = (params.rng ?? Math.random)();
    const idx = Math.max(0, Math.min(candidates.length - 1, Math.floor(r * candidates.length)));
    const target = candidates[idx];
    return this.joinRoom({
      roomId: target.id,
      clientId: params.clientId,
      playerName: params.playerName,
      appearance: params.appearance,
      betaSlot: params.betaSlot,
      rankName: params.rankName,
      nowMs: params.nowMs,
    });
  }

  public markClientDisconnected(clientId: string, nowMs = Date.now()): boolean {
    const roomId = this.clientToRoom.get(clientId);
    if (!roomId) return false;
    const room = this.rooms.get(roomId);
    if (!room || !room.players.has(clientId)) return false;
    const existing = this.disconnectedClients.get(clientId);
    if (existing) return true;
    const resumeToken = this.clientResumeTokens.get(clientId) ?? '';
    this.disconnectedClients.set(clientId, {
      roomId,
      resumeToken,
      disconnectedAtMs: nowMs,
    });
    return true;
  }

  public pruneExpiredDisconnected(
    nowMs = Date.now(),
    graceMs = MP_DISCONNECT_GRACE_MS
  ): Array<{ clientId: string; outcome: LeaveRoomOutcome }> {
    const expiredIds: string[] = [];
    for (const [clientId, info] of this.disconnectedClients.entries()) {
      if (nowMs - info.disconnectedAtMs >= graceMs) {
        expiredIds.push(clientId);
      }
    }
    const outcomes: Array<{ clientId: string; outcome: LeaveRoomOutcome }> = [];
    for (const clientId of expiredIds) {
      this.disconnectedClients.delete(clientId);
      const outcome = this.leaveRoom(clientId, nowMs);
      if (outcome) {
        outcomes.push({ clientId, outcome });
      }
    }
    return outcomes;
  }

  public resumeRoomSession(params: {
    roomId: string;
    resumeToken: unknown;
    newClientId: string;
    nowMs?: number;
  }):
    | {
        ok: true;
        detail: MultiplayerRoomDetail;
        player: MultiplayerPlayerState;
        oldClientId: string;
        newClientId: string;
        resumeToken: string;
        hostChanged: boolean;
      }
    | { ok: false; code: RoomActionErrorCode; error: string } {
    const token = typeof params.resumeToken === 'string' ? params.resumeToken.trim() : '';
    const room = this.rooms.get(params.roomId);
    if (!room || !token) {
      return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Room session expired or closed.' };
    }
    let matchedOldId: string | null = null;
    for (const id of room.players.keys()) {
      if (this.clientResumeTokens.get(id) === token) {
        matchedOldId = id;
        break;
      }
    }
    if (!matchedOldId) {
      return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Room session expired or closed.' };
    }

    const oldPlayer = room.players.get(matchedOldId);
    if (!oldPlayer) {
      return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Room session expired or closed.' };
    }

    const nowMs = params.nowMs ?? Date.now();
    this.disconnectedClients.delete(matchedOldId);
    this.disconnectedClients.delete(params.newClientId);

    let hostChanged = false;
    let finalPlayer = oldPlayer;
    if (matchedOldId !== params.newClientId) {
      // Ensure newClientId isn't tied to any stale room before migrating
      const existingNewRoom = this.clientToRoom.get(params.newClientId);
      if (existingNewRoom && existingNewRoom !== room.id) {
        this.leaveRoom(params.newClientId, nowMs);
      }
      finalPlayer = {
        ...oldPlayer,
        clientId: params.newClientId,
        updatedAtMs: nowMs,
      };
      room.players.delete(matchedOldId);
      room.players.set(params.newClientId, finalPlayer);
      this.clientToRoom.delete(matchedOldId);
      this.clientToRoom.set(params.newClientId, room.id);
      this.clientResumeTokens.delete(matchedOldId);
      this.clientResumeTokens.set(params.newClientId, token);
      if (room.hostClientId === matchedOldId) {
        room.hostClientId = params.newClientId;
        hostChanged = true;
      }
    } else {
      finalPlayer.updatedAtMs = nowMs;
    }

    return {
      ok: true,
      detail: this.toDetail(room),
      player: finalPlayer,
      oldClientId: matchedOldId,
      newClientId: params.newClientId,
      resumeToken: token,
      hostChanged,
    };
  }

  public leaveRoom(clientId: string, nowMs = Date.now()): LeaveRoomOutcome | null {
    this.disconnectedClients.delete(clientId);
    this.clientResumeTokens.delete(clientId);
    const roomId = this.clientToRoom.get(clientId);
    if (!roomId) return null;
    this.clientToRoom.delete(clientId);
    this.lastChatSentMs.delete(clientId);

    const room = this.rooms.get(roomId);
    if (!room) {
      return {
        roomId,
        deleted: true,
        newHostClientId: null,
        systemMessage: null,
        remainingPlayerIds: [],
      };
    }

    const departing = room.players.get(clientId);
    room.players.delete(clientId);
    if (room.players.size === 0) {
      this.rooms.delete(roomId);
      return {
        roomId,
        deleted: true,
        newHostClientId: null,
        systemMessage: null,
        remainingPlayerIds: [],
      };
    }

    let newHostClientId: string | null = null;
    if (room.hostClientId === clientId) {
      const nextHost = room.players.values().next().value as MultiplayerPlayerState | undefined;
      if (nextHost) {
        room.hostClientId = nextHost.clientId;
        room.hostName = nextHost.name;
        newHostClientId = nextHost.clientId;
      }
    }

    const systemMessage = this.appendChat(room, {
      id: `sys-${crypto.randomUUID().slice(0, 8)}`,
      roomId: room.id,
      clientId: 'system',
      senderName: 'NYC Lobby',
      text: newHostClientId
        ? `${departing?.name ?? 'Rider'} left. ${room.hostName} is now host.`
        : `${departing?.name ?? 'Rider'} left.`,
      createdAtMs: nowMs,
      system: true,
    });

    return {
      roomId,
      deleted: false,
      newHostClientId,
      systemMessage,
      remainingPlayerIds: Array.from(room.players.keys()),
    };
  }

  public updatePlayerState(
    clientId: string,
    rawTransform: unknown,
    nowMs = Date.now(),
    appearancePatch?: unknown
  ): { roomId: string; player: MultiplayerPlayerState; recipientIds: string[] } | null {
    const roomId = this.clientToRoom.get(clientId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const existing = room.players.get(clientId);
    if (!existing) return null;
    this.disconnectedClients.delete(clientId);

    const tx = sanitizeTransform(rawTransform);
    const updated: MultiplayerPlayerState = {
      ...existing,
      ...tx,
      updatedAtMs: nowMs,
      ...(appearancePatch ? { appearance: sanitizeAppearance(appearancePatch) } : {}),
    };
    room.players.set(clientId, updated);
    const recipientIds: string[] = [];
    for (const id of room.players.keys()) {
      if (id !== clientId) recipientIds.push(id);
    }
    return { roomId, player: updated, recipientIds };
  }

  public addChatMessage(
    clientId: string,
    rawText: unknown,
    nowMs = Date.now()
  ):
    | { ok: true; roomId: string; message: MultiplayerChatMessage; memberIds: string[] }
    | { ok: false; code: RoomActionErrorCode; error: string } {
    const roomId = this.clientToRoom.get(clientId);
    if (!roomId) {
      return { ok: false, code: 'NOT_IN_ROOM', error: 'Join a multiplayer room first.' };
    }
    const room = this.rooms.get(roomId);
    const sender = room?.players.get(clientId);
    if (!room || !sender) {
      return { ok: false, code: 'NOT_IN_ROOM', error: 'Join a multiplayer room first.' };
    }
    const text = sanitizeChatText(rawText);
    if (!text) {
      return { ok: false, code: 'INVALID_INPUT', error: 'Message cannot be empty.' };
    }
    const lastSent = this.lastChatSentMs.get(clientId) ?? 0;
    if (nowMs - lastSent < 350) {
      return { ok: false, code: 'RATE_LIMITED', error: 'Please wait a moment before sending again.' };
    }
    this.lastChatSentMs.set(clientId, nowMs);
    const message = this.appendChat(room, {
      id: `chat-${crypto.randomUUID().slice(0, 8)}`,
      roomId,
      clientId,
      senderName: sender.name,
      text,
      createdAtMs: nowMs,
    });
    return {
      ok: true,
      roomId,
      message,
      memberIds: Array.from(room.players.keys()),
    };
  }
}
