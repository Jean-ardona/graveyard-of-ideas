import { useMemo } from 'react';
import * as THREE from 'three';
import { COLORS, HUT_POSITION } from './config';
import { createGlowTexture } from './glowTexture';
import { mergeParts, placed, useDisposable } from './geometryUtils';
import { ridgeSag, roofTint, stoneTint, trimTint, wallTint } from './hutWeathering';
import type { Tint } from './hutWeathering';
import { SURFACE_TILE, withWorldUvs } from './surface/surfaceTextures';
import { useSurfaceMaterial } from './surface/useSurfaceMaterial';
import { terrainHeight } from './terrain';
import { createVineGeometry, createVineMaterial } from './vineAssets';
import { HUT_VINE } from './vines';

/**
 * The keeper's hut. Faces +z, toward the gate; its footprint (5 by 4 m) matches its collider. Scenery only:
 * the door stays shut. Parts are merged by material: stone (foundation, step, chimney, chips), pale planks
 * (walls, gables, a loose board), dark wood (trim, door, shutter, boards, crate, firewood), slate shingles
 * (roof and loose shingles), iron (hinges, lantern, shovel blade, and every dark gap: the broken pane, the
 * hole in the roof, the missing plank) and the window glow.
 *
 * It is old: the ridge sags, the roof has a hole and loose shingles, a barge board has snapped, the walls
 * carry damp, streaks and soot (vertex colours from `hutWeathering`, which also dim the self-glow).
 * The moon lights the hut from behind, so the wood and roof carry a faint self-glow and the lantern paints a
 * warm pool on the wall. No scene light is added.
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
/** Horizontal distance from the ridge to the roof edge. */
const RUN = HALF_W + OVERHANG_X;
const FRONT = HALF_D;

const DOOR = { x: -0.3, width: 0.95, height: 1.85 } as const;
const WINDOW = { x: 1.35, y: 1.55, width: 0.9, height: 0.75 } as const;
const LANTERN = { x: -1.15, y: 1.7, z: FRONT + 0.36 } as const;
const CHIMNEY = { x: -1.2, z: -1.0 } as const;
/** The hole in the left roof slope: its distance from the ridge along the run, and its middle along z. */
const HOLE = { run: 1.55, z: 0.55 } as const;

type Box = [w: number, h: number, d: number, position: [number, number, number], rotation?: [number, number, number]];

function toFlat(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geometry.index === null) return geometry;
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  return flat;
}

/** A box as a non-indexed part, so it merges with any other part. */
function box([w, h, d, position, rotation]: Box): THREE.BufferGeometry {
  return toFlat(placed(new THREE.BoxGeometry(w, h, d), position, rotation));
}

/** A point `lift` above a roof slope (`side` -1 left, 1 right), `run` from the ridge, at `z`. */
function onSlope(side: -1 | 1, run: number, lift: number, z: number): [number, number, number] {
  return [side * run + side * Math.sin(PITCH) * lift, RIDGE - run * Math.tan(PITCH) + Math.cos(PITCH) * lift, z];
}

/** A board lying along a slope from `run0` to `run1`, `h` thick, `d` deep, its middle `lift` above the slope. */
function slopeBoard(side: -1 | 1, run0: number, run1: number, h: number, d: number, lift: number, z: number, twist = 0): Box {
  const length = (run1 - run0) / Math.cos(PITCH);
  return [length, h, d, onSlope(side, (run0 + run1) / 2, lift, z), [0, twist, -side * PITCH]];
}

/** Gives a geometry vertex colours from a tint of its positions. */
function tinted(geometry: THREE.BufferGeometry, tint: (x: number, y: number, z: number) => Tint): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index += 1) {
    const [r, g, b] = tint(position.getX(index), position.getY(index), position.getZ(index));
    colors[index * 3] = r;
    colors[index * 3 + 1] = g;
    colors[index * 3 + 2] = b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Lowers every point with the sagging ridge. */
function sagged(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index += 1) {
    position.setY(index, position.getY(index) + ridgeSag(position.getY(index), position.getZ(index)));
  }
  position.needsUpdate = true;
  geometry.computeBoundingSphere();
  return geometry;
}

/** A wall face as a fine grid, so the weathering has points to live on. */
function wallFace(width: number, height: number, position: [number, number, number], yaw: number): THREE.BufferGeometry {
  const grid = new THREE.PlaneGeometry(width, height, Math.round(width * 8), Math.round(height * 7));
  return toFlat(placed(grid, position, [0, yaw, 0]));
}

/** The triangle that closes one end of the roof, as a fine grid of triangles facing out (`facing` 1 front, -1 back). */
function gableFace(z: number, facing: 1 | -1, rows = 16): THREE.BufferGeometry {
  const positions: number[] = [];
  const point = (row: number, column: number): [number, number] => {
    const width = 1 - row / rows;
    const count = rows - row;
    const x = count === 0 ? 0 : -HALF_W * width + (2 * HALF_W * width * column) / count;
    return [x, EAVE + ((RIDGE - EAVE) * row) / rows];
  };
  const push = (a: [number, number], b: [number, number], c: [number, number]): void => {
    // Counter-clockwise seen from the side it faces.
    const [p, q] = facing === 1 ? [b, c] : [c, b];
    positions.push(a[0], a[1], z, p[0], p[1], z, q[0], q[1], z);
  };
  for (let row = 0; row < rows; row += 1) {
    const count = rows - row;
    for (let column = 0; column < count; column += 1) {
      push(point(row, column), point(row, column + 1), point(row + 1, column));
      if (column < count - 1) push(point(row, column + 1), point(row + 1, column + 1), point(row + 1, column));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: positions.length / 3 }, () => [0, 0, facing]).flat(), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  return geometry;
}

function createStoneGeometry(): THREE.BufferGeometry {
  const roofAtChimney = RIDGE - Math.abs(CHIMNEY.x) * Math.tan(PITCH);
  const stackBase = roofAtChimney - 0.5;
  const stackHeight = RIDGE + 0.7 - stackBase;
  const foundation = toFlat(placed(new THREE.BoxGeometry(WIDTH + 0.3, FOUNDATION + 0.05, DEPTH + 0.3, 20, 2, 16), [0, (FOUNDATION + 0.05) / 2 - 0.05, 0]));
  const parts: Box[] = [
    // The step stone, cracked in two.
    [0.62, 0.12, 0.6, [DOOR.x - 0.34, 0.04, FRONT + 0.42], [0, 0.04, 0.02]],
    [0.6, 0.1, 0.58, [DOOR.x + 0.33, 0.02, FRONT + 0.44], [0.03, -0.08, -0.05]],
    // The chimney leans; its cap is offset.
    [0.62, stackHeight, 0.62, [CHIMNEY.x, stackBase + stackHeight / 2, CHIMNEY.z], [0.03, 0, 0.05]],
    [0.78, 0.12, 0.78, [CHIMNEY.x + 0.08, stackBase + stackHeight + 0.04, CHIMNEY.z], [0.04, 0.12, 0.08]],
    // Chips fallen from the foundation.
    [0.2, 0.12, 0.16, [-HALF_W - 0.3, 0.04, FRONT + 0.3], [0.3, 0.6, 0.2]],
    [0.14, 0.09, 0.12, [-HALF_W - 0.05, 0.03, FRONT + 0.4], [0.5, 1.2, 0.1]],
    [0.16, 0.1, 0.13, [HALF_W + 0.28, 0.03, FRONT + 0.15], [0.2, 0.3, 0.4]],
  ];
  return tinted(withWorldUvs(mergeParts([foundation, ...parts.map(box)]), SURFACE_TILE.stone), stoneTint);
}

function createWallGeometry(): THREE.BufferGeometry {
  const height = EAVE - FOUNDATION;
  const middle = FOUNDATION + height / 2;
  const parts = [
    wallFace(WIDTH, height, [0, middle, HALF_D], 0),
    wallFace(WIDTH, height, [0, middle, -HALF_D], Math.PI),
    wallFace(DEPTH, height, [HALF_W, middle, 0], Math.PI / 2),
    wallFace(DEPTH, height, [-HALF_W, middle, 0], -Math.PI / 2),
    gableFace(HALF_D, 1),
    gableFace(-HALF_D, -1),
    // A loose board on the left wall, its top fallen away from the wall.
    box([0.04, 1.25, 0.16, [-HALF_W - 0.07, 1.15, -0.25], [0.02, 0.08, 0.1]]),
  ];
  return tinted(sagged(withWorldUvs(mergeParts(parts), SURFACE_TILE.planks)), wallTint);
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
  // Barge boards along the gable edges. The front left one has snapped: its lower piece hangs from a nail.
  const bargeZ = HALF_D + OVERHANG_Z + 0.03;
  parts.push(slopeBoard(1, 0, RUN, 0.2, 0.07, 0.02, bargeZ));
  parts.push(slopeBoard(1, 0, RUN, 0.2, 0.07, 0.02, -bargeZ));
  parts.push(slopeBoard(-1, 0, RUN, 0.2, 0.07, 0.02, -bargeZ));
  const snap = RUN * 0.68;
  parts.push(slopeBoard(-1, 0, snap, 0.2, 0.07, 0.02, bargeZ));
  const pivot = onSlope(-1, snap, 0.02, bargeZ + 0.02);
  const hang = { x: -Math.cos(1.25), y: -Math.sin(1.25) };
  const piece = 0.72;
  parts.push([piece, 0.18, 0.06, [pivot[0] + (hang.x * piece) / 2, pivot[1] + (hang.y * piece) / 2, pivot[2]], [0, 0.1, Math.atan2(hang.y, hang.x)]]);
  // The ridge beam.
  parts.push([0.2, 0.2, DEPTH + 2 * OVERHANG_Z + 0.12, [0, RIDGE + 0.14, 0], [0, 0, Math.PI / 4]]);
  // Two bare rafters across the hole in the roof.
  // They sit just above the dark patch of the hole (its top is 0.135 above the slope).
  for (const dz of [-0.12, 0.14]) parts.push(slopeBoard(-1, HOLE.run - 0.36, HOLE.run + 0.36, 0.06, 0.07, 0.165, HOLE.z + dz));
  // The door, sagging a little in its frame, with a lintel above.
  const doorY = FOUNDATION + DOOR.height / 2;
  parts.push([DOOR.width, DOOR.height, 0.07, [DOOR.x, doorY - 0.01, FRONT + 0.03], [0, 0, 0.014]]);
  for (const sx of [-1, 1]) parts.push([0.12, DOOR.height + 0.1, 0.12, [DOOR.x + sx * (DOOR.width / 2 + 0.06), doorY + 0.05, FRONT + 0.05]]);
  parts.push([DOOR.width + 0.36, 0.14, 0.14, [DOOR.x, FOUNDATION + DOOR.height + 0.1, FRONT + 0.06], [0, 0, -0.02]]);
  // The window frame, its cross, its sill and two boards nailed across the broken pane.
  const { x: wx, y: wy, width: ww, height: wh } = WINDOW;
  for (const sx of [-1, 1]) parts.push([0.08, wh + 0.16, 0.08, [wx + sx * (ww / 2 + 0.04), wy, FRONT + 0.04]]);
  for (const sy of [-1, 1]) parts.push([ww + 0.16, 0.08, 0.08, [wx, wy + sy * (wh / 2 + 0.04), FRONT + 0.04]]);
  parts.push([0.05, wh, 0.05, [wx, wy, FRONT + 0.04]], [ww, 0.05, 0.05, [wx, wy, FRONT + 0.04]]);
  parts.push([ww + 0.3, 0.06, 0.18, [wx, wy - wh / 2 - 0.11, FRONT + 0.09], [0, 0, 0.03]]);
  const pane = { x: wx + ww / 4, y: wy + wh / 4 };
  parts.push([0.58, 0.08, 0.03, [pane.x, pane.y, FRONT + 0.1], [0, 0, 0.55]], [0.56, 0.08, 0.03, [pane.x, pane.y, FRONT + 0.12], [0, 0, -0.6]]);
  // A shutter hanging open from its last hinge, beside the window.
  const hinge = { x: wx - ww / 2 - 0.08, z: FRONT + 0.08 };
  const open = { x: -Math.cos(0.7), z: Math.sin(0.7) };
  parts.push([0.42, 0.8, 0.04, [hinge.x + open.x * 0.21, wy - 0.04, hinge.z + open.z * 0.21], [0, Math.atan2(-open.z, open.x), 0.1]]);
  // The lantern bracket.
  parts.push([0.05, 0.05, 0.4, [LANTERN.x, LANTERN.y + 0.36, FRONT + 0.2]]);
  // The gravedigger's things: a shovel leaning on the right wall, firewood and an old crate by the left one.
  parts.push([0.05, 1.35, 0.05, [HALF_W + 0.22, 0.78, 0.7], [0, 0, 0.16]]);
  for (let row = 0; row < 3; row += 1) {
    for (let log = 0; log < 4 - row; log += 1) {
      const z = -1.2 + (log + row * 0.5) * 0.22;
      parts.push([0.5, 0.18, 0.18, [-(HALF_W + 0.36), 0.09 + row * 0.16, z], [0, 0.06 * (log - 1.5), 0]]);
    }
  }
  parts.push([0.5, 0.46, 0.5, [-(HALF_W + 0.45), 0.2, 0.45], [0.04, 0.32, -0.05]]);
  parts.push([0.06, 0.7, 0.12, [-(HALF_W + 0.78), 0.32, 0.6], [0.1, 0.2, 0.45]]);
  return tinted(sagged(withWorldUvs(mergeParts(parts.map(box)), SURFACE_TILE.planks)), trimTint);
}

/** The two roof sides, finely divided so the moss and the sag show, and the shingles that came loose. */
function createRoofGeometry(): THREE.BufferGeometry {
  const length = RUN / Math.cos(PITCH);
  const parts: THREE.BufferGeometry[] = ([-1, 1] as const).map((side) =>
    toFlat(placed(new THREE.BoxGeometry(length, 0.12, DEPTH + 2 * OVERHANG_Z, 14, 1, 18), onSlope(side, RUN / 2, 0.06, 0), [0, 0, -side * PITCH])),
  );
  const loose: Box[] = [
    // Askew on the roof, around the hole and lower down.
    slopeBoard(-1, HOLE.run + 0.38, HOLE.run + 0.7, 0.025, 0.22, 0.13, HOLE.z - 0.1, 0.35),
    slopeBoard(-1, HOLE.run - 0.62, HOLE.run - 0.32, 0.025, 0.2, 0.13, HOLE.z + 0.35, -0.4),
    slopeBoard(-1, 2.2, 2.52, 0.025, 0.22, 0.13, -1.6, 0.6),
    slopeBoard(1, 1.0, 1.3, 0.025, 0.2, 0.13, 1.1, -0.3),
    slopeBoard(1, 2.1, 2.42, 0.025, 0.22, 0.13, -0.4, 0.25),
    // Two that slid off, on the ground by the front corners.
    [0.32, 0.025, 0.22, [HALF_W + 0.55, 0.02, FRONT + 0.55], [0.05, 0.7, 0.03]],
    [0.3, 0.025, 0.2, [-HALF_W - 0.6, 0.02, FRONT + 0.75], [0.08, -0.5, 0.06]],
  ];
  parts.push(...loose.map(box));
  const roofTintAt = (x: number, _y: number, z: number): Tint => roofTint(x, z, x < 0 ? -1 : 1);
  return tinted(sagged(withWorldUvs(mergeParts(parts), SURFACE_TILE.shingles, 'roof')), roofTintAt);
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
    // The dark gaps: the broken pane, the hole in the roof, the missing plank on the left wall.
    toFlat(placed(new THREE.PlaneGeometry(WINDOW.width / 2 - 0.04, WINDOW.height / 2 - 0.04), [WINDOW.x + WINDOW.width / 4, WINDOW.y + WINDOW.height / 4, FRONT + 0.012])),
    box(slopeBoard(-1, HOLE.run - 0.3, HOLE.run + 0.32, 0.02, 0.5, 0.125, HOLE.z)),
    toFlat(placed(new THREE.PlaneGeometry(0.16, 1.15), [-HALF_W - 0.006, 1.2, -0.3], [0, -Math.PI / 2, 0])),
  ];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) parts.push(box([0.015, 0.26, 0.015, [LANTERN.x + sx * 0.08, LANTERN.y, LANTERN.z + sz * 0.08]]));
  }
  return sagged(mergeParts(parts));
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

/** The self-glow follows the grime: without this the glow would wash the weathering out at night. */
function dimGlowWithGrime(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n\ttotalEmissiveRadiance *= vColor.rgb;\n#endif',
  );
}

const WEATHERED = { vertexColors: true, flatShading: true, roughness: 1, emissive: COLORS.hutGlow } as const;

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
  const stoneMaterial = useSurfaceMaterial('stone', { color: COLORS.stone, ...WEATHERED, emissiveIntensity: 0.08 });
  const wallMaterial = useSurfaceMaterial('planks', { color: COLORS.hutWall, ...WEATHERED, emissiveIntensity: 0.16 });
  const trimMaterial = useSurfaceMaterial('planks', { color: COLORS.hutTrim, ...WEATHERED, emissiveIntensity: 0.06 });
  const roofMaterial = useSurfaceMaterial('shingles', { color: COLORS.hutRoof, ...WEATHERED, emissiveIntensity: 0.1 });
  // Set before the first frame compiles them; every weathered material shares one program variant.
  useMemo(() => {
    for (const material of [stoneMaterial, wallMaterial, trimMaterial, roofMaterial]) {
      material.onBeforeCompile = dimGlowWithGrime;
      material.customProgramCacheKey = () => 'hut-weathered';
    }
  }, [stoneMaterial, wallMaterial, trimMaterial, roofMaterial]);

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
