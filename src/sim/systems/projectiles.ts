import type { RoomTemplate } from '../../data/rooms';
import {
  applyHitstop,
  evaluateDefenseOutcome,
  pushDefenseEventLog,
  type CombatFeelTuners,
} from '../../systems/combat/feel';
import type { SimStepResult, SimulationWorld } from '../types';
import { applyHitToBoss } from './boss';
import { applyDamageToPlayer } from './damage';
import { applyHitToDestructible } from './destructibles';
import { applyHitToDummy } from './dummy';
import { applyHitToEnemy } from './enemy';

export function stepProjectiles(
  world: SimulationWorld,
  room: RoomTemplate,
  dt: number,
  tuners: CombatFeelTuners,
  rng: () => number,
  result: SimStepResult
): void {
  const player = world.player;

  for (let i = world.projectiles.length - 1; i >= 0; i--) {
    const proj = world.projectiles[i];
    if (!proj.active) {
      world.projectiles.splice(i, 1);
      continue;
    }
    proj.prevX = proj.x;
    proj.prevZ = proj.z;
    proj.x += proj.vx * dt;
    proj.z += proj.vz * dt;
    proj.lifeRemaining -= dt;

    let hitSomething = false;

    if (proj.team === 'player') {
      for (const d of world.dummies) {
        if (d.aiState === 'ko') continue;
        const dx = d.x - proj.x;
        const dz = d.z - proj.z;
        const minDist = proj.radius + d.radius;
        if (dx * dx + dz * dz <= minDist * minDist) {
          const mag = Math.hypot(proj.vx, proj.vz);
          const dirX = mag > 0.001 ? proj.vx / mag : 1;
          const dirZ = mag > 0.001 ? proj.vz / mag : 0;
          applyHitToDummy({
            world,
            dummy: d,
            weaponId: proj.sourceWeaponId,
            stepIndex: proj.stepIndex,
            stepName: proj.stepName,
            baseDamage: proj.baseDamage,
            damageMultiplier: proj.damageMultiplier,
            baseKnockback: proj.knockback,
            hitstopTierOverride: proj.hitstopTier,
            critChance: proj.critChance,
            isCounter: proj.isCounter,
            dirX,
            dirZ,
            tuners,
            rng,
            result,
          });
          hitSomething = true;
          break;
        }
      }

      if (!hitSomething) {
        for (const e of world.enemies) {
          if (e.aiState === 'dead') continue;
          const dx = e.x - proj.x;
          const dz = e.z - proj.z;
          const minDist = proj.radius + e.radius;
          if (dx * dx + dz * dz <= minDist * minDist) {
            const mag = Math.hypot(proj.vx, proj.vz);
            const dirX = mag > 0.001 ? proj.vx / mag : 1;
            const dirZ = mag > 0.001 ? proj.vz / mag : 0;
            applyHitToEnemy({
              world,
              enemy: e,
              hitOriginX: proj.prevX,
              hitOriginZ: proj.prevZ,
              weaponId: proj.sourceWeaponId,
              stepIndex: proj.stepIndex,
              stepName: proj.stepName,
              baseDamage: proj.baseDamage,
              damageMultiplier: proj.damageMultiplier,
              baseKnockback: proj.knockback,
              hitstopTierOverride: proj.hitstopTier,
              critChance: proj.critChance,
              isCounter: proj.isCounter,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
            hitSomething = true;
            break;
          }
        }
      }

      if (!hitSomething && world.boss && world.boss.state !== 'dead') {
        const b = world.boss;
        const dx = b.x - proj.x;
        const dz = b.z - proj.z;
        const minDist = proj.radius + b.radius;
        if (dx * dx + dz * dz <= minDist * minDist) {
          const mag = Math.hypot(proj.vx, proj.vz);
          const dirX = mag > 0.001 ? proj.vx / mag : 1;
          const dirZ = mag > 0.001 ? proj.vz / mag : 0;
          applyHitToBoss({
            world,
            boss: b,
            attackInstanceId: proj.attackInstanceId,
            weaponId: proj.sourceWeaponId,
            stepIndex: proj.stepIndex,
            stepName: proj.stepName,
            baseDamage: proj.baseDamage,
            damageMultiplier: proj.damageMultiplier,
            baseKnockback: proj.knockback,
            hitstopTierOverride: proj.hitstopTier,
            critChance: proj.critChance,
            isCounter: proj.isCounter,
            dirX,
            dirZ,
            tuners,
            rng,
            result,
          });
          hitSomething = true;
        }
      }

      if (!hitSomething) {
        for (const ds of world.destructibles) {
          if (ds.broken) continue;
          const dx = ds.x - proj.x;
          const dz = ds.z - proj.z;
          const minDist = proj.radius + ds.radius;
          if (dx * dx + dz * dz <= minDist * minDist) {
            const dmg = Math.max(1, Math.round(proj.baseDamage * proj.damageMultiplier));
            applyHitToDestructible(world, ds, dmg, rng, result);
            hitSomething = true;
            break;
          }
        }
      }
    } else {
      // Enemy projectile colliding with player
      const dx = player.x - proj.x;
      const dz = player.z - proj.z;
      const minDist = proj.radius + player.radius;
      if (dx * dx + dz * dz <= minDist * minDist) {
        const outcome = evaluateDefenseOutcome({
          parryWindowRemainingSec: player.parryWindowTimer,
          guardHeld: player.guardHeld,
          dashIFrameRemainingSec: player.dashIFrameRemaining,
          dashIFrameElapsedSec: player.dashIFrameElapsed,
          tuners,
        });
        const mag = Math.hypot(proj.vx, proj.vz);
        const dirX = mag > 0.001 ? proj.vx / mag : 0;
        const dirZ = mag > 0.001 ? proj.vz / mag : 1;
        const sourceEnemy = world.enemies.find((en) => en.id === proj.ownerEnemyId);
        const attackerName = sourceEnemy?.name ?? 'Enemy Bolt';

        if (outcome === 'parry') {
          // Parrying an orbiter wisp shatters one living Bone Regent orbiter!
          if (proj.sourceWeaponId === 'orbiter_wisp' && world.boss) {
            const liveOrb = world.boss.orbiters.find((o) => o.hp > 0);
            if (liveOrb) liveOrb.hp = 0;
          }
          // Reflect enemy projectile back cleanly!
          const parryHsSec = tuners.hitstopParryMs / 1000;
          player.hitstopTimer = applyHitstop(player.hitstopTimer, parryHsSec);
          player.parryWindowTimer = 0;
          player.counterBuffTimer = 3.0;
          player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.3);

          const speed = Math.max(14, mag * 1.65);
          let rx = -dirX;
          let rz = -dirZ;
          if (sourceEnemy && sourceEnemy.aiState !== 'dead') {
            const tx = sourceEnemy.x - proj.x;
            const tz = sourceEnemy.z - proj.z;
            const td = Math.hypot(tx, tz);
            if (td > 0.01) {
              rx = tx / td;
              rz = tz / td;
            }
          }
          proj.team = 'player';
          proj.vx = rx * speed;
          proj.vz = rz * speed;
          proj.sourceWeaponId = player.weaponId;
          proj.stepName = 'Parry Reflect';
          proj.baseDamage = Math.max(26, Math.round(proj.baseDamage * 22));
          proj.damageMultiplier = 1.0;
          proj.knockback = 7.5;
          proj.hitstopTier = 'heavy';
          proj.isCounter = true;
          proj.color = '#4CE8FF';
          proj.trailColor = '#A6FBFF';
          proj.lifeRemaining = 1.4;

          pushDefenseEventLog(world.eventLog, {
            id: world.nextEventId++,
            timeSec: Number(world.simTimeSec.toFixed(2)),
            type: 'PARRY',
            attacker: attackerName,
            result: '0 dmg · Reflected · Counter +60%',
          });

          result.defenseEvent = {
            outcome: 'parry',
            attackerId: proj.ownerEnemyId ?? 'projectile',
            x: player.x,
            z: player.z,
            damageTaken: 0,
            dirX,
            dirZ,
          };
          continue;
        } else if (outcome === 'perfect_dodge') {
          pushDefenseEventLog(world.eventLog, {
            id: world.nextEventId++,
            timeSec: Number(world.simTimeSec.toFixed(2)),
            type: 'PERFECT_DODGE',
            attacker: attackerName,
            result: `0 dmg · Slow-mo ${tuners.perfectDodgeSlowMoScale}x`,
          });
          result.defenseEvent = {
            outcome: 'perfect_dodge',
            attackerId: proj.ownerEnemyId ?? 'projectile',
            x: player.x,
            z: player.z,
            damageTaken: 0,
            dirX,
            dirZ,
          };
          hitSomething = true;
        } else if (outcome === 'dodge') {
          hitSomething = true;
        } else if (player.iFrameTimer <= 0) {
          const rawDmg = Math.max(1, Math.round(proj.baseDamage));
          const dmg =
            outcome === 'guard'
              ? Math.max(1, Math.round(rawDmg * (1 - tuners.guardDamageReduction)))
              : rawDmg;
          applyDamageToPlayer(world, dmg, room, result);
          player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.38);
          player.vx += dirX * (outcome === 'guard' ? 3.5 : 6.0);
          player.vz += dirZ * (outcome === 'guard' ? 3.5 : 6.0);

          if (outcome === 'guard') {
            pushDefenseEventLog(world.eventLog, {
              id: world.nextEventId++,
              timeSec: Number(world.simTimeSec.toFixed(2)),
              type: 'GUARD_BLOCK',
              attacker: attackerName,
              result: `Blocked (${dmg} dmg taken, -50%)`,
            });
          }
          result.defenseEvent = {
            outcome,
            attackerId: proj.ownerEnemyId ?? 'projectile',
            x: player.x,
            z: player.z,
            damageTaken: dmg,
            dirX,
            dirZ,
          };
          hitSomething = true;
        }
      }
    }

    const outOfBounds =
      Math.abs(proj.x) >= room.halfWidth - 0.25 ||
      Math.abs(proj.z) >= room.halfDepth - 0.25;

    let hitObs = false;
    for (const obs of room.obstacles) {
      const dx = proj.x - obs.x;
      const dz = proj.z - obs.z;
      const minDist = proj.radius + obs.radius * 0.85;
      if (dx * dx + dz * dz <= minDist * minDist) {
        hitObs = true;
        break;
      }
    }

    if (hitSomething || outOfBounds || hitObs || proj.lifeRemaining <= 0) {
      proj.active = false;
      world.projectiles.splice(i, 1);
    }
  }
}
