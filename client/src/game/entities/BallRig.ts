import * as THREE from 'three';
import { PHYSICS, SHOT_CONFIG } from '@shared/constants';
import { predictLandingPoint } from '@shared/rules';
import { BallState } from '@shared/types';

function createPickleballTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e6ff2e';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(132, 204, 22, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  const drawHole = (cx: number, cy: number, r: number) => {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#a3e635';
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  for (let row = 0; row < 4; row++) {
    const cy = 36 + row * 60;
    const cols = row === 0 || row === 3 ? 8 : 10;
    for (let col = 0; col < cols; col++) {
      const cx = (col + (row % 2) * 0.5) * (w / cols);
      drawHole(cx, cy, 9.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const MAX_BOUNCE_RINGS = 8;

export class BallRig {
  readonly mesh: THREE.Mesh;
  readonly shadowMesh: THREE.Mesh;
  readonly landingMarker: THREE.Mesh;
  readonly trailLine: THREE.Line;
  private trailMax = 22;
  private trailPositions: Float32Array;
  private trailCount = 0;
  private trailMat: THREE.LineBasicMaterial;
  private shadowMat: THREE.MeshBasicMaterial;
  private landingMat: THREE.MeshBasicMaterial;
  private bounceRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; active: boolean }[] = [];
  private ringCursor = 0;
  private squashTimer = 0;
  private squashAxis: 'y' | 'z' = 'y';

  // Cached landing prediction — avoids running 240-step integration every frame
  private cachedVx = 0;
  private cachedVy = 0;
  private cachedVz = 0;
  private cachedPredX = 0;
  private cachedPredZ = 0;
  private cachedInPlay = false;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.SphereGeometry(PHYSICS.BALL_VISUAL_RADIUS, 20, 16);
    const mat = new THREE.MeshStandardMaterial({
      map: createPickleballTexture(),
      roughness: 0.3,
      metalness: 0.05,
      emissive: '#a3e635',
      emissiveIntensity: 0.16,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    scene.add(this.mesh);

    this.shadowMat = new THREE.MeshBasicMaterial({
      color: '#000000',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(PHYSICS.BALL_VISUAL_RADIUS * 1.48, 18),
      this.shadowMat
    );
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = 0.018;
    scene.add(this.shadowMesh);

    this.landingMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.landingMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.29, 24),
      this.landingMat
    );
    this.landingMarker.rotation.x = -Math.PI / 2;
    this.landingMarker.position.y = 0.024;
    this.landingMarker.visible = false;
    scene.add(this.landingMarker);

    this.trailPositions = new Float32Array(this.trailMax * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailMat = new THREE.LineBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.72,
    });
    this.trailLine = new THREE.Line(trailGeo, this.trailMat);
    this.trailLine.frustumCulled = false;
    scene.add(this.trailLine);

    // Pre-allocate pooled bounce rings
    const ringGeo = new THREE.RingGeometry(0.08, 0.16, 22);
    for (let i = 0; i < MAX_BOUNCE_RINGS; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: '#e6ff2e',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, rMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      ring.visible = false;
      scene.add(ring);
      this.bounceRings.push({ mesh: ring, mat: rMat, life: 0, active: false });
    }
  }

  triggerImpactSquash(axis: 'y' | 'z'): void {
    this.squashAxis = axis;
    this.squashTimer = 0.13;
  }

  spawnBounceRing(x: number, z: number, color = '#e6ff2e'): void {
    const r = this.bounceRings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % MAX_BOUNCE_RINGS;
    r.active = true;
    r.life = 0.42;
    r.mat.color.set(color);
    r.mat.opacity = 0.9;
    r.mesh.position.set(x, 0.03, z);
    r.mesh.scale.setScalar(1);
    r.mesh.visible = true;
  }

  snapTo(ball: BallState): void {
    this.mesh.position.set(ball.x, ball.y, ball.z);
    this.shadowMesh.position.x = ball.x;
    this.shadowMesh.position.z = ball.z;
    this.resetTrail();
    this.cachedInPlay = false;
  }

  resetTrail(): void {
    this.trailCount = 0;
    this.trailLine.visible = false;
  }

  clearEffects(): void {
    this.resetTrail();
    this.landingMarker.visible = false;
    this.squashTimer = 0;
    this.mesh.scale.setScalar(1);
    for (let i = 0; i < this.bounceRings.length; i++) {
      this.bounceRings[i].active = false;
      this.bounceRings[i].mesh.visible = false;
    }
  }

  update(ball: BallState, dt: number, showLandingMarker: boolean, interpolateFactor = 26): void {
    const blend = Math.min(1, interpolateFactor * dt);
    this.mesh.position.x += (ball.x - this.mesh.position.x) * blend;
    this.mesh.position.y += (ball.y - this.mesh.position.y) * blend;
    this.mesh.position.z += (ball.z - this.mesh.position.z) * blend;

    // Spin & tactile squash/stretch on bounce or hit
    const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
    this.mesh.rotation.x += (ball.vz * 0.45 + speed * 0.25) * dt;
    this.mesh.rotation.z -= ball.vx * 0.45 * dt;

    if (this.squashTimer > 0) {
      this.squashTimer = Math.max(0, this.squashTimer - dt);
      const amt = Math.sin((this.squashTimer / 0.13) * Math.PI) * 0.26;
      if (this.squashAxis === 'y') {
        this.mesh.scale.set(1 + amt, Math.max(0.68, 1 - amt), 1 + amt);
      } else {
        this.mesh.scale.set(1 + amt * 0.7, 1 + amt * 0.7, Math.max(0.68, 1 - amt));
      }
    } else if (speed > 13.5 && ball.inPlay) {
      // Subtle high-speed arcade stretch on power shots & smashes
      const stretch = Math.min(0.16, (speed - 13.5) * 0.015);
      this.mesh.scale.set(1 - stretch * 0.4, 1 - stretch * 0.4, 1 + stretch);
    } else {
      this.mesh.scale.setScalar(1);
    }

    // Dynamic contact shadow
    const h = Math.max(0, this.mesh.position.y);
    const s = Math.max(0.45, 1.15 - h * 0.11);
    this.shadowMesh.position.x = this.mesh.position.x;
    this.shadowMesh.position.z = this.mesh.position.z;
    this.shadowMesh.scale.setScalar(s);
    this.shadowMat.opacity = Math.max(0.1, 0.38 - h * 0.048);

    // Trail color reflects shot type
    const shotCfg = SHOT_CONFIG[ball.lastShotType] ?? SHOT_CONFIG.normal;
    this.trailMat.color.set(shotCfg.color);

    // Shift trail buffer in-place (zero allocations)
    if (ball.inPlay && speed > 1.5) {
      const nextCount = Math.min(this.trailMax, this.trailCount + 1);
      for (let i = nextCount - 1; i > 0; i--) {
        this.trailPositions[i * 3] = this.trailPositions[(i - 1) * 3];
        this.trailPositions[i * 3 + 1] = this.trailPositions[(i - 1) * 3 + 1];
        this.trailPositions[i * 3 + 2] = this.trailPositions[(i - 1) * 3 + 2];
      }
      this.trailPositions[0] = this.mesh.position.x;
      this.trailPositions[1] = this.mesh.position.y;
      this.trailPositions[2] = this.mesh.position.z;
      this.trailCount = nextCount;
    } else if (this.trailCount > 0) {
      this.trailCount = Math.max(0, this.trailCount - 2);
    }

    this.trailLine.visible = this.trailCount >= 2;
    this.trailLine.geometry.setDrawRange(0, this.trailCount);
    if (this.trailLine.visible) {
      this.trailLine.geometry.attributes.position.needsUpdate = true;
    }

    // Recompute landing marker ONLY when velocity changes noticeably
    if (showLandingMarker && ball.inPlay && ball.y > 0.22) {
      const velChanged =
        !this.cachedInPlay ||
        Math.abs(ball.vx - this.cachedVx) > 0.35 ||
        Math.abs(ball.vy - this.cachedVy) > 0.9 ||
        Math.abs(ball.vz - this.cachedVz) > 0.35;
      if (velChanged) {
        const pred = predictLandingPoint(ball);
        this.cachedPredX = pred.x;
        this.cachedPredZ = pred.z;
        this.cachedVx = ball.vx;
        this.cachedVy = ball.vy;
        this.cachedVz = ball.vz;
        this.cachedInPlay = true;
      }
      this.landingMarker.visible = true;
      this.landingMarker.position.set(this.cachedPredX, 0.024, this.cachedPredZ);
      const pulse = 0.92 + Math.sin(performance.now() * 0.012) * 0.12;
      this.landingMarker.scale.setScalar(pulse);
      this.landingMat.color.set(shotCfg.color);
    } else {
      this.cachedInPlay = false;
      this.landingMarker.visible = false;
    }

    // Animate pooled bounce rings
    for (let i = 0; i < this.bounceRings.length; i++) {
      const r = this.bounceRings[i];
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
      } else {
        const progress = 1 - r.life / 0.42;
        r.mesh.scale.setScalar(1 + progress * 3.1);
        r.mat.opacity = (1 - progress) * 0.85;
      }
    }
  }
}
