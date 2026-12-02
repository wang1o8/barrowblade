import * as THREE from 'three';
import { damp, lerp } from '../core/math';
import type { BiomeDefinition } from '../data/biomes';
import type { DummySimState } from '../game/simulation';
import { attachCelOutline } from '../systems/render/outline';
import {
  createToonMaterial,
  getContactShadowTexture,
  makeFlatShaded,
} from '../systems/render/toonMaterial';

export interface DummyVisualRig {
  id: string;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  weaponArmPivot: THREE.Group | null;
  telegraphRing: THREE.Mesh | null;
  telegraphFill: THREE.Mesh | null;
  hurtboxRing: THREE.Mesh;
  staggerStars: THREE.Group;
  update: (
    sim: DummySimState,
    alpha: number,
    realDt: number,
    elapsedReal: number,
    showHurtbox: boolean,
    showTelegraph: boolean,
    parryWindowMs: number
  ) => void;
  dispose: () => void;
}

export function createDummyVisualRig(
  sim: DummySimState,
  biome: BiomeDefinition
): DummyVisualRig {
  const shadowTint = biome.palette.shadowTint;
  const disposables: { dispose: () => void }[] = [];
  const flashableMaterials: THREE.MeshToonMaterial[] = [];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const makeMat = (color: string | number, rim = 0.28) => {
    const m = createToonMaterial({
      color,
      shadowTint,
      isActor: true,
      rimStrength: rim,
    });
    disposables.push(m);
    flashableMaterials.push(m);
    return m;
  };

  const matBody = makeMat(sim.bodyColor, 0.32);
  const matTrim = makeMat(sim.trimColor, 0.25);
  const matPost = makeMat('#5A4332', 0.15);
  const matInk = new THREE.MeshBasicMaterial({ color: '#221916' });
  const matShadowDisc = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  disposables.push(matInk, matShadowDisc);

  const shadowGeo = new THREE.CircleGeometry(sim.radius * 1.25, 20);
  disposables.push(shadowGeo);
  const shadow = new THREE.Mesh(shadowGeo, matShadowDisc);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  let weaponArmPivot: THREE.Group | null = null;

  // Distinct silhouettes per dummy weight class / role (per ART_BIBLE.md)
  if (sim.id === 'dummy_light') {
    // Straw Wisp: slender stake, flared straw skirt, round sack head, conical straw hat
    const stakeGeo = makeFlatShaded(new THREE.CylinderGeometry(0.11, 0.14, 0.6, 6));
    const skirtGeo = makeFlatShaded(new THREE.ConeGeometry(0.46, 0.85, 7));
    const armsGeo = makeFlatShaded(new THREE.BoxGeometry(1.15, 0.14, 0.14));
    const headGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.34, 0));
    const hatGeo = makeFlatShaded(new THREE.ConeGeometry(0.5, 0.34, 7));
    disposables.push(stakeGeo, skirtGeo, armsGeo, headGeo, hatGeo);

    const stake = new THREE.Mesh(stakeGeo, matPost);
    stake.position.y = 0.3;
    stake.castShadow = true;
    attachCelOutline(stake, '#5A4332', 1.9);

    const skirt = new THREE.Mesh(skirtGeo, matBody);
    skirt.position.y = 0.72;
    skirt.castShadow = true;
    attachCelOutline(skirt, sim.bodyColor, 2.0);

    const arms = new THREE.Mesh(armsGeo, matTrim);
    arms.position.y = 0.96;
    attachCelOutline(arms, sim.trimColor, 1.8);

    const head = new THREE.Mesh(headGeo, matBody);
    head.position.y = 1.32;
    head.castShadow = true;
    attachCelOutline(head, sim.bodyColor, 2.0);

    const hat = new THREE.Mesh(hatGeo, matTrim);
    hat.position.y = 1.66;
    attachCelOutline(hat, sim.trimColor, 1.9);

    bodyPivot.add(stake, skirt, arms, head, hat);
  } else if (sim.id === 'dummy_heavy') {
    // Basalt Hulk: wide squat boulder torso, thick stone legs, heavy slab shoulders
    const footGeo = makeFlatShaded(new THREE.BoxGeometry(0.36, 0.32, 0.42));
    const torsoGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.68, 0));
    const shoulderGeo = makeFlatShaded(new THREE.BoxGeometry(0.44, 0.48, 0.56));
    const headGeo = makeFlatShaded(new THREE.BoxGeometry(0.62, 0.48, 0.58));
    disposables.push(footGeo, torsoGeo, shoulderGeo, headGeo);

    const lFoot = new THREE.Mesh(footGeo, matTrim);
    lFoot.position.set(-0.32, 0.16, 0);
    attachCelOutline(lFoot, sim.trimColor, 2.2);
    const rFoot = new THREE.Mesh(footGeo, matTrim);
    rFoot.position.set(0.32, 0.16, 0);
    attachCelOutline(rFoot, sim.trimColor, 2.2);

    const torso = new THREE.Mesh(torsoGeo, matBody);
    torso.position.y = 0.85;
    torso.scale.set(1.12, 0.95, 0.96);
    torso.castShadow = true;
    attachCelOutline(torso, sim.bodyColor, 2.5);

    const lShoulder = new THREE.Mesh(shoulderGeo, matTrim);
    lShoulder.position.set(-0.74, 1.05, 0);
    attachCelOutline(lShoulder, sim.trimColor, 2.2);
    const rShoulder = new THREE.Mesh(shoulderGeo, matTrim);
    rShoulder.position.set(0.74, 1.05, 0);
    attachCelOutline(rShoulder, sim.trimColor, 2.2);

    const head = new THREE.Mesh(headGeo, matBody);
    head.position.set(0, 1.48, 0.06);
    head.castShadow = true;
    attachCelOutline(head, sim.bodyColor, 2.4);

    bodyPivot.add(lFoot, rFoot, torso, lShoulder, rShoulder, head);
  } else if (sim.id === 'dummy_armored') {
    // Iron Bastion: banded steel tower-shield dummy with crested helm
    const baseGeo = makeFlatShaded(new THREE.CylinderGeometry(0.48, 0.56, 0.35, 8));
    const bodyGeo = makeFlatShaded(new THREE.CylinderGeometry(0.46, 0.48, 0.88, 8));
    const shieldGeo = makeFlatShaded(new THREE.BoxGeometry(0.92, 1.12, 0.18));
    const helmGeo = makeFlatShaded(new THREE.CylinderGeometry(0.36, 0.4, 0.46, 8));
    const crestGeo = makeFlatShaded(new THREE.BoxGeometry(0.14, 0.28, 0.52));
    disposables.push(baseGeo, bodyGeo, shieldGeo, helmGeo, crestGeo);

    const base = new THREE.Mesh(baseGeo, matPost);
    base.position.y = 0.175;
    attachCelOutline(base, '#5A4332', 2.0);

    const body = new THREE.Mesh(bodyGeo, matBody);
    body.position.y = 0.78;
    body.castShadow = true;
    attachCelOutline(body, sim.bodyColor, 2.2);

    const shield = new THREE.Mesh(shieldGeo, matTrim);
    shield.position.set(0, 0.82, 0.48);
    shield.castShadow = true;
    attachCelOutline(shield, sim.trimColor, 2.4);

    const helm = new THREE.Mesh(helmGeo, matBody);
    helm.position.y = 1.44;
    attachCelOutline(helm, sim.bodyColor, 2.2);

    const crest = new THREE.Mesh(crestGeo, matTrim);
    crest.position.set(0, 1.74, -0.02);
    attachCelOutline(crest, sim.trimColor, 2.0);

    bodyPivot.add(base, body, shield, helm, crest);
  } else if (sim.attacksWithTelegraph) {
    // Horned Sparrer: crimson-bronze automaton with curved horns, glowing amber eyes & swinging club arm
    const baseGeo = makeFlatShaded(new THREE.CylinderGeometry(0.42, 0.52, 0.34, 8));
    const torsoGeo = makeFlatShaded(new THREE.CylinderGeometry(0.44, 0.38, 0.72, 8));
    const headGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.38, 0));
    const hornGeo = makeFlatShaded(new THREE.ConeGeometry(0.11, 0.42, 5));
    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.09, 0.09, 0.08));
    const clubArmGeo = makeFlatShaded(new THREE.BoxGeometry(0.22, 0.22, 0.88));
    const clubHeadGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.26, 0));
    disposables.push(baseGeo, torsoGeo, headGeo, hornGeo, eyeGeo, clubArmGeo, clubHeadGeo);

    const base = new THREE.Mesh(baseGeo, matPost);
    base.position.y = 0.17;
    attachCelOutline(base, '#5A4332', 2.0);

    const torso = new THREE.Mesh(torsoGeo, matBody);
    torso.position.y = 0.7;
    torso.castShadow = true;
    attachCelOutline(torso, sim.bodyColor, 2.3);

    const head = new THREE.Mesh(headGeo, matBody);
    head.position.set(0, 1.32, 0.02);
    head.castShadow = true;
    attachCelOutline(head, sim.bodyColor, 2.3);

    const lHorn = new THREE.Mesh(hornGeo, matTrim);
    lHorn.position.set(-0.34, 1.62, 0);
    lHorn.rotation.z = 0.52;
    attachCelOutline(lHorn, sim.trimColor, 2.0);

    const rHorn = new THREE.Mesh(hornGeo, matTrim);
    rHorn.position.set(0.34, 1.62, 0);
    rHorn.rotation.z = -0.52;
    attachCelOutline(rHorn, sim.trimColor, 2.0);

    const matEyeGlow = new THREE.MeshBasicMaterial({ color: '#FFE066' });
    disposables.push(matEyeGlow);
    const lEye = new THREE.Mesh(eyeGeo, matEyeGlow);
    lEye.position.set(-0.14, 1.34, 0.36);
    const rEye = new THREE.Mesh(eyeGeo, matEyeGlow);
    rEye.position.set(0.14, 1.34, 0.36);

    weaponArmPivot = new THREE.Group();
    weaponArmPivot.position.set(0.56, 0.88, 0.06);
    const arm = new THREE.Mesh(clubArmGeo, matTrim);
    arm.position.set(0, 0, 0.42);
    attachCelOutline(arm, sim.trimColor, 2.0);
    const clubHead = new THREE.Mesh(clubHeadGeo, matBody);
    clubHead.position.set(0, 0.04, 0.92);
    clubHead.castShadow = true;
    attachCelOutline(clubHead, sim.bodyColor, 2.2);
    weaponArmPivot.add(arm, clubHead);

    bodyPivot.add(base, torso, head, lHorn, rHorn, lEye, rEye, weaponArmPivot);
  } else {
    // Oak Squire (Medium): classic wooden knight post with bucket helm + cross-arm
    const baseGeo = makeFlatShaded(new THREE.CylinderGeometry(0.38, 0.46, 0.32, 8));
    const trunkGeo = makeFlatShaded(new THREE.CylinderGeometry(0.34, 0.38, 0.82, 8));
    const crossGeo = makeFlatShaded(new THREE.BoxGeometry(1.18, 0.22, 0.22));
    const helmGeo = makeFlatShaded(new THREE.CylinderGeometry(0.34, 0.36, 0.48, 8));
    const visorGeo = makeFlatShaded(new THREE.BoxGeometry(0.4, 0.09, 0.08));
    disposables.push(baseGeo, trunkGeo, crossGeo, helmGeo, visorGeo);

    const base = new THREE.Mesh(baseGeo, matPost);
    base.position.y = 0.16;
    attachCelOutline(base, '#5A4332', 2.0);

    const trunk = new THREE.Mesh(trunkGeo, matBody);
    trunk.position.y = 0.72;
    trunk.castShadow = true;
    attachCelOutline(trunk, sim.bodyColor, 2.1);

    const cross = new THREE.Mesh(crossGeo, matTrim);
    cross.position.y = 0.94;
    attachCelOutline(cross, sim.trimColor, 2.0);

    const helm = new THREE.Mesh(helmGeo, matTrim);
    helm.position.y = 1.38;
    helm.castShadow = true;
    attachCelOutline(helm, sim.trimColor, 2.1);

    const visor = new THREE.Mesh(visorGeo, matInk);
    visor.position.set(0, 1.38, 0.34);

    bodyPivot.add(base, trunk, cross, helm, visor);
  }

  // Telegraph ring + expanding fill disc for Sparring Dummy
  let telegraphRing: THREE.Mesh | null = null;
  let telegraphFill: THREE.Mesh | null = null;
  let telegraphRingMat: THREE.MeshBasicMaterial | null = null;
  let telegraphFillMat: THREE.MeshBasicMaterial | null = null;

  if (sim.attacksWithTelegraph) {
    const rOuter = sim.attackRange;
    const ringGeo = new THREE.RingGeometry(rOuter - 0.14, rOuter, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const fillGeo = new THREE.CircleGeometry(rOuter, 32);
    fillGeo.rotateX(-Math.PI / 2);
    telegraphRingMat = new THREE.MeshBasicMaterial({
      color: 0xff5a45,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    telegraphFillMat = new THREE.MeshBasicMaterial({
      color: 0xff7b4a,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    disposables.push(ringGeo, fillGeo, telegraphRingMat, telegraphFillMat);

    telegraphRing = new THREE.Mesh(ringGeo, telegraphRingMat);
    telegraphRing.position.y = 0.04;
    telegraphRing.visible = false;
    telegraphRing.raycast = () => {};

    telegraphFill = new THREE.Mesh(fillGeo, telegraphFillMat);
    telegraphFill.position.y = 0.035;
    telegraphFill.visible = false;
    telegraphFill.raycast = () => {};

    root.add(telegraphFill, telegraphRing);
  }

  // Debug hurtbox ring (F3 toggle)
  const hurtGeo = new THREE.RingGeometry(sim.radius - 0.05, sim.radius + 0.04, 24);
  hurtGeo.rotateX(-Math.PI / 2);
  const hurtMat = new THREE.MeshBasicMaterial({
    color: 0xff9a3c,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  disposables.push(hurtGeo, hurtMat);
  const hurtboxRing = new THREE.Mesh(hurtGeo, hurtMat);
  hurtboxRing.position.y = 0.05;
  hurtboxRing.visible = false;
  root.add(hurtboxRing);

  // Orbiting dizzy stars when parried (stagger state)
  const staggerStars = new THREE.Group();
  staggerStars.position.y = 2.05;
  staggerStars.visible = false;
  const starGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.11, 0));
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffd43b });
  disposables.push(starGeo, starMat);
  for (let i = 0; i < 3; i++) {
    const star = new THREE.Mesh(starGeo, starMat);
    const a = (i / 3) * Math.PI * 2;
    star.position.set(Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48);
    staggerStars.add(star);
  }
  root.add(staggerStars);

  let squashX = 1;
  let squashY = 1;
  let squashZ = 1;
  let wobbleTilt = 0;

  return {
    id: sim.id,
    root,
    bodyPivot,
    weaponArmPivot,
    telegraphRing,
    telegraphFill,
    hurtboxRing,
    staggerStars,
    update(
      s: DummySimState,
      alpha: number,
      realDt: number,
      elapsedReal: number,
      showHurtbox: boolean,
      showTelegraph: boolean,
      parryWindowMs: number
    ) {
      const rx = lerp(s.prevX, s.x, alpha);
      const rz = lerp(s.prevZ, s.z, alpha);
      root.position.set(rx, 0, rz);

      hurtboxRing.visible = showHurtbox && s.aiState !== 'ko';

      // Hit flash overrides emissive cleanly even while hitstop freezes motion
      const isFlashing = s.hitFlashTimer > 0;
      for (let i = 0; i < flashableMaterials.length; i++) {
        const m = flashableMaterials[i];
        if (isFlashing) {
          m.emissive.setHex(0xffffff);
          m.emissiveIntensity = 0.92;
        } else {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      }

      // Hitstop freezes dummy pose & AI animation completely
      if (s.hitstopTimer > 0) {
        return;
      }

      if (s.aiState === 'ko') {
        bodyPivot.rotation.x = damp(bodyPivot.rotation.x, Math.PI * 0.48, 16, realDt);
        bodyPivot.scale.setScalar(Math.max(0.2, Math.min(1, s.aiTimer * 2.5)));
        if (telegraphRing) telegraphRing.visible = false;
        if (telegraphFill) telegraphFill.visible = false;
        staggerStars.visible = false;
        return;
      }

      const yaw = Math.PI / 2 - s.facingAngle;
      bodyPivot.rotation.y = yaw;

      // Squash & stretch on impact
      const pulse = s.squashPulse;
      const targetSx = 1 + pulse * 0.32;
      const targetSy = 1 - pulse * 0.26;
      const targetSz = 1 + pulse * 0.24;
      squashX = damp(squashX, targetSx, 20, realDt);
      squashY = damp(squashY, targetSy, 20, realDt);
      squashZ = damp(squashZ, targetSz, 20, realDt);
      bodyPivot.scale.set(squashX, squashY, squashZ);

      // Knockback tilt + stagger dizzy wobble
      const speed = Math.hypot(s.vx, s.vz);
      const targetTilt =
        s.aiState === 'stagger'
          ? Math.sin(elapsedReal * 18) * 0.22
          : Math.min(0.28, speed * 0.032);
      wobbleTilt = damp(wobbleTilt, targetTilt, 16, realDt);
      bodyPivot.rotation.x = wobbleTilt;

      staggerStars.visible = s.aiState === 'stagger';
      if (staggerStars.visible) {
        staggerStars.rotation.y = elapsedReal * 6.5;
      }

      // Sparring dummy windup arm + ground telegraph ring
      if (weaponArmPivot && telegraphRing && telegraphFill && telegraphRingMat && telegraphFillMat) {
        if (s.aiState === 'telegraph') {
          const p = 1 - Math.max(0, s.aiTimer / Math.max(0.01, s.telegraphDuration));
          // Raise & cock club arm backward during windup
          weaponArmPivot.rotation.set(-0.65 - p * 1.45, -0.35 * p, 0);
          bodyPivot.scale.set(1 + p * 0.12, 1 - p * 0.14, 1 + p * 0.12);

          const parryWindowSec = parryWindowMs / 1000;
          const inParryBeat = s.aiTimer <= parryWindowSec;

          telegraphRing.visible = true;
          telegraphFill.visible = true;
          telegraphFill.scale.setScalar(Math.max(0.1, p));
          telegraphRingMat.color.setHex(inParryBeat ? 0x56ff8c : 0xff5a45);
          telegraphFillMat.color.setHex(inParryBeat ? 0x56ff8c : 0xff7b4a);
          telegraphFillMat.opacity = inParryBeat ? 0.36 : 0.18 + p * 0.14;
        } else if (s.aiState === 'attack') {
          weaponArmPivot.rotation.set(0.95, 0.4, 0);
          telegraphRing.visible = showTelegraph;
          telegraphFill.visible = false;
        } else {
          weaponArmPivot.rotation.x = damp(weaponArmPivot.rotation.x, 0.1, 12, realDt);
          weaponArmPivot.rotation.y = damp(weaponArmPivot.rotation.y, 0, 12, realDt);
          telegraphRing.visible = showTelegraph;
          telegraphFill.visible = false;
          if (showTelegraph) {
            telegraphRingMat.color.setHex(0xff944d);
          }
        }
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
