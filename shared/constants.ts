export const COURT = {
  /** Total court length along Z axis (meters) */
  LENGTH: 13.41,
  HALF_LENGTH: 6.705,
  /** Total court width along X axis (meters) */
  WIDTH: 6.1,
  HALF_WIDTH: 3.05,
  /** Non-Volley Zone (Kitchen) distance from net */
  KITCHEN_DEPTH: 2.13,
  /** Net dimensions */
  NET_HEIGHT_CENTER: 0.864,
  NET_HEIGHT_POST: 0.914,
  NET_POST_OFFSET: 0.28,
  /** Playable apron / movement boundary */
  MOVE_BOUND_X: 4.8,
  MOVE_BOUND_Z_MIN: 0.62,
  MOVE_BOUND_Z_MAX: 8.6,
  /** Line thickness */
  LINE_WIDTH: 0.055,
  /** Outer apron dimensions */
  APRON_WIDTH: 12.2,
  APRON_LENGTH: 20.6,
} as const;

export const PHYSICS = {
  GRAVITY: 18.2, // Slightly snappier than real gravity for crisp arcade rally pace
  BALL_RADIUS: 0.095, // Slightly oversized for clear visual readability in 3D broadcast view
  BALL_VISUAL_RADIUS: 0.115,
  AIR_DRAG: 0.14,
  BOUNCE_RESTITUTION: 0.66,
  BOUNCE_FRICTION: 0.89,
  NET_RESTITUTION: 0.22,
  PLAYER_RADIUS: 0.42,
  PLAYER_SPEED: 7.4,
  PLAYER_ACCEL: 38.0,
  PLAYER_DECEL: 30.0,
  DASH_SPEED: 15.2,
  DASH_DURATION: 0.17,
  DASH_COOLDOWN: 1.35,
  HIT_RADIUS_XZ: 1.38,
  HIT_HEIGHT_MIN: 0.04,
  HIT_HEIGHT_MAX: 2.45,
  SWING_DURATION: 0.24,
  SWING_COOLDOWN: 0.22,
  FIXED_DT: 1 / 60,
  MAX_SUBSTEPS: 3,
} as const;

export const MATCH = {
  WIN_SCORE: 11,
  WIN_MARGIN: 2,
  MAX_SERVE_WAIT: 2.5,
  POINT_CELEBRATION_TIME: 1.65,
  READY_COUNTDOWN: 2.6,
  DISCONNECT_RECONNECT_SECONDS: 25,
  MAX_BALL_BOUNCES_BEFORE_FAULT: 2,
} as const;

export const SHOT_CONFIG = {
  normal: {
    flightTimeMin: 0.62,
    flightTimeMax: 0.92,
    speedMultiplier: 1.0,
    minClearance: 0.42,
    color: '#fef08a',
  },
  power: {
    flightTimeMin: 0.46,
    flightTimeMax: 0.68,
    speedMultiplier: 1.28,
    minClearance: 0.26,
    color: '#fb923c',
  },
  lob: {
    flightTimeMin: 1.18,
    flightTimeMax: 1.48,
    speedMultiplier: 0.72,
    minClearance: 2.45,
    color: '#38bdf8',
  },
  drop: {
    flightTimeMin: 0.86,
    flightTimeMax: 1.1,
    speedMultiplier: 0.68,
    minClearance: 0.36,
    color: '#4ade80',
  },
  smash: {
    flightTimeMin: 0.34,
    flightTimeMax: 0.48,
    speedMultiplier: 1.45,
    minClearance: 0.14,
    color: '#f43f5e',
  },
  serve: {
    flightTimeMin: 0.74,
    flightTimeMax: 0.88,
    speedMultiplier: 0.94,
    minClearance: 0.52,
    color: '#facc15',
  },
} as const;

export const AI_PROFILES = {
  easy: {
    label: 'EASY',
    description: 'Relaxed pace & forgiving returns',
    moveSpeedFactor: 0.68,
    reactionDelay: 0.28,
    aimScatterX: 0.95,
    aimScatterZ: 1.05,
    positioningError: 0.72,
    powerChance: 0.12,
    lobChance: 0.08,
    dropChance: 0.1,
    smashChance: 0.15,
    missChance: 0.14,
  },
  medium: {
    label: 'MEDIUM',
    description: 'Balanced rallies & smart positioning',
    moveSpeedFactor: 0.86,
    reactionDelay: 0.14,
    aimScatterX: 0.52,
    aimScatterZ: 0.58,
    positioningError: 0.35,
    powerChance: 0.28,
    lobChance: 0.14,
    dropChance: 0.24,
    smashChance: 0.48,
    missChance: 0.05,
  },
  hard: {
    label: 'HARD',
    description: 'Fast reads, dinks & brutal smashes',
    moveSpeedFactor: 1.01,
    reactionDelay: 0.05,
    aimScatterX: 0.22,
    aimScatterZ: 0.28,
    positioningError: 0.12,
    powerChance: 0.42,
    lobChance: 0.18,
    dropChance: 0.34,
    smashChance: 0.82,
    missChance: 0.015,
  },
} as const;

export type AIDifficultyKey = keyof typeof AI_PROFILES;

export const PLAYER_COLORS = [
  { name: 'Cobalt Volt', jersey: '#2563eb', accent: '#facc15', paddle: '#0ea5e9' },
  { name: 'Coral Blaze', jersey: '#e11d48', accent: '#fde047', paddle: '#fb7185' },
  { name: 'Emerald Surge', jersey: '#059669', accent: '#fef08a', paddle: '#34d399' },
  { name: 'Solar Amber', jersey: '#d97706', accent: '#ffffff', paddle: '#fbbf24' },
] as const;
