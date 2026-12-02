import '../content';
import { buildRecordFromList, listRooms, requireRoom } from '../content/registry';
import type { BiomeId } from './biomes';

export interface CircleObstacle {
  id: string;
  kind:
    | 'pillar'
    | 'crate_cluster'
    | 'shrine'
    | 'brazier'
    | 'tombstone'
    | 'coffin'
    | 'bone_pile'
    | 'candelabra'
    | 'cobweb'
    | 'grave_mound'
    | 'basalt_column'
    | 'forge_anvil'
    | 'hanging_chain'
    | 'obsidian_shard'
    | 'slag_pile';
  x: number;
  z: number;
  radius: number;
  height: number;
  destructible?: boolean;
  hp?: number;
}

export interface RoomHazardZone {
  id: string;
  kind:
    | 'pit'
    | 'lava'
    | 'spike'
    | 'hazard'
    | 'thorn_vines'
    | 'poison_spore'
    | 'bog_water'
    | 'spike_floor'
    | 'collapsing_tile'
    | 'lava_pool'
    | 'geyser'
    | 'rolling_boulder'
    | 'crumbling_bridge';
  x: number;
  z: number;
  radius: number;
}

export interface WeaponSpawnDef {
  id: string;
  weaponId: string;
  x: number;
  z: number;
}

export type RoomType =
  | 'training'
  | 'lobby'
  | 'start'
  | 'combat'
  | 'elite'
  | 'treasure'
  | 'shop'
  | 'heal'
  | 'secret'
  | 'boss'
  | 'hub';

export type DoorSide = 'north' | 'south' | 'east' | 'west';

export interface DoorwayDef {
  side: DoorSide;
  width: number;
  targetRoomType?: RoomType;
  isSecret?: boolean;
}

export interface RoomTemplate {
  id: string;
  name: string;
  biomeId: BiomeId;
  roomType?: RoomType;
  isCombatRoom?: boolean;
  waveCount?: number;
  hasDummies?: boolean;
  hasExitPortal?: boolean;
  isBossArena?: boolean;
  layoutId?: string;
  /** Half-width and half-depth of playable floor interior */
  halfWidth: number;
  halfDepth: number;
  tileSize: number;
  playerSpawn: { x: number; z: number; facingAngle: number };
  obstacles: readonly CircleObstacle[];
  hazards?: readonly RoomHazardZone[];
  weaponPickups?: readonly WeaponSpawnDef[];
  doorways: readonly DoorwayDef[];
}

export const PHASE1_TEST_ROOM: RoomTemplate = requireRoom('moss_shrine_courtyard');
export const COMBAT_ARENA_ROOM: RoomTemplate = requireRoom('moss_combat_arena');
export const DUNGEON_START_TEMPLATE: RoomTemplate = requireRoom('dungeon_start_moss');
export const DUNGEON_HUB_TEMPLATE: RoomTemplate = requireRoom('dungeon_hub_sanctuary');
export const DUNGEON_BOSS_TEMPLATE: RoomTemplate = requireRoom('dungeon_boss_antechamber');
export const DUNGEON_COMBAT_OPEN_TEMPLATE: RoomTemplate = requireRoom('dungeon_combat_open');
export const DUNGEON_COMBAT_PILLARS_TEMPLATE: RoomTemplate = requireRoom('dungeon_combat_pillars');
export const DUNGEON_COMBAT_CORRIDOR_TEMPLATE: RoomTemplate = requireRoom('dungeon_combat_corridor');
export const DUNGEON_COMBAT_SPLIT_LEDGE_TEMPLATE: RoomTemplate = requireRoom(
  'dungeon_combat_split_ledge'
);
export const DUNGEON_COMBAT_PIT_RING_TEMPLATE: RoomTemplate = requireRoom('dungeon_combat_pit_ring');
export const DUNGEON_TREASURE_TEMPLATE: RoomTemplate = requireRoom('dungeon_treasure_vault');
export const DUNGEON_SHOP_TEMPLATE: RoomTemplate = requireRoom('dungeon_shop_peddler');
export const DUNGEON_HEAL_TEMPLATE: RoomTemplate = requireRoom('dungeon_heal_spring');
export const DUNGEON_SECRET_TEMPLATE: RoomTemplate = requireRoom('dungeon_secret_alcove');
export const LOBBY_HUB_ROOM: RoomTemplate = requireRoom('lobby_hub');
export const VOLCANO_LAVA_RIVER_TEMPLATE: RoomTemplate = requireRoom('volcano_lava_river');
export const VOLCANO_ISLAND_RING_TEMPLATE: RoomTemplate = requireRoom('volcano_island_ring');

export const ROOM_REGISTRY: Record<string, RoomTemplate> = buildRecordFromList(listRooms());
