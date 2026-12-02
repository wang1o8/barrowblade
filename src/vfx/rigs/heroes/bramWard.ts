import * as THREE from 'three';
import { VFX_BLOOM_LAYER } from '../../../systems/render/rendererSetup';
import { easeOutCubic, lerp } from '../../../systems/vfx/kit/VfxTimeline';

const _dummy = new THREE.Object3D();

// 3. Bram E: Ward Brace CHAIN CAGE (pool of 2)
export interface BramWardRig {
  inUse: boolean;
  root: THREE.Group;
  chainRings: THREE.InstancedMesh;
  chainMat: THREE.MeshBasicMaterial;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
}

const WARD_RING_COUNT = 3;

export function createBramWardRig(scene: THREE.Scene): BramWardRig {
  const root = new THREE.Group();
  root.visible = false;

  const ringGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.16, 6, 1, true);
  const chainMat = new THREE.MeshBasicMaterial({
    color: 0x4ce8ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const chainRings = new THREE.InstancedMesh(ringGeo, chainMat, WARD_RING_COUNT);
  chainRings.frustumCulled = false;
  chainRings.raycast = () => {};
  root.add(chainRings);

  const coreGeo = new THREE.OctahedronGeometry(0.32, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.55, 1.65, 2.1),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 1.05;
  core.layers.set(VFX_BLOOM_LAYER);
  core.raycast = () => {};
  root.add(core);

  scene.add(root);
  return { inUse: false, root, chainRings, chainMat, core, coreMat };
}

export function updateBramWardRig(
  rig: BramWardRig,
  beatIdx: number,
  localT: number,
  _globalT: number,
  baseScale: number
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
  rig.chainMat.opacity = fade * 0.9;
  rig.coreMat.opacity = fade * 0.85;
  rig.core.scale.setScalar((beatIdx === 2 ? 1.25 : 0.75 * fade) * baseScale);

  const lockRad = beatIdx <= 1 ? lerp(1.85, 1.05, localT) : 1.05;
  for (let i = 0; i < WARD_RING_COUNT; i++) {
    const y = 0.45 + i * 0.48;
    _dummy.position.set(0, y, 0);
    _dummy.rotation.set(
      (i - 1) * 0.22 * (beatIdx <= 1 ? 1.0 - localT : 0.15),
      (i * Math.PI) / 3,
      0
    );
    _dummy.scale.setScalar(lockRad * baseScale);
    _dummy.updateMatrix();
    rig.chainRings.setMatrixAt(i, _dummy.matrix);
  }
  rig.chainRings.instanceMatrix.needsUpdate = true;
}
