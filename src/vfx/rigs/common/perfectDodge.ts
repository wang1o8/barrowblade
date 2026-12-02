import * as THREE from 'three';
import type { VfxRenderPipeline } from '../../../systems/render/rendererSetup';
import { resetImpactPostUniforms, setImpactTargetWorldPos } from '../../../systems/vfx/kit/ImpactPostPass';
import { easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';

const _worldTmp = new THREE.Vector3();

// 3. Perfect Dodge Time-Lens + Afterimage Streak (pool of 2)
export interface PerfectDodgeRig {
  inUse: boolean;
  root: THREE.Group;
  streakMesh: THREE.Mesh;
  streakMat: THREE.MeshBasicMaterial;
}

export function createPerfectDodgeRig(scene: THREE.Scene): PerfectDodgeRig {
  const root = new THREE.Group();
  root.visible = false;
  const geo = new THREE.ConeGeometry(0.32, 1.45, 4);
  geo.rotateZ(Math.PI * 0.5);
  const streakMat = new THREE.MeshBasicMaterial({
    color: 0x4ce8ff,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const streakMesh = new THREE.Mesh(geo, streakMat);
  streakMesh.position.set(0, 0.85, 0);
  streakMesh.raycast = () => {};
  root.add(streakMesh);
  scene.add(root);
  return { inUse: false, root, streakMesh, streakMat };
}

export function updatePerfectDodgeRig(
  rig: PerfectDodgeRig,
  beatIdx: number,
  localT: number,
  pipeline: VfxRenderPipeline | null,
  camera: THREE.Camera | null,
  x: number,
  y: number,
  z: number
): void {
  const pass = pipeline?.impactPass ?? null;
  if (beatIdx <= 2) {
    rig.streakMesh.scale.set(lerp(0.6, 1.2, localT), 1.0, 1.0);
    rig.streakMat.opacity = 0.8;
    if (pass && camera) {
      _worldTmp.set(x, y + 0.85, z);
      if (setImpactTargetWorldPos(pass, _worldTmp, camera)) {
        pass.uniforms.uShockwaveProgress.value = 0.08;
        pass.uniforms.uShockwaveStrength.value = 0.25;
        pass.uniforms.uChroma.value = 0.22;
      }
    }
  } else if (beatIdx === 3) {
    rig.streakMesh.scale.set(lerp(1.2, 2.2, easeOutExpo(localT)), lerp(1.0, 0.4, localT), 1.0);
    rig.streakMat.opacity = lerp(0.85, 0.35, localT);
    if (pass && camera) {
      _worldTmp.set(x, y + 0.85, z);
      if (setImpactTargetWorldPos(pass, _worldTmp, camera)) {
        pass.uniforms.uShockwaveProgress.value = lerp(0.1, 0.85, localT);
        pass.uniforms.uShockwaveStrength.value = lerp(0.9, 0.25, localT);
        pass.uniforms.uChroma.value = lerp(0.45, 0.1, localT);
      }
    }
  } else {
    const fade = 1.0 - easeOutCubic(localT);
    rig.streakMesh.scale.set(2.2, Math.max(0.05, 0.4 * fade), Math.max(0.05, fade));
    rig.streakMat.opacity = fade * 0.35;
    if (pass) {
      resetImpactPostUniforms(pass);
    }
  }
}
