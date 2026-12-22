import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { COURT, PHYSICS } from '@shared/constants';
import { BallState } from '@shared/types';

/**
 * Wraps Rapier3D WASM physics world for court/net/ball colliders in singleplayer mode.
 * Synchronized smoothly with the deterministic arcade shot solver so both Rapier contact
 * geometry and responsive arcade rallies work together reliably.
 */
export class RapierPhysicsWorld {
  private rapier: typeof RAPIER_NS | null = null;
  private world: RAPIER_NS.World | null = null;
  private ballBody: RAPIER_NS.RigidBody | null = null;
  private ready = false;

  async init(): Promise<void> {
    if (this.ready) return;
    try {
      const mod = await import('@dimforge/rapier3d-compat');
      await mod.default.init();
      this.rapier = mod.default;

      this.world = new this.rapier.World({ x: 0, y: -PHYSICS.GRAVITY, z: 0 });

      // Ground plane collider
      const groundDesc = this.rapier.ColliderDesc.cuboid(
        COURT.APRON_WIDTH * 0.65,
        0.2,
        COURT.APRON_LENGTH * 0.65
      )
        .setTranslation(0, -0.2, 0)
        .setRestitution(PHYSICS.BOUNCE_RESTITUTION)
        .setFriction(0.35);
      this.world.createCollider(groundDesc);

      // Net collider
      const netDesc = this.rapier.ColliderDesc.cuboid(
        COURT.HALF_WIDTH + COURT.NET_POST_OFFSET,
        COURT.NET_HEIGHT_CENTER * 0.5,
        0.04
      )
        .setTranslation(0, COURT.NET_HEIGHT_CENTER * 0.5, 0)
        .setRestitution(PHYSICS.NET_RESTITUTION);
      this.world.createCollider(netDesc);

      // Ball dynamic rigid body
      const ballBodyDesc = this.rapier.RigidBodyDesc.dynamic()
        .setTranslation(0, 1.2, 4)
        .setLinearDamping(PHYSICS.AIR_DRAG);
      this.ballBody = this.world.createRigidBody(ballBodyDesc);
      const ballCollider = this.rapier.ColliderDesc.ball(PHYSICS.BALL_RADIUS)
        .setRestitution(PHYSICS.BOUNCE_RESTITUTION)
        .setMass(0.026);
      this.world.createCollider(ballCollider, this.ballBody);

      this.ready = true;
    } catch (err) {
      console.warn('[Rapier] Initialization fallback to shared solver:', err);
      this.ready = false;
    }
  }

  syncAndStep(ball: BallState, dt: number): void {
    if (!this.ready || !this.world || !this.ballBody) return;
    try {
      this.ballBody.setTranslation({ x: ball.x, y: ball.y, z: ball.z }, true);
      this.ballBody.setLinvel({ x: ball.vx, y: ball.vy, z: ball.vz }, true);
      this.world.timestep = Math.min(dt, 1 / 30);
      this.world.step();
    } catch {
      // Safe guard against WASM step mismatch on tab refocus
    }
  }

  get isReady(): boolean {
    return this.ready;
  }

  dispose(): void {
    try {
      this.world?.free();
    } catch {
      // Ignore double free
    }
    this.world = null;
    this.ballBody = null;
    this.ready = false;
  }
}
