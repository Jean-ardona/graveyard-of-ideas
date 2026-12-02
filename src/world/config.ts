/** Static layout and palette of the night cemetery. Pure data, no Three.js. */

export interface GraveSlot {
  x: number;
  z: number;
  /** Rotation around Y in radians. The tomb front faces (sin r, cos r). */
  rotation: number;
}

export interface PathPoint {
  x: number;
  z: number;
}

export interface PathDef {
  width: number;
  points: PathPoint[];
}

export const TERRAIN_SIZE = 60;
export const EYE_HEIGHT = 1.7;

/** The player starts just outside the gate and looks through it. */
export const PLAYER_START = { x: 0, z: 31 } as const;

export const GATE_POSITION = { x: 0, z: 24 } as const;
export const HUT_POSITION = { x: 0, z: -16 } as const;
/** The open ground just inside the gate, before the first tombs, on both sides of the main road. */
export const CLEARING = { minX: -14, maxX: 14, minZ: 13.5, maxZ: 22.5 } as const;

/** Direction from the origin toward the moon; the moonlight shares it. */
export const MOON_DIRECTION = { x: -0.35, y: 0.5, z: -0.8 } as const;
export const MOON_DISTANCE = 100;
/** Resting intensity of the ambient light and of the moonlight. Lightning multiplies these and writes them back exactly. */
export const LIGHT_BASE = { ambient: 0.9, moon: 1 } as const;

export const COLORS = {
  sky: '#15292f',
  fog: '#15292f',
  ground: '#2f4450',
  path: '#566f7c',
  moon: '#d4ecf0',
  moonHalo: '#7fb0b8',
  moonlight: '#8fc0c8',
  ambient: '#4a6a72',
  hemiGround: '#2a4048',
  stone: '#7a8f96',
  stoneDark: '#657a82',
  ironDark: '#16212a',
  wood: '#232f38',
  /** The hut: pale weathered planks, dark trim and door, a slate roof between the two. */
  hutWall: '#9aadb2',
  hutTrim: '#3a4a50',
  hutRoof: '#4a5c66',
  /** Faint self-glow of the hut, so its front still reads while the moon lights it from behind. */
  hutGlow: '#6f8f98',
  bush: '#1b2f30',
  mist: '#7fa8b0',
  /** The pale mist that rises from the ground in the distance (see tmosphere/groundFog.ts). */
  groundMist: '#5a7f86',
  /** Old bone, pale and a little grimy under the moon. */
  bone: '#9aa8a5',
  /** Dead grass, silver-grey under the moon; the blades are darker at the root (vertex colours). */
  deadGrass: '#8a9180',
  /** Thorny vines: dark, a little lighter than the tree bark so they read against the ground. */
  vine: '#2c3a3a',
  /** Dull moss in the gaps between the paving stones. */
  moss: '#2e4a3c',
  windowGlow: '#b0e0e0',
  moonPool: '#9dc8d0',
  star: '#e0f2f4',
  mound: '#1f2f36',
  bookCover: '#2b4a52',
  bookSpine: '#1d3238',
  engraving: '#2b3a42',
  engravingEdge: '#a3b8be',
  quill: '#c9ccd6',
  /** The only warm tone in the scene. */
  lantern: '#ffe9a8',
} as const;

/** Fog starts here; where it ends comes from the quality preset (fogFar). */
export const FOG = { near: 12 } as const;

/** Three paths leave the gate: a central one to the hut and two curving sideways. */
export const PATHS: readonly PathDef[] = [
  {
    width: 2.4,
    points: [
      { x: 0, z: 22 },
      { x: 0, z: 10 },
      { x: 0, z: -2 },
      { x: 0, z: -13.5 },
    ],
  },
  {
    width: 1.8,
    points: [
      { x: 0, z: 20 },
      { x: -7, z: 14 },
      { x: -14, z: 8 },
      { x: -20, z: 0 },
      { x: -22, z: -10 },
    ],
  },
  {
    width: 1.8,
    points: [
      { x: 0, z: 20 },
      { x: 7, z: 14 },
      { x: 14, z: 8 },
      { x: 20, z: 0 },
      { x: 22, z: -10 },
    ],
  },
];

/** 12 grave slots, each beside a path and facing it. */
export const GRAVE_SLOTS: readonly GraveSlot[] = [
  { x: -3.2, z: 12, rotation: 1.57 },
  { x: 3.2, z: 12, rotation: -1.57 },
  { x: -3.2, z: 3, rotation: 1.57 },
  { x: 3.2, z: 3, rotation: -1.57 },
  { x: -3.2, z: -6, rotation: 1.57 },
  { x: 3.2, z: -6, rotation: -1.57 },
  { x: -9, z: 8, rotation: -0.46 },
  { x: 9, z: 8, rotation: 0.46 },
  { x: -16.5, z: 0, rotation: -1.57 },
  { x: 16.5, z: 0, rotation: 1.57 },
  { x: -18.5, z: -9, rotation: -1.85 },
  { x: 18.5, z: -9, rotation: 1.85 },
];

export const MIN_SLOT_SPACING = 4;

/** Oriented box on the ground plane, used as a walking obstacle. */
export interface BoxCollider {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  /** Rotation around Y in radians, same convention as GraveSlot. */
  rotation: number;
}

/** Walking area. It extends past the terrain at the gate so the start point is inside. */
export const PLAYER_BOUNDS = { minX: -28, maxX: 28, minZ: -28, maxZ: 32 } as const;
export const PLAYER_RADIUS = 0.35;

const GATE_PILLAR_X = 4.5;
const GATE_WALL_X = 8.5;

/** The cap stone that fell from the broken right pillar, lying in front of it (see `Gate.tsx`). */
const FALLEN_CAP: BoxCollider = { x: GATE_PILLAR_X + 1.4, z: GATE_POSITION.z + 1.6, halfWidth: 0.8, halfDepth: 0.8, rotation: 0.5 };

const GATE_COLLIDERS: readonly BoxCollider[] = [
  ...[-1, 1].flatMap((side) => [
    { x: side * GATE_PILLAR_X, z: GATE_POSITION.z, halfWidth: 0.95, halfDepth: 0.95, rotation: 0 },
    { x: side * GATE_WALL_X, z: GATE_POSITION.z, halfWidth: 3.25, halfDepth: 0.3, rotation: 0 },
  ]),
  FALLEN_CAP,
];

const HUT_COLLIDER: BoxCollider = {
  x: HUT_POSITION.x,
  z: HUT_POSITION.z,
  halfWidth: 2.5,
  halfDepth: 2,
  rotation: 0,
};

/** Half extents of a tomb footprint (its base). Each tomb registers its own collider. */
export const TOMB_HALF_WIDTH = 0.8;
export const TOMB_HALF_DEPTH = 0.45;

/** Fixed obstacles. Tomb colliders are added at runtime while a tomb exists. */
export const COLLIDERS: readonly BoxCollider[] = [...GATE_COLLIDERS, HUT_COLLIDER];
