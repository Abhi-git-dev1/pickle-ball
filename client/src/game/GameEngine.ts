import * as THREE from 'three';
import { PHYSICS, SHOT_CONFIG } from '@shared/constants';
import { createMatchSnapshot } from '@shared/rules';
import { stepMatchSimulation } from '@shared/simulation';
import {
  AIDifficulty,
  GameEvent,
  GameMode,
  GameSettings,
  MatchSnapshot,
  PlayerSide,
  ShotType,
} from '@shared/types';
import { buildArena, ArenaRefs } from './scenes/ArenaBuilder';
import { PlayerRig } from './entities/PlayerRig';
import { BallRig } from './entities/BallRig';
import { ParticleSystem } from './systems/ParticleSystem';
import { AudioEngine } from './systems/AudioEngine';
import { InputController } from './controls/InputController';
import { AIController } from './ai/AIController';
import { RapierPhysicsWorld } from './physics/RapierPhysics';
import { MultiplayerClient } from '../multiplayer/MultiplayerClient';
import { crazyGames } from '../sdk/CrazyGamesSDK';

export interface EngineCallbacks {
  onSnapshot: (snap: MatchSnapshot, localSide: PlayerSide) => void;
  onEvent: (event: GameEvent) => void;
  onPauseToggle: () => void;
  onMatchEnd: (snap: MatchSnapshot, localSide: PlayerSide) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private arena: ArenaRefs;
  private players: [PlayerRig, PlayerRig];
  private ballRig: BallRig;
  private particles: ParticleSystem;
  private audio: AudioEngine;
  private input: InputController;
  private ai = new AIController('medium', 1);
  private rapier = new RapierPhysicsWorld();
  private callbacks: EngineCallbacks;

  private snap: MatchSnapshot;
  private mode: GameMode = 'singleplayer';
  private localSide: PlayerSide = 0;
  private settings: GameSettings;
  private mpClient: MultiplayerClient | null = null;
  private running = false;
  private paused = false;
  private inMenuOrbit = true;
  private rafId = 0;
  private lastFrameMs = 0;
  private accumulator = 0;
  private elapsedTime = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private lastSnapshotPushMs = 0;
  private networkSendTimer = 0;
  private matchEndSent = false;

  constructor(container: HTMLElement, settings: GameSettings, callbacks: EngineCallbacks) {
    this.container = container;
    this.settings = settings;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#9bd6f2', 32, 95);

    this.camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      180
    );
    this.camera.position.set(0, 10.6, 15.6);
    this.camera.lookAt(0, 0.5, -1.2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: settings.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      settings.quality === 'high'
        ? Math.min(window.devicePixelRatio, 2)
        : settings.quality === 'medium'
        ? Math.min(window.devicePixelRatio, 1.35)
        : 1
    );
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = settings.quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // Sunlit outdoor lighting
    const hemi = new THREE.HemisphereLight('#bae6fd', '#0f766e', 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fffbeb', 1.9);
    sun.position.set(14, 24, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 55;
    const d = 16;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight('#38bdf8', 0.55);
    rim.position.set(-12, 8, -14);
    this.scene.add(rim);

    // Arena, Entities, VFX, Audio, Controls
    this.arena = buildArena(this.scene);
    this.players = [new PlayerRig(true, settings.colorIndex), new PlayerRig(false, (settings.colorIndex + 1) % 4)];
    this.scene.add(this.players[0].root);
    this.scene.add(this.players[1].root);
    this.ballRig = new BallRig(this.scene);
    this.particles = new ParticleSystem(this.scene);
    this.audio = new AudioEngine();
    this.input = new InputController({
      onPauseToggle: () => {
        if (!this.inMenuOrbit) this.callbacks.onPauseToggle();
      },
      onFirstGesture: () => {
        this.audio.unlock();
      },
    });
    this.input.setEnabled(false);

    this.snap = createMatchSnapshot(settings.playerName, 'ACE BOT', false, settings.colorIndex, 1);
    this.players[0].snapTo(this.snap.players[0]);
    this.players[1].snapTo(this.snap.players[1]);

    void this.rapier.init();

    window.addEventListener('resize', this.handleResize);
    this.lastFrameMs = performance.now();
    this.running = true;
    this.loop(this.lastFrameMs);
  }

  get audioEngine(): AudioEngine {
    return this.audio;
  }

  applySettings(settings: GameSettings): void {
    this.settings = settings;
    this.audio.setVolumes(
      settings.sfxVolume,
      settings.musicVolume,
      settings.sfxMuted,
      settings.musicMuted
    );
    this.renderer.shadowMap.enabled = settings.quality !== 'low';
    this.renderer.setPixelRatio(
      settings.quality === 'high'
        ? Math.min(window.devicePixelRatio, 2)
        : settings.quality === 'medium'
        ? Math.min(window.devicePixelRatio, 1.35)
        : 1
    );
  }

  setMenuOrbit(active: boolean): void {
    this.inMenuOrbit = active;
    this.input.setEnabled(!active && !this.paused);
    if (active) {
      this.paused = false;
      this.mpClient = null;
      this.snap = createMatchSnapshot(
        this.settings.playerName,
        'ARENA PRO',
        false,
        this.settings.colorIndex,
        (this.settings.colorIndex + 1) % 4
      );
      this.ballRig.resetTrail();
      this.players[0].snapTo(this.snap.players[0]);
      this.players[1].snapTo(this.snap.players[1]);
      crazyGames.gameplayStop();
    }
  }

  startSingleplayer(difficulty: AIDifficulty, practiceMode = false): void {
    this.mode = practiceMode ? 'practice' : 'singleplayer';
    this.mpClient = null;
    this.localSide = 0;
    this.input.setSide(0);
    this.ai = new AIController(difficulty, 1);
    const botLabel = practiceMode
      ? 'COACH BOT'
      : difficulty === 'easy'
      ? 'ROOKIE BOT'
      : difficulty === 'medium'
      ? 'PRO BOT'
      : 'CHAMP BOT';
    const oppColor = (this.settings.colorIndex + 1) % 4;
    this.snap = createMatchSnapshot(
      this.settings.playerName || 'PLAYER 1',
      botLabel,
      practiceMode,
      this.settings.colorIndex,
      oppColor
    );
    this.paused = false;
    this.inMenuOrbit = false;
    this.matchEndSent = false;
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.ballRig.resetTrail();
    this.players[0].snapTo(this.snap.players[0]);
    this.players[1].snapTo(this.snap.players[1]);
    this.input.setEnabled(true);
    this.audio.unlock();
    this.callbacks.onSnapshot(this.cloneSnap(), 0);
    crazyGames.gameplayStart();
  }

  attachMultiplayer(mpClient: MultiplayerClient): void {
    this.mode = 'multiplayer';
    this.mpClient = mpClient;
    this.localSide = mpClient.localSide;
    this.input.setSide(this.localSide);
    this.inMenuOrbit = false;
    this.paused = false;
    this.matchEndSent = false;
    this.ballRig.resetTrail();
    this.input.setEnabled(true);
    this.audio.unlock();
    crazyGames.gameplayStart();
  }

  applyServerSnapshot(snap: MatchSnapshot, localSide: PlayerSide): void {
    this.localSide = localSide;
    this.input.setSide(localSide);
    const prevPhase = this.snap.phase;
    this.snap = snap;
    if (prevPhase !== 'serving' && snap.phase === 'serving') {
      this.ballRig.resetTrail();
    }
    this.callbacks.onSnapshot(snap, localSide);
    if (snap.phase === 'finished' && !this.matchEndSent) {
      this.matchEndSent = true;
      this.callbacks.onMatchEnd(snap, localSide);
      crazyGames.gameplayStop();
    } else if (snap.phase !== 'finished') {
      this.matchEndSent = false;
    }
  }

  handleExternalEvent(ev: GameEvent): void {
    this.processEvent(ev);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.input.setEnabled(!paused && !this.inMenuOrbit);
    if (paused) {
      crazyGames.gameplayStop();
    } else if (!this.inMenuOrbit) {
      crazyGames.gameplayStart();
    }
  }

  triggerTouchShot(shotType: ShotType): void {
    this.input.triggerTouchShot(shotType);
  }

  triggerTouchDash(): void {
    this.input.triggerTouchDash();
  }

  private processEvent(ev: GameEvent): void {
    this.callbacks.onEvent(ev);

    if (ev.type === 'hit') {
      const st = ev.shotType ?? 'normal';
      const cfg = SHOT_CONFIG[st] ?? SHOT_CONFIG.normal;
      this.audio.playPaddleHit(st);
      this.particles.burst(
        ev.x ?? 0,
        ev.y ?? 1,
        ev.z ?? 0,
        cfg.color,
        st === 'smash' ? 22 : st === 'power' ? 16 : 10,
        st === 'smash' ? 7.8 : 4.8
      );
      if (st === 'smash') {
        this.hitstopTimer = 0.045;
        if (this.settings.cameraShake) this.shakeIntensity = Math.max(this.shakeIntensity, 0.34);
      } else if (st === 'power') {
        if (this.settings.cameraShake) this.shakeIntensity = Math.max(this.shakeIntensity, 0.16);
      }
    } else if (ev.type === 'bounce') {
      this.audio.playBounce(ev.speed ?? 6);
      this.ballRig.spawnBounceRing(ev.x ?? 0, ev.z ?? 0, '#e6ff2e');
      this.particles.burst(ev.x ?? 0, 0.08, ev.z ?? 0, '#e2e8f0', 6, 2.4);
    } else if (ev.type === 'net') {
      this.audio.playNetHit();
      this.arena.pulseNet(1.0);
      this.particles.burst(ev.x ?? 0, ev.y ?? 0.85, 0, '#f8fafc', 9, 3.2);
      if (this.settings.cameraShake) this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
    } else if (ev.type === 'dash') {
      this.audio.playDash();
      this.particles.burst(ev.x ?? 0, 0.15, ev.z ?? 0, '#bae6fd', 8, 2.8, 4);
    } else if (ev.type === 'point') {
      const won = ev.scorer === this.localSide;
      this.audio.playPoint(won);
      if (this.settings.cameraShake) this.shakeIntensity = Math.max(this.shakeIntensity, 0.12);
    } else if (ev.type === 'match_end') {
      const victory = ev.side === this.localSide;
      this.audio.playMatchEnd(victory);
      if (victory) {
        this.particles.confetti(0, this.localSide === 0 ? 4 : -4);
        crazyGames.happytime();
      }
    }
  }

  private loop = (nowMs: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.elapsedTime += rawDt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.updateCamera(rawDt);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (!this.inMenuOrbit) {
      if (this.mode === 'multiplayer' && this.mpClient?.isConnected) {
        this.networkSendTimer += rawDt;
        const sampled = this.input.sample();
        // Send immediately on shot/dash, or at 30Hz for movement
        if (sampled.shot || sampled.dash || this.networkSendTimer >= 1 / 30) {
          this.mpClient.sendInput(sampled);
          this.networkSendTimer = 0;
        }
      } else if (!this.paused) {
        // Singleplayer / Practice fixed-timestep simulation
        this.accumulator += rawDt;
        let steps = 0;
        while (this.accumulator >= PHYSICS.FIXED_DT && steps < PHYSICS.MAX_SUBSTEPS) {
          const playerIn = this.input.sample();
          const aiIn = this.ai.update(this.snap, PHYSICS.FIXED_DT);
          const events = stepMatchSimulation(this.snap, [playerIn, aiIn], PHYSICS.FIXED_DT);
          this.rapier.syncAndStep(this.snap.ball, PHYSICS.FIXED_DT);
          for (const ev of events) {
            this.processEvent(ev);
          }
          if (this.snap.phase === 'finished' && !this.matchEndSent) {
            this.matchEndSent = true;
            this.callbacks.onSnapshot(this.cloneSnap(), 0);
            this.callbacks.onMatchEnd(this.cloneSnap(), 0);
            crazyGames.gameplayStop();
          }
          this.accumulator -= PHYSICS.FIXED_DT;
          steps++;
        }

        // Push UI snapshot at ~20Hz
        if (nowMs - this.lastSnapshotPushMs >= 50) {
          this.lastSnapshotPushMs = nowMs;
          this.callbacks.onSnapshot(this.cloneSnap(), 0);
        }
      }
    }

    // Update 3D visual entities
    const celebrating0 = this.snap.phase === 'point' && this.snap.lastScorer === 0;
    const celebrating1 = this.snap.phase === 'point' && this.snap.lastScorer === 1;
    const interp = this.mode === 'multiplayer' ? 16 : 26;

    this.players[0].update(this.snap.players[0], rawDt, interp, celebrating0);
    this.players[1].update(this.snap.players[1], rawDt, interp, celebrating1);
    this.ballRig.update(
      this.snap.ball,
      rawDt,
      !this.inMenuOrbit && this.settings.showLandingMarker,
      this.mode === 'multiplayer' ? 20 : 32
    );
    this.particles.update(rawDt);
    this.arena.update(this.elapsedTime);
    this.updateCamera(rawDt);

    this.renderer.render(this.scene, this.camera);
  };

  private updateCamera(dt: number): void {
    const camPos = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();

    if (this.inMenuOrbit) {
      // Sweeping hero camera showcasing the sunlit outdoor pickleball stadium
      const a = this.elapsedTime * 0.16;
      camPos.set(Math.sin(a) * 14.5, 8.6 + Math.sin(a * 0.7) * 0.8, Math.cos(a) * 14.5);
      lookTarget.set(0, 0.9, 0);
    } else {
      // Broadcast elevated camera angled from local player's side
      const zSign = this.localSide === 0 ? 1 : -1;
      const localP = this.snap.players[this.localSide];
      const ball = this.snap.ball;

      const focusX = (localP.x * 0.42 + ball.x * 0.25) * 0.65;
      const focusZ = ball.z * 0.14 * zSign;
      const serveZoom = this.snap.phase === 'serving' ? -1.1 : 0;

      camPos.set(focusX * 0.78, 9.7, zSign * (14.4 + serveZoom) + focusZ * 0.35);
      lookTarget.set(focusX * 0.55, 0.45, -zSign * 1.15);
    }

    const blend = Math.min(1, 5.2 * dt);
    this.camera.position.lerp(camPos, blend);

    // Camera shake decay
    if (this.shakeIntensity > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.6;
      this.shakeIntensity *= Math.pow(0.06, dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.lookAt(lookTarget);
  }

  private cloneSnap(): MatchSnapshot {
    return {
      ...this.snap,
      players: [
        { ...this.snap.players[0], stats: { ...this.snap.players[0].stats } },
        { ...this.snap.players[1], stats: { ...this.snap.players[1].stats } },
      ],
      ball: { ...this.snap.ball, bouncesOnSide: [...this.snap.ball.bouncesOnSide] as [number, number] },
    };
  }

  private handleResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.dispose();
    this.audio.dispose();
    this.particles.dispose();
    this.rapier.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
