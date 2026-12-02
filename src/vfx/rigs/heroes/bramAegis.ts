import * as THREE from 'three';
import { VFX_BLOOM_LAYER } from '../../../systems/render/rendererSetup';
import { clamp01, easeInQuad, easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';

const _dummy = new THREE.Object3D();

// 2. Bram Q: Aegis Slam GIANT HANDS (pool of 2)
export interface BramAegisRig {
  inUse: boolean;
  root: THREE.Group;
  leftHand: THREE.Mesh;
  rightHand: THREE.Mesh;
  handMat: THREE.MeshBasicMaterial;
  sigilMesh: THREE.Mesh;
  sigilMat: THREE.MeshBasicMaterial;
  rockShards: THREE.InstancedMesh;
  rockMat: THREE.MeshBasicMaterial;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
}

const AEGIS_SHARD_COUNT = 10;

export function createBramAegisRig(scene: THREE.Scene): BramAegisRig {
  const root = new THREE.Group();
  root.visible = false;

  const handGeo = new THREE.BoxGeometry(0.65, 1.35, 1.15);
  const handMat = new THREE.MeshBasicMaterial({
    color: 0x6f8fb8,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const leftHand = new THREE.Mesh(handGeo, handMat);
  const rightHand = new THREE.Mesh(handGeo, handMat);
  leftHand.raycast = () => {};
  rightHand.raycast = () => {};
  root.add(leftHand, rightHand);

  // Cobalt ground sigil (never pink!)
  const sigilGeo = new THREE.RingGeometry(1.15, 1.65, 6);
  sigilGeo.rotateX(-Math.PI * 0.5);
  const sigilMat = new THREE.MeshBasicMaterial({
    color: 0x2f7cf6,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const sigilMesh = new THREE.Mesh(sigilGeo, sigilMat);
  sigilMesh.position.y = 0.04;
  sigilMesh.raycast = () => {};
  root.add(sigilMesh);

  const shardGeo = new THREE.DodecahedronGeometry(0.22, 0);
  const rockMat = new THREE.MeshBasicMaterial({
    color: 0x8ea4c2,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const rockShards = new THREE.InstancedMesh(shardGeo, rockMat, AEGIS_SHARD_COUNT);
  rockShards.frustumCulled = false;
  rockShards.raycast = () => {};
  root.add(rockShards);

  const coreGeo = new THREE.OctahedronGeometry(0.45, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.65, 1.35, 2.2),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 0.95;
  core.layers.set(VFX_BLOOM_LAYER);
  core.raycast = () => {};
  root.add(core);

  scene.add(root);
  return {
    inUse: false,
    root,
    leftHand,
    rightHand,
    handMat,
    sigilMesh,
    sigilMat,
    rockShards,
    rockMat,
    core,
    coreMat,
  };
}

export function updateBramAegisRig(
  rig: BramAegisRig,
  beatIdx: number,
  localT: number,
  baseScale: number
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
  rig.sigilMat.opacity = fade * 0.85;
  rig.sigilMesh.scale.setScalar((beatIdx <= 2 ? lerp(0.5, 1.15, localT) : 1.35) * baseScale);

  if (beatIdx <= 2) {
    const gap = beatIdx === 2 ? 0.32 : lerp(2.1, 0.36, easeInQuad(localT));
    rig.leftHand.visible = true;
    rig.rightHand.visible = true;
    rig.rockShards.visible = false;
    rig.leftHand.position.set(0, 1.05, -gap);
    rig.rightHand.position.set(0, 1.05, gap);
    rig.handMat.opacity = 0.85;
    rig.core.scale.setScalar((beatIdx === 2 ? 1.3 : 0.65) * baseScale);
    rig.coreMat.opacity = 1.0;
  } else {
    // Shatter outward
    rig.leftHand.visible = beatIdx === 3 && localT < 0.35;
    rig.rightHand.visible = beatIdx === 3 && localT < 0.35;
    rig.handMat.opacity = lerp(0.85, 0, clamp01(localT * 3.0));
    rig.rockShards.visible = fade > 0.05;
    rig.rockMat.opacity = fade * 0.95;
    rig.core.scale.setScalar(lerp(1.4, 0.25, localT) * fade * baseScale);
    rig.coreMat.opacity = fade;
    const t = beatIdx === 3 ? localT * 0.6 : 0.6 + localT * 0.4;
    for (let i = 0; i < AEGIS_SHARD_COUNT; i++) {
      const ang = (i / AEGIS_SHARD_COUNT) * Math.PI * 2;
      const rad = lerp(0.3, 2.3, easeOutExpo(t)) * baseScale;
      const y = Math.max(0.1, 0.9 + Math.sin(t * Math.PI) * 1.1 - t * 0.6);
      _dummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      _dummy.rotation.set(t * 4.0 + i, ang, 0);
      _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
      _dummy.updateMatrix();
      rig.rockShards.setMatrixAt(i, _dummy.matrix);
    }
    rig.rockShards.instanceMatrix.needsUpdate = true;
  }
}
