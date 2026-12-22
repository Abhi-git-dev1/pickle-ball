import * as THREE from 'three';
import { COURT } from '@shared/constants';

export interface ArenaRefs {
  group: THREE.Group;
  spectators: THREE.InstancedMesh[];
  netMesh: THREE.Mesh;
  pulseNet: (intensity: number) => void;
  update: (time: number) => void;
}

function createCourtTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base apron: sunlit coastal slate-teal
  ctx.fillStyle = '#0e5a6d';
  ctx.fillRect(0, 0, width, height);

  // Subtle acrylic court grit noise
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Coordinate helper: maps world X,Z onto canvas
  const toCX = (x: number) => ((x + COURT.APRON_WIDTH / 2) / COURT.APRON_WIDTH) * width;
  const toCY = (z: number) => ((z + COURT.APRON_LENGTH / 2) / COURT.APRON_LENGTH) * height;

  const courtLeft = toCX(-COURT.HALF_WIDTH);
  const courtRight = toCX(COURT.HALF_WIDTH);
  const courtTop = toCY(-COURT.HALF_LENGTH);
  const courtBottom = toCY(COURT.HALF_LENGTH);
  const courtW = courtRight - courtLeft;
  const courtH = courtBottom - courtTop;

  // Inner court playing surface: vibrant royal pro-tour blue
  const courtGrad = ctx.createLinearGradient(courtLeft, courtTop, courtRight, courtBottom);
  courtGrad.addColorStop(0, '#1e6fd9');
  courtGrad.addColorStop(0.5, '#1962c4');
  courtGrad.addColorStop(1, '#1e6fd9');
  ctx.fillStyle = courtGrad;
  ctx.fillRect(courtLeft, courtTop, courtW, courtH);

  // Non-Volley Zone (Kitchen) in crisp bright coral-teal contrast
  const kTop = toCY(-COURT.KITCHEN_DEPTH);
  const kBottom = toCY(COURT.KITCHEN_DEPTH);
  ctx.fillStyle = '#0ea5a4';
  ctx.fillRect(courtLeft, kTop, courtW, kBottom - kTop);

  // Subtle center net shadow tint
  ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
  ctx.fillRect(courtLeft, toCY(-0.35), courtW, toCY(0.35) - toCY(-0.35));

  // Crisp court markings
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = Math.max(4, (COURT.LINE_WIDTH / COURT.APRON_WIDTH) * width * 1.45);
  ctx.lineCap = 'square';

  // Outer boundary
  ctx.strokeRect(courtLeft, courtTop, courtW, courtH);

  // Kitchen lines
  ctx.beginPath();
  ctx.moveTo(courtLeft, kTop);
  ctx.lineTo(courtRight, kTop);
  ctx.moveTo(courtLeft, kBottom);
  ctx.lineTo(courtRight, kBottom);
  ctx.stroke();

  // Centerline dividing service boxes (from kitchen to baseline on each side)
  const centerX = toCX(0);
  ctx.beginPath();
  ctx.moveTo(centerX, courtTop);
  ctx.lineTo(centerX, kTop);
  ctx.moveTo(centerX, kBottom);
  ctx.lineTo(centerX, courtBottom);
  ctx.stroke();

  // Subtle baseline branding
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.font = '800 54px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PICKLEBALL ARENA', width / 2, toCY(COURT.HALF_LENGTH + 1.55));
  ctx.save();
  ctx.translate(width / 2, toCY(-COURT.HALF_LENGTH - 1.55));
  ctx.rotate(Math.PI);
  ctx.fillText('PICKLEBALL ARENA', 0, 0);
  ctx.restore();
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createNetTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.lineWidth = 4;
  const step = 20;
  for (let x = 0; x <= size; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }
  for (let y = 0; y <= size; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyDome(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#0ea5e9');
  grad.addColorStop(0.32, '#38bdf8');
  grad.addColorStop(0.55, '#bae6fd');
  grad.addColorStop(0.68, '#fef3c7');
  grad.addColorStop(1.0, '#0f766e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(95, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false })
  );
  return sky;
}

function createPalmTree(height = 5.5): THREE.Group {
  const tree = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#78563a', roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: '#15803d',
    roughness: 0.65,
    side: THREE.DoubleSide,
  });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, height, 7), trunkMat);
  trunk.position.y = height / 2;
  trunk.rotation.z = (Math.random() - 0.5) * 0.14;
  trunk.castShadow = true;
  tree.add(trunk);

  const top = new THREE.Group();
  top.position.set(trunk.position.x + Math.sin(-trunk.rotation.z) * height * 0.45, height, 0);

  const frondCount = 7;
  for (let i = 0; i < frondCount; i++) {
    const angle = (i / frondCount) * Math.PI * 2 + Math.random() * 0.2;
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.8, 4), leafMat);
    frond.scale.set(1, 1, 0.18);
    frond.position.set(Math.cos(angle) * 1.1, 0.15, Math.sin(angle) * 1.1);
    frond.rotation.order = 'YXZ';
    frond.rotation.y = -angle + Math.PI / 2;
    frond.rotation.x = 1.18 + Math.random() * 0.22;
    frond.castShadow = true;
    top.add(frond);
  }
  tree.add(top);
  return tree;
}

function createLightTower(x: number, z: number): THREE.Group {
  const tower = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6, roughness: 0.4 });
  const lampMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 10.5, 8), poleMat);
  pole.position.y = 5.25;
  pole.castShadow = true;
  tower.add(pole);

  const head = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 0.45), poleMat);
  head.position.set(0, 10.5, 0);
  head.lookAt(0, 0, 0);
  tower.add(head);

  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.34), lampMat);
  glow.position.set(0, 0, 0.24);
  head.add(glow);

  tower.position.set(x, 0, z);
  return tower;
}

export function buildArena(scene: THREE.Scene): ArenaRefs {
  const group = new THREE.Group();
  scene.add(group);

  // Sky
  group.add(createSkyDome());

  // Distant ground meadow / stadium apron
  const groundMat = new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.96 });
  const outerGround = new THREE.Mesh(new THREE.CircleGeometry(72, 48), groundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.06;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // Concrete stadium walkway slab
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(COURT.APRON_WIDTH + 6.5, 0.12, COURT.APRON_LENGTH + 6.5),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.85 })
  );
  slab.position.y = -0.061;
  slab.receiveShadow = true;
  group.add(slab);

  // Main court surface
  const courtTex = createCourtTexture();
  const courtMat = new THREE.MeshStandardMaterial({
    map: courtTex,
    roughness: 0.62,
    metalness: 0.04,
  });
  const courtMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT.APRON_WIDTH, COURT.APRON_LENGTH),
    courtMat
  );
  courtMesh.rotation.x = -Math.PI / 2;
  courtMesh.receiveShadow = true;
  group.add(courtMesh);

  // Net posts & center strap
  const postMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.7, roughness: 0.3 });
  const postX = COURT.HALF_WIDTH + COURT.NET_POST_OFFSET;
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.062, COURT.NET_HEIGHT_POST + 0.08, 10),
      postMat
    );
    post.position.set(sx * postX, (COURT.NET_HEIGHT_POST + 0.08) / 2, 0);
    post.castShadow = true;
    group.add(post);

    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.072, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35 })
    );
    cap.position.set(sx * postX, COURT.NET_HEIGHT_POST + 0.09, 0);
    group.add(cap);
  }

  // Net mesh with subtle realistic sag
  const netWidth = postX * 2;
  const netGeo = new THREE.PlaneGeometry(netWidth, COURT.NET_HEIGHT_POST, 18, 2);
  const posAttr = netGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const normX = Math.abs(vx) / postX;
    const sag = (1 - normX * normX) * (COURT.NET_HEIGHT_POST - COURT.NET_HEIGHT_CENTER);
    if (vy > 0) posAttr.setY(i, vy - sag);
  }
  netGeo.computeVertexNormals();

  const netMesh = new THREE.Mesh(
    netGeo,
    new THREE.MeshStandardMaterial({
      map: createNetTexture(),
      transparent: true,
      alphaTest: 0.05,
      side: THREE.DoubleSide,
      roughness: 0.75,
    })
  );
  netMesh.position.y = COURT.NET_HEIGHT_POST / 2;
  netMesh.castShadow = true;
  group.add(netMesh);

  // White top tape bar along the sagged net
  const tapeCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-postX, COURT.NET_HEIGHT_POST, 0),
    new THREE.Vector3(0, COURT.NET_HEIGHT_CENTER * 2 - COURT.NET_HEIGHT_POST, 0),
    new THREE.Vector3(postX, COURT.NET_HEIGHT_POST, 0)
  );
  const tapeMesh = new THREE.Mesh(
    new THREE.TubeGeometry(tapeCurve, 24, 0.026, 6, false),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 })
  );
  tapeMesh.castShadow = true;
  group.add(tapeMesh);

  // Center strap
  const strap = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, COURT.NET_HEIGHT_CENTER, 0.03),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 })
  );
  strap.position.set(0, COURT.NET_HEIGHT_CENTER / 2, 0);
  group.add(strap);

  // Low perimeter sponsor boards (arcade stadium look)
  const boardColors = ['#0f172a', '#0284c7', '#0f172a', '#eab308'];
  for (const side of [-1, 1]) {
    // Side walls along X edges
    for (let i = 0; i < 4; i++) {
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.85, 5.2),
        new THREE.MeshStandardMaterial({ color: boardColors[i % boardColors.length], roughness: 0.45 })
      );
      board.position.set(side * (COURT.APRON_WIDTH / 2 + 0.35), 0.425, -7.8 + i * 5.2);
      board.castShadow = true;
      board.receiveShadow = true;
      group.add(board);
    }

    // Back walls (short so camera sees over near wall!)
    const backH = side === -1 ? 1.05 : 0.42;
    const backBoard = new THREE.Mesh(
      new THREE.BoxGeometry(COURT.APRON_WIDTH + 0.8, backH, 0.18),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.45 })
    );
    backBoard.position.set(0, backH / 2, side * (COURT.APRON_LENGTH / 2 + 0.35));
    backBoard.receiveShadow = true;
    group.add(backBoard);

    // Bright accent rail
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(COURT.APRON_WIDTH + 0.85, 0.08, 0.22),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.3 })
    );
    rail.position.set(0, backH + 0.02, side * (COURT.APRON_LENGTH / 2 + 0.35));
    group.add(rail);
  }

  // Side bleachers + animated stylized spectator dots
  const spectators: THREE.InstancedMesh[] = [];
  const bleacherMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.78 });
  const specGeo = new THREE.CapsuleGeometry(0.2, 0.34, 4, 6);
  const specPalette = ['#facc15', '#38bdf8', '#fb7185', '#4ade80', '#ffffff', '#f97316', '#a78bfa'];
  const dummy = new THREE.Object3D();

  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55 + row * 0.55, 19), bleacherMat);
      step.position.set(
        side * (COURT.APRON_WIDTH / 2 + 1.8 + row * 1.1),
        (0.55 + row * 0.55) / 2,
        0
      );
      step.receiveShadow = true;
      step.castShadow = true;
      group.add(step);
    }

    const count = 42;
    const specMesh = new THREE.InstancedMesh(
      specGeo,
      new THREE.MeshStandardMaterial({ roughness: 0.65 }),
      count
    );
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const row = i % 3;
      const col = Math.floor(i / 3);
      const sx = side * (COURT.APRON_WIDTH / 2 + 1.8 + row * 1.1 + (Math.random() - 0.5) * 0.2);
      const sy = 0.92 + row * 0.55;
      const sz = -8.2 + col * 1.25 + (Math.random() - 0.5) * 0.2;
      dummy.position.set(sx, sy, sz);
      dummy.rotation.set(0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
      dummy.scale.setScalar(0.88 + Math.random() * 0.22);
      dummy.updateMatrix();
      specMesh.setMatrixAt(i, dummy.matrix);
      color.set(specPalette[Math.floor(Math.random() * specPalette.length)]);
      specMesh.setColorAt(i, color);
    }
    specMesh.instanceMatrix.needsUpdate = true;
    if (specMesh.instanceColor) specMesh.instanceColor.needsUpdate = true;
    group.add(specMesh);
    spectators.push(specMesh);
  }

  // Far backdrop grandstands
  const farStand = new THREE.Mesh(
    new THREE.BoxGeometry(16, 2.2, 2.2),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.72 })
  );
  farStand.position.set(0, 1.1, -COURT.APRON_LENGTH / 2 - 2.6);
  farStand.receiveShadow = true;
  group.add(farStand);

  // Decorative accent stripe on far wall
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(11.5, 0.75, 0.12),
    new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.2 })
  );
  banner.position.set(0, 1.6, -COURT.APRON_LENGTH / 2 - 1.44);
  group.add(banner);

  // Coastal palm trees around perimeter
  const palmSpots = [
    [-11.5, -13.5, 6.2],
    [11.5, -13.2, 5.8],
    [-14, -4, 6.6],
    [14.2, -5.5, 5.9],
    [-13.5, 8.5, 5.7],
    [13.8, 9.2, 6.4],
    [-6.5, -15.5, 6.8],
    [6.8, -15.8, 6.0],
  ];
  for (const [px, pz, ph] of palmSpots) {
    const palm = createPalmTree(ph);
    palm.position.set(px, 0, pz);
    group.add(palm);
  }

  // Stadium floodlight towers
  group.add(createLightTower(-8.8, -12.6));
  group.add(createLightTower(8.8, -12.6));
  group.add(createLightTower(-9.5, 11.5));
  group.add(createLightTower(9.5, 11.5));

  // Net pulse reaction on net hits
  let netPulse = 0;

  return {
    group,
    spectators,
    netMesh,
    pulseNet: (intensity: number) => {
      netPulse = Math.max(netPulse, intensity);
    },
    update: (time: number) => {
      if (netPulse > 0.001) {
        netPulse *= 0.88;
        netMesh.position.z = Math.sin(time * 42) * netPulse * 0.09;
      } else {
        netMesh.position.z = 0;
      }
      // Gentle spectator bobbing
      spectators.forEach((mesh, idx) => {
        mesh.position.y = Math.sin(time * 2.4 + idx * 1.4) * 0.035;
      });
    },
  };
}
