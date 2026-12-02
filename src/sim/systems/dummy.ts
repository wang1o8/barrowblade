import { clamp, damp, dampAngle } from '../../core/math';
import type { DummyDefinition } from '../../data/dummies';
import type { RoomTemplate } from '../../data/rooms';
import { hasActiveKnockbackTracker, registerKnockbackTracker } from '../../game/encounter';
import {
  applyHitstop,
  computeHitFeel,
  evaluateDefenseOutcome,
  pushDefenseEventLog,
  pushHitLog,
  type CombatFeelTuners,
  type HitstopTier,
} from '../../systems/combat/feel';
import { DUMMY_KO_RESPAWN_SEC } from '../constants';
import type { DummySimState, PlayerSimState, SimStepResult, SimulationWorld } from '../types';
import { applyDamageToPlayer, recordWeaponDpsSample } from './damage';
import { resolveRoomBoundsAndStatic } from './roomBounds';

export function createDummySimState(def: DummyDefinition): DummySimState {
  return {
    id: def.id,
    name: def.name,
    weightClass: def.weightClass,
    x: def.spawnX,
    z: def.spawnZ,
    prevX: def.spawnX,
    prevZ: def.spawnZ,
    vx: 0,
    vz: 0,
    homeX: def.spawnX,
    homeZ: def.spawnZ,
    radius: def.radius,
    hp: def.maxHp,
    maxHp: def.maxHp,
    facingAngle: Math.PI / 2,
    hitstopTimer: 0,
    hitFlashTimer: 0,
    squashPulse: 0,
    knockbackTrackId: 0,
    knockbackTrackStartX: def.spawnX,
    knockbackTrackStartZ: def.spawnZ,
    knockbackTrackTimer: 0,
    knockbackMaxDist: 0,
    attacksWithTelegraph: def.attacksWithTelegraph,
    aiState: 'idle',
    aiTimer: def.attacksWithTelegraph ? 1.2 : 0,
    attackInterval: def.attackIntervalSec,
    telegraphDuration: def.telegraphDurationSec,
    attackDamage: def.attackDamage,
    attackRange: def.attackRange,
    perfectDodgeTriggeredThisSwing: false,
    bodyColor: def.bodyColor,
    trimColor: def.trimColor,
  };
}

export function resolveDummySeparation(player: PlayerSimState, dummies: DummySimState[]): void {
  for (let i = 0; i < dummies.length; i++) {
    const d = dummies[i];
    if (d.aiState === 'ko') continue;

    if (player.dashIFrameRemaining <= 0) {
      const dx = player.x - d.x;
      const dz = player.z - d.z;
      const minDist = player.radius + d.radius * 0.9;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = (minDist - dist) / dist;
        player.x += dx * push * 0.65;
        player.z += dz * push * 0.65;
      }
    }

    for (let j = i + 1; j < dummies.length; j++) {
      const o = dummies[j];
      if (o.aiState === 'ko') continue;
      const dx = o.x - d.x;
      const dz = o.z - d.z;
      const minDist = d.radius + o.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = ((minDist - dist) / dist) * 0.5;
        d.x -= dx * push;
        d.z -= dz * push;
        o.x += dx * push;
        o.z += dz * push;
      }
    }
  }
}

export function applyHitToDummy(params: {
  world: SimulationWorld;
  dummy: DummySimState;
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
    dummy: d,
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
  const isBramFinisher =
    player.characterId === 'cobalt_warden' && (isFinisherOverride ?? stepIndex >= 2);
  const effectiveKb = isBramFinisher ? baseKnockback * 1.2 : baseKnockback;

  const isCrit = rng() < critChance;
  const feel = computeHitFeel({
    stepIndex,
    baseDamage,
    damageMultiplier,
    baseKnockback: effectiveKb,
    targetWeightClass: d.weightClass,
    isCrit,
    isCounter,
    tuners,
    weaponId,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
  });

  d.hp = Math.max(0, d.hp - feel.damage);
  d.hitFlashTimer = 0.065;
  d.squashPulse = stepIndex >= 2 || isFinisherOverride ? 1.0 : 0.65;

  // Clamp knockback impulse speed so dummies never tunnel through walls
  const clampedImpulse = clamp(feel.knockback, 0, 18.0);
  d.vx = clamp(d.vx + dirX * clampedImpulse, -20, 20);
  d.vz = clamp(d.vz + dirZ * clampedImpulse, -20, 20);

  const hsSec = feel.hitstopMs / 1000;
  player.hitstopTimer = applyHitstop(player.hitstopTimer, hsSec);
  d.hitstopTimer = applyHitstop(d.hitstopTimer, hsSec);

  const killed = d.hp <= 0;
  if (killed) {
    d.aiState = 'ko';
    d.aiTimer = DUMMY_KO_RESPAWN_SEC;
  }

  if (isCounter) {
    player.counterBuffTimer = 0;
  }

  // Lyra passive: Spellflow refunds energy on hit
  if (player.characterId === 'astral_weaver' && player.spellflowTimer > 0) {
    player.energy = Math.min(player.maxEnergy, player.energy + 4);
  }

  recordWeaponDpsSample(world, weaponId, feel.damage);

  const entryId = world.nextHitId++;
  pushHitLog(world.hitLog, {
    id: entryId,
    timeSec: Number(world.simTimeSec.toFixed(2)),
    weaponId,
    targetName: d.name,
    weightClass: d.weightClass,
    stepName,
    damage: feel.damage,
    isCrit,
    isCounter,
    hitstopMs: feel.hitstopMs,
    knockback: feel.knockback,
    distanceTravelled: 0,
    shakeTrauma: Number(feel.shakeTrauma.toFixed(2)),
  });

  // Register per-target knockback tracker (settles at velocity ~0 or 0.6s, including AoE targets)
  registerKnockbackTracker(world.knockbackTrackers, entryId, 'dummy', d.id, d.x, d.z);

  result.hitsDealt.push({
    weaponId,
    targetId: d.id,
    targetName: d.name,
    weightClass: d.weightClass,
    stepIndex,
    stepName,
    x: d.x,
    z: d.z,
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

export function stepDummies(
  world: SimulationWorld,
  room: RoomTemplate,
  dt: number,
  tuners: CombatFeelTuners,
  result: SimStepResult
): void {
  const player = world.player;

  for (let i = 0; i < world.dummies.length; i++) {
    const d = world.dummies[i];
    d.prevX = d.x;
    d.prevZ = d.z;

    if (d.hitFlashTimer > 0) d.hitFlashTimer = Math.max(0, d.hitFlashTimer - dt);
    if (d.squashPulse > 0) d.squashPulse = Math.max(0, d.squashPulse - dt * 5.0);

    if (d.hitstopTimer > 0) {
      d.hitstopTimer = Math.max(0, d.hitstopTimer - dt);
      continue;
    }

    if (d.aiState === 'ko') {
      d.aiTimer -= dt;
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      d.vx = damp(d.vx, 0, 10, dt);
      d.vz = damp(d.vz, 0, 10, dt);
      resolveRoomBoundsAndStatic(d, room);

      if (d.aiTimer <= 0) {
        d.hp = d.maxHp;
        d.x = d.homeX;
        d.z = d.homeZ;
        d.prevX = d.homeX;
        d.prevZ = d.homeZ;
        d.vx = 0;
        d.vz = 0;
        d.aiState = 'idle';
        d.aiTimer = d.attacksWithTelegraph ? 1.4 : 0;
        d.squashPulse = 0.85;
        result.dummyRespawned = { id: d.id, x: d.x, z: d.z };
      }
      continue;
    }

    const trackingKnockback = hasActiveKnockbackTracker(world.knockbackTrackers, 'dummy', d.id);
    const springStrength = trackingKnockback
      ? 0.05
      : d.aiState === 'stagger'
      ? 0.5
      : 3.2;
    const toHomeX = d.homeX - d.x;
    const toHomeZ = d.homeZ - d.z;
    d.vx += toHomeX * springStrength * dt;
    d.vz += toHomeZ * springStrength * dt;
    d.vx = damp(d.vx, 0, 9.5, dt);
    d.vz = damp(d.vz, 0, 9.5, dt);

    d.x += d.vx * dt;
    d.z += d.vz * dt;
    resolveRoomBoundsAndStatic(d, room);

    // Sparring Dummy AI State Machine
    if (d.attacksWithTelegraph) {
      const toPlayerX = player.x - d.x;
      const toPlayerZ = player.z - d.z;
      const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);

      if (d.aiState === 'idle') {
        d.facingAngle = dampAngle(d.facingAngle, Math.atan2(toPlayerZ, toPlayerX), 8, dt);
        d.aiTimer -= dt;
        if (d.aiTimer <= 0 && distToPlayer <= d.attackRange + 1.8) {
          d.aiState = 'telegraph';
          d.aiTimer = d.telegraphDuration;
          d.perfectDodgeTriggeredThisSwing = false;
          result.telegraphStarted = {
            id: d.id,
            x: d.x,
            z: d.z,
            range: d.attackRange,
          };
        } else if (d.aiTimer <= 0) {
          d.aiTimer = 0.35;
        }
      } else if (d.aiState === 'telegraph') {
        d.facingAngle = dampAngle(d.facingAngle, Math.atan2(toPlayerZ, toPlayerX), 10, dt);
        d.aiTimer -= dt;
        if (d.aiTimer <= 0) {
          d.aiState = 'attack';
          d.aiTimer = 0.14;

          if (distToPlayer <= d.attackRange + player.radius) {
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
              const parryHsSec = tuners.hitstopParryMs / 1000;
              player.hitstopTimer = applyHitstop(player.hitstopTimer, parryHsSec);
              d.hitstopTimer = applyHitstop(d.hitstopTimer, parryHsSec);
              d.aiState = 'stagger';
              d.aiTimer = 1.2;
              d.vx -= dirX * 5.2;
              d.vz -= dirZ * 5.2;
              player.parryWindowTimer = 0;
              player.counterBuffTimer = 3.0;
              player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.35);

              pushDefenseEventLog(world.eventLog, {
                id: world.nextEventId++,
                timeSec: Number(world.simTimeSec.toFixed(2)),
                type: 'PARRY',
                attacker: d.name,
                result: '0 dmg · Stun 1.2s · Counter +60%',
              });

              result.defenseEvent = {
                outcome: 'parry',
                attackerId: d.id,
                x: player.x,
                z: player.z,
                damageTaken: 0,
                dirX,
                dirZ,
              };
            } else if (outcome === 'perfect_dodge') {
              d.perfectDodgeTriggeredThisSwing = true;

              pushDefenseEventLog(world.eventLog, {
                id: world.nextEventId++,
                timeSec: Number(world.simTimeSec.toFixed(2)),
                type: 'PERFECT_DODGE',
                attacker: d.name,
                result: `0 dmg · Slow-mo ${tuners.perfectDodgeSlowMoScale}x`,
              });

              result.defenseEvent = {
                outcome: 'perfect_dodge',
                attackerId: d.id,
                x: player.x,
                z: player.z,
                damageTaken: 0,
                dirX,
                dirZ,
              };
            } else if (outcome === 'dodge') {
              result.defenseEvent = {
                outcome: 'dodge',
                attackerId: d.id,
                x: player.x,
                z: player.z,
                damageTaken: 0,
                dirX,
                dirZ,
              };
            } else if (player.iFrameTimer <= 0) {
              const rawDmg = d.attackDamage;
              const dmg =
                outcome === 'guard'
                  ? Math.max(1, Math.round(rawDmg * (1 - tuners.guardDamageReduction)))
                  : rawDmg;
              applyDamageToPlayer(world, dmg, room, result);
              player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.38);
              player.vx += dirX * (outcome === 'guard' ? 4.0 : 7.5);
              player.vz += dirZ * (outcome === 'guard' ? 4.0 : 7.5);

              if (outcome === 'guard') {
                pushDefenseEventLog(world.eventLog, {
                  id: world.nextEventId++,
                  timeSec: Number(world.simTimeSec.toFixed(2)),
                  type: 'GUARD_BLOCK',
                  attacker: d.name,
                  result: `Blocked (${dmg} dmg taken, -50%)`,
                });
              }

              result.defenseEvent = {
                outcome,
                attackerId: d.id,
                x: player.x,
                z: player.z,
                damageTaken: dmg,
                dirX,
                dirZ,
              };
            }
          }
        }
      } else if (d.aiState === 'attack') {
        d.aiTimer -= dt;
        if (!d.perfectDodgeTriggeredThisSwing && player.dashIFrameRemaining > 0) {
          if (distToPlayer <= d.attackRange + player.radius) {
            const outcome = evaluateDefenseOutcome({
              parryWindowRemainingSec: player.parryWindowTimer,
              guardHeld: player.guardHeld,
              dashIFrameRemainingSec: player.dashIFrameRemaining,
              dashIFrameElapsedSec: player.dashIFrameElapsed,
              tuners,
            });
            if (outcome === 'perfect_dodge') {
              d.perfectDodgeTriggeredThisSwing = true;
              const dirX = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 0;
              const dirZ = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 1;

              pushDefenseEventLog(world.eventLog, {
                id: world.nextEventId++,
                timeSec: Number(world.simTimeSec.toFixed(2)),
                type: 'PERFECT_DODGE',
                attacker: d.name,
                result: `0 dmg · Slow-mo ${tuners.perfectDodgeSlowMoScale}x`,
              });

              result.defenseEvent = {
                outcome: 'perfect_dodge',
                attackerId: d.id,
                x: player.x,
                z: player.z,
                damageTaken: 0,
                dirX,
                dirZ,
              };
            }
          }
        }
        if (d.aiTimer <= 0) {
          d.aiState = 'recover';
          d.aiTimer = Math.max(0.6, d.attackInterval - d.telegraphDuration);
        }
      } else if (d.aiState === 'recover' || d.aiState === 'stagger') {
        d.aiTimer -= dt;
        if (d.aiTimer <= 0) {
          d.aiState = 'idle';
          d.aiTimer = 0.45;
        }
      }
    }
  }

  resolveDummySeparation(player, world.dummies);
}
