import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { QualityLevel } from '../domain/types';
import { BONES_URL, buildBoneMeshes, extractBoneGeometries } from './boneAssets';
import type { BoneGeometries, BoneMeshes } from './boneAssets';
import { boneCounts, clearingPileCount, placeBones } from './boneLayout';
import { COLORS } from './config';
import { useDisposable } from './geometryUtils';
import { terrainHeight } from './terrain';

/** Loads the scene of a model. The GLTF loader by default; the tests pass their own. */
export type ModelLoader = (url: string) => Promise<{ scene: THREE.Object3D }>;

const gltfLoader: ModelLoader = (url) => new GLTFLoader().loadAsync(url);

/**
 * The skulls and bones half buried along the paths and among the tombs (adapter: Three.js and React).
 * The model loads after the scene is up; until then, or if it cannot load, there are simply no bones, with
 * no message. The counts come from the atmosphere budget of the quality.
 */
export default function BoneField({ quality, loadModel = gltfLoader }: { quality: QualityLevel; loadModel?: ModelLoader }) {
  const placements = useMemo(() => placeBones(boneCounts(quality), undefined, clearingPileCount(quality)), [quality]);
  const material = useDisposable(() => new THREE.MeshStandardMaterial({ color: COLORS.bone, roughness: 0.85 }));
  const [built, setBuilt] = useState<BoneMeshes | null>(null);

  useEffect(() => {
    let alive = true;
    let geometries: BoneGeometries | null = null;
    let meshes: BoneMeshes | null = null;
    loadModel(BONES_URL)
      .then((model) => {
        if (!alive) return;
        geometries = extractBoneGeometries(model.scene);
        if (geometries === null) return;
        meshes = buildBoneMeshes(geometries, placements, material, terrainHeight);
        setBuilt(meshes);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      meshes?.dispose();
      if (geometries !== null) Object.values(geometries).forEach((geometry) => geometry.dispose());
      setBuilt(null);
    };
  }, [placements, material, loadModel]);

  if (built === null) return null;
  return (
    <>
      {built.meshes.map((mesh) => (
        <primitive key={mesh.name} object={mesh} />
      ))}
    </>
  );
}
