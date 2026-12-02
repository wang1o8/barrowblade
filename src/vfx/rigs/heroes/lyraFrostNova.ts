import * as THREE from 'three';
import { VFX_BLOOM_LAYER } from '../../../systems/render/rendererSetup';
import { clamp01, easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';

const _dummy = new THREE.Object3D();

// 6. Lyra E: Frost Nova ICE SPIKES (pool of 2) — pale cyan/white, never pink
export interface LyraFrostNovaRig {
  inUse: boolean;
  root: THREE.Group;
  spikes: THREE.InstancedMesh;
  spikeMat: THREE.MeshBasicMaterial;
  frostDecal: THREE.Mesh;
  frostDecalMat: THREE.MeshBasicMaterial;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
}

const FROST_SPIKE_COUNT = 16;

export function createLyraFrostNovaRig(scene: THREE.Scene): LyraFrostNovaRig {
  const root = new THREE.Group();
  root.visible = false;

  const spikeGeo = new THREE.ConeGeometry(0.18, 1.25, 4);
  spikeGeo.translate(0, 0.625, 0);
  const spikeMat = new THREE.MeshBasicMaterial({
    color: 0xb8f6ff,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
  });
  const spikes = new THREE.InstancedMesh(spikeGeo, spikeMat, FROST_SPIKE_COUNT);
  spikes.frustumCulled = false;
  spikes.raycast = () => {};
  root.add(spikes);

  const decalGeo = new THREE.CylinderGeometry(2.6, 2.6, 0.04, 8);
  const frostDecalMat = new THREE.MeshBasicMaterial({
    color: 0x9deeff,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const frostDecal = new THREE.Mesh(decalGeo, frostDecalMat);
  frostDecal.position.y = 0.02;
  frostDecal.raycast = () => {};
  root.add(frostDecal);

  const coreGeo = new THREE.OctahedronGeometry(0.42, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 2.1, 2.2),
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
  return { inUse: false, root, spikes, spikeMat, frostDecal, frostDecalMat, core, coreMat };
}

export function updateLyraFrostNovaRig(
  rig: LyraFrostNovaRig,
  beatIdx: number,
  localT: number,
  baseScale: number
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
  rig.core.scale.setScalar((beatIdx === 2 ? 1.4 : 0.95 * fade) * baseScale);
  rig.coreMat.opacity = fade;
  rig.frostDecalMat.opacity = (beatIdx <= 2 ? 0.25 : 0.42) * fade;
  rig.frostDecal.scale.setScalar((beatIdx <= 2 ? 0.55 : lerp(0.65, 1.15, localT)) * baseScale);

  rig.spikes.visible = beatIdx >= 2;
  rig.spikeMat.opacity = fade * 0.95;
  if (beatIdx >= 2) {
    for (let i = 0; i < FROST_SPIKE_COUNT; i++) {
      const isOuter = i >= 8;
      const ringIdx = isOuter ? i - 8 : i;
      const ang = (ringIdx / 8) * Math.PI * 2 + (isOuter ? 0.39 : 0);
      const waveDelay = isOuter ? 0.25 : 0;
      const t = beatIdx === 2 ? 0.15 : clamp01((beatIdx === 3 ? localT : 1.0) - waveDelay);
      const rad = (isOuter ? 2.15 : 1.15) * baseScale;
      const h = (beatIdx === 2 ? 0.2 : easeOutExpo(t) * (isOuter ? 1.25 : 0.95)) * fade * baseScale;
      _dummy.position.set(Math.cos(ang) * rad, 0.02, Math.sin(ang) * rad);
      _dummy.rotation.set(0, -ang, -0.22);
      _dummy.scale.set(baseScale, Math.max(0.01, h), baseScale);
      _dummy.updateMatrix();
      rig.spikes.setMatrixAt(i, _dummy.matrix);
    }
    rig.spikes.instanceMatrix.needsUpdate = true;
  }
}
