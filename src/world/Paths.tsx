import { useMemo } from 'react';
import * as THREE from 'three';
import { COLORS } from './config';
import { useDisposable } from './geometryUtils';
import { applyPathWear, createWornPathsGeometry } from './pathWearMaterial';
import { SURFACE_TILE, withWorldUvs } from './surface/surfaceTextures';
import { useSurfaceMaterial } from './surface/useSurfaceMaterial';
import { terrainHeight } from './terrain';

/**
 * Every path as one worn ribbon draped over the terrain: ragged edges that fade into soil, grime and
 * moss, missing stones, puddles that catch the moonlight, and cart ruts down the main road. One draw call.
 */
export default function Paths() {
  const geometry = useDisposable(() => withWorldUvs(createWornPathsGeometry(terrainHeight), SURFACE_TILE.path));
  const material = useSurfaceMaterial('path', {
    color: COLORS.path,
    flatShading: true,
    roughness: 1,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  // Set before the first frame compiles the material.
  useMemo(() => applyPathWear(material), [material]);
  return <mesh geometry={geometry} material={material} />;
}
