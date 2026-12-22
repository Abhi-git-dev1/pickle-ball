import { COURT, PHYSICS } from './constants';
import {
  awardPoint,
  getNetHeightAtX,
  isPlayerInKitchen,
  isPointInCourt,
  isServeInCorrectBox,
  positionForServe,
  predictLandingPoint,
  solveShotVelocity,
} from './rules';
import {
  GameEvent,
  MatchSnapshot,
  PlayerInput,
  PlayerSide,
  PlayerState,
  ShotType,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function updatePlayer(
  player: PlayerState,
  input: PlayerInput,
  dt: number,
  phase: MatchSnapshot['phase'],
  isServer: boolean
): GameEvent[] {
  const events: GameEvent[] = [];

  player.dashTimer = Math.max(0, player.dashTimer - dt);
  player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  player.swingTimer = Math.max(0, player.swingTimer - dt);
  player.swingCooldown = Math.max(0, player.swingCooldown - dt);

  let mx = clamp(input.moveX, -1, 1);
  let mz = clamp(input.moveZ, -1, 1);
  const mag = Math.hypot(mx, mz);
  if (mag > 1) {
    mx /= mag;
    mz /= mag;
  }

  // Trigger dash
  if (
    input.dash &&
    player.dashCooldown <= 0 &&
    player.dashTimer <= 0 &&
    (phase === 'rally' || phase === 'countdown' || phase === 'point')
  ) {
    player.dashTimer = PHYSICS.DASH_DURATION;
    player.dashCooldown = PHYSICS.DASH_COOLDOWN;
    const dx = mag > 0.1 ? mx : player.facingX;
    const dz = mag > 0.1 ? mz : player.facingZ;
    const dlen = Math.hypot(dx, dz) || 1;
    player.vx = (dx / dlen) * PHYSICS.DASH_SPEED;
    player.vz = (dz / dlen) * PHYSICS.DASH_SPEED;
    events.push({
      type: 'dash',
      x: player.x,
      y: 0.15,
      z: player.z,
      side: player.side,
      timestamp: Date.now(),
    });
  }

  if (player.dashTimer <= 0) {
    const targetSpeed = phase === 'serving' && isServer ? PHYSICS.PLAYER_SPEED * 0.45 : PHYSICS.PLAYER_SPEED;
    const tvx = mx * targetSpeed;
    const tvz = mz * targetSpeed;
    const rate = mag > 0.05 ? PHYSICS.PLAYER_ACCEL : PHYSICS.PLAYER_DECEL;
    const blend = Math.min(1, rate * dt);
    player.vx += (tvx - player.vx) * blend;
    player.vz += (tvz - player.vz) * blend;
  }

  player.x += player.vx * dt;
  player.z += player.vz * dt;

  // Keep player on their side of the court
  const zSign = player.side === 0 ? 1 : -1;
  player.x = clamp(player.x, -COURT.MOVE_BOUND_X, COURT.MOVE_BOUND_X);

  if (phase === 'serving' && isServer) {
    // Server stays behind baseline before serving
    const minServeZ = COURT.HALF_LENGTH + 0.15;
    const maxServeZ = COURT.MOVE_BOUND_Z_MAX;
    const absZ = clamp(player.z * zSign, minServeZ, maxServeZ);
    player.z = absZ * zSign;
    player.x = clamp(player.x, -COURT.HALF_WIDTH + 0.25, COURT.HALF_WIDTH - 0.25);
  } else {
    const absZ = clamp(player.z * zSign, COURT.MOVE_BOUND_Z_MIN, COURT.MOVE_BOUND_Z_MAX);
    player.z = absZ * zSign;
  }

  // Smoothly face movement direction slightly biased toward net
  const forwardZ = -zSign;
  if (mag > 0.15) {
    const fx = mx * 0.55;
    const fz = mz * 0.35 + forwardZ * 0.85;
    const flen = Math.hypot(fx, fz) || 1;
    player.facingX += (fx / flen - player.facingX) * Math.min(1, 14 * dt);
    player.facingZ += (fz / flen - player.facingZ) * Math.min(1, 14 * dt);
  } else {
    player.facingX += (0 - player.facingX) * Math.min(1, 8 * dt);
    player.facingZ += (forwardZ - player.facingZ) * Math.min(1, 8 * dt);
  }

  return events;
}

export function attemptShot(
  snap: MatchSnapshot,
  player: PlayerState,
  requestedShot: ShotType,
  input: PlayerInput
): GameEvent[] {
  const events: GameEvent[] = [];
  if (player.swingCooldown > 0) return events;

  const side = player.side;
  const ball = snap.ball;
  const zSign = side === 0 ? 1 : -1;

  // Serve execution
  if (snap.phase === 'serving') {
    if (snap.server !== side) return events;
    player.swingTimer = PHYSICS.SWING_DURATION;
    player.swingCooldown = PHYSICS.SWING_COOLDOWN;
    player.lastShotType = 'serve';
    player.stats.shotsHit += 1;

    const serverRightSign = side === 0 ? 1 : -1;
    const targetBoxSign = snap.serveSide === 'right' ? -serverRightSign : serverRightSign;
    const aimOffset = clamp((input.aimX ?? 0) * 0.9, -0.85, 0.85);
    const targetX = clamp(
      targetBoxSign * 1.55 + aimOffset,
      targetBoxSign > 0 ? 0.55 : -COURT.HALF_WIDTH + 0.55,
      targetBoxSign > 0 ? COURT.HALF_WIDTH - 0.55 : -0.55
    );
    const targetZ = -zSign * clamp(4.65 + (input.aimZ ?? 0) * 1.0, 3.6, COURT.HALF_LENGTH - 0.75);

    const startX = player.x + (side === 0 ? 0.25 : -0.25);
    const startY = 1.05;
    const startZ = player.z - zSign * 0.45;
    const vel = solveShotVelocity(startX, startY, startZ, targetX, targetZ, 'serve');

    ball.x = startX;
    ball.y = startY;
    ball.z = startZ;
    ball.vx = vel.vx;
    ball.vy = vel.vy;
    ball.vz = vel.vz;
    ball.spin = 0.2;
    ball.lastHitter = side;
    ball.lastShotType = 'serve';
    ball.bouncesOnSide = [0, 0];
    ball.totalBouncesThisShot = 0;
    ball.shotNumberInRally = 1;
    ball.inPlay = true;
    ball.hitNetThisShot = false;
    ball.targetX = targetX;
    ball.targetZ = targetZ;

    snap.phase = 'rally';
    snap.rallyCount = 1;
    snap.callout = '';

    events.push({
      type: 'hit',
      x: startX,
      y: startY,
      z: startZ,
      side,
      shotType: 'serve',
      speed: Math.hypot(vel.vx, vel.vy, vel.vz),
      timestamp: Date.now(),
    });
    return events;
  }

  if (snap.phase !== 'rally' || !ball.inPlay) return events;

  // Trigger visual swing even if ball is slightly out of reach
  player.swingTimer = PHYSICS.SWING_DURATION;
  player.swingCooldown = PHYSICS.SWING_COOLDOWN;

  // Prevent double hitting own shot
  if (ball.lastHitter === side) return events;

  // Distance & height check (generous arcade hitbox)
  const dx = ball.x - player.x;
  const dz = ball.z - player.z;
  const distXZ = Math.hypot(dx, dz);
  const ballOnPlayerSide = ball.z * zSign >= -0.35;
  const reachBonus = player.dashTimer > 0 ? 0.35 : 0;

  if (
    !ballOnPlayerSide ||
    distXZ > PHYSICS.HIT_RADIUS_XZ + reachBonus ||
    ball.y < PHYSICS.HIT_HEIGHT_MIN ||
    ball.y > PHYSICS.HIT_HEIGHT_MAX
  ) {
    return events;
  }

  // Kitchen volley check (soft warning/fault only on actual smash/power volley from inside kitchen after rally starts)
  const isVolley = ball.bouncesOnSide[side] === 0;
  const inKitchen = isPlayerInKitchen(player);
  if (
    !snap.practiceMode &&
    isVolley &&
    inKitchen &&
    ball.shotNumberInRally >= 2 &&
    (requestedShot === 'power' || requestedShot === 'smash')
  ) {
    // Call kitchen fault on illegal aggressive volley in NVZ
    const opponent: PlayerSide = side === 0 ? 1 : 0;
    events.push({
      type: 'kitchen_warning',
      x: player.x,
      y: 0.4,
      z: player.z,
      side,
      timestamp: Date.now(),
    });
    events.push(...awardPoint(snap, opponent, 'kitchen_volley', 'KITCHEN VOLLEY FAULT!'));
    return events;
  }

  // Determine effective shot type (auto-upgrade power to smash when ball is high near the net)
  let shotType: ShotType = requestedShot === 'serve' ? 'normal' : requestedShot;
  const distFromNet = Math.abs(player.z);
  if (
    (shotType === 'power' || shotType === 'normal') &&
    ball.y >= 1.48 &&
    distFromNet < 3.9 &&
    ball.shotNumberInRally >= 2
  ) {
    if (shotType === 'power' || ball.y >= 1.72) {
      shotType = 'smash';
    }
  }

  // Compute shot target on opponent's side
  const opponentZSign = -zSign;
  // Use movement X or explicit aimX for directional shot placement
  const aimSignalX = input.aimX !== undefined ? input.aimX : input.moveX * 0.92;
  const aimSignalZ = input.aimZ !== undefined ? input.aimZ : -input.moveZ * zSign;

  let targetX = clamp(
    aimSignalX * (COURT.HALF_WIDTH - 0.55) + (Math.random() - 0.5) * 0.25,
    -COURT.HALF_WIDTH + 0.45,
    COURT.HALF_WIDTH - 0.45
  );

  let targetZAbs = 4.6;
  if (shotType === 'normal') {
    targetZAbs = clamp(4.7 + aimSignalZ * 1.35, 3.0, COURT.HALF_LENGTH - 0.65);
  } else if (shotType === 'power') {
    targetZAbs = clamp(5.55 + aimSignalZ * 0.9, 4.1, COURT.HALF_LENGTH - 0.45);
  } else if (shotType === 'lob') {
    targetZAbs = clamp(5.85 + aimSignalZ * 0.55, 5.1, COURT.HALF_LENGTH - 0.4);
  } else if (shotType === 'drop') {
    targetZAbs = clamp(1.65 + aimSignalZ * 0.8, 1.05, 2.75);
  } else if (shotType === 'smash') {
    targetZAbs = clamp(3.9 + aimSignalZ * 1.4, 2.5, COURT.HALF_LENGTH - 0.9);
    // Angle smash away from center slightly for excitement
    if (Math.abs(aimSignalX) < 0.15) {
      targetX = (player.x >= 0 ? -1 : 1) * (1.35 + Math.random() * 1.05);
    }
  }

  const targetZ = opponentZSign * targetZAbs;
  const vel = solveShotVelocity(ball.x, ball.y, ball.z, targetX, targetZ, shotType);

  ball.vx = vel.vx;
  ball.vy = vel.vy;
  ball.vz = vel.vz;
  ball.spin = shotType === 'power' || shotType === 'smash' ? 1.0 : shotType === 'drop' ? -0.7 : 0.3;
  ball.lastHitter = side;
  ball.lastShotType = shotType;
  ball.bouncesOnSide = [0, 0];
  ball.totalBouncesThisShot = 0;
  ball.shotNumberInRally += 1;
  ball.hitNetThisShot = false;
  ball.targetX = targetX;
  ball.targetZ = targetZ;

  snap.rallyCount += 1;
  player.lastShotType = shotType;
  player.stats.shotsHit += 1;
  if (shotType === 'smash') {
    player.stats.smashes += 1;
  }

  events.push({
    type: 'hit',
    x: ball.x,
    y: ball.y,
    z: ball.z,
    side,
    shotType,
    speed: Math.hypot(vel.vx, vel.vy, vel.vz),
    rally: snap.rallyCount,
    timestamp: Date.now(),
  });

  return events;
}

export function stepBallPhysics(snap: MatchSnapshot, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  const ball = snap.ball;

  if (snap.phase === 'serving') {
    const pServer = snap.players[snap.server];
    const zSign = snap.server === 0 ? 1 : -1;
    const xSign = snap.serveSide === 'right' ? zSign : -zSign;
    ball.x = pServer.x + xSign * 0.28;
    ball.y = 1.08 + Math.sin(Date.now() * 0.005) * 0.04;
    ball.z = pServer.z - zSign * 0.42;
    return events;
  }

  if (snap.phase !== 'rally' || !ball.inPlay) return events;

  const prevZ = ball.z;
  const drag = Math.max(0, 1 - PHYSICS.AIR_DRAG * dt);
  ball.vx *= drag;
  ball.vz *= drag;
  ball.vy -= PHYSICS.GRAVITY * dt;

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;

  // Net collision check
  if (Math.sign(prevZ) !== Math.sign(ball.z) && prevZ !== 0) {
    const frac = Math.abs(prevZ) / Math.max(0.0001, Math.abs(ball.z - prevZ));
    const crossX = ball.x - ball.vx * dt * (1 - frac);
    const crossY = ball.y - ball.vy * dt * (1 - frac);
    const netH = getNetHeightAtX(crossX);

    if (
      Math.abs(crossX) <= COURT.HALF_WIDTH + COURT.NET_POST_OFFSET &&
      crossY <= netH + PHYSICS.BALL_RADIUS * 0.65
    ) {
      ball.hitNetThisShot = true;
      events.push({
        type: 'net',
        x: crossX,
        y: crossY,
        z: 0,
        timestamp: Date.now(),
      });

      // Slight chance of dramatic net-cord dribble over on gentle shots
      const dribbleOver =
        crossY > netH - 0.08 && Math.abs(ball.vz) > 4.0 && Math.random() < 0.14;
      if (dribbleOver) {
        ball.vy = Math.max(1.8, ball.vy * 0.5 + 1.5);
        ball.vz *= 0.45;
      } else {
        ball.z = prevZ > 0 ? PHYSICS.BALL_RADIUS : -PHYSICS.BALL_RADIUS;
        ball.vz = -ball.vz * PHYSICS.NET_RESTITUTION;
        ball.vx *= 0.45;
        ball.vy *= 0.25;
        if (!snap.practiceMode) {
          const faultSide: PlayerSide = ball.lastHitter === -1 ? snap.server : ball.lastHitter;
          const scorer: PlayerSide = faultSide === 0 ? 1 : 0;
          events.push(
            ...awardPoint(
              snap,
              scorer,
              ball.shotNumberInRally === 1 ? 'serve_fault' : 'net'
            )
          );
          return events;
        }
      }
    }
  }

  // Ground bounce check
  if (ball.y <= PHYSICS.BALL_RADIUS && ball.vy < 0) {
    ball.y = PHYSICS.BALL_RADIUS;
    const bounceSpeed = Math.abs(ball.vy);
    ball.vy = bounceSpeed * PHYSICS.BOUNCE_RESTITUTION;
    ball.vx *= PHYSICS.BOUNCE_FRICTION;
    ball.vz *= PHYSICS.BOUNCE_FRICTION;

    const bounceSide: PlayerSide = ball.z >= 0 ? 0 : 1;
    const hitterSide = ball.lastHitter;
    const opponentSide: PlayerSide = hitterSide === 0 ? 1 : 0;

    ball.bouncesOnSide[bounceSide] += 1;
    ball.totalBouncesThisShot += 1;

    events.push({
      type: 'bounce',
      x: ball.x,
      y: 0.02,
      z: ball.z,
      side: bounceSide,
      speed: bounceSpeed,
      timestamp: Date.now(),
    });

    if (snap.practiceMode) {
      if (ball.totalBouncesThisShot >= 2 || !isPointInCourt(ball.x, ball.z, 0.2)) {
        events.push(...awardPoint(snap, 0, isPointInCourt(ball.x, ball.z, 0.2) ? 'winner' : 'out'));
      }
      return events;
    }

    // First bounce checks: did it land on the opponent's side and inside the lines?
    if (ball.totalBouncesThisShot === 1) {
      if (ball.lastShotType === 'serve' && ball.shotNumberInRally === 1) {
        if (!isServeInCorrectBox(ball.x, ball.z, hitterSide === -1 ? snap.server : hitterSide, snap.serveSide)) {
          const faultScorer: PlayerSide = (hitterSide === -1 ? snap.server : hitterSide) === 0 ? 1 : 0;
          events.push(...awardPoint(snap, faultScorer, 'serve_fault', 'SERVE OUT!'));
          return events;
        }
      } else {
        // Regular shot must land on opponent's court
        if (bounceSide === hitterSide || !isPointInCourt(ball.x, ball.z, 0.1)) {
          events.push(...awardPoint(snap, opponentSide, 'out', 'OUT!'));
          return events;
        }
      }
    } else if (ball.bouncesOnSide[bounceSide] >= 2) {
      // Double bounce on receiver's side => hitter wins the point
      const winner: PlayerSide = bounceSide === 0 ? 1 : 0;
      const reason = ball.shotNumberInRally === 1 ? 'double_bounce' : 'winner';
      events.push(
        ...awardPoint(
          snap,
          winner,
          reason,
          ball.shotNumberInRally === 1 ? 'ACE!' : 'WINNER!'
        )
      );
      return events;
    }
  }

  // Far out-of-bounds safety check
  if (Math.abs(ball.x) > 12 || Math.abs(ball.z) > 14.5) {
    const hitter = ball.lastHitter === -1 ? snap.server : ball.lastHitter;
    const scorer: PlayerSide = hitter === 0 ? 1 : 0;
    events.push(...awardPoint(snap, scorer, 'out', 'OUT!'));
  }

  return events;
}

export function stepMatchSimulation(
  snap: MatchSnapshot,
  inputs: [PlayerInput, PlayerInput],
  dt: number
): GameEvent[] {
  const events: GameEvent[] = [];

  if (snap.phase === 'waiting' || snap.phase === 'finished') {
    return events;
  }

  if (snap.phase === 'countdown') {
    snap.phaseTimer -= dt;
    if (snap.phaseTimer <= 0) {
      snap.phase = 'serving';
      snap.phaseTimer = 0;
      snap.callout = `${snap.players[snap.server].name} TO SERVE`;
      events.push({
        type: 'serve_ready',
        side: snap.server,
        callout: snap.callout,
        timestamp: Date.now(),
      });
    }
    return events;
  }

  if (snap.phase === 'point') {
    snap.phaseTimer -= dt;
    // Let players still move slightly for celebration energy
    events.push(...updatePlayer(snap.players[0], inputs[0], dt, snap.phase, false));
    events.push(...updatePlayer(snap.players[1], inputs[1], dt, snap.phase, false));
    if (snap.phaseTimer <= 0) {
      snap.rallyCount = 0;
      positionForServe(snap);
      snap.phase = 'serving';
      snap.callout = `${snap.players[snap.server].name} TO SERVE`;
      events.push({
        type: 'serve_ready',
        side: snap.server,
        callout: snap.callout,
        timestamp: Date.now(),
      });
    }
    return events;
  }

  // Update both players
  events.push(...updatePlayer(snap.players[0], inputs[0], dt, snap.phase, snap.server === 0));
  events.push(...updatePlayer(snap.players[1], inputs[1], dt, snap.phase, snap.server === 1));

  // Process shot attempts
  if (inputs[0].shot) {
    events.push(...attemptShot(snap, snap.players[0], inputs[0].shot, inputs[0]));
  }
  const roundEnded = events.some((e) => e.type === 'point' || e.type === 'match_end');
  if (inputs[1].shot && !roundEnded) {
    events.push(...attemptShot(snap, snap.players[1], inputs[1].shot, inputs[1]));
  }

  // Step ball physics
  events.push(...stepBallPhysics(snap, dt));

  return events;
}

export { predictLandingPoint };
