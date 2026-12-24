import * as THREE from 'three';
import { PHYSICS, SHOT_CONFIG } from '@shared/constants';
import { createMatchSnapshot } from '@shared/rules';
import { stepMatchSimulation, updatePlayer } from '@shared/simulation';
import {
  AIDifficulty,
  GameEvent,
  GameMode,
  GameSettings,
  MatchSnapshot,
  PlayerInput,
  PlayerSide,
  PlayerState,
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

interface PendingInput {
  seq: number;
  input: PlayerInput;
  dt: number;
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
  private lastUiHash = '';
  private networkSendTimer = 0;
  private matchEndSent = false;

  // Client-side prediction & reconciliation state for online multiplayer
  private inputSeq = 0;
  private pendingInputs: PendingInput[] = [];
  private predictedLocal: PlayerState | null = null;
  private lastSentMoveX = 0;
  private lastSentMoveZ = 0;
  private remoteTargetPos: { x: number; z: number; vx: number; vz: number } = {
    x: 0,
    z: -5,
    vx: 0,
    vz: 0,
  };
  private lastServerTick = 0;
  private tmpCamPos = new THREE.Vector3();
  private tmpLookTarget = new THREE.Vector3();
  private sunLight: THREE.DirectionalLight;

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
    this.renderer.setPixelRatio(this.getPixelRatio(settings.quality));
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
    const smSize = settings.quality === 'high' ? 2048 : 1024;
    sun.shadow.mapSize.set(smSize, smSize);
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 55;
    const d = 16;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
    this.sunLight = sun;

    const rim = new THREE.DirectionalLight('#38bdf8', 0.55);
    rim.position.set(-12, 8, -14);
    this.scene.add(rim);

    // Arena, Entities, VFX, Audio, Controls
    this.arena = buildArena(this.scene);
    this.players = [
      new PlayerRig(true, settings.colorIndex),
      new PlayerRig(false, (settings.colorIndex + 1) % 4),
    ];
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
    this.input.setKeyBindings(settings.keyBindings);
    this.input.setEnabled(false);

    this.snap = createMatchSnapshot(settings.playerName, 'ACE BOT', false, settings.colorIndex, 1);
    this.players[0].snapTo(this.snap.players[0]);
    this.players[1].snapTo(this.snap.players[1]);
    this.ballRig.snapTo(this.snap.ball);

    void this.rapier.init();

    window.addEventListener('resize', this.handleResize);
    this.lastFrameMs = performance.now();
    this.running = true;
    this.loop(this.lastFrameMs);
  }

  private getPixelRatio(quality: GameSettings['quality']): number {
    if (quality === 'high') return Math.min(window.devicePixelRatio, 2);
    if (quality === 'medium') return Math.min(window.devicePixelRatio, 1.35);
    return 1;
  }

  get audioEngine(): AudioEngine {
    return this.audio;
  }

  applySettings(settings: GameSettings): void {
    const prevQuality = this.settings.quality;
    this.settings = settings;
    this.input.setKeyBindings(settings.keyBindings);
    this.audio.setVolumes(
      settings.sfxVolume,
      settings.musicVolume,
      settings.sfxMuted,
      settings.musicMuted
    );
    if (prevQuality !== settings.quality) {
      this.renderer.shadowMap.enabled = settings.quality !== 'low';
      this.renderer.setPixelRatio(this.getPixelRatio(settings.quality));
      const smSize = settings.quality === 'high' ? 2048 : 1024;
      if (this.sunLight.shadow.mapSize.x !== smSize) {
        this.sunLight.shadow.mapSize.set(smSize, smSize);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  setMenuOrbit(active: boolean): void {
    this.inMenuOrbit = active;
    this.input.setEnabled(!active && !this.paused);
    if (active) {
      this.paused = false;
      this.mpClient = null;
      this.predictedLocal = null;
      this.pendingInputs = [];
      this.accumulator = 0;
      this.hitstopTimer = 0;
      this.shakeIntensity = 0;
      this.particles.clear();
      this.ballRig.clearEffects();
      this.snap = createMatchSnapshot(
        this.settings.playerName,
        'ARENA PRO',
        false,
        this.settings.colorIndex,
        (this.settings.colorIndex + 1) % 4
      );
      this.players[0].snapTo(this.snap.players[0]);
      this.players[1].snapTo(this.snap.players[1]);
      this.ballRig.snapTo(this.snap.ball);
      crazyGames.gameplayStop();
    }
  }

  startSingleplayer(difficulty: AIDifficulty, practiceMode = false): void {
    this.mode = practiceMode ? 'practice' : 'singleplayer';
    this.mpClient = null;
    this.predictedLocal = null;
    this.pendingInputs = [];
    this.localSide = 0;
    this.input.setSide(0);
    this.input.clearState();
    this.input.setEnabled(true);

    this.ai.setDifficulty(difficulty);
    this.ai.reset();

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

    // Complete match-state & timing reset (fixes single-player rematch carryover!)
    this.paused = false;
    this.inMenuOrbit = false;
    this.matchEndSent = false;
    this.accumulator = 0;
    this.lastFrameMs = performance.now();
    this.lastSnapshotPushMs = 0;
    this.lastUiHash = '';
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;

    this.particles.clear();
    this.ballRig.clearEffects();
    this.players[0].snapTo(this.snap.players[0]);
    this.players[1].snapTo(this.snap.players[1]);
    this.ballRig.snapTo(this.snap.ball);

    this.audio.unlock();
    this.pushUiSnapshot(this.cloneSnap(), 0, true);
    crazyGames.gameplayStart();
  }

  attachMultiplayer(mpClient: MultiplayerClient): void {
    this.mode = 'multiplayer';
    this.mpClient = mpClient;
    this.localSide = mpClient.localSide;
    this.input.setSide(this.localSide);
    this.input.clearState();
    this.input.setEnabled(true);
    this.inMenuOrbit = false;
    this.paused = false;
    this.matchEndSent = false;
    this.inputSeq = 0;
    this.pendingInputs = [];
    this.predictedLocal = null;
    this.lastServerTick = 0;
    this.lastSentMoveX = 0;
    this.lastSentMoveZ = 0;
    this.lastUiHash = '';
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.particles.clear();
    this.ballRig.clearEffects();
    this.audio.unlock();
    crazyGames.gameplayStart();
  }

  applyServerSnapshot(snap: MatchSnapshot, localSide: PlayerSide, serverTick = 0): void {
    // Discard stale out-of-order snapshots
    if (serverTick > 0 && serverTick < this.lastServerTick && snap.phase === 'rally') {
      return;
    }
    this.lastServerTick = serverTick;
    this.localSide = localSide;
    this.input.setSide(localSide);

    const prevPhase = this.snap.phase;
    const prevServer = this.snap.server;
    this.snap = snap;

    // Reset trail/prediction cleanly when a new serve begins
    if ((prevPhase !== 'serving' && snap.phase === 'serving') || prevPhase === 'countdown') {
      this.ballRig.resetTrail();
      if (snap.phase === 'serving' && prevServer !== snap.server) {
        this.ballRig.snapTo(snap.ball);
      }
      this.pendingInputs = [];
      this.predictedLocal = { ...snap.players[localSide], stats: { ...snap.players[localSide].stats } };
    }

    // Reconcile local player predicted position against authoritative server state
    const authLocal = snap.players[localSide];
    const ackSeq = authLocal.lastInputSeq ?? 0;
    if (this.pendingInputs.length > 0 && ackSeq > 0) {
      this.pendingInputs = this.pendingInputs.filter((item) => item.seq > ackSeq);
    }

    if (!this.predictedLocal || snap.phase === 'waiting' || snap.phase === 'finished') {
      this.predictedLocal = { ...authLocal, stats: { ...authLocal.stats } };
    } else {
      // Replay unacknowledged inputs on top of authoritative position
      const reconciled: PlayerState = { ...authLocal, stats: { ...authLocal.stats } };
      const isServer = snap.server === localSide;
      for (let i = 0; i < this.pendingInputs.length; i++) {
        const pi = this.pendingInputs[i];
        updatePlayer(reconciled, pi.input, pi.dt, snap.phase, isServer);
      }
      const errDist = Math.hypot(
        reconciled.x - this.predictedLocal.x,
        reconciled.z - this.predictedLocal.z
      );
      if (errDist > 2.2) {
        // Large desync (e.g., reset/serve warp): snap cleanly
        this.predictedLocal.x = reconciled.x;
        this.predictedLocal.z = reconciled.z;
      } else if (errDist > 0.04) {
        // Smooth gentle correction eliminates jitter/rubber-banding
        this.predictedLocal.x += (reconciled.x - this.predictedLocal.x) * 0.28;
        this.predictedLocal.z += (reconciled.z - this.predictedLocal.z) * 0.28;
      }
      this.predictedLocal.vx = reconciled.vx;
      this.predictedLocal.vz = reconciled.vz;
      this.predictedLocal.dashTimer = authLocal.dashTimer;
      this.predictedLocal.dashCooldown = authLocal.dashCooldown;
      this.predictedLocal.swingTimer = Math.max(this.predictedLocal.swingTimer, authLocal.swingTimer);
      this.predictedLocal.swingCooldown = authLocal.swingCooldown;
      this.predictedLocal.score = authLocal.score;
      this.predictedLocal.lastShotType = authLocal.lastShotType;
    }

    // Track remote player target for velocity-assisted smooth interpolation
    const remoteSide: PlayerSide = localSide === 0 ? 1 : 0;
    const remote = snap.players[remoteSide];
    this.remoteTargetPos.x = remote.x;
    this.remoteTargetPos.z = remote.z;
    this.remoteTargetPos.vx = remote.vx;
    this.remoteTargetPos.vz = remote.vz;

    this.pushUiSnapshot(snap, localSide, false);

    if (snap.phase === 'finished' && !this.matchEndSent) {
      this.matchEndSent = true;
      this.pushUiSnapshot(snap, localSide, true);
      this.callbacks.onMatchEnd(snap, localSide);
      crazyGames.gameplayStop();
    } else if (snap.phase !== 'finished') {
      this.matchEndSent = false;
    }
  }

  private pushUiSnapshot(snap: MatchSnapshot, localSide: PlayerSide, force: boolean): void {
    const me = snap.players[localSide];
    const opp = snap.players[localSide === 0 ? 1 : 0];
    const dashStep = Math.round((1 - Math.min(1, me.dashCooldown / 1.35)) * 20);
    const timerSec = snap.phase === 'countdown' ? Math.max(1, Math.ceil(snap.phaseTimer)) : 0;
    const hash = `${snap.phase}|${timerSec}|${me.score}|${opp.score}|${snap.server}|${snap.rallyCount}|${snap.callout}|${dashStep}|${me.rematchReady}|${opp.rematchReady}|${me.name}|${opp.name}|${opp.connected}`;
    if (force || hash !== this.lastUiHash) {
      this.lastUiHash = hash;
      this.callbacks.onSnapshot(snap, localSide);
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
      this.lastFrameMs = performance.now();
      crazyGames.gameplayStart();
    }
  }

  setTouchMove(x: number, z: number, active: boolean): void {
    this.input.setTouchMove(x, z, active);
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
      this.ballRig.triggerImpactSquash('z');
      this.particles.burst(
        ev.x ?? 0,
        ev.y ?? 1,
        ev.z ?? 0,
        cfg.color,
        st === 'smash' ? 20 : st === 'power' ? 14 : 9,
        st === 'smash' ? 7.6 : 4.6
      );
      if (st === 'smash') {
        this.hitstopTimer = 0.042;
        if (this.settings.cameraShake) this.shakeIntensity = Math.max(this.shakeIntensity, 0.32);
      } else if (st === 'power') {
        if (this.settings.cameraShake) this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
      }
    } else if (ev.type === 'bounce') {
      this.audio.playBounce(ev.speed ?? 6);
      this.ballRig.triggerImpactSquash('y');
      this.ballRig.spawnBounceRing(ev.x ?? 0, ev.z ?? 0, '#e6ff2e');
      this.particles.burst(ev.x ?? 0, 0.08, ev.z ?? 0, '#e2e8f0', 5, 2.2);
    } else if (ev.type === 'net') {
      this.audio.playNetHit();
      this.arena.pulseNet(1.0);
      this.particles.burst(ev.x ?? 0, ev.y ?? 0.85, 0, '#f8fafc', 8, 3.0);
      if (this.settings.cameraShake) this.shakeIntensity = Math.max(this.shakeIntensity, 0.13);
    } else if (ev.type === 'dash') {
      this.audio.playDash();
      this.particles.burst(ev.x ?? 0, 0.15, ev.z ?? 0, '#bae6fd', 7, 2.7, 4);
    } else if (ev.type === 'point') {
      const won = ev.scorer === this.localSide;
      this.audio.playPoint(won);
      if (this.settings.cameraShake) this.shakeIntensity = Math.max(this.shakeIntensity, 0.11);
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
        this.stepMultiplayerClient(rawDt);
      } else if (this.mode !== 'multiplayer' && !this.paused) {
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
            this.pushUiSnapshot(this.cloneSnap(), 0, true);
            this.callbacks.onMatchEnd(this.cloneSnap(), 0);
            crazyGames.gameplayStop();
          }
          this.accumulator -= PHYSICS.FIXED_DT;
          steps++;
        }

        // Only update React UI when visible HUD values actually change (or gentle 10Hz refresh)
        if (nowMs - this.lastSnapshotPushMs >= 100) {
          this.lastSnapshotPushMs = nowMs;
          this.pushUiSnapshot(this.cloneSnap(), 0, false);
        }
      }
    }

    // Update 3D visual entities
    const celebrating0 = this.snap.phase === 'point' && this.snap.lastScorer === 0;
    const celebrating1 = this.snap.phase === 'point' && this.snap.lastScorer === 1;

    if (this.mode === 'multiplayer' && this.predictedLocal) {
      const localRig = this.players[this.localSide];
      const remoteSide: PlayerSide = this.localSide === 0 ? 1 : 0;
      const remoteRig = this.players[remoteSide];
      const remoteState = this.snap.players[remoteSide];

      // Zero-lag local predicted movement
      localRig.update(
        this.predictedLocal,
        rawDt,
        34,
        this.snap.phase === 'point' && this.snap.lastScorer === this.localSide
      );

      // Gentle velocity-assisted dead-reckoning for remote player
      remoteRig.update(
        {
          ...remoteState,
          x: this.remoteTargetPos.x,
          z: this.remoteTargetPos.z,
        },
        rawDt,
        18,
        this.snap.phase === 'point' && this.snap.lastScorer === remoteSide
      );
    } else {
      this.players[0].update(this.snap.players[0], rawDt, 28, celebrating0);
      this.players[1].update(this.snap.players[1], rawDt, 28, celebrating1);
    }

    this.ballRig.update(
      this.snap.ball,
      rawDt,
      !this.inMenuOrbit && this.settings.showLandingMarker,
      this.mode === 'multiplayer' ? 30 : 34
    );
    this.particles.update(rawDt);
    this.arena.update(this.elapsedTime);
    this.updateCamera(rawDt);

    this.renderer.render(this.scene, this.camera);
  };

  private stepMultiplayerClient(dt: number): void {
    const sampled = this.input.sample();
    const moveChanged =
      Math.abs(sampled.moveX - this.lastSentMoveX) > 0.04 ||
      Math.abs(sampled.moveZ - this.lastSentMoveZ) > 0.04;
    const isMoving = Math.abs(sampled.moveX) > 0.02 || Math.abs(sampled.moveZ) > 0.02;

    this.networkSendTimer += dt;
    const shouldSend =
      Boolean(sampled.shot) ||
      sampled.dash ||
      moveChanged ||
      (isMoving && this.networkSendTimer >= 1 / 25);

    if (shouldSend) {
      this.inputSeq += 1;
      sampled.seq = this.inputSeq;
      this.mpClient!.sendInput(sampled);
      this.lastSentMoveX = sampled.moveX;
      this.lastSentMoveZ = sampled.moveZ;
      this.networkSendTimer = 0;

      if (this.predictedLocal && (this.snap.phase === 'rally' || this.snap.phase === 'serving' || this.snap.phase === 'point')) {
        this.pendingInputs.push({ seq: this.inputSeq, input: sampled, dt });
        if (this.pendingInputs.length > 45) this.pendingInputs.shift();
      }
    }

    // Immediate frame-0 local player prediction
    if (
      this.predictedLocal &&
      !this.paused &&
      (this.snap.phase === 'rally' || this.snap.phase === 'serving' || this.snap.phase === 'point')
    ) {
      updatePlayer(
        this.predictedLocal,
        sampled,
        dt,
        this.snap.phase,
        this.snap.server === this.localSide
      );
      if (sampled.shot && this.predictedLocal.swingCooldown <= 0) {
        this.predictedLocal.swingTimer = PHYSICS.SWING_DURATION;
        this.predictedLocal.lastShotType = sampled.shot;
      }
    }

    // Lightweight ballistic extrapolation for ball between 30Hz server patches
    if (this.snap.phase === 'rally' && this.snap.ball.inPlay) {
      const b = this.snap.ball;
      const drag = Math.max(0, 1 - PHYSICS.AIR_DRAG * dt);
      b.vx *= drag;
      b.vz *= drag;
      b.vy -= PHYSICS.GRAVITY * dt;
      b.x += b.vx * dt;
      b.y = Math.max(PHYSICS.BALL_RADIUS, b.y + b.vy * dt);
      b.z += b.vz * dt;
    }

    // Gentle dead-reckoning for remote opponent between patches
    if (this.snap.phase === 'rally' || this.snap.phase === 'serving') {
      const remoteSide: PlayerSide = this.localSide === 0 ? 1 : 0;
      const remote = this.snap.players[remoteSide];
      this.remoteTargetPos.x = Math.max(
        -4.8,
        Math.min(4.8, this.remoteTargetPos.x + remote.vx * dt * 0.55)
      );
      this.remoteTargetPos.z += remote.vz * dt * 0.55;
    }
  }

  private updateCamera(dt: number): void {
    const camPos = this.tmpCamPos;
    const lookTarget = this.tmpLookTarget;

    if (this.inMenuOrbit) {
      const a = this.elapsedTime * 0.16;
      camPos.set(Math.sin(a) * 14.5, 8.6 + Math.sin(a * 0.7) * 0.8, Math.cos(a) * 14.5);
      lookTarget.set(0, 0.9, 0);
    } else {
      const zSign = this.localSide === 0 ? 1 : -1;
      const localP =
        this.mode === 'multiplayer' && this.predictedLocal
          ? this.predictedLocal
          : this.snap.players[this.localSide];
      const ball = this.snap.ball;

      // Keep both players and court comfortably framed on portrait mobile too
      const aspect = this.camera.aspect;
      const portraitZoomOut = aspect < 0.85 ? (0.85 - aspect) * 9.5 : 0;

      const focusX = (localP.x * 0.42 + ball.x * 0.25) * 0.65;
      const focusZ = ball.z * 0.14 * zSign;
      const serveZoom = this.snap.phase === 'serving' ? -1.0 : 0;

      camPos.set(
        focusX * 0.78,
        9.7 + portraitZoomOut * 0.62,
        zSign * (14.4 + serveZoom + portraitZoomOut) + focusZ * 0.32
      );
      lookTarget.set(focusX * 0.55, 0.45, -zSign * 1.15);
    }

    const blend = Math.min(1, 5.6 * dt);
    this.camera.position.lerp(camPos, blend);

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
