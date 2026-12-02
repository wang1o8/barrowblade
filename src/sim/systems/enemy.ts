import '../../content';
import { getEnemy, requireEnemy } from '../../content/registry';
import { clamp, damp, dampAngle, wrapAngle } from '../../core/math';
import type { EnemyArchetypeId } from '../../data/enemies';
import type { RoomTemplate } from '../../data/rooms';
import {
  SAFE_SPAWN_MIN_PLAYER_DIST,
  SPAWN_POOF_DELAY_SEC,
  createEnemyFromArchetype,
  findSafeSpawnPosition,
  hasActiveKnockbackTracker,
  isHitBlockedByEnemyShield,
  registerKnockbackTracker,
  resolveObstacleAndRoomBounds,
  selectEnemyAttack,
  type EnemySimState,
} from '../../game/encounter';
import {
  applyHitstop,
  computeHitFeel,
  evaluateDefenseOutcome,
  pushDefenseEventLog,
  pushHitLog,
  type CombatFeelTuners,
  type DefenseOutcome,
  type HitstopTier,
} from '../../systems/combat/feel';
import type { SimStepResult, SimulationWorld } from '../types';
import { applyDamageToPlayer, recordWeaponDpsSample } from './damage';
import { spawnProjectileFromActor } from './projectileSpawn';

export function queueEnemyWave(
  world: SimulationWorld,
  room: RoomTemplate,
  entries: readonly { archetypeId: EnemyArchetypeId; count: number }[],
  rng: () => number = Math.random,
  delaySec: number = SPAWN_POOF_DELAY_SEC
): { x: number; z: number }[] {
  const occupied: { x: number; z: number }[] = [
    ...world.enemies.filter((e) => e.aiState !== 'dead').map((e) => ({ x: e.x, z: e.z })),
    ...world.pendingSpawns.map((s) => ({ x: s.x, z: s.z })),
  ];
  const poofs: { x: number; z: number }[] = [];

  for (const group of entries) {
    const def = getEnemy(group.archetypeId);
    if (!def) continue;
    for (let i = 0; i < group.count; i++) {
      const pos = findSafeSpawnPosition(
        room,
        world.player.x,
        world.player.z,
        occupied,
        def.radius,
        SAFE_SPAWN_MIN_PLAYER_DIST,
        rng
      );
      occupied.push(pos);
      const id = `spawn_${world.nextEnemyId++}`;
      world.pendingSpawns.push({
        id,
        archetypeId: group.archetypeId,
        x: pos.x,
        z: pos.z,
        delayRemainingSec: delaySec,
        maxDelaySec: delaySec,
        ownerSummonerId: null,
      });
      poofs.push(pos);
    }
  }
  return poofs;
}

export function spawnDebugWave(
  world: SimulationWorld,
  room: RoomTemplate,
  archetypeId: EnemyArchetypeId,
  count: number,
  rng: () => number = Math.random
): { poofs: { x: number; z: number }[]; lockedChanged: boolean } {
  const wasLocked = world.encounter.locked;
  world.encounter.status = 'locked';
  world.encounter.locked = true;
  world.encounter.clearBannerTimer = 0;
  world.encounter.isDebugSpawned = true;
  if (world.encounter.totalWaves <= 0) {
    world.encounter.currentWaveIndex = 0;
    world.encounter.totalWaves = 1;
  }
  const clampedCount = clamp(Math.round(count), 1, 8);
  const poofs = queueEnemyWave(world, room, [{ archetypeId, count: clampedCount }], rng);
  return { poofs, lockedChanged: !wasLocked };
}

export function applyHitToEnemy(params: {
  world: SimulationWorld;
  enemy: EnemySimState;
  hitOriginX: number;
  hitOriginZ: number;
  weaponId: string;
  stepIndex: number;
  stepName: string;
  baseDamage: number;
  damageMultiplier: number;
  baseKnockback: number;
  hitstopTierOverride?: HitstopTier;
  hitstopMsOverride?: number;
  isFinisherOverride?: boolean;
  critChance: number;
  isCounter: boolean;
  dirX: number;
  dirZ: number;
  tuners: CombatFeelTuners;
  rng: () => number;
  result: SimStepResult;
}): void {
  const {
    world,
    enemy: e,
    hitOriginX,
    hitOriginZ,
    weaponId,
    stepIndex,
    stepName,
    baseDamage,
    damageMultiplier,
    baseKnockback,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
    critChance,
    isCounter,
    dirX,
    dirZ,
    tuners,
    rng,
    result,
  } = params;

  const player = world.player;

  // Shielded enemy blocks frontal hits unless shield-broken, flanked, or parried/countered
  const def = requireEnemy(e.archetypeId);
  const shieldBlocked =
    e.shieldBrokenTimer <= 0 && isHitBlockedByEnemyShield(e, hitOriginX, hitOriginZ, isCounter);
  if (shieldBlocked) {
    const isHeavyHit =
      hitstopTierOverride === 'heavy' || isFinisherOverride || baseDamage >= 22;
    const postureGain = isHeavyHit ? 22 : 8;
    e.guardPosture += postureGain;
    e.shieldFlashTimer = 0.14;
    if (e.guardPosture >= e.maxGuardPosture) {
      e.guardPosture = 0;
      e.shieldBrokenTimer = 1.5;
      world.attackTokens.delete(e.id);
      e.aiState = 'stagger';
      e.aiTimer = 1.5;
    }
    result.shieldBlockedHits.push({ enemyId: e.id, x: e.x, z: e.z });
  }

  const isBramFinisher =
    player.characterId === 'cobalt_warden' && (isFinisherOverride ?? stepIndex >= 2);
  const rawKb = isBramFinisher ? baseKnockback * 1.2 : baseKnockback;
  const effectiveKb = shieldBlocked
    ? rawKb * (1 - (def?.shieldKnockbackReduction ?? 0.5))
    : rawKb;

  const isCrit = rng() < critChance;
  const feel = computeHitFeel({
    stepIndex,
    baseDamage,
    damageMultiplier: shieldBlocked
      ? damageMultiplier * (1 - (def?.shieldBlockDamageReduction ?? 0.6))
      : damageMultiplier,
    baseKnockback: effectiveKb,
    targetWeightClass: e.weightClass,
    isCrit,
    isCounter,
    tuners,
    weaponId,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
  });

  let effectiveDamage = feel.damage;
  if (def.postBlinkVulnerableMult && e.aiState === 'recover') {
    effectiveDamage = Math.round(effectiveDamage * def.postBlinkVulnerableMult);
  }
  if (def.armorDamageReduction && e.shieldBrokenTimer <= 0 && e.aiState !== 'stagger') {
    e.guardPosture += effectiveDamage * 0.85;
    effectiveDamage = Math.max(1, Math.round(effectiveDamage * (1 - def.armorDamageReduction)));
    if (e.maxGuardPosture > 0 && e.guardPosture >= e.maxGuardPosture) {
      e.guardPosture = 0;
      e.shieldBrokenTimer = 2.5;
      world.attackTokens.delete(e.id);
      e.aiState = 'stagger';
      e.aiTimer = 2.0;
    }
  }

  e.hp = Math.max(0, e.hp - effectiveDamage);
  e.hitFlashTimer = 0.07;
  e.squashPulse = stepIndex >= 2 || isFinisherOverride ? 1.0 : 0.65;

  const clampedImpulse = clamp(feel.knockback, 0, 18.0);
  e.vx = clamp(e.vx + dirX * clampedImpulse, -20, 20);
  e.vz = clamp(e.vz + dirZ * clampedImpulse, -20, 20);

  const hsSec = feel.hitstopMs / 1000;
  player.hitstopTimer = applyHitstop(player.hitstopTimer, hsSec);
  e.hitstopTimer = applyHitstop(e.hitstopTimer, hsSec);

  const killed = e.hp <= 0;
  if (killed) {
    e.aiState = 'dead';
    e.aiTimer = 0.42;
    world.attackTokens.delete(e.id);
    world.runKills++;
    if (def.despawnSummonsOnDeath) {
      for (const other of world.enemies) {
        if (other.id !== e.id && other.ownerSummonerId === e.id && other.aiState !== 'dead') {
          other.hp = 0;
          other.aiState = 'dead';
          other.aiTimer = 0.25;
          world.attackTokens.delete(other.id);
        }
      }
      world.pendingSpawns = world.pendingSpawns.filter((sp) => sp.ownerSummonerId !== e.id);
    }
  } else if (e.aiState === 'windup' && (stepIndex >= 2 || isCounter)) {
    // Heavy finishers & counter hits interrupt enemy windups
    world.attackTokens.delete(e.id);
    e.aiState = 'stagger';
    e.aiTimer = 0.5;
  }

  if (isCounter) {
    player.counterBuffTimer = 0;
  }
  if (player.characterId === 'astral_weaver' && player.spellflowTimer > 0) {
    player.energy = Math.min(player.maxEnergy, player.energy + 4);
  }

  recordWeaponDpsSample(world, weaponId, feel.damage);

  const entryId = world.nextHitId++;
  pushHitLog(world.hitLog, {
    id: entryId,
    timeSec: Number(world.simTimeSec.toFixed(2)),
    weaponId,
    targetName: e.name,
    weightClass: e.weightClass,
    stepName,
    damage: feel.damage,
    isCrit,
    isCounter,
    hitstopMs: feel.hitstopMs,
    knockback: feel.knockback,
    distanceTravelled: 0,
    shakeTrauma: Number(feel.shakeTrauma.toFixed(2)),
  });

  registerKnockbackTracker(world.knockbackTrackers, entryId, 'enemy', e.id, e.x, e.z);

  result.hitsDealt.push({
    weaponId,
    targetId: e.id,
    targetName: e.name,
    weightClass: e.weightClass,
    stepIndex,
    stepName,
    x: e.x,
    z: e.z,
    damage: feel.damage,
    isCrit,
    isCounter,
    hitstopMs: feel.hitstopMs,
    knockback: feel.knockback,
    shakeTrauma: feel.shakeTrauma,
    fovPunchDeg: feel.fovPunchDeg,
    dirX,
    dirZ,
    killed,
  });
}

export function stepPendingSpawns(
  world: SimulationWorld,
  room: RoomTemplate,
  dt: number,
  result: SimStepResult
): void {
  const player = world.player;
  for (let i = world.pendingSpawns.length - 1; i >= 0; i--) {
    const sp = world.pendingSpawns[i];
    sp.delayRemainingSec -= dt;
    if (sp.delayRemainingSec <= 0) {
      world.pendingSpawns.splice(i, 1);
      const enemyId = `enemy_${world.nextEnemyId++}`;
      const enemy = createEnemyFromArchetype(
        enemyId,
        sp.archetypeId,
        sp.x,
        sp.z,
        player.x,
        player.z,
        sp.ownerSummonerId,
        room.biomeId
      );
      if (room.roomType === 'elite') {
        enemy.isElite = true;
        enemy.hp = Math.round(enemy.hp * 1.45);
        enemy.maxHp = enemy.hp;
      }
      world.enemies.push(enemy);
      result.enemySpawned.push({
        id: enemy.id,
        archetypeId: enemy.archetypeId,
        x: enemy.x,
        z: enemy.z,
      });
    }
  }
}

export function stepEnemies(
  world: SimulationWorld,
  room: RoomTemplate,
  dt: number,
  tuners: CombatFeelTuners,
  rng: () => number,
  result: SimStepResult
): void {
  const player = world.player;

  for (let i = world.enemies.length - 1; i >= 0; i--) {
    const e = world.enemies[i];
    e.prevX = e.x;
    e.prevZ = e.z;

    if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
    if (e.shieldFlashTimer > 0) e.shieldFlashTimer = Math.max(0, e.shieldFlashTimer - dt);
    if (e.shieldBrokenTimer > 0) e.shieldBrokenTimer = Math.max(0, e.shieldBrokenTimer - dt);
    if (e.squashPulse > 0) e.squashPulse = Math.max(0, e.squashPulse - dt * 5.0);

    if (e.hitstopTimer > 0) {
      e.hitstopTimer = Math.max(0, e.hitstopTimer - dt);
      continue;
    }

    if (e.aiState === 'dead') {
      world.attackTokens.delete(e.id);
      e.aiTimer -= dt;
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      e.vx = damp(e.vx, 0, 10, dt);
      e.vz = damp(e.vz, 0, 10, dt);
      resolveObstacleAndRoomBounds(e, room);
      if (e.aiTimer <= 0 && !hasActiveKnockbackTracker(world.knockbackTrackers, 'enemy', e.id)) {
        world.enemies.splice(i, 1);
      }
      continue;
    }

    const def = requireEnemy(e.archetypeId);
    if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

    const toPlayerX = player.x - e.x;
    const toPlayerZ = player.z - e.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
    const angleToPlayer = Math.atan2(toPlayerZ, toPlayerX);

    if (e.aiState === 'stagger') {
      world.attackTokens.delete(e.id);
      e.aiTimer -= dt;
      e.vx = damp(e.vx, 0, 9.5, dt);
      e.vz = damp(e.vz, 0, 9.5, dt);
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      resolveObstacleAndRoomBounds(e, room);
      if (e.aiTimer <= 0) {
        e.aiState = 'approach';
      }
      continue;
    }

    if (e.aiState === 'idle') {
      e.vx = damp(e.vx, 0, 12, dt);
      e.vz = damp(e.vz, 0, 12, dt);
      if (distToPlayer <= def.aggroRange) {
        e.aiState = 'alert';
        e.aiTimer = 0.22;
      }
    } else if (e.aiState === 'alert') {
      e.facingAngle = dampAngle(e.facingAngle, angleToPlayer, 10, dt);
      e.vx = damp(e.vx, 0, 12, dt);
      e.vz = damp(e.vz, 0, 12, dt);
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.aiState = 'approach';
      }
    } else if (e.aiState === 'approach') {
      e.facingAngle = dampAngle(e.facingAngle, angleToPlayer, 9, dt);

      const dirX = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 1;
      const dirZ = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 0;
      const perpX = -dirZ * e.orbitDir;
      const perpZ = dirX * e.orbitDir;

      let wishVx = 0;
      let wishVz = 0;

      if (def.kiteBackRange && distToPlayer < def.kiteBackRange) {
        wishVx = (-dirX * 0.85 + perpX * 0.4) * def.speed;
        wishVz = (-dirZ * 0.85 + perpZ * 0.4) * def.speed;
      } else if (distToPlayer > def.preferredRange) {
        const hasTokenOrReady = e.attackCooldown <= 0;
        const strafeWeight = hasTokenOrReady ? 0.15 : 0.45;
        wishVx = (dirX + perpX * strafeWeight) * def.speed;
        wishVz = (dirZ + perpZ * strafeWeight) * def.speed;
      } else {
        wishVx = perpX * def.speed * 0.65;
        wishVz = perpZ * def.speed * 0.65;
      }

      const wishMag = Math.hypot(wishVx, wishVz);
      if (wishMag > def.speed && wishMag > 0.001) {
        wishVx = (wishVx / wishMag) * def.speed;
        wishVz = (wishVz / wishMag) * def.speed;
      }

      e.vx = damp(e.vx, wishVx, 9.5, dt);
      e.vz = damp(e.vz, wishVz, 9.5, dt);

      const chosen = selectEnemyAttack(e, world.enemies);
      const triggerRange = chosen.kind === 'summon' ? 99 : chosen.range * 0.96;
      if (e.attackCooldown <= 0 && distToPlayer <= triggerRange) {
        const canAcquireToken =
          !chosen.requiresToken || world.attackTokens.size < world.maxAttackTokens;
        if (canAcquireToken) {
          if (chosen.requiresToken) world.attackTokens.add(e.id);
          e.aiState = 'windup';
          e.activeAttackId = chosen.id;
          e.attackApplied = false;
          e.perfectDodgeTriggeredThisAttack = false;
          e.telegraphDuration = Math.max(0.4, chosen.windupMs / 1000);
          e.aiTimer = e.telegraphDuration;
          e.telegraphAngle = angleToPlayer;
          e.telegraphRange = chosen.range;
          e.telegraphWidthOrAngle = chosen.widthOrAngle;
          e.telegraphShape = chosen.telegraphShape;
          e.facingAngle = angleToPlayer;
          result.telegraphStarted = {
            id: e.id,
            x: e.x,
            z: e.z,
            range: chosen.range,
          };
        }
      }
    } else if (e.aiState === 'windup') {
      const atk =
        def.attackList.find((a) => a.id === e.activeAttackId) ?? def.attackList[0];
      e.vx = damp(e.vx, 0, 11, dt);
      e.vz = damp(e.vz, 0, 11, dt);

      // Lock telegraph angle early for line charges/bombs; track gently during early 55% for melee/kiter
      const progress = 1 - Math.max(0, e.aiTimer / Math.max(0.01, e.telegraphDuration));
      if (atk.kind !== 'charge' && atk.kind !== 'explode' && progress < 0.55) {
        e.telegraphAngle = dampAngle(e.telegraphAngle, angleToPlayer, 7, dt);
      }
      e.facingAngle = e.telegraphAngle;

      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.aiState = 'attack';
        e.aiTimer = atk.activeMs / 1000;
        e.attackApplied = false;
      }
    } else if (e.aiState === 'attack') {
      const atk =
        def.attackList.find((a) => a.id === e.activeAttackId) ?? def.attackList[0];
      e.aiTimer -= dt;

      const applyPlayerHitFromEnemy = (
        hitX: number,
        hitZ: number,
        knockbackScale: number
      ): DefenseOutcome | null => {
        const outcome = evaluateDefenseOutcome({
          parryWindowRemainingSec: player.parryWindowTimer,
          guardHeld: player.guardHeld,
          dashIFrameRemainingSec: player.dashIFrameRemaining,
          dashIFrameElapsedSec: player.dashIFrameElapsed,
          tuners,
        });

        const dirX = distToPlayer > 0.001 ? toPlayerX / distToPlayer : Math.cos(e.telegraphAngle);
        const dirZ = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : Math.sin(e.telegraphAngle);

        if (outcome === 'parry') {
          const parryHsSec = tuners.hitstopParryMs / 1000;
          player.hitstopTimer = applyHitstop(player.hitstopTimer, parryHsSec);
          e.hitstopTimer = applyHitstop(e.hitstopTimer, parryHsSec);
          world.attackTokens.delete(e.id);
          e.aiState = 'stagger';
          e.aiTimer = 1.4;
          e.vx -= dirX * 5.8;
          e.vz -= dirZ * 5.8;
          player.parryWindowTimer = 0;
          player.counterBuffTimer = 3.0;
          player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.35);

          pushDefenseEventLog(world.eventLog, {
            id: world.nextEventId++,
            timeSec: Number(world.simTimeSec.toFixed(2)),
            type: 'PARRY',
            attacker: e.name,
            result: '0 dmg · Stun 1.4s · Counter +60%',
          });

          result.defenseEvent = {
            outcome: 'parry',
            attackerId: e.id,
            x: hitX,
            z: hitZ,
            damageTaken: 0,
            dirX,
            dirZ,
          };
          return outcome;
        }

        if (outcome === 'perfect_dodge') {
          if (!e.perfectDodgeTriggeredThisAttack) {
            e.perfectDodgeTriggeredThisAttack = true;
            pushDefenseEventLog(world.eventLog, {
              id: world.nextEventId++,
              timeSec: Number(world.simTimeSec.toFixed(2)),
              type: 'PERFECT_DODGE',
              attacker: e.name,
              result: `0 dmg · Slow-mo ${tuners.perfectDodgeSlowMoScale}x`,
            });
            result.defenseEvent = {
              outcome: 'perfect_dodge',
              attackerId: e.id,
              x: hitX,
              z: hitZ,
              damageTaken: 0,
              dirX,
              dirZ,
            };
          }
          return outcome;
        }

        if (outcome === 'dodge') {
          return outcome;
        }

        if (player.iFrameTimer <= 0) {
          const dmg =
            outcome === 'guard'
              ? Math.max(1, Math.round(atk.damage * (1 - tuners.guardDamageReduction)))
              : atk.damage;
          applyDamageToPlayer(world, dmg, room, result);
          player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.42);
          player.vx += dirX * (outcome === 'guard' ? 4.0 : knockbackScale);
          player.vz += dirZ * (outcome === 'guard' ? 4.0 : knockbackScale);

          if (outcome === 'guard') {
            pushDefenseEventLog(world.eventLog, {
              id: world.nextEventId++,
              timeSec: Number(world.simTimeSec.toFixed(2)),
              type: 'GUARD_BLOCK',
              attacker: e.name,
              result: `Blocked (${dmg} dmg taken, -50%)`,
            });
          }
          result.defenseEvent = {
            outcome,
            attackerId: e.id,
            x: hitX,
            z: hitZ,
            damageTaken: dmg,
            dirX,
            dirZ,
          };
          return outcome;
        }
        return null;
      };

      if (atk.kind === 'charge') {
        const dashSpd = atk.dashSpeed ?? 16;
        e.vx = Math.cos(e.telegraphAngle) * dashSpd;
        e.vz = Math.sin(e.telegraphAngle) * dashSpd;

        if (!e.attackApplied && distToPlayer <= e.radius + player.radius + 0.42) {
          e.attackApplied = true;
          const out = applyPlayerHitFromEnemy(player.x, player.z, atk.knockback);
          if (out === 'parry') continue;
        }

        const hitWall = resolveObstacleAndRoomBounds(e, room);
        if (hitWall) {
          world.attackTokens.delete(e.id);
          e.aiState = 'stagger';
          e.aiTimer = 0.85;
          e.vx = -Math.cos(e.telegraphAngle) * 3.5;
          e.vz = -Math.sin(e.telegraphAngle) * 3.5;
          continue;
        }
      } else if (!e.attackApplied) {
        e.attackApplied = true;

        if (atk.kind === 'melee') {
          if (atk.comboSteps && atk.comboSteps > 1 && e.comboRemaining === undefined) {
            e.comboRemaining = atk.comboSteps - 1;
          }
          if (atk.telegraphShape === 'circle') {
            if (distToPlayer <= atk.range + player.radius) {
              applyPlayerHitFromEnemy(player.x, player.z, atk.knockback);
            }
          } else {
            const halfCone = ((atk.widthOrAngle * Math.PI) / 180) * 0.5;
            const angDiff = Math.abs(wrapAngle(angleToPlayer - e.telegraphAngle));
            const hitDist = atk.range + player.radius;
            if (distToPlayer <= hitDist && angDiff <= halfCone) {
              applyPlayerHitFromEnemy(player.x, player.z, atk.knockback);
            }
          }
        } else if (atk.kind === 'blink') {
          const destX = clamp(
            player.x - Math.cos(e.telegraphAngle) * 1.4,
            -room.halfWidth + 1.4,
            room.halfWidth - 1.4
          );
          const destZ = clamp(
            player.z - Math.sin(e.telegraphAngle) * 1.4,
            -room.halfDepth + 1.4,
            room.halfDepth - 1.4
          );
          e.x = e.blinkTargetX ?? destX;
          e.z = e.blinkTargetZ ?? destZ;
          e.prevX = e.x;
          e.prevZ = e.z;
          e.blinkTargetX = undefined;
          e.blinkTargetZ = undefined;
          if (Math.hypot(player.x - e.x, player.z - e.z) <= atk.widthOrAngle + player.radius) {
            const out = applyPlayerHitFromEnemy(player.x, player.z, atk.knockback);
            if (out === 'parry') continue;
          }
        } else if (atk.kind === 'projectile') {
          spawnProjectileFromActor(
            world,
            {
              team: 'enemy',
              ownerEnemyId: e.id,
              originX: e.x,
              originZ: e.z,
              weaponId: atk.id,
              stepIndex: 0,
              stepName: atk.name,
              angle: e.telegraphAngle,
              speed: atk.projectileSpeed ?? 10,
              radius: atk.projectileRadius ?? 0.32,
              lifetimeSec: atk.range / Math.max(2, atk.projectileSpeed ?? 10),
              baseDamage: atk.damage,
              damageMultiplier: 1.0,
              knockback: atk.knockback,
              hitstopTier: 'light',
              critChance: 0,
              isCounter: false,
              color: '#FF2E7E',
              trailColor: '#FF8AB8',
            },
            result
          );
        } else if (atk.kind === 'explode') {
          result.explosionsDetonated.push({ x: e.x, z: e.z, radius: atk.range });
          if (distToPlayer <= atk.range + player.radius) {
            applyPlayerHitFromEnemy(player.x, player.z, atk.knockback);
          }
          // Blast nearby non-exploding enemies slightly too
          for (const other of world.enemies) {
            if (other.id === e.id || other.aiState === 'dead') continue;
            const odx = other.x - e.x;
            const odz = other.z - e.z;
            const od = Math.hypot(odx, odz);
            if (od <= atk.range + other.radius && od > 0.001) {
              other.vx += (odx / od) * 7.0;
              other.vz += (odz / od) * 7.0;
            }
          }
          if (atk.selfDestruct) {
            world.attackTokens.delete(e.id);
            e.hp = 0;
            e.aiState = 'dead';
            e.aiTimer = 0.35;
            continue;
          }
        } else if (atk.kind === 'summon') {
          const summonId = def.summonArchetypeId ?? 'thorn_sprite';
          const batchCount = def.teleportAfterSummon ? 2 : 1;
          for (let sIdx = 0; sIdx < batchCount; sIdx++) {
            const occupied = [
              ...world.enemies.filter((x) => x.aiState !== 'dead').map((x) => ({ x: x.x, z: x.z })),
              ...world.pendingSpawns.map((s) => ({ x: s.x, z: s.z })),
            ];
            const pos = findSafeSpawnPosition(
              room,
              player.x,
              player.z,
              occupied,
              requireEnemy(summonId).radius,
              SAFE_SPAWN_MIN_PLAYER_DIST,
              rng
            );
            world.pendingSpawns.push({
              id: `spawn_${world.nextEnemyId++}`,
              archetypeId: summonId,
              x: pos.x,
              z: pos.z,
              delayRemainingSec: 0.55,
              maxDelaySec: 0.55,
              ownerSummonerId: e.id,
            });
            result.spawnPoofStarted.push(pos);
          }
          if (def.teleportAfterSummon) {
            const away = findSafeSpawnPosition(
              room,
              player.x,
              player.z,
              [],
              e.radius,
              SAFE_SPAWN_MIN_PLAYER_DIST + 2.0,
              rng
            );
            e.x = away.x;
            e.z = away.z;
            e.prevX = away.x;
            e.prevZ = away.z;
          }
        }
      }

      if (e.aiTimer <= 0 && e.aiState === 'attack') {
        if (e.comboRemaining && e.comboRemaining > 0) {
          e.comboRemaining -= 1;
          e.aiState = 'windup';
          e.aiTimer = 0.4;
          e.telegraphDuration = 0.4;
          e.attackApplied = false;
          e.telegraphAngle = Math.atan2(player.z - e.z, player.x - e.x);
        } else {
          e.comboRemaining = undefined;
          world.attackTokens.delete(e.id);
          e.attackCooldown = atk.recoveryMs / 1000;
          e.aiState = 'recover';
          e.aiTimer = atk.recoveryMs / 1000;
        }
      }
    } else if (e.aiState === 'recover') {
      e.vx = damp(e.vx, 0, 10, dt);
      e.vz = damp(e.vz, 0, 10, dt);
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.aiState = 'approach';
      }
    }

    e.x += e.vx * dt;
    e.z += e.vz * dt;
    resolveObstacleAndRoomBounds(e, room);
  }

  // Soft separation between living enemies & player
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i];
    if (e.aiState === 'dead') continue;
    if (player.dashIFrameRemaining <= 0) {
      const dx = player.x - e.x;
      const dz = player.z - e.z;
      const minDist = player.radius + e.radius * 0.9;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 1e-6) {
        const dist = Math.sqrt(dSq);
        const push = (minDist - dist) / dist;
        player.x += dx * push * 0.5;
        player.z += dz * push * 0.5;
      }
    }
    for (let j = i + 1; j < world.enemies.length; j++) {
      const o = world.enemies[j];
      if (o.aiState === 'dead') continue;
      const dx = o.x - e.x;
      const dz = o.z - e.z;
      const minDist = e.radius + o.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 1e-6) {
        const dist = Math.sqrt(dSq);
        const push = ((minDist - dist) / dist) * 0.5;
        e.x -= dx * push;
        e.z -= dz * push;
        o.x += dx * push;
        o.z += dz * push;
      }
    }
  }
}
