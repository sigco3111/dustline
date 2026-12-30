// Defilade-style isometric modern-war RTS — tuning + map layout (GDD v2 §5, §6, §9)

export const MAP = {
  size: 100,          // 100 x 100 m, origin at centre
  half: 50,
  playableHalf: 47,   // soft bound for camera / orders
};

// Roads as drawn into the ground texture (must match terrain.js)
export const ROADS = {
  main: { x0: -50, z0: -5.5, x1: 50, z1: 5.5 },      // east-west
  cross: { x0: -6.5, z0: -50, x1: 2.0, z1: 50 },     // north-south
};

export const TEAMS = {
  player: {
    id: 'player',
    name: '아군',
    color: 0x5577cc,
    tint: 0x8fa6d8,
    base: { x: -40, z: 0 },
  },
  enemy: {
    id: 'enemy',
    name: '적군',
    color: 0xcc4a3a,
    tint: 0xd08a76,
    base: { x: 40, z: 0 },
  },
};

// Capture points (GDD §5.5): A centre, B/C flanks on the north-south road
export const CAPTURE_POINTS = [
  { id: 'A', name: 'A', x: 0.0, z: 0.0, radius: 9 },
  { id: 'B', name: 'B', x: -2.2, z: -30.0, radius: 8 },
  { id: 'C', name: 'C', x: -2.2, z: 30.0, radius: 8 },
];

// Squad-based unit types (GDD §6). cost = supply, pop = supply-cap slots
export const UNIT_TYPES = {
  rifle: {
    id: 'rifle', name: '소총분대', men: 4, cost: 100, pop: 4,
    hp: 110, speed: 3.1, range: 26, band: 'mid',
    dps: 11, accuracy: 0.55, setup: 0, buildTime: 9,
    coverBonus: 1.0,
  },
  mg: {
    id: 'mg', name: '기관총분대', men: 3, cost: 140, pop: 3,
    hp: 95, speed: 2.5, range: 42, band: 'long',
    dps: 34, accuracy: 0.44, setup: 1.2, buildTime: 13,
    coverBonus: 1.0,
  },
  at: {
    id: 'at', name: '대전차조', men: 2, cost: 160, pop: 2,
    hp: 130, speed: 2.9, range: 48, band: 'mid',
    dps: 9, dpsVsVehicle: 420, accuracy: 0.6, setup: 1.2, buildTime: 15,
    coverBonus: 1.0,
  },
  mortar: {
    id: 'mortar', name: '박격포조', men: 3, cost: 180, pop: 3,
    hp: 90, speed: 2.4, range: 45, minRange: 15, band: 'arc',
    dps: 13, accuracy: 0.30, setup: 2.5, buildTime: 18,
    coverBonus: 0.0, // ignores cover
  },
  tank: {
    id: 'tank', name: '전차', men: 1, cost: 400, pop: 8,
    hp: 900, speed: 4.2, range: 45, band: 'all',
    dps: 40, accuracy: 0.75, setup: 0, buildTime: 30,
    vehicle: true,
  },
};

// Cover damage multipliers (GDD §5.3): none / partial / full
export const COVER_MULT = [1.0, 0.6, 0.35];

export const ECONOMY = {
  supplyBase: 3.0,       // per second
  supplyPerPoint: 2.0,
  comebackBonus: 2.0,   // extra income when a side holds no point while the other holds 2+
  supplyPerDepot: 1.5,
  popCap: 120,
};

export const VICTORY = {
  scoreToWin: 1400,
  pointScorePerSec: 1,
  hqHp: 2000,
  matchSeconds: 600,
};

export const CAMERA = {
  yaw: Math.PI / 4,          // 45° quarter view, matches mockup
  tilt: Math.atan2(49, 84.85), // ~30° above horizon, from mockup rig
  dist: 120,
  viewHeight: 34,            // default ortho view height (metres)
  minViewHeight: 11,
  maxViewHeight: 62,
  zoomStep: 0.88,
  panSpeed: 26,              // m/s at default zoom
  rotateStep: Math.PI / 12,
  boundsMargin: 8,
};

export const RENDER = {
  maxHighLodUnits: 24,
  highLodDistance: 26,
  shadowMapSize: 4096,
};

export const DIFFICULTY = {
  easy:   { id: 'easy',   label: '쉬움', reserve: 520, prodInterval: 9, aggro: 24, reaction: 2.4, reinforceCap: 1, incomeMult: 0.75 },
  normal: { id: 'normal', label: '보통', reserve: 300, prodInterval: 5, aggro: 34, reaction: 1.6, reinforceCap: 3, incomeMult: 1.15 },
  hard:   { id: 'hard',   label: '어려움', reserve: 140, prodInterval: 3, aggro: 36, reaction: 0.9, reinforceCap: 4, incomeMult: 2.0 },
};

export const RNG_SEED = 20261229;
