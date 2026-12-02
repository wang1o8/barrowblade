import '../../content';
import { getBiome, getDefaultBoss } from '../../content/registry';
import { clamp } from '../../core/math';
import type { RoomTemplate } from '../../data/rooms';
import type { DestructibleSimState, HazardSimState } from '../types';
import { initHazardSimState } from './hazards';

export function buildDestructiblesFromRoom(
  room: RoomTemplate,
  brokenIds: readonly string[] = []
): DestructibleSimState[] {
  const brokenSet = new Set(brokenIds);
  const out: DestructibleSimState[] = [];
  for (const obs of room.obstacles) {
    if (!obs.destructible) continue;
    const maxHp = obs.hp ?? 30;
    const isBroken = brokenSet.has(obs.id);
    out.push({
      id: obs.id,
      kind:
        obs.kind === 'pillar'
          ? 'pillar'
          : obs.kind === 'grave_mound'
          ? 'grave_mound'
          : 'crate_cluster',
      x: obs.x,
      z: obs.z,
      radius: obs.radius,
      hp: isBroken ? 0 : maxHp,
      maxHp,
      broken: isBroken,
      hitFlashTimer: 0,
      spawnTimer: obs.kind === 'grave_mound' ? 2.5 : undefined,
    });
  }
  return out;
}

export function buildHazardsFromRoom(room: RoomTemplate): HazardSimState[] {
  return (room.hazards ?? []).map((h, i) => initHazardSimState(h, i));
}

export function getWavesForRoom(room: RoomTemplate) {
  return getBiome(room.biomeId)?.combatWaves ?? getBiome('mossy_forest')?.combatWaves ?? [];
}

export function getBossIdForRoom(room: RoomTemplate): string {
  return getBiome(room.biomeId)?.bossId ?? getDefaultBoss().id;
}

export function resolveRoomBoundsAndStatic(
  entity: { x: number; z: number; radius: number },
  room: RoomTemplate,
  destructibles?: readonly DestructibleSimState[]
): void {
  const margin = entity.radius + 0.35;
  const maxX = room.halfWidth - margin;
  const maxZ = room.halfDepth - margin;
  entity.x = clamp(entity.x, -maxX, maxX);
  entity.z = clamp(entity.z, -maxZ, maxZ);

  for (let i = 0; i < room.obstacles.length; i++) {
    const obs = room.obstacles[i];
    if (obs.destructible && destructibles) {
      const ds = destructibles.find((d) => d.id === obs.id);
      if (ds && ds.broken) continue;
    }
    const dx = entity.x - obs.x;
    const dz = entity.z - obs.z;
    const minDist = entity.radius + obs.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = (minDist - dist) / dist;
        entity.x += dx * push;
        entity.z += dz * push;
      } else {
        entity.z += minDist;
      }
    }
  }

  entity.x = clamp(entity.x, -maxX, maxX);
  entity.z = clamp(entity.z, -maxZ, maxZ);
}
