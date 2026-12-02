import * as THREE from 'three';
import { VFX_BLOOM_LAYER } from '../../../systems/render/rendererSetup';
import type { VfxTextureAtlas } from '../../../systems/vfx/kit/ProceduralVfxTextures';
import { createArcRibbonGeometry } from '../../../systems/vfx/kit/VfxGeometry';
import { easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';

const _dummy = new THREE.Object3D();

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
