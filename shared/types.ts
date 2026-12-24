export type GameMode = 'singleplayer' | 'practice' | 'multiplayer';
export type AIDifficulty = 'easy' | 'medium' | 'hard';
export type PlayerSide = 0 | 1; // 0 = near side (+Z), 1 = far side (-Z)
export type ShotType = 'normal' | 'power' | 'lob' | 'drop' | 'smash' | 'serve';

export type MatchPhase =
  | 'waiting'
  | 'countdown'
  | 'serving'
  | 'rally'
  | 'point'
  | 'finished';

export type UIScreen =
  | 'main_menu'
  | 'mode_select'
  | 'difficulty_select'
  | 'multiplayer_menu'
  | 'quick_match'
  | 'private_room'
  | 'join_room'
  | 'loading'
  | 'game'
  | 'pause'
  | 'results'
  | 'settings';

export type FaultReason =
  | 'out'
  | 'net'
  | 'double_bounce'
  | 'kitchen_volley'
  | 'serve_fault'
  | 'winner';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerInput {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  dash: boolean;
  shot: ShotType | null;
  aimX?: number; // optional normalized target X (-1..1)
  aimZ?: number; // optional depth factor (0..1)
  seq?: number;
}

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface KeyBindings {
  moveUp: string;
  moveDown: string;
  moveLeft: string;
  moveRight: string;
  shotNormal: string;
  shotPower: string;
  shotLob: string;
  shotDrop: string;
  dash: string;
  pause: string;
}

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  moveUp: 'KeyW',
  moveDown: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  shotNormal: 'Space',
  shotPower: 'KeyF',
  shotLob: 'KeyE',
  shotDrop: 'KeyQ',
  dash: 'ShiftLeft',
  pause: 'Escape',
};

export interface PlayerState {
  id: string;
  name: string;
  side: PlayerSide;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facingX: number;
  facingZ: number;
  dashTimer: number;
  dashCooldown: number;
  swingTimer: number;
  swingCooldown: number;
  lastShotType: ShotType;
  lastInputSeq?: number;
  score: number;
  colorIndex: number;
  connected: boolean;
  rematchReady: boolean;
  stats: PlayerMatchStats;
}

export interface PlayerMatchStats {
  winners: number;
  smashes: number;
  aces: number;
  longestRally: number;
  shotsHit: number;
}

export interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  lastHitter: PlayerSide | -1;
  lastShotType: ShotType;
  bouncesOnSide: [number, number];
  totalBouncesThisShot: number;
  shotNumberInRally: number;
  inPlay: boolean;
  hitNetThisShot: boolean;
  targetX: number;
  targetZ: number;
}

export interface GameEvent {
  type:
    | 'hit'
    | 'bounce'
    | 'net'
    | 'dash'
    | 'point'
    | 'serve_ready'
    | 'match_end'
    | 'countdown'
    | 'kitchen_warning';
  x?: number;
  y?: number;
  z?: number;
  side?: PlayerSide;
  shotType?: ShotType;
  reason?: FaultReason;
  scorer?: PlayerSide;
  callout?: string;
  rally?: number;
  speed?: number;
  timestamp: number;
}

export interface MatchSnapshot {
  phase: MatchPhase;
  phaseTimer: number;
  server: PlayerSide;
  serveSide: 'right' | 'left';
  rallyCount: number;
  longestRally: number;
  winner: PlayerSide | -1;
  lastScorer: PlayerSide | -1;
  lastReason: FaultReason | '';
  callout: string;
  players: [PlayerState, PlayerState];
  ball: BallState;
  practiceMode: boolean;
}

export interface GameSettings {
  playerName: string;
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
  musicMuted: boolean;
  sfxMuted: boolean;
  cameraShake: boolean;
  showLandingMarker: boolean;
  quality: 'low' | 'medium' | 'high';
  colorIndex: number;
  keyBindings: KeyBindings;
}

export interface RoomInfo {
  roomId: string;
  roomCode: string;
  isPrivate: boolean;
  playerCount: number;
  maxPlayers: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  playerName: 'PLAYER 1',
  sfxVolume: 0.78,
  musicVolume: 0.28,
  musicMuted: false,
  sfxMuted: false,
  cameraShake: true,
  showLandingMarker: true,
  quality: 'high',
  colorIndex: 0,
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
};
