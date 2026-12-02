import * as THREE from 'three';
import { VFX_BLOOM_LAYER } from '../../../systems/render/rendererSetup';
import { easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';
import { registerRig, resolveSpecBeatAtTime, type BeatCursorState, type VfxRig } from '../../core';
import { COMMON_VFX_SPECS } from '../../specs/common';
import { getVfxTotalDurationMs, type VfxEffectSpec } from '../../specs/types';

const _dummy = new THREE.Object3D();
const _beatCursor: BeatCursorState = { beatIdx: 0, localT: 0, globalT: 0 };

// 1. Directional Impact Shards + Core + Crit Star-Flash (pool of 6)
export interface ImpactRig {
  inUse: boolean;
  root: THREE.Group;
  shards: THREE.InstancedMesh;
  shardMat: THREE.MeshBasicMaterial;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  critStar: THREE.Group;
  critStarMat: THREE.MeshBasicMaterial;
  shardDirs: Float32Array;
  shardTilts: Float32Array;
  _playSpec: VfxEffectSpec;
  _playEffectId: string;
  _playColorHex: number;
  _playScale: number;
  _totalMs: number;
}

export interface ImpactRigParams {
  spec: VfxEffectSpec;
  effectId: string;
  x: number;
  y: number;
  z: number;
  angle: number;
  scale: number;
  colorHex: number;
}

const IMPACT_SHARD_COUNT = 8;

export function createImpactRig(scene: THREE.Scene): ImpactRig {
  const root = new THREE.Group();
  root.visible = false;

  const shardGeo = new THREE.ConeGeometry(0.08, 0.44, 4);
  shardGeo.rotateX(Math.PI * 0.5);
  const shardMat = new THREE.MeshBasicMaterial({
    color: 0xffe48f,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const shards = new THREE.InstancedMesh(shardGeo, shardMat, IMPACT_SHARD_COUNT);
  shards.frustumCulled = false;
  shards.raycast = () => {};
  const shardDirs = new Float32Array(IMPACT_SHARD_COUNT);
  const shardTilts = new Float32Array(IMPACT_SHARD_COUNT);
  for (let i = 0; i < IMPACT_SHARD_COUNT; i++) {
    shardDirs[i] = (i / (IMPACT_SHARD_COUNT - 1) - 0.5) * 1.15;
    shardTilts[i] = ((i % 3) - 1) * 0.35;
  }
  root.add(shards);

  const coreGeo = new THREE.OctahedronGeometry(0.28, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.85, 1.55, 0.95),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.layers.set(VFX_BLOOM_LAYER);
  core.raycast = () => {};
  root.add(core);

  // 4-point star-flash silhouette for crit
  const critStar = new THREE.Group();
  critStar.visible = false;
  const starArmGeo = new THREE.OctahedronGeometry(0.14, 0);
  starArmGeo.scale(0.35, 3.8, 0.35);
  const critStarMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.1, 1.85, 1.1),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const armV = new THREE.Mesh(starArmGeo, critStarMat);
  const armH = new THREE.Mesh(starArmGeo, critStarMat);
  armH.rotation.z = Math.PI * 0.5;
  armV.layers.set(VFX_BLOOM_LAYER);
  armH.layers.set(VFX_BLOOM_LAYER);
  armV.raycast = () => {};
  armH.raycast = () => {};
  critStar.add(armV, armH);
  root.add(critStar);

  scene.add(root);
  const defaultSpec = COMMON_VFX_SPECS.impact_light;
  return {
    inUse: false,
    root,
    shards,
    shardMat,
    core,
    coreMat,
    critStar,
    critStarMat,
    shardDirs,
    shardTilts,
    _playSpec: defaultSpec,
    _playEffectId: defaultSpec.id,
    _playColorHex: 0xffe48f,
    _playScale: 1,
    _totalMs: getVfxTotalDurationMs(defaultSpec),
  };
}

export function updateImpactRig(
  rig: ImpactRig,
  effectId: string,
  beatIdx: number,
  localT: number,
  colorHex: number,
  baseScale: number
): void {
  const isCrit = effectId === 'impact_crit';
  const tierScale =
    effectId === 'impact_light'
      ? 0.72
      : effectId === 'impact_medium'
        ? 1.0
        : effectId === 'impact_heavy'
          ? 1.38
          : 1.55;
  const s = tierScale * baseScale;
  rig.shardMat.color.setHex(colorHex);
  rig.critStar.visible = isCrit;

  if (beatIdx <= 2) {
    const prime = beatIdx === 2 ? 1.15 : lerp(0.35, 0.95, localT);
    rig.core.scale.setScalar(prime * s);
    rig.coreMat.opacity = 1.0;
    rig.shards.visible = false;
    if (isCrit) {
      rig.critStar.scale.setScalar(prime * s * 0.85);
      rig.critStar.rotation.z = localT * 0.4;
      rig.critStarMat.opacity = 0.95;
    }
  } else if (beatIdx === 3) {
    const ex = easeOutExpo(localT);
    rig.core.scale.setScalar(lerp(1.2, 0.25, ex) * s);
    rig.coreMat.opacity = lerp(1.0, 0.3, localT);
    rig.shards.visible = true;
    rig.shardMat.opacity = lerp(1.0, 0.7, localT);
    const dist = lerp(0.15, 1.45 * s, ex);
    for (let i = 0; i < IMPACT_SHARD_COUNT; i++) {
      const a = rig.shardDirs[i];
      const t = rig.shardTilts[i];
      _dummy.position.set(
        Math.cos(a) * dist,
        0.1 + Math.sin(t) * dist * 0.45,
        Math.sin(a) * dist
      );
      _dummy.rotation.set(-t, -a + Math.PI * 0.5, 0);
      _dummy.scale.set(s * 0.9, s * 0.9, s * lerp(1.4, 0.75, localT));
      _dummy.updateMatrix();
      rig.shards.setMatrixAt(i, _dummy.matrix);
    }
    rig.shards.instanceMatrix.needsUpdate = true;
    if (isCrit) {
      rig.critStar.scale.setScalar(lerp(1.5, 0.6, ex) * s);
      rig.critStar.rotation.z += 0.12;
      rig.critStarMat.opacity = lerp(1.0, 0.4, localT);
    }
  } else {
    const fade = 1.0 - easeOutCubic(localT);
    rig.core.scale.setScalar(Math.max(0.01, 0.25 * fade * s));
    rig.coreMat.opacity = fade * 0.3;
    rig.shards.visible = fade > 0.05;
    rig.shardMat.opacity = fade * 0.65;
    const dist = lerp(1.45 * s, 1.9 * s, localT);
    for (let i = 0; i < IMPACT_SHARD_COUNT; i++) {
      const a = rig.shardDirs[i];
      const t = rig.shardTilts[i];
      _dummy.position.set(
        Math.cos(a) * dist,
        Math.max(0.05, 0.1 + Math.sin(t) * dist * 0.45 - localT * 0.3),
        Math.sin(a) * dist
      );
      _dummy.rotation.set(-t, -a + Math.PI * 0.5, 0);
      _dummy.scale.setScalar(Math.max(0.01, s * 0.75 * fade));
      _dummy.updateMatrix();
      rig.shards.setMatrixAt(i, _dummy.matrix);
    }
    rig.shards.instanceMatrix.needsUpdate = true;
    if (isCrit) {
      rig.critStar.scale.setScalar(Math.max(0.01, 0.6 * fade * s));
      rig.critStarMat.opacity = fade * 0.4;
    }
  }
}

export const impactVfxRig: VfxRig<ImpactRigParams, ImpactRig> = registerRig({
  id: 'impact',
  budget: {
    poolSize: 6,
    maxDrawCalls: 4,
    priority: 'P1',
  },
  create(scene) {
    return createImpactRig(scene);
  },
  play(inst, params) {
    inst.inUse = true;
    inst.root.visible = true;
    inst.root.position.set(params.x, params.y, params.z);
    inst.root.rotation.y = -params.angle;
    inst.root.scale.setScalar(params.scale);
    inst._playSpec = params.spec;
    inst._playEffectId = params.effectId;
    inst._playColorHex = params.colorHex;
    inst._playScale = params.scale;
    inst._totalMs = getVfxTotalDurationMs(params.spec);
  },
  update(inst, tMs) {
    resolveSpecBeatAtTime(inst._playSpec, tMs, _beatCursor);
    updateImpactRig(
      inst,
      inst._playEffectId,
      _beatCursor.beatIdx,
      _beatCursor.localT,
      inst._playColorHex,
      inst._playScale
    );
    return tMs < inst._totalMs;
  },
  dispose(inst) {
    inst.shards.geometry.dispose();
    inst.shardMat.dispose();
    inst.core.geometry.dispose();
    inst.coreMat.dispose();
    inst.critStarMat.dispose();
  },
});
