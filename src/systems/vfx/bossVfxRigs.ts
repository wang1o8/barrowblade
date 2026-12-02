import * as THREE from 'three';
import { VFX_BLOOM_LAYER, type VfxRenderPipeline } from '../render/rendererSetup';
import type { VfxTextureAtlas } from './kit/ProceduralVfxTextures';
import { resetImpactPostUniforms, setImpactTargetWorldPos } from './kit/ImpactPostPass';
import { clamp01, easeInQuad, easeOutCubic, easeOutExpo, lerp } from './kit/VfxTimeline';

const _dummy = new THREE.Object3D();
const _worldTmp = new THREE.Vector3();

export interface BossVfxRig {
  inUse: boolean;
  root: THREE.Group;
  pillars: THREE.InstancedMesh;
  pillarMat: THREE.MeshBasicMaterial;
  vineSegments: THREE.InstancedMesh;
  vineMat: THREE.MeshBasicMaterial;
  seeds: THREE.InstancedMesh;
  seedMat: THREE.MeshBasicMaterial;
  hookedThorns: THREE.InstancedMesh;
  thornMat: THREE.MeshBasicMaterial;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
}

const PILLAR_COUNT = 7;
const VINE_SEG_COUNT = 10;
const SEED_COUNT = 8;
const HOOK_THORN_COUNT = 12;

function createHookedThornGeometry(): THREE.BufferGeometry {
  // Organic hooked thorn: curved 5-sided spike leaning forward
  const geo = new THREE.ConeGeometry(0.16, 0.95, 5);
  geo.translate(0, 0.475, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    // Curve tip forward along +X
    pos.setX(i, pos.getX(i) + y * y * 0.34);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createBossVfxRig(
  scene: THREE.Scene,
  _atlas: VfxTextureAtlas | null
): BossVfxRig {
  const root = new THREE.Group();
  root.visible = false;

  // 1. Root Slam: 7 thick faceted root pillars
  const pillarGeo = new THREE.CylinderGeometry(0.32, 0.48, 2.2, 6);
  pillarGeo.translate(0, 1.1, 0);
  const pillarMat = new THREE.MeshBasicMaterial({
    color: 0x6e4a32,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const pillars = new THREE.InstancedMesh(pillarGeo, pillarMat, PILLAR_COUNT);
  pillars.frustumCulled = false;
  pillars.raycast = () => {};
  root.add(pillars);

  // 2. Vine Sweep: 10-segment spiked thorn vine
  const vineGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.65, 6);
  vineGeo.rotateZ(Math.PI * 0.5);
  const vineMat = new THREE.MeshBasicMaterial({
    color: 0x4e7d44,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const vineSegments = new THREE.InstancedMesh(vineGeo, vineMat, VINE_SEG_COUNT);
  vineSegments.frustumCulled = false;
  vineSegments.raycast = () => {};
  root.add(vineSegments);

  // 3. Seed Barrage: glowing seed pods on VFX_BLOOM_LAYER
  const seedGeo = new THREE.OctahedronGeometry(0.24, 0);
  const seedMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.4, 1.85, 0.7),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const seeds = new THREE.InstancedMesh(seedGeo, seedMat, SEED_COUNT);
  seeds.layers.set(VFX_BLOOM_LAYER);
  seeds.frustumCulled = false;
  seeds.raycast = () => {};
  root.add(seeds);

  // 4. Thorn Bursts: organic hooked brown-green spikes (no bloom)
  const thornGeo = createHookedThornGeometry();
  const thornMat = new THREE.MeshBasicMaterial({
    color: 0x5c703c,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });
  const hookedThorns = new THREE.InstancedMesh(
    thornGeo,
    thornMat,
    HOOK_THORN_COUNT
  );
  hookedThorns.frustumCulled = false;
  hookedThorns.raycast = () => {};
  root.add(hookedThorns);

  // 5. Boss impact core on VFX_BLOOM_LAYER
  const coreGeo = new THREE.OctahedronGeometry(0.42, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.7, 1.35, 0.55),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 1.0;
  core.layers.set(VFX_BLOOM_LAYER);
  core.raycast = () => {};
  root.add(core);

  scene.add(root);
  return {
    inUse: false,
    root,
    pillars,
    pillarMat,
    vineSegments,
    vineMat,
    seeds,
    seedMat,
    hookedThorns,
    thornMat,
    core,
    coreMat,
  };
}

export function updateBossVfxRig(
  rig: BossVfxRig,
  effectId: string,
  beatIdx: number,
  localT: number,
  globalT: number,
  baseScale: number,
  pipeline: VfxRenderPipeline | null = null,
  camera: THREE.Camera | null = null,
  allowOptical = true,
  x = 0,
  y = 0,
  z = 0
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;

  rig.pillars.visible =
    (effectId === 'boss_root_slam' ||
      effectId === 'boss_summon_thornlings' ||
      effectId === 'boss_intro' ||
      effectId === 'boss_death') &&
    beatIdx >= 2;
  rig.vineSegments.visible =
    (effectId === 'boss_vine_sweep' ||
      effectId === 'boss_rolling_charge' ||
      effectId === 'boss_posture_break') &&
    beatIdx >= 1;
  rig.seeds.visible =
    (effectId === 'boss_seed_barrage' ||
      effectId === 'boss_phase_roar' ||
      effectId === 'boss_death') &&
    beatIdx >= 2;
  rig.hookedThorns.visible = effectId === 'boss_thorn_burst' && beatIdx >= 2;

  rig.core.scale.setScalar(
    (beatIdx <= 2 ? lerp(0.4, 1.35, easeInQuad(localT)) : lerp(1.4, 0.35, localT) * fade) *
      baseScale
  );
  rig.coreMat.opacity = fade * 0.9;

  if (effectId === 'boss_root_slam' && rig.pillars.visible) {
    rig.pillarMat.color.setHex(0x6e4a32);
    rig.pillarMat.opacity = fade * 0.95;
    const h =
      beatIdx === 2
        ? 0.25
        : beatIdx === 3
          ? easeOutExpo(localT) * 1.15
          : lerp(1.15, 0.15, localT);
    for (let i = 0; i < PILLAR_COUNT; i++) {
      const ang = (i / PILLAR_COUNT) * Math.PI * 2;
      const rad = i === 0 ? 0 : 2.15 * baseScale;
      _dummy.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
      _dummy.rotation.set(0, ang, (i % 2 === 0 ? 0.08 : -0.08));
      _dummy.scale.set(baseScale, Math.max(0.02, h * baseScale), baseScale);
      _dummy.updateMatrix();
      rig.pillars.setMatrixAt(i, _dummy.matrix);
    }
    rig.pillars.instanceMatrix.needsUpdate = true;
  } else if (effectId === 'boss_vine_sweep' && rig.vineSegments.visible) {
    rig.vineMat.color.setHex(0x4e7d44);
    rig.vineMat.opacity = fade * 0.95;
    // Sweep exact 135 deg cone (-67.5 deg to +67.5 deg)
    const sweepProgress = beatIdx === 2 ? 0.05 : beatIdx === 3 ? easeOutExpo(localT) : 1.0;
    const curAng = lerp(-Math.PI * 0.375, Math.PI * 0.375, sweepProgress);
    for (let i = 0; i < VINE_SEG_COUNT; i++) {
      const frac = (i + 1) / VINE_SEG_COUNT;
      const r = frac * 4.4 * baseScale;
      const segAng = curAng - (1 - frac) * 0.25;
      _dummy.position.set(Math.cos(segAng) * r, 0.75 + Math.sin(frac * Math.PI) * 0.25, Math.sin(segAng) * r);
      _dummy.rotation.set(0, -segAng, 0);
      _dummy.scale.set(baseScale, baseScale * fade, baseScale * fade);
      _dummy.updateMatrix();
      rig.vineSegments.setMatrixAt(i, _dummy.matrix);
    }
    rig.vineSegments.instanceMatrix.needsUpdate = true;
  } else if (effectId === 'boss_seed_barrage' && rig.seeds.visible) {
    rig.seedMat.opacity = fade * 0.95;
    const dist =
      beatIdx === 2
        ? 1.2
        : beatIdx === 3
          ? lerp(1.2, 5.2, easeOutExpo(localT))
          : lerp(5.2, 6.2, localT);
    for (let i = 0; i < SEED_COUNT; i++) {
      const ang = (i / SEED_COUNT) * Math.PI * 2;
      _dummy.position.set(Math.cos(ang) * dist * baseScale, 0.95, Math.sin(ang) * dist * baseScale);
      _dummy.rotation.set(globalT * 5.0 + i, ang, 0);
      _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
      _dummy.updateMatrix();
      rig.seeds.setMatrixAt(i, _dummy.matrix);
    }
    rig.seeds.instanceMatrix.needsUpdate = true;
  } else if (effectId === 'boss_thorn_burst' && rig.hookedThorns.visible) {
    rig.thornMat.opacity = fade * 0.96;
    const pop =
      beatIdx === 2
        ? 0.2
        : beatIdx === 3
          ? easeOutExpo(localT) * 1.15
          : lerp(1.15, 0.2, localT);
    for (let i = 0; i < HOOK_THORN_COUNT; i++) {
      const ring = i < 4 ? 1.4 : 2.9;
      const ang = (i / (i < 4 ? 4 : 8)) * Math.PI * 2;
      _dummy.position.set(Math.cos(ang) * ring * baseScale, 0, Math.sin(ang) * ring * baseScale);
      _dummy.rotation.set(0, -ang, 0);
      _dummy.scale.set(baseScale, Math.max(0.02, pop * baseScale), baseScale);
      _dummy.updateMatrix();
      rig.hookedThorns.setMatrixAt(i, _dummy.matrix);
    }
    rig.hookedThorns.instanceMatrix.needsUpdate = true;
  } else if (effectId === 'boss_summon_thornlings' && rig.pillars.visible) {
    rig.pillarMat.color.setHex(0x4ce88a);
    rig.pillarMat.opacity = fade * 0.9;
    const h = beatIdx === 2 ? 0.2 : easeOutExpo(clamp01(localT)) * 0.85 * fade;
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      _dummy.position.set(Math.cos(ang) * 2.5 * baseScale, 0, Math.sin(ang) * 2.5 * baseScale);
      _dummy.rotation.set(0, ang, 0);
      _dummy.scale.set(0.65 * baseScale, Math.max(0.02, h * baseScale), 0.65 * baseScale);
      _dummy.updateMatrix();
      rig.pillars.setMatrixAt(i, _dummy.matrix);
    }
    for (let i = 3; i < PILLAR_COUNT; i++) {
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      rig.pillars.setMatrixAt(i, _dummy.matrix);
    }
    rig.pillars.instanceMatrix.needsUpdate = true;
  } else if (effectId === 'boss_rolling_charge' && rig.vineSegments.visible) {
    rig.vineMat.color.setHex(0x82603d);
    rig.vineMat.opacity = fade * 0.95;
    const rollDist = beatIdx === 2 ? 0.4 : beatIdx === 3 ? lerp(0.4, 7.5, localT) : 7.5;
    for (let i = 0; i < VINE_SEG_COUNT; i++) {
      const ang = (i / VINE_SEG_COUNT) * Math.PI * 2 + globalT * 10.0;
      const r = 0.85 * baseScale;
      _dummy.position.set(
        rollDist * baseScale + Math.cos(ang) * r * 0.5,
        0.95 + Math.sin(ang) * r,
        (i % 3 - 1) * 0.45
      );
      _dummy.rotation.set(ang, 0, ang * 0.5);
      _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
      _dummy.updateMatrix();
      rig.vineSegments.setMatrixAt(i, _dummy.matrix);
    }
    rig.vineSegments.instanceMatrix.needsUpdate = true;
  } else if (effectId === 'boss_intro') {
    rig.core.position.set(0, 1.8, 0);
    rig.coreMat.color.setRGB(1.6, 1.4, 0.7);
    if (rig.pillars.visible) {
      rig.pillarMat.color.setHex(0x6e4a32);
      rig.pillarMat.opacity = fade * 0.9;
      for (let i = 0; i < PILLAR_COUNT; i++) {
        const ang = (i / PILLAR_COUNT) * Math.PI * 2;
        const h = easeOutExpo(clamp01(localT)) * 0.95 * fade;
        _dummy.position.set(Math.cos(ang) * 2.4 * baseScale, 0, Math.sin(ang) * 2.4 * baseScale);
        _dummy.rotation.set(0, ang, 0.14);
        _dummy.scale.set(0.6 * baseScale, Math.max(0.02, h * baseScale), 0.6 * baseScale);
        _dummy.updateMatrix();
        rig.pillars.setMatrixAt(i, _dummy.matrix);
      }
      rig.pillars.instanceMatrix.needsUpdate = true;
    }
  } else if (effectId === 'boss_phase_roar') {
    // Chest heart-glow during invulnerable window + radial leaf blast + optical pulse (off on low tier)
    rig.core.position.set(0, 1.9, 0.8);
    rig.coreMat.color.setRGB(1.9, 1.2, 0.55);
    rig.core.scale.setScalar((1.2 + Math.sin(globalT * 18) * 0.25) * fade * baseScale);
    if (rig.seeds.visible) {
      rig.seedMat.color.setHex(0x63c75a);
      rig.seedMat.opacity = fade * 0.95;
      const dist = beatIdx === 2 ? 0.8 : lerp(0.8, 5.8, easeOutExpo(localT));
      for (let i = 0; i < SEED_COUNT; i++) {
        const ang = (i / SEED_COUNT) * Math.PI * 2;
        _dummy.position.set(Math.cos(ang) * dist * baseScale, 1.4 + Math.sin(ang * 2) * 0.35, Math.sin(ang) * dist * baseScale);
        _dummy.rotation.set(globalT * 6, ang, 0);
        _dummy.scale.set(1.4 * fade * baseScale, 0.5 * fade * baseScale, 1.0 * fade * baseScale);
        _dummy.updateMatrix();
        rig.seeds.setMatrixAt(i, _dummy.matrix);
      }
      rig.seeds.instanceMatrix.needsUpdate = true;
    }
    const pass = pipeline?.impactPass ?? null;
    if (pass && allowOptical && camera && beatIdx === 3) {
      _worldTmp.set(x, y + 1.5, z);
      if (setImpactTargetWorldPos(pass, _worldTmp, camera)) {
        pass.uniforms.uShockwaveProgress.value = localT;
        pass.uniforms.uShockwaveStrength.value = (1.0 - localT) * 0.75;
      }
    } else if (pass && beatIdx === 4) {
      resetImpactPostUniforms(pass);
    }
  } else if (effectId === 'boss_posture_break') {
    // Persistent amber crack lines across bark + seal flash at end
    rig.core.position.set(0, 1.65, 0);
    rig.coreMat.color.setRGB(2.0, 1.65, 0.5);
    rig.core.scale.setScalar((beatIdx === 4 ? lerp(1.5, 0.05, localT) : 1.05) * baseScale);
    if (rig.vineSegments.visible) {
      rig.vineMat.color.setHex(0xffe066);
      rig.vineMat.opacity = beatIdx === 4 ? 1.0 - localT : 0.95;
      for (let i = 0; i < VINE_SEG_COUNT; i++) {
        const ang = (i / VINE_SEG_COUNT) * Math.PI * 2;
        _dummy.position.set(Math.cos(ang) * 1.45 * baseScale, 0.8 + (i % 3) * 0.55, Math.sin(ang) * 1.45 * baseScale);
        _dummy.rotation.set(0.4, -ang, 0.8 + (i % 2) * 0.5);
        _dummy.scale.set(1.1 * baseScale, 0.32 * baseScale, 0.32 * baseScale);
        _dummy.updateMatrix();
        rig.vineSegments.setMatrixAt(i, _dummy.matrix);
      }
      rig.vineSegments.instanceMatrix.needsUpdate = true;
    }
  } else if (effectId === 'boss_death') {
    // Spreading cracks + falling bark chunks + final light/leaf burst + fireflies
    rig.core.position.set(0, 1.7, 0);
    rig.coreMat.color.setRGB(2.1, 1.85, 0.95);
    rig.core.scale.setScalar((beatIdx === 3 ? lerp(1.2, 2.6, easeOutExpo(localT)) : 1.8 * fade) * baseScale);
    if (rig.pillars.visible) {
      rig.pillarMat.color.setHex(0x6e4a32);
      rig.pillarMat.opacity = fade * 0.92;
      for (let i = 0; i < PILLAR_COUNT; i++) {
        const ang = (i / PILLAR_COUNT) * Math.PI * 2;
        const rad = lerp(0.8, 3.8, easeOutCubic(globalT)) * baseScale;
        const py = Math.max(0.1, 2.0 - globalT * 1.8);
        _dummy.position.set(Math.cos(ang) * rad, py, Math.sin(ang) * rad);
        _dummy.rotation.set(globalT * 5 + i, ang, globalT * 3);
        _dummy.scale.setScalar(Math.max(0.01, 0.65 * fade * baseScale));
        _dummy.updateMatrix();
        rig.pillars.setMatrixAt(i, _dummy.matrix);
      }
      rig.pillars.instanceMatrix.needsUpdate = true;
    }
    if (rig.seeds.visible) {
      rig.seedMat.color.setHex(0xffe066);
      rig.seedMat.opacity = fade * 0.95;
      for (let i = 0; i < SEED_COUNT; i++) {
        const ang = (i / SEED_COUNT) * Math.PI * 2;
        const rad = lerp(1.0, 4.6, globalT) * baseScale;
        _dummy.position.set(Math.cos(ang) * rad + globalT * 0.4, 0.8 + globalT * 1.4 + (i % 2) * 0.4, Math.sin(ang) * rad);
        _dummy.rotation.set(0, ang, 0);
        _dummy.scale.setScalar(Math.max(0.01, 0.6 * fade * baseScale));
        _dummy.updateMatrix();
        rig.seeds.setMatrixAt(i, _dummy.matrix);
      }
      rig.seeds.instanceMatrix.needsUpdate = true;
    }
  }
}
