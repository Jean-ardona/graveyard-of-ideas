import * as THREE from 'three';
import { COLORS, HUT_POSITION } from './config';
import { createGlowTexture } from './glowTexture';
import { mergeParts, placed, useDisposable } from './geometryUtils';
import { SURFACE_TILE, withWorldUvs } from './surface/surfaceTextures';
import { useSurfaceMaterial } from './surface/useSurfaceMaterial';
import { terrainHeight } from './terrain';
import { createVineGeometry, createVineMaterial } from './vineAssets';
import { HUT_VINE } from './vines';

/**
 * The keeper's hut. Faces +z, toward the gate; its footprint (5 by 4 m) matches its collider. Scenery only:
 * the door stays shut. Parts are merged by material: stone (foundation, step, chimney), pale planks (walls
 * and gables), dark wood (trim, door, window frame, shovel handle, firewood), slate shingles (roof), iron
 * (hinges, handle, lantern, shovel blade, the broken pane) and the window glow.
 *
 * The moon lights the hut from behind, so its front would read as a black block: the wood and the roof
 * carry a faint self-glow, and a soft warm pool from the lantern is painted on the wall beside the door.
 * No scene light is added.
 */

const WIDTH = 5;
const DEPTH = 4;
const HALF_W = WIDTH / 2;
const HALF_D = DEPTH / 2;
const FOUNDATION = 0.3;
const EAVE = 2.6;
const RIDGE = 4.1;
/** The slope of each roof side. */
const PITCH = Math.atan2(RIDGE - EAVE, HALF_W);
const OVERHANG_X = 0.35;
const OVERHANG_Z = 0.3;
const FRONT = HALF_D;

const DOOR = { x: -0.3, width: 0.95, height: 1.85 } as const;
const WINDOW = { x: 1.35, y: 1.55, width: 0.9, height: 0.75 } as const;
const LANTERN = { x: -1.15, y: 1.7, z: FRONT + 0.36 } as const;
const CHIMNEY = { x: -1.2, z: -1.0 } as const;

type Box = [w: number, h: number, d: number, position: [number, number, number], rotation?: [number, number, number]];

/** A box as a non-indexed part, so it merges with any other part. */
function box([w, h, d, position, rotation]: Box): THREE.BufferGeometry {
  return toFlat(placed(new THREE.BoxGeometry(w, h, d), position, rotation));
}

function toFlat(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geometry.index === null) return geometry;
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  return flat;
}

/** The triangle that closes one end of the roof, 0.1 m thick, its outer face at `z`. */
function gable(z: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-HALF_W, EAVE);
  shape.lineTo(HALF_W, EAVE);
  shape.lineTo(0, RIDGE);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false });
  geometry.translate(0, 0, z - 0.1);
  return toFlat(geometry);
}

/** A board along one roof slope (`side` -1 left, 1 right), its middle `lift` above the slope line, at `z`. */
function alongSlope(side: -1 | 1, w: number, h: number, d: number, lift: number, z: number): Box {
  const run = HALF_W + OVERHANG_X;
  const length = run / Math.cos(PITCH);
  const x = (side * run) / 2;
  const y = RIDGE - (run / 2) * Math.tan(PITCH);
  // The outward normal of the right slope is (sin, cos); the left one mirrors it.
  return [length * w, h, d, [x + side * Math.sin(PITCH) * lift, y + Math.cos(PITCH) * lift, z], [0, 0, -side * PITCH]];
}

function createStoneGeometry(): THREE.BufferGeometry {
  // The chimney leans a little and pierces the left roof slope; its cap is offset.
  const roofAtChimney = RIDGE - Math.abs(CHIMNEY.x) * Math.tan(PITCH);
  const stackHeight = RIDGE + 0.7 - (roofAtChimney - 0.5);
  const parts: Box[] = [
    [WIDTH + 0.3, FOUNDATION + 0.05, DEPTH + 0.3, [0, (FOUNDATION + 0.05) / 2 - 0.05, 0]],
    [1.3, 0.12, 0.6, [DOOR.x, 0.04, FRONT + 0.42], [0, 0.04, 0.02]],
    [0.62, stackHeight, 0.62, [CHIMNEY.x, roofAtChimney - 0.5 + stackHeight / 2, CHIMNEY.z], [0.03, 0, 0.04]],
    [0.78, 0.12, 0.78, [CHIMNEY.x + 0.06, roofAtChimney - 0.5 + stackHeight + 0.04, CHIMNEY.z], [0.03, 0.1, 0.06]],
  ];
  return withWorldUvs(mergeParts(parts.map(box)), SURFACE_TILE.stone);
}

function createWallGeometry(): THREE.BufferGeometry {
  const height = EAVE - FOUNDATION;
  const parts = [box([WIDTH, height, DEPTH, [0, FOUNDATION + height / 2, 0]]), gable(FRONT), gable(-HALF_D + 0.1)];
  return withWorldUvs(mergeParts(parts), SURFACE_TILE.planks);
}

function createTrimGeometry(): THREE.BufferGeometry {
  const post = EAVE - FOUNDATION;
  const parts: Box[] = [];
  // Corner posts and the beams under the eaves.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) parts.push([0.2, post, 0.2, [sx * (HALF_W - 0.04), FOUNDATION + post / 2, sz * (HALF_D - 0.04)]]);
    parts.push([0.16, 0.16, DEPTH + 0.1, [sx * (HALF_W + 0.02), EAVE - 0.08, 0]]);
  }
  for (const sz of [-1, 1]) parts.push([WIDTH + 0.2, 0.16, 0.16, [0, EAVE - 0.08, sz * (HALF_D + 0.02)]]);
  // Barge boards along the gable edges, front and back, and the ridge beam.
  for (const side of [-1, 1] as const) {
    for (const sz of [-1, 1]) parts.push(alongSlope(side, 1, 0.2, 0.07, 0.02, sz * (HALF_D + OVERHANG_Z + 0.03)));
  }
  parts.push([0.2, 0.2, DEPTH + 2 * OVERHANG_Z + 0.12, [0, RIDGE + 0.14, 0], [0, 0, Math.PI / 4]]);
  // The door: planks in a frame with a lintel, and a threshold.
  const doorY = FOUNDATION + DOOR.height / 2;
  parts.push([DOOR.width, DOOR.height, 0.07, [DOOR.x, doorY, FRONT + 0.03]]);
  for (const sx of [-1, 1]) parts.push([0.12, DOOR.height + 0.1, 0.12, [DOOR.x + sx * (DOOR.width / 2 + 0.06), doorY + 0.05, FRONT + 0.05]]);
  parts.push([DOOR.width + 0.36, 0.14, 0.14, [DOOR.x, FOUNDATION + DOOR.height + 0.1, FRONT + 0.06]]);
  // The window frame, its cross and its sill.
  const { x: wx, y: wy, width: ww, height: wh } = WINDOW;
  for (const sx of [-1, 1]) parts.push([0.08, wh + 0.16, 0.08, [wx + sx * (ww / 2 + 0.04), wy, FRONT + 0.04]]);
  for (const sy of [-1, 1]) parts.push([ww + 0.16, 0.08, 0.08, [wx, wy + sy * (wh / 2 + 0.04), FRONT + 0.04]]);
  parts.push([0.05, wh, 0.05, [wx, wy, FRONT + 0.04]], [ww, 0.05, 0.05, [wx, wy, FRONT + 0.04]]);
  parts.push([ww + 0.3, 0.06, 0.18, [wx, wy - wh / 2 - 0.11, FRONT + 0.09]]);
  // The lantern bracket.
  parts.push([0.05, 0.05, 0.4, [LANTERN.x, LANTERN.y + 0.36, FRONT + 0.2]]);
  // The gravedigger's things: a shovel against the right wall, firewood under the left eave.
  // Its top leans back against the wall.
  parts.push([0.05, 1.35, 0.05, [HALF_W + 0.22, 0.78, 0.7], [0, 0, 0.16]]);
  for (let row = 0; row < 3; row += 1) {
    for (let log = 0; log < 4 - row; log += 1) {
      const z = -1.2 + (log + row * 0.5) * 0.22;
      parts.push([0.5, 0.18, 0.18, [-(HALF_W + 0.36), 0.09 + row * 0.16, z], [0, 0.06 * (log - 1.5), 0]]);
    }
  }
  return withWorldUvs(mergeParts(parts.map(box)), SURFACE_TILE.planks);
}

function createRoofGeometry(): THREE.BufferGeometry {
  const parts = ([-1, 1] as const).map((side) => box(alongSlope(side, 1, 0.12, DEPTH + 2 * OVERHANG_Z, 0.06, 0)));
  return withWorldUvs(mergeParts(parts), SURFACE_TILE.shingles, 'roof');
}

function createIronGeometry(): THREE.BufferGeometry {
  const doorFace = FRONT + 0.075;
  const parts: THREE.BufferGeometry[] = [
    // Hinge straps and the ring handle.
    box([0.55, 0.05, 0.02, [DOOR.x - 0.18, FOUNDATION + 0.4, doorFace]]),
    box([0.55, 0.05, 0.02, [DOOR.x - 0.18, FOUNDATION + DOOR.height - 0.4, doorFace]]),
    toFlat(placed(new THREE.TorusGeometry(0.06, 0.012, 4, 10), [DOOR.x + 0.3, FOUNDATION + 1.0, doorFace + 0.01])),
    // The lantern: a cage around the flame, a roof and the short chain to the bracket.
    box([0.2, 0.025, 0.2, [LANTERN.x, LANTERN.y - 0.13, LANTERN.z]]),
    toFlat(placed(new THREE.ConeGeometry(0.15, 0.12, 4), [LANTERN.x, LANTERN.y + 0.18, LANTERN.z], [0, Math.PI / 4, 0])),
    box([0.015, 0.2, 0.015, [LANTERN.x, LANTERN.y + 0.3, LANTERN.z]]),
    // The shovel blade, at the foot of its handle.
    box([0.02, 0.28, 0.22, [HALF_W + 0.34, 0.15, 0.7], [0, 0, 0.16]]),
    // The broken pane: dark where the glass has gone.
    toFlat(placed(new THREE.PlaneGeometry(WINDOW.width / 2 - 0.04, WINDOW.height / 2 - 0.04), [WINDOW.x + WINDOW.width / 4, WINDOW.y + WINDOW.height / 4, FRONT + 0.012])),
  ];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) parts.push(box([0.015, 0.26, 0.015, [LANTERN.x + sx * 0.08, LANTERN.y, LANTERN.z + sz * 0.08]]));
  }
  return mergeParts(parts);
}

/** Three lit panes; the fourth (top right) is the broken one, drawn in iron. */
function createGlassGeometry(): THREE.BufferGeometry {
  const w = WINDOW.width / 2 - 0.04;
  const h = WINDOW.height / 2 - 0.04;
  const panes: [number, number][] = [
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  return mergeParts(panes.map(([sx, sy]) => toFlat(placed(new THREE.PlaneGeometry(w, h), [WINDOW.x + (sx * WINDOW.width) / 4, WINDOW.y + (sy * WINDOW.height) / 4, FRONT + 0.01]))));
}

function createHutVineGeometry(): THREE.BufferGeometry {
  const geometry = createVineGeometry([HUT_VINE]);
  if (geometry === null) throw new Error('the hut has a vine');
  return geometry;
}

const GLOW = { emissive: COLORS.hutGlow, flatShading: true, roughness: 1 } as const;

export default function Hut() {
  const y = terrainHeight(HUT_POSITION.x, HUT_POSITION.z);
  const glow = useDisposable(createGlowTexture);
  const stone = useDisposable(createStoneGeometry);
  const walls = useDisposable(createWallGeometry);
  const trim = useDisposable(createTrimGeometry);
  const roof = useDisposable(createRoofGeometry);
  const iron = useDisposable(createIronGeometry);
  const glass = useDisposable(createGlassGeometry);
  const vine = useDisposable(createHutVineGeometry);
  const vineMaterial = useDisposable(createVineMaterial);
  const stoneMaterial = useSurfaceMaterial('stone', { color: COLORS.stone, emissive: COLORS.hutGlow, emissiveIntensity: 0.08, flatShading: true, roughness: 1 });
  const wallMaterial = useSurfaceMaterial('planks', { color: COLORS.hutWall, ...GLOW, emissiveIntensity: 0.16 });
  const trimMaterial = useSurfaceMaterial('planks', { color: COLORS.hutTrim, ...GLOW, emissiveIntensity: 0.06 });
  const roofMaterial = useSurfaceMaterial('shingles', { color: COLORS.hutRoof, ...GLOW, emissiveIntensity: 0.1 });

  return (
    <group position={[HUT_POSITION.x, y, HUT_POSITION.z]}>
      <mesh geometry={stone} material={stoneMaterial} />
      <mesh geometry={walls} material={wallMaterial} />
      <mesh geometry={trim} material={trimMaterial} />
      <mesh geometry={roof} material={roofMaterial} />
      <mesh geometry={iron}>
        <meshStandardMaterial color={COLORS.ironDark} roughness={0.8} metalness={0.3} />
      </mesh>
      <mesh geometry={vine} material={vineMaterial} />
      {/* Pale cold window glow, a little dimmer than before. */}
      <mesh geometry={glass}>
        <meshBasicMaterial color={COLORS.windowGlow} transparent opacity={0.85} />
      </mesh>
      {/* The only warm element in the scene: the lantern flame, its halo, and the pool it paints on the wall. */}
      <mesh position={[LANTERN.x, LANTERN.y, LANTERN.z]}>
        <boxGeometry args={[0.1, 0.16, 0.1]} />
        <meshBasicMaterial color={COLORS.lantern} fog={false} />
      </mesh>
      <sprite position={[LANTERN.x, LANTERN.y, LANTERN.z + 0.05]} scale={[1.8, 1.8, 1]}>
        <spriteMaterial map={glow} color={COLORS.lantern} transparent opacity={0.7} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
      </sprite>
      <mesh position={[LANTERN.x + 0.1, LANTERN.y - 0.15, FRONT + 0.105]}>
        <planeGeometry args={[2.8, 2.8]} />
        <meshBasicMaterial map={glow} color={COLORS.lantern} transparent opacity={0.32} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  );
}
