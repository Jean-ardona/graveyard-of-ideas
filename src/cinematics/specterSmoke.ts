import * as THREE from 'three';
import type { QualityLevel } from '../domain/types';
import { NEAR_FADE, SMOKE_TEXTURE_SIZE, SPECTER_BODY_COLOR } from './specterLook';
import type { SpecterBuffers } from './specterParticles';
import { smokePixels } from './smokeTexture';
/**
 * The specter smoke as one instanced mesh of camera-facing quads (adapter: Three.js, no React). The pure
 * buffers of `specterParticles` are the instance attributes; the adapter only marks them for upload on
 * the ticks where they can have changed, and shows the object while at least one puff is visible.
 * The quads are turned to the camera in the vertex shader, so the adapter needs no camera. One draw call,
 * no light, no shadow caster. Normal blending: every puff is the same full black, so their order does not matter.
 */
const VERTEX = /* glsl */ `
attribute vec3 aOffset;
attribute vec3 aShape;
uniform vec2 uNear;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uv;
  float c = cos(aShape.z);
  float s = sin(aShape.z);
  vec2 corner = position.xy * aShape.x;
  corner = vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y);
  vec4 view = modelViewMatrix * vec4(aOffset, 1.0);
  // A puff close to the camera fades out, so the smoke never fills the whole view.
  vAlpha = aShape.y * smoothstep(uNear.x, uNear.y, -view.z);
  view.xy += corner;
  gl_Position = projectionMatrix * view;
}
`;
const FRAGMENT = /* glsl */ `
uniform sampler2D uCloud;
uniform vec3 uBody;
varying vec2 vUv;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(uBody, texture2D(uCloud, vUv).r * vAlpha);
  if (gl_FragColor.a < 0.004) discard;
  #include <colorspace_fragment>
}
`;
export class SpecterSmoke {
  readonly object: THREE.Mesh;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly texture: THREE.DataTexture;
  private readonly offsets: THREE.InstancedBufferAttribute;
  private readonly shapes: THREE.InstancedBufferAttribute;
  private lastActive = 0;
  private disposed = false;
  constructor(buffers: SpecterBuffers, quality: QualityLevel) {
    const size = SMOKE_TEXTURE_SIZE[quality];
    this.texture = new THREE.DataTexture(smokePixels(size), size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.needsUpdate = true;
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('uv', quad.getAttribute('uv'));
    this.offsets = new THREE.InstancedBufferAttribute(buffers.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.shapes = new THREE.InstancedBufferAttribute(buffers.shape, 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aOffset', this.offsets);
    this.geometry.setAttribute('aShape', this.shapes);
    this.geometry.instanceCount = buffers.count;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uCloud: { value: this.texture },
        uBody: { value: new THREE.Color(SPECTER_BODY_COLOR) },
        uNear: { value: new THREE.Vector2(NEAR_FADE.start, NEAR_FADE.end) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.object = new THREE.Mesh(this.geometry, this.material);
    // The puffs move far from where the first frame put them.
    this.object.frustumCulled = false;
    this.object.visible = false;
  }
  /** Marks the buffers for upload only while something can change, and shows the object while `active > 0`. */
  apply(active: number): void {
    if (this.disposed) return;
    if (active > 0 || this.lastActive > 0) {
      this.offsets.needsUpdate = true;
      this.shapes.needsUpdate = true;
    }
    this.lastActive = active;
    this.object.visible = active > 0;
  }
  /** Removes the object from its parent and frees geometry, material and texture once. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.object.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
