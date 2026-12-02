import type { CharacterDefinition } from '../../data/characters';
import type { RoomTemplate } from '../../data/rooms';
import { computeDashPlan } from '../../systems/combat/dash';
import type { CombatFeelTuners } from '../../systems/combat/feel';
import type { SimStepResult, SimulationWorld } from '../types';
import { applyHitToBoss } from './boss';
import { applyHitToDummy } from './dummy';
import { applyHitToEnemy } from './enemy';

export function stepPlayerDash(params: {
  world: SimulationWorld;
  room: RoomTemplate;
  dt: number;
  charDef: CharacterDefinition;
  tuners: CombatFeelTuners;
  rng: () => number;
  result: SimStepResult;
}): boolean {
  const { world, room, dt, charDef, tuners, rng, result } = params;
  const player = world.player;

  const canDash =
    player.dashTimer <= 0 &&
    player.dashCooldownTimer <= 0 &&
    (player.attackPhase === 'none' ||
      player.attackPhase === 'recovery' ||
      player.attackPhase === 'follow_through');

  if (canDash && player.dashBufferTimer > 0) {
    player.dashBufferTimer = 0;
    player.attackPhase = 'none';
    player.chargeTimer = 0;

    const plan = computeDashPlan({
      playerX: player.x,
      playerZ: player.z,
      playerRadius: player.radius,
      moveX: player.dashBufferedMoveX,
      moveZ: player.dashBufferedMoveZ,
      aimAngle: player.dashBufferedAimAngle,
      baseDistance: charDef.dash.distance,
      baseDurationSec: charDef.dash.durationSec,
      baseRecoverySec: charDef.dash.recoverySec,
      backstepOverride: charDef.dash.backstep,
      room,
    });

    player.dashDirMode = plan.mode;
    player.dashDirX = plan.dirX;
    player.dashDirZ = plan.dirZ;
    player.dashTimer = plan.durationSec;
    player.dashSpeed = plan.durationSec > 0 ? plan.distance / plan.durationSec : 0;
    player.dashCooldownTimer = plan.recoverySec;
    player.dashIFrameRemaining = tuners.dashIFrameMs / 1000;
    player.dashIFrameElapsed = 0;
    player.afterimageSpawnAccum = 0.032;
    player.dashBashHitTargets.clear();

    player.backstepRayStartX = plan.rayStartX;
    player.backstepRayStartZ = plan.rayStartZ;
    player.backstepRayEndX = plan.rayEndX;
    player.backstepRayEndZ = plan.rayEndZ;
    player.backstepRayBlocked = plan.rayBlocked;

    if (plan.mode === 'MOVE') {
      player.facingAngle = Math.atan2(plan.dirZ, plan.dirX);
    } else {
      player.facingAngle = player.dashBufferedAimAngle;
    }
    player.state = 'dash';

    if (charDef.dash.mechanic === 'phase_step') {
      player.spellflowTimer = 3.0;
    }

    // Shield-bash backstep special: guarded shove back to close foes in front
    if (
      charDef.dash.mechanic === 'shield_bash' &&
      plan.mode === 'BACKSTEP' &&
      charDef.dash.backstep.specialBehavior === 'guarded_shove_back'
    ) {
      for (const d of world.dummies) {
        if (d.aiState === 'ko') continue;
        const dx = d.x - player.x;
        const dz = d.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 1.85 + d.radius) {
          player.dashBashHitTargets.add(d.id);
          const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
          const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
          applyHitToDummy({
            world,
            dummy: d,
            weaponId: player.weaponId,
            stepIndex: 0,
            stepName: 'Shield Shove',
            baseDamage: 7,
            damageMultiplier: 1.0,
            baseKnockback: 4.4,
            hitstopTierOverride: 'light',
            critChance: charDef.stats.critChance,
            isCounter: false,
            dirX,
            dirZ,
            tuners,
            rng,
            result,
          });
        }
      }
      for (const e of world.enemies) {
        if (e.aiState === 'dead') continue;
        const dx = e.x - player.x;
        const dz = e.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 1.85 + e.radius) {
          player.dashBashHitTargets.add(e.id);
          const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
          const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
          applyHitToEnemy({
            world,
            enemy: e,
            hitOriginX: player.x,
            hitOriginZ: player.z,
            weaponId: player.weaponId,
            stepIndex: 0,
            stepName: 'Shield Shove',
            baseDamage: 7,
            damageMultiplier: 1.0,
            baseKnockback: 4.4,
            hitstopTierOverride: 'light',
            critChance: charDef.stats.critChance,
            isCounter: false,
            dirX,
            dirZ,
            tuners,
            rng,
            result,
          });
        }
      }
      if (
        world.boss &&
        world.boss.state !== 'dead' &&
        !player.dashBashHitTargets.has(world.boss.id)
      ) {
        const b = world.boss;
        const dx = b.x - player.x;
        const dz = b.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 1.85 + b.radius) {
          player.dashBashHitTargets.add(b.id);
          const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
          const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
          applyHitToBoss({
            world,
            boss: b,
            weaponId: player.weaponId,
            stepIndex: 0,
            stepName: 'Shield Shove',
            baseDamage: 7,
            damageMultiplier: 1.0,
            baseKnockback: 4.4,
            hitstopTierOverride: 'light',
            critChance: charDef.stats.critChance,
            isCounter: false,
            dirX,
            dirZ,
            tuners,
            rng,
            result,
          });
        }
      }
    }

    result.dashStarted = {
      x: player.x,
      z: player.z,
      angle: player.facingAngle,
      mechanic: charDef.dash.mechanic,
      mode: plan.mode,
    };
  }

  if (player.dashTimer > 0) {
    player.dashTimer = Math.max(0, player.dashTimer - dt);
    player.vx = player.dashDirX * player.dashSpeed;
    player.vz = player.dashDirZ * player.dashSpeed;
    player.state = 'dash';

    const trailRate = charDef.dash.mechanic === 'phase_step' ? 0.022 : 0.035;
    player.afterimageSpawnAccum += dt;
    if (player.afterimageSpawnAccum >= trailRate) {
      player.afterimageSpawnAccum = 0;
      result.afterimageSpawned = {
        x: player.x,
        z: player.z,
        facingAngle: player.facingAngle,
        colorHex: charDef.dash.mechanic === 'phase_step' ? 0x62f2ff : 0x4fb3ff,
      };
    }

    // Bram Shield Bash forward collision bash
    if (charDef.dash.mechanic === 'shield_bash' && player.dashDirMode === 'MOVE') {
      for (const d of world.dummies) {
        if (d.aiState === 'ko' || player.dashBashHitTargets.has(d.id)) continue;
        const dx = d.x - player.x;
        const dz = d.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= player.radius + d.radius + 0.55) {
          player.dashBashHitTargets.add(d.id);
          const dirX = dist > 0.001 ? dx / dist : player.dashDirX;
          const dirZ = dist > 0.001 ? dz / dist : player.dashDirZ;
          d.aiState = 'stagger';
          d.aiTimer = 0.55;
          applyHitToDummy({
            world,
            dummy: d,
            weaponId: player.weaponId,
            stepIndex: 1,
            stepName: 'Shield Bash',
            baseDamage: 10,
            damageMultiplier: 1.0,
            baseKnockback: 6.2,
            hitstopTierOverride: 'medium',
            critChance: charDef.stats.critChance,
            isCounter: false,
            dirX,
            dirZ,
            tuners,
            rng,
            result,
          });
        }
      }
      for (const e of world.enemies) {
        if (e.aiState === 'dead' || player.dashBashHitTargets.has(e.id)) continue;
        const dx = e.x - player.x;
        const dz = e.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= player.radius + e.radius + 0.55) {
          player.dashBashHitTargets.add(e.id);
          const dirX = dist > 0.001 ? dx / dist : player.dashDirX;
          const dirZ = dist > 0.001 ? dz / dist : player.dashDirZ;
          world.attackTokens.delete(e.id);
          e.aiState = 'stagger';
          e.aiTimer = 0.55;
          applyHitToEnemy({
            world,
            enemy: e,
            hitOriginX: player.x,
            hitOriginZ: player.z,
            weaponId: player.weaponId,
            stepIndex: 1,
            stepName: 'Shield Bash',
            baseDamage: 10,
            damageMultiplier: 1.0,
            baseKnockback: 6.2,
            hitstopTierOverride: 'medium',
            critChance: charDef.stats.critChance,
            isCounter: false,
            dirX,
            dirZ,
            tuners,
            rng,
            result,
          });
        }
      }
    }
    return true;
  }

  return false;
}
