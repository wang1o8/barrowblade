import type { CharacterDefinition } from '../../data/characters';
import { applyHitstop, type CombatFeelTuners } from '../../systems/combat/feel';
import type { SimInputFrame, SimStepResult, SimulationWorld } from '../types';
import { applyHitToBoss } from './boss';
import { applyHitToDummy } from './dummy';
import { applyHitToEnemy } from './enemy';
import { spawnProjectileFromPlayer } from './projectileSpawn';

export function stepPlayerSkills(params: {
  world: SimulationWorld;
  input: SimInputFrame;
  charDef: CharacterDefinition;
  tuners: CombatFeelTuners;
  rng: () => number;
  result: SimStepResult;
}): void {
  const { world, input, charDef, tuners, rng, result } = params;
  const player = world.player;

  if (
    input.skillQJustPressed &&
    player.skillQCooldown <= 0 &&
    player.dashTimer <= 0 &&
    player.energy >= charDef.skillQ.energyCost
  ) {
    player.energy -= charDef.skillQ.energyCost;
    player.skillQCooldown = charDef.skillQ.cooldownSec;
    player.attackPhase = 'none';
    player.skillAnimTimer = 0.28;
    player.skillAnimKind = 'q';
    player.facingAngle = input.aimAngle;

    if (charDef.skillQ.id === 'aegis_slam') {
      const slamRadius = 3.45;
      player.vx += Math.cos(input.aimAngle) * 5.0;
      player.vz += Math.sin(input.aimAngle) * 5.0;
      for (const d of world.dummies) {
        if (d.aiState === 'ko') continue;
        const dx = d.x - player.x;
        const dz = d.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= slamRadius + d.radius) {
          const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
          const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
          applyHitToDummy({
            world,
            dummy: d,
            weaponId: player.weaponId,
            stepIndex: 2,
            stepName: charDef.skillQ.name,
            baseDamage: 28,
            damageMultiplier: 1.0,
            baseKnockback: 9.2,
            hitstopTierOverride: 'heavy',
            isFinisherOverride: true,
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
        if (dist <= slamRadius + e.radius) {
          const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
          const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
          applyHitToEnemy({
            world,
            enemy: e,
            hitOriginX: player.x,
            hitOriginZ: player.z,
            weaponId: player.weaponId,
            stepIndex: 2,
            stepName: charDef.skillQ.name,
            baseDamage: 28,
            damageMultiplier: 1.0,
            baseKnockback: 9.2,
            hitstopTierOverride: 'heavy',
            isFinisherOverride: true,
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
      if (world.boss && world.boss.state !== 'dead') {
        const b = world.boss;
        const dx = b.x - player.x;
        const dz = b.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= slamRadius + b.radius) {
          const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
          const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
          applyHitToBoss({
            world,
            boss: b,
            weaponId: player.weaponId,
            stepIndex: 2,
            stepName: charDef.skillQ.name,
            baseDamage: 28,
            damageMultiplier: 1.0,
            baseKnockback: 9.2,
            hitstopTierOverride: 'heavy',
            isFinisherOverride: true,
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
      result.skillTriggered = {
        characterId: charDef.id,
        slot: 'Q',
        skillId: charDef.skillQ.id,
        x: player.x,
        z: player.z,
        angle: input.aimAngle,
        radius: slamRadius,
      };
    } else if (charDef.skillQ.id === 'arcane_volley') {
      player.spellflowTimer = 3.0;
      const offsets = [-0.26, 0, 0.26];
      for (const off of offsets) {
        spawnProjectileFromPlayer(
          world,
          player.weaponId,
          1,
          charDef.skillQ.name,
          input.aimAngle + off,
          19,
          0.3,
          1.1,
          16,
          1.0,
          3.6,
          'medium',
          charDef.stats.critChance,
          false,
          '#4CE8FF',
          '#A6FBFF',
          result
        );
      }
      result.skillTriggered = {
        characterId: charDef.id,
        slot: 'Q',
        skillId: charDef.skillQ.id,
        x: player.x,
        z: player.z,
        angle: input.aimAngle,
      };
    }
  } else if (
    input.skillEJustPressed &&
    player.skillECooldown <= 0 &&
    player.dashTimer <= 0 &&
    player.energy >= charDef.skillE.energyCost
  ) {
    player.energy -= charDef.skillE.energyCost;
    player.skillECooldown = charDef.skillE.cooldownSec;
    player.attackPhase = 'none';
    player.skillAnimTimer = 0.26;
    player.skillAnimKind = 'e';

    if (charDef.skillE.id === 'ward_brace') {
      player.armor = Math.min(player.maxArmor, player.armor + 1);
      player.counterBuffTimer = 4.0;
      player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.2);
      result.skillTriggered = {
        characterId: charDef.id,
        slot: 'E',
        skillId: charDef.skillE.id,
        x: player.x,
        z: player.z,
        angle: player.facingAngle,
        radius: 2.2,
      };
    } else if (charDef.skillE.id === 'frost_nova') {
      player.spellflowTimer = 3.0;
      const novaRadius = 4.2;
      for (const d of world.dummies) {
        if (d.aiState === 'ko') continue;
        const dx = d.x - player.x;
        const dz = d.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= novaRadius + d.radius) {
          const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
          const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
          d.aiState = 'stagger';
          d.aiTimer = 1.4;
          applyHitToDummy({
            world,
            dummy: d,
            weaponId: player.weaponId,
            stepIndex: 1,
            stepName: charDef.skillE.name,
            baseDamage: 22,
            damageMultiplier: 1.0,
            baseKnockback: 6.4,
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
        if (e.aiState === 'dead') continue;
        const dx = e.x - player.x;
        const dz = e.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= novaRadius + e.radius) {
          const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
          const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
          world.attackTokens.delete(e.id);
          e.aiState = 'stagger';
          e.aiTimer = 1.4;
          applyHitToEnemy({
            world,
            enemy: e,
            hitOriginX: player.x,
            hitOriginZ: player.z,
            weaponId: player.weaponId,
            stepIndex: 1,
            stepName: charDef.skillE.name,
            baseDamage: 22,
            damageMultiplier: 1.0,
            baseKnockback: 6.4,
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
      if (world.boss && world.boss.state !== 'dead') {
        const b = world.boss;
        const dx = b.x - player.x;
        const dz = b.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= novaRadius + b.radius) {
          const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
          const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
          applyHitToBoss({
            world,
            boss: b,
            weaponId: player.weaponId,
            stepIndex: 1,
            stepName: charDef.skillE.name,
            baseDamage: 22,
            damageMultiplier: 1.0,
            baseKnockback: 6.4,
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
      result.skillTriggered = {
        characterId: charDef.id,
        slot: 'E',
        skillId: charDef.skillE.id,
        x: player.x,
        z: player.z,
        angle: player.facingAngle,
        radius: novaRadius,
      };
    }
  }
}
