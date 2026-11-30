import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLORS } from './config';
import { createRandom } from './layout';
import type { TombDescriptor } from './tombLogic';
import { TOMB_VINE_HANGER, tombVinePath } from './vines';
import type { Point3, TombVinePoint, Vine, VineStrand } from './vines';

/**
 * The vines on the GPU (adapter: Three.js, no React). Each strand becomes a tube that tapers from its root
 * to its tip, with small thorns along it; every vine of a kind is merged into one geometry in world space,
 * so all the creeping vines are one draw call and all the grave vines another.
 */

/** Tube rings per metre of strand, and sides per ring. */
export const RINGS_PER_METRE = 9;
export const TUBE_SIDES = 5;
/** Metres between two thorns, and their size. */
export const THORN_SPACING = 0.28;
export const THORN_LENGTH = 0.06;
export const THORN_RADIUS = 0.011;

function strandLength(points: readonly Point3[]): number {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1] as Point3;
    const b = points[index] as Point3;
    length += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return length;
}

/** A tube along a smooth curve through `strand`'s points, its radius falling from start to end. */
export function taperedTube(strand: VineStrand): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(strand.points.map((point) => new THREE.Vector3(point.x, point.y, point.z)), false, 'centripetal');
  const segments = Math.max(4, Math.round(strandLength(strand.points) * RINGS_PER_METRE));
  const frames = curve.computeFrenetFrames(segments, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (let ring = 0; ring <= segments; ring += 1) {
    const t = ring / segments;
    curve.getPointAt(t, point);
    const radius = strand.radiusStart + (strand.radiusEnd - strand.radiusStart) * t;
    const n = frames.normals[ring] as THREE.Vector3;
    const b = frames.binormals[ring] as THREE.Vector3;
    for (let side = 0; side < TUBE_SIDES; side += 1) {
      const angle = (side / TUBE_SIDES) * Math.PI * 2;
      normal.set(0, 0, 0).addScaledVector(n, Math.cos(angle)).addScaledVector(b, Math.sin(angle)).normalize();
      positions.push(point.x + normal.x * radius, point.y + normal.y * radius, point.z + normal.z * radius);
      normals.push(normal.x, normal.y, normal.z);
    }
    if (ring > 0) {
      const a = (ring - 1) * TUBE_SIDES;
      const c = ring * TUBE_SIDES;
      for (let side = 0; side < TUBE_SIDES; side += 1) {
        const next = (side + 1) % TUBE_SIDES;
        indices.push(a + side, c + side, a + next, a + next, c + side, c + next);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Small cones along a strand, alternating sides and leaning towards its tip. */
export function thornsAlong(strand: VineStrand, seed: number): THREE.BufferGeometry[] {
  const curve = new THREE.CatmullRomCurve3(strand.points.map((point) => new THREE.Vector3(point.x, point.y, point.z)), false, 'centripetal');
  const random = createRandom(seed);
  const count = Math.floor(strandLength(strand.points) / THORN_SPACING);
  const up = new THREE.Vector3(0, 1, 0);
  const thorns: THREE.BufferGeometry[] = [];
  for (let index = 1; index < count; index += 1) {
    const t = Math.min(0.95, (index + (random() - 0.5) * 0.4) / count);
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const out = new THREE.Vector3().crossVectors(tangent, up);
    if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
    out.normalize();
    if (index % 2 === 1) out.negate();
    out.y += 0.35;
    out.addScaledVector(tangent, 0.45).normalize();
    const radius = strand.radiusStart + (strand.radiusEnd - strand.radiusStart) * t;
    const size = 0.6 + 0.4 * (1 - t);
    const spike = new THREE.ConeGeometry(THORN_RADIUS * size, THORN_LENGTH * size, 3, 1, true);
    spike.translate(0, (THORN_LENGTH * size) / 2 + radius * 0.6, 0);
    spike.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, out));
    spike.translate(point.x, point.y, point.z);
    spike.deleteAttribute('uv');
    thorns.push(spike);
  }
  return thorns;
}

/** Every strand of every vine, as tubes and thorns, merged into one geometry. `null` for no vine. */
export function createVineGeometry(vines: readonly Vine[]): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  vines.forEach((vine, vineIndex) => {
    vine.forEach((strand, strandIndex) => {
      if (strand.points.length < 2) return;
      parts.push(taperedTube(strand));
      if (strand.thorns) parts.push(...thornsAlong(strand, 977 + vineIndex * 31 + strandIndex));
    });
  });
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (merged === null) throw new Error('vine parts have different attributes');
  merged.computeBoundingSphere();
  return merged;
}

/**
 * The grave vine of a tomb in world space: the tomb-space path turned with the tomb (its yaw and its lean),
 * with the points that rest on the ground following the terrain instead.
 */
export function tombVine(descriptor: Pick<TombDescriptor, 'slot' | 'x' | 'z' | 'rotation' | 'lean' | 'shape'>, groundAt: (x: number, z: number) => number): Vine {
  const mirrored = descriptor.slot % 2 === 1;
  const transform = new THREE.Matrix4().compose(
    new THREE.Vector3(descriptor.x, groundAt(descriptor.x, descriptor.z), descriptor.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, descriptor.rotation, descriptor.lean)),
    new THREE.Vector3(1, 1, 1),
  );
  const place = (point: TombVinePoint): Point3 => {
    const world = new THREE.Vector3(point.x, point.y, point.z).applyMatrix4(transform);
    return point.ground ? { x: world.x, y: groundAt(world.x, world.z) - 0.02, z: world.z } : { x: world.x, y: world.y, z: world.z };
  };
  const main: VineStrand = { points: tombVinePath(descriptor.shape, mirrored).map(place), radiusStart: 0.034, radiusEnd: 0.008, thorns: true };
  const hanger: VineStrand = {
    points: TOMB_VINE_HANGER.map((point) => place({ ...point, x: mirrored ? -point.x : point.x })),
    radiusStart: 0.012,
    radiusEnd: 0.004,
    thorns: false,
  };
  return [main, hanger];
}

export function createVineMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: COLORS.vine, roughness: 1 });
}
