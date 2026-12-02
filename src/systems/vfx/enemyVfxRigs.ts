import * as THREE from 'three';
import { ENEMIES } from '../../data/enemies';
import { VFX_BLOOM_LAYER } from '../render/rendererSetup';
import type { VfxTextureAtlas } from './kit/ProceduralVfxTextures';
import { clamp01, easeInQuad, easeOutCubic, easeOutExpo, lerp } from './kit/VfxTimeline';

const _dummy = new THREE.Object3D();

const PUFFBALL_AOE_RADIUS = ENEMIES.puffball_bomber.attackList[0].range;
const PUFF_DOME_COUNT = 12;
const CLAW_COUNT = 3;
const CHUNK_COUNT = 10;

export interface EnemyVfxRig {
  inUse: boolean;
  root: THREE.Group;
  clawSlashes: THREE.InstancedMesh;
  clawMat: THREE.ShaderMaterial;
  chunks: THREE.InstancedMesh;
  chunkMat: THREE.MeshBasicMaterial;
  puffDome: THREE.InstancedMesh;
  puffMat: THREE.ShaderMaterial;
  blastDisc: THREE.Mesh;
  blastMat: THREE.ShaderMaterial;
  sigil: THREE.Mesh;
  sigilMat: THREE.ShaderMaterial;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  puffDirsX: Float32Array;
  puffDirsY: Float32Array;
  puffDirsZ: Float32Array;
}

export function createEnemyVfxRig(
  scene: THREE.Scene,
  atlas: VfxTextureAtlas | null
): EnemyVfxRig {
  const root = new THREE.Group();
  root.visible = false;

  // 1. 3 jagged claw-scratch slashes (moss_rusher) with noise-erosion shader
  const slashGeo = new THREE.PlaneGeometry(1.75, 0.24, 6, 1);
  slashGeo.rotateX(-Math.PI * 0.5);
  slashGeo.translate(0.95, 0.85, 0);
  const clawMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uProgress: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorA: { value: new THREE.Color('#56C74C') },
      uColorB: { value: new THREE.Color('#FFE066') },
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
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vec2(vUv.x * 2.5 - uProgress * 0.8, vUv.y * 1.5)).g : 0.72;
        float edge = 1.0 - smoothstep(0.25, 1.0, abs(vUv.y - 0.5) * 2.0);
        float len = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
        float erode = smoothstep(uProgress * 0.85 - 0.15, uProgress * 0.85 + 0.15, n * 0.7 + len * 0.45);
        vec3 col = mix(uColorA, uColorB, len);
        float a = clamp(edge * len * erode * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const clawSlashes = new THREE.InstancedMesh(slashGeo, clawMat, CLAW_COUNT);
  clawSlashes.frustumCulled = false;
  clawSlashes.raycast = () => {};
  root.add(clawSlashes);

  // 2. Shared 3D chunk/splinter/droplet/mushroom-fragment instanced mesh (zero rotational swirl)
  const chunkGeo = new THREE.DodecahedronGeometry(0.16, 0);
  const chunkMat = new THREE.MeshBasicMaterial({
    color: 0x8ce650,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const chunks = new THREE.InstancedMesh(chunkGeo, chunkMat, CHUNK_COUNT);
  chunks.frustumCulled = false;
  chunks.raycast = () => {};
  root.add(chunks);

  // 3. Radial 3D hemisphere spore puffs (puffball_bomber) — soft-edged erosion, NO swirl
  const puffGeo = new THREE.IcosahedronGeometry(0.32, 0);
  const puffMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uProgress: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorA: { value: new THREE.Color('#7B4CE2') },
      uColorB: { value: new THREE.Color('#8CE650') },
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
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vUv * 1.6).r : 0.72;
        float erode = smoothstep(uProgress * 0.7 - 0.15, uProgress * 0.7 + 0.25, n);
        vec3 col = mix(uColorA, uColorB, n);
        float a = clamp(erode * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const puffDome = new THREE.InstancedMesh(puffGeo, puffMat, PUFF_DOME_COUNT);
  puffDome.frustumCulled = false;
  puffDome.renderOrder = 3;
  puffDome.raycast = () => {};
  root.add(puffDome);

  // Pre-compute deterministic 3D hemisphere radial directions (NO tangential/rotational component)
  const puffDirsX = new Float32Array(PUFF_DOME_COUNT);
  const puffDirsY = new Float32Array(PUFF_DOME_COUNT);
  const puffDirsZ = new Float32Array(PUFF_DOME_COUNT);
  for (let i = 0; i < PUFF_DOME_COUNT; i++) {
    const az = (i / PUFF_DOME_COUNT) * Math.PI * 2;
    const elev = i < 8 ? 0.32 : 0.85;
    const cE = Math.cos(elev);
    puffDirsX[i] = Math.cos(az) * cE;
    puffDirsY[i] = Math.sin(elev);
    puffDirsZ[i] = Math.sin(az) * cE;
  }

  // 4. Ground-hugging radial dust push + 7 sharp radial speed streaks + fading violet-green stain
  // Size matches real PUFFBALL_AOE_RADIUS from data/enemies.ts; renderOrder = 2 (never hides telegraphs)
  const blastGeo = new THREE.PlaneGeometry(PUFFBALL_AOE_RADIUS * 2, PUFFBALL_AOE_RADIUS * 2);
  blastGeo.rotateX(-Math.PI * 0.5);
  const blastMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uExpand: { value: 0.0 },
      uAftermath: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorStain: { value: new THREE.Color('#6F44B8') },
      uColorDust: { value: new THREE.Color('#8CE650') },
      uColorStreak: { value: new THREE.Color('#FFF9B0') },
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
      uniform float uExpand;
      uniform float uAftermath;
      uniform float uAlpha;
      uniform vec3 uColorStain;
      uniform vec3 uColorDust;
      uniform vec3 uColorStreak;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vec2(r * 1.4, (ang / 6.28318) * 2.0)).r : 0.7;

        // Expanding radial dust push reaching full AoE edge (r <= uExpand)
        float reach = max(0.05, uExpand);
        float dustMask = (1.0 - smoothstep(reach * 0.72, reach, r)) * smoothstep(0.1, 0.35, n);
        // 7 sharp radial speed streaks along ground outward
        float streakWave = pow(max(0.0001, cos(ang * 7.0)), 6.0);
        float streakMask = streakWave * smoothstep(0.12, 0.25, r) * (1.0 - smoothstep(reach * 0.85, reach, r)) * (1.0 - uAftermath);
        // Faint violet-green floor stain in aftermath
        float stainMask = (1.0 - smoothstep(0.3, 0.92, r)) * 0.38 * uAftermath;

        vec3 col = mix(uColorStain, uColorDust, dustMask);
        col = mix(col, uColorStreak, streakMask * 0.85);
        float a = clamp((dustMask * (1.0 - uAftermath * 0.65) + streakMask * 0.8 + stainMask) * uAlpha, 0.0, 0.88);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const blastDisc = new THREE.Mesh(blastGeo, blastMat);
  blastDisc.position.y = 0.03;
  blastDisc.renderOrder = 2;
  blastDisc.raycast = () => {};
  root.add(blastDisc);

  // 5. Glowing SDF root sigil (root_shaman) — non-swirl geometric rune
  const sigilGeo = new THREE.PlaneGeometry(2.2, 2.2);
  sigilGeo.rotateX(-Math.PI * 0.5);
  const sigilMat = new THREE.ShaderMaterial({
    uniforms: {
      uAlpha: { value: 1.0 },
      uColorA: { value: new THREE.Color('#4CE88A') },
      uColorB: { value: new THREE.Color('#9E6BFF') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float hex = max(abs(p.x) * 0.866 + abs(p.y) * 0.5, abs(p.y));
        float runeRing = smoothstep(0.06, 0.0, abs(hex - 0.72));
        float crossBar = smoothstep(0.05, 0.0, min(abs(p.x), abs(p.y)));
        vec3 col = mix(uColorA, uColorB, smoothstep(0.3, 0.8, r));
        float a = clamp((runeRing + crossBar * 0.7) * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const sigil = new THREE.Mesh(sigilGeo, sigilMat);
  sigil.position.y = 0.04;
  sigil.raycast = () => {};
  root.add(sigil);

  // 6. Hot core on VFX_BLOOM_LAYER
  const coreGeo = new THREE.OctahedronGeometry(0.28, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 1.85, 1.15),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 0.85;
  core.layers.set(VFX_BLOOM_LAYER);
  core.raycast = () => {};
  root.add(core);

  scene.add(root);
  return {
    inUse: false,
    root,
    clawSlashes,
    clawMat,
    chunks,
    chunkMat,
    puffDome,
    puffMat,
    blastDisc,
    blastMat,
    sigil,
    sigilMat,
    core,
    coreMat,
    puffDirsX,
    puffDirsY,
    puffDirsZ,
  };
}

export function updateEnemyVfxRig(
  rig: EnemyVfxRig,
  effectId: string,
  beatIdx: number,
  localT: number,
  globalT: number,
  baseScale: number
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;

  rig.clawSlashes.visible =
    effectId === 'enemy_moss_claw' ||
    effectId === 'enemy_bramble_ram' ||
    effectId === 'enemy_bark_bash';
  rig.puffDome.visible = effectId === 'enemy_puffball_explode' && beatIdx >= 3;
  rig.blastDisc.visible = effectId === 'enemy_puffball_explode' && beatIdx >= 3;
  rig.sigil.visible = effectId === 'enemy_shaman_summon';
  rig.chunks.visible = beatIdx >= 3 || effectId === 'enemy_shaman_summon';

  if (effectId === 'enemy_puffball_explode') {
    // Fuse beats (buildup/telegraph): swelling, pulsing violet-green glow
    // Hold beat: squashes small and bright ("about to pop")
    // Hit beat: white-yellow hot core flash (first 25%) + radial 3D dome + ground streaks + AoE dust push
    // Aftermath: stops expanding, hangs low, drifts slowly in ONE breeze direction, fades floor stain
    rig.chunkMat.color.setHex(0x9e6bff);
    rig.coreMat.color.setRGB(2.1, 2.0, 1.15);

    if (beatIdx <= 1) {
      const swell = lerp(0.55, 1.15, localT) + Math.sin(globalT * 28) * 0.1;
      rig.core.position.set(0, 0.72, 0);
      rig.core.scale.setScalar(swell * baseScale);
      rig.coreMat.opacity = 0.92;
    } else if (beatIdx === 2) {
      // Hold beat: visibly squash small & bright
      rig.core.position.set(0, 0.42, 0);
      rig.core.scale.set(1.35 * baseScale, 0.42 * baseScale, 1.35 * baseScale);
      rig.coreMat.opacity = 1.0;
    } else {
      const isHit = beatIdx === 3;
      const expand = isHit ? easeOutExpo(localT) : 1.0;
      // Hot core flash for 1-3 frames of hit beat
      rig.core.position.set(0, 0.85, 0);
      rig.core.scale.setScalar(
        (isHit && localT < 0.28 ? lerp(2.2, 0.6, localT / 0.28) : 0.01) * baseScale
      );
      rig.coreMat.opacity = isHit && localT < 0.28 ? 1.0 : 0.0;

      // Ground dust push & radial speed streaks & fading stain
      rig.blastMat.uniforms.uExpand.value = expand;
      rig.blastMat.uniforms.uAftermath.value = isHit ? 0.0 : 1.0;
      rig.blastMat.uniforms.uAlpha.value = fade;

      // Radial 3D dome of 12 spore puffs (NO tangential/rotational velocity; gentle +X/+Z breeze in aftermath)
      const breezeX = isHit ? 0 : localT * 0.48;
      const breezeZ = isHit ? 0 : localT * 0.28;
      rig.puffMat.uniforms.uProgress.value = isHit ? 0.15 : localT;
      rig.puffMat.uniforms.uAlpha.value = fade * 0.92;
      const domeReach = PUFFBALL_AOE_RADIUS * 0.78 * expand * baseScale;
      for (let i = 0; i < PUFF_DOME_COUNT; i++) {
        const dx = rig.puffDirsX[i];
        const dy = rig.puffDirsY[i];
        const dz = rig.puffDirsZ[i];
        const grav = isHit ? localT * localT * 0.25 : 0.25 + localT * 0.22;
        const px = dx * domeReach + breezeX;
        const py = Math.max(0.18, 0.45 + dy * domeReach * 0.75 - grav);
        const pz = dz * domeReach + breezeZ;
        _dummy.position.set(px, py, pz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(Math.max(0.01, (isHit ? lerp(0.5, 1.15, expand) : fade * 1.15) * baseScale));
        _dummy.updateMatrix();
        rig.puffDome.setMatrixAt(i, _dummy.matrix);
      }
      rig.puffDome.instanceMatrix.needsUpdate = true;

      // 10 mushroom-cap fragments flying radially outward with gravity (zero swirl)
      rig.chunkMat.opacity = fade * 0.95;
      const fragT = isHit ? localT * 0.65 : 0.65 + localT * 0.35;
      for (let i = 0; i < CHUNK_COUNT; i++) {
        const ang = (i / CHUNK_COUNT) * Math.PI * 2;
        const r = lerp(0.2, PUFFBALL_AOE_RADIUS * 0.9, easeOutCubic(fragT)) * baseScale;
        const y = Math.max(0.08, 0.55 + Math.sin(fragT * Math.PI) * 1.35 - fragT * 0.55);
        _dummy.position.set(Math.cos(ang) * r + breezeX * 0.5, y, Math.sin(ang) * r + breezeZ * 0.5);
        _dummy.rotation.set(0, ang, 0);
        _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
        _dummy.updateMatrix();
        rig.chunks.setMatrixAt(i, _dummy.matrix);
      }
      rig.chunks.instanceMatrix.needsUpdate = true;
    }
    return;
  }

  if (effectId === 'enemy_moss_claw') {
    rig.clawMat.uniforms.uColorA.value.set('#56C74C');
    rig.clawMat.uniforms.uColorB.value.set('#FFE066');
    rig.chunkMat.color.setHex(0x63c75a);
    rig.coreMat.color.setRGB(1.4, 1.9, 0.85);
  } else if (effectId === 'enemy_spore_pod') {
    rig.chunkMat.color.setHex(0x9e6bff);
    rig.coreMat.color.setRGB(1.6, 1.1, 2.0);
  } else if (effectId === 'enemy_bramble_ram') {
    rig.clawMat.uniforms.uColorA.value.set('#C8A97E');
    rig.clawMat.uniforms.uColorB.value.set('#58A846');
    rig.chunkMat.color.setHex(0xb89464);
    rig.coreMat.color.setRGB(1.8, 1.4, 0.7);
  } else if (effectId === 'enemy_bark_bash' || effectId === 'enemy_guard_break') {
    rig.clawMat.uniforms.uColorA.value.set('#8C6239');
    rig.clawMat.uniforms.uColorB.value.set('#FFE066');
    rig.chunkMat.color.setHex(0x8c6239);
    rig.coreMat.color.setRGB(1.9, 1.5, 0.7);
  } else {
    rig.chunkMat.color.setHex(0x4ce88a);
    rig.coreMat.color.setRGB(0.85, 1.95, 1.35);
  }

  // Core anticipation & burst
  rig.core.position.set(0, 0.85, 0);
  rig.core.scale.setScalar(
    (beatIdx <= 2 ? lerp(0.35, 1.15, easeInQuad(localT)) : lerp(1.25, 0.3, localT) * fade) *
      baseScale
  );
  rig.coreMat.opacity = fade * 0.95;

  if (rig.clawSlashes.visible) {
    rig.clawMat.uniforms.uProgress.value = globalT;
    rig.clawMat.uniforms.uAlpha.value = (beatIdx <= 1 ? 0.35 : fade) * 0.95;
    const reach = beatIdx <= 2 ? lerp(0.3, 0.65, localT) : lerp(0.65, 1.2, easeOutExpo(localT));
    for (let i = 0; i < CLAW_COUNT; i++) {
      const zOff = (i - 1) * 0.32;
      _dummy.position.set(0, (i - 1) * 0.14, zOff);
      _dummy.rotation.set((i - 1) * 0.22, (i - 1) * 0.16, 0);
      _dummy.scale.set(reach * baseScale, baseScale, (effectId === 'enemy_bark_bash' ? 1.8 : 1.0) * baseScale);
      _dummy.updateMatrix();
      rig.clawSlashes.setMatrixAt(i, _dummy.matrix);
    }
    rig.clawSlashes.instanceMatrix.needsUpdate = true;
  }

  if (rig.sigil.visible) {
    rig.sigilMat.uniforms.uAlpha.value = fade * 0.92;
    rig.sigil.scale.setScalar(lerp(0.5, 1.15, easeOutCubic(globalT)) * baseScale);
  }

  if (rig.chunks.visible) {
    rig.chunkMat.opacity = fade * 0.95;
    const t = beatIdx <= 2 ? localT * 0.3 : beatIdx === 3 ? localT * 0.65 : 0.65 + localT * 0.35;
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const ang = (i / CHUNK_COUNT) * Math.PI * 2;
      const rad = lerp(0.25, 1.65, easeOutCubic(t)) * baseScale;
      const y =
        effectId === 'enemy_shaman_summon'
          ? lerp(0.0, 0.95, easeOutExpo(t)) * fade
          : Math.max(0.08, 0.75 + Math.sin(t * Math.PI) * 1.1 - t * 0.5);
      _dummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      _dummy.rotation.set(0, ang, 0);
      _dummy.scale.set(
        Math.max(0.01, fade * baseScale),
        Math.max(0.01, (effectId === 'enemy_shaman_summon' ? 2.2 : 1.0) * fade * baseScale),
        Math.max(0.01, fade * baseScale)
      );
      _dummy.updateMatrix();
      rig.chunks.setMatrixAt(i, _dummy.matrix);
    }
    rig.chunks.instanceMatrix.needsUpdate = true;
  }
}
