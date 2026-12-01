import * as THREE from 'three';
import { COLORS, GATE_POSITION } from './config';
import { mergeParts, placed, useDisposable } from './geometryUtils';
import { SURFACE_TILE, withWorldUvs } from './surface/surfaceTextures';
import { useSurfaceMaterial } from './surface/useSurfaceMaterial';
import { terrainHeight } from './terrain';
import { createVineGeometry, createVineMaterial } from './vineAssets';
import { GATE_VINES } from './vines';

const PILLAR_X = 4.5;
const PILLAR_HEIGHT = 4.4;
const ARCH_BASE_Y = 4.1;
const ARCH_RISE = 1.6;
const CROSSBAR_Y = 3.9;
/** The broken right shaft stops here; a jagged, uneven top sits on it. */
const BROKEN_SHAFT_TOP = 4.05;

type Box = [w: number, h: number, d: number, position: [number, number, number], rotation?: [number, number, number]];

function box([w, h, d, position, rotation]: Box): THREE.BufferGeometry {
  return placed(new THREE.BoxGeometry(w, h, d), position, rotation);
}

/** Base steps of a pillar. */
function plinth(x: number): Box[] {
  return [
    [1.9, 0.3, 1.9, [x, 0.15, 0]],
    [1.6, 0.3, 1.6, [x, 0.45, 0]],
  ];
}

/** The whole left pillar: plinth, shaft and its stepped cap. */
function standingPillar(x: number): Box[] {
  const shaft = PILLAR_HEIGHT - 0.6;
  return [
    ...plinth(x),
    [1.2, shaft, 1.2, [x, 0.6 + shaft / 2, 0]],
    [1.5, 0.25, 1.5, [x, PILLAR_HEIGHT + 0.12, 0]],
    [1.2, 0.25, 1.2, [x, PILLAR_HEIGHT + 0.37, 0]],
    [0.8, 0.25, 0.8, [x, PILLAR_HEIGHT + 0.62, 0]],
  ];
}

/**
 * The right pillar has lost its cap: the shaft ends lower, its top is a few uneven blocks with the front
 * outer corner broken away, and the iron arch rests on what is left. The cap lies in front of it.
 */
function brokenPillar(x: number): Box[] {
  const shaft = BROKEN_SHAFT_TOP - 0.6;
  return [
    ...plinth(x),
    [1.2, shaft, 1.2, [x, 0.6 + shaft / 2, 0]],
    // Jagged top: a block on the inner and back half, a lower one on the outer back, a chip at the front.
    [0.7, 0.36, 1.2, [x - 0.25, BROKEN_SHAFT_TOP + 0.18, 0]],
    [0.5, 0.2, 0.62, [x + 0.35, BROKEN_SHAFT_TOP + 0.1, -0.29]],
    [0.32, 0.14, 0.34, [x + 0.2, BROKEN_SHAFT_TOP + 0.07, 0.3], [0.1, 0.3, 0.06]],
    // The fallen cap slab, tilted and half sunk in front, with the finial block beside it.
    [1.5, 0.25, 1.5, [x + 1.4, 0.1, 1.6], [0.05, 0.5, 0.18]],
    [0.8, 0.25, 0.8, [x + 0.45, 0.08, 2.05], [0.35, -0.4, 0.22]],
    // Stone chips around them.
    [0.26, 0.16, 0.2, [x + 0.15, 0.06, 1.25], [0.4, 0.7, 0.2]],
    [0.18, 0.12, 0.22, [x + 2.35, 0.04, 1.15], [0.2, 1.1, 0.5]],
    [0.22, 0.14, 0.16, [x + 0.9, 0.05, 2.65], [0.6, 0.3, 0.1]],
    [0.14, 0.1, 0.12, [x + 1.85, 0.03, 2.5], [0.1, 0.9, 0.7]],
    [0.12, 0.08, 0.15, [x - 0.2, 0.03, 1.7], [0.5, 0.2, 0.4]],
  ];
}

/** The left wall stands whole. The right wall has crumbled in one stretch: its broken edge steps down to a gap. */
function walls(): Box[] {
  const left: Box = [6.5, 1.2, 0.6, [-(PILLAR_X + 4), 0.6, 0]];
  // The right wall spans x 5.25 to 11.75.
  return [
    left,
    [2.35, 1.2, 0.6, [6.425, 0.6, 0]],
    [0.8, 0.85, 0.6, [8.0, 0.425, 0]],
    [0.6, 0.45, 0.6, [8.7, 0.225, 0]],
    [1.75, 1.2, 0.6, [10.875, 0.6, 0]],
    // Its fallen blocks, in the gap and on both sides of it.
    [0.6, 0.4, 0.5, [9.3, 0.15, 0.35], [0.1, 0.4, 0.25]],
    [0.55, 0.35, 0.5, [9.7, 0.12, -0.45], [0.3, -0.5, 0.1]],
    [0.5, 0.3, 0.45, [9.45, 0.1, 1.0], [0.2, 0.9, 0.35]],
    [0.3, 0.2, 0.25, [8.95, 0.07, 0.75], [0.5, 0.2, 0.3]],
  ];
}

/** Both pillars, the walls and every fallen stone, in one geometry. */
function createStoneGeometry(): THREE.BufferGeometry {
  const parts = [...standingPillar(-PILLAR_X), ...brokenPillar(PILLAR_X), ...walls()].map(box);
  return withWorldUvs(mergeParts(parts), SURFACE_TILE.stone);
}

/** Half-round iron arch, a crossbar and short bars joining them. */
function createIronGeometry(): THREE.BufferGeometry {
  const arch = new THREE.TorusGeometry(PILLAR_X, 0.09, 5, 24, Math.PI);
  arch.scale(1, ARCH_RISE / PILLAR_X, 1);
  const parts: THREE.BufferGeometry[] = [placed(arch, [0, ARCH_BASE_Y, 0])];
  parts.push(placed(new THREE.BoxGeometry(PILLAR_X * 2, 0.12, 0.12), [0, CROSSBAR_Y, 0]));
  for (const x of [-3, -1.5, 0, 1.5, 3]) {
    const top = ARCH_BASE_Y + ARCH_RISE * Math.sqrt(1 - (x / PILLAR_X) ** 2);
    const height = top - CROSSBAR_Y;
    parts.push(placed(new THREE.CylinderGeometry(0.05, 0.05, height, 4), [x, CROSSBAR_Y + height / 2, 0]));
  }
  return mergeParts(parts);
}

function createGateVineGeometry(): THREE.BufferGeometry {
  const geometry = createVineGeometry(GATE_VINES);
  if (geometry === null) throw new Error('the gate has vines');
  return geometry;
}

/** Entrance gate the player looks through at the start: old and broken, with thorny vines wound around it. */
export default function Gate() {
  const stone = useDisposable(createStoneGeometry);
  const iron = useDisposable(createIronGeometry);
  const vines = useDisposable(createGateVineGeometry);
  const vineMaterial = useDisposable(createVineMaterial);
  const stoneMaterial = useSurfaceMaterial('stone', { color: COLORS.stone, flatShading: true, roughness: 1 });
  const y = terrainHeight(GATE_POSITION.x, GATE_POSITION.z);
  return (
    <group position={[GATE_POSITION.x, y, GATE_POSITION.z]}>
      <mesh geometry={stone} material={stoneMaterial} />
      <mesh geometry={iron}>
        <meshStandardMaterial color={COLORS.ironDark} roughness={0.8} metalness={0.3} />
      </mesh>
      <mesh geometry={vines} material={vineMaterial} />
    </group>
  );
}
