import { useEffect } from 'react';
import type { MutableRefObject } from 'react';
import * as THREE from 'three';
import { useDisposable } from '../geometryUtils';
import { terrainHeight } from '../terrain';
import { LEAF_BOUNDS } from './leaves';
import type { LeafState } from './leaves';
/** Metres from an edge of the area over which a leaf shrinks to nothing, so its wrap is never seen. */
const EDGE_SHRINK = 3;
/** Width and height of a leaf as a share of its size. */
const LEAF_SHAPE = { width: 1, height: 0.6 } as const;
const LEAF_COLOR = '#566259';
/** Scratch objects for the frame loop: reused, never allocated per frame. */
const POSITION = new THREE.Vector3();
const ROTATION = new THREE.Quaternion();
const TILT = new THREE.Euler();
const SCALE = new THREE.Vector3();
const MATRIX = new THREE.Matrix4();
function shrink(distance: number): number {
  const t = distance <= 0 ? 0 : distance >= EDGE_SHRINK ? 1 : distance / EDGE_SHRINK;
  return t * t * (3 - 2 * t);
}
/** Writes the instance matrices of `mesh` from `state`: one pass, one upload. */
export function writeLeafInstances(mesh: THREE.InstancedMesh, state: LeafState): void {
  const bounds = LEAF_BOUNDS;
  for (let index = 0; index < state.count; index += 1) {
    const x = state.x[index] as number;
    const z = state.z[index] as number;
    const phase = state.phase[index] as number;
    POSITION.set(x, terrainHeight(x, z) + (state.y[index] as number), z);
    TILT.set(0.9 * Math.sin(phase * 1.7), state.spin[index] as number, 0.7 * Math.cos(phase));
    ROTATION.setFromEuler(TILT);
    const edge = Math.min(x - bounds.minX, bounds.maxX - x, z - bounds.minZ, bounds.maxZ - z);
    const size = (state.size[index] as number) * shrink(edge);
    SCALE.set(size * LEAF_SHAPE.width, size * LEAF_SHAPE.height, 1);
    MATRIX.compose(POSITION, ROTATION, SCALE);
    mesh.setMatrixAt(index, MATRIX);
  }
  mesh.instanceMatrix.needsUpdate = true;
}
interface LeafFieldProps {
  state: LeafState;
  /** Receives the instanced mesh while it is mounted, and null after. The driver writes it each frame. */
  meshRef: MutableRefObject<THREE.InstancedMesh | null>;
}
/**
 * The drifting leaves (adapter: Three.js and React). One instanced mesh of small flat leaves with one shared
 * geometry and material: one draw call, no shadows, no light. It does not move them: `AtmosphereDriver` does.
 */
export default function LeafField({ state, meshRef }: LeafFieldProps) {
  const geometry = useDisposable(() => new THREE.CircleGeometry(0.5, 6));
  const material = useDisposable(() => new THREE.MeshBasicMaterial({ color: LEAF_COLOR, side: THREE.DoubleSide }));
  const mesh = useDisposable(() => {
    const instanced = new THREE.InstancedMesh(geometry, material, state.count);
    instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // The leaves drift far from where the first frame put them.
    instanced.frustumCulled = false;
    instanced.castShadow = false;
    instanced.receiveShadow = false;
    writeLeafInstances(instanced, state);
    return instanced;
  }, [geometry, material, state]);
  useEffect(() => {
    meshRef.current = mesh;
    return () => {
      meshRef.current = null;
    };
  }, [mesh, meshRef]);
  return <primitive object={mesh} />;
}
