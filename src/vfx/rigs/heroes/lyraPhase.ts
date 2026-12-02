import * as THREE from 'three';
import { VFX_BLOOM_LAYER } from '../../../systems/render/rendererSetup';
import type { VfxTextureAtlas } from '../../../systems/vfx/kit/ProceduralVfxTextures';
import { createPolarRingGeometry } from '../../../systems/vfx/kit/VfxGeometry';
import { createGroundVortexMaterial } from '../../../systems/vfx/kit/VfxShaders';
import { easeOutCubic, lerp } from '../../../systems/vfx/kit/VfxTimeline';

// 4. Lyra Phase Step BLACK HOLE + Warped Streak (pool of 3)
export interface LyraPhaseRig {
  inUse: boolean;
  root: THREE.Group;
  discMesh: THREE.Mesh;
  discMat: THREE.ShaderMaterial;
  streakMesh: THREE.Mesh;
  streakMat: THREE.MeshBasicMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
}

export function createLyraPhaseRig(
  scene: THREE.Scene,
  atlas: VfxTextureAtlas | null
): LyraPhaseRig {
  const root = new THREE.Group();
  root.visible = false;

  const discGeo = createPolarRingGeometry(0.15, 1.25, 24, 6);
  const discMat = createGroundVortexMaterial(atlas?.noise ?? new THREE.DataTexture(), {
    flowTex: atlas?.flowmap ?? null,
    colorOuter: '#141B4D',
    colorMid: '#5832C8',
    colorInner: '#4CE8FF',
    colorHot: '#FFFFFF',
    swirlTwist: -3.2,
    spinSpeed: 2.8,
  });
  const discMesh = new THREE.Mesh(discGeo, discMat);
  discMesh.position.y = 0.08;
  discMesh.raycast = () => {};
  root.add(discMesh);

  const streakGeo = new THREE.BoxGeometry(2.8, 0.14, 0.28);
  streakGeo.translate(1.4, 0.9, 0);
  const streakMat = new THREE.MeshBasicMaterial({
    color: 0x9b6eff,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const streakMesh = new THREE.Mesh(streakGeo, streakMat);
  streakMesh.raycast = () => {};
  root.add(streakMesh);

  const coreGeo = new THREE.OctahedronGeometry(0.32, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.1, 0.85, 2.2),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.position.y = 0.9;
  coreMesh.layers.set(VFX_BLOOM_LAYER);
  coreMesh.raycast = () => {};
  root.add(coreMesh);

  scene.add(root);
  return { inUse: false, root, discMesh, discMat, streakMesh, streakMat, coreMesh, coreMat };
}

export function updateLyraPhaseRig(
  rig: LyraPhaseRig,
  isBackstep: boolean,
  beatIdx: number,
  localT: number,
  globalT: number,
  baseScale: number
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
  rig.discMat.uniforms.uTime.value = globalT * 2.0;
  rig.discMat.uniforms.uOpacity.value = fade;
  rig.discMesh.scale.setScalar((beatIdx <= 2 ? lerp(1.1, 0.45, localT) : lerp(0.45, 1.35, localT)) * baseScale);

  rig.streakMesh.visible = beatIdx >= 3;
  rig.streakMat.opacity = fade * 0.85;
  rig.streakMesh.scale.set((isBackstep ? 0.55 : 1.0) * baseScale, fade, fade);

  rig.coreMesh.scale.setScalar((beatIdx === 2 ? 1.25 : 0.7 * fade) * baseScale);
  rig.coreMat.opacity = fade;
}
