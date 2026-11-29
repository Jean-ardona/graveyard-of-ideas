import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import type * as THREE from 'three';
import type { QualityLevel } from './domain';
import {
  BookReader,
  BookSequenceDriver,
  ensureBookFont,
  useReadingInput,
  useReadingPhase,
} from './book';
import BurialDriver from './cinematics/BurialDriver';
import ResurrectionDriver from './cinematics/ResurrectionDriver';
import IntroDriver from './cinematics/intro/IntroDriver';
import { useIntroPhase } from './cinematics/introSession';
import { launchIntro } from './cinematics/introLaunch';
import { introVoice } from './cinematics/intro/introVoice';
import { useResurrecting } from './cinematics/resurrectionSession';
import FreezeBridge from './interaction/FreezeBridge';
import { closeMenuForPlain, useMenuOpen } from './interaction/menuSession';
import { frameloopFor } from './interaction/sceneFreeze';
import { useSceneFrozen } from './interaction/useSceneFrozen';
import { requestPointer } from './interaction/pointerLock';
import { attachRisenSession, useRisenPhase } from './interaction/risenSession';
import { attachRitualSession, useRitualNotice, useRitualPhase } from './interaction/ritualSession';
import RisenBook from './grimoire/RisenBook';
import { appStore, useAppStore } from './store/appStore';
import NightScene from './world/NightScene';
import { nextQuality, qualityLabel, resolvePreset } from './world/quality';
import QualityNotice from './ui/QualityNotice';
import FpsTracker from './world/FpsTracker';
import FpsCounter from './world/FpsCounter';
import type { RenderStats } from './world/renderStats';
import ControlsHint from './ui/ControlsHint';
import PointerHud from './ui/PointerHud';
import InteractionPrompt from './ui/InteractionPrompt';
import { useDemoProjectsKey } from './ui/useDemoProjectsKey';
import { COPY, qualityLowered } from './ui/copy';
import { Button } from './ui/kit';
import RitualOverlay from './ui/ritual/RitualOverlay';
import GameMenu from './ui/menu/GameMenu';
import { useMenuKeys } from './ui/menu/useMenuKeys';
import { PlainBoundary, PlainMode } from './ui/plain';
import { SummonLayer } from './ui/summon';
import IntroOverlay from './ui/intro/IntroOverlay';
import MuteButton from './ui/audio/MuteButton';
import EntranceScreen from './ui/entrance/EntranceScreen';
import { enterGraveyard, finishLeaving, holdsWorld, initialEntrance } from './ui/entrance/entranceState';

/** Returns true if the browser can create a WebGL context. */
function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

const NOTICE_MS = 5000;

export default function App() {
  const statsRef = useRef<RenderStats>({ fps: 0, calls: 0 });
  const [webglOk] = useState<boolean>(() => isWebGLAvailable());
  const [contextLost, setContextLost] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const quality = useAppStore((state) => state.data.prefs.quality);
  const reducedMotion = useAppStore((state) => state.data.prefs.reducedMotion);
  const preset = useMemo(() => resolvePreset(quality, reducedMotion), [quality, reducedMotion]);

  const ritualPhase = useRitualPhase();
  const ritualNotice = useRitualNotice();
  const resurrecting = useResurrecting();
  const risenOpen = useRisenPhase() !== 'closed';
  const menuOpen = useMenuOpen();
  const [plainOpen, setPlainOpen] = useState(false);
  const [entrance, setEntrance] = useState(initialEntrance);
  const titleHeld = holdsWorld(entrance);
  const introActive = useIntroPhase() !== 'idle';
  const busy = useReadingPhase() !== 'closed' || ritualPhase !== 'idle' || resurrecting || risenOpen || plainOpen || introActive;
  const inputLocked = busy || menuOpen || titleHeld;
  const frozen = useSceneFrozen();

  useEffect(() => attachRitualSession(), []);
  useEffect(() => attachRisenSession(), []);

  const hasRestingProject = useAppStore((state) =>
    state.data.projects.some((project) => project.status === 'resting'),
  );
  const fontRequested = useRef(false);
  useEffect(() => {
    if (!hasRestingProject || fontRequested.current) return;
    fontRequested.current = true;
    void ensureBookFont();
  }, [hasRestingProject]);

  // First visit: the guardian intro starts once the title screen is gone. The seen flag is saved when it starts.
  const introSeen = useAppStore((state) => state.data.prefs.introSeen);
  useEffect(() => {
    if (entrance === 'gone' && !introSeen) launchIntro();
  }, [entrance, introSeen]);
  // Only the first voice line is loaded ahead, while the title screen is up; the others load as the intro goes.
  useEffect(() => {
    if (!introSeen) introVoice.preload(0);
  }, [introSeen]);

  useReadingInput();
  useDemoProjectsKey();
  useMenuKeys(webglOk && !plainOpen && !titleHeld);

  const osReducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const enterWorld = useCallback(() => setEntrance((phase) => enterGraveyard(phase, reducedMotion || osReducedMotion)), [reducedMotion, osReducedMotion]);
  const leaveEntrance = useCallback(() => setEntrance(finishLeaving), []);

  const cycleQuality = useCallback(() => {
    appStore.getState().setQuality(nextQuality(appStore.getState().data.prefs.quality));
  }, []);

  const lowerQualityAutomatically = useCallback((lighter: QualityLevel) => {
    appStore.getState().setQuality(lighter);
    setNotice(qualityLowered(qualityLabel(lighter)));
    if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
    },
    [],
  );

  /** Tracks the live canvas and reports its context loss. A replaced canvas is ignored. */
  const watchCanvas = useCallback(({ gl }: { gl: THREE.WebGLRenderer }) => {
    const canvas = gl.domElement;
    liveCanvasRef.current = canvas;
    canvas.addEventListener('webglcontextlost', (event) => {
      if (liveCanvasRef.current !== canvas) return;
      event.preventDefault(); // prevent automatic restore attempt
      setContextLost(true);
    });
  }, []);

  if (!webglOk) {
    return (
      <PlainMode notice={[COPY.screens.noWebgl, COPY.screens.noWebglHelp]} />
    );
  }

  if (contextLost) {
    return (
      <div className="kit-screen">
        <p>{COPY.screens.contextLost}</p>
        <p>{COPY.screens.contextLostHelp}</p>
        <Button onClick={() => window.location.reload()}>{COPY.screens.reload}</Button>
      </div>
    );
  }

  const openPlain = (): void => {
    if (closeMenuForPlain()) setPlainOpen(true);
  };
  const closePlain = (): void => {
    setPlainOpen(false);
    requestPointer();
  };

  return (
    <PlainBoundary notice={[COPY.plain.sceneFailed]}>
      <div className="kit-world">
        <div style={{ width: '100%', height: '100%' }}>
          {/* Antialiasing is fixed when a WebGL context is created, so the canvas is recreated when it changes. */}
          <Canvas
            key={preset.antialias ? 'antialias' : 'plain'}
            dpr={[1, preset.pixelRatioCap]}
            gl={{ antialias: preset.antialias }}
            shadows={false}
            camera={{ fov: 60, near: 0.1, far: 200 }}
            style={{ width: '100%', height: '100%' }}
            onCreated={watchCanvas}
            frameloop={frameloopFor(frozen)}
          >
            <FreezeBridge frozen={frozen} />
            <NightScene preset={preset} quality={quality} inputLocked={inputLocked} />
            <BookSequenceDriver />
            <BurialDriver />
            <ResurrectionDriver />
            <IntroDriver />
            <FpsTracker statsRef={statsRef} quality={quality} onAutoLower={lowerQualityAutomatically} />
          </Canvas>
        </div>
        <FpsCounter statsRef={statsRef} quality={quality} onCycleQuality={cycleQuality} />
        <QualityNotice message={ritualNotice ?? notice} />
        <PointerHud />
        <InteractionPrompt inputLocked={inputLocked} />
        {titleHeld || introActive ? null : <ControlsHint />}
        <BookReader />
        <RitualOverlay />
        <RisenBook />
        <SummonLayer />
        <IntroOverlay />
        {titleHeld || introActive ? null : <MuteButton />}
        <GameMenu available={!busy && !titleHeld} onPlain={openPlain} />
        {plainOpen ? <PlainMode onBack={closePlain} /> : null}
        <EntranceScreen phase={entrance} reducedMotion={reducedMotion || osReducedMotion} onEnter={enterWorld} onGone={leaveEntrance} />
      </div>
    </PlainBoundary>
  );
}
