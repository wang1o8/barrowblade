import * as THREE from 'three';
import { VFX_BLOOM_LAYER } from '../../../systems/render/rendererSetup';
import { clamp01, easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';

const _dummy = new THREE.Object3D();

// 5. Lyra Q: Arcane Volley Staggered Orbs + Ribbon Trails (pool of 2)
export interface LyraVolleyRig {
  inUse: boolean;
  root: THREE.Group;
  orbs: THREE.InstancedMesh;
  orbMat: THREE.MeshBasicMaterial;
  ribbons: THREE.InstancedMesh;
  ribbonMat: THREE.MeshBasicMaterial;
}

const VOLLEY_ORB_COUNT = 4;

export function createLyraVolleyRig(scene: THREE.Scene): LyraVolleyRig {
  const root = new THREE.Group();
  root.visible = false;

  const orbGeo = new THREE.OctahedronGeometry(0.2, 0);
  const orbMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.1, 1.65, 2.2),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const orbs = new THREE.InstancedMesh(orbGeo, orbMat, VOLLEY_ORB_COUNT);
  orbs.layers.set(VFX_BLOOM_LAYER);
  orbs.frustumCulled = false;
  orbs.raycast = () => {};
  root.add(orbs);

  const ribbonGeo = new THREE.ConeGeometry(0.11, 0.95, 4);
  ribbonGeo.rotateZ(Math.PI * 0.5);
  ribbonGeo.translate(-0.48, 0, 0);
  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0x4ce8ff,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const ribbons = new THREE.InstancedMesh(ribbonGeo, ribbonMat, VOLLEY_ORB_COUNT);
  ribbons.frustumCulled = false;
  ribbons.raycast = () => {};
  root.add(ribbons);

  scene.add(root);
  return { inUse: false, root, orbs, orbMat, ribbons, ribbonMat };
}

export function updateLyraVolleyRig(
  rig: LyraVolleyRig,
  beatIdx: number,
  localT: number,
  _globalT: number,
  baseScale: number
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
  rig.orbMat.opacity = fade * 0.95;
  rig.ribbonMat.opacity = fade * 0.85;

  for (let i = 0; i < VOLLEY_ORB_COUNT; i++) {
    const fanAngle = (i - 1.5) * 0.34;
    const stagger = i * 0.14;
    if (beatIdx <= 2) {
      const fanPrime = (i - 1.5) * 0.42;
      const rad = lerp(0.5, 0.95, localT) * baseScale;
      _dummy.position.set(Math.cos(fanPrime) * rad * 0.6, 1.05 + (i % 2) * 0.15, Math.sin(fanPrime) * rad);
      _dummy.rotation.set(0, -fanAngle, 0);
      _dummy.scale.setScalar((beatIdx === 2 ? 1.2 : 0.85) * baseScale);
      _dummy.updateMatrix();
      rig.orbs.setMatrixAt(i, _dummy.matrix);
      _dummy.scale.setScalar(0.01);
      _dummy.updateMatrix();
      rig.ribbons.setMatrixAt(i, _dummy.matrix);
    } else {
      const t = clamp01((beatIdx === 3 ? localT : 1.0 + localT * 0.4) - stagger);
      const dist = lerp(0.5, 3.6, easeOutExpo(t)) * baseScale;
      _dummy.position.set(Math.cos(fanAngle) * dist, 1.0, Math.sin(fanAngle) * dist);
      _dummy.rotation.set(0, -fanAngle, 0);
      _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
      _dummy.updateMatrix();
      rig.orbs.setMatrixAt(i, _dummy.matrix);
      _dummy.scale.set(Math.max(0.01, lerp(0.4, 1.4, t) * fade * baseScale), fade * baseScale, fade * baseScale);
      _dummy.updateMatrix();
      rig.ribbons.setMatrixAt(i, _dummy.matrix);
    }
  }
  rig.orbs.instanceMatrix.needsUpdate = true;
  rig.ribbons.instanceMatrix.needsUpdate = true;
}
