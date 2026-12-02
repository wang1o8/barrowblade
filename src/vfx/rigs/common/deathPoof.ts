import * as THREE from 'three';
import { easeInQuad, easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';

const _dummy = new THREE.Object3D();

// 5. Death Poof Rig per Weight Class (pool of 6)
export interface DeathPoofRig {
  inUse: boolean;
  root: THREE.Group;
  chunks: THREE.InstancedMesh;
  chunkMat: THREE.MeshBasicMaterial;
  puff: THREE.Mesh;
  puffMat: THREE.MeshBasicMaterial;
}

const DEATH_CHUNK_COUNT = 10;

export function createDeathPoofRig(scene: THREE.Scene): DeathPoofRig {
  const root = new THREE.Group();
  root.visible = false;

  const chunkGeo = new THREE.DodecahedronGeometry(0.16, 0);
  const chunkMat = new THREE.MeshBasicMaterial({
    color: 0x72d665,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const chunks = new THREE.InstancedMesh(chunkGeo, chunkMat, DEATH_CHUNK_COUNT);
  chunks.frustumCulled = false;
  chunks.raycast = () => {};
  root.add(chunks);

  const puffGeo = new THREE.IcosahedronGeometry(0.65, 0);
  const puffMat = new THREE.MeshBasicMaterial({
    color: 0xd9f2b4,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const puff = new THREE.Mesh(puffGeo, puffMat);
  puff.position.y = 0.65;
  puff.raycast = () => {};
  root.add(puff);

  scene.add(root);
  return { inUse: false, root, chunks, chunkMat, puff, puffMat };
}

export function updateDeathPoofRig(
  rig: DeathPoofRig,
  effectId: string,
  beatIdx: number,
  localT: number,
  baseScale: number
): void {
  if (effectId === 'death_poof_leaf') {
    rig.chunkMat.color.setHex(0x63c75a);
    rig.puffMat.color.setHex(0xc8f09c);
  } else if (effectId === 'death_poof_rock') {
    rig.chunkMat.color.setHex(0x8a7d72);
    rig.puffMat.color.setHex(0xc8b8a4);
  } else {
    rig.chunkMat.color.setHex(0x7be86b);
    rig.puffMat.color.setHex(0xb3f59a);
  }

  if (beatIdx <= 2) {
    const s = lerp(0.4, 0.85, easeInQuad(localT)) * baseScale;
    rig.puff.scale.setScalar(s);
    rig.puffMat.opacity = 0.7;
    rig.chunks.visible = false;
  } else {
    const t = beatIdx === 3 ? localT * 0.55 : 0.55 + localT * 0.45;
    const fade = 1.0 - easeOutCubic(t);
    rig.puff.scale.setScalar(lerp(0.85, 1.9, easeOutExpo(t)) * baseScale);
    rig.puffMat.opacity = fade * 0.55;
    rig.chunks.visible = fade > 0.05;
    rig.chunkMat.opacity = fade * 0.95;
    for (let i = 0; i < DEATH_CHUNK_COUNT; i++) {
      const ang = (i / DEATH_CHUNK_COUNT) * Math.PI * 2;
      const rad = lerp(0.2, 1.75, easeOutCubic(t)) * baseScale;
      const y = Math.max(0.08, 0.6 + Math.sin(t * Math.PI) * 0.9 - t * 0.4);
      _dummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      _dummy.rotation.set(t * 4.0 + i, ang, i * 0.5);
      _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
      _dummy.updateMatrix();
      rig.chunks.setMatrixAt(i, _dummy.matrix);
    }
    rig.chunks.instanceMatrix.needsUpdate = true;
  }
}
