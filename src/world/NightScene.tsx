import { Fragment, useRef } from 'react';
import type * as THREE from 'three';
import { createBookAssets } from '../book';
import type { QualityLevel } from '../domain';
import { COLORS, FOG, LIGHT_BASE, MOON_DIRECTION } from './config';
import type { QualityPreset } from './quality';
import PlayerController from '../interaction/PlayerController';
import InteractionController from '../interaction/InteractionController';
import ShakeApplier from '../interaction/ShakeApplier';
import DeadTrees from './DeadTrees';
import Gate from './Gate';
import Hut from './Hut';
import Lectern from './Lectern';
import Quill from './Quill';
import RisenStand from './RisenStand';
import { useDisposable } from './geometryUtils';
import AtmosphereDriver from './atmosphere/AtmosphereDriver';
import { MODULE_ENABLED } from './atmosphere/budget';
import LightningDriver from './atmosphere/LightningDriver';
import MistWisps from './atmosphere/MistWisps';
import BoneField from './BoneField';
import GroundCover from './atmosphere/GroundCover';
import TombVines from './TombVines';
import Moon from './Moon';
import Paths from './Paths';
import MoonPool from './MoonPool';
import SlotMarks from './SlotMarks';
import Stars from './Stars';
import Tombs from './Tombs';
import StonesAndBushes from './StonesAndBushes';
import GroundMesh from './GroundMesh';

const MOONLIGHT_POSITION: [number, number, number] = [
  MOON_DIRECTION.x * 50,
  MOON_DIRECTION.y * 50,
  MOON_DIRECTION.z * 50,
];

interface NightSceneProps {
  preset: QualityPreset;
  /** Changing it rebuilds every preset-sized part of the scene and disposes the old one. */
  quality: QualityLevel;
  playerEnabled?: boolean;
  /** True while a book sequence runs: the view and walking freeze, nothing is focused. */
  inputLocked?: boolean;
}

/** The night cemetery: sky, fog, moonlight, terrain and scenery. */
export default function NightScene({
  preset,
  quality,
  playerEnabled = true,
  inputLocked = false,
}: NightSceneProps) {
  const bookAssets = useDisposable(createBookAssets);
  const ambientLight = useRef<THREE.AmbientLight>(null);
  const moonLight = useRef<THREE.DirectionalLight>(null);
  return (
    <>
      <color attach="background" args={[COLORS.sky]} />
      <fog attach="fog" args={[COLORS.fog, FOG.near, preset.fogFar]} />
      <ambientLight ref={ambientLight} color={COLORS.ambient} intensity={LIGHT_BASE.ambient} />
      <hemisphereLight args={[COLORS.moonlight, COLORS.hemiGround, 0.5]} />
      <directionalLight ref={moonLight} color={COLORS.moonlight} intensity={LIGHT_BASE.moon} position={MOONLIGHT_POSITION} />
      {MODULE_ENABLED.lightning ? <LightningDriver ambientRef={ambientLight} moonRef={moonLight} /> : null}
      <PlayerController enabled={playerEnabled} inputLocked={inputLocked} />
      <InteractionController enabled={playerEnabled && !inputLocked} />
      {MODULE_ENABLED.scares ? <ShakeApplier /> : null}
      <Fragment key={quality}>
        <Stars count={preset.starCount} />
        <DeadTrees count={preset.treeCount} />
        <StonesAndBushes stoneCount={preset.stoneCount} />
        <MistWisps quality={quality} />
        <AtmosphereDriver quality={quality} />
        <BoneField quality={quality} />
        <GroundCover quality={quality} />
        <TombVines quality={quality} />
      </Fragment>
      <Moon />
      <GroundMesh />
      <Paths />
      <MoonPool />
      <SlotMarks />
      <Tombs bookAssets={bookAssets} />
      <Gate />
      <Hut />
      <Lectern />
      <Quill />
      <RisenStand bookAssets={bookAssets} />
    </>
  );
}
