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
    description: 'Beginner-friendly pace with relaxed returns',
    /** Fair top speed factor — never faster than the player */
    moveSpeedFactor: 0.72,
    /** Human reaction time before moving toward an incoming shot (seconds) */
    reactionDelay: 0.44,
    /** Extra reaction penalty when returning a fast power/smash shot */
    pressureDelay: 0.16,
    /** Prediction error radius when reading ball landing spot (meters) */
    predictionError: 1.05,
    /** Aim scatter on outgoing shots (normalized X) */
    aimScatterX: 0.92,
    aimScatterZ: 0.95,
    /** Positioning slack around ideal recovery spot */
    positioningError: 0.85,
    powerChance: 0.08,
    lobChance: 0.1,
    dropChance: 0.08,
    smashChance: 0.16,
    /** Probability of failing to reach / misreading a ball cleanly */
    missChance: 0.24,
    /** Probability of hitting an unforced error (wide/short/deep pop-up) */
    unforcedErrorChance: 0.14,
    /** Max willingness to dash for tough balls */
    dashChance: 0.08,
  },
  medium: {
    label: 'MEDIUM',
    description: 'Balanced rallies with fair challenges & mistakes',
    moveSpeedFactor: 0.8,
    reactionDelay: 0.25,
    pressureDelay: 0.1,
    predictionError: 0.56,
    aimScatterX: 0.58,
    aimScatterZ: 0.62,
    positioningError: 0.48,
    powerChance: 0.22,
    lobChance: 0.14,
    dropChance: 0.2,
    smashChance: 0.42,
    missChance: 0.11,
    unforcedErrorChance: 0.06,
    dashChance: 0.28,
  },
  hard: {
    label: 'HARD',
    description: 'Smart positioning, sharp angles & aggressive smashes',
    moveSpeedFactor: 0.86,
    reactionDelay: 0.12,
    pressureDelay: 0.06,
    predictionError: 0.26,
    aimScatterX: 0.28,
    aimScatterZ: 0.34,
    positioningError: 0.22,
    powerChance: 0.34,
    lobChance: 0.18,
    dropChance: 0.3,
    smashChance: 0.72,
    missChance: 0.045,
    unforcedErrorChance: 0.025,
    dashChance: 0.55,
  },
} as const;

export type AIDifficultyKey = keyof typeof AI_PROFILES;

export const PLAYER_COLORS = [
  { name: 'Cobalt Volt', jersey: '#2563eb', accent: '#facc15', paddle: '#0ea5e9' },
  { name: 'Coral Blaze', jersey: '#e11d48', accent: '#fde047', paddle: '#fb7185' },
  { name: 'Emerald Surge', jersey: '#059669', accent: '#fef08a', paddle: '#34d399' },
  { name: 'Solar Amber', jersey: '#d97706', accent: '#ffffff', paddle: '#fbbf24' },
] as const;
