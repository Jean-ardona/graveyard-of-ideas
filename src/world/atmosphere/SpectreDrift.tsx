import { useEffect } from 'react';
import * as THREE from 'three';
import { useDisposable } from '../geometryUtils';
import { terrainHeight } from '../terrain';
import { emitCue } from './cues';
import { spectreOpacity, spectrePath, whisperDue } from './spectres';
import type { SpectreState, Vec2, Vec3 } from './spectres';
import { spectrePixels } from './spectreTexture';
/** Width and height of a spectre in meters, and of its picture in pixels. */
const SPECTRE_SIZE = { width: 1.5, height: 2.8 } as const;
const TEXTURE_SIZE = { width: 64, height: 128 } as const;
/** Below this opacity a spectre is not drawn at all. */
const HIDDEN_BELOW = 0.003;
/** Scratch point for the frame loop: reused, never allocated per frame. */
const POINT: Vec3 = { x: 0, y: 0, z: 0 };
export interface SpectreSprites {
  readonly group: THREE.Group;
  readonly sprites: readonly THREE.Sprite[];
  dispose(): void;
}
/** One translucent black sprite per spectre, sharing one texture (which the caller owns). */
export function createSpectreSprites(count: number, texture: THREE.Texture): SpectreSprites {
  const group = new THREE.Group();
  const materials: THREE.SpriteMaterial[] = [];
  const sprites: THREE.Sprite[] = [];
  for (let index = 0; index < count; index += 1) {
    const material = new THREE.SpriteMaterial({ map: texture, color: 0x000000, transparent: true, depthWrite: false, opacity: 0 });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(SPECTRE_SIZE.width, SPECTRE_SIZE.height, 1);
    sprite.visible = false;
    materials.push(material);
    sprites.push(sprite);
    group.add(sprite);
  }
  return {
    group,
    sprites,
    dispose() {
      group.removeFromParent();
      materials.forEach((material) => material.dispose());
    },
  };
}
/**
 * Moves and fades every spectre for one frame. `time` drives the drift and the fade cycle (it is slowed by
 * calm mode); `clockTime` is the plain scene clock that the whisper cooldown counts in. Allocates nothing.
 */
export function writeSpectres(
  sprites: readonly THREE.Sprite[],
  state: SpectreState,
  anchors: readonly Vec2[],
  time: number,
  clockTime: number,
  viewer: THREE.Vector3,
): void {
  for (let index = 0; index < sprites.length; index += 1) {
    const sprite = sprites[index] as THREE.Sprite;
    spectrePath(index, time, anchors, POINT);
    sprite.position.set(POINT.x, terrainHeight(POINT.x, POINT.z) + POINT.y, POINT.z);
    const opacity = spectreOpacity(index, time, Math.hypot(viewer.x - POINT.x, viewer.z - POINT.z));
    (sprite.material as THREE.SpriteMaterial).opacity = opacity;
    sprite.visible = opacity > HIDDEN_BELOW;
    if (whisperDue(state, index, opacity, clockTime)) emitCue('whisper');
  }
}
interface SpectreDriftProps {
  count: number;
  /** Receives the sprites while mounted, and an empty list after. The driver writes them each frame. */
  spritesRef: { current: readonly THREE.Sprite[] };
}
/** The sprites of a driver that has none mounted. */
export const NO_SPECTRES: readonly THREE.Sprite[] = [];
/**
 * The distant spectres (adapter: Three.js and React). A few dark, translucent sprites that share one
 * generated texture; no light, no shadow. It does not move them: `AtmosphereDriver` does.
 */
export default function SpectreDrift({ count, spritesRef }: SpectreDriftProps) {
  const texture = useDisposable(() => {
    const made = new THREE.DataTexture(spectrePixels(TEXTURE_SIZE.width, TEXTURE_SIZE.height), TEXTURE_SIZE.width, TEXTURE_SIZE.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    made.magFilter = THREE.LinearFilter;
    made.minFilter = THREE.LinearMipmapLinearFilter;
    made.generateMipmaps = true;
    made.colorSpace = THREE.NoColorSpace;
    made.needsUpdate = true;
    return made;
  });
  const spectres = useDisposable(() => createSpectreSprites(count, texture), [count, texture]);
  useEffect(() => {
    spritesRef.current = spectres.sprites;
    return () => {
      spritesRef.current = NO_SPECTRES;
    };
  }, [spectres, spritesRef]);
  return <primitive object={spectres.group} />;
}

