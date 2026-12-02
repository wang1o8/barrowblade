import '../../content';
import { getBiome, getCharacter, getDefaultWeapon, getWeapon } from '../../content/registry';
import { clamp, damp, dampAngle, wrapAngle } from '../../core/math';
import { DEFAULT_CHARACTER_ID } from '../../data/characters';
import type { RoomTemplate } from '../../data/rooms';
import type { ComboStepData } from '../../data/weapons';
import { getWeaponTuner, type CombatFeelTuners } from '../../systems/combat/feel';
import {
  COMBO_CHAIN_WINDOW_SEC,
  DASH_INPUT_BUFFER_SEC,
  INPUT_BUFFER_SEC,
} from '../constants';
import type {
  PlayerSimState,
  SimInputFrame,
  SimStepResult,
  SimulationWorld,
  SwingTriggerEvent,
} from '../types';
import { applyHitToBoss } from './boss';
import { stepPlayerDash } from './dash';
import { applyHitToDestructible } from './destructibles';
import { applyHitToDummy } from './dummy';
import { applyHitToEnemy } from './enemy';
import { spawnProjectileFromPlayer } from './projectileSpawn';
import { resolveRoomBoundsAndStatic } from './roomBounds';
import { stepPlayerSkills } from './skills';
import { getActiveWeaponId, stepWeaponInteractions } from './weapons';

export function createPlayerSimState(
  room: RoomTemplate,
  characterId: string = DEFAULT_CHARACTER_ID
): PlayerSimState {
  const charDef = getCharacter(characterId) ?? getCharacter(DEFAULT_CHARACTER_ID)!;
  return {
    characterId: charDef.id,
    x: room.playerSpawn.x,
    z: room.playerSpawn.z,
    prevX: room.playerSpawn.x,
    prevZ: room.playerSpawn.z,
    vx: 0,
    vz: 0,
    radius: 0.52,
    facingAngle: room.playerSpawn.facingAngle,
    hp: charDef.stats.maxHp,
    maxHp: charDef.stats.maxHp,
    armor: charDef.stats.maxArmor,
    maxArmor: charDef.stats.maxArmor,
    energy: charDef.stats.maxEnergy,
    maxEnergy: charDef.stats.maxEnergy,
    coins: 0,
    iFrameTimer: 0,
    dashTimer: 0,
    dashCooldownTimer: 0,
    dashIFrameRemaining: 0,
    dashIFrameElapsed: 0,
    dashDirX: 0,
    dashDirZ: -1,
    dashSpeed: 18,
    dashDirMode: 'MOVE',
    backstepRayStartX: room.playerSpawn.x,
    backstepRayStartZ: room.playerSpawn.z,
    backstepRayEndX: room.playerSpawn.x,
    backstepRayEndZ: room.playerSpawn.z,
    backstepRayBlocked: false,
    dashBufferTimer: 0,
    dashBufferedMoveX: 0,
    dashBufferedMoveZ: 0,
    dashBufferedAimAngle: room.playerSpawn.facingAngle,
    afterimageSpawnAccum: 0,
    dashBashHitTargets: new Set<string>(),
    guardHeld: false,
    parryWindowTimer: 0,
    counterBuffTimer: 0,
    spellflowTimer: 0,
    skillQCooldown: 0,
    skillECooldown: 0,
    skillAnimTimer: 0,
    skillAnimKind: 'none',
    hitstopTimer: 0,
    hitFlashTimer: 0,
    walkDistance: 0,
    state: 'idle',
    weaponSlots: [null, null],
    activeSlotIndex: 0,
    weaponId: 'bare_hands',
    swapTimer: 0,
    chargeTimer: 0,
    pendingWeaponPickup: null,
    comboStep: 0,
    attackPhase: 'none',
    phaseTimer: 0,
    phaseDuration: 0,
    comboChainWindow: 0,
    attackBufferTimer: 0,
    hasKnockbackFinisher: false,
    totalAttacks: 0,
    currentAttackInstanceId: 0,
    lastSwingHitTargets: new Set<string>(),
    lastSafeX: room.playerSpawn.x,
    lastSafeZ: room.playerSpawn.z,
    hazardDotTimer: 0,
    inBogSlow: false,
    timeSinceLastDamageSec: 99,
    armorRegenAccumSec: 0,
    armorBreakFlashTimer: 0,
    armorRegenActive: false,
  };
}

export function swapPlayerCharacter(world: SimulationWorld, characterId: string): void {
  const charDef = getCharacter(characterId);
  if (!charDef) return;
  const p = world.player;
  p.characterId = charDef.id;
  p.maxHp = charDef.stats.maxHp;
  p.hp = charDef.stats.maxHp;
  p.maxArmor = charDef.stats.maxArmor;
  p.armor = charDef.stats.maxArmor;
  p.maxEnergy = charDef.stats.maxEnergy;
  p.energy = charDef.stats.maxEnergy;
  p.skillQCooldown = 0;
  p.skillECooldown = 0;
  p.spellflowTimer = 0;
  p.dashCooldownTimer = 0;
}

function getEffectiveStepDurations(
  player: PlayerSimState,
  stepData: ComboStepData,
  tuners: CombatFeelTuners
): { windupSec: number; strikeSec: number; followSec: number; recoverySec: number } {
  const wTuner = getWeaponTuner(tuners, player.weaponId);
  const spellflowBonus = player.spellflowTimer > 0 ? 1.15 : 1.0;
  const rate = Math.max(0.35, wTuner.fireRateMult * spellflowBonus);
  return {
    windupSec: stepData.windupMs / 1000 / rate,
    strikeSec: stepData.strikeMs / 1000,
    followSec: stepData.followThroughMs / 1000 / rate,
    recoverySec: stepData.recoveryMs / 1000 / rate,
  };
}

function beginComboStep(
  player: PlayerSimState,
  stepIdx: number,
  aimAngle: number,
  stepData: ComboStepData,
  tuners: CombatFeelTuners
): SwingTriggerEvent {
  const weapon = getWeapon(player.weaponId) ?? getDefaultWeapon();
  const durs = getEffectiveStepDurations(player, stepData, tuners);
  player.comboStep = stepIdx;
  player.attackPhase = 'windup';
  player.state = 'windup';
  player.phaseDuration = durs.windupSec;
  player.phaseTimer = durs.windupSec;
  player.comboChainWindow = 0;
  player.attackBufferTimer = 0;
  player.facingAngle = aimAngle;
  player.hasKnockbackFinisher = stepIdx === weapon.comboSteps.length - 1;
  player.totalAttacks++;
  player.currentAttackInstanceId = player.totalAttacks;
  player.lastSwingHitTargets.clear();

  return {
    weaponId: weapon.id,
    archetype: weapon.archetype,
    stepIndex: stepIdx,
    stepName: stepData.name,
    isFinisher: player.hasKnockbackFinisher,
    knockback: stepData.knockback,
    range: stepData.range,
    arcDegrees: stepData.arcDegrees,
    aoeRadius: stepData.aoeRadius,
    angle: player.facingAngle,
    x: player.x,
    z: player.z,
  };
}

export function stepPlayer(
  world: SimulationWorld,
  input: SimInputFrame,
  room: RoomTemplate,
  dt: number,
  tuners: CombatFeelTuners,
  rng: () => number,
  result: SimStepResult
): boolean {
  const player = world.player;
  const charDef = getCharacter(player.characterId) ?? getCharacter(DEFAULT_CHARACTER_ID)!;
  player.weaponId = getActiveWeaponId(player);
  const weapon = getWeapon(player.weaponId) ?? getDefaultWeapon();
  const steps = weapon.comboSteps;

  if (world.encounter.clearBannerTimer > 0) {
    world.encounter.clearBannerTimer = Math.max(0, world.encounter.clearBannerTimer - dt);
  }

  player.prevX = player.x;
  player.prevZ = player.z;

  // Passive energy regeneration so ranged/magic/skills remain responsive in the arena
  if (player.energy < player.maxEnergy) {
    player.energy = Math.min(player.maxEnergy, player.energy + 10 * dt);
  }

  // Soul Knight-style armor regeneration
  if (player.armorBreakFlashTimer > 0) {
    player.armorBreakFlashTimer = Math.max(0, player.armorBreakFlashTimer - dt);
  }
  player.timeSinceLastDamageSec += dt;
  const isSafeOrClearedRoom =
    (!room.isCombatRoom && !room.isBossArena && !world.boss) ||
    world.encounter.status === 'cleared';
  const isStandingStill = Math.hypot(player.vx, player.vz) < 0.25;
  const useFastSafeRegen = isSafeOrClearedRoom && isStandingStill;
  const regenDelay = useFastSafeRegen
    ? tuners.safeRoomArmorRegenDelaySec
    : tuners.armorRegenDelaySec;
  const regenInterval = useFastSafeRegen
    ? tuners.armorRegenIntervalSec / Math.max(0.5, tuners.safeRoomArmorRegenMult)
    : tuners.armorRegenIntervalSec;

  if (player.timeSinceLastDamageSec >= regenDelay && player.armor < player.maxArmor) {
    player.armorRegenActive = true;
    player.armorRegenAccumSec += dt;
    if (player.armorRegenAccumSec >= regenInterval) {
      player.armorRegenAccumSec -= regenInterval;
      player.armor = Math.min(player.maxArmor, player.armor + 1);
    }
  } else {
    player.armorRegenActive = false;
    player.armorRegenAccumSec = 0;
  }

  stepWeaponInteractions(world, input, result);

  if (player.swapTimer > 0) {
    player.swapTimer = Math.max(0, player.swapTimer - dt);
  }
  if (player.skillQCooldown > 0) {
    player.skillQCooldown = Math.max(0, player.skillQCooldown - dt);
  }
  if (player.skillECooldown > 0) {
    player.skillECooldown = Math.max(0, player.skillECooldown - dt);
  }
  if (player.spellflowTimer > 0) {
    player.spellflowTimer = Math.max(0, player.spellflowTimer - dt);
  }
  if (player.skillAnimTimer > 0) {
    player.skillAnimTimer = Math.max(0, player.skillAnimTimer - dt);
    if (player.skillAnimTimer === 0) player.skillAnimKind = 'none';
  }

  // Input buffering
  if (input.attackJustPressed) {
    player.attackBufferTimer = INPUT_BUFFER_SEC;
  } else if (player.attackBufferTimer > 0 && player.hitstopTimer <= 0) {
    player.attackBufferTimer = Math.max(0, player.attackBufferTimer - dt);
  }

  // Dash 60ms input buffer capturing press-moment movement state
  if (input.dashJustPressed) {
    player.dashBufferTimer = DASH_INPUT_BUFFER_SEC;
    player.dashBufferedMoveX = input.moveX;
    player.dashBufferedMoveZ = input.moveZ;
    player.dashBufferedAimAngle = input.aimAngle;
  } else if (player.dashBufferTimer > 0 && player.hitstopTimer <= 0) {
    player.dashBufferTimer = Math.max(0, player.dashBufferTimer - dt);
  }

  // Guard / Parry input (cancels recovery/follow-through immediately)
  if (input.guardJustPressed && player.dashTimer <= 0) {
    if (player.attackPhase === 'recovery' || player.attackPhase === 'follow_through') {
      player.attackPhase = 'none';
      player.hasKnockbackFinisher = false;
    }
    player.parryWindowTimer = tuners.parryWindowMs / 1000;
  } else if (player.parryWindowTimer > 0 && player.hitstopTimer <= 0) {
    player.parryWindowTimer = Math.max(0, player.parryWindowTimer - dt);
  }
  player.guardHeld = input.guardHeld && player.dashTimer <= 0 && player.attackPhase === 'none';

  // --- PLAYER HITSTOP FREEZE ---
  const playerFrozen = player.hitstopTimer > 0 || world.boss?.state === 'intro';
  if (playerFrozen) {
    player.hitstopTimer = Math.max(0, player.hitstopTimer - dt);
  } else {
    if (player.iFrameTimer > 0) player.iFrameTimer = Math.max(0, player.iFrameTimer - dt);
    if (player.counterBuffTimer > 0) {
      player.counterBuffTimer = Math.max(0, player.counterBuffTimer - dt);
    }
    if (player.dashCooldownTimer > 0) {
      player.dashCooldownTimer = Math.max(0, player.dashCooldownTimer - dt);
    }

    if (player.dashIFrameRemaining > 0) {
      player.dashIFrameRemaining = Math.max(0, player.dashIFrameRemaining - dt);
      player.dashIFrameElapsed += dt;
    }

    let moveX = input.moveX;
    let moveZ = input.moveZ;
    const moveMag = Math.hypot(moveX, moveZ);
    if (moveMag > 1e-4) {
      moveX /= Math.max(1, moveMag);
      moveZ /= Math.max(1, moveMag);
    } else {
      moveX = 0;
      moveZ = 0;
    }

    // --- Q / E ACTIVE SKILLS ---
    stepPlayerSkills({ world, input, charDef, tuners, rng, result });

    // --- DASH & BACKSTEP EXECUTION (Space) ---
    const dashing = stepPlayerDash({ world, room, dt, charDef, tuners, rng, result });
    if (!dashing) {
      if (player.comboChainWindow > 0 && player.attackPhase === 'none') {
        player.comboChainWindow = Math.max(0, player.comboChainWindow - dt);
        if (player.comboChainWindow === 0) {
          player.comboStep = 0;
        }
      }

      // Optional pistol charge while holding attack before release, or immediate fire on tap
      const isChargeWeapon = Boolean(weapon.projectile?.chargeMaxMs);
      if (isChargeWeapon && input.attackHeld && player.attackPhase === 'none' && !player.guardHeld) {
        player.chargeTimer = Math.min(
          (weapon.projectile!.chargeMaxMs ?? 300) / 1000,
          player.chargeTimer + dt
        );
      }

      const canStartAttack =
        !player.guardHeld &&
        player.swapTimer <= 0 &&
        (player.attackPhase === 'none' || player.attackPhase === 'recovery');

      if (
        canStartAttack &&
        (player.attackBufferTimer > 0 || (input.attackHeld && player.attackPhase === 'none'))
      ) {
        if (player.energy >= weapon.energyCost) {
          if (weapon.energyCost > 0) {
            player.energy -= weapon.energyCost;
          }
          const nextStep =
            player.attackPhase === 'recovery' || player.comboChainWindow > 0
              ? (player.comboStep + 1) % steps.length
              : 0;
          result.swingStarted = beginComboStep(
            player,
            nextStep,
            input.aimAngle,
            steps[nextStep],
            tuners
          );
        } else {
          player.attackBufferTimer = 0;
        }
      }

      if (player.attackPhase !== 'none') {
        const curStep = steps[player.comboStep] ?? steps[0];
        const durs = getEffectiveStepDurations(player, curStep, tuners);
        player.phaseTimer -= dt;

        if (player.phaseTimer <= 0) {
          if (player.attackPhase === 'windup') {
            player.attackPhase = 'strike';
            player.state = 'strike';
            player.phaseDuration = durs.strikeSec;
            player.phaseTimer = durs.strikeSec;
            player.vx = Math.cos(player.facingAngle) * curStep.lungeSpeed;
            player.vz = Math.sin(player.facingAngle) * curStep.lungeSpeed;

            // Projectile weapons spawn projectile on strike opening!
            if (weapon.projectile) {
              const pSpec = weapon.projectile;
              const chargeFrac = pSpec.chargeMaxMs
                ? clamp(player.chargeTimer / (pSpec.chargeMaxMs / 1000), 0, 1)
                : 0;
              const chargeMult =
                chargeFrac >= 0.9 ? pSpec.chargeDamageMult ?? 1.45 : 1.0;
              const isCharged = chargeMult > 1.01;
              player.chargeTimer = 0;

              spawnProjectileFromPlayer(
                world,
                weapon.id,
                player.comboStep,
                isCharged ? `${curStep.name} (Charged)` : curStep.name,
                player.facingAngle,
                pSpec.speed,
                pSpec.radius,
                pSpec.lifetimeSec,
                weapon.baseDamage,
                curStep.damageMultiplier * chargeMult,
                curStep.knockback * (isCharged ? 1.35 : 1.0),
                isCharged ? 'medium' : curStep.hitstopTier ?? weapon.hitstopTier,
                charDef.stats.critChance + weapon.critBonus,
                player.counterBuffTimer > 0,
                pSpec.color,
                pSpec.trailColor,
                result
              );
              if (player.counterBuffTimer > 0) player.counterBuffTimer = 0;
            }

            result.strikeHitWindowOpened = {
              weaponId: weapon.id,
              archetype: weapon.archetype,
              stepIndex: player.comboStep,
              stepName: curStep.name,
              isFinisher: player.hasKnockbackFinisher,
              knockback: curStep.knockback,
              range: curStep.range,
              arcDegrees: curStep.arcDegrees,
              aoeRadius: curStep.aoeRadius,
              angle: player.facingAngle,
              x: player.x,
              z: player.z,
            };
          } else if (player.attackPhase === 'strike') {
            player.attackPhase = 'follow_through';
            player.state = 'follow_through';
            player.phaseDuration = durs.followSec;
            player.phaseTimer = durs.followSec;
          } else if (player.attackPhase === 'follow_through') {
            player.attackPhase = 'recovery';
            player.state = 'recovery';
            player.phaseDuration = durs.recoverySec;
            player.phaseTimer = durs.recoverySec;
            if (player.attackBufferTimer > 0 && player.energy >= weapon.energyCost) {
              if (weapon.energyCost > 0) player.energy -= weapon.energyCost;
              const nextStep = (player.comboStep + 1) % steps.length;
              result.swingStarted = beginComboStep(
                player,
                nextStep,
                input.aimAngle,
                steps[nextStep],
                tuners
              );
            }
          } else if (player.attackPhase === 'recovery') {
            player.attackPhase = 'none';
            player.comboChainWindow = COMBO_CHAIN_WINDOW_SEC;
            player.hasKnockbackFinisher = false;
          }
        }
      }

      if (player.attackPhase === 'none') {
        const guardMoveMult = player.guardHeld ? 0.48 : 1.0;
        const bogSlowMult = player.inBogSlow ? 0.55 : 1.0;
        const targetVx = moveX * charDef.stats.moveSpeed * guardMoveMult * bogSlowMult;
        const targetVz = moveZ * charDef.stats.moveSpeed * guardMoveMult * bogSlowMult;
        const isSlippery = Boolean(getBiome(room.biomeId)?.floor?.slippery);
        const accel = isSlippery ? (moveMag > 0 ? 4.5 : 3.0) : moveMag > 0 ? 18 : 22;
        player.vx = damp(player.vx, targetVx, accel, dt);
        player.vz = damp(player.vz, targetVz, accel, dt);
        player.facingAngle = dampAngle(player.facingAngle, input.aimAngle, 20, dt);
        if (player.swapTimer > 0) {
          player.state = 'swap';
        } else if (player.guardHeld) {
          player.state = 'guard';
        } else {
          player.state = Math.hypot(player.vx, player.vz) > 0.35 ? 'move' : 'idle';
        }
      } else {
        const dampRate = player.attackPhase === 'strike' ? 6 : 16;
        const recoveryMoveScale = player.attackPhase === 'recovery' ? 0.35 : 0;
        player.vx = damp(
          player.vx,
          moveX * charDef.stats.moveSpeed * recoveryMoveScale,
          dampRate,
          dt
        );
        player.vz = damp(
          player.vz,
          moveZ * charDef.stats.moveSpeed * recoveryMoveScale,
          dampRate,
          dt
        );
      }
    }

    player.x += player.vx * dt;
    player.z += player.vz * dt;
    resolveRoomBoundsAndStatic(player, room, world.destructibles);

    const stepDist = Math.hypot(player.x - player.prevX, player.z - player.prevZ);
    const prevFootBucket = Math.floor(player.walkDistance / 1.55);
    player.walkDistance += stepDist;
    const newFootBucket = Math.floor(player.walkDistance / 1.55);
    result.steppedFoot =
      stepDist > 0.01 &&
      newFootBucket > prevFootBucket &&
      player.attackPhase === 'none' &&
      player.dashTimer <= 0;
  }

  return playerFrozen;
}

export function stepPlayerMeleeStrike(
  world: SimulationWorld,
  tuners: CombatFeelTuners,
  rng: () => number,
  result: SimStepResult,
  playerFrozen: boolean
): void {
  const player = world.player;
  const charDef = getCharacter(player.characterId) ?? getCharacter(DEFAULT_CHARACTER_ID)!;
  const weapon = getWeapon(player.weaponId) ?? getDefaultWeapon();
  const steps = weapon.comboSteps;

  if (!playerFrozen && player.attackPhase === 'strike' && !weapon.projectile) {
    const curStep = steps[player.comboStep] ?? steps[0];
    const halfArcRad = ((curStep.arcDegrees * Math.PI) / 180) * 0.5;
    const isCounter = player.counterBuffTimer > 0;
    const critChance =
      charDef.stats.critChance + weapon.critBonus + (player.hasKnockbackFinisher ? 0.1 : 0);

    const aoeCenterX = player.x + Math.cos(player.facingAngle) * 1.15;
    const aoeCenterZ = player.z + Math.sin(player.facingAngle) * 1.15;

    for (let i = 0; i < world.dummies.length; i++) {
      const d = world.dummies[i];
      if (d.aiState === 'ko' || player.lastSwingHitTargets.has(d.id)) continue;

      let hitValid = false;
      let dx = d.x - player.x;
      let dz = d.z - player.z;
      let dist = Math.hypot(dx, dz);

      if (curStep.aoeRadius) {
        const adx = d.x - aoeCenterX;
        const adz = d.z - aoeCenterZ;
        const adist = Math.hypot(adx, adz);
        if (adist <= curStep.aoeRadius + d.radius) {
          hitValid = true;
          dx = adx;
          dz = adz;
          dist = adist;
        }
      } else {
        if (dist <= curStep.range + d.radius) {
          const angleToTarget = Math.atan2(dz, dx);
          const angleDiff = Math.abs(wrapAngle(angleToTarget - player.facingAngle));
          if (dist <= player.radius + d.radius + 0.35 || angleDiff <= halfArcRad) {
            hitValid = true;
          }
        }
      }

      if (!hitValid) continue;
      player.lastSwingHitTargets.add(d.id);

      const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
      const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);

      applyHitToDummy({
        world,
        dummy: d,
        weaponId: weapon.id,
        stepIndex: player.comboStep,
        stepName: curStep.name,
        baseDamage: weapon.baseDamage,
        damageMultiplier: curStep.damageMultiplier,
        baseKnockback: curStep.knockback,
        hitstopTierOverride: curStep.hitstopTier ?? weapon.hitstopTier,
        hitstopMsOverride: curStep.hitstopMs,
        isFinisherOverride: player.hasKnockbackFinisher,
        critChance,
        isCounter,
        dirX,
        dirZ,
        tuners,
        rng,
        result,
      });
    }
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (e.aiState === 'dead' || player.lastSwingHitTargets.has(e.id)) continue;

      let hitValid = false;
      let dx = e.x - player.x;
      let dz = e.z - player.z;
      let dist = Math.hypot(dx, dz);
      let originX = player.x;
      let originZ = player.z;

      if (curStep.aoeRadius) {
        const adx = e.x - aoeCenterX;
        const adz = e.z - aoeCenterZ;
        const adist = Math.hypot(adx, adz);
        if (adist <= curStep.aoeRadius + e.radius) {
          hitValid = true;
          dx = adx;
          dz = adz;
          dist = adist;
          originX = player.x;
          originZ = player.z;
        }
      } else if (dist <= curStep.range + e.radius) {
        const angleToTarget = Math.atan2(dz, dx);
        const angleDiff = Math.abs(wrapAngle(angleToTarget - player.facingAngle));
        if (dist <= player.radius + e.radius + 0.35 || angleDiff <= halfArcRad) {
          hitValid = true;
        }
      }

      if (!hitValid) continue;
      player.lastSwingHitTargets.add(e.id);

      const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
      const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);

      applyHitToEnemy({
        world,
        enemy: e,
        hitOriginX: originX,
        hitOriginZ: originZ,
        weaponId: weapon.id,
        stepIndex: player.comboStep,
        stepName: curStep.name,
        baseDamage: weapon.baseDamage,
        damageMultiplier: curStep.damageMultiplier,
        baseKnockback: curStep.knockback,
        hitstopTierOverride: curStep.hitstopTier ?? weapon.hitstopTier,
        hitstopMsOverride: curStep.hitstopMs,
        isFinisherOverride: player.hasKnockbackFinisher,
        critChance,
        isCounter,
        dirX,
        dirZ,
        tuners,
        rng,
        result,
      });
    }

    for (let i = 0; i < world.destructibles.length; i++) {
      const ds = world.destructibles[i];
      if (ds.broken || player.lastSwingHitTargets.has(ds.id)) continue;
      const dx = ds.x - player.x;
      const dz = ds.z - player.z;
      const dist = Math.hypot(dx, dz);
      const hitRange = (curStep.aoeRadius ?? curStep.range) + ds.radius;
      if (dist <= hitRange) {
        const angleToTarget = Math.atan2(dz, dx);
        const angleDiff = Math.abs(wrapAngle(angleToTarget - player.facingAngle));
        if (curStep.aoeRadius || dist <= player.radius + ds.radius + 0.5 || angleDiff <= halfArcRad) {
          player.lastSwingHitTargets.add(ds.id);
          const dmg = Math.max(1, Math.round(weapon.baseDamage * curStep.damageMultiplier));
          applyHitToDestructible(world, ds, dmg, rng, result);
        }
      }
    }

    if (world.boss && world.boss.state !== 'dead' && !player.lastSwingHitTargets.has(world.boss.id)) {
      const b = world.boss;
      let hitValid = false;
      let dx = b.x - player.x;
      let dz = b.z - player.z;
      let dist = Math.hypot(dx, dz);
      if (curStep.aoeRadius) {
        const adx = b.x - aoeCenterX;
        const adz = b.z - aoeCenterZ;
        const adist = Math.hypot(adx, adz);
        if (adist <= curStep.aoeRadius + b.radius) {
          hitValid = true;
          dx = adx;
          dz = adz;
          dist = adist;
        }
      } else if (dist <= curStep.range + b.radius) {
        const angleToTarget = Math.atan2(dz, dx);
        const angleDiff = Math.abs(wrapAngle(angleToTarget - player.facingAngle));
        if (dist <= player.radius + b.radius + 0.45 || angleDiff <= halfArcRad) {
          hitValid = true;
        }
      }
      if (hitValid) {
        player.lastSwingHitTargets.add(b.id);
        const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
        const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
        applyHitToBoss({
          world,
          boss: b,
          attackInstanceId: player.currentAttackInstanceId,
          weaponId: weapon.id,
          stepIndex: player.comboStep,
          stepName: curStep.name,
          baseDamage: weapon.baseDamage,
          damageMultiplier: curStep.damageMultiplier,
          baseKnockback: curStep.knockback,
          hitstopTierOverride: curStep.hitstopTier ?? weapon.hitstopTier,
          hitstopMsOverride: curStep.hitstopMs,
          isFinisherOverride: player.hasKnockbackFinisher,
          critChance,
          isCounter,
          dirX,
          dirZ,
          tuners,
          rng,
          result,
        });
      }
    }
  }
}
