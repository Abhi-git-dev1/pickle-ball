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

  // Vivid neon chartreuse/yellow pickleball shell
  ctx.fillStyle = '#e6ff2e';
  ctx.fillRect(0, 0, w, h);

  // Subtle seam line
  ctx.strokeStyle = 'rgba(132, 204, 22, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  // Signature pickleball holes pattern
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

export class BallRig {
  readonly mesh: THREE.Mesh;
  readonly shadowMesh: THREE.Mesh;
  readonly landingMarker: THREE.Mesh;
  readonly trailPoints: THREE.Vector3[] = [];
  readonly trailLine: THREE.Line;
  private trailMax = 20;
  private trailPositions: Float32Array;
  private bounceRings: { mesh: THREE.Mesh; life: number }[] = [];
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    const geo = new THREE.SphereGeometry(PHYSICS.BALL_VISUAL_RADIUS, 20, 16);
    const mat = new THREE.MeshStandardMaterial({
      map: createPickleballTexture(),
      roughness: 0.32,
      metalness: 0.05,
      emissive: '#a3e635',
      emissiveIntensity: 0.14,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    scene.add(this.mesh);

    // Crisp ground contact shadow
    this.shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(PHYSICS.BALL_VISUAL_RADIUS * 1.45, 18),
      new THREE.MeshBasicMaterial({
        color: '#000000',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = 0.018;
    scene.add(this.shadowMesh);

    // Landing target marker ring
    this.landingMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.28, 24),
      new THREE.MeshBasicMaterial({
        color: '#facc15',
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.landingMarker.rotation.x = -Math.PI / 2;
    this.landingMarker.position.y = 0.022;
    this.landingMarker.visible = false;
    scene.add(this.landingMarker);

    // Ribbon/line trail
    this.trailPositions = new Float32Array(this.trailMax * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    const trailMat = new THREE.LineBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.7,
    });
    this.trailLine = new THREE.Line(trailGeo, trailMat);
    this.trailLine.frustumCulled = false;
    scene.add(this.trailLine);
  }

  spawnBounceRing(x: number, z: number, color = '#facc15'): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.08, 0.16, 20),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.03, z);
    this.scene.add(ring);
    this.bounceRings.push({ mesh: ring, life: 0.42 });
  }

  resetTrail(): void {
    this.trailPoints.length = 0;
  }

  update(ball: BallState, dt: number, showLandingMarker: boolean, interpolateFactor = 26): void {
    const blend = Math.min(1, interpolateFactor * dt);
    this.mesh.position.x += (ball.x - this.mesh.position.x) * blend;
    this.mesh.position.y += (ball.y - this.mesh.position.y) * blend;
    this.mesh.position.z += (ball.z - this.mesh.position.z) * blend;

    // Spin visual
    const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
    this.mesh.rotation.x += (ball.vz * 0.45 + speed * 0.25) * dt;
    this.mesh.rotation.z -= ball.vx * 0.45 * dt;

    // Dynamic shadow scales & fades with ball height
    const h = Math.max(0, this.mesh.position.y);
    const s = Math.max(0.45, 1.15 - h * 0.12);
    this.shadowMesh.position.x = this.mesh.position.x;
    this.shadowMesh.position.z = this.mesh.position.z;
    this.shadowMesh.scale.setScalar(s);
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0.1,
      0.38 - h * 0.05
    );

    // Trail color reflects shot type
    const shotCfg = SHOT_CONFIG[ball.lastShotType] ?? SHOT_CONFIG.normal;
    (this.trailLine.material as THREE.LineBasicMaterial).color.set(shotCfg.color);

    if (ball.inPlay && speed > 1.5) {
      this.trailPoints.unshift(this.mesh.position.clone());
      if (this.trailPoints.length > this.trailMax) this.trailPoints.pop();
    } else if (this.trailPoints.length > 0) {
      this.trailPoints.pop();
    }

    const activeCount = this.trailPoints.length;
    for (let i = 0; i < this.trailMax; i++) {
      const pt = this.trailPoints[Math.min(i, Math.max(0, activeCount - 1))] ?? this.mesh.position;
      this.trailPositions[i * 3] = pt.x;
      this.trailPositions[i * 3 + 1] = pt.y;
      this.trailPositions[i * 3 + 2] = pt.z;
    }
    this.trailLine.visible = activeCount >= 2;
    this.trailLine.geometry.setDrawRange(0, activeCount);
    this.trailLine.geometry.attributes.position.needsUpdate = true;

    // Predicted landing marker for incoming shots
    if (showLandingMarker && ball.inPlay && ball.y > 0.25) {
      const pred = predictLandingPoint(ball);
      this.landingMarker.visible = true;
      this.landingMarker.position.set(pred.x, 0.025, pred.z);
      const pulse = 0.92 + Math.sin(performance.now() * 0.015) * 0.14;
      this.landingMarker.scale.setScalar(pulse);
      (this.landingMarker.material as THREE.MeshBasicMaterial).color.set(shotCfg.color);
    } else {
      this.landingMarker.visible = false;
    }

    // Animate expanding bounce rings
    for (let i = this.bounceRings.length - 1; i >= 0; i--) {
      const r = this.bounceRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.bounceRings.splice(i, 1);
      } else {
        const progress = 1 - r.life / 0.42;
        r.mesh.scale.setScalar(1 + progress * 3.1);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.85;
      }
    }
  }
}
