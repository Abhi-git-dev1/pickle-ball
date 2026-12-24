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
  private serveDelayTarget = 1.1;
  private currentAimX = 0;
  private currentAimZ = 0;
  private shouldMissThisBall = false;
  private shouldErrorThisShot = false;
  private predictedTargetX = 0;
  private predictedTargetZ = -4.2;
  private lastShotSeen = -1;
  private lastPhase = '';

  constructor(difficulty: AIDifficulty = 'medium', side: PlayerSide = 1) {
    this.difficulty = difficulty;
    this.side = side;
    this.reset();
  }

  setDifficulty(difficulty: AIDifficulty): void {
    this.difficulty = difficulty;
  }

  reset(): void {
    this.reactionTimer = 0;
    this.serveWaitTimer = 0;
    this.serveDelayTarget = 0.95 + Math.random() * 0.55;
    this.lastShotSeen = -1;
    this.lastPhase = '';
    this.shouldMissThisBall = false;
    this.shouldErrorThisShot = false;
    this.currentAimX = 0;
    this.currentAimZ = 0;
    this.targetX = 0;
    this.targetZ = this.side === 1 ? -4.5 : 4.5;
    this.predictedTargetX = 0;
    this.predictedTargetZ = this.targetZ;
  }

  update(snap: MatchSnapshot, dt: number): PlayerInput {
    const profile = AI_PROFILES[this.difficulty];
    const ai = snap.players[this.side];
    const opponent: PlayerSide = this.side === 0 ? 1 : 0;
    const zSign = this.side === 1 ? -1 : 1;

    // Reset per-point mental state cleanly on phase changes
    if (snap.phase !== this.lastPhase) {
      if (snap.phase === 'serving' || snap.phase === 'countdown') {
        this.lastShotSeen = -1;
        this.shouldMissThisBall = false;
        this.shouldErrorThisShot = false;
        this.serveWaitTimer = 0;
        this.serveDelayTarget =
          this.difficulty === 'easy'
            ? 1.25 + Math.random() * 0.65
            : this.difficulty === 'medium'
            ? 0.9 + Math.random() * 0.45
            : 0.72 + Math.random() * 0.35;
      }
      this.lastPhase = snap.phase;
    }

    // Serve routine
    if (snap.phase === 'serving') {
      if (snap.server === this.side) {
        this.serveWaitTimer += dt;
        if (this.serveWaitTimer >= this.serveDelayTarget) {
          this.serveWaitTimer = 0;
          const aimX = (Math.random() - 0.5) * profile.aimScatterX * 1.1;
          return {
            moveX: 0,
            moveZ: 0,
            dash: false,
            shot: 'serve',
            aimX,
            aimZ: Math.random() * 0.35,
          };
        }
        return { moveX: 0, moveZ: 0, dash: false, shot: null };
      } else {
        this.serveWaitTimer = 0;
        const desiredX = -snap.players[opponent].x * 0.78;
        const desiredZ = zSign * (COURT.HALF_LENGTH - 0.08);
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

    // Evaluate each incoming shot ONCE — prevents omniscient frame-by-frame tracking
    if (ballComingToAI && ball.shotNumberInRally !== this.lastShotSeen) {
      this.lastShotSeen = ball.shotNumberInRally;
      const isFastIncoming = ball.lastShotType === 'power' || ball.lastShotType === 'smash';
      const pressureMult = isFastIncoming ? 1.45 : 1.0;

      // Occasional misread/late reaction scales fairly with pressure
      this.shouldMissThisBall =
        !snap.practiceMode && Math.random() < Math.min(0.45, profile.missChance * pressureMult);
      this.shouldErrorThisShot =
        !snap.practiceMode &&
        !this.shouldMissThisBall &&
        Math.random() < profile.unforcedErrorChance;

      // Human-like reaction delay (extra delay on fast drives/smashes)
      this.reactionTimer =
        (profile.reactionDelay + (isFastIncoming ? profile.pressureDelay : 0)) *
        (0.75 + Math.random() * 0.55);

      // Compute single imperfect landing estimate
      const pred = predictLandingPoint(ball);
      const errScale = profile.predictionError * (isFastIncoming ? 1.35 : 1.0);
      const readErrX = (Math.random() - 0.5) * 2 * errScale;
      const readErrZ = (Math.random() - 0.5) * 1.4 * errScale;

      if (pred.z * zSign > 0.15) {
        const missBiasX = this.shouldMissThisBall
          ? (pred.x >= 0 ? -1 : 1) * (1.25 + Math.random() * 0.65)
          : 0;
        this.predictedTargetX = pred.x + readErrX + missBiasX;
        this.predictedTargetZ =
          Math.max(
            COURT.KITCHEN_DEPTH + 0.12,
            Math.min(COURT.MOVE_BOUND_Z_MAX - 0.3, pred.z * zSign + 0.38 + readErrZ)
          ) * zSign;
      } else {
        this.predictedTargetX = ball.x * 0.48;
        this.predictedTargetZ = zSign * 4.2;
      }

      // Pick outgoing shot placement
      const oppX = snap.players[opponent].x;
      if (this.shouldErrorThisShot) {
        // Soft pop-up toward center or wide miss makes errors feel organic
        this.currentAimX = (Math.random() < 0.5 ? -1 : 1) * (0.15 + Math.random() * 0.25);
        this.currentAimZ = -0.35;
      } else {
        const openSideX =
          oppX > 0.35 ? -1 : oppX < -0.35 ? 1 : Math.random() < 0.5 ? -1 : 1;
        // Easy/Medium bots don't always pick the optimal open corner
        const pickOptimal =
          this.difficulty === 'hard'
            ? Math.random() < 0.8
            : this.difficulty === 'medium'
            ? Math.random() < 0.55
            : Math.random() < 0.32;
        const baseAim = (pickOptimal ? openSideX : -openSideX * 0.5) * (0.38 + Math.random() * 0.45);
        this.currentAimX = Math.max(
          -0.88,
          Math.min(0.88, baseAim + (Math.random() - 0.5) * profile.aimScatterX)
        );
        this.currentAimZ = (Math.random() - 0.5) * profile.aimScatterZ;
      }
    }

    this.reactionTimer = Math.max(0, this.reactionTimer - dt);

    if (ballComingToAI && this.reactionTimer <= 0) {
      // Blend lightly toward actual ball only when close so it doesn't freeze in place on big errors
      const distZ = Math.abs(ball.z - ai.z);
      if (distZ < 2.1 && !this.shouldMissThisBall) {
        const correction = this.difficulty === 'hard' ? 0.55 : this.difficulty === 'medium' ? 0.35 : 0.18;
        this.targetX = this.predictedTargetX + (ball.x - this.predictedTargetX) * correction;
        this.targetZ = this.predictedTargetZ;
      } else {
        this.targetX = this.predictedTargetX;
        this.targetZ = this.predictedTargetZ;
      }
    } else if (!ballComingToAI) {
      // Recover smoothly to natural home position (never teleport-perfect)
      const oppX = snap.players[opponent].x;
      const homeDepth =
        this.difficulty === 'hard' ? 3.55 : this.difficulty === 'medium' ? 4.3 : 5.0;
      const posSlack = Math.sin(ball.shotNumberInRally * 1.9) * profile.positioningError * 0.35;
      this.targetX = -oppX * 0.22 + posSlack;
      this.targetZ = zSign * homeDepth;
    }

    // Clamp target inside court boundaries
    this.targetX = Math.max(
      -COURT.MOVE_BOUND_X + 0.35,
      Math.min(COURT.MOVE_BOUND_X - 0.35, this.targetX)
    );
    const absZ = Math.max(
      COURT.KITCHEN_DEPTH - 0.05,
      Math.min(COURT.MOVE_BOUND_Z_MAX - 0.25, this.targetZ * zSign)
    );
    this.targetZ = absZ * zSign;

    const distToBallXZ = Math.hypot(ball.x - ai.x, ball.z - ai.z);
    const wantDash =
      ballComingToAI &&
      !this.shouldMissThisBall &&
      ai.dashCooldown <= 0 &&
      distToBallXZ > 2.75 &&
      Math.hypot(this.targetX - ai.x, this.targetZ - ai.z) > 2.0 &&
      ball.z * zSign > 0.45 &&
      Math.random() < profile.dashChance * dt * 2.5;

    const move = this.steerToward(
      ai.x,
      ai.z,
      this.targetX,
      this.targetZ,
      profile.moveSpeedFactor,
      wantDash
    );

    // Swing decision (slightly tighter hitbox on Easy so player winners actually score!)
    const hitReachFactor =
      this.difficulty === 'easy' ? 0.84 : this.difficulty === 'medium' ? 0.89 : 0.94;
    let shot: ShotType | null = null;
    if (
      ballComingToAI &&
      !this.shouldMissThisBall &&
      ball.z * zSign >= 0.08 &&
      distToBallXZ <= PHYSICS.HIT_RADIUS_XZ * hitReachFactor &&
      ball.y >= 0.14 &&
      ball.y <= 2.28 &&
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
      aimZ: this.currentAimZ,
    };
  }

  private chooseShot(
    snap: MatchSnapshot,
    ballY: number,
    aiDistFromNet: number,
    profile: (typeof AI_PROFILES)[AIDifficulty]
  ): ShotType {
    if (snap.practiceMode) {
      this.currentAimX = (Math.random() - 0.5) * 0.42;
      return 'normal';
    }
    if (this.shouldErrorThisShot) {
      // High gentle lob makes an easy smash opportunity for the player
      return Math.random() < 0.65 ? 'lob' : 'normal';
    }

    const r = Math.random();
    if (ballY >= 1.58 && aiDistFromNet < 3.9 && r < profile.smashChance) {
      return 'smash';
    }
    if (r < profile.dropChance && aiDistFromNet > 3.7) {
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
    if (dist < 0.2) {
      return { moveX: 0, moveZ: 0, dash: false };
    }
    const scale = Math.min(1, dist / 0.72) * speedFactor;
    return {
      moveX: (dx / dist) * scale,
      moveZ: (dz / dist) * scale,
      dash,
    };
  }
}
