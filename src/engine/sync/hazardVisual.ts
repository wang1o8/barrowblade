import * as THREE from 'three';
import type { BiomeDefinition } from '../../data/biomes';
import { buildRoomScene } from '../../systems/render/roomBuilder';
import { findNearestPickup, type EngineContext } from '../context';

/** Sync pickups, pending spawns, destructibles, and room hazards in the active room scene. */
export function syncRoomPropsAndHazards(ctx: EngineContext): void {
  const nearest = findNearestPickup(ctx);
  ctx.roomVisual.syncWeaponPickups(
    ctx.world.weaponPickups,
    nearest ? nearest.id : null
  );
  ctx.roomVisual.syncPendingSpawns(
    ctx.world.pendingSpawns,
    ctx.time.elapsedReal
  );
  ctx.roomVisual.syncPickups(ctx.world.pickups, ctx.time.elapsedReal);
  ctx.roomVisual.syncDestructibles(ctx.world.destructibles);
  ctx.roomVisual.syncHazards(ctx.world.hazards, ctx.time.elapsedReal);
}

/** Sync lobby hero preview pedestals when in the lobby hub room. */
export function syncLobbyVisuals(ctx: EngineContext): void {
  if (ctx.currentRoom.roomType === 'lobby') {
    ctx.roomVisual.syncLobbyHeroes(
      ctx.world.player.characterId,
      ctx.toggles.unlockAllHeroes,
      ctx.time.elapsedReal
    );
  }
}

/** Update biome lighting/fog and rebuild the room mesh hierarchy for currentRoom. */
export function rebuildRoomVisual(
  ctx: EngineContext,
  biome: BiomeDefinition
): void {
  const p = biome.palette;
  if (ctx.scene.background instanceof THREE.Color) {
    ctx.scene.background.set(p.fogColor);
  }
  if (ctx.scene.fog instanceof THREE.Fog) {
    ctx.scene.fog.color.set(p.fogColor);
  }
  ctx.lighting.hemiLight.color.set(p.hemiSkyColor);
  ctx.lighting.hemiLight.groundColor.set(p.hemiGroundColor);
  ctx.lighting.hemiLight.intensity = p.hemiIntensity;
  ctx.lighting.keyLight.color.set(p.keyLightColor);
  ctx.lighting.keyLight.intensity = p.keyLightIntensity;

  const maxAniso = ctx.renderer.capabilities.getMaxAnisotropy();

  ctx.scene.remove(ctx.roomVisual.group);
  ctx.roomVisual.dispose();
  ctx.roomVisual = buildRoomScene(
    ctx.currentRoom,
    biome,
    ctx.seedNum,
    maxAniso
  );
  ctx.roomVisual.setGatesLocked(ctx.world.encounter.locked);
  ctx.scene.add(ctx.roomVisual.group);
}
