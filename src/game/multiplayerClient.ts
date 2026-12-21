import type { PlayerAccountPublic } from './accountTypes';
import {
  DEV_UPDATE_LOADING_MIN_MS,
  type DevPublicState,
  type DevVersionRelease,
} from './devStudioTypes';
import type { MaintenanceHoldState } from './maintenanceTypes';
import type {
  MultiplayerBikeAppearance,
  MultiplayerChatMessage,
  MultiplayerPlayerState,
  MultiplayerPlayerTransform,
  MultiplayerRoomDetail,
  MultiplayerRoomSummary,
} from './multiplayerTypes';

export interface PresenceSnapshot {
  activePlayers: number;
  waitingInQueue: number;
  activeMatches: number;
  connected: boolean;
}

export interface DragRivalProfile {
  name: string;
  frameColor: string;
  accentColor: string;
  jerseyId: string;
  helmetColor: string;
  frameset: string;
  betaSlot?: number;
  dsWins?: number;
  dsLosses?: number;
  rankName?: string;
}

export interface DragMatchFoundPayload {
  matchId: string;
  opponentType: 'bot' | 'player';
  role: 'p1' | 'p2';
  countdownMs: number;
  opponent: DragRivalProfile;
}

export type DragWsEvent =
  | { type: 'presence'; snapshot: PresenceSnapshot }
  | { type: 'queue:waiting'; snapshot: PresenceSnapshot }
  | { type: 'match:found'; payload: DragMatchFoundPayload }
  | {
      type: 'opponent:state';
      matchId: string;
      distanceMeters: number;
      speedMps: number;
      crankAngle: number;
      sprintAmount: number;
    }
  | {
      type: 'match:restart';
      matchId: string;
      offender: 'self' | 'opponent';
      falseStarts: number;
      countdownMs: number;
    }
  | {
      type: 'match:dq';
      matchId: string;
      offender: 'self' | 'opponent';
      falseStarts: number;
    }
  | { type: 'opponent:finish'; matchId: string; timeSec: number }
  | { type: 'opponent:left'; matchId: string }
  | {
      type: 'dev:game_updated';
      minLoadingMs: number;
      changedCount: number;
      accountsImported?: boolean;
      devOnly?: boolean;
      publicState?: DevPublicState;
    }
  | { type: 'dev:version_published'; release?: DevVersionRelease; publicState?: DevPublicState }
  | { type: 'dev:public_state'; publicState?: DevPublicState }
  | { type: 'dev:maintenance_state'; state: MaintenanceHoldState }
  | { type: 'account:kicked'; reason: string }
  | { type: 'account:banned'; reason: string }
  | { type: 'account:updated'; account: PlayerAccountPublic }
  | { type: 'mp:rooms'; rooms: MultiplayerRoomSummary[] }
  | {
      type: 'mp:room:joined';
      selfClientId: string;
      resumed?: boolean;
      detail: MultiplayerRoomDetail;
    }
  | { type: 'mp:room:left'; roomId: string }
  | { type: 'mp:room:summary'; summary: MultiplayerRoomSummary }
  | { type: 'mp:player:joined'; roomId: string; player: MultiplayerPlayerState }
  | { type: 'mp:player:migrated'; roomId: string; oldClientId: string; player: MultiplayerPlayerState }
  | { type: 'mp:player:left'; roomId: string; clientId: string }
  | { type: 'mp:player:state'; roomId: string; player: MultiplayerPlayerState }
  | { type: 'mp:chat:message'; message: MultiplayerChatMessage }
  | { type: 'mp:error'; code: string; message: string };

type EventListener = (event: DragWsEvent) => void;

const FALLBACK_BOTS: DragRivalProfile[] = [
  {
    name: 'Kenji · Keirin NJS',
    frameColor: '#18181b',
    accentColor: '#f59e0b',
    jerseyId: 'keirin-njs-stripe',
    helmetColor: '#f8fafc',
    frameset: 'tsunami-snm100',
  },
  {
    name: 'Mateo · Manila Fixed',
    frameColor: '#dc2626',
    accentColor: '#fef08a',
    jerseyId: 'manila-alleycat-gold',
    helmetColor: '#ef4444',
    frameset: 'tsunami-snm100',
  },
];

export class DragMultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<EventListener>();
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private offlineBotTimer: number | null = null;
  private disposed = false;
  private authToken: string | null = null;
  private selfClientId: string | null = null;
  private activeRoomId: string | null = null;
  private activeResumeToken: string | null = null;
  private reconnectAttempts = 0;
  private visibilityBound = false;
  private snapshot: PresenceSnapshot = {
    activePlayers: 1,
    waitingInQueue: 0,
    activeMatches: 0,
    connected: false,
  };

  private onVisibilityChange = (): void => {
    if (this.disposed || typeof document === 'undefined' || document.hidden) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ping' }));
    } else if (
      !this.ws ||
      (this.ws.readyState !== WebSocket.CONNECTING && this.ws.readyState !== WebSocket.OPEN)
    ) {
      if (this.reconnectTimer !== null) {
        window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.connect();
    }
  };

  public getSnapshot(): PresenceSnapshot {
    return this.snapshot;
  }

  public getSelfClientId(): string | null {
    return this.selfClientId;
  }

  public setAuthToken(token: string | null): void {
    this.authToken = token && token.trim() ? token.trim() : null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'auth:identify',
          authToken: this.authToken || undefined,
        })
      );
    }
  }

  public subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    listener({ type: 'presence', snapshot: this.snapshot });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(ev: DragWsEvent): void {
    for (const l of this.listeners) {
      l(ev);
    }
  }

  public connect(): void {
    if (this.disposed || typeof window === 'undefined') return;
    if (!this.visibilityBound && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      this.visibilityBound = true;
    }
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    // Initial REST snapshot fallback while WebSocket upgrades
    fetch('/api/presence')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || this.disposed) return;
        this.snapshot = {
          activePlayers: Math.max(1, Number(data.activePlayers) || 1),
          waitingInQueue: Math.max(0, Number(data.waitingInQueue) || 0),
          activeMatches: Math.max(0, Number(data.activeMatches) || 0),
          connected: this.snapshot.connected,
        };
        this.emit({ type: 'presence', snapshot: this.snapshot });
      })
      .catch(() => {});

    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed) {
          ws.close();
          return;
        }
        this.reconnectAttempts = 0;
        if (this.reconnectTimer !== null) {
          window.clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        this.snapshot = { ...this.snapshot, connected: true };
        this.emit({ type: 'presence', snapshot: this.snapshot });
        if (this.authToken) {
          ws.send(JSON.stringify({ type: 'auth:identify', authToken: this.authToken }));
        }
        if (this.activeRoomId && this.activeResumeToken) {
          ws.send(
            JSON.stringify({
              type: 'mp:room:resume',
              roomId: this.activeRoomId,
              resumeToken: this.activeResumeToken,
              authToken: this.authToken || undefined,
            })
          );
        }
        if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 5000);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (!data || typeof data !== 'object') return;
          const type = String(data.type || '');

          if (type === 'welcome' || type === 'presence:update' || type === 'pong') {
            if (type === 'welcome' && typeof data.clientId === 'string' && data.clientId) {
              this.selfClientId = data.clientId;
            }
            this.snapshot = {
              activePlayers: Math.max(1, Number(data.activePlayers) || 1),
              waitingInQueue: Math.max(0, Number(data.waitingInQueue) || 0),
              activeMatches: Math.max(0, Number(data.activeMatches) || 0),
              connected: true,
            };
            this.emit({ type: 'presence', snapshot: this.snapshot });
            return;
          }

          if (type === 'ds:queue:waiting') {
            this.snapshot = {
              ...this.snapshot,
              activePlayers: Math.max(1, Number(data.activePlayers) || this.snapshot.activePlayers),
              waitingInQueue: Math.max(0, Number(data.waitingInQueue) || 0),
            };
            this.emit({ type: 'queue:waiting', snapshot: this.snapshot });
            return;
          }

          if (type === 'ds:match:found') {
            this.clearOfflineBotTimer();
            this.emit({
              type: 'match:found',
              payload: {
                matchId: String(data.matchId || ''),
                opponentType: data.opponentType === 'player' ? 'player' : 'bot',
                role: data.role === 'p2' ? 'p2' : 'p1',
                countdownMs: Number(data.countdownMs) || 3200,
                opponent: data.opponent as DragRivalProfile,
              },
            });
            return;
          }

          if (type === 'ds:opponent:state') {
            this.emit({
              type: 'opponent:state',
              matchId: String(data.matchId || ''),
              distanceMeters: Number(data.distanceMeters) || 0,
              speedMps: Number(data.speedMps) || 0,
              crankAngle: Number(data.crankAngle) || 0,
              sprintAmount: Number(data.sprintAmount) || 0,
            });
            return;
          }

          if (type === 'ds:match:restart') {
            this.emit({
              type: 'match:restart',
              matchId: String(data.matchId || ''),
              offender: data.offender === 'opponent' ? 'opponent' : 'self',
              falseStarts: Number(data.falseStarts) || 1,
              countdownMs: Number(data.countdownMs) || 3200,
            });
            return;
          }

          if (type === 'ds:match:dq') {
            this.emit({
              type: 'match:dq',
              matchId: String(data.matchId || ''),
              offender: data.offender === 'opponent' ? 'opponent' : 'self',
              falseStarts: Number(data.falseStarts) || 3,
            });
            return;
          }

          if (type === 'ds:opponent:finish') {
            this.emit({
              type: 'opponent:finish',
              matchId: String(data.matchId || ''),
              timeSec: Number(data.timeSec) || 0,
            });
            return;
          }

          if (type === 'ds:opponent:left') {
            this.emit({
              type: 'opponent:left',
              matchId: String(data.matchId || ''),
            });
            return;
          }

          if (type === 'dev:game_updated') {
            this.activeRoomId = null;
            this.activeResumeToken = null;
            this.emit({
              type: 'dev:game_updated',
              minLoadingMs: Math.max(
                DEV_UPDATE_LOADING_MIN_MS,
                Number(data.minLoadingMs) || DEV_UPDATE_LOADING_MIN_MS
              ),
              changedCount: Number(data.changedCount) || 0,
              accountsImported: Boolean(data.accountsImported),
              devOnly: Boolean(data.devOnly),
              publicState: data.publicState as DevPublicState | undefined,
            });
            return;
          }

          if (type === 'dev:version_published') {
            this.emit({
              type: 'dev:version_published',
              release: data.release as DevVersionRelease | undefined,
              publicState: data.publicState as DevPublicState | undefined,
            });
            return;
          }

          if (type === 'dev:public_state') {
            this.emit({
              type: 'dev:public_state',
              publicState: data.publicState as DevPublicState | undefined,
            });
            return;
          }

          if (type === 'dev:maintenance_state' && data.state && typeof data.state === 'object') {
            this.emit({
              type: 'dev:maintenance_state',
              state: data.state as MaintenanceHoldState,
            });
            return;
          }

          if (type === 'account:kicked') {
            this.emit({
              type: 'account:kicked',
              reason: typeof data.reason === 'string' && data.reason ? data.reason : 'Kicked by admin.',
            });
            return;
          }

          if (type === 'account:banned') {
            this.emit({
              type: 'account:banned',
              reason: typeof data.reason === 'string' && data.reason ? data.reason : 'Account banned.',
            });
            return;
          }

          if (type === 'account:updated' && data.account && typeof data.account === 'object') {
            this.emit({
              type: 'account:updated',
              account: data.account as PlayerAccountPublic,
            });
            return;
          }

          if (type === 'mp:rooms:list' && Array.isArray(data.rooms)) {
            this.emit({
              type: 'mp:rooms',
              rooms: data.rooms as MultiplayerRoomSummary[],
            });
            return;
          }

          if (type === 'mp:room:joined' && data.detail && typeof data.detail === 'object') {
            if (typeof data.selfClientId === 'string' && data.selfClientId) {
              this.selfClientId = data.selfClientId;
            }
            const detail = data.detail as MultiplayerRoomDetail;
            this.activeRoomId = detail.summary?.id || null;
            if (typeof data.resumeToken === 'string' && data.resumeToken) {
              this.activeResumeToken = data.resumeToken;
            }
            this.emit({
              type: 'mp:room:joined',
              selfClientId: String(data.selfClientId || this.selfClientId || ''),
              resumed: Boolean(data.resumed),
              detail,
            });
            return;
          }

          if (type === 'mp:room:left') {
            this.activeRoomId = null;
            this.activeResumeToken = null;
            this.emit({
              type: 'mp:room:left',
              roomId: String(data.roomId || ''),
            });
            return;
          }

          if (type === 'mp:room:summary' && data.summary && typeof data.summary === 'object') {
            this.emit({
              type: 'mp:room:summary',
              summary: data.summary as MultiplayerRoomSummary,
            });
            return;
          }

          if (type === 'mp:player:joined' && data.player && typeof data.player === 'object') {
            this.emit({
              type: 'mp:player:joined',
              roomId: String(data.roomId || ''),
              player: data.player as MultiplayerPlayerState,
            });
            return;
          }

          if (
            type === 'mp:player:migrated' &&
            typeof data.oldClientId === 'string' &&
            data.player &&
            typeof data.player === 'object'
          ) {
            this.emit({
              type: 'mp:player:migrated',
              roomId: String(data.roomId || ''),
              oldClientId: data.oldClientId,
              player: data.player as MultiplayerPlayerState,
            });
            return;
          }

          if (type === 'mp:player:left') {
            this.emit({
              type: 'mp:player:left',
              roomId: String(data.roomId || ''),
              clientId: String(data.clientId || ''),
            });
            return;
          }

          if (type === 'mp:player:state' && data.player && typeof data.player === 'object') {
            this.emit({
              type: 'mp:player:state',
              roomId: String(data.roomId || ''),
              player: data.player as MultiplayerPlayerState,
            });
            return;
          }

          if (type === 'mp:chat:message' && data.message && typeof data.message === 'object') {
            this.emit({
              type: 'mp:chat:message',
              message: data.message as MultiplayerChatMessage,
            });
            return;
          }

          if (type === 'mp:room:error') {
            this.emit({
              type: 'mp:error',
              code: String(data.code || 'ERROR'),
              message:
                typeof data.message === 'string' && data.message
                  ? data.message
                  : 'Multiplayer action failed.',
            });
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (this.pingTimer !== null) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.ws = null;
        this.snapshot = { ...this.snapshot, connected: false };
        this.emit({ type: 'presence', snapshot: this.snapshot });
        if (!this.disposed) {
          const delayMs = Math.min(2500, Math.round(600 * Math.pow(1.6, this.reconnectAttempts)));
          this.reconnectAttempts = Math.min(6, this.reconnectAttempts + 1);
          this.reconnectTimer = window.setTimeout(() => this.connect(), delayMs);
        }
      };
    } catch {
      this.snapshot = { ...this.snapshot, connected: false };
    }
  }

  private clearOfflineBotTimer(): void {
    if (this.offlineBotTimer !== null) {
      window.clearTimeout(this.offlineBotTimer);
      this.offlineBotTimer = null;
    }
  }

  public joinDragSprintQueue(
    profile: DragRivalProfile,
    immediateBot = false,
    authToken: string | null = null
  ): void {
    this.clearOfflineBotTimer();
    this.connect();

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'ds:queue:join',
          profile,
          immediateBot,
          authToken: authToken || undefined,
        })
      );
      return;
    }

    // Resilient fallback if WebSocket connection is unavailable (still attempts connect first, then bot fallback)
    this.emit({ type: 'queue:waiting', snapshot: this.snapshot });
    this.offlineBotTimer = window.setTimeout(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'ds:queue:join',
            profile,
            immediateBot,
            authToken: authToken || undefined,
          })
        );
        return;
      }
      const bot = FALLBACK_BOTS[Math.floor(Math.random() * FALLBACK_BOTS.length)];
      this.emit({
        type: 'match:found',
        payload: {
          matchId: `local-bot-${Date.now()}`,
          opponentType: 'bot',
          role: 'p1',
          countdownMs: 3200,
          opponent: bot,
        },
      });
    }, immediateBot ? 50 : 1800);
  }

  public forceBotMatch(): void {
    this.clearOfflineBotTimer();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ds:queue:force_bot' }));
    } else {
      const bot = FALLBACK_BOTS[Math.floor(Math.random() * FALLBACK_BOTS.length)];
      this.emit({
        type: 'match:found',
        payload: {
          matchId: `local-bot-${Date.now()}`,
          opponentType: 'bot',
          role: 'p1',
          countdownMs: 3200,
          opponent: bot,
        },
      });
    }
  }

  public leaveDragSprintQueue(): void {
    this.clearOfflineBotTimer();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ds:queue:leave' }));
    }
  }

  public sendDragSprintState(payload: {
    distanceMeters: number;
    speedMps: number;
    crankAngle: number;
    sprintAmount: number;
  }): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'ds:state',
          ...payload,
        })
      );
    }
  }

  public sendDragSprintFalseStart(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ds:false_start' }));
    }
  }

  public sendDragSprintFinish(timeSec: number): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ds:finish', timeSec }));
    }
  }

  private sendWhenOpen(payload: Record<string, unknown>, timeoutMs = 4000): Promise<boolean> {
    this.connect();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const start = Date.now();
      const timer = window.setInterval(() => {
        if (this.disposed) {
          window.clearInterval(timer);
          resolve(false);
          return;
        }
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          window.clearInterval(timer);
          this.ws.send(JSON.stringify(payload));
          resolve(true);
          return;
        }
        if (Date.now() - start >= timeoutMs) {
          window.clearInterval(timer);
          resolve(false);
        }
      }, 60);
    });
  }

  public async requestRoomsList(): Promise<MultiplayerRoomSummary[]> {
    this.connect();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'mp:rooms:list' }));
    }
    try {
      const res = await fetch('/api/multiplayer/rooms');
      if (res.ok) {
        const data = (await res.json()) as { rooms?: MultiplayerRoomSummary[] };
        if (Array.isArray(data.rooms)) {
          this.emit({ type: 'mp:rooms', rooms: data.rooms });
          return data.rooms;
        }
      }
    } catch {
      // fallback to socket updates
    }
    return [];
  }

  public async createMultiplayerRoom(params: {
    name: string;
    minPlayers: number;
    maxPlayers: number;
    isPrivate: boolean;
    password?: string;
    playerName: string;
    appearance: MultiplayerBikeAppearance;
  }): Promise<boolean> {
    this.activeRoomId = null;
    this.activeResumeToken = null;
    const ok = await this.sendWhenOpen({
      type: 'mp:room:create',
      name: params.name,
      minPlayers: params.minPlayers,
      maxPlayers: params.maxPlayers,
      isPrivate: params.isPrivate,
      password: params.password,
      playerName: params.playerName,
      appearance: params.appearance,
      authToken: this.authToken || undefined,
    });
    if (!ok) {
      this.emit({
        type: 'mp:error',
        code: 'CONNECTION_ERROR',
        message: 'Could not reach multiplayer server. Please try again.',
      });
    }
    return ok;
  }

  public async joinMultiplayerRoom(params: {
    roomId: string;
    password?: string;
    playerName: string;
    appearance: MultiplayerBikeAppearance;
  }): Promise<boolean> {
    this.activeRoomId = null;
    this.activeResumeToken = null;
    const ok = await this.sendWhenOpen({
      type: 'mp:room:join',
      roomId: params.roomId,
      password: params.password,
      playerName: params.playerName,
      appearance: params.appearance,
      authToken: this.authToken || undefined,
    });
    if (!ok) {
      this.emit({
        type: 'mp:error',
        code: 'CONNECTION_ERROR',
        message: 'Could not reach multiplayer server. Please try again.',
      });
    }
    return ok;
  }

  public async quickJoinMultiplayerRoom(params: {
    playerName: string;
    appearance: MultiplayerBikeAppearance;
  }): Promise<boolean> {
    this.activeRoomId = null;
    this.activeResumeToken = null;
    const ok = await this.sendWhenOpen({
      type: 'mp:room:quick_join',
      playerName: params.playerName,
      appearance: params.appearance,
      authToken: this.authToken || undefined,
    });
    if (!ok) {
      this.emit({
        type: 'mp:error',
        code: 'CONNECTION_ERROR',
        message: 'Could not reach multiplayer server. Please try again.',
      });
    }
    return ok;
  }

  public leaveMultiplayerRoom(): void {
    this.activeRoomId = null;
    this.activeResumeToken = null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'mp:room:leave' }));
    }
  }

  public sendMultiplayerState(
    state: MultiplayerPlayerTransform,
    appearance?: MultiplayerBikeAppearance
  ): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'mp:state',
          state,
          ...(appearance ? { appearance } : {}),
        })
      );
    }
  }

  public sendMultiplayerChat(text: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'mp:chat',
          text,
        })
      );
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.activeRoomId = null;
    this.activeResumeToken = null;
    if (this.visibilityBound && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      this.visibilityBound = false;
    }
    this.clearOfflineBotTimer();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.listeners.clear();
  }
}
