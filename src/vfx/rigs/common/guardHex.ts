import * as THREE from 'three';
import { VFX_BLOOM_LAYER, type VfxRenderPipeline } from '../../../systems/render/rendererSetup';
import {
  DEPTH_FADE_GLSL,
  makeDepthUniforms,
  type DepthSharedUniforms,
} from '../../../systems/vfx/kit/VfxShaders';
import { easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';
import {
  registerRig,
  resolveSpecBeatAtTime,
  type BeatCursorState,
  type VfxRig,
  type VfxRigCreateContext,
} from '../../core';
import { COMMON_VFX_SPECS } from '../../specs/common';
import { getVfxTotalDurationMs, type VfxEffectSpec } from '../../specs/types';

const _beatCursor: BeatCursorState = { beatIdx: 0, localT: 0, globalT: 0 };

// 2. Guard Block Faceted Hex Shield (pool of 4)
export interface GuardHexRig {
  inUse: boolean;
  root: THREE.Group;
  hexMesh: THREE.Mesh;
  hexMat: THREE.ShaderMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  _playSpec: VfxEffectSpec;
  _playScale: number;
  _totalMs: number;
}

export interface GuardHexRigParams {
  spec: VfxEffectSpec;
  x: number;
  y: number;
  z: number;
  angle: number;
  scale: number;
}

export function createGuardHexRig(
  scene: THREE.Scene,
  depthShared: DepthSharedUniforms | null,
  pipeline: VfxRenderPipeline | null
): GuardHexRig {
  const root = new THREE.Group();
  root.visible = false;

  const hexGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.09, 6);
  hexGeo.rotateZ(Math.PI * 0.5);
  const du = makeDepthUniforms(depthShared);
  const hexMat = new THREE.ShaderMaterial({
    uniforms: {
      ...du,
      uIntensity: { value: 1.0 },
      uColorEdge: { value: new THREE.Color('#56FF8C') },
      uColorCore: { value: new THREE.Color('#FFF3D1') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${DEPTH_FADE_GLSL}
      uniform float uIntensity;
      uniform vec3 uColorEdge;
      uniform vec3 uColorCore;
      varying vec2 vUv;
      void main() {
        float depthFade = smoothstep(0.0, 0.35, getSceneDepthDiff());
        float edge = smoothstep(0.2, 0.9, abs(vUv.x - 0.5) * 2.0);
        vec3 col = mix(uColorCore, uColorEdge, edge);
        float alpha = clamp((0.45 + edge * 0.55) * depthFade * uIntensity, 0.0, 1.0);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const hexMesh = new THREE.Mesh(hexGeo, hexMat);
  hexMesh.position.set(0.8, 0.95, 0);
  hexMesh.renderOrder = 10;
  hexMesh.raycast = () => {};
  pipeline?.registerDepthHiddenObject(hexMesh);
  root.add(hexMesh);

  const coreGeo = new THREE.OctahedronGeometry(0.24, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.4, 2.0, 1.35),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.position.set(0.86, 0.95, 0);
  coreMesh.renderOrder = 11;
  coreMesh.layers.set(VFX_BLOOM_LAYER);
  coreMesh.raycast = () => {};
  root.add(coreMesh);

  scene.add(root);
  const defaultSpec = COMMON_VFX_SPECS.guard_block;
  return {
    inUse: false,
    root,
    hexMesh,
    hexMat,
    coreMesh,
    coreMat,
    _playSpec: defaultSpec,
    _playScale: 1,
    _totalMs: getVfxTotalDurationMs(defaultSpec),
  };
}

export function updateGuardHexRig(
  rig: GuardHexRig,
  beatIdx: number,
  localT: number,
  baseScale: number
): void {
  if (beatIdx <= 2) {
    const s = (beatIdx === 2 ? 1.15 : lerp(0.5, 1.0, localT)) * baseScale;
    rig.hexMesh.scale.setScalar(s);
    rig.hexMat.uniforms.uIntensity.value = 0.95;
    rig.coreMesh.scale.setScalar(s);
    rig.coreMat.opacity = 1.0;
  } else if (beatIdx === 3) {
    const s = lerp(1.15, 1.4, easeOutExpo(localT)) * baseScale;
    rig.hexMesh.scale.setScalar(s);
    rig.hexMat.uniforms.uIntensity.value = lerp(1.15, 0.65, localT);
    rig.coreMesh.scale.setScalar(lerp(1.2, 0.35, localT) * baseScale);
    rig.coreMat.opacity = lerp(1.0, 0.25, localT);
  } else {
    const fade = 1.0 - easeOutCubic(localT);
    rig.hexMesh.scale.setScalar(lerp(1.4, 1.55, localT) * baseScale);
    rig.hexMat.uniforms.uIntensity.value = fade * 0.65;
    rig.coreMesh.scale.setScalar(Math.max(0.01, 0.35 * fade * baseScale));
    rig.coreMat.opacity = fade * 0.25;
  }
}

export const guardHexVfxRig: VfxRig<GuardHexRigParams, GuardHexRig> = registerRig({
  id: 'guardHex',
  budget: {
    poolSize: 4,
    maxDrawCalls: 4,
    priority: 'P1',
  },
  create(scene, ctx?: VfxRigCreateContext) {
    return createGuardHexRig(scene, ctx?.depthShared ?? null, ctx?.pipeline ?? null);
  },
  play(inst, params) {
    inst.inUse = true;
    inst.root.visible = true;
    inst.root.position.set(params.x, params.y, params.z);
    inst.root.rotation.y = -params.angle;
    inst.root.scale.setScalar(params.scale);
    inst._playSpec = params.spec;
    inst._playScale = params.scale;
    inst._totalMs = getVfxTotalDurationMs(params.spec);
  },
  update(inst, tMs) {
    resolveSpecBeatAtTime(inst._playSpec, tMs, _beatCursor);
    updateGuardHexRig(inst, _beatCursor.beatIdx, _beatCursor.localT, inst._playScale);
    return tMs < inst._totalMs;
  },
  dispose(inst, ctx?: VfxRigCreateContext) {
    ctx?.pipeline?.unregisterDepthHiddenObject(inst.hexMesh);
    inst.hexMesh.geometry.dispose();
    inst.hexMat.dispose();
    inst.coreMesh.geometry.dispose();
    inst.coreMat.dispose();
  },
});
