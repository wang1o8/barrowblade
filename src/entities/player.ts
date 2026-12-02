import * as THREE from 'three';
import { damp, lerp } from '../core/math';
import { PLAYER_TEAM_ACCENT, type BiomeDefinition } from '../data/biomes';
import { CHARACTERS, DEFAULT_CHARACTER_ID } from '../data/characters';
import { RACK_WEAPON_IDS, WEAPONS } from '../data/weapons';
import type { PlayerSimState } from '../game/simulation';
import { attachCelOutline } from '../systems/render/outline';
import {
  createToonMaterial,
  getContactShadowTexture,
  makeFlatShaded,
} from '../systems/render/toonMaterial';
import { buildProceduralWeaponMesh } from '../systems/render/weaponMeshes';

export interface PlayerVisualRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  weaponSocket: THREE.Group;
  getHandWorldPos: (hand: 'left' | 'right', out: THREE.Vector3) => THREE.Vector3;
  getWeaponTipWorldPos: (
    offset: { x: number; y: number; z: number },
    out: THREE.Vector3
  ) => THREE.Vector3;
  update: (
    sim: PlayerSimState,
    alpha: number,
    realDt: number,
    elapsedReal: number,
    forceParryRingVisible: boolean,
    showHurtbox: boolean,
    showBackstepRay: boolean
  ) => void;
  updatePreview: (characterId: string, realDt: number, elapsedReal: number, x: number, z: number) => void;
  dispose: () => void;
}

export function createPlayerVisualRig(biome: BiomeDefinition): PlayerVisualRig {
  const shadowTint = biome.palette.shadowTint;
  const disposables: { dispose: () => void }[] = [];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const matTunic = createToonMaterial({
    color: PLAYER_TEAM_ACCENT.tunicPrimary,
    shadowTint,
    isActor: true,
    rimStrength: 0.42,
  });
  const matTunicDark = createToonMaterial({
    color: PLAYER_TEAM_ACCENT.tunicSecondary,
    shadowTint,
    isActor: true,
    rimStrength: 0.35,
  });
  const matScarf = createToonMaterial({
    color: PLAYER_TEAM_ACCENT.scarfCream,
    shadowTint,
    isActor: true,
    rimStrength: 0.38,
  });
  const matSkin = createToonMaterial({
    color: PLAYER_TEAM_ACCENT.skinWarm,
    shadowTint,
    isActor: true,
    rimStrength: 0.25,
  });
  const matLeather = createToonMaterial({
    color: PLAYER_TEAM_ACCENT.leatherDark,
    shadowTint,
    isActor: true,
  });
  const matGold = createToonMaterial({
    color: PLAYER_TEAM_ACCENT.goldBuckle,
    shadowTint,
    isActor: true,
    rimStrength: 0.5,
  });
  const matArcane = createToonMaterial({
    color: '#4CE8FF',
    shadowTint,
    isActor: true,
    emissive: '#4CE8FF',
    emissiveIntensity: 0.5,
  });
  const matInk = new THREE.MeshBasicMaterial({ color: '#241B19' });
  const matShadowDisc = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });

  disposables.push(
    matTunic,
    matTunicDark,
    matScarf,
    matSkin,
    matLeather,
    matGold,
    matArcane,
    matInk,
    matShadowDisc
  );

  const shadowGeo = new THREE.CircleGeometry(0.68, 20);
  disposables.push(shadowGeo);
  const contactShadow = new THREE.Mesh(shadowGeo, matShadowDisc);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  // Parry window thin ring on ground around player
  const parryRingGeo = new THREE.RingGeometry(0.92, 1.04, 32);
  parryRingGeo.rotateX(-Math.PI / 2);
  const parryRingMat = new THREE.MeshBasicMaterial({
    color: 0x4ce8ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  disposables.push(parryRingGeo, parryRingMat);
  const parryRingMesh = new THREE.Mesh(parryRingGeo, parryRingMat);
  parryRingMesh.position.y = 0.05;
  parryRingMesh.visible = false;
  root.add(parryRingMesh);

  // Guard / Shield-Bash stance shield-arc + physical cobalt shield
  const guardArcGeo = new THREE.RingGeometry(0.65, 0.88, 16, 1, -Math.PI * 0.35, Math.PI * 0.7);
  const guardArcMat = new THREE.MeshBasicMaterial({
    color: 0x58a8f8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  });
  disposables.push(guardArcGeo, guardArcMat);
  const guardArcMesh = new THREE.Mesh(guardArcGeo, guardArcMat);
  guardArcMesh.rotation.x = -Math.PI / 2;
  guardArcMesh.position.set(0, 0.78, 0.42);
  guardArcMesh.visible = false;
  bodyPivot.add(guardArcMesh);

  const bashShieldGeo = makeFlatShaded(new THREE.BoxGeometry(0.76, 0.82, 0.16));
  disposables.push(bashShieldGeo);
  const bashShieldMesh = new THREE.Mesh(bashShieldGeo, matTunic);
  bashShieldMesh.position.set(0, 0.82, 0.56);
  attachCelOutline(bashShieldMesh, PLAYER_TEAM_ACCENT.tunicPrimary, 2.2);
  bashShieldMesh.visible = false;
  bodyPivot.add(bashShieldMesh);

  // F3 Debug Hurtbox ring
  const hurtGeo = new THREE.RingGeometry(0.48, 0.56, 24);
  hurtGeo.rotateX(-Math.PI / 2);
  const hurtMat = new THREE.MeshBasicMaterial({
    color: 0x56ff8c,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  disposables.push(hurtGeo, hurtMat);
  const hurtboxMesh = new THREE.Mesh(hurtGeo, hurtMat);
  hurtboxMesh.position.y = 0.045;
  hurtboxMesh.visible = false;
  root.add(hurtboxMesh);

  // F3 Debug Backstep Raycast line (attached to root.parent / scene-space via offset from root)
  const rayGeo = new THREE.BufferGeometry();
  const rayPositions = new Float32Array(6);
  rayGeo.setAttribute('position', new THREE.BufferAttribute(rayPositions, 3));
  const rayMat = new THREE.LineBasicMaterial({ color: 0x56ff8c });
  disposables.push(rayGeo, rayMat);
  const backstepRayLine = new THREE.Line(rayGeo, rayMat);
  backstepRayLine.visible = false;
  backstepRayLine.frustumCulled = false;
  root.add(backstepRayLine);

  // 1. Short stubby legs
  const legGeo = makeFlatShaded(new THREE.BoxGeometry(0.24, 0.32, 0.28));
  disposables.push(legGeo);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.18, 0.34, 0);
  const leftLeg = new THREE.Mesh(legGeo, matLeather);
  leftLeg.position.set(0, -0.17, 0.02);
  leftLeg.castShadow = true;
  attachCelOutline(leftLeg, PLAYER_TEAM_ACCENT.leatherDark, 2.0);
  leftLegPivot.add(leftLeg);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.18, 0.34, 0);
  const rightLeg = new THREE.Mesh(legGeo, matLeather);
  rightLeg.position.set(0, -0.17, 0.02);
  rightLeg.castShadow = true;
  attachCelOutline(rightLeg, PLAYER_TEAM_ACCENT.leatherDark, 2.0);
  rightLegPivot.add(rightLeg);

  bodyPivot.add(leftLegPivot, rightLegPivot);

  // 2. Chunky torso + character-specific back gear
  const torsoGeo = makeFlatShaded(new THREE.CylinderGeometry(0.36, 0.44, 0.62, 8));
  const beltGeo = makeFlatShaded(new THREE.CylinderGeometry(0.42, 0.44, 0.14, 8));
  const buckleGeo = makeFlatShaded(new THREE.BoxGeometry(0.2, 0.16, 0.1));
  const scarfGeo = makeFlatShaded(new THREE.CylinderGeometry(0.38, 0.44, 0.18, 8));
  const packGeo = makeFlatShaded(new THREE.BoxGeometry(0.5, 0.46, 0.28));
  const cloakGeo = makeFlatShaded(new THREE.ConeGeometry(0.48, 0.72, 6));
  disposables.push(torsoGeo, beltGeo, buckleGeo, scarfGeo, packGeo, cloakGeo);

  const torso = new THREE.Mesh(torsoGeo, matTunic);
  torso.position.y = 0.64;
  torso.castShadow = true;
  attachCelOutline(torso, PLAYER_TEAM_ACCENT.tunicPrimary, 2.1);

  const belt = new THREE.Mesh(beltGeo, matLeather);
  belt.position.y = 0.44;
  attachCelOutline(belt, PLAYER_TEAM_ACCENT.leatherDark, 1.8);

  const buckle = new THREE.Mesh(buckleGeo, matGold);
  buckle.position.set(0, 0.44, 0.41);
  attachCelOutline(buckle, PLAYER_TEAM_ACCENT.goldBuckle, 1.5);

  const scarf = new THREE.Mesh(scarfGeo, matScarf);
  scarf.position.y = 0.94;
  scarf.castShadow = true;
  attachCelOutline(scarf, PLAYER_TEAM_ACCENT.scarfCream, 2.0);

  const backpack = new THREE.Mesh(packGeo, matTunicDark);
  backpack.position.set(0, 0.68, -0.42);
  backpack.castShadow = true;
  attachCelOutline(backpack, PLAYER_TEAM_ACCENT.tunicSecondary, 2.0);

  const casterCloak = new THREE.Mesh(cloakGeo, matTunicDark);
  casterCloak.position.set(0, 0.56, -0.34);
  casterCloak.rotation.x = -0.35;
  casterCloak.castShadow = true;
  attachCelOutline(casterCloak, PLAYER_TEAM_ACCENT.tunicSecondary, 2.0);
  casterCloak.visible = false;

  bodyPivot.add(torso, belt, buckle, scarf, backpack, casterCloak);

  // 3. Big chunky head + Bram Hood vs Lyra Arcane Hat
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.02, 0);

  const skullGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.42, 0));
  const hoodGeo = makeFlatShaded(new THREE.CylinderGeometry(0.36, 0.46, 0.48, 8));
  const crestGeo = makeFlatShaded(new THREE.ConeGeometry(0.16, 0.36, 5));
  const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.08, 0.11, 0.06));
  const browGeo = makeFlatShaded(new THREE.BoxGeometry(0.14, 0.045, 0.06));

  // Lyra Arcane Hat parts
  const brimGeo = makeFlatShaded(new THREE.CylinderGeometry(0.62, 0.68, 0.08, 8));
  const coneGeo = makeFlatShaded(new THREE.ConeGeometry(0.38, 0.72, 7));
  const hatStarGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.12, 0));

  disposables.push(
    skullGeo,
    hoodGeo,
    crestGeo,
    eyeGeo,
    browGeo,
    brimGeo,
    coneGeo,
    hatStarGeo
  );

  const headSphere = new THREE.Mesh(skullGeo, matSkin);
  headSphere.position.set(0, 0.34, 0.04);
  headSphere.scale.set(1.06, 0.94, 0.96);
  headSphere.castShadow = true;
  attachCelOutline(headSphere, PLAYER_TEAM_ACCENT.skinWarm, 2.2);

  // Bram Headgear Group
  const bramGear = new THREE.Group();
  const hood = new THREE.Mesh(hoodGeo, matTunic);
  hood.position.set(0, 0.48, -0.05);
  hood.rotation.x = -0.14;
  hood.castShadow = true;
  attachCelOutline(hood, PLAYER_TEAM_ACCENT.tunicPrimary, 2.2);

  const hoodTip = new THREE.Mesh(crestGeo, matScarf);
  hoodTip.position.set(0, 0.78, -0.2);
  hoodTip.rotation.x = -0.75;
  attachCelOutline(hoodTip, PLAYER_TEAM_ACCENT.scarfCream, 1.8);
  bramGear.add(hood, hoodTip);

  // Lyra Headgear Group (distinct tall crooked wizard hat silhouette!)
  const lyraGear = new THREE.Group();
  const hatBrim = new THREE.Mesh(brimGeo, matTunicDark);
  hatBrim.position.set(0, 0.66, -0.02);
  hatBrim.rotation.x = -0.08;
  hatBrim.castShadow = true;
  attachCelOutline(hatBrim, PLAYER_TEAM_ACCENT.tunicSecondary, 2.2);

  const hatCone = new THREE.Mesh(coneGeo, matTunic);
  hatCone.position.set(0, 1.0, -0.08);
  hatCone.rotation.set(-0.22, 0, 0.14);
  hatCone.castShadow = true;
  attachCelOutline(hatCone, PLAYER_TEAM_ACCENT.tunicPrimary, 2.2);

  const hatStar = new THREE.Mesh(hatStarGeo, matArcane);
  hatStar.position.set(-0.08, 1.32, -0.18);
  attachCelOutline(hatStar, '#4CE8FF', 1.8);
  lyraGear.add(hatBrim, hatCone, hatStar);
  lyraGear.visible = false;

  const leftEye = new THREE.Mesh(eyeGeo, matInk);
  leftEye.position.set(-0.15, 0.31, 0.4);
  const rightEye = new THREE.Mesh(eyeGeo, matInk);
  rightEye.position.set(0.15, 0.31, 0.4);

  const leftBrow = new THREE.Mesh(browGeo, matInk);
  leftBrow.position.set(-0.15, 0.41, 0.41);
  leftBrow.rotation.z = -0.22;
  const rightBrow = new THREE.Mesh(browGeo, matInk);
  rightBrow.position.set(0.15, 0.41, 0.41);
  rightBrow.rotation.z = 0.22;

  headGroup.add(headSphere, bramGear, lyraGear, leftEye, rightEye, leftBrow, rightBrow);
  bodyPivot.add(headGroup);

  // 4. Thick arms + oversized gauntlets
  const armGeo = makeFlatShaded(new THREE.BoxGeometry(0.22, 0.26, 0.22));
  const fistGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.21, 0));
  disposables.push(armGeo, fistGeo);

  const createArm = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.52, 0.78, 0.04);

    const upper = new THREE.Mesh(armGeo, matTunicDark);
    upper.position.set(0, -0.12, 0.06);
    upper.castShadow = true;
    attachCelOutline(upper, PLAYER_TEAM_ACCENT.tunicSecondary, 1.9);

    const fist = new THREE.Mesh(fistGeo, matScarf);
    fist.position.set(0, -0.22, 0.24);
    fist.scale.set(1.05, 1.0, 1.15);
    fist.castShadow = true;
    attachCelOutline(fist, PLAYER_TEAM_ACCENT.scarfCream, 2.2);

    pivot.add(upper, fist);
    return pivot;
  };

  const leftArmPivot = createArm(-1);
  const rightArmPivot = createArm(1);
  bodyPivot.add(leftArmPivot, rightArmPivot);

  // 5. Hand-mounted Weapon Holder (pre-built meshes toggled by weaponId, zero allocs!)
  const weaponSocket = new THREE.Group();
  weaponSocket.position.set(0, -0.22, 0.28);
  weaponSocket.rotation.x = Math.PI * 0.35;
  rightArmPivot.add(weaponSocket);

  const weaponModels = new Map<string, THREE.Group>();
  for (const wid of RACK_WEAPON_IDS) {
    const asset = buildProceduralWeaponMesh(wid, shadowTint);
    asset.group.visible = false;
    weaponSocket.add(asset.group);
    weaponModels.set(wid, asset.group);
    disposables.push(asset);
  }

  let squashX = 1;
  let squashY = 1;
  let squashZ = 1;

  const applyCharacterAppearance = (characterId: string) => {
    const charDef = CHARACTERS[characterId] ?? CHARACTERS[DEFAULT_CHARACTER_ID];
    const isLyra = charDef.headGearStyle === 'arcane_hat';
    bramGear.visible = !isLyra;
    backpack.visible = !isLyra;
    lyraGear.visible = isLyra;
    casterCloak.visible = isLyra;
  };

  return {
    root,
    bodyPivot,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    weaponSocket,
    getHandWorldPos(hand: 'left' | 'right', out: THREE.Vector3) {
      root.updateMatrixWorld(true);
      const arm = hand === 'left' ? leftArmPivot : rightArmPivot;
      out.set(0, -0.25, 0.2);
      return arm.localToWorld(out);
    },
    getWeaponTipWorldPos(
      offset: { x: number; y: number; z: number },
      out: THREE.Vector3
    ) {
      root.updateMatrixWorld(true);
      out.set(offset.x, offset.y, offset.z);
      return weaponSocket.localToWorld(out);
    },
    update(
      sim: PlayerSimState,
      alpha: number,
      realDt: number,
      elapsedReal: number,
      forceParryRingVisible: boolean,
      showHurtbox: boolean,
      showBackstepRay: boolean
    ) {
      applyCharacterAppearance(sim.characterId);

      // Show only active equipped weapon in hand (bare_hands = fists only)
      for (const [wid, mesh] of weaponModels.entries()) {
        mesh.visible = wid === sim.weaponId;
      }

      const rx = lerp(sim.prevX, sim.x, alpha);
      const rz = lerp(sim.prevZ, sim.z, alpha);
      root.position.set(rx, 0, rz);

      hurtboxMesh.visible = showHurtbox;

      // Backstep raycast debug line
      if (showBackstepRay) {
        backstepRayLine.visible = true;
        const posAttr = rayGeo.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, sim.backstepRayStartX - rx, 0.14, sim.backstepRayStartZ - rz);
        posAttr.setXYZ(1, sim.backstepRayEndX - rx, 0.14, sim.backstepRayEndZ - rz);
        posAttr.needsUpdate = true;
        rayMat.color.setHex(sim.backstepRayBlocked ? 0xff6b4a : 0x56ff8c);
      } else {
        backstepRayLine.visible = false;
      }

      // Thin parry window ring on player
      const parryActive = sim.parryWindowTimer > 0;
      parryRingMesh.visible = forceParryRingVisible || parryActive;
      if (parryRingMesh.visible) {
        if (parryActive) {
          parryRingMat.color.setHex(0x56ff8c);
          parryRingMat.opacity = 0.95;
          parryRingMesh.scale.setScalar(1.08);
        } else {
          parryRingMat.color.setHex(0x4ce8ff);
          parryRingMat.opacity = 0.55;
          parryRingMesh.scale.setScalar(1.0);
        }
      }

      // Emissive cues: counter-damage buff glow, Spellflow, or i-frame shimmer
      if (sim.counterBuffTimer > 0) {
        matScarf.emissive.setHex(0x4ce8ff);
        matScarf.emissiveIntensity = 0.42;
      } else if (sim.spellflowTimer > 0) {
        matScarf.emissive.setHex(0x7af5ff);
        matScarf.emissiveIntensity = 0.24;
      } else if (sim.iFrameTimer > 0 || sim.dashIFrameRemaining > 0) {
        matScarf.emissive.setHex(0x9ed4ff);
        matScarf.emissiveIntensity = 0.3;
      } else {
        matScarf.emissive.setHex(0x000000);
        matScarf.emissiveIntensity = 0;
      }

      if (sim.hitstopTimer > 0) {
        return;
      }

      const targetYaw = Math.PI / 2 - sim.facingAngle;
      const speed = Math.hypot(sim.vx, sim.vz);
      const moveBlend = Math.min(1, speed / 4.5);
      const stridePhase = sim.walkDistance * 3.4;
      const legSwing = Math.sin(stridePhase) * 0.65 * moveBlend;
      const bobY = Math.abs(Math.sin(stridePhase)) * 0.1 * moveBlend;
      const idleBreath = Math.sin(elapsedReal * 3.2) * 0.025 * (1 - moveBlend);

      let targetSquashX = 1;
      let targetSquashY = 1;
      let targetSquashZ = 1;
      let bodyYawOffset = 0;
      let bodyPitch = 0.08 * moveBlend;
      let bodyJumpY = bobY;

      let lArmZ = 0;
      let rArmZ = 0;
      let lArmPosZ = 0.04;
      let rArmPosZ = 0.04;
      let lArmPosY = 0.78;
      let rArmPosY = 0.78;
      let lArmPitch = -legSwing * 0.5;
      let rArmPitch = legSwing * 0.5;
      let rArmYaw = 0;
      let weaponPitch = Math.PI * 0.35;

      const isBram = sim.characterId === 'cobalt_warden';
      guardArcMesh.visible = sim.state === 'guard' || sim.parryWindowTimer > 0;
      bashShieldMesh.visible =
        isBram && (sim.state === 'dash' || sim.state === 'guard' || sim.parryWindowTimer > 0);

      if (sim.swapTimer > 0) {
        const sp = 1 - sim.swapTimer / 0.12;
        rArmPitch = -0.9 * Math.sin(sp * Math.PI);
        rArmYaw = sp * Math.PI * 1.4;
        targetSquashY = 0.94;
      } else if (sim.skillAnimTimer > 0) {
        if (sim.skillAnimKind === 'q') {
          lArmPitch = -2.1;
          rArmPitch = -2.1;
          bodyJumpY = 0.28 * Math.sin((sim.skillAnimTimer / 0.28) * Math.PI);
          targetSquashY = 1.15;
        } else {
          lArmZ = -1.1;
          rArmZ = 1.1;
          targetSquashX = 1.16;
          targetSquashY = 0.9;
        }
      } else if (sim.state === 'dash') {
        const isPhase = sim.characterId === 'astral_weaver';
        bodyPitch = sim.dashDirMode === 'BACKSTEP' ? -0.25 : 0.42;
        bodyJumpY = isPhase ? 0.26 : 0.18;
        targetSquashX = isPhase ? 0.72 : 0.84;
        targetSquashY = isPhase ? 1.12 : 0.88;
        targetSquashZ = isPhase ? 1.32 : 1.24;
        lArmPitch = 0.9;
        rArmPitch = 0.9;
      } else if (sim.state === 'guard' || sim.parryWindowTimer > 0) {
        bodyPitch = 0.14;
        targetSquashX = 1.12;
        targetSquashY = 0.88;
        lArmPosZ = 0.34;
        rArmPosZ = 0.34;
        lArmPosY = 0.92;
        rArmPosY = 0.92;
        lArmPitch = -1.2;
        rArmPitch = -1.2;
        lArmZ = -0.35;
        rArmZ = 0.35;
      } else if (sim.attackPhase !== 'none') {
        const progress =
          sim.phaseDuration > 0 ? 1 - Math.max(0, sim.phaseTimer / sim.phaseDuration) : 1;
        const arch = WEAPONS[sim.weaponId]?.archetype ?? 'brawler_combo';

        if (arch === 'sword_slash') {
          const swingDir = sim.comboStep === 1 ? -1 : 1;
          if (sim.attackPhase === 'windup') {
            bodyYawOffset = -0.55 * swingDir * progress;
            rArmPitch = -1.2;
            rArmYaw = -0.9 * swingDir * progress;
            targetSquashX = 1.08;
          } else if (sim.attackPhase === 'strike') {
            bodyYawOffset = 0.65 * swingDir * progress;
            rArmPitch = -1.45;
            rArmYaw = lerp(-0.9 * swingDir, 1.15 * swingDir, progress);
            rArmPosZ = 0.45;
            targetSquashZ = 1.16;
          } else {
            bodyYawOffset = 0.45 * swingDir * (1 - progress);
            rArmPitch = lerp(-1.45, 0, progress);
            rArmYaw = 0.8 * swingDir * (1 - progress);
          }
        } else if (arch === 'spear_thrust') {
          weaponPitch = Math.PI * 0.5;
          if (sim.attackPhase === 'windup') {
            bodyYawOffset = -0.35 * progress;
            rArmPosZ = -0.34 * progress;
            rArmPitch = -1.35;
            targetSquashZ = 0.9;
          } else if (sim.attackPhase === 'strike') {
            bodyYawOffset = 0.25;
            rArmPosZ = 0.78;
            rArmPitch = -1.52;
            targetSquashZ = 1.24;
          } else {
            rArmPosZ = 0.78 * (1 - progress);
            rArmPitch = lerp(-1.52, -0.3, progress);
          }
        } else if (arch === 'hammer_slam') {
          if (sim.attackPhase === 'windup') {
            bodyPitch = -0.22 * progress;
            rArmPitch = -2.65 * progress;
            lArmPitch = -2.2 * progress;
            targetSquashY = 1.18;
          } else if (sim.attackPhase === 'strike') {
            bodyPitch = 0.38;
            rArmPitch = -0.35;
            lArmPitch = -0.35;
            rArmPosZ = 0.48;
            bodyJumpY = 0.14 * (1 - progress);
            targetSquashX = 1.28;
            targetSquashY = 0.76;
          } else {
            bodyPitch = 0.22 * (1 - progress);
            rArmPitch = lerp(-0.35, 0, progress);
            targetSquashX = lerp(1.15, 1.0, progress);
            targetSquashY = lerp(0.86, 1.0, progress);
          }
        } else if (arch === 'pistol_shot') {
          weaponPitch = Math.PI * 0.25;
          rArmPitch = -1.42;
          if (sim.attackPhase === 'strike' || sim.attackPhase === 'follow_through') {
            rArmPitch = -1.9 + 0.45 * progress;
            bodyPitch = -0.14 * (1 - progress);
            rArmPosZ = -0.12 * (1 - progress);
          }
        } else if (arch === 'staff_bolt') {
          if (sim.attackPhase === 'windup') {
            rArmPitch = -1.9 * progress;
            lArmPitch = -0.9 * progress;
            bodyJumpY = 0.08 * progress;
          } else if (sim.attackPhase === 'strike') {
            rArmPitch = -1.35;
            rArmPosZ = 0.48;
            targetSquashZ = 1.12;
          } else {
            rArmPitch = lerp(-1.35, 0, progress);
            rArmPosZ = 0.48 * (1 - progress);
          }
        } else {
          // Bare hands 3-hit brawler combo
          if (sim.comboStep === 0) {
            if (sim.attackPhase === 'windup') {
              bodyYawOffset = -0.45 * progress;
              rArmPosZ = -0.22 * progress;
              rArmPitch = 0.35 * progress;
              targetSquashX = 1.08;
              targetSquashY = 0.92;
            } else if (sim.attackPhase === 'strike') {
              bodyYawOffset = 0.5 * progress;
              rArmPosZ = 0.68;
              rArmPitch = -1.35;
              targetSquashZ = 1.16;
              targetSquashY = 0.94;
            } else {
              bodyYawOffset = 0.35 * (1 - progress);
              rArmPosZ = 0.68 * (1 - progress);
              rArmPitch = -1.1 * (1 - progress);
            }
          } else if (sim.comboStep === 1) {
            if (sim.attackPhase === 'windup') {
              bodyYawOffset = 0.55 * progress;
              lArmPosZ = -0.25 * progress;
              lArmZ = -0.45 * progress;
              targetSquashX = 1.1;
              targetSquashY = 0.9;
            } else if (sim.attackPhase === 'strike') {
              bodyYawOffset = -0.6 * progress;
              lArmPosZ = 0.72;
              lArmPitch = -1.25;
              lArmZ = 0.35;
              targetSquashX = 0.92;
              targetSquashZ = 1.18;
            } else {
              bodyYawOffset = -0.45 * (1 - progress);
              lArmPosZ = 0.72 * (1 - progress);
              lArmPitch = -1.0 * (1 - progress);
            }
          } else {
            if (sim.attackPhase === 'windup') {
              bodyPitch = 0.34 * progress;
              bodyJumpY = -0.07 * progress;
              lArmPosY = 0.6;
              rArmPosY = 0.6;
              lArmPosZ = -0.2;
              rArmPosZ = -0.2;
              targetSquashX = 1.18;
              targetSquashY = 0.8;
              targetSquashZ = 1.14;
            } else if (sim.attackPhase === 'strike') {
              bodyPitch = -0.24;
              bodyJumpY = 0.32 * Math.sin(progress * Math.PI);
              lArmPosY = 1.16;
              rArmPosY = 1.16;
              lArmPosZ = 0.58;
              rArmPosZ = 0.58;
              lArmPitch = -2.25;
              rArmPitch = -2.25;
              targetSquashX = 0.84;
              targetSquashY = 1.26;
              targetSquashZ = 0.9;
            } else {
              bodyJumpY = 0.14 * (1 - progress);
              lArmPosY = lerp(1.14, 0.78, progress);
              rArmPosY = lerp(1.14, 0.78, progress);
              lArmPitch = lerp(-1.9, 0, progress);
              rArmPitch = lerp(-1.9, 0, progress);
            }
          }
        }
      }

      squashX = damp(squashX, targetSquashX, 18, realDt);
      squashY = damp(squashY, targetSquashY + idleBreath, 18, realDt);
      squashZ = damp(squashZ, targetSquashZ, 18, realDt);

      bodyPivot.rotation.set(bodyPitch, targetYaw + bodyYawOffset, 0);
      bodyPivot.position.y = bodyJumpY;
      bodyPivot.scale.set(squashX, squashY, squashZ);

      leftLegPivot.rotation.x = legSwing;
      rightLegPivot.rotation.x = -legSwing;

      leftArmPivot.position.set(-0.52, lArmPosY, lArmPosZ);
      leftArmPivot.rotation.set(lArmPitch, 0, lArmZ);

      rightArmPivot.position.set(0.52, rArmPosY, rArmPosZ);
      rightArmPivot.rotation.set(rArmPitch, rArmYaw, rArmZ);
      weaponSocket.rotation.x = weaponPitch;

      headGroup.rotation.z = Math.sin(stridePhase) * 0.04 * moveBlend;
    },
    updatePreview(characterId: string, _realDt: number, elapsedReal: number, x: number, z: number) {
      applyCharacterAppearance(characterId);
      for (const mesh of weaponModels.values()) mesh.visible = false;
      guardArcMesh.visible = false;
      bashShieldMesh.visible = false;
      parryRingMesh.visible = false;
      hurtboxMesh.visible = false;
      backstepRayLine.visible = false;

      root.position.set(x, 0.45, z);
      bodyPivot.position.y = Math.sin(elapsedReal * 2.5) * 0.06;
      bodyPivot.rotation.set(0, elapsedReal * 1.15, 0);
      bodyPivot.scale.set(1, 1 + Math.sin(elapsedReal * 3.0) * 0.03, 1);
      leftLegPivot.rotation.set(0, 0, 0);
      rightLegPivot.rotation.set(0, 0, 0);
      leftArmPivot.position.set(-0.52, 0.78, 0.04);
      leftArmPivot.rotation.set(-0.2, 0, -0.12);
      rightArmPivot.position.set(0.52, 0.78, 0.04);
      rightArmPivot.rotation.set(-0.2, 0, 0.12);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
