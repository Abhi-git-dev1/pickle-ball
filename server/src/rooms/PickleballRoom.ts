import { Client, Room } from 'colyseus';
import { MATCH, PHYSICS } from '../../../shared/constants';
import { createMatchSnapshot, positionForServe } from '../../../shared/rules';
import { stepMatchSimulation } from '../../../shared/simulation';
import { GameEvent, MatchSnapshot, PlayerInput, PlayerSide, ShotType } from '../../../shared/types';
import { generateRoomCode, releaseRoomCode } from '../matchmaking/codes';
import { saveMatchRecord } from '../models/Match';
import { PickleballRoomState, PlayerSchema } from './RoomState';

interface JoinOptions {
  playerName?: string;
  colorIndex?: number;
  isPrivate?: boolean;
  roomCode?: string;
}

const ALLOWED_SHOTS: Set<string> = new Set(['normal', 'power', 'lob', 'drop', 'smash', 'serve']);

function sanitizeName(name: unknown, fallback: string): string {
  if (typeof name !== 'string') return fallback;
  const cleaned = name.trim().toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 14);
  return cleaned || fallback;
}

function defaultInput(): PlayerInput {
  return { moveX: 0, moveZ: 0, dash: false, shot: null };
}

export class PickleballRoom extends Room<PickleballRoomState> {
  maxClients = 2;

  private sessionToSide = new Map<string, PlayerSide>();
  private latestInputs: [PlayerInput, PlayerInput] = [defaultInput(), defaultInput()];
  private pendingShots: [ShotType | null, ShotType | null] = [null, null];
  private pendingDashes: [boolean, boolean] = [false, false];
  private lastInputSeqs: [number, number] = [0, 0];
  private serverTick = 0;
  private snap: MatchSnapshot = createMatchSnapshot('PLAYER 1', 'PLAYER 2');
  private roomCode = '';
  private isPrivate = false;
  private matchStartMs = 0;
  private resultSaved = false;
  private serveIdleTimer = 0;

  onCreate(options: JoinOptions) {
    this.isPrivate = Boolean(options.isPrivate);
    this.roomCode = generateRoomCode(this.roomId);

    const state = new PickleballRoomState();
    state.roomCode = this.roomCode;
    state.isPrivate = this.isPrivate;
    state.players.push(new PlayerSchema(), new PlayerSchema());
    state.players[0].side = 0;
    state.players[1].side = 1;
    this.setState(state);

    this.setMetadata({
      roomCode: this.roomCode,
      isPrivate: this.isPrivate,
    });

    this.snap.phase = 'waiting';
    this.snap.callout = 'WAITING FOR OPPONENT';
    this.syncSnapshotToState();

    // Lower network patch latency to 30Hz (33ms) while keeping authoritative 60Hz physics
    this.setPatchRate(1000 / 30);

    // Authoritative 60Hz fixed simulation loop
    this.setSimulationInterval((deltaMs) => {
      const dt = Math.min(0.05, deltaMs / 1000);
      this.tick(dt);
    }, 1000 / 60);

    // Handle player inputs (rate-safe & server-validated)
    this.onMessage('input', (client, msg: Partial<PlayerInput>) => {
      const side = this.sessionToSide.get(client.sessionId);
      if (side === undefined || !msg) return;

      // Drop stale out-of-order input packets while still allowing shots/dashes
      if (typeof msg.seq === 'number' && Number.isFinite(msg.seq)) {
        const seq = Math.floor(msg.seq);
        if (seq > this.lastInputSeqs[side]) {
          this.lastInputSeqs[side] = seq;
        } else if (!msg.shot && !msg.dash) {
          return;
        }
      }

      const moveX = Number.isFinite(msg.moveX) ? Math.max(-1, Math.min(1, msg.moveX!)) : 0;
      const moveZ = Number.isFinite(msg.moveZ) ? Math.max(-1, Math.min(1, msg.moveZ!)) : 0;
      const aimX =
        msg.aimX !== undefined && Number.isFinite(msg.aimX)
          ? Math.max(-1, Math.min(1, msg.aimX))
          : undefined;
      const aimZ =
        msg.aimZ !== undefined && Number.isFinite(msg.aimZ)
          ? Math.max(-1, Math.min(1, msg.aimZ))
          : undefined;

      this.latestInputs[side] = {
        moveX,
        moveZ,
        dash: false,
        shot: null,
        aimX,
        aimZ,
      };

      if (msg.dash) this.pendingDashes[side] = true;
      if (typeof msg.shot === 'string' && ALLOWED_SHOTS.has(msg.shot)) {
        this.pendingShots[side] = msg.shot as ShotType;
      }
    });

    this.onMessage('rematch', (client) => {
      const side = this.sessionToSide.get(client.sessionId);
      if (side === undefined || this.snap.phase !== 'finished') return;
      this.snap.players[side].rematchReady = true;
      this.syncSnapshotToState();

      if (
        this.snap.players[0].rematchReady &&
        this.snap.players[1].rematchReady &&
        this.snap.players[0].connected &&
        this.snap.players[1].connected
      ) {
        this.startNewMatch();
      }
    });

    this.onMessage('ping', (client, ts: number) => {
      client.send('pong', ts);
    });

    console.log(`[Room ${this.roomCode}] Created (private=${this.isPrivate}, id=${this.roomId})`);
  }

  onJoin(client: Client, options: JoinOptions) {
    // Determine free side
    let side: PlayerSide = 0;
    const occupiedSides = new Set(this.sessionToSide.values());
    if (occupiedSides.has(0)) side = 1;

    const fallbackName = side === 0 ? 'PLAYER 1' : 'PLAYER 2';
    const name = sanitizeName(options.playerName, fallbackName);
    const colorIndex =
      typeof options.colorIndex === 'number' && options.colorIndex >= 0 && options.colorIndex <= 3
        ? Math.floor(options.colorIndex)
        : side;

    this.sessionToSide.set(client.sessionId, side);
    this.snap.players[side].id = client.sessionId;
    this.snap.players[side].name = name;
    this.snap.players[side].colorIndex =
      side === 1 && colorIndex === this.snap.players[0].colorIndex ? (colorIndex + 1) % 4 : colorIndex;
    this.snap.players[side].connected = true;

    client.send('assign_side', {
      side,
      roomCode: this.roomCode,
      roomId: this.roomId,
    });

    console.log(`[Room ${this.roomCode}] ${name} joined as side ${side} (${this.clients.length}/2)`);

    if (this.clients.length === 2) {
      this.lock();
      this.startNewMatch();
    } else {
      this.syncSnapshotToState();
    }
  }

  async onLeave(client: Client, consented: boolean) {
    const side = this.sessionToSide.get(client.sessionId);
    if (side === undefined) return;

    this.snap.players[side].connected = false;
    this.syncSnapshotToState();

    if (consented) {
      this.handlePermanentLeave(client.sessionId, side);
      return;
    }

    // Broadcast disconnect notice and allow graceful reconnection
    this.broadcast('game_event', {
      type: 'countdown',
      callout: `${this.snap.players[side].name} DISCONNECTED...`,
      timestamp: Date.now(),
    } satisfies GameEvent);

    try {
      await this.allowReconnection(client, MATCH.DISCONNECT_RECONNECT_SECONDS);
      this.snap.players[side].connected = true;
      this.syncSnapshotToState();
      client.send('assign_side', {
        side,
        roomCode: this.roomCode,
        roomId: this.roomId,
      });
    } catch {
      this.handlePermanentLeave(client.sessionId, side);
    }
  }

  onDispose() {
    releaseRoomCode(this.roomCode);
    console.log(`[Room ${this.roomCode}] Disposed`);
  }

  private handlePermanentLeave(sessionId: string, side: PlayerSide) {
    this.sessionToSide.delete(sessionId);
    const otherSide: PlayerSide = side === 0 ? 1 : 0;

    if (this.snap.phase !== 'waiting' && this.snap.phase !== 'finished') {
      this.snap.winner = otherSide;
      this.snap.phase = 'finished';
      this.snap.callout = 'OPPONENT LEFT';
      this.broadcast('game_event', {
        type: 'match_end',
        side: otherSide,
        callout: `${this.snap.players[otherSide].name} WINS (FORFEIT)`,
        timestamp: Date.now(),
      } satisfies GameEvent);
      this.persistIfNeeded();
    }
    this.syncSnapshotToState();
  }

  private startNewMatch() {
    const p0 = this.snap.players[0];
    const p1 = this.snap.players[1];
    this.snap = createMatchSnapshot(p0.name, p1.name, false, p0.colorIndex, p1.colorIndex);
    this.snap.players[0].id = p0.id;
    this.snap.players[1].id = p1.id;
    this.snap.players[0].connected = p0.connected;
    this.snap.players[1].connected = p1.connected;
    this.snap.phase = 'countdown';
    this.snap.phaseTimer = MATCH.READY_COUNTDOWN;
    this.snap.callout = 'GET READY!';
    this.latestInputs = [defaultInput(), defaultInput()];
    this.pendingShots = [null, null];
    this.pendingDashes = [false, false];
    this.lastInputSeqs = [0, 0];
    this.serverTick = 0;
    this.matchStartMs = Date.now();
    this.resultSaved = false;
    this.serveIdleTimer = 0;

    positionForServe(this.snap);
    this.syncSnapshotToState();

    this.broadcast('match_start', {
      roomCode: this.roomCode,
      p0Name: p0.name,
      p1Name: p1.name,
    });
  }

  private tick(dt: number) {
    if (this.snap.phase === 'waiting' || this.snap.phase === 'finished') {
      return;
    }

    // Consume buffered one-shot inputs
    const in0: PlayerInput = {
      ...this.latestInputs[0],
      dash: this.pendingDashes[0],
      shot: this.pendingShots[0],
    };
    const in1: PlayerInput = {
      ...this.latestInputs[1],
      dash: this.pendingDashes[1],
      shot: this.pendingShots[1],
    };
    this.pendingDashes = [false, false];
    this.pendingShots = [null, null];

    // Auto-serve guard if server sits idle too long in online match
    if (this.snap.phase === 'serving') {
      this.serveIdleTimer += dt;
      if (this.serveIdleTimer >= 6.5) {
        if (this.snap.server === 0) in0.shot = 'serve';
        else in1.shot = 'serve';
        this.serveIdleTimer = 0;
      }
    } else {
      this.serveIdleTimer = 0;
    }

    const events = stepMatchSimulation(this.snap, [in0, in1], Math.min(dt, PHYSICS.FIXED_DT * 2));
    for (const ev of events) {
      this.broadcast('game_event', ev);
      if (ev.type === 'match_end') {
        this.persistIfNeeded();
      }
    }

    this.syncSnapshotToState();
  }

  private persistIfNeeded() {
    if (this.resultSaved || this.snap.winner === -1) return;
    this.resultSaved = true;
    const durationSeconds = Math.max(1, Math.round((Date.now() - this.matchStartMs) / 1000));
    void saveMatchRecord({
      roomId: this.roomId,
      roomCode: this.roomCode,
      isPrivate: this.isPrivate,
      player0Name: this.snap.players[0].name,
      player1Name: this.snap.players[1].name,
      score0: this.snap.players[0].score,
      score1: this.snap.players[1].score,
      winnerSide: this.snap.winner,
      longestRally: this.snap.longestRally,
      durationSeconds,
    });
  }

  private syncSnapshotToState() {
    const s = this.state;
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const r3 = (n: number) => Math.round(n * 1000) / 1000;

    this.serverTick = (this.serverTick + 1) & 0x7fffffff;

    // Only mutate schema fields when values actually change to minimize dirty patches
    if (s.phase !== this.snap.phase) s.phase = this.snap.phase;
    const phaseTimerQ = this.snap.phase === 'countdown' ? Math.ceil(this.snap.phaseTimer) : r2(this.snap.phaseTimer);
    if (s.phaseTimer !== phaseTimerQ) s.phaseTimer = phaseTimerQ;
    if (s.server !== this.snap.server) s.server = this.snap.server;
    if (s.serveSide !== this.snap.serveSide) s.serveSide = this.snap.serveSide;
    if (s.rallyCount !== this.snap.rallyCount) s.rallyCount = this.snap.rallyCount;
    if (s.longestRally !== this.snap.longestRally) s.longestRally = this.snap.longestRally;
    if (s.winner !== this.snap.winner) s.winner = this.snap.winner;
    if (s.lastScorer !== this.snap.lastScorer) s.lastScorer = this.snap.lastScorer;
    if (s.lastReason !== this.snap.lastReason) s.lastReason = this.snap.lastReason;
    if (s.callout !== this.snap.callout) s.callout = this.snap.callout;
    s.serverTick = this.serverTick;

    for (let i = 0; i < 2; i++) {
      const sp = this.snap.players[i];
      const tp = s.players[i];
      if (tp.id !== sp.id) tp.id = sp.id;
      if (tp.name !== sp.name) tp.name = sp.name;
      if (tp.side !== sp.side) tp.side = sp.side;
      const px = r3(sp.x);
      const pz = r3(sp.z);
      const pvx = r2(sp.vx);
      const pvz = r2(sp.vz);
      const fx = r2(sp.facingX);
      const fz = r2(sp.facingZ);
      if (tp.x !== px) tp.x = px;
      if (tp.z !== pz) tp.z = pz;
      if (tp.vx !== pvx) tp.vx = pvx;
      if (tp.vz !== pvz) tp.vz = pvz;
      if (tp.facingX !== fx) tp.facingX = fx;
      if (tp.facingZ !== fz) tp.facingZ = fz;
      const dt = r2(sp.dashTimer);
      const dc = r2(sp.dashCooldown);
      const st = r2(sp.swingTimer);
      const sc = r2(sp.swingCooldown);
      if (tp.dashTimer !== dt) tp.dashTimer = dt;
      if (tp.dashCooldown !== dc) tp.dashCooldown = dc;
      if (tp.swingTimer !== st) tp.swingTimer = st;
      if (tp.swingCooldown !== sc) tp.swingCooldown = sc;
      if (tp.lastShotType !== sp.lastShotType) tp.lastShotType = sp.lastShotType;
      if (tp.lastInputSeq !== this.lastInputSeqs[i]) tp.lastInputSeq = this.lastInputSeqs[i];
      if (tp.score !== sp.score) tp.score = sp.score;
      if (tp.colorIndex !== sp.colorIndex) tp.colorIndex = sp.colorIndex;
      if (tp.connected !== sp.connected) tp.connected = sp.connected;
      if (tp.rematchReady !== sp.rematchReady) tp.rematchReady = sp.rematchReady;
      if (tp.winners !== sp.stats.winners) tp.winners = sp.stats.winners;
      if (tp.smashes !== sp.stats.smashes) tp.smashes = sp.stats.smashes;
      if (tp.aces !== sp.stats.aces) tp.aces = sp.stats.aces;
      if (tp.shotsHit !== sp.stats.shotsHit) tp.shotsHit = sp.stats.shotsHit;
    }

    const sb = this.snap.ball;
    const tb = s.ball;
    const bx = r3(sb.x);
    const by = r3(sb.y);
    const bz = r3(sb.z);
    const bvx = r2(sb.vx);
    const bvy = r2(sb.vy);
    const bvz = r2(sb.vz);
    if (tb.x !== bx) tb.x = bx;
    if (tb.y !== by) tb.y = by;
    if (tb.z !== bz) tb.z = bz;
    if (tb.vx !== bvx) tb.vx = bvx;
    if (tb.vy !== bvy) tb.vy = bvy;
    if (tb.vz !== bvz) tb.vz = bvz;
    const spin = r2(sb.spin);
    if (tb.spin !== spin) tb.spin = spin;
    if (tb.lastHitter !== sb.lastHitter) tb.lastHitter = sb.lastHitter;
    if (tb.lastShotType !== sb.lastShotType) tb.lastShotType = sb.lastShotType;
    if (tb.inPlay !== sb.inPlay) tb.inPlay = sb.inPlay;
    const tx = r2(sb.targetX);
    const tz = r2(sb.targetZ);
    if (tb.targetX !== tx) tb.targetX = tx;
    if (tb.targetZ !== tz) tb.targetZ = tz;
  }
}
