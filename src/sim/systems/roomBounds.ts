import { clamp } from '../../core/math';
import { BIOMES, BIOME_PACKS } from '../../data/biomes';
import { COMBAT_ARENA_WAVES, CRYPT_COMBAT_WAVES } from '../../data/enemies';
import type { RoomTemplate } from '../../data/rooms';
import type { DestructibleSimState, HazardSimState } from '../types';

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
  return (room.hazards ?? []).map((h, i) => ({
    id: h.id,
    kind: h.kind,
    x: h.x,
    z: h.z,
    radius: h.radius,
    phase:
      h.kind === 'thorn_vines' ||
      h.kind === 'spike_floor' ||
      h.kind === 'collapsing_tile' ||
      h.kind === 'geyser' ||
      h.kind === 'rolling_boulder' ||
      h.kind === 'crumbling_bridge'
        ? 'dormant'
        : 'active',
    timer:
      h.kind === 'thorn_vines' ||
      h.kind === 'spike_floor' ||
      h.kind === 'geyser' ||
      h.kind === 'rolling_boulder'
        ? 1.2 + (i % 3) * 0.45
        : 0,
    originX: h.x,
    originZ: h.z,
  }));
}

export function getWavesForRoom(room: RoomTemplate) {
  return room.biomeId === 'crypt_catacombs' ? CRYPT_COMBAT_WAVES : COMBAT_ARENA_WAVES;
}

export function getBossIdForRoom(room: RoomTemplate): string {
  return BIOME_PACKS[room.biomeId]?.bossId ?? BIOMES[room.biomeId]?.bossId ?? 'bramble_warden';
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
