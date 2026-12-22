import { AI_PROFILES, COURT, PHYSICS } from '@shared/constants';
import { predictLandingPoint } from '@shared/rules';
import { AIDifficulty, MatchSnapshot, PlayerInput, PlayerSide, ShotType } from '@shared/types';

export class AIController {
  private difficulty: AIDifficulty = 'medium';
  private side: PlayerSide = 1;
  private reactionTimer = 0;
  private targetX = 0;
  private targetZ = -4.2;
  private serveWaitTimer = 0;
  private currentAimX = 0;
  private shouldMissThisBall = false;
  private lastShotSeen = -1;

  constructor(difficulty: AIDifficulty = 'medium', side: PlayerSide = 1) {
    this.difficulty = difficulty;
    this.side = side;
  }

  setDifficulty(difficulty: AIDifficulty): void {
    this.difficulty = difficulty;
  }

  reset(): void {
    this.reactionTimer = 0;
    this.serveWaitTimer = 0;
    this.lastShotSeen = -1;
    this.shouldMissThisBall = false;
    this.targetX = 0;
    this.targetZ = this.side === 1 ? -4.5 : 4.5;
  }

  update(snap: MatchSnapshot, dt: number): PlayerInput {
    const profile = AI_PROFILES[this.difficulty];
    const ai = snap.players[this.side];
    const opponent: PlayerSide = this.side === 0 ? 1 : 0;
    const zSign = this.side === 1 ? -1 : 1;

    // Serve routine
    if (snap.phase === 'serving') {
      if (snap.server === this.side) {
        this.serveWaitTimer += dt;
        if (this.serveWaitTimer >= 1.15) {
          this.serveWaitTimer = 0;
          const aimX = (Math.random() - 0.5) * 1.1;
          return { moveX: 0, moveZ: 0, dash: false, shot: 'serve', aimX, aimZ: Math.random() * 0.4 };
        }
        return { moveX: 0, moveZ: 0, dash: false, shot: null };
      } else {
        this.serveWaitTimer = 0;
        // Return stance behind diagonal box
        const desiredX = -snap.players[opponent].x * 0.85;
        const desiredZ = zSign * (COURT.HALF_LENGTH - 0.15);
        const move = this.steerToward(ai.x, ai.z, desiredX, desiredZ, profile.moveSpeedFactor, false);
        return { ...move, shot: null };
      }
    }

    if (snap.phase !== 'rally') {
      this.serveWaitTimer = 0;
      return { moveX: 0, moveZ: 0, dash: false, shot: null };
    }

    const ball = snap.ball;
    const ballComingToAI = ball.lastHitter !== this.side && ball.inPlay;

    // Roll per-shot miss decision & target scatter once per incoming shot
    if (ball.shotNumberInRally !== this.lastShotSeen) {
      this.lastShotSeen = ball.shotNumberInRally;
      this.shouldMissThisBall = !snap.practiceMode && Math.random() < profile.missChance;
      this.reactionTimer = profile.reactionDelay * (0.7 + Math.random() * 0.55);
      // Aim away from opponent's position with difficulty-based error
      const oppX = snap.players[opponent].x;
      const openSideX = oppX > 0.3 ? -1 : oppX < -0.3 ? 1 : Math.random() < 0.5 ? -1 : 1;
      const rawAim = openSideX * (0.42 + Math.random() * 0.48);
      this.currentAimX = Math.max(
        -0.92,
        Math.min(0.92, rawAim + (Math.random() - 0.5) * profile.aimScatterX)
      );
    }

    this.reactionTimer = Math.max(0, this.reactionTimer - dt);

    if (ballComingToAI && this.reactionTimer <= 0) {
      const pred = predictLandingPoint(ball);
      const isOnAISide = pred.z * zSign > 0.2;
      if (isOnAISide) {
        // Intercept slightly behind predicted landing spot for natural swing timing
        const desiredDepth = Math.max(
          COURT.KITCHEN_DEPTH + 0.08,
          Math.min(COURT.MOVE_BOUND_Z_MAX - 0.3, pred.z * zSign + 0.35)
        );
        const errOffset = this.shouldMissThisBall ? (pred.x >= 0 ? -1.45 : 1.45) : 0;
        this.targetX = pred.x + (Math.random() - 0.5) * profile.positioningError * 0.15 + errOffset;
        this.targetZ = desiredDepth * zSign;
      } else {
        this.targetX = ball.x * 0.55;
        this.targetZ = zSign * 3.8;
      }
    } else if (!ballComingToAI) {
      // Recover toward smart home court spot (kitchen line or midcourt)
      const oppX = snap.players[opponent].x;
      this.targetX = -oppX * 0.25;
      this.targetZ = zSign * (this.difficulty === 'hard' ? 3.2 : this.difficulty === 'medium' ? 4.1 : 4.8);
    }

    // Clamp target within playable zone
    this.targetX = Math.max(-COURT.MOVE_BOUND_X + 0.3, Math.min(COURT.MOVE_BOUND_X - 0.3, this.targetX));
    const absZ = Math.max(COURT.KITCHEN_DEPTH - 0.15, Math.min(COURT.MOVE_BOUND_Z_MAX - 0.25, this.targetZ * zSign));
    this.targetZ = absZ * zSign;

    const distToBallXZ = Math.hypot(ball.x - ai.x, ball.z - ai.z);
    const shouldDash =
      ballComingToAI &&
      this.difficulty !== 'easy' &&
      !this.shouldMissThisBall &&
      distToBallXZ > 2.4 &&
      ai.dashCooldown <= 0 &&
      Math.hypot(this.targetX - ai.x, this.targetZ - ai.z) > 1.8 &&
      ball.z * zSign > 0.2;

    const move = this.steerToward(
      ai.x,
      ai.z,
      this.targetX,
      this.targetZ,
      profile.moveSpeedFactor,
      shouldDash
    );

    // Check if AI should swing
    let shot: ShotType | null = null;
    if (
      ballComingToAI &&
      !this.shouldMissThisBall &&
      ball.z * zSign >= 0.05 &&
      distToBallXZ <= PHYSICS.HIT_RADIUS_XZ * 0.94 &&
      ball.y >= 0.12 &&
      ball.y <= 2.3 &&
      ai.swingCooldown <= 0
    ) {
      shot = this.chooseShot(snap, ball.y, Math.abs(ai.z), profile);
    }

    return {
      moveX: move.moveX,
      moveZ: move.moveZ,
      dash: move.dash,
      shot,
      aimX: this.currentAimX,
      aimZ: (Math.random() - 0.5) * profile.aimScatterZ,
    };
  }

  private chooseShot(
    snap: MatchSnapshot,
    ballY: number,
    aiDistFromNet: number,
    profile: (typeof AI_PROFILES)[AIDifficulty]
  ): ShotType {
    if (snap.practiceMode) {
      // Friendly practice rallies aim reliably back toward center
      this.currentAimX = (Math.random() - 0.5) * 0.45;
      return 'normal';
    }

    const r = Math.random();
    // High ball near net -> smash!
    if (ballY >= 1.55 && aiDistFromNet < 4.1 && r < profile.smashChance) {
      return 'smash';
    }
    if (r < profile.dropChance && aiDistFromNet > 3.6) {
      return 'drop';
    }
    if (r < profile.dropChance + profile.lobChance) {
      return 'lob';
    }
    if (r < profile.dropChance + profile.lobChance + profile.powerChance) {
      return 'power';
    }
    return 'normal';
  }

  private steerToward(
    x: number,
    z: number,
    tx: number,
    tz: number,
    speedFactor: number,
    dash: boolean
  ): { moveX: number; moveZ: number; dash: boolean } {
    const dx = tx - x;
    const dz = tz - z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.16) {
      return { moveX: 0, moveZ: 0, dash: false };
    }
    const scale = Math.min(1, dist / 0.65) * speedFactor;
    return {
      moveX: (dx / dist) * scale,
      moveZ: (dz / dist) * scale,
      dash,
    };
  }
}
