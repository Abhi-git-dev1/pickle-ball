import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}

export class ParticleSystem {
  private particles: Particle[] = [];
  private scene: THREE.Scene;
  private geo: THREE.BoxGeometry;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.geo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
  }

  burst(
    x: number,
    y: number,
    z: number,
    color: string,
    count = 14,
    speed = 5.5,
    gravity = 12
  ): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.geo, mat.clone());
      mesh.position.set(x, y, z);
      const scale = 0.7 + Math.random() * 1.1;
      mesh.scale.setScalar(scale);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.7;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(theta) * Math.sin(phi) * s,
        vy: Math.cos(phi) * s + 1.2,
        vz: Math.sin(theta) * Math.sin(phi) * s,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65,
        gravity,
      });
    }
    mat.dispose();
  }

  confetti(x: number, z: number): void {
    const palette = ['#facc15', '#38bdf8', '#fb7185', '#4ade80', '#ffffff', '#f97316'];
    for (let i = 0; i < 48; i++) {
      const col = palette[i % palette.length];
      this.burst(
        x + (Math.random() - 0.5) * 4,
        2.6 + Math.random() * 2,
        z + (Math.random() - 0.5) * 4,
        col,
        1,
        4.2,
        4.5
      );
    }
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      } else {
        p.vy -= p.gravity * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += 6 * dt;
        p.mesh.rotation.y += 5 * dt;
        const alpha = Math.max(0, p.life / p.maxLife);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = alpha;
        p.mesh.scale.setScalar(alpha * 1.25);
      }
    }
  }

  dispose(): void {
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
    this.geo.dispose();
  }
}
