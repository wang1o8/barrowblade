import * as THREE from 'three';
import type { CameraShakeState } from '../systems/combat/feel';
import { damp } from './math';

/** ART BIBLE: fixed pitch ~52°, perspective, no rotation in gameplay, smoothed follow + aim lead */
export const CAMERA_FOV_DEG = 42;
export const CAMERA_PITCH_DEG = 52;
export const CAMERA_DISTANCE = 18.5;
export const AIM_LEAD_DISTANCE = 1.65;

const PITCH_RAD = THREE.MathUtils.degToRad(CAMERA_PITCH_DEG);
const OFFSET_Y = Math.sin(PITCH_RAD) * CAMERA_DISTANCE;
const OFFSET_Z = Math.cos(PITCH_RAD) * CAMERA_DISTANCE;

export interface CameraRig {
  camera: THREE.PerspectiveCamera;
  focusX: number;
  focusY: number;
  focusZ: number;
  setAspect: (width: number, height: number) => void;
  snapToPlayer: (px: number, pz: number) => void;
  updateTitlePan: (elapsedReal: number, dt: number) => void;
  updateCharacterSelect: (px: number, pz: number, dt: number) => void;
  updateGameplayFollow: (
    px: number,
    pz: number,
    aimAngle: number,
    dt: number,
    shake?: CameraShakeState
  ) => void;
}

export function createCameraRig(aspect: number): CameraRig {
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, aspect, 0.5, 140);

  let focusX = 0;
  let focusY = 0.8;
  let focusZ = 2.0;
  let currentFov = CAMERA_FOV_DEG;

  camera.position.set(2.5, OFFSET_Y + 1.0, focusZ + OFFSET_Z + 1.5);
  camera.lookAt(focusX, focusY, focusZ);

  return {
    camera,
    get focusX() {
      return focusX;
    },
    get focusY() {
      return focusY;
    },
    get focusZ() {
      return focusZ;
    },
    setAspect(width: number, height: number) {
      if (height <= 0) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    snapToPlayer(px: number, pz: number) {
      focusX = px;
      focusY = 0.75;
      focusZ = pz;
      currentFov = CAMERA_FOV_DEG;
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
      camera.position.set(focusX, OFFSET_Y, focusZ + OFFSET_Z);
      camera.lookAt(focusX, focusY, focusZ);
    },
    updateTitlePan(elapsedReal: number, dt: number) {
      const targetFocusX = -2.4 + Math.sin(elapsedReal * 0.22) * 1.4;
      const targetFocusZ = -0.6 + Math.cos(elapsedReal * 0.17) * 1.2;
      focusX = damp(focusX, targetFocusX, 3.0, dt);
      focusY = damp(focusY, 0.9, 3.0, dt);
      focusZ = damp(focusZ, targetFocusZ, 3.0, dt);

      const camTargetX = focusX + Math.sin(elapsedReal * 0.19) * 1.8;
      const camTargetY = OFFSET_Y + 0.6;
      const camTargetZ = focusZ + OFFSET_Z + 1.6;

      camera.position.x = damp(camera.position.x, camTargetX, 3.0, dt);
      camera.position.y = damp(camera.position.y, camTargetY, 3.0, dt);
      camera.position.z = damp(camera.position.z, camTargetZ, 3.0, dt);
      camera.lookAt(focusX, focusY, focusZ);
    },
    updateCharacterSelect(px: number, pz: number, dt: number) {
      // Frame pedestal hero slightly on the right third while Character Select sits on the left
      const targetFocusX = px - 1.55;
      const targetFocusY = 1.25;
      const targetFocusZ = pz;
      focusX = damp(focusX, targetFocusX, 7.5, dt);
      focusY = damp(focusY, targetFocusY, 7.5, dt);
      focusZ = damp(focusZ, targetFocusZ, 7.5, dt);

      camera.position.x = damp(camera.position.x, targetFocusX, 7.5, dt);
      camera.position.y = damp(camera.position.y, 4.1, 7.5, dt);
      camera.position.z = damp(camera.position.z, targetFocusZ + 5.8, 7.5, dt);
      camera.lookAt(focusX, focusY, focusZ);
    },
    updateGameplayFollow(
      px: number,
      pz: number,
      aimAngle: number,
      dt: number,
      shake?: CameraShakeState
    ) {
      const leadX = Math.cos(aimAngle) * AIM_LEAD_DISTANCE;
      const leadZ = Math.sin(aimAngle) * AIM_LEAD_DISTANCE;

      const targetX = px + leadX;
      const targetZ = pz + leadZ;

      focusX = damp(focusX, targetX, 9.5, dt);
      focusY = damp(focusY, 0.75, 9.5, dt);
      focusZ = damp(focusZ, targetZ, 9.5, dt);

      const sx = shake ? shake.offsetX : 0;
      const sy = shake ? shake.offsetY : 0;
      const sz = shake ? shake.offsetZ : 0;

      // Apply directional trauma shake without rotating camera yaw
      camera.position.x = focusX + sx;
      camera.position.y = damp(camera.position.y, OFFSET_Y, 10.0, dt) + sy;
      camera.position.z = focusZ + OFFSET_Z + sz;
      camera.lookAt(focusX + sx * 0.35, focusY, focusZ + sz * 0.35);

      const targetFov = CAMERA_FOV_DEG - (shake ? shake.fovKickDeg : 0);
      if (Math.abs(currentFov - targetFov) > 0.02) {
        currentFov = damp(currentFov, targetFov, 18, dt);
        camera.fov = currentFov;
        camera.updateProjectionMatrix();
      }
    },
  };
}
