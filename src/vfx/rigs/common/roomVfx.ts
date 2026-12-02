import * as THREE from 'three';
import { easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';

const _dummy = new THREE.Object3D();

// 7. Room Event Rig (P3, pool of 4, <= 2 draw calls)
export interface RoomVfxRig {
  inUse: boolean;
  root: THREE.Group;
  pillarMesh: THREE.Mesh;
  pillarMat: THREE.MeshBasicMaterial;
  motes: THREE.InstancedMesh;
  moteMat: THREE.MeshBasicMaterial;
}

const ROOM_MOTE_COUNT = 6;

export function createRoomVfxRig(scene: THREE.Scene): RoomVfxRig {
  const root = new THREE.Group();
  root.visible = false;

  const pillarGeo = new THREE.CylinderGeometry(0.45, 0.72, 2.8, 6, 1, true);
  pillarGeo.translate(0, 1.4, 0);
  const pillarMat = new THREE.MeshBasicMaterial({
    color: 0x3ce09b,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
  pillarMesh.raycast = () => {};
  root.add(pillarMesh);

  const moteGeo = new THREE.OctahedronGeometry(0.14, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const motes = new THREE.InstancedMesh(moteGeo, moteMat, ROOM_MOTE_COUNT);
  motes.frustumCulled = false;
  motes.raycast = () => {};
  root.add(motes);

  scene.add(root);
  return { inUse: false, root, pillarMesh, pillarMat, motes, moteMat };
}

export function updateRoomVfxRig(
  rig: RoomVfxRig,
  effectId: string,
  beatIdx: number,
  localT: number,
  globalT: number,
  colorHex: number,
  baseScale: number
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
  rig.pillarMesh.visible = effectId === 'room_exit_portal';
  rig.moteMat.color.setHex(colorHex);
  rig.moteMat.opacity = fade * 0.9;

  if (effectId === 'room_exit_portal') {
    rig.pillarMat.color.setHex(colorHex);
    rig.pillarMat.opacity = fade * 0.65;
    rig.pillarMesh.scale.set(baseScale, lerp(0.3, 1.25, easeOutExpo(globalT)) * baseScale, baseScale);
  }

  for (let i = 0; i < ROOM_MOTE_COUNT; i++) {
    const ang = (i / ROOM_MOTE_COUNT) * Math.PI * 2;
    const rad =
      effectId === 'room_exit_portal'
        ? 0.65 * baseScale
        : lerp(0.25, 1.35, easeOutCubic(globalT)) * baseScale;
    const y =
      effectId === 'room_exit_portal'
        ? (globalT * 2.4 + i * 0.35) % 2.4
        : 0.35 + Math.sin(globalT * Math.PI) * 0.7;
    _dummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
    _dummy.rotation.set(0, ang, 0);
    _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
    _dummy.updateMatrix();
    rig.motes.setMatrixAt(i, _dummy.matrix);
  }
  rig.motes.instanceMatrix.needsUpdate = true;
}
