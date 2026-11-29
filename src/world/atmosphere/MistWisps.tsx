import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { QualityLevel } from '../../domain/types';
import { useComfortFlags } from '../../store/useComfortFlags';
import { COLORS } from '../config';
import { useDisposable } from '../geometryUtils';
import { terrainHeight } from '../terrain';
import { atmosphereBudget } from './budget';
import { WISP_TEXTURE_HEIGHT, WISP_TEXTURE_WIDTH, createWispFrame, createWispState, wispPixels, writeWisps } from './wisps';

/** Scratch objects for the frame loop: reused, never allocated per frame. */
const POSITION = new THREE.Vector3();
const FACING = new THREE.Quaternion();
const SCALE = new THREE.Vector3();
const MATRIX = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

function createWispTexture(): THREE.DataTexture {
  const texture = new THREE.DataTexture(wispPixels(), WISP_TEXTURE_WIDTH, WISP_TEXTURE_HEIGHT, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The drifting wisps of mist (adapter: Three.js and React). One instanced mesh of soft cards, added on top
 * of the scene with no fog of their own, so all of them are one draw call. The count comes from the
 * atmosphere budget of the quality; calm mode and reduced animations slow the drift.
 */
export default function MistWisps({ quality }: { quality: QualityLevel }) {
  const count = atmosphereBudget(quality).mistPuffs;
  const { motionScale } = useComfortFlags();
  const geometry = useDisposable(() => new THREE.PlaneGeometry(1, 1));
  const texture = useDisposable(createWispTexture);
  const material = useDisposable(
    () =>
      new THREE.MeshBasicMaterial({
        map: texture,
        color: COLORS.mist,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        side: THREE.DoubleSide,
      }),
    [texture],
  );
  const state = useMemo(() => createWispState(count), [count]);
  const frame = useMemo(() => createWispFrame(count), [count]);
  const mesh = useDisposable(() => {
    const instanced = new THREE.InstancedMesh(geometry, material, state.count);
    instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instanced.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(state.count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    // The wisps drift far from where the first frame put them.
    instanced.frustumCulled = false;
    instanced.renderOrder = 1;
    return instanced;
  }, [geometry, material, state]);

  useFrame(({ camera, clock }) => {
    writeWisps(state, clock.elapsedTime, camera.position, motionScale, terrainHeight, frame);
    const colors = mesh.instanceColor;
    for (let index = 0; index < state.count; index += 1) {
      POSITION.set(frame.x[index] as number, frame.y[index] as number, frame.z[index] as number);
      FACING.setFromAxisAngle(UP, frame.yaw[index] as number);
      SCALE.set(frame.width[index] as number, frame.height[index] as number, 1);
      MATRIX.compose(POSITION, FACING, SCALE);
      mesh.setMatrixAt(index, MATRIX);
      const glow = frame.glow[index] as number;
      colors?.setXYZ(index, glow, glow, glow);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (colors) colors.needsUpdate = true;
  });

  return <primitive object={mesh} />;
}
