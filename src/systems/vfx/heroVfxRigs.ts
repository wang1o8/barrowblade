import * as THREE from 'three';
import { VFX_BLOOM_LAYER } from '../render/rendererSetup';
import { createGroundVortexMaterial } from './kit/VfxShaders';
import { createPolarRingGeometry } from './kit/VfxGeometry';
import type { VfxTextureAtlas } from './kit/ProceduralVfxTextures';
import { clamp01, easeInQuad, easeOutCubic, easeOutExpo, lerp } from './kit/VfxTimeline';

const _dummy = new THREE.Object3D();

// 1. Bram Shield Bash / Guarded Shove — TWIN SKID TRAILS (pool of 3, max 3 draw calls)
export interface BramDashRig {
  inUse: boolean;
  root: THREE.Group;
  skidTrails: THREE.InstancedMesh;
  skidMat: THREE.ShaderMaterial;
  sideChips: THREE.InstancedMesh;
  chipMat: THREE.MeshBasicMaterial;
  speedLines: THREE.InstancedMesh;
  speedMat: THREE.ShaderMaterial;
}

const BRAM_CHIP_COUNT = 8;
const BRAM_SPEED_COUNT = 4;

export function createBramDashRig(
  scene: THREE.Scene,
  atlas: VfxTextureAtlas | null = null
): BramDashRig {
  const root = new THREE.Group();
  root.visible = false;

  // Two parallel ground-hugging dust skid ribbons with erosion edges
  const skidGeo = new THREE.PlaneGeometry(2.6, 0.34, 8, 1);
  skidGeo.rotateX(-Math.PI * 0.5);
  skidGeo.translate(-1.05, 0.04, 0);
  const skidMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uProgress: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorA: { value: new THREE.Color('#9E8B70') },
      uColorB: { value: new THREE.Color('#FFF3D1') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform float uHasNoise;
      uniform float uProgress;
      uniform float uAlpha;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      void main() {
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vec2(vUv.x * 2.5 - uProgress * 0.8, vUv.y * 1.5)).r : 0.72;
        float edge = 1.0 - smoothstep(0.25, 1.0, abs(vUv.y - 0.5) * 2.0);
        float lenFade = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
        float erode = smoothstep(uProgress * 0.75 - 0.15, uProgress * 0.75 + 0.15, n * 0.75 + lenFade * 0.45);
        vec3 col = mix(uColorA, uColorB, lenFade * 0.6);
        float a = clamp(edge * lenFade * erode * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const skidTrails = new THREE.InstancedMesh(skidGeo, skidMat, 2);
  skidTrails.frustumCulled = false;
  skidTrails.raycast = () => {};
  root.add(skidTrails);

  // Side spray of dust/rock chips thrown outward to both sides
  const chipGeo = new THREE.DodecahedronGeometry(0.13, 0);
  const chipMat = new THREE.MeshBasicMaterial({
    color: 0xc8a97e,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const sideChips = new THREE.InstancedMesh(chipGeo, chipMat, BRAM_CHIP_COUNT);
  sideChips.frustumCulled = false;
  sideChips.raycast = () => {};
  root.add(sideChips);

  // 4 thin white speed lines along body (gradient alpha)
  const speedGeo = new THREE.PlaneGeometry(1.5, 0.06);
  speedGeo.rotateX(-Math.PI * 0.5);
  const speedMat = new THREE.ShaderMaterial({
    uniforms: {
      uAlpha: { value: 1.0 },
      uColor: { value: new THREE.Color('#FFF9EB') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float grad = smoothstep(0.0, 0.3, vUv.x) * (1.0 - smoothstep(0.7, 1.0, vUv.x));
        float edge = 1.0 - smoothstep(0.3, 1.0, abs(vUv.y - 0.5) * 2.0);
        float a = clamp(grad * edge * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const speedLines = new THREE.InstancedMesh(speedGeo, speedMat, BRAM_SPEED_COUNT);
  speedLines.frustumCulled = false;
  speedLines.raycast = () => {};
  root.add(speedLines);

  scene.add(root);
  return {
    inUse: false,
    root,
    skidTrails,
    skidMat,
    sideChips,
    chipMat,
    speedLines,
    speedMat,
  };
}

export function updateBramDashRig(
  rig: BramDashRig,
  isBackstep: boolean,
  beatIdx: number,
  localT: number,
  baseScale: number
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
  const lenScale = (isBackstep ? 0.55 : 1.0) * baseScale;
  const skidGrow = beatIdx <= 2 ? lerp(0.3, 0.7, localT) : lerp(0.7, 1.15, easeOutExpo(localT));

  rig.skidMat.uniforms.uProgress.value = beatIdx === 4 ? localT : 0.15;
  rig.skidMat.uniforms.uAlpha.value = fade * 0.92;
  rig.speedMat.uniforms.uAlpha.value = fade * (isBackstep ? 0.65 : 0.9);
  rig.chipMat.opacity = fade * 0.9;

  for (let i = 0; i < 2; i++) {
    const zSide = i === 0 ? -0.34 : 0.34;
    _dummy.position.set(0, 0.03, zSide);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(skidGrow * lenScale, baseScale, baseScale);
    _dummy.updateMatrix();
    rig.skidTrails.setMatrixAt(i, _dummy.matrix);
  }
  rig.skidTrails.instanceMatrix.needsUpdate = true;

  const t = beatIdx <= 2 ? localT * 0.25 : beatIdx === 3 ? 0.25 + localT * 0.55 : 0.8 + localT * 0.2;
  for (let i = 0; i < BRAM_CHIP_COUNT; i++) {
    const sideSign = i % 2 === 0 ? -1 : 1;
    const xOff = -0.25 - Math.floor(i / 2) * 0.35;
    const zOut = sideSign * lerp(0.35, isBackstep ? 0.95 : 1.45, easeOutCubic(t));
    const y = Math.max(0.06, 0.12 + Math.sin(t * Math.PI) * 0.45);
    _dummy.position.set(xOff * lenScale, y, zOut * baseScale);
    _dummy.rotation.set(t * 4.0 + i, sideSign, 0);
    _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
    _dummy.updateMatrix();
    rig.sideChips.setMatrixAt(i, _dummy.matrix);
  }
  rig.sideChips.instanceMatrix.needsUpdate = true;

  for (let i = 0; i < BRAM_SPEED_COUNT; i++) {
    const zOff = (i - 1.5) * 0.28;
    const yOff = 0.65 + (i % 2) * 0.38;
    _dummy.position.set(lerp(0.2, 0.8, skidGrow) * lenScale, yOff, zOff);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(lenScale, baseScale, fade * baseScale);
    _dummy.updateMatrix();
    rig.speedLines.setMatrixAt(i, _dummy.matrix);
  }
  rig.speedLines.instanceMatrix.needsUpdate = true;
}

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
  globalT: number,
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
  globalT: number,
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
