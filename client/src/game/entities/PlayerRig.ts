import * as THREE from 'three';
import { PLAYER_COLORS } from '@shared/constants';
import { PlayerState } from '@shared/types';

export class PlayerRig {
  readonly root = new THREE.Group();
  private bodyPivot = new THREE.Group();
  private headGroup = new THREE.Group();
  private leftArm = new THREE.Group();
  private rightArm = new THREE.Group();
  private leftLeg = new THREE.Group();
  private rightLeg = new THREE.Group();
  private paddleGroup = new THREE.Group();
  private jerseyMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private paddleMat: THREE.MeshStandardMaterial;
  private indicatorRing: THREE.Mesh;
  private colorIndex = -1;
  private animTime = 0;
  private smoothX = 0;
  private smoothZ = 0;
  private smoothYaw = 0;

  constructor(isLocalPlayer: boolean, initialColorIndex = 0) {
    this.jerseyMat = new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.45 });
    this.accentMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35 });
    this.paddleMat = new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.25, metalness: 0.2 });

    const skinMat = new THREE.MeshStandardMaterial({ color: '#f1c27d', roughness: 0.65 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.65 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });

    // Ground selection ring
    this.indicatorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.56, 28),
      new THREE.MeshBasicMaterial({
        color: isLocalPlayer ? '#facc15' : '#fb7185',
        transparent: true,
        opacity: isLocalPlayer ? 0.85 : 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.indicatorRing.rotation.x = -Math.PI / 2;
    this.indicatorRing.position.y = 0.025;
    this.root.add(this.indicatorRing);

    this.root.add(this.bodyPivot);

    // Legs
    for (const [leg, lx] of [
      [this.leftLeg, -0.14],
      [this.rightLeg, 0.14],
    ] as const) {
      leg.position.set(lx, 0.62, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.34, 4, 8), skinMat);
      thigh.position.y = -0.25;
      thigh.castShadow = true;
      leg.add(thigh);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.26), shoeMat);
      shoe.position.set(0, -0.54, 0.05);
      shoe.castShadow = true;
      leg.add(shoe);
      this.bodyPivot.add(leg);
    }

    // Shorts / hips
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.26, 12), shortsMat);
    shorts.position.y = 0.72;
    shorts.castShadow = true;
    this.bodyPivot.add(shorts);

    // Athletic torso jersey
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.23, 0.34, 6, 12), this.jerseyMat);
    torso.position.y = 1.08;
    torso.scale.set(1.05, 1.0, 0.82);
    torso.castShadow = true;
    this.bodyPivot.add(torso);

    // Diagonal jersey stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.09, 0.38), this.accentMat);
    stripe.position.set(0, 1.12, 0);
    stripe.rotation.z = 0.12;
    this.bodyPivot.add(stripe);

    // Head + sporty visor
    this.headGroup.position.set(0, 1.56, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), skinMat);
    head.castShadow = true;
    this.headGroup.add(head);

    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.218, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 })
    );
    hairCap.position.y = 0.02;
    this.headGroup.add(hairCap);

    const visorBand = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14), this.accentMat);
    visorBand.position.y = 0.07;
    this.headGroup.add(visorBand);

    const visorBill = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.032, 0.18), this.accentMat);
    visorBill.position.set(0, 0.055, 0.22);
    visorBill.rotation.x = 0.12;
    this.headGroup.add(visorBill);

    // Eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#0f172a' });
    for (const ex of [-0.07, 0.07]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), eyeMat);
      eye.position.set(ex, 0.0, 0.195);
      this.headGroup.add(eye);
    }

    this.bodyPivot.add(this.headGroup);

    // Left arm (off-hand)
    this.leftArm.position.set(-0.31, 1.24, 0);
    const lArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.36, 4, 8), skinMat);
    lArmMesh.position.y = -0.22;
    lArmMesh.castShadow = true;
    this.leftArm.add(lArmMesh);
    this.bodyPivot.add(this.leftArm);

    // Right arm (paddle hand)
    this.rightArm.position.set(0.31, 1.24, 0);
    const rArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.36, 4, 8), skinMat);
    rArmMesh.position.y = -0.2;
    rArmMesh.castShadow = true;
    this.rightArm.add(rArmMesh);

    // Pickleball paddle
    this.paddleGroup.position.set(0, -0.42, 0.08);
    this.paddleGroup.rotation.x = Math.PI * 0.42;

    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.028, 0.18, 8),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.8 })
    );
    handle.position.y = 0.06;
    this.paddleGroup.add(handle);

    const paddleFace = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.028), this.paddleMat);
    paddleFace.position.y = 0.28;
    paddleFace.castShadow = true;
    this.paddleGroup.add(paddleFace);

    const edgeGuard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.022), this.accentMat);
    edgeGuard.position.y = 0.28;
    this.paddleGroup.add(edgeGuard);

    this.rightArm.add(this.paddleGroup);
    this.bodyPivot.add(this.rightArm);

    this.setColorIndex(initialColorIndex);
  }

  setColorIndex(idx: number): void {
    if (this.colorIndex === idx) return;
    this.colorIndex = idx;
    const palette = PLAYER_COLORS[idx % PLAYER_COLORS.length];
    this.jerseyMat.color.set(palette.jersey);
    this.accentMat.color.set(palette.accent);
    this.paddleMat.color.set(palette.paddle);
  }

  snapTo(state: PlayerState): void {
    this.smoothX = state.x;
    this.smoothZ = state.z;
    this.root.position.set(state.x, 0, state.z);
    this.smoothYaw = Math.atan2(state.facingX, state.facingZ);
    this.bodyPivot.rotation.y = this.smoothYaw;
  }

  update(state: PlayerState, dt: number, interpolateFactor = 18, celebrating = false): void {
    this.setColorIndex(state.colorIndex);
    this.animTime += dt;

    const blend = Math.min(1, interpolateFactor * dt);
    this.smoothX += (state.x - this.smoothX) * blend;
    this.smoothZ += (state.z - this.smoothZ) * blend;
    this.root.position.set(this.smoothX, 0, this.smoothZ);

    const targetYaw = Math.atan2(state.facingX, state.facingZ);
    let diff = targetYaw - this.smoothYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.smoothYaw += diff * Math.min(1, 14 * dt);
    this.bodyPivot.rotation.y = this.smoothYaw;

    const speed = Math.hypot(state.vx, state.vz);
    const runAmp = Math.min(1, speed / 6.5);

    // Running legs & idle bounce
    if (runAmp > 0.08) {
      const cycle = this.animTime * (9 + runAmp * 6);
      this.leftLeg.rotation.x = Math.sin(cycle) * 0.65 * runAmp;
      this.rightLeg.rotation.x = -Math.sin(cycle) * 0.65 * runAmp;
      this.bodyPivot.position.y = Math.abs(Math.sin(cycle)) * 0.08 * runAmp;
      this.leftArm.rotation.x = -Math.sin(cycle) * 0.55 * runAmp;
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
      this.leftArm.rotation.x *= 0.85;
      this.bodyPivot.position.y = Math.sin(this.animTime * 4.5) * 0.025;
    }

    // Dash forward lean + subtle athletic squash/stretch
    const leanTarget = state.dashTimer > 0 ? 0.36 : runAmp * 0.14;
    this.bodyPivot.rotation.x += (leanTarget - this.bodyPivot.rotation.x) * Math.min(1, 16 * dt);
    const scaleTargetX = state.dashTimer > 0 ? 0.92 : state.swingTimer > 0 ? 1.04 : 1.0;
    const scaleTargetY = state.dashTimer > 0 ? 1.08 : state.swingTimer > 0 ? 0.97 : 1.0;
    this.bodyPivot.scale.x += (scaleTargetX - this.bodyPivot.scale.x) * Math.min(1, 18 * dt);
    this.bodyPivot.scale.y += (scaleTargetY - this.bodyPivot.scale.y) * Math.min(1, 18 * dt);
    this.bodyPivot.scale.z = this.bodyPivot.scale.x;

    // Paddle swing animation
    if (state.swingTimer > 0) {
      const p = 1 - state.swingTimer / 0.24; // 0..1
      const swingArc = Math.sin(p * Math.PI);
      if (state.lastShotType === 'smash') {
        this.rightArm.rotation.x = -2.1 + p * 2.9;
        this.rightArm.rotation.z = -0.25;
      } else if (state.lastShotType === 'lob') {
        this.rightArm.rotation.x = 0.65 - swingArc * 2.2;
        this.rightArm.rotation.z = -0.45;
      } else {
        this.rightArm.rotation.x = -0.45 - swingArc * 1.1;
        this.rightArm.rotation.z = -0.7 + p * 1.9;
      }
      this.bodyPivot.rotation.y += (p - 0.45) * 0.45;
    } else {
      // Athletic ready stance
      this.rightArm.rotation.x += (-0.52 - this.rightArm.rotation.x) * Math.min(1, 12 * dt);
      this.rightArm.rotation.z += (-0.28 - this.rightArm.rotation.z) * Math.min(1, 12 * dt);
    }

    // Celebration hop on point win
    if (celebrating) {
      this.bodyPivot.position.y = Math.abs(Math.sin(this.animTime * 11)) * 0.35;
      this.rightArm.rotation.x = -2.5;
      this.leftArm.rotation.x = -2.5;
    }

    // Pulse indicator ring subtly
    const ringScale = state.dashTimer > 0 ? 1.28 : 1.0 + Math.sin(this.animTime * 4) * 0.04;
    this.indicatorRing.scale.setScalar(ringScale);
  }
}
