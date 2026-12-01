import * as THREE from 'three';
import type { QualityLevel } from '../../domain/types';
import { claimCamera, releaseCamera } from '../../interaction/cameraOverride';
import { playerSession } from '../../interaction/playerSession';
import { terrainHeight } from '../../world/terrain';
import { createCameraPose } from '../cameraPose';
import type { CameraPose } from '../cameraPose';
import type { Point3 } from '../lookAtSlot';
import { GuardianOrb } from './guardianOrb';
import { GUARDIAN_COUNT, createGuardianBuffers, glowIntensity, orbBreath, writeGuardian } from './guardianParticles';
import type { AnchorSampler, GuardianBuffers } from './guardianParticles';
import { writeGuardianAnchor, writeGuardianDrift, writeIntroCamera } from './introCamera';
import { INTRO_LINES, VOICE_WAIT_SECONDS } from './introScript';
import { clampDelta, createIntroTimeline, presenceAt, setLineSeconds, skipIntro, tickIntro } from './introTimeline';
import type { IntroTimeline } from './introTimeline';
import { introVoice } from './introVoice';
import type { IntroVoice } from './introVoice';
import { createIntroLayout, guardianStartAnchor } from './introWaypoints';

export interface IntroRunInput {
  scene: THREE.Object3D;
  /** Its pose at the start is the pose the intro starts from and returns to. */
  camera: THREE.Camera;
  quality: QualityLevel;
  /** The voice files. The shared voice by default, so line 1 can already be loaded. */
  voice?: IntroVoice;
}

/** One playing intro. Created when it starts, disposed when it ends, is skipped or is torn down. */
export interface IntroRun {
  readonly timeline: IntroTimeline;
  readonly buffers: GuardianBuffers;
  /** The player's pose, captured once at the start and only read. The camera starts and ends here. */
  readonly player: CameraPose;
  /** Advances the intro and writes every visual and sound. Returns true once it is over. Allocates nothing per frame. */
  tick(dt: number): boolean;
  /** Jumps to the final state (the camera at the player's pose, no sound) and releases the camera. Safe to call at any time. */
  skip(): void;
  /** Stops and releases the sound, releases the camera, and removes and disposes every temporary object. Safe to call twice. */
  dispose(): void;
}

export function createIntroRun(input: IntroRunInput): IntroRun {
  const { camera, scene } = input;
  const voice = input.voice ?? introVoice;
  const timeline = createIntroTimeline();
  const buffers = createGuardianBuffers(GUARDIAN_COUNT[input.quality]);
  const guardian = new GuardianOrb(buffers, input.quality);
  const layout = createIntroLayout();
  // The player's pose, captured once and only read: the run never writes `playerSession`.
  const player = createCameraPose();
  player.x = camera.position.x;
  player.y = camera.position.y;
  player.z = camera.position.z;
  player.yaw = playerSession.yaw;
  player.pitch = playerSession.pitch;
  const start: Point3 = { x: 0, y: 0, z: 0 };
  guardianStartAnchor(player, start);
  const anchor: Point3 = { x: 0, y: 0, z: 0 };
  /** From the orb toward the camera: the rim of the shell is where it is seen edge-on. */
  const view: Point3 = { x: 0, y: 0, z: 1 };
  /** Where the guardian is at any time, floating: the particles that trail ask for earlier times. Created once. */
  const follow: AnchorSampler = (time, out) =>
    writeGuardianDrift(time, presenceAt(timeline.schedule, time), writeGuardianAnchor(timeline.schedule, time, start, layout.anchors, out));
  const pose = createCameraPose();
  scene.add(guardian.group);
  let ownsCamera = true;
  claimCamera();
  let disposed = false;
  /** Index of the line whose voice is playing, or -1. */
  let playing = -1;
  /** Seconds the timeline has waited at the start of a line for its voice file. */
  let waited = 0;
  /** Lines whose file was given up on: they go on in silence, even if the file reports a length later. */
  const silent: boolean[] = INTRO_LINES.map(() => false);
  // Only the first file is loaded before the cinematic starts; each other file is asked for when the line before it starts.
  voice.preload(0);

  /** Hands the camera back to the player controller. Safe to call twice. */
  function releaseOwnCamera(): void {
    if (!ownsCamera) return;
    ownsCamera = false;
    releaseCamera();
  }

  /** Gives the timeline the length of every file that has reported one, or has failed (the text estimate then stands in). */
  function syncVoice(): void {
    for (let index = 0; index < INTRO_LINES.length; index += 1) {
      if (timeline.seconds[index] !== undefined) continue;
      const status = voice.status(index);
      if (status === 'ready') setLineSeconds(timeline, index, voice.seconds(index));
      else if (status === 'failed') {
        silent[index] = true;
        setLineSeconds(timeline, index, Number.NaN);
      }
    }
  }

  /** Starts the voice of a line that has just begun and stops it when the line has ended. */
  function followLines(): void {
    const line = timeline.progress.line;
    if (line === playing) return;
    if (playing >= 0) voice.stop();
    playing = line;
    if (line < 0) return;
    if (silent[line] !== true) voice.play(line);
    voice.preload(line + 1);
  }

  /** Copies the numbers of the current elapsed time into the camera and the guardian. */
  function write(): void {
    const { elapsed, progress, schedule } = timeline;
    if (ownsCamera) {
      writeIntroCamera(schedule, elapsed, player, layout.poses, pose);
      camera.position.set(pose.x, pose.y, pose.z);
      camera.rotation.set(pose.pitch, pose.yaw, 0);
    }
    writeGuardianDrift(elapsed, progress.presence, writeGuardianAnchor(schedule, elapsed, start, layout.anchors, anchor));
    view.x = camera.position.x - anchor.x;
    view.y = camera.position.y - anchor.y;
    view.z = camera.position.z - anchor.z;
    writeGuardian(buffers, elapsed, follow, progress.speak, progress.presence, view);
    guardian.apply(
      anchor,
      terrainHeight(anchor.x, anchor.z),
      glowIntensity(elapsed, progress.speak, progress.presence),
      orbBreath(elapsed, progress.speak),
      progress.presence,
    );
  }

  write();

  return {
    timeline,
    buffers,
    player,
    tick(dt) {
      if (disposed) return true;
      syncVoice();
      if (timeline.waitingFor >= 0) {
        waited += clampDelta(dt);
        // A file that is slow to report a length does not hold the intro for ever: it goes on without it.
        if (waited >= VOICE_WAIT_SECONDS) {
          silent[timeline.waitingFor] = true;
          setLineSeconds(timeline, timeline.waitingFor, Number.NaN);
          waited = 0;
        }
      } else {
        waited = 0;
      }
      tickIntro(timeline, dt);
      followLines();
      write();
      if (timeline.effects.done) {
        voice.stop();
        releaseOwnCamera();
      }
      return timeline.effects.done;
    },
    skip() {
      if (disposed) return;
      voice.stop();
      playing = -1;
      skipIntro(timeline);
      write();
      releaseOwnCamera();
    },
    dispose() {
      voice.stop();
      releaseOwnCamera();
      if (disposed) return;
      disposed = true;
      voice.dispose();
      guardian.dispose();
    },
  };
}
