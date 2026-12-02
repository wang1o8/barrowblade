import * as THREE from 'three';
import { VFX_BLOOM_LAYER, type VfxRenderPipeline } from '../render/rendererSetup';
import { createArcRibbonGeometry } from './kit/VfxGeometry';
import {
  DEPTH_FADE_GLSL,
  makeDepthUniforms,
  type DepthSharedUniforms,
} from './kit/VfxShaders';
import type { VfxTextureAtlas } from './kit/ProceduralVfxTextures';
import { setImpactTargetWorldPos, resetImpactPostUniforms } from './kit/ImpactPostPass';
import { clamp01, easeInQuad, easeOutCubic, easeOutExpo, lerp } from './kit/VfxTimeline';

const _dummy = new THREE.Object3D();
const _worldTmp = new THREE.Vector3();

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
    shardDirs[i] = ((i / (IMPACT_SHARD_COUNT - 1)) - 0.5) * 1.15;
    shardTilts[i] = (i % 3 - 1) * 0.35;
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

// 2. Guard Block Faceted Hex Shield (pool of 4)
export interface GuardHexRig {
  inUse: boolean;
  root: THREE.Group;
  hexMesh: THREE.Mesh;
  hexMat: THREE.ShaderMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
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
  return { inUse: false, root, hexMesh, hexMat, coreMesh, coreMat };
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

// 4. Bare Hands Combo Rigs (jab snap lines, cross crescent ribbon, uppercut chevron stack)
export interface FistComboRig {
  inUse: boolean;
  root: THREE.Group;
  jabLines: THREE.InstancedMesh;
  jabMat: THREE.MeshBasicMaterial;
  crossRibbon: THREE.Mesh;
  crossMat: THREE.ShaderMaterial;
  uppercutChevrons: THREE.InstancedMesh;
  uppercutMat: THREE.ShaderMaterial;
  uppercutChips: THREE.InstancedMesh;
  uppercutChipMat: THREE.MeshBasicMaterial;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
}

const JAB_LINE_COUNT = 4;
const UPPERCUT_CHEVRON_COUNT = 3;
const UPPERCUT_CHIP_COUNT = 6;

function createChevronGeometry(): THREE.BufferGeometry {
  // Chunky 3D upward chevron (^) prism
  const shape = new THREE.Shape();
  shape.moveTo(-0.48, -0.14);
  shape.lineTo(0, 0.34);
  shape.lineTo(0.48, -0.14);
  shape.lineTo(0.32, -0.26);
  shape.lineTo(0, 0.08);
  shape.lineTo(-0.32, -0.26);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -0.07);
  return geo;
}

export function createFistComboRig(
  scene: THREE.Scene,
  atlas: VfxTextureAtlas | null
): FistComboRig {
  const root = new THREE.Group();
  root.visible = false;

  // Jab snap lines
  const lineGeo = new THREE.ConeGeometry(0.06, 0.58, 4);
  lineGeo.rotateZ(-Math.PI * 0.5);
  const jabMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d1,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const jabLines = new THREE.InstancedMesh(lineGeo, jabMat, JAB_LINE_COUNT);
  jabLines.frustumCulled = false;
  jabLines.raycast = () => {};
  root.add(jabLines);

  // Hook cross curved crescent ribbon
  const crossGeo = createArcRibbonGeometry({
    radiusStart: 1.1,
    radiusEnd: 1.35,
    width: 0.65,
    arcAngle: Math.PI * 0.9,
    segsU: 24,
    segsV: 2,
    bankAngle: 0.32,
  });
  const crossMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uProgress: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorOuter: { value: new THREE.Color('#2F7CF6') },
      uColorInner: { value: new THREE.Color('#FFF3D1') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform float uHasNoise;
      uniform float uProgress;
      uniform float uAlpha;
      uniform vec3 uColorOuter;
      uniform vec3 uColorInner;
      varying vec2 vUv;
      void main() {
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vec2(vUv.x * 2.0 - uProgress * 0.5, vUv.y)).g : 0.7;
        float sweep = smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
        float erode = smoothstep(uProgress * 0.9 - 0.15, uProgress * 0.9 + 0.15, n * 0.7 + sweep * 0.5);
        vec3 col = mix(uColorOuter, uColorInner, vUv.y);
        float a = clamp(sweep * erode * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const crossRibbon = new THREE.Mesh(crossGeo, crossMat);
  crossRibbon.position.y = 0.95;
  crossRibbon.raycast = () => {};
  root.add(crossRibbon);

  // Crag Uppercut: 3 chunky rising chevrons (^) + narrow-V rock chips (no spiral)
  const chevronGeo = createChevronGeometry();
  const uppercutMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uProgress: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorA: { value: new THREE.Color('#FF9B4A') },
      uColorB: { value: new THREE.Color('#FFF9EB') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 worldPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          worldPos = instanceMatrix * worldPos;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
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
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vec2(vUv.x * 1.5, vUv.y * 1.5 - uProgress * 0.6)).r : 0.72;
        float erode = smoothstep(0.18, 0.72, n);
        vec3 col = mix(uColorA, uColorB, smoothstep(0.2, 0.85, n));
        float a = clamp(erode * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const uppercutChevrons = new THREE.InstancedMesh(
    chevronGeo,
    uppercutMat,
    UPPERCUT_CHEVRON_COUNT
  );
  uppercutChevrons.frustumCulled = false;
  uppercutChevrons.raycast = () => {};
  root.add(uppercutChevrons);

  const chipGeo = new THREE.DodecahedronGeometry(0.14, 0);
  const uppercutChipMat = new THREE.MeshBasicMaterial({
    color: 0xc8a97e,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const uppercutChips = new THREE.InstancedMesh(chipGeo, uppercutChipMat, UPPERCUT_CHIP_COUNT);
  uppercutChips.frustumCulled = false;
  uppercutChips.raycast = () => {};
  root.add(uppercutChips);

  const coreGeo = new THREE.OctahedronGeometry(0.26, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 1.75, 1.15),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.set(0.65, 0.95, 0);
  core.layers.set(VFX_BLOOM_LAYER);
  core.raycast = () => {};
  root.add(core);

  scene.add(root);
  return {
    inUse: false,
    root,
    jabLines,
    jabMat,
    crossRibbon,
    crossMat,
    uppercutChevrons,
    uppercutMat,
    uppercutChips,
    uppercutChipMat,
    core,
    coreMat,
  };
}

export function updateFistComboRig(
  rig: FistComboRig,
  effectId: string,
  beatIdx: number,
  localT: number,
  globalT: number,
  baseScale: number
): void {
  rig.jabLines.visible = effectId === 'fist_jab';
  rig.crossRibbon.visible = effectId === 'fist_cross';
  rig.uppercutChevrons.visible = effectId === 'fist_uppercut' && beatIdx >= 2;
  rig.uppercutChips.visible = effectId === 'fist_uppercut' && beatIdx >= 3;

  if (effectId === 'fist_jab') {
    const push = beatIdx <= 2 ? lerp(0.2, 0.55, localT) : lerp(0.55, 1.35, easeOutExpo(localT));
    const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
    rig.jabMat.opacity = fade * 0.95;
    rig.core.position.set(push, 0.95, 0);
    rig.core.scale.setScalar((beatIdx === 2 ? 1.1 : 0.75 * fade) * baseScale);
    rig.coreMat.opacity = fade;
    for (let i = 0; i < JAB_LINE_COUNT; i++) {
      const spread = (i - 1.5) * 0.16;
      _dummy.position.set(push + 0.15, 0.95 + (i % 2 === 0 ? 0.1 : -0.1), spread);
      _dummy.rotation.set(0, spread * 0.5, 0);
      _dummy.scale.set(lerp(0.5, 1.25, push) * baseScale, 0.8 * fade, 0.8 * fade);
      _dummy.updateMatrix();
      rig.jabLines.setMatrixAt(i, _dummy.matrix);
    }
    rig.jabLines.instanceMatrix.needsUpdate = true;
  } else if (effectId === 'fist_cross') {
    const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
    rig.crossMat.uniforms.uProgress.value = globalT;
    rig.crossMat.uniforms.uAlpha.value = fade;
    rig.crossRibbon.rotation.y = lerp(-0.6, 0.8, easeOutCubic(globalT));
    rig.crossRibbon.scale.setScalar(lerp(0.65, 1.15, globalT) * baseScale);
    rig.core.position.set(0.9, 0.95, 0);
    rig.core.scale.setScalar((beatIdx === 2 ? 1.2 : 0.85 * fade) * baseScale);
    rig.coreMat.opacity = fade;
  } else {
    // fist_uppercut: UPWARD CHEVRON STACK (no spiral)
    const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
    rig.uppercutMat.uniforms.uProgress.value = globalT;
    rig.uppercutMat.uniforms.uAlpha.value = fade * 0.95;

    const riseT = beatIdx <= 2 ? 0.05 : beatIdx === 3 ? localT * 0.7 : 0.7 + localT * 0.3;
    rig.core.position.set(0.65, lerp(0.55, 1.55, riseT), 0);
    rig.core.scale.setScalar((beatIdx === 2 ? 1.45 : 1.0 * fade) * baseScale);
    rig.core.rotation.z = globalT * 4.0;
    rig.coreMat.opacity = fade;

    if (beatIdx >= 2) {
      for (let i = 0; i < UPPERCUT_CHEVRON_COUNT; i++) {
        const stagger = i * 0.14;
        const ct = clamp01(riseT - stagger);
        const y = lerp(0.45, 2.55, easeOutCubic(ct)) + i * 0.28;
        const x = lerp(0.55, 0.95, ct);
        const sc = (1.0 - ct * 0.35) * fade * baseScale;
        _dummy.position.set(x, y, 0);
        _dummy.rotation.set(0, Math.PI * 0.5, 0);
        _dummy.scale.setScalar(Math.max(0.01, sc));
        _dummy.updateMatrix();
        rig.uppercutChevrons.setMatrixAt(i, _dummy.matrix);
      }
      rig.uppercutChevrons.instanceMatrix.needsUpdate = true;
    }

    if (beatIdx >= 3) {
      rig.uppercutChipMat.opacity = fade * 0.95;
      const t = beatIdx === 3 ? localT * 0.65 : 0.65 + localT * 0.35;
      for (let i = 0; i < UPPERCUT_CHIP_COUNT; i++) {
        // Narrow V fan upward
        const side = (i - (UPPERCUT_CHIP_COUNT - 1) * 0.5) * 0.22;
        const x = 0.65 + t * 0.75;
        const y = 0.6 + easeOutExpo(t) * (1.8 + (i % 2) * 0.35) - (beatIdx === 4 ? localT * 0.5 : 0);
        const z = side * (0.4 + t * 1.1);
        _dummy.position.set(x, Math.max(0.1, y), z);
        _dummy.rotation.set(t * 4.0 + i, side, 0);
        _dummy.scale.setScalar(Math.max(0.01, baseScale * fade * 0.9));
        _dummy.updateMatrix();
        rig.uppercutChips.setMatrixAt(i, _dummy.matrix);
      }
      rig.uppercutChips.instanceMatrix.needsUpdate = true;
    }
  }
}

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

// 6. Weapon Signature Rigs (pool of 6)
export interface WeaponVfxRig {
  inUse: boolean;
  root: THREE.Group;
  swordRibbon: THREE.Mesh;
  swordMat: THREE.ShaderMaterial;
  spearNeedle: THREE.Mesh;
  spearMat: THREE.ShaderMaterial;
  spearSpeedLines: THREE.InstancedMesh;
  spearLineMat: THREE.ShaderMaterial;
  hammerFissures: THREE.InstancedMesh;
  hammerFissureMat: THREE.MeshBasicMaterial;
  hammerShards: THREE.InstancedMesh;
  hammerShardMat: THREE.MeshBasicMaterial;
  pistolTracer: THREE.Mesh;
  pistolTracerMat: THREE.MeshBasicMaterial;
  staffThorns: THREE.InstancedMesh;
  staffThornMat: THREE.MeshBasicMaterial;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
}

const HAMMER_FISSURE_COUNT = 7;
const HAMMER_SHARD_COUNT = 10;
const STAFF_THORN_COUNT = 8;

export function createWeaponVfxRig(
  scene: THREE.Scene,
  atlas: VfxTextureAtlas | null
): WeaponVfxRig {
  const root = new THREE.Group();
  root.visible = false;

  // Iron Sword: wide crescent slash ribbon with erosion edge
  const swordGeo = createArcRibbonGeometry({
    radiusStart: 1.55,
    radiusEnd: 1.85,
    width: 0.78,
    arcAngle: Math.PI * 1.15,
    segsU: 28,
    segsV: 2,
    bankAngle: 0.25,
  });
  const swordMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uProgress: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorOuter: { value: new THREE.Color('#E0A43B') },
      uColorInner: { value: new THREE.Color('#FFF9EB') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform float uHasNoise;
      uniform float uProgress;
      uniform float uAlpha;
      uniform vec3 uColorOuter;
      uniform vec3 uColorInner;
      varying vec2 vUv;
      void main() {
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vec2(vUv.x * 2.5 - uProgress * 0.6, vUv.y * 1.5)).g : 0.72;
        float arcFade = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
        float erode = smoothstep(uProgress * 0.95 - 0.15, uProgress * 0.95 + 0.12, n * 0.65 + arcFade * 0.5);
        vec3 col = mix(uColorOuter, uColorInner, smoothstep(0.35, 0.95, vUv.y));
        float a = clamp(arcFade * erode * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const swordRibbon = new THREE.Mesh(swordGeo, swordMat);
  swordRibbon.position.y = 0.9;
  swordRibbon.raycast = () => {};
  root.add(swordRibbon);

  // Oak Spear: NEEDLE STREAK (sharp tapered streak + 3 parallel speed lines, no spiral)
  const needleGeo = new THREE.PlaneGeometry(3.2, 0.24, 8, 1);
  // Taper width from base (u=0) to sharp tip (u=1)
  const nPos = needleGeo.attributes.position as THREE.BufferAttribute;
  for (let vi = 0; vi < nPos.count; vi++) {
    const px = nPos.getX(vi);
    const u = (px + 1.6) / 3.2;
    const taper = 1.0 - u * 0.88;
    nPos.setY(vi, nPos.getY(vi) * taper);
  }
  needleGeo.rotateX(-Math.PI * 0.5);
  needleGeo.translate(1.6, 0.92, 0);

  const spearMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uProgress: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorA: { value: new THREE.Color('#56FF8C') },
      uColorB: { value: new THREE.Color('#FFF9EB') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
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
        float edgeDist = abs(vUv.y - 0.5) * 2.0;
        float softEdge = 1.0 - smoothstep(0.35, 1.0, edgeDist);
        float tipFade = smoothstep(0.0, 0.15, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vec2(vUv.x * 2.5 - uProgress * 1.4, vUv.y)).b : 0.78;
        vec3 col = mix(uColorA, uColorB, smoothstep(0.25, 0.85, vUv.x) * (1.0 - edgeDist * 0.5));
        float a = clamp(softEdge * tipFade * mix(0.65, 1.0, n) * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const spearNeedle = new THREE.Mesh(needleGeo, spearMat);
  spearNeedle.raycast = () => {};
  root.add(spearNeedle);

  const lineStripGeo = new THREE.PlaneGeometry(1.4, 0.06);
  lineStripGeo.rotateX(-Math.PI * 0.5);
  const spearLineMat = new THREE.ShaderMaterial({
    uniforms: {
      uAlpha: { value: 1.0 },
      uColor: { value: new THREE.Color('#FFF3D1') },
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
  const spearSpeedLines = new THREE.InstancedMesh(lineStripGeo, spearLineMat, 3);
  spearSpeedLines.frustumCulled = false;
  spearSpeedLines.raycast = () => {};
  root.add(spearSpeedLines);

  // Crag Hammer: radial ground fissure cracks + flying rock shards (no plain ring)
  const fissureGeo = new THREE.BoxGeometry(1.0, 0.06, 0.18);
  fissureGeo.translate(0.5, 0.03, 0);
  const hammerFissureMat = new THREE.MeshBasicMaterial({
    color: 0xff8a3d,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const hammerFissures = new THREE.InstancedMesh(
    fissureGeo,
    hammerFissureMat,
    HAMMER_FISSURE_COUNT
  );
  hammerFissures.frustumCulled = false;
  hammerFissures.raycast = () => {};
  root.add(hammerFissures);

  const shardGeo = new THREE.DodecahedronGeometry(0.18, 0);
  const hammerShardMat = new THREE.MeshBasicMaterial({
    color: 0xc8a97e,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const hammerShards = new THREE.InstancedMesh(
    shardGeo,
    hammerShardMat,
    HAMMER_SHARD_COUNT
  );
  hammerShards.frustumCulled = false;
  hammerShards.raycast = () => {};
  root.add(hammerShards);

  // Amber Pistol: thin bright tracer streak
  const tracerGeo = new THREE.BoxGeometry(3.4, 0.06, 0.06);
  tracerGeo.translate(1.7, 0.95, 0);
  const pistolTracerMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.7, 1.45, 0.8),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const pistolTracer = new THREE.Mesh(tracerGeo, pistolTracerMat);
  pistolTracer.layers.set(VFX_BLOOM_LAYER);
  pistolTracer.raycast = () => {};
  root.add(pistolTracer);

  // Thorn Staff: thorn-burst shards
  const thornGeo = new THREE.ConeGeometry(0.09, 0.55, 4);
  const staffThornMat = new THREE.MeshBasicMaterial({
    color: 0x63c75a,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const staffThorns = new THREE.InstancedMesh(
    thornGeo,
    staffThornMat,
    STAFF_THORN_COUNT
  );
  staffThorns.frustumCulled = false;
  staffThorns.raycast = () => {};
  root.add(staffThorns);

  // Shared HDR core on VFX_BLOOM_LAYER (star/diamond glint)
  const coreGeo = new THREE.OctahedronGeometry(0.28, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 1.65, 0.95),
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
    swordRibbon,
    swordMat,
    spearNeedle,
    spearMat,
    spearSpeedLines,
    spearLineMat,
    hammerFissures,
    hammerFissureMat,
    hammerShards,
    hammerShardMat,
    pistolTracer,
    pistolTracerMat,
    staffThorns,
    staffThornMat,
    core,
    coreMat,
  };
}

export function updateWeaponVfxRig(
  rig: WeaponVfxRig,
  effectId: string,
  beatIdx: number,
  localT: number,
  globalT: number,
  baseScale: number
): void {
  rig.swordRibbon.visible = effectId === 'weapon_sword_slash';
  rig.spearNeedle.visible = effectId === 'weapon_spear_thrust';
  rig.spearSpeedLines.visible = effectId === 'weapon_spear_thrust' && beatIdx >= 2;
  rig.hammerFissures.visible = effectId === 'weapon_hammer_slam' && beatIdx >= 2;
  rig.hammerShards.visible = effectId === 'weapon_hammer_slam' && beatIdx >= 3;
  rig.pistolTracer.visible = effectId === 'weapon_pistol_shot' && beatIdx >= 3;
  rig.staffThorns.visible = effectId === 'weapon_staff_bolt';

  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;

  if (effectId === 'weapon_sword_slash') {
    rig.swordMat.uniforms.uProgress.value = globalT;
    rig.swordMat.uniforms.uAlpha.value = fade;
    rig.swordRibbon.rotation.y = lerp(-0.8, 0.9, easeOutCubic(globalT));
    rig.swordRibbon.scale.setScalar(lerp(0.7, 1.15, globalT) * baseScale);
    rig.core.position.set(1.3, 0.9, 0);
    rig.core.scale.setScalar((beatIdx === 2 ? 1.25 : 0.75 * fade) * baseScale);
    rig.coreMat.opacity = fade;
  } else if (effectId === 'weapon_spear_thrust') {
    rig.spearMat.uniforms.uProgress.value = globalT;
    rig.spearMat.uniforms.uAlpha.value = fade;
    rig.spearLineMat.uniforms.uAlpha.value = fade * 0.9;
    const reach =
      beatIdx <= 2
        ? lerp(0.25, 0.55, localT)
        : beatIdx === 3
          ? lerp(0.55, 1.15, easeOutExpo(localT))
          : lerp(1.15, 0.75, localT);
    rig.spearNeedle.scale.set(reach * baseScale, baseScale, lerp(0.7, 1.1, reach) * baseScale);
    rig.core.position.set(reach * 2.95, 0.92, 0);
    rig.core.scale.set(
      (beatIdx === 2 ? 1.35 : 0.85 * fade) * baseScale,
      0.45 * baseScale,
      0.45 * baseScale
    );
    rig.coreMat.opacity = fade;
    if (beatIdx >= 2) {
      for (let i = 0; i < 3; i++) {
        const zOff = (i - 1) * 0.22;
        const xBase = reach * (1.2 + i * 0.45);
        _dummy.position.set(xBase, 0.92 + (i === 1 ? 0.14 : -0.08), zOff);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(reach * baseScale, baseScale, fade * baseScale);
        _dummy.updateMatrix();
        rig.spearSpeedLines.setMatrixAt(i, _dummy.matrix);
      }
      rig.spearSpeedLines.instanceMatrix.needsUpdate = true;
    }
  } else if (effectId === 'weapon_hammer_slam') {
    const rad = Math.max(1.5, baseScale);
    rig.core.position.set(0, 0.45, 0);
    rig.core.scale.setScalar(beatIdx <= 2 ? lerp(0.4, 1.4, localT) : 1.1 * fade);
    rig.coreMat.opacity = fade;
    if (beatIdx >= 2) {
      const grow = beatIdx === 2 ? 0.35 : beatIdx === 3 ? easeOutExpo(localT) : 1.0;
      rig.hammerFissureMat.opacity = fade * 0.92;
      for (let i = 0; i < HAMMER_FISSURE_COUNT; i++) {
        const ang = (i / HAMMER_FISSURE_COUNT) * Math.PI * 2 + 0.2;
        _dummy.position.set(0, 0.02, 0);
        _dummy.rotation.set(0, ang, 0);
        _dummy.scale.set(rad * grow, 1, 1.15);
        _dummy.updateMatrix();
        rig.hammerFissures.setMatrixAt(i, _dummy.matrix);
      }
      rig.hammerFissures.instanceMatrix.needsUpdate = true;
    }
    if (beatIdx >= 3) {
      const t = beatIdx === 3 ? localT * 0.6 : 0.6 + localT * 0.4;
      rig.hammerShardMat.opacity = fade * 0.95;
      for (let i = 0; i < HAMMER_SHARD_COUNT; i++) {
        const ang = (i / HAMMER_SHARD_COUNT) * Math.PI * 2;
        const d = lerp(0.25, rad * 0.95, easeOutCubic(t));
        const y = Math.max(0.1, Math.sin(t * Math.PI) * 1.4);
        _dummy.position.set(Math.cos(ang) * d, y, Math.sin(ang) * d);
        _dummy.rotation.set(t * 4.0 + i, ang, 0);
        _dummy.scale.setScalar(Math.max(0.01, fade * 1.1));
        _dummy.updateMatrix();
        rig.hammerShards.setMatrixAt(i, _dummy.matrix);
      }
      rig.hammerShards.instanceMatrix.needsUpdate = true;
    }
  } else if (effectId === 'weapon_pistol_shot') {
    rig.core.position.set(0.2, 0.95, 0);
    rig.core.scale.set(
      (beatIdx === 2 ? 1.5 : 0.9 * fade) * baseScale,
      (beatIdx === 2 ? 0.5 : 0.4 * fade) * baseScale,
      (beatIdx === 2 ? 1.5 : 0.9 * fade) * baseScale
    );
    rig.coreMat.opacity = fade;
    if (beatIdx >= 3) {
      rig.pistolTracerMat.opacity = fade;
      rig.pistolTracer.scale.set(lerp(0.6, 1.4, localT) * baseScale, fade, fade);
    }
  } else if (effectId === 'weapon_staff_bolt') {
    rig.core.position.set(0.3, 0.95, 0);
    rig.core.scale.setScalar((beatIdx === 2 ? 1.2 : 0.85 * fade) * baseScale);
    rig.coreMat.opacity = fade;
    rig.staffThornMat.opacity = fade * 0.95;
    const t = beatIdx <= 2 ? 0.2 : beatIdx === 3 ? localT * 0.65 + 0.2 : 0.85 + localT * 0.15;
    for (let i = 0; i < STAFF_THORN_COUNT; i++) {
      const ang = (i / STAFF_THORN_COUNT) * Math.PI * 2;
      const d = lerp(0.25, 1.45, t) * baseScale;
      _dummy.position.set(Math.cos(ang) * d, 0.95 + Math.sin(ang * 2.0) * 0.25, Math.sin(ang) * d);
      _dummy.rotation.set(0, -ang, Math.PI * 0.35);
      _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
      _dummy.updateMatrix();
      rig.staffThorns.setMatrixAt(i, _dummy.matrix);
    }
    rig.staffThorns.instanceMatrix.needsUpdate = true;
  } else {
    // weapon_windup_glint / weapon_swap_glint
    rig.core.position.set(0, 0, 0);
    const pulse = beatIdx === 2 ? 1.15 : lerp(0.4, 0.95, localT) * fade;
    rig.core.scale.setScalar(pulse * 0.75 * baseScale);
    rig.coreMat.opacity = fade * 0.95;
  }
}

// 7. Room Event Rig (P3, pool of 4, <= 2 draw calls)
export interface RoomVfxRig {
  inUse: boolean;
  root: THREE.Group;
  pillarMesh: THREE.Mesh;
  pillarMat: THREE.MeshBasicMaterial;
  motes: THREE.InstancedMesh;
  moteMat: THREE.MeshBasicMaterial;
}

const ROOM_MOTE_COUNT = 6;

export function createRoomVfxRig(scene: THREE.Scene): RoomVfxRig {
  const root = new THREE.Group();
  root.visible = false;

  const pillarGeo = new THREE.CylinderGeometry(0.45, 0.72, 2.8, 6, 1, true);
  pillarGeo.translate(0, 1.4, 0);
  const pillarMat = new THREE.MeshBasicMaterial({
    color: 0x3ce09b,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
  pillarMesh.raycast = () => {};
  root.add(pillarMesh);

  const moteGeo = new THREE.OctahedronGeometry(0.14, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const motes = new THREE.InstancedMesh(moteGeo, moteMat, ROOM_MOTE_COUNT);
  motes.frustumCulled = false;
  motes.raycast = () => {};
  root.add(motes);

  scene.add(root);
  return { inUse: false, root, pillarMesh, pillarMat, motes, moteMat };
}

export function updateRoomVfxRig(
  rig: RoomVfxRig,
  effectId: string,
  beatIdx: number,
  localT: number,
  globalT: number,
  colorHex: number,
  baseScale: number
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
  rig.pillarMesh.visible = effectId === 'room_exit_portal';
  rig.moteMat.color.setHex(colorHex);
  rig.moteMat.opacity = fade * 0.9;

  if (effectId === 'room_exit_portal') {
    rig.pillarMat.color.setHex(colorHex);
    rig.pillarMat.opacity = fade * 0.65;
    rig.pillarMesh.scale.set(baseScale, lerp(0.3, 1.25, easeOutExpo(globalT)) * baseScale, baseScale);
  }

  for (let i = 0; i < ROOM_MOTE_COUNT; i++) {
    const ang = (i / ROOM_MOTE_COUNT) * Math.PI * 2;
    const rad =
      effectId === 'room_exit_portal'
        ? 0.65 * baseScale
        : lerp(0.25, 1.35, easeOutCubic(globalT)) * baseScale;
    const y =
      effectId === 'room_exit_portal'
        ? (globalT * 2.4 + i * 0.35) % 2.4
        : 0.35 + Math.sin(globalT * Math.PI) * 0.7;
    _dummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
    _dummy.rotation.set(0, ang, 0);
    _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
    _dummy.updateMatrix();
    rig.motes.setMatrixAt(i, _dummy.matrix);
  }
  rig.motes.instanceMatrix.needsUpdate = true;
}
