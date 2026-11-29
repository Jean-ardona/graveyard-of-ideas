import { COLORS } from './config';
import { useDisposable } from './geometryUtils';
import { SURFACE_TILE, withWorldUvs } from './surface/surfaceTextures';
import { useSurfaceMaterial } from './surface/useSurfaceMaterial';
import { createTerrainGeometry } from './terrain';

/** The rolling ground: dark earth, from the grass photo with its colour taken out. */
export default function GroundMesh() {
  const geometry = useDisposable(() => withWorldUvs(createTerrainGeometry(), SURFACE_TILE.soil));
  const material = useSurfaceMaterial('soil', { color: COLORS.ground, flatShading: true, roughness: 1 });
  return <mesh geometry={geometry} material={material} />;
}
