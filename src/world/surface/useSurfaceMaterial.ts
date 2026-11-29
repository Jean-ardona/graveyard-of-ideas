import { useEffect } from 'react';
import * as THREE from 'three';
import { useDisposable } from '../geometryUtils';
import { attachSurface } from './surfaceLoader';
import type { SurfaceKind } from './surfacePixels';

/**
 * A standard material wearing the texture of `kind`: the generated texture at once, the photo once it has
 * loaded. `parameters` are read once, when the material is made. The material and its textures are
 * disposed with the component.
 */
export function useSurfaceMaterial(kind: SurfaceKind, parameters: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const material = useDisposable(() => new THREE.MeshStandardMaterial(parameters));
  useEffect(() => attachSurface(kind, [material]), [kind, material]);
  return material;
}
