import * as THREE from 'three';
import type { QualityLevel } from '../../domain/types';
import { TOKENS } from '../../ui/theme/tokens';
import type { Point3 } from '../lookAtSlot';
import { GUARDIAN_POINT_SIZE, ORB_RADIUS } from './guardianParticles';
import type { GuardianBuffers } from './guardianParticles';

/**
 * The guardian as a few additive objects (adapter: Three.js, no React): one `THREE.Points` for the
 * shell, a soft halo sprite around it, a small bright sparkle at its center, and a flat glow on the
 * ground below that stands in for the light it casts. No scene light and no post-processing, so the
 * materials already in the scene keep their shaders. Four draw calls.
 */

const DOT_SIZE = 32;
const GLOW_SIZE = 128;

/** Halo diameter in orb diameters, the sparkle diameter in meters, and the ground glow diameter in meters. */
const HALO_SCALE = 3.6;
const SPARKLE_SIZE = 0.12;
const GROUND_GLOW_SIZE = 3;
/** Opacity of each glow at full intensity. */
const HALO_OPACITY = 0.5;
const SPARKLE_OPACITY = 0.95;
const GROUND_OPACITY = 0.4;
/** Meters above the ground the glow floats, so it never sinks into the terrain. */
const GROUND_LIFT = 0.05;

/** A white radial gradient. A missing 2D context gives `null`, and the objects draw as plain squares. */
function createGradientTexture(size: number, stops: ReadonlyArray<readonly [number, number]>): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context === null) return null;
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, alpha] of stops) gradient.addColorStop(offset, `rgba(255,255,255,${alpha})`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glowMaterial(map: THREE.Texture | null, color: string): THREE.SpriteMaterial {
  return new THREE.SpriteMaterial({
    map,
    color,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    toneMapped: false,
    opacity: 0,
  });
}

export class GuardianOrb {
  readonly group: THREE.Group;
  private readonly points: THREE.Points;
  private readonly halo: THREE.Sprite;
  private readonly sparkle: THREE.Sprite;
  private readonly ground: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly groundGeometry: THREE.PlaneGeometry;
  private readonly materials: THREE.Material[];
  private readonly textures: Array<THREE.CanvasTexture | null>;
  private readonly positions: THREE.BufferAttribute;
  private readonly colors: THREE.BufferAttribute;
  private disposed = false;

  constructor(buffers: GuardianBuffers, quality: QualityLevel) {
    const dot = createGradientTexture(DOT_SIZE, [[0, 1], [0.35, 0.45], [1, 0]]);
    const glow = createGradientTexture(GLOW_SIZE, [[0, 1], [0.15, 0.55], [0.4, 0.18], [0.7, 0.05], [1, 0]]);
    this.textures = [dot, glow];
    this.positions = new THREE.BufferAttribute(buffers.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.colors = new THREE.BufferAttribute(buffers.colors, 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('color', this.colors);
    const pointMaterial = new THREE.PointsMaterial({
      size: GUARDIAN_POINT_SIZE[quality],
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
      map: dot,
    });
    this.points = new THREE.Points(this.geometry, pointMaterial);
    // The orb moves far from where the first frame put it.
    this.points.frustumCulled = false;
    const haloMaterial = glowMaterial(glow, TOKENS.guardian.glow);
    const sparkleMaterial = glowMaterial(glow, TOKENS.guardian.core);
    this.halo = new THREE.Sprite(haloMaterial);
    this.sparkle = new THREE.Sprite(sparkleMaterial);
    const groundMaterial = new THREE.MeshBasicMaterial({
      map: glow,
      color: TOKENS.guardian.glow,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
      opacity: 0,
    });
    this.groundGeometry = new THREE.PlaneGeometry(1, 1);
    this.ground = new THREE.Mesh(this.groundGeometry, groundMaterial);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.scale.set(GROUND_GLOW_SIZE, GROUND_GLOW_SIZE, 1);
    this.materials = [pointMaterial, haloMaterial, sparkleMaterial, groundMaterial];
    this.group = new THREE.Group();
    this.group.add(this.ground, this.points, this.halo, this.sparkle);
    this.group.visible = false;
  }

  /**
   * Moves the glow objects to `center` and sets how strongly they shine. `glow` in [0, 1] is the shine,
   * `breath` the scale of the orb (about 1), `presence` in [0, 1] shows and hides the whole guardian.
   * The caller fills the point buffers; this only marks them for upload. Allocates nothing.
   */
  apply(center: Point3, groundY: number, glow: number, breath: number, presence: number): void {
    if (this.disposed) return;
    this.positions.needsUpdate = true;
    this.colors.needsUpdate = true;
    this.group.visible = presence > 0;
    const halo = ORB_RADIUS * 2 * HALO_SCALE * breath;
    this.halo.position.set(center.x, center.y, center.z);
    this.halo.scale.set(halo, halo, 1);
    this.halo.material.opacity = HALO_OPACITY * glow;
    this.sparkle.position.set(center.x, center.y, center.z);
    this.sparkle.scale.set(SPARKLE_SIZE * breath, SPARKLE_SIZE * breath, 1);
    this.sparkle.material.opacity = SPARKLE_OPACITY * glow;
    this.ground.position.set(center.x, groundY + GROUND_LIFT, center.z);
    (this.ground.material as THREE.MeshBasicMaterial).opacity = GROUND_OPACITY * glow;
  }

  /** Removes the objects from their parent and frees geometries, materials and textures once. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.removeFromParent();
    this.geometry.dispose();
    this.groundGeometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture?.dispose();
  }
}
