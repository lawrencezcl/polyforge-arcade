/**
 * The one owner of the camera transform (contract §3.6): smoothing, follow
 * poses, FOV easing and trauma shake. Games position the camera exclusively
 * through this rig so shake and easing never fight gameplay code.
 *
 * All damping is frame-rate independent: `1 - exp(-k·dt)` is the exact
 * exponential-approach factor for a variable `dt`, unlike `value += (target -
 * value) * k` which changes behaviour with frame rate.
 */
import * as THREE from 'three';
import type { CameraFollowOptions, CameraRig, Stage, Vec3 } from '@polyforge/game-sdk';

export interface CameraRigOptions {
  /** Trauma source (usually `() => fx.trauma`), read every `update`. */
  getTrauma?: () => number;
}

/** Default smoothing for `setPose` and `follow` when no damping is given. */
const DEFAULT_DAMPING = 8;
/** FOV eases a little tighter so zooms feel snappy but not mechanical. */
const FOV_DAMPING = 6;
/** Maximum positional shake in metres at trauma 1. */
const SHAKE_METRES = 0.35;
/** Maximum roll in radians at trauma 1. */
const SHAKE_ROLL = 0.035;

export function createCameraRig(stage: Stage, options: CameraRigOptions = {}): CameraRig {
  const camera = stage.camera;
  const _targetPosition = new THREE.Vector3();
  const _offset = new THREE.Vector3();
  const _lookOffsetVec = new THREE.Vector3();

  // Smoothed state lives separately from the camera: shake offsets are added
  // on top when writing the camera each frame and never feed back into it.
  const smoothedPosition = camera.position.clone();
  const smoothedLookAt = new THREE.Vector3();
  const desiredPosition = camera.position.clone();
  const desiredLookAt = new THREE.Vector3();
  {
    // Seed the look point 10 m along the current view direction.
    camera.getWorldDirection(smoothedLookAt);
    smoothedLookAt.multiplyScalar(10).add(camera.position);
    desiredLookAt.copy(smoothedLookAt);
  }

  let target: THREE.Object3D | (() => Vec3) | null = null;
  let followOptions: CameraFollowOptions | null = null;
  let snap = true;
  let desiredFov = camera.fov;
  let shakeTime = 0;

  const readTargetPosition = (out: THREE.Vector3): THREE.Vector3 => {
    if (!target) return out.copy(desiredPosition);
    if (typeof target === 'function') {
      const value = target();
      return out.set(value.x, value.y, value.z);
    }
    // World position, not local: follow targets often sit inside hierarchies.
    return target.getWorldPosition(out);
  };

  const rig: CameraRig = {
    setPose: (position, lookAt, immediate = true) => {
      target = null;
      followOptions = null;
      desiredPosition.set(position.x, position.y, position.z);
      desiredLookAt.set(lookAt.x, lookAt.y, lookAt.z);
      snap = immediate;
    },

    follow: (nextTarget, nextOptions) => {
      target = nextTarget;
      followOptions = nextOptions;
      snap = false;
      if (nextOptions.fov !== undefined) desiredFov = nextOptions.fov;
    },

    stopFollowing: () => {
      target = null;
      followOptions = null;
    },

    setFov: (fov) => {
      desiredFov = fov;
    },

    update: (dt) => {
      const step = Math.max(dt, 0);

      if (target && followOptions) {
        const targetPosition = readTargetPosition(_targetPosition);
        const lookOffset = followOptions.lookOffset ?? _zero;
        desiredPosition
          .copy(targetPosition)
          .add(_offset.set(followOptions.offset.x, followOptions.offset.y, followOptions.offset.z));
        desiredLookAt.copy(targetPosition).add(_lookOffsetVec.set(lookOffset.x, lookOffset.y, lookOffset.z));
      }

      const damping = followOptions?.damping ?? DEFAULT_DAMPING;
      const ease = snap ? 1 : 1 - Math.exp(-damping * step);
      snap = false;
      smoothedPosition.lerp(desiredPosition, ease);
      smoothedLookAt.lerp(desiredLookAt, ease);

      camera.fov += (desiredFov - camera.fov) * (1 - Math.exp(-FOV_DAMPING * step));
      camera.updateProjectionMatrix();

      camera.position.copy(smoothedPosition);
      camera.lookAt(smoothedLookAt);

      // Trauma shake: amplitude scales with trauma² so light hits stay calm
      // while heavy hits feel violent (Fredrikson et al., "Juice it or lose
      // it"). The time base only advances while there is trauma, keeping the
      // pattern continuous instead of restarting from a fixed phase.
      const trauma = Math.min(1, Math.max(0, options.getTrauma?.() ?? 0));
      if (trauma > 0) {
        shakeTime += step;
        const t = shakeTime;
        const amplitude = trauma * trauma;
        camera.position.x +=
          (Math.sin(t * 31.7) * 0.6 + Math.sin(t * 17.3 + 1.3) * 0.4) * amplitude * SHAKE_METRES;
        camera.position.y +=
          (Math.sin(t * 27.9 + 0.5) * 0.6 + Math.sin(t * 14.7 + 2.1) * 0.4) * amplitude * SHAKE_METRES;
        camera.rotateZ((Math.sin(t * 38.3) * 0.5 + Math.sin(t * 21.1 + 1.7) * 0.5) * amplitude * SHAKE_ROLL);
      }
    },
  };
  return rig;
}

const _zero = { x: 0, y: 0, z: 0 };
