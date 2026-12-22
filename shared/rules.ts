import { COURT, MATCH, PHYSICS, SHOT_CONFIG } from './constants';
import {
  BallState,
  FaultReason,
  GameEvent,
  MatchSnapshot,
  PlayerSide,
  PlayerState,
  ShotType,
} from './types';

export function createEmptyStats() {
  return {
    winners: 0,
    smashes: 0,
    aces: 0,
    longestRally: 0,
    shotsHit: 0,
  };
}

export function createPlayerState(
  id: string,
  name: string,
  side: PlayerSide,
  colorIndex: number
): PlayerState {
  const zSign = side === 0 ? 1 : -1;
  return {
    id,
    name,
    side,
    x: side === 0 ? 1.5 : -1.5,
    z: zSign * (COURT.HALF_LENGTH - 0.8),
    vx: 0,
    vz: 0,
    facingX: 0,
    facingZ: -zSign,
    dashTimer: 0,
    dashCooldown: 0,
    swingTimer: 0,
    swingCooldown: 0,
    lastShotType: 'normal',
    score: 0,
    colorIndex,
    connected: true,
    rematchReady: false,
    stats: createEmptyStats(),
  };
}

export function createBallState(): BallState {
  return {
    x: 1.5,
    y: 1.15,
    z: COURT.HALF_LENGTH - 0.9,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    lastHitter: -1,
    lastShotType: 'serve',
    bouncesOnSide: [0, 0],
    totalBouncesThisShot: 0,
    shotNumberInRally: 0,
    inPlay: false,
    hitNetThisShot: false,
    targetX: 0,
    targetZ: -3.5,
  };
}

export function createMatchSnapshot(
  player0Name: string,
  player1Name: string,
  practiceMode = false,
  player0Color = 0,
  player1Color = 1
): MatchSnapshot {
  const snap: MatchSnapshot = {
    phase: 'countdown',
    phaseTimer: MATCH.READY_COUNTDOWN,
    server: 0,
    serveSide: 'right',
    rallyCount: 0,
    longestRally: 0,
    winner: -1,
    lastScorer: -1,
    lastReason: '',
    callout: 'GET READY',
    players: [
      createPlayerState('p0', player0Name, 0, player0Color),
      createPlayerState('p1', player1Name, 1, player1Color),
    ],
    ball: createBallState(),
    practiceMode,
  };
  positionForServe(snap);
  return snap;
}

export function getNetHeightAtX(x: number): number {
  const t = Math.min(1, Math.abs(x) / COURT.HALF_WIDTH);
  return COURT.NET_HEIGHT_CENTER + (COURT.NET_HEIGHT_POST - COURT.NET_HEIGHT_CENTER) * (t * t);
}

export function isPointInCourt(x: number, z: number, tolerance = 0.08): boolean {
  return (
    Math.abs(x) <= COURT.HALF_WIDTH + tolerance &&
    Math.abs(z) <= COURT.HALF_LENGTH + tolerance
  );
}

export function isServeInCorrectBox(
  x: number,
  z: number,
  serverSide: PlayerSide,
  serveSide: 'right' | 'left',
  tolerance = 0.14
): boolean {
  const targetSide: PlayerSide = serverSide === 0 ? 1 : 0;
  const zSign = targetSide === 0 ? 1 : -1;
  const absZ = Math.abs(z);
  const inDepth =
    absZ >= COURT.KITCHEN_DEPTH - tolerance * 0.4 &&
    absZ <= COURT.HALF_LENGTH + tolerance;
  const onReceiverSide = Math.sign(z) === zSign;
  if (!inDepth || !onReceiverSide) return false;
  if (Math.abs(x) > COURT.HALF_WIDTH + tolerance) return false;

  // Receiver's diagonal box
  // From side 0 looking at -Z: right is +X, diagonal target is -X (left from server POV)
  // From side 1 looking at +Z: right is -X, diagonal target is +X
  const serverRightSign = serverSide === 0 ? 1 : -1;
  const targetBoxSign = serveSide === 'right' ? -serverRightSign : serverRightSign;
  return targetBoxSign > 0 ? x >= -0.25 : x <= 0.25;
}

export function isPlayerInKitchen(player: PlayerState): boolean {
  const zSign = player.side === 0 ? 1 : -1;
  return player.z * zSign < COURT.KITCHEN_DEPTH - 0.05;
}

export function hasMatchWinner(score0: number, score1: number): PlayerSide | -1 {
  if (score0 >= MATCH.WIN_SCORE && score0 - score1 >= MATCH.WIN_MARGIN) return 0;
  if (score1 >= MATCH.WIN_SCORE && score1 - score0 >= MATCH.WIN_MARGIN) return 1;
  return -1;
}

export function getServeSideFromScore(score: number): 'right' | 'left' {
  return score % 2 === 0 ? 'right' : 'left';
}

export function positionForServe(snap: MatchSnapshot): void {
  const server = snap.server;
  const receiver: PlayerSide = server === 0 ? 1 : 0;
  const serverScore = snap.players[server].score;
  snap.serveSide = getServeSideFromScore(serverScore);

  const serverZSign = server === 0 ? 1 : -1;
  const serverRightSign = server === 0 ? 1 : -1;
  const serverXSign = snap.serveSide === 'right' ? serverRightSign : -serverRightSign;

  const pServer = snap.players[server];
  pServer.x = serverXSign * 1.52;
  pServer.z = serverZSign * (COURT.HALF_LENGTH + 0.36);
  pServer.vx = 0;
  pServer.vz = 0;
  pServer.facingX = -serverXSign * 0.16;
  pServer.facingZ = -serverZSign;
  pServer.dashTimer = 0;
  pServer.swingTimer = 0;

  const pRecv = snap.players[receiver];
  pRecv.x = -serverXSign * 1.55;
  pRecv.z = -serverZSign * (COURT.HALF_LENGTH + 0.1);
  pRecv.vx = 0;
  pRecv.vz = 0;
  pRecv.facingX = serverXSign * 0.15;
  pRecv.facingZ = serverZSign;
  pRecv.dashTimer = 0;
  pRecv.swingTimer = 0;

  const ball = snap.ball;
  ball.x = pServer.x + serverXSign * 0.25;
  ball.y = 1.12;
  ball.z = pServer.z - serverZSign * 0.42;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.lastHitter = -1;
  ball.lastShotType = 'serve';
  ball.bouncesOnSide = [0, 0];
  ball.totalBouncesThisShot = 0;
  ball.shotNumberInRally = 0;
  ball.inPlay = false;
  ball.hitNetThisShot = false;
  ball.targetX = -serverXSign * 1.5;
  ball.targetZ = -serverZSign * 4.2;
}

export function awardPoint(
  snap: MatchSnapshot,
  scorer: PlayerSide,
  reason: FaultReason,
  customCallout?: string
): GameEvent[] {
  const events: GameEvent[] = [];
  if (snap.phase === 'point' || snap.phase === 'finished') return events;

  snap.ball.inPlay = false;
  snap.lastScorer = scorer;
  snap.lastReason = reason;

  if (snap.rallyCount > snap.longestRally) {
    snap.longestRally = snap.rallyCount;
    snap.players[0].stats.longestRally = Math.max(
      snap.players[0].stats.longestRally,
      snap.rallyCount
    );
    snap.players[1].stats.longestRally = Math.max(
      snap.players[1].stats.longestRally,
      snap.rallyCount
    );
  }

  if (snap.practiceMode) {
    snap.phase = 'point';
    snap.phaseTimer = 1.1;
    snap.server = 0;
    snap.callout = reason === 'out' ? 'OUT' : reason === 'net' ? 'NET' : 'RALLY!';
    events.push({
      type: 'point',
      scorer,
      reason,
      callout: snap.callout,
      rally: snap.rallyCount,
      timestamp: Date.now(),
    });
    return events;
  }

  // Arcade-friendly rally scoring: every rally awards a point & winner serves next
  // (keeps matches fast, exciting, and easy to understand for browser/CrazyGames players)
  snap.players[scorer].score += 1;
  if (reason === 'winner') {
    snap.players[scorer].stats.winners += 1;
  }
  if (snap.rallyCount === 1 && snap.server === scorer && reason === 'double_bounce') {
    snap.players[scorer].stats.aces += 1;
  }

  snap.server = scorer;

  const reasonLabel: Record<FaultReason, string> = {
    out: 'OUT!',
    net: 'NET FAULT',
    double_bounce: 'WINNER!',
    kitchen_volley: 'KITCHEN FAULT',
    serve_fault: 'SERVE FAULT',
    winner: 'WINNER!',
  };
  const scorerName = snap.players[scorer].name;
  const callout = customCallout || `${reasonLabel[reason]} · ${scorerName}`;
  snap.callout = callout;

  const winner = hasMatchWinner(snap.players[0].score, snap.players[1].score);
  if (winner !== -1) {
    snap.winner = winner;
    snap.phase = 'finished';
    snap.phaseTimer = 0;
    snap.callout = `${snap.players[winner].name} WINS!`;
    events.push({
      type: 'point',
      scorer,
      reason,
      callout,
      rally: snap.rallyCount,
      timestamp: Date.now(),
    });
    events.push({
      type: 'match_end',
      side: winner,
      callout: snap.callout,
      timestamp: Date.now(),
    });
  } else {
    snap.phase = 'point';
    snap.phaseTimer = MATCH.POINT_CELEBRATION_TIME;
    events.push({
      type: 'point',
      scorer,
      reason,
      callout,
      rally: snap.rallyCount,
      timestamp: Date.now(),
    });
  }

  return events;
}

/**
 * Computes an exact ballistic launch velocity so the ball passes cleanly over the net
 * and lands near (targetX, targetZ) under gravity + mild linear drag compensation.
 */
export function solveShotVelocity(
  startX: number,
  startY: number,
  startZ: number,
  targetX: number,
  targetZ: number,
  shotType: ShotType,
  preferredFlightTime?: number
): { vx: number; vy: number; vz: number; flightTime: number } {
  const cfg = SHOT_CONFIG[shotType];
  const dist = Math.hypot(targetX - startX, targetZ - startZ);
  const distFactor = Math.min(1, Math.max(0, (dist - 3.5) / 10.5));
  let T =
    preferredFlightTime ??
    cfg.flightTimeMin + (cfg.flightTimeMax - cfg.flightTimeMin) * distFactor;

  const g = PHYSICS.GRAVITY;

  // Ensure trajectory clears net height at z=0
  const crossesNet = Math.sign(startZ) !== Math.sign(targetZ) && Math.abs(startZ - targetZ) > 0.1;
  if (crossesNet) {
    const netT = Math.abs(startZ) / Math.abs(targetZ - startZ); // 0..1 fraction
    const netX = startX + (targetX - startX) * netT;
    const requiredNetY = getNetHeightAtX(netX) + cfg.minClearance;

    // Solve height at netT for parabolic trajectory y(u) = y0 + (y1 - y0)*u + 0.5*g*T^2 * u*(1-u)
    // Wait: y(0)=startY, y(T)=0 -> vy = (-startY + 0.5*g*T^2) / T
    // At t = netT*T: y = startY*(1 - netT) + 0.5*g*T^2*netT*(1 - netT)
    const denom = 0.5 * g * netT * (1 - netT);
    if (denom > 0.01) {
      const minTSquared = (requiredNetY - startY * (1 - netT)) / denom;
      if (minTSquared > 0) {
        const minT = Math.sqrt(minTSquared);
        if (shotType !== 'smash' && T < minT) {
          T = minT;
        } else if (shotType === 'smash' && minT > T) {
          // Smash can be faster if player is high above net
          T = Math.max(T, minT * 0.98);
        }
      }
    }
  }

  // Compensate slightly for air drag so shots land on target
  const dragComp = 1 + PHYSICS.AIR_DRAG * T * 0.55;
  const vx = ((targetX - startX) / T) * dragComp;
  const vz = ((targetZ - startZ) / T) * dragComp;
  const vy = (PHYSICS.BALL_RADIUS - startY + 0.5 * g * T * T) / T;

  return { vx, vy, vz, flightTime: T };
}

export function predictLandingPoint(ball: BallState): { x: number; z: number; t: number } {
  const g = PHYSICS.GRAVITY;
  const r = PHYSICS.BALL_RADIUS;
  let x = ball.x;
  let y = ball.y;
  let z = ball.z;
  let vx = ball.vx;
  let vy = ball.vy;
  let vz = ball.vz;
  const dt = 1 / 60;
  let t = 0;

  for (let i = 0; i < 240; i++) {
    const drag = Math.max(0, 1 - PHYSICS.AIR_DRAG * dt);
    vx *= drag;
    vz *= drag;
    vy -= g * dt;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    t += dt;
    if (y <= r && vy < 0) {
      return { x, z, t };
    }
  }
  return { x, z, t };
}
