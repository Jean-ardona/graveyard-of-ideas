import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useHeldTombs } from '../cinematics/resurrectionSession';
import type { QualityLevel } from '../domain/types';
import { useAppStore } from '../store/appStore';
import { useDisposable } from './geometryUtils';
import { terrainHeight } from './terrain';
import { toTombDescriptors, withHeldTombs } from './tombLogic';
import type { TombDescriptor } from './tombLogic';
import { createVineGeometry, createVineMaterial, tombVine } from './vineAssets';
import { wrappedSlots } from './vines';

/** The fields of a tomb that decide where its vine goes. */
type VineTomb = Pick<TombDescriptor, 'slot' | 'x' | 'z' | 'rotation' | 'lean' | 'shape'>;

/**
 * Thorny vines climbing some of the tombs (adapter: Three.js and React). Only tombs that stand are wrapped,
 * including one kept for a running resurrection, so a vine leaves with its tomb. All of them are one
 * merged mesh, rebuilt only when the set of wrapped tombs changes.
 */
export default function TombVines({ quality }: { quality: QualityLevel }) {
  const projects = useAppStore((state) => state.data.projects);
  const held = useHeldTombs();
  const descriptors = useMemo(() => withHeldTombs(toTombDescriptors(projects), held), [projects, held]);
  // Only the placement of the wrapped tombs matters: a renamed project does not rebuild the vines.
  const key = useMemo(() => {
    const slots = new Set(wrappedSlots(descriptors.map((descriptor) => descriptor.slot), quality));
    const wrapped: VineTomb[] = descriptors
      .filter((descriptor) => slots.has(descriptor.slot))
      .map(({ slot, x, z, rotation, lean, shape }) => ({ slot, x, z, rotation, lean, shape }))
      .sort((a, b) => a.slot - b.slot);
    return JSON.stringify(wrapped);
  }, [descriptors, quality]);
  const material = useDisposable(createVineMaterial);
  const mesh = useMemo(() => {
    const wrapped = JSON.parse(key) as VineTomb[];
    const geometry = createVineGeometry(wrapped.map((tomb) => tombVine(tomb, terrainHeight)));
    return geometry === null ? null : new THREE.Mesh(geometry, material);
  }, [key, material]);
  useEffect(() => () => mesh?.geometry.dispose(), [mesh]);
  return mesh === null ? null : <primitive object={mesh} />;
}
