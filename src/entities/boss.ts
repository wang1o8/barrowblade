import * as THREE from 'three';
import { lerp } from '../core/math';
import { BOSSES } from '../data/bosses';
import type { BiomeDefinition } from '../data/biomes';
import type { BossSimState } from '../game/simulation';
import { attachCelOutline } from '../systems/render/outline';
import {
  createToonMaterial,
  getContactShadowTexture,
  makeFlatShaded,
} from '../systems/render/toonMaterial';

export interface BossVisualRig {
  root: THREE.Group;
  update: (
    sim: BossSimState,
    alpha: number,
    realDt: number,
    elapsedReal: number,
    showTelegraphsAlways: boolean
  ) => void;
  dispose: () => void;
}

export function createBossVisualRig(
  sim: BossSimState,
  biome: BiomeDefinition
): BossVisualRig {
  const def = BOSSES[sim.defId] ?? BOSSES.bramble_warden;
  const p = biome.palette;
  const disposables: { dispose: () => void }[] = [];

  const root = new THREE.Group();
  root.position.set(sim.x, 0, sim.z);

  const actorPivot = new THREE.Group();
  root.add(actorPivot);

  // Contact shadow
  const shadowGeo = new THREE.CircleGeometry(sim.radius * 1.4, 24);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  disposables.push(shadowGeo, shadowMat);
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.03;
  root.add(shadowDisc);

  const makeMat = (color: string, emissive?: string, emissiveIntensity = 0) => {
    const m = createToonMaterial({
      color,
      shadowTint: p.shadowTint,
      isActor: true,
      rimStrength: 0.42,
      emissive,
      emissiveIntensity,
    });
    disposables.push(m);
    return m;
  };

  const matBark = makeMat(def.colors.bark);
  const matThrone = makeMat(def.colors.throne);
  const matCrown = makeMat(def.colors.crown);
  const matEye = makeMat(def.colors.eyeGlow, def.colors.eyeGlow, 0.85);
  const matAccent = makeMat(def.colors.accent, def.colors.accent, 0.35);

  const allActorMats = [matBark, matThrone, matCrown, matEye, matAccent];
  let floatingCrown: THREE.Mesh | null = null;
  const orbiterMeshes: THREE.Group[] = [];

  if (sim.defId === 'ossuary_king') {
    // Bone Regent: 4x chunky skeleton-king with floating crown, ribcage & bone scepter
    const daisGeo = makeFlatShaded(new THREE.CylinderGeometry(1.5, 1.85, 0.72, 6));
    const ribTorsoGeo = makeFlatShaded(new THREE.BoxGeometry(1.85, 1.95, 1.15));
    const skullGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.95, 0));
    const jawGeo = makeFlatShaded(new THREE.BoxGeometry(0.95, 0.42, 0.78));
    const crownRingGeo = makeFlatShaded(new THREE.CylinderGeometry(0.92, 0.72, 0.48, 6, 1, true));
    const armGeo = makeFlatShaded(new THREE.BoxGeometry(0.55, 1.65, 0.55));
    const scepterShaftGeo = makeFlatShaded(new THREE.CylinderGeometry(0.11, 0.14, 3.1, 6));
    const scepterOrbGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.42, 0));
    const eyeGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.2, 0));
    const orbSkullGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.38, 0));
    const orbFlameGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.22, 0));
    disposables.push(
      daisGeo,
      ribTorsoGeo,
      skullGeo,
      jawGeo,
      crownRingGeo,
      armGeo,
      scepterShaftGeo,
      scepterOrbGeo,
      eyeGeo,
      orbSkullGeo,
      orbFlameGeo
    );

    const dais = new THREE.Mesh(daisGeo, matThrone);
    dais.position.y = 0.36;
    dais.castShadow = true;
    attachCelOutline(dais, def.colors.throne, 3.2);

    const torso = new THREE.Mesh(ribTorsoGeo, matBark);
    torso.position.y = 1.68;
    torso.castShadow = true;
    attachCelOutline(torso, def.colors.bark, 3.2);

    const skull = new THREE.Mesh(skullGeo, matBark);
    skull.position.set(0, 3.15, 0.1);
    skull.castShadow = true;
    attachCelOutline(skull, def.colors.bark, 3.2);

    const jaw = new THREE.Mesh(jawGeo, matBark);
    jaw.position.set(0, 2.58, 0.34);
    attachCelOutline(jaw, def.colors.bark, 2.8);

    floatingCrown = new THREE.Mesh(crownRingGeo, matCrown);
    floatingCrown.position.set(0, 4.18, 0.1);
    attachCelOutline(floatingCrown, def.colors.crown, 2.6);

    const eyeL = new THREE.Mesh(eyeGeo, matEye);
    eyeL.position.set(-0.34, 3.2, 0.85);
    const eyeR = new THREE.Mesh(eyeGeo, matEye);
    eyeR.position.set(0.34, 3.2, 0.85);

    const armL = new THREE.Mesh(armGeo, matBark);
    armL.position.set(-1.35, 1.85, 0.25);
    armL.rotation.z = 0.22;
    attachCelOutline(armL, def.colors.bark, 2.8);

    const armR = new THREE.Mesh(armGeo, matBark);
    armR.position.set(1.35, 1.85, 0.25);
    armR.rotation.z = -0.22;
    attachCelOutline(armR, def.colors.bark, 2.8);

    const scepterShaft = new THREE.Mesh(scepterShaftGeo, matThrone);
    scepterShaft.position.set(1.55, 2.1, 0.65);
    scepterShaft.rotation.x = 0.18;
    attachCelOutline(scepterShaft, def.colors.throne, 2.6);

    const scepterOrb = new THREE.Mesh(scepterOrbGeo, matAccent);
    scepterOrb.position.set(1.55, 3.65, 0.92);
    attachCelOutline(scepterOrb, def.colors.accent, 2.4);

    actorPivot.add(
      dais,
      torso,
      skull,
      jaw,
      floatingCrown,
      eyeL,
      eyeR,
      armL,
      armR,
      scepterShaft,
      scepterOrb
    );

    for (let o = 0; o < 3; o++) {
      const og = new THREE.Group();
      const os = new THREE.Mesh(orbSkullGeo, matBark);
      attachCelOutline(os, def.colors.bark, 2.4);
      const of = new THREE.Mesh(orbFlameGeo, matEye);
      of.position.y = 0.42;
      og.add(os, of);
      og.visible = false;
      root.add(og);
      orbiterMeshes.push(og);
    }
  } else {
  // 1. Wide Root-Throne Base (4x enemy scale, chunky silhouette)
  const throneBaseGeo = makeFlatShaded(new THREE.CylinderGeometry(1.45, 1.85, 0.9, 8));
  const throneBackGeo = makeFlatShaded(new THREE.BoxGeometry(2.3, 3.2, 0.75));
  const trunkGeo = makeFlatShaded(new THREE.CylinderGeometry(0.95, 1.25, 2.2, 7));
  const headGeo = makeFlatShaded(new THREE.DodecahedronGeometry(1.05, 0));
  const hornGeo = makeFlatShaded(new THREE.ConeGeometry(0.32, 1.35, 5));
  const armGeo = makeFlatShaded(new THREE.BoxGeometry(0.65, 1.75, 0.65));
  const eyeGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.22, 0));
  const crownGemGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.42, 0));
  disposables.push(
    throneBaseGeo,
    throneBackGeo,
    trunkGeo,
    headGeo,
    hornGeo,
    armGeo,
    eyeGeo,
    crownGemGeo
  );

  const throneBase = new THREE.Mesh(throneBaseGeo, matThrone);
  throneBase.position.y = 0.45;
  throneBase.castShadow = true;
  attachCelOutline(throneBase, def.colors.throne, 3.5);

  const throneBack = new THREE.Mesh(throneBackGeo, matThrone);
  throneBack.position.set(0, 2.0, -0.85);
  throneBack.castShadow = true;
  attachCelOutline(throneBack, def.colors.throne, 3.5);

  const trunk = new THREE.Mesh(trunkGeo, matBark);
  trunk.position.set(0, 1.65, 0.1);
  trunk.castShadow = true;
  attachCelOutline(trunk, def.colors.bark, 3.5);

  const head = new THREE.Mesh(headGeo, matBark);
  head.position.set(0, 3.15, 0.25);
  head.castShadow = true;
  attachCelOutline(head, def.colors.bark, 3.5);

  const hornL = new THREE.Mesh(hornGeo, matCrown);
  hornL.position.set(-0.95, 3.95, 0.1);
  hornL.rotation.z = 0.48;
  attachCelOutline(hornL, def.colors.crown, 3.2);

  const hornR = new THREE.Mesh(hornGeo, matCrown);
  hornR.position.set(0.95, 3.95, 0.1);
  hornR.rotation.z = -0.48;
  attachCelOutline(hornR, def.colors.crown, 3.2);

  const crownGem = new THREE.Mesh(crownGemGeo, matAccent);
  crownGem.position.set(0, 4.35, 0.25);
  attachCelOutline(crownGem, def.colors.accent, 3.0);

  const eyeL = new THREE.Mesh(eyeGeo, matEye);
  eyeL.position.set(-0.36, 3.2, 1.12);
  const eyeR = new THREE.Mesh(eyeGeo, matEye);
  eyeR.position.set(0.36, 3.2, 1.12);

  const armL = new THREE.Mesh(armGeo, matBark);
  armL.position.set(-1.55, 2.0, 0.45);
  armL.rotation.z = 0.24;
  armL.castShadow = true;
  attachCelOutline(armL, def.colors.bark, 3.5);

  const armR = new THREE.Mesh(armGeo, matBark);
  armR.position.set(1.55, 2.0, 0.45);
  armR.rotation.z = -0.24;
  armR.castShadow = true;
  attachCelOutline(armR, def.colors.bark, 3.5);

  actorPivot.add(
    throneBase,
    throneBack,
    trunk,
    head,
    hornL,
    hornR,
    crownGem,
    eyeL,
    eyeR,
    armL,
    armR
  );
  }

  // 2. Pooled Ground Telegraph Zones (up to 4 simultaneous circles + 1 line/cone)
  const circleTeleGeo = new THREE.RingGeometry(0.18, 1.0, 28);
  circleTeleGeo.rotateX(-Math.PI / 2);
  const lineTeleGeo = new THREE.PlaneGeometry(1, 1);
  lineTeleGeo.rotateX(-Math.PI / 2);
  disposables.push(circleTeleGeo, lineTeleGeo);

  const teleCircles: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff2e7e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    disposables.push(mat);
    const m = new THREE.Mesh(circleTeleGeo, mat);
    m.position.y = 0.06;
    m.visible = false;
    root.add(m);
    teleCircles.push({ mesh: m, mat });
  }

  const lineTeleMat = new THREE.MeshBasicMaterial({
    color: 0xff2e7e,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  disposables.push(lineTeleMat);
  const lineTeleMesh = new THREE.Mesh(lineTeleGeo, lineTeleMat);
  lineTeleMesh.position.y = 0.06;
  lineTeleMesh.visible = false;
  root.add(lineTeleMesh);

  let flashHold = 0;

  return {
    root,
    update(simState, alpha, realDt, elapsedReal, showTelegraphsAlways) {
      const rx = lerp(simState.prevX, simState.x, alpha);
      const rz = lerp(simState.prevZ, simState.z, alpha);
      root.position.set(rx, 0, rz);

      if (simState.state === 'dead') {
        root.visible = false;
        return;
      }
      root.visible = true;

      actorPivot.rotation.y = Math.PI / 2 - simState.facingAngle;

      // Animations by boss state
      if (simState.state === 'dying') {
        const shrink = Math.max(0.08, simState.stateTimer / 1.4);
        actorPivot.scale.set(1.15 - shrink * 0.15, shrink, 1.15 - shrink * 0.15);
        actorPivot.rotation.z = (1 - shrink) * 0.45;
      } else if (simState.state === 'break') {
        actorPivot.scale.set(1.12, 0.82, 1.12);
        actorPivot.rotation.x = 0.22;
      } else if (simState.state === 'phase_roar' || simState.state === 'intro') {
        const pulse = 1 + Math.sin(elapsedReal * 18) * 0.06;
        actorPivot.scale.set(pulse, 1.08, pulse);
        actorPivot.rotation.x = -0.1;
      } else {
        const bob = Math.sin(elapsedReal * 2.6) * 0.05;
        actorPivot.position.y = bob;
        actorPivot.scale.set(1, 1, 1);
        actorPivot.rotation.x = 0;
        actorPivot.rotation.z = 0;
      }

      // Hit flash
      if (simState.hitFlashTimer > 0) flashHold = 0.1;
      else flashHold = Math.max(0, flashHold - realDt);

      if (floatingCrown) {
        floatingCrown.position.y = 4.18 + Math.sin(elapsedReal * 3.4) * 0.14;
        floatingCrown.rotation.y = elapsedReal * 0.85;
      }
      for (let o = 0; o < orbiterMeshes.length; o++) {
        const og = orbiterMeshes[o];
        const orb = simState.orbiters[o];
        if (!orb || orb.hp <= 0) {
          og.visible = false;
          continue;
        }
        og.visible = true;
        og.position.set(orb.x - rx, 1.35 + Math.sin(elapsedReal * 4 + o * 2) * 0.18, orb.z - rz);
        og.rotation.y = -orb.angle;
      }

      const flashEmissive = flashHold > 0 ? 0xffffff : 0x000000;
      for (const m of allActorMats) {
        if (m === matEye || m === matAccent) continue;
        m.emissive.setHex(flashEmissive);
        m.emissiveIntensity = flashHold > 0 ? 0.7 : 0;
      }

      // Telegraphs are rendered via unified instanced TelegraphPass (max 3 draw calls total)
      for (const tc of teleCircles) tc.mesh.visible = false;
      lineTeleMesh.visible = false;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
