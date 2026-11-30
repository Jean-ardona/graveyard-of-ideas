import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { QualityLevel } from '../../domain/types';
import { useComfortFlags } from '../../store/useComfortFlags';
import { useDisposable } from '../geometryUtils';
import { grassCount, placeGrass, placeVineRoots, vineCount } from '../groundCover';
import { createCoverMesh, createGrassMaterial, createTuftGeometry } from '../groundCoverAssets';
import type { GrassUniforms } from '../groundCoverAssets';
import { terrainHeight } from '../terrain';
import { createVineGeometry, createVineMaterial } from '../vineAssets';
import { creepingVines } from '../vines';

/**
 * The dead grass and the creeping thorny vines (adapter: Three.js and React). The grass is one instanced
 * mesh and the vines one merged mesh, so two draw calls; the counts follow the quality. The grass sways in
 * the vertex shader: the frame loop only sets the time. Calm mode and reduced animations hold it still.
 */
export default function GroundCover({ quality }: { quality: QualityLevel }) {
  const { motionScale } = useComfortFlags();
  const uniforms = useMemo<GrassUniforms>(() => ({ uGrassTime: { value: 0 }, uGrassSway: { value: 1 } }), []);
  const tuft = useDisposable(() => createTuftGeometry());
  const grassMaterial = useDisposable(() => createGrassMaterial(uniforms), [uniforms]);
  const vineMaterial = useDisposable(createVineMaterial);
  const tufts = useMemo(() => placeGrass(grassCount(quality)), [quality]);
  const grass = useDisposable(() => createCoverMesh(tuft, grassMaterial, tufts, terrainHeight), [tuft, grassMaterial, tufts]);
  const vines = useMemo(() => {
    const geometry = createVineGeometry(creepingVines(placeVineRoots(vineCount(quality)), terrainHeight));
    return geometry === null ? null : new THREE.Mesh(geometry, vineMaterial);
  }, [quality, vineMaterial]);
  useEffect(() => () => vines?.geometry.dispose(), [vines]);

  useEffect(() => {
    uniforms.uGrassSway.value = motionScale < 1 ? 0 : 1;
  }, [uniforms, motionScale]);

  useFrame(({ clock }) => {
    uniforms.uGrassTime.value = clock.elapsedTime;
  });

  return (
    <>
      <primitive object={grass} />
      {vines === null ? null : <primitive object={vines} />}
    </>
  );
}
