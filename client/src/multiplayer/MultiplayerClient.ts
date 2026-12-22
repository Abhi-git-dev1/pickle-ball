import { Client, Room } from 'colyseus.js';
import {
  FaultReason,
  GameEvent,
  MatchSnapshot,
  PlayerInput,
  PlayerSide,
  ShotType,
} from '@shared/types';
import { createMatchSnapshot } from '@shared/rules';

const DEFAULT_SERVER_URL =
  import.meta.env.VITE_SERVER_URL ||
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'ws://localhost:2567'
    : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`);

const DEFAULT_HTTP_URL = DEFAULT_SERVER_URL.replace(/^ws/, 'http');

export interface MultiplayerCallbacks {
  onSideAssigned?: (side: PlayerSide, roomCode: string, roomId: string) => void;
  onStateUpdate?: (snapshot: MatchSnapshot) => void;
  onGameEvent?: (event: GameEvent) => void;
  onMatchStart?: () => void;
  onDisconnected?: (reason: string) => void;
  onPing?: (rttMs: number) => void;
}

export class MultiplayerClient {
  private client: Client;
  private room: Room | null = null;
  private callbacks: MultiplayerCallbacks = {};
  private pingInterval: number | null = null;
  private lastPingSent = 0;
  private matchStartedNotified = false;
  public localSide: PlayerSide = 0;
  public roomCode = '';
  public roomId = '';

  constructor(callbacks: MultiplayerCallbacks = {}) {
    this.client = new Client(DEFAULT_SERVER_URL);
    this.callbacks = callbacks;
  }

  setCallbacks(callbacks: MultiplayerCallbacks): void {
    this.callbacks = callbacks;
  }

  get isConnected(): boolean {
    return this.room !== null;
  }

  async quickMatch(playerName: string, colorIndex: number): Promise<void> {
    await this.leave();
    const room = await this.client.joinOrCreate('pickleball', {
      playerName,
      colorIndex,
      isPrivate: false,
    });
    this.attachRoom(room);
  }

  async createPrivateRoom(playerName: string, colorIndex: number): Promise<string> {
    await this.leave();
    const room = await this.client.create('pickleball', {
      playerName,
      colorIndex,
      isPrivate: true,
    });
    this.attachRoom(room);
    return this.roomCode || (room.state as { roomCode?: string })?.roomCode || '';
  }

  async joinByCode(code: string, playerName: string, colorIndex: number): Promise<void> {
    await this.leave();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) throw new Error('Enter a valid room code.');

    const res = await fetch(`${DEFAULT_HTTP_URL}/api/rooms/resolve/${encodeURIComponent(cleanCode)}`);
    const data = (await res.json()) as { ok: boolean; roomId?: string; error?: string };
    if (!res.ok || !data.ok || !data.roomId) {
      throw new Error(data.error || 'Room code not found.');
    }

    const room = await this.client.joinById(data.roomId, {
      playerName,
      colorIndex,
      isPrivate: true,
    });
    this.attachRoom(room);
  }

  sendInput(input: PlayerInput): void {
    if (!this.room) return;
    try {
      this.room.send('input', input);
    } catch {
      // Ignore send on closing socket
    }
  }

  requestRematch(): void {
    if (!this.room) return;
    try {
      this.room.send('rematch');
    } catch {
      // Ignore
    }
  }

  async leave(): Promise<void> {
    if (this.pingInterval !== null) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    if (this.room) {
      const r = this.room;
      this.room = null;
      try {
        await r.leave(true);
      } catch {
        // Ignore leave errors
      }
    }
    this.roomCode = '';
    this.roomId = '';
  }

  private attachRoom(room: Room): void {
    this.room = room;
    this.roomId = room.roomId;
    this.matchStartedNotified = false;

    // Save reconnection token briefly for tab recovery
    try {
      sessionStorage.setItem('pb_reconnect_token', room.reconnectionToken);
    } catch {
      // Ignore storage restrictions
    }

    room.onMessage('assign_side', (msg: { side: PlayerSide; roomCode: string; roomId: string }) => {
      this.localSide = msg.side;
      this.roomCode = msg.roomCode;
      this.roomId = msg.roomId;
      this.callbacks.onSideAssigned?.(msg.side, msg.roomCode, msg.roomId);
    });

    room.onMessage('match_start', () => {
      if (!this.matchStartedNotified) {
        this.matchStartedNotified = true;
        this.callbacks.onMatchStart?.();
      }
    });

    room.onMessage('game_event', (event: GameEvent) => {
      this.callbacks.onGameEvent?.(event);
    });

    room.onMessage('pong', () => {
      const rtt = Math.max(1, Math.round(performance.now() - this.lastPingSent));
      this.callbacks.onPing?.(rtt);
    });

    room.onStateChange((raw: unknown) => {
      const snap = this.convertStateToSnapshot(raw as Record<string, any>);
      if (snap.callout && !this.roomCode && (raw as any)?.roomCode) {
        this.roomCode = (raw as any).roomCode;
      }
      // Guarantee both host and joiner enter match even if match_start arrived before attachRoom
      if (
        !this.matchStartedNotified &&
        snap.phase !== 'waiting' &&
        snap.phase !== 'finished'
      ) {
        this.matchStartedNotified = true;
        this.callbacks.onMatchStart?.();
      }
      if (snap.phase === 'waiting') {
        this.matchStartedNotified = false;
      }
      this.callbacks.onStateUpdate?.(snap);
    });

    room.onLeave((code: number) => {
      if (this.room === room) {
        this.room = null;
        if (this.pingInterval !== null) {
          clearInterval(this.pingInterval);
          this.pingInterval = null;
        }
        if (code !== 1000) {
          this.callbacks.onDisconnected?.('Connection lost.');
        }
      }
    });

    this.pingInterval = window.setInterval(() => {
      if (this.room) {
        this.lastPingSent = performance.now();
        try {
          this.room.send('ping', Date.now());
        } catch {
          // Ignore
        }
      }
    }, 2500);
  }

  private convertStateToSnapshot(raw: Record<string, any>): MatchSnapshot {
    const fallback = createMatchSnapshot('PLAYER 1', 'PLAYER 2');
    if (!raw || !raw.players || raw.players.length < 2 || !raw.ball) {
      return fallback;
    }

    const mapPlayer = (p: any, side: PlayerSide) => ({
      id: p.id || `p${side}`,
      name: p.name || `PLAYER ${side + 1}`,
      side,
      x: Number(p.x ?? 0),
      z: Number(p.z ?? (side === 0 ? 5 : -5)),
      vx: Number(p.vx ?? 0),
      vz: Number(p.vz ?? 0),
      facingX: Number(p.facingX ?? 0),
      facingZ: Number(p.facingZ ?? (side === 0 ? -1 : 1)),
      dashTimer: Number(p.dashTimer ?? 0),
      dashCooldown: Number(p.dashCooldown ?? 0),
      swingTimer: Number(p.swingTimer ?? 0),
      swingCooldown: Number(p.swingCooldown ?? 0),
      lastShotType: (p.lastShotType || 'normal') as ShotType,
      score: Number(p.score ?? 0),
      colorIndex: Number(p.colorIndex ?? side),
      connected: p.connected !== false,
      rematchReady: Boolean(p.rematchReady),
      stats: {
        winners: Number(p.winners ?? 0),
        smashes: Number(p.smashes ?? 0),
        aces: Number(p.aces ?? 0),
        longestRally: Number(raw.longestRally ?? 0),
        shotsHit: Number(p.shotsHit ?? 0),
      },
    });

    if (raw.roomCode) {
      this.roomCode = raw.roomCode;
    }

    return {
      phase: raw.phase || 'waiting',
      phaseTimer: Number(raw.phaseTimer ?? 0),
      server: (raw.server === 1 ? 1 : 0) as PlayerSide,
      serveSide: raw.serveSide === 'left' ? 'left' : 'right',
      rallyCount: Number(raw.rallyCount ?? 0),
      longestRally: Number(raw.longestRally ?? 0),
      winner: (raw.winner === 0 || raw.winner === 1 ? raw.winner : -1) as PlayerSide | -1,
      lastScorer: (raw.lastScorer === 0 || raw.lastScorer === 1 ? raw.lastScorer : -1) as
        | PlayerSide
        | -1,
      lastReason: (raw.lastReason || '') as FaultReason | '',
      callout: raw.callout || '',
      players: [mapPlayer(raw.players[0], 0), mapPlayer(raw.players[1], 1)],
      ball: {
        x: Number(raw.ball.x ?? 0),
        y: Number(raw.ball.y ?? 1.1),
        z: Number(raw.ball.z ?? 0),
        vx: Number(raw.ball.vx ?? 0),
        vy: Number(raw.ball.vy ?? 0),
        vz: Number(raw.ball.vz ?? 0),
        spin: Number(raw.ball.spin ?? 0),
        lastHitter: (raw.ball.lastHitter === 0 || raw.ball.lastHitter === 1
          ? raw.ball.lastHitter
          : -1) as PlayerSide | -1,
        lastShotType: (raw.ball.lastShotType || 'serve') as ShotType,
        bouncesOnSide: [0, 0],
        totalBouncesThisShot: 0,
        shotNumberInRally: Number(raw.rallyCount ?? 0),
        inPlay: Boolean(raw.ball.inPlay),
        hitNetThisShot: false,
        targetX: Number(raw.ball.targetX ?? 0),
        targetZ: Number(raw.ball.targetZ ?? 0),
      },
      practiceMode: false,
    };
  }
}
