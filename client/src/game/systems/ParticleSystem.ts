import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  active: boolean;
}

const POOL_SIZE = 96;

export class ParticleSystem {
  private pool: Particle[] = [];
  private cursor = 0;
  private scene: THREE.Scene;
  private geo: THREE.BoxGeometry;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.geo = new THREE.BoxGeometry(0.085, 0.085, 0.085);

    // Pre-allocate pooled particle meshes to eliminate runtime GC spikes
    for (let i = 0; i < POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.pool.push({
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        gravity: 12,
        active: false,
      });
    }
  }

  burst(
    x: number,
    y: number,
    z: number,
    color: string,
    count = 12,
    speed = 5.2,
    gravity = 12
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % POOL_SIZE;

      p.active = true;
      p.mat.color.set(color);
      p.mat.opacity = 1;
      p.mesh.position.set(x, y, z);
      p.mesh.visible = true;
      const scale = 0.65 + Math.random() * 1.05;
      p.mesh.scale.setScalar(scale);

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.72;
      const s = speed * (0.42 + Math.random() * 0.78);
      p.vx = Math.cos(theta) * Math.sin(phi) * s;
      p.vy = Math.cos(phi) * s + 1.1;
      p.vz = Math.sin(theta) * Math.sin(phi) * s;
      p.maxLife = 0.34 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.gravity = gravity;
    }
  }

  confetti(x: number, z: number): void {
    const palette = ['#facc15', '#38bdf8', '#fb7185', '#4ade80', '#ffffff', '#f97316'];
    for (let i = 0; i < 42; i++) {
      this.burst(
        x + (Math.random() - 0.5) * 4.5,
        2.5 + Math.random() * 2,
        z + (Math.random() - 0.5) * 4.5,
        palette[i % palette.length],
        1,
        4.2,
        4.4
      );
    }
  }

  clear(): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (p.active) {
        p.active = false;
        p.mesh.visible = false;
      }
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
      } else {
        p.vy -= p.gravity * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += 6.5 * dt;
        p.mesh.rotation.y += 5.2 * dt;
        const alpha = p.life / p.maxLife;
        p.mat.opacity = alpha;
        p.mesh.scale.setScalar(alpha * 1.15);
      }
    }
  }

  dispose(): void {
    for (const p of this.pool) {
      this.scene.remove(p.mesh);
      p.mat.dispose();
    }
    this.pool = [];
    this.geo.dispose();
  }
}
