import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { createBookModel } from '../book/bookModel';
import { COVER_OPEN_ANGLE } from '../book/bookTimings';
import type { BookAssets } from '../book/bookAssets';
import { risenMachine } from '../interaction/risenMachine';
import { stepRisenCover, visibleCoverFraction } from '../interaction/risenSession';
import { useDisposable } from './geometryUtils';
import {
  RISEN_STAND_TOP_HEIGHT,
  RISEN_STAND_TOP_TILT,
  createRisenStandAssets,
  placeRisenBook,
  tintRisenBook,
} from './risenStandAssets';
import { RISEN_STAND_POSITION, registerRisenStand } from './risenStandLogic';
import { terrainHeight } from './terrain';

const TOP_ROTATION: [number, number, number] = [RISEN_STAND_TOP_TILT, 0, 0];
const TOP_POSITION: [number, number, number] = [0, RISEN_STAND_TOP_HEIGHT, 0];

/**
 * The stand of the book of the risen, on the porch of the hut. The small closed book on its tilted top
 * shares the geometry of every other book, glows faintly cool and is not a tomb book: it is not in
 * the handle registry and has no leaf texture, curl or page overlay. Only the cover turns, and the
 * frame loop writes it only while the cover moves; every other change of phase writes it once.
 */
export default function RisenStand({ bookAssets }: { bookAssets: BookAssets }) {
  const y = terrainHeight(RISEN_STAND_POSITION.x, RISEN_STAND_POSITION.z);
  const assets = useDisposable(createRisenStandAssets);
  const book = useMemo(() => {
    const model = createBookModel(bookAssets);
    placeRisenBook(model.root);
    return { model, look: tintRisenBook(model, bookAssets) };
  }, [bookAssets]);

  useEffect(() => () => book.look.dispose(), [book]);
  useEffect(() => registerRisenStand(y), [y]);

  useEffect(() => {
    const hinge = book.model.parts.cover;
    const write = (): void => {
      hinge.rotation.y = -COVER_OPEN_ANGLE * visibleCoverFraction();
    };
    write();
    return risenMachine.subscribe(write);
  }, [book]);

  useFrame((_, delta) => {
    const phase = risenMachine.phase();
    if (phase !== 'opening' && phase !== 'covering') return;
    stepRisenCover(delta);
    book.model.parts.cover.rotation.y = -COVER_OPEN_ANGLE * visibleCoverFraction();
  });

  return (
    <group position={[RISEN_STAND_POSITION.x, y, RISEN_STAND_POSITION.z]}>
      <mesh geometry={assets.geometry} material={assets.material} />
      <group position={TOP_POSITION} rotation={TOP_ROTATION}>
        <mesh geometry={assets.topGeometry} material={assets.material} />
        <primitive object={book.model.root} />
      </group>
    </group>
  );
}
