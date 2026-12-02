import type { RoomTemplate } from '../../data/rooms';
import type { SimStepResult, SimulationWorld } from '../types';

export function recordWeaponDpsSample(
  world: SimulationWorld,
  weaponId: string,
  amount: number
): void {
  world.totalDamageDealt += amount;
  world.lastHitDamage = amount;
  world.dpsSamples.push({ timeSec: world.simTimeSec, amount });

  let bucket = world.weaponDps[weaponId];
  if (!bucket) {
    bucket = { weaponId, totalDamage: 0, samples: [], dps: 0 };
    world.weaponDps[weaponId] = bucket;
  }
  bucket.totalDamage += amount;
  bucket.samples.push({ timeSec: world.simTimeSec, amount });
}

export function applyDamageToPlayer(
  world: SimulationWorld,
  rawDmg: number,
  room: RoomTemplate,
  result: SimStepResult
): void {
  const player = world.player;
  const dmg = Math.max(1, Math.round(rawDmg));
  player.timeSinceLastDamageSec = 0;
  player.armorRegenAccumSec = 0;
  player.armorRegenActive = false;
  world.runDamageTaken += dmg;

  const prevArmor = player.armor;
  let rem = dmg;
  if (player.armor > 0) {
    const absorbed = Math.min(player.armor, rem);
    player.armor -= absorbed;
    rem -= absorbed;
    if (prevArmor > 0 && player.armor === 0) {
      player.armorBreakFlashTimer = 0.28;
      result.armorBroke = true;
    }
  }
  if (rem > 0) {
    player.hp = Math.max(0, player.hp - rem);
    if (player.hp === 0) {
      if (room.isCombatRoom || room.isBossArena || world.boss) {
        result.playerDied = true;
      } else {
        player.hp = player.maxHp;
        player.armor = player.maxArmor;
      }
    }
  }
}
