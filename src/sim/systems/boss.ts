import '../../content';
import { getBiome, getBoss, getDefaultBoss } from '../../content/registry';
import { clamp, damp, dampAngle, wrapAngle } from '../../core/math';
import type { BossAttackSpec, BossDefinition } from '../../data/bosses';
import type { RoomTemplate } from '../../data/rooms';
import {
  SAFE_SPAWN_MIN_PLAYER_DIST,
  SPAWN_POOF_DELAY_SEC,
  findSafeSpawnPosition,
} from '../../game/encounter';
import {
  applyHitstop,
  computeHitFeel,
  evaluateDefenseOutcome,
  getWeaponTuner,
  pushDefenseEventLog,
  pushHitLog,
  type CombatFeelTuners,
  type HitstopTier,
} from '../../systems/combat/feel';
import { MAX_BOSS_DAMAGE_MULT } from '../constants';
import type { BossSimState, SimStepResult, SimulationWorld } from '../types';
import { applyDamageToPlayer } from './damage';
import { initHazardSimState } from './hazards';
import { spawnProjectileFromActor } from './projectileSpawn';
import { buildHazardsFromRoom, getBossIdForRoom } from './roomBounds';

function resolveBossDef(defId?: string): BossDefinition {
  return (defId ? getBoss(defId) : undefined) ?? getDefaultBoss();
}

export function createBossSimState(defId?: string): BossSimState {
  const def = resolveBossDef(defId);
  return {
    id: `boss_${def.id}`,
    defId: def.id,
    name: def.name,
    title: def.title,
    x: 0,
    z: -3.2,
    prevX: 0,
    prevZ: -3.2,
    vx: 0,
    vz: 0,
    radius: def.radius,
    facingAngle: Math.PI / 2,
    hp: def.maxHp,
    maxHp: def.maxHp,
    phase: 1,
    posture: 0,
    maxPosture: def.maxPosture,
    postureDrainDelayTimer: 0,
    state: 'intro',
    stateTimer: def.introDurationSec,
    beat: 'none',
    beatTimer: 0,
    activeAttackId: null,
    attackCooldown: 0.9,
    attackIndex: 0,
    targetX: 0,
    targetZ: 0,
    telegraphAngle: Math.PI / 2,
    telegraphZones: [],
    attackApplied: false,
    hitstopTimer: 0,
    hitFlashTimer: 0,
    invulnerable: true,
    fightTimeSec: 0,
    totalDamageTaken: 0,
    damageBySource: {},
    bossHitLog: [],
    nextBossHitId: 1,
    hitAttackInstanceIds: new Set<number>(),
    orbiters: [],
  };
}

export function spawnBossInWorld(
  world: SimulationWorld,
  room: RoomTemplate,
  defId?: string
): void {
  world.boss = createBossSimState(defId ?? getBossIdForRoom(room));
  world.encounter.status = 'locked';
  world.encounter.locked = true;
  world.encounter.clearBannerTimer = 0;
  world.enemies = [];
  world.pendingSpawns = [];
  world.hazards = buildHazardsFromRoom(room);
}

export function triggerBossBreak(world: SimulationWorld): void {
  const boss = world.boss;
  if (!boss || boss.state === 'dying' || boss.state === 'dead') return;
  const def = resolveBossDef(boss.defId);
  boss.state = 'break';
  boss.stateTimer = def.breakDurationSec;
  boss.posture = 0;
  boss.beat = 'none';
  boss.beatTimer = 0;
  boss.activeAttackId = null;
  boss.telegraphZones = [];
  boss.invulnerable = false;
  boss.hitstopTimer = applyHitstop(boss.hitstopTimer, 0.14);
  world.player.hitstopTimer = applyHitstop(world.player.hitstopTimer, 0.12);
}

export function forceBossPhase(world: SimulationWorld, targetPhase: 2 | 3): void {
  const boss = world.boss;
  if (!boss || boss.state === 'dying' || boss.state === 'dead') return;
  const def = resolveBossDef(boss.defId);
  const pct = targetPhase === 2 ? 0.66 : 0.33;
  boss.hp = Math.ceil(boss.maxHp * pct);
  boss.phase = targetPhase;
  boss.state = 'phase_roar';
  boss.stateTimer = def.phaseRoarDurationSec;
  boss.invulnerable = true;
  boss.beat = 'none';
  boss.activeAttackId = null;
  boss.telegraphZones = [];
  const phaseSpec = def.phases[targetPhase - 1];
  const orbiterCount = phaseSpec.orbiters ?? 0;
  boss.orbiters = [];
  for (let o = 0; o < orbiterCount; o++) {
    const ang = (o / orbiterCount) * Math.PI * 2;
    boss.orbiters.push({
      id: `orbiter_${targetPhase}_${o}`,
      hp: 80,
      maxHp: 80,
      angle: ang,
      fireTimer: 1.8 + o * 0.9,
      x: boss.x + Math.cos(ang) * 2.75,
      z: boss.z + Math.sin(ang) * 2.75,
    });
  }
  world.hazards = phaseSpec.hazards.map((h, i) => initHazardSimState(h, i));
}

export function killBossDebug(world: SimulationWorld): void {
  const boss = world.boss;
  if (!boss || boss.state === 'dead') return;
  boss.hp = 0;
  boss.state = 'dying';
  boss.stateTimer = 1.4;
  boss.invulnerable = true;
  boss.beat = 'none';
  boss.telegraphZones = [];
}

/**
 * Resolves all damage multipliers on bosses in explicit order and caps the combined multiplier at 2.0x.
 */
export function resolveBossDamageMultipliers(params: {
  baseDamage: number;
  comboStepMult: number;
  weaponTunerMult: number;
  isCrit: boolean;
  isCounter: boolean;
  isBreak: boolean;
}): {
  rawDamage: number;
  rawMultiplier: number;
  cappedMultiplier: number;
  finalDamage: number;
  flags: string;
} {
  const { baseDamage, comboStepMult, weaponTunerMult, isCrit, isCounter, isBreak } = params;
  const critMult = isCrit ? 1.5 : 1.0;
  const counterMult = isCounter ? 1.4 : 1.0;
  const breakMult = isBreak ? 1.5 : 1.0;

  const rawMultiplier = Number(
    (comboStepMult * weaponTunerMult * critMult * counterMult * breakMult).toFixed(2)
  );
  const cappedMultiplier = Math.min(MAX_BOSS_DAMAGE_MULT, rawMultiplier);
  const finalDamage = Math.max(1, Math.round(baseDamage * cappedMultiplier));

  const parts: string[] = [];
  if (isCrit) parts.push('Crit');
  if (isCounter) parts.push('Counter');
  if (isBreak) parts.push('Break');
  return {
    rawDamage: baseDamage,
    rawMultiplier,
    cappedMultiplier,
    finalDamage,
    flags: parts.length > 0 ? parts.join('+') : 'Normal',
  };
}

export function applyHitToBoss(params: {
  world: SimulationWorld;
  boss: BossSimState;
  attackInstanceId?: number;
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
    boss,
    attackInstanceId,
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

  if (boss.invulnerable || boss.state === 'dying' || boss.state === 'dead') return;
  if (attackInstanceId !== undefined) {
    if (boss.hitAttackInstanceIds.has(attackInstanceId)) return;
    boss.hitAttackInstanceIds.add(attackInstanceId);
  }

  const def = resolveBossDef(boss.defId);
  const isCrit = rng() < critChance;
  const wTuner = getWeaponTuner(tuners, weaponId);
  const resolved = resolveBossDamageMultipliers({
    baseDamage,
    comboStepMult: damageMultiplier,
    weaponTunerMult: wTuner.damageMult,
    isCrit,
    isCounter,
    isBreak: boss.state === 'break',
  });
  const feel = computeHitFeel({
    stepIndex,
    baseDamage,
    damageMultiplier,
    baseKnockback,
    targetWeightClass: 'heavy',
    isCrit,
    isCounter,
    tuners,
    weaponId,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
  });

  const livingOrbiters = boss.orbiters.filter((o) => o.hp > 0);
  const orbiterDrMult = livingOrbiters.length > 0 ? 0.4 : 1.0;
  const finalDmg = Math.max(1, Math.round(resolved.finalDamage * orbiterDrMult));
  if (livingOrbiters.length > 0) {
    // Player attacks in range also chip the nearest living orbiter so melee can break the shield
    const nearest = livingOrbiters.reduce((best, cur) =>
      Math.hypot(cur.x - world.player.x, cur.z - world.player.z) <
      Math.hypot(best.x - world.player.x, best.z - world.player.z)
        ? cur
        : best
    );
    nearest.hp = Math.max(0, nearest.hp - Math.max(18, Math.round(resolved.finalDamage * 0.8)));
  }
  boss.hp = Math.max(0, boss.hp - finalDmg);
  boss.totalDamageTaken += finalDmg;
  boss.damageBySource[stepName] = (boss.damageBySource[stepName] ?? 0) + finalDmg;
  boss.bossHitLog.unshift({
    id: boss.nextBossHitId++,
    timeSec: Number(boss.fightTimeSec.toFixed(2)),
    stepName,
    rawDamage: resolved.rawDamage,
    rawMult: resolved.rawMultiplier,
    cappedMult: resolved.cappedMultiplier,
    finalDamage: finalDmg,
    flags: resolved.flags,
  });
  if (boss.bossHitLog.length > 10) boss.bossHitLog.length = 10;

  boss.hitFlashTimer = 0.14;
  boss.hitstopTimer = applyHitstop(boss.hitstopTimer, (feel.hitstopMs / 1000) * 0.7);
  world.player.hitstopTimer = applyHitstop(world.player.hitstopTimer, feel.hitstopMs / 1000);
  if (isCounter) world.player.counterBuffTimer = 0;

  // Posture buildup from hits (heavier hits build more)
  if (boss.state !== 'break') {
    const postureGain =
      (hitstopTierOverride === 'heavy' || isFinisherOverride ? 14 : 6) + (isCounter ? 8 : 0);
    boss.posture = Math.min(boss.maxPosture, boss.posture + postureGain);
    boss.postureDrainDelayTimer = 2.6;
  }

  world.lastHitDamage = finalDmg;
  world.totalDamageDealt += finalDmg;
  world.dpsSamples.push({ timeSec: world.simTimeSec, amount: finalDmg });
  if (!world.weaponDps[weaponId]) {
    world.weaponDps[weaponId] = { weaponId, totalDamage: 0, samples: [], dps: 0 };
  }
  const wb = world.weaponDps[weaponId];
  wb.totalDamage += finalDmg;
  wb.samples.push({ timeSec: world.simTimeSec, amount: finalDmg });

  pushHitLog(world.hitLog, {
    id: world.nextHitId++,
    timeSec: Number(world.simTimeSec.toFixed(2)),
    weaponId,
    targetName: boss.name,
    weightClass: 'heavy',
    stepName,
    damage: finalDmg,
    isCrit,
    isCounter,
    hitstopMs: feel.hitstopMs,
    knockback: feel.knockback,
    distanceTravelled: 0,
    shakeTrauma: feel.shakeTrauma,
  });

  const killed = boss.hp === 0;
  result.hitsDealt.push({
    weaponId,
    targetId: boss.id,
    targetName: boss.name,
    weightClass: 'heavy',
    stepIndex,
    stepName,
    x: boss.x,
    z: boss.z,
    damage: finalDmg,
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

  if (killed) {
    killBossDebug(world);
    result.bossDeathStarted = true;
    return;
  }

  // Check phase transitions (66% -> Phase 2, 33% -> Phase 3)
  if (boss.phase === 1 && boss.hp <= boss.maxHp * def.phases[1].hpThresholdPct) {
    forceBossPhase(world, 2);
    result.bossPhaseChanged = 2;
    return;
  }
  if (boss.phase === 2 && boss.hp <= boss.maxHp * def.phases[2].hpThresholdPct) {
    forceBossPhase(world, 3);
    result.bossPhaseChanged = 3;
    return;
  }

  // Check posture break
  if (boss.state !== 'break' && boss.posture >= boss.maxPosture) {
    triggerBossBreak(world);
    result.bossBreakTriggered = true;
  }
}

export function stepBoss(
  world: SimulationWorld,
  room: RoomTemplate,
  dt: number,
  tuners: CombatFeelTuners,
  rng: () => number,
  result: SimStepResult
): void {
  if (!world.boss || world.boss.state === 'dead') return;

  const player = world.player;
  const boss = world.boss;
  const def = resolveBossDef(boss.defId);
  const phaseSpec = def.phases[boss.phase - 1];
  boss.prevX = boss.x;
  boss.prevZ = boss.z;

  if (boss.state !== 'intro' && boss.state !== 'dead') {
    boss.fightTimeSec += dt;
  }

  if (boss.hitFlashTimer > 0) boss.hitFlashTimer = Math.max(0, boss.hitFlashTimer - dt);
  if (boss.postureDrainDelayTimer > 0) {
    boss.postureDrainDelayTimer = Math.max(0, boss.postureDrainDelayTimer - dt);
  } else if (boss.state !== 'break' && boss.posture > 0) {
    boss.posture = Math.max(0, boss.posture - def.postureDrainPerSec * dt);
  }

  const toPlayerX = player.x - boss.x;
  const toPlayerZ = player.z - boss.z;
  const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);

  const resolveBossHitOnPlayer = (
    hitX: number,
    hitZ: number,
    damage: number,
    knockback: number,
    parryPostureBonus: number
  ) => {
    const outcome = evaluateDefenseOutcome({
      parryWindowRemainingSec: player.parryWindowTimer,
      guardHeld: player.guardHeld,
      dashIFrameRemainingSec: player.dashIFrameRemaining,
      dashIFrameElapsedSec: player.dashIFrameElapsed,
      tuners,
    });
    const dirX = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 0;
    const dirZ = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 1;

    if (outcome === 'parry') {
      world.runParries++;
      const parryHsSec = tuners.hitstopParryMs / 1000;
      player.hitstopTimer = applyHitstop(player.hitstopTimer, parryHsSec);
      boss.hitstopTimer = applyHitstop(boss.hitstopTimer, parryHsSec);
      player.parryWindowTimer = 0;
      player.counterBuffTimer = 3.0;
      player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.35);
      boss.posture = Math.min(boss.maxPosture, boss.posture + parryPostureBonus);
      boss.postureDrainDelayTimer = 2.6;
      if (boss.posture >= boss.maxPosture && boss.state !== 'break') {
        triggerBossBreak(world);
        result.bossBreakTriggered = true;
      }
      pushDefenseEventLog(world.eventLog, {
        id: world.nextEventId++,
        timeSec: Number(world.simTimeSec.toFixed(2)),
        type: 'PARRY',
        attacker: boss.name,
        result: `0 dmg · +${parryPostureBonus} Posture`,
      });
      result.defenseEvent = {
        outcome: 'parry',
        attackerId: boss.id,
        x: hitX,
        z: hitZ,
        damageTaken: 0,
        dirX,
        dirZ,
      };
    } else if (outcome === 'perfect_dodge') {
      pushDefenseEventLog(world.eventLog, {
        id: world.nextEventId++,
        timeSec: Number(world.simTimeSec.toFixed(2)),
        type: 'PERFECT_DODGE',
        attacker: boss.name,
        result: `0 dmg · Slow-mo ${tuners.perfectDodgeSlowMoScale}x`,
      });
      result.defenseEvent = {
        outcome: 'perfect_dodge',
        attackerId: boss.id,
        x: hitX,
        z: hitZ,
        damageTaken: 0,
        dirX,
        dirZ,
      };
    } else if (outcome === 'dodge') {
      result.defenseEvent = {
        outcome: 'dodge',
        attackerId: boss.id,
        x: hitX,
        z: hitZ,
        damageTaken: 0,
        dirX,
        dirZ,
      };
    } else if (player.iFrameTimer <= 0) {
      const dmg =
        outcome === 'guard'
          ? Math.max(1, Math.round(damage * (1 - tuners.guardDamageReduction)))
          : damage;
      applyDamageToPlayer(world, dmg, room, result);
      player.iFrameTimer = 0.55;
      player.hitFlashTimer = 0.16;
      player.vx += dirX * knockback;
      player.vz += dirZ * knockback;
      if (outcome === 'guard') {
        pushDefenseEventLog(world.eventLog, {
          id: world.nextEventId++,
          timeSec: Number(world.simTimeSec.toFixed(2)),
          type: 'GUARD_BLOCK',
          attacker: boss.name,
          result: `Blocked (${dmg} dmg taken, -50%)`,
        });
      }
      result.defenseEvent = {
        outcome,
        attackerId: boss.id,
        x: hitX,
        z: hitZ,
        damageTaken: dmg,
        dirX,
        dirZ,
      };
    }
  };

  if (boss.hitstopTimer > 0) {
    boss.hitstopTimer = Math.max(0, boss.hitstopTimer - dt);
  } else if (boss.state === 'intro') {
    boss.stateTimer -= dt;
    boss.facingAngle = dampAngle(boss.facingAngle, Math.atan2(toPlayerZ, toPlayerX), 8, dt);
    if (boss.stateTimer <= 0) {
      boss.state = 'chase';
      boss.invulnerable = false;
    }
  } else if (boss.state === 'phase_roar') {
    boss.vx = 0;
    boss.vz = 0;
    boss.stateTimer -= dt;
    if (boss.stateTimer <= 0) {
      boss.state = 'chase';
      boss.invulnerable = false;
      boss.attackCooldown = 0.65;
    }
  } else if (boss.state === 'break') {
    boss.vx = damp(boss.vx, 0, 10, dt);
    boss.vz = damp(boss.vz, 0, 10, dt);
    boss.stateTimer -= dt;
    if (boss.stateTimer <= 0) {
      boss.state = 'chase';
      boss.attackCooldown = 0.85;
    }
  } else if (boss.state === 'dying') {
    boss.vx = 0;
    boss.vz = 0;
    boss.stateTimer -= dt;
    if (boss.stateTimer <= 0) {
      boss.state = 'dead';
      world.runKills++;
      world.encounter.status = 'cleared';
      world.encounter.locked = false;
      world.encounter.clearBannerTimer = 4.0;
      result.roomCleared = true;
      result.gateStateChanged = { locked: false };
      result.bossDefeated = true;

      // Big reward drop: 6 coins, 3 energy orbs, 2 heal orbs + guaranteed weapon chest drop
      for (let c = 0; c < 6; c++) {
        const ang = (c / 6) * Math.PI * 2;
        world.pickups.push({
          id: `drop_${world.nextPickupId++}`,
          kind: 'coin',
          x: clamp(boss.x + Math.cos(ang) * 1.4, -room.halfWidth + 1, room.halfWidth - 1),
          z: clamp(boss.z + Math.sin(ang) * 1.4, -room.halfDepth + 1, room.halfDepth - 1),
          vx: Math.cos(ang) * 5.0,
          vz: Math.sin(ang) * 5.0,
          ageSec: 0,
          magnetized: false,
        });
      }
      for (let e = 0; e < 3; e++) {
        const ang = (e / 3) * Math.PI * 2 + 0.4;
        world.pickups.push({
          id: `drop_${world.nextPickupId++}`,
          kind: 'energy_orb',
          x: boss.x,
          z: boss.z,
          vx: Math.cos(ang) * 4.2,
          vz: Math.sin(ang) * 4.2,
          ageSec: 0,
          magnetized: false,
        });
      }
      for (let h = 0; h < 2; h++) {
        world.pickups.push({
          id: `drop_${world.nextPickupId++}`,
          kind: 'heal_orb',
          x: boss.x + (h === 0 ? -1 : 1),
          z: boss.z,
          vx: (h === 0 ? -1 : 1) * 3.5,
          vz: 1.5,
          ageSec: 0,
          magnetized: false,
        });
      }
      world.weaponPickups.push({
        id: `boss_chest_wep_${Date.now()}`,
        weaponId: 'crag_hammer',
        x: clamp(boss.x, -room.halfWidth + 2, room.halfWidth - 2),
        z: clamp(boss.z + 2.2, -room.halfDepth + 2, room.halfDepth - 2),
      });
    }
  } else if (boss.state === 'chase' || boss.state === 'recover') {
    if (boss.attackCooldown > 0) {
      boss.attackCooldown = Math.max(0, boss.attackCooldown - dt);
    }
    boss.facingAngle = dampAngle(boss.facingAngle, Math.atan2(toPlayerZ, toPlayerX), 7, dt);
    if (boss.state === 'chase' && distToPlayer > 2.8) {
      const dirX = toPlayerX / Math.max(0.001, distToPlayer);
      const dirZ = toPlayerZ / Math.max(0.001, distToPlayer);
      boss.vx = damp(boss.vx, dirX * def.speed, 8, dt);
      boss.vz = damp(boss.vz, dirZ * def.speed, 8, dt);
    } else {
      boss.vx = damp(boss.vx, 0, 10, dt);
      boss.vz = damp(boss.vz, 0, 10, dt);
    }

    if (boss.attackCooldown <= 0) {
      const pool = phaseSpec.attackIds;
      const chosenId = pool[boss.attackIndex % pool.length];
      boss.attackIndex++;
      const atk: BossAttackSpec = def.attacks[chosenId] ?? Object.values(def.attacks)[0];
      boss.state = 'attack';
      boss.activeAttackId = atk.id;
      boss.beat = 'buildup';
      boss.beatTimer = atk.beats.buildupMs / 1000;
      boss.attackApplied = false;
      boss.telegraphZones = [];
      boss.targetX = player.x;
      boss.targetZ = player.z;
      boss.telegraphAngle = Math.atan2(toPlayerZ, toPlayerX);
    }
  } else if (boss.state === 'attack' && boss.activeAttackId) {
    const atk = def.attacks[boss.activeAttackId];
    if (!atk) {
      boss.state = 'chase';
    } else {
      boss.beatTimer -= dt;
      if (boss.beat === 'buildup') {
        boss.vx = damp(boss.vx, 0, 12, dt);
        boss.vz = damp(boss.vz, 0, 12, dt);
        boss.facingAngle = dampAngle(boss.facingAngle, Math.atan2(toPlayerZ, toPlayerX), 10, dt);
        if (boss.beatTimer <= 0) {
          boss.beat = 'telegraph';
          boss.beatTimer = (atk.beats.telegraphMs / 1000) * phaseSpec.cadenceMultiplier;
          boss.targetX = player.x;
          boss.targetZ = player.z;
          boss.telegraphAngle = Math.atan2(toPlayerZ, toPlayerX);
          if (atk.kind === 'circle_aoe') {
            boss.telegraphZones = [{ x: boss.targetX, z: boss.targetZ, radius: atk.widthOrAngle }];
          } else if (atk.kind === 'thorn_burst') {
            boss.telegraphZones = [
              { x: boss.targetX, z: boss.targetZ, radius: atk.widthOrAngle },
              {
                x: clamp(boss.targetX - 3.2, -room.halfWidth + 2, room.halfWidth - 2),
                z: clamp(boss.targetZ - 2.0, -room.halfDepth + 2, room.halfDepth - 2),
                radius: atk.widthOrAngle,
              },
              {
                x: clamp(boss.targetX + 3.2, -room.halfWidth + 2, room.halfWidth - 2),
                z: clamp(boss.targetZ + 2.0, -room.halfDepth + 2, room.halfDepth - 2),
                radius: atk.widthOrAngle,
              },
            ];
          } else if (atk.kind === 'ring_barrage' || atk.kind === 'summon') {
            boss.telegraphZones = [{ x: boss.x, z: boss.z, radius: atk.widthOrAngle }];
          } else if (atk.kind === 'bone_spear_volley') {
            boss.telegraphZones = [
              { x: boss.targetX, z: boss.targetZ, radius: 1.2 },
              {
                x: clamp(boss.targetX + Math.cos(boss.telegraphAngle + 0.35) * 3.0, -room.halfWidth + 2, room.halfWidth - 2),
                z: clamp(boss.targetZ + Math.sin(boss.telegraphAngle + 0.35) * 3.0, -room.halfDepth + 2, room.halfDepth - 2),
                radius: 1.2,
              },
              {
                x: clamp(boss.targetX + Math.cos(boss.telegraphAngle - 0.35) * 3.0, -room.halfWidth + 2, room.halfWidth - 2),
                z: clamp(boss.targetZ + Math.sin(boss.telegraphAngle - 0.35) * 3.0, -room.halfDepth + 2, room.halfDepth - 2),
                radius: 1.2,
              },
            ];
          } else if (atk.kind === 'crypt_collapse') {
            boss.telegraphZones = world.hazards
              .filter((h) => h.kind === 'collapsing_tile' && h.phase === 'dormant')
              .slice(0, 2)
              .map((h) => ({ x: h.x, z: h.z, radius: h.radius }));
          } else {
            boss.telegraphZones = [];
          }
        }
      } else if (boss.beat === 'telegraph') {
        if (boss.beatTimer <= 0) {
          boss.beat = 'hold';
          boss.beatTimer = atk.beats.holdMs / 1000;
        }
      } else if (boss.beat === 'hold') {
        if (boss.beatTimer <= 0) {
          boss.beat = 'hit';
          boss.beatTimer = atk.beats.hitMs / 1000;
        }
      } else if (boss.beat === 'hit') {
        if (atk.kind === 'line_charge') {
          const spd = atk.dashSpeed ?? 18;
          boss.vx = Math.cos(boss.telegraphAngle) * spd;
          boss.vz = Math.sin(boss.telegraphAngle) * spd;
          if (!boss.attackApplied && distToPlayer <= boss.radius + player.radius + 0.5) {
            boss.attackApplied = true;
            resolveBossHitOnPlayer(player.x, player.z, atk.damage, atk.knockback, atk.parryPostureBonus);
          }
        } else if (!boss.attackApplied) {
          boss.attackApplied = true;
          if (atk.kind === 'circle_aoe' || atk.kind === 'thorn_burst') {
            for (const z of boss.telegraphZones) {
              if (Math.hypot(player.x - z.x, player.z - z.z) <= z.radius + player.radius * 0.6) {
                resolveBossHitOnPlayer(z.x, z.z, atk.damage, atk.knockback, atk.parryPostureBonus);
                break;
              }
            }
          } else if (atk.kind === 'cone_sweep') {
            const halfCone = ((atk.widthOrAngle * Math.PI) / 180) * 0.5;
            const angleToP = Math.atan2(toPlayerZ, toPlayerX);
            if (
              distToPlayer <= atk.range + player.radius &&
              Math.abs(wrapAngle(angleToP - boss.telegraphAngle)) <= halfCone
            ) {
              resolveBossHitOnPlayer(player.x, player.z, atk.damage, atk.knockback, atk.parryPostureBonus);
            }
          } else if (atk.kind === 'ring_barrage') {
            const count = atk.projectileCount ?? 10;
            const spd = atk.projectileSpeed ?? 9.5;
            for (let pIdx = 0; pIdx < count; pIdx++) {
              const ang = (pIdx / count) * Math.PI * 2 + boss.attackIndex * 0.25;
              spawnProjectileFromActor(
                world,
                {
                  team: 'enemy',
                  originX: boss.x + Math.cos(ang) * (boss.radius + 0.2),
                  originZ: boss.z + Math.sin(ang) * (boss.radius + 0.2),
                  weaponId: atk.id,
                  stepIndex: 0,
                  stepName: atk.name,
                  angle: ang,
                  speed: spd,
                  radius: 0.34,
                  lifetimeSec: 2.0,
                  baseDamage: atk.damage,
                  damageMultiplier: 1.0,
                  knockback: atk.knockback,
                  hitstopTier: 'medium',
                  critChance: 0,
                  isCounter: false,
                  color: '#FFE066',
                  trailColor: '#FF7B4A',
                },
                result
              );
            }
          } else if (atk.kind === 'summon') {
            const aliveMinions = world.enemies.filter((e) => e.aiState !== 'dead').length;
            if (aliveMinions < 4) {
              const count = atk.summonCount ?? 2;
              for (let sIdx = 0; sIdx < count; sIdx++) {
                const pos = findSafeSpawnPosition(
                  room,
                  player.x,
                  player.z,
                  [{ x: boss.x, z: boss.z }],
                  0.45,
                  SAFE_SPAWN_MIN_PLAYER_DIST,
                  rng
                );
                world.pendingSpawns.push({
                  id: `spawn_${world.nextEnemyId++}`,
                  archetypeId:
                    atk.summonArchetypeId ??
                    getBiome(def.biomeId)?.enemyPool[0] ??
                    'thorn_sprite',
                  x: pos.x,
                  z: pos.z,
                  delayRemainingSec: SPAWN_POOF_DELAY_SEC,
                  maxDelaySec: SPAWN_POOF_DELAY_SEC,
                  ownerSummonerId: boss.id,
                });
                result.spawnPoofStarted.push(pos);
              }
            }
          } else if (atk.kind === 'bone_spear_volley') {
            const count = atk.projectileCount ?? 3;
            const spd = atk.projectileSpeed ?? 13.5;
            const spread = 0.24;
            for (let pIdx = 0; pIdx < count; pIdx++) {
              const offset = (pIdx - (count - 1) * 0.5) * spread;
              const ang = boss.telegraphAngle + offset;
              spawnProjectileFromActor(
                world,
                {
                  team: 'enemy',
                  originX: boss.x + Math.cos(ang) * (boss.radius + 0.25),
                  originZ: boss.z + Math.sin(ang) * (boss.radius + 0.25),
                  weaponId: atk.id,
                  stepIndex: 0,
                  stepName: atk.name,
                  angle: ang,
                  speed: spd,
                  radius: 0.36,
                  lifetimeSec: 1.8,
                  baseDamage: atk.damage,
                  damageMultiplier: 1.0,
                  knockback: atk.knockback,
                  hitstopTier: 'medium',
                  critChance: 0,
                  isCounter: false,
                  color: '#E8DFCA',
                  trailColor: '#76F7B4',
                },
                result
              );
            }
          } else if (atk.kind === 'crypt_collapse') {
            // Trigger collapsing tiles in telegraphed pattern while leaving a safe path
            for (const tz of boss.telegraphZones) {
              const hz = world.hazards.find(
                (h) => h.kind === 'collapsing_tile' && Math.hypot(h.x - tz.x, h.z - tz.z) < 0.5
              );
              if (hz && hz.phase === 'dormant') {
                hz.phase = 'telegraph';
                hz.timer = 0.75;
              }
            }
          }
        }

        if (boss.beatTimer <= 0) {
          boss.vx = 0;
          boss.vz = 0;
          boss.beat = 'aftermath';
          boss.beatTimer = Math.max(
            def.minRecoveryMs / 1000,
            (atk.beats.aftermathMs / 1000) * phaseSpec.cadenceMultiplier
          );
          boss.telegraphZones = [];
        }
      } else if (boss.beat === 'aftermath') {
        boss.vx = damp(boss.vx, 0, 12, dt);
        boss.vz = damp(boss.vz, 0, 12, dt);
        if (boss.beatTimer <= 0) {
          boss.state = 'recover';
          boss.beat = 'none';
          boss.activeAttackId = null;
          boss.attackCooldown = Math.max(
            def.minRecoveryMs / 1000,
            (atk.beats.aftermathMs / 1000) * phaseSpec.cadenceMultiplier
          );
        }
      }
    }
  }

  // Update Boss Orbiters (Bone Regent Phase 2): orbit & fire parryable wisps
  if (
    boss.orbiters.length > 0 &&
    boss.state !== 'intro' &&
    boss.state !== 'dying' &&
    boss.state !== 'dead'
  ) {
    for (const orb of boss.orbiters) {
      if (orb.hp <= 0) continue;
      orb.angle = wrapAngle(orb.angle + 1.35 * dt);
      orb.x = boss.x + Math.cos(orb.angle) * 2.75;
      orb.z = boss.z + Math.sin(orb.angle) * 2.75;
      orb.fireTimer -= dt;
      if (orb.fireTimer <= 0) {
        orb.fireTimer = 3.1;
        const aimAng = Math.atan2(player.z - orb.z, player.x - orb.x);
        spawnProjectileFromActor(
          world,
          {
            team: 'enemy',
            originX: orb.x,
            originZ: orb.z,
            weaponId: 'orbiter_wisp',
            stepIndex: 0,
            stepName: 'Skull Wisp',
            angle: aimAng,
            speed: 7.4,
            radius: 0.34,
            lifetimeSec: 2.8,
            baseDamage: 1,
            damageMultiplier: 1.0,
            knockback: 4.5,
            hitstopTier: 'light',
            critChance: 0,
            isCounter: false,
            color: '#66F2FF',
            trailColor: '#76F7B4',
          },
          result
        );
      }
    }
  }

  boss.x += boss.vx * dt;
  boss.z += boss.vz * dt;
  const maxBx = room.halfWidth - boss.radius - 0.5;
  const maxBz = room.halfDepth - boss.radius - 0.5;
  boss.x = clamp(boss.x, -maxBx, maxBx);
  boss.z = clamp(boss.z, -maxBz, maxBz);
}
