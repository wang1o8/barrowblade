import '../../content';
import { getBiome, getEnemy } from '../../content/registry';
import type { RoomTemplate } from '../../data/rooms';
import { createEnemyFromArchetype, type PickupKind } from '../../game/encounter';
import type { DestructibleSimState, SimStepResult, SimulationWorld } from '../types';

export function applyHitToDestructible(
  world: SimulationWorld,
  dest: DestructibleSimState,
  damage: number,
  rng: () => number,
  result: SimStepResult
): void {
  if (dest.broken) return;
  dest.hp = Math.max(0, dest.hp - damage);
  dest.hitFlashTimer = 0.12;
  const broken = dest.hp <= 0;
  if (broken) {
    dest.broken = true;
    const roll = rng();
    const kind: PickupKind = roll < 0.55 ? 'coin' : roll < 0.85 ? 'energy_orb' : 'heal_orb';
    world.pickups.push({
      id: `drop_${world.nextPickupId++}`,
      kind,
      x: dest.x,
      z: dest.z,
      vx: (rng() - 0.5) * 3.0,
      vz: (rng() - 0.5) * 3.0,
      ageSec: 0,
      magnetized: false,
    });
  }
  result.destructibleHits.push({
    id: dest.id,
    x: dest.x,
    z: dest.z,
    damage,
    broken,
  });
}

export function stepDestructibles(
  world: SimulationWorld,
  room: RoomTemplate,
  dt: number,
  result: SimStepResult
): void {
  const player = world.player;
  const activeGraveCombat =
    world.encounter.locked &&
    (room.isCombatRoom ||
      (world.boss !== null && world.boss.state !== 'dead' && world.boss.state !== 'intro'));
  for (const ds of world.destructibles) {
    if (ds.hitFlashTimer > 0) ds.hitFlashTimer = Math.max(0, ds.hitFlashTimer - dt);
    if (
      ds.kind === 'grave_mound' &&
      !ds.broken &&
      activeGraveCombat &&
      world.enemies.length < 7
    ) {
      ds.spawnTimer = (ds.spawnTimer ?? 2.5) - dt;
      if (ds.spawnTimer <= 0) {
        ds.spawnTimer = 7.5;
        const ang = Math.atan2(player.z - ds.z, player.x - ds.x);
        const sx = ds.x + Math.cos(ang) * (ds.radius + 0.9);
        const sz = ds.z + Math.sin(ang) * (ds.radius + 0.9);
        const gruntId =
          getBiome(room.biomeId)?.enemyPool[0] ??
          (getEnemy('skeleton_grunt') ? 'skeleton_grunt' : 'moss_rusher');
        const spawned = createEnemyFromArchetype(
          `enemy_${world.nextEnemyId++}`,
          gruntId,
          sx,
          sz,
          player.x,
          player.z,
          ds.id,
          room.biomeId
        );
        world.enemies.push(spawned);
        result.enemySpawned.push({
          id: spawned.id,
          archetypeId: spawned.archetypeId,
          x: spawned.x,
          z: spawned.z,
        });
      }
    }
  }
}
