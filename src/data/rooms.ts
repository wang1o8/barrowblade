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

export const PHASE1_TEST_ROOM: RoomTemplate = {
  id: 'moss_shrine_courtyard',
  name: 'Mossy Shrine Courtyard',
  biomeId: 'mossy_forest',
  roomType: 'training',
  isCombatRoom: false,
  hasDummies: true,
  halfWidth: 11,
  halfDepth: 9,
  tileSize: 2,
  // Open path at least 4m wide around spawn, facing north toward the training dummies & shrine
  playerSpawn: { x: 0, z: 4.5, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'shrine_altar', kind: 'shrine', x: 0, z: -6.5, radius: 1.35, height: 3.8 },
    { id: 'pillar_nw', kind: 'pillar', x: -7.6, z: -4.8, radius: 0.95, height: 3.4 },
    { id: 'pillar_ne', kind: 'pillar', x: 7.6, z: -4.8, radius: 0.95, height: 3.4 },
    { id: 'pillar_sw', kind: 'pillar', x: -7.6, z: 4.5, radius: 0.95, height: 3.4 },
    { id: 'pillar_se', kind: 'pillar', x: 7.6, z: 4.5, radius: 0.95, height: 3.4 },
    { id: 'crates_sw', kind: 'crate_cluster', x: -9.5, z: 7.1, radius: 1.05, height: 1.2 },
    { id: 'crates_se', kind: 'crate_cluster', x: 9.5, z: 7.1, radius: 1.05, height: 1.2 },
    { id: 'brazier_nw', kind: 'brazier', x: -3.4, z: -6.7, radius: 0.65, height: 1.5 },
    { id: 'brazier_ne', kind: 'brazier', x: 3.4, z: -6.7, radius: 0.65, height: 1.5 },
  ],
  weaponPickups: [
    { id: 'rack_sword', weaponId: 'iron_sword', x: -5.4, z: 6.9 },
    { id: 'rack_spear', weaponId: 'oak_spear', x: -2.7, z: 6.9 },
    { id: 'rack_hammer', weaponId: 'crag_hammer', x: 0, z: 6.9 },
    { id: 'rack_pistol', weaponId: 'amber_pistol', x: 2.7, z: 6.9 },
    { id: 'rack_staff', weaponId: 'thorn_staff', x: 5.4, z: 6.9 },
  ],
  doorways: [
    { side: 'north', width: 4.0 },
    { side: 'east', width: 4.0 },
  ],
};

export const COMBAT_ARENA_ROOM: RoomTemplate = {
  id: 'moss_combat_arena',
  name: 'Overgrown Gauntlet Arena',
  biomeId: 'mossy_forest',
  roomType: 'combat',
  isCombatRoom: true,
  halfWidth: 13,
  halfDepth: 10,
  tileSize: 2,
  playerSpawn: { x: 0, z: 6.0, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'arena_pillar_nw', kind: 'pillar', x: -5.8, z: -3.8, radius: 0.95, height: 3.4 },
    { id: 'arena_pillar_ne', kind: 'pillar', x: 5.8, z: -3.8, radius: 0.95, height: 3.4 },
    { id: 'arena_pillar_sw', kind: 'pillar', x: -5.8, z: 3.8, radius: 0.95, height: 3.4 },
    { id: 'arena_pillar_se', kind: 'pillar', x: 5.8, z: 3.8, radius: 0.95, height: 3.4 },
    { id: 'arena_brazier_n', kind: 'brazier', x: -4.2, z: -8.2, radius: 0.65, height: 1.5 },
    { id: 'arena_brazier_n2', kind: 'brazier', x: 4.2, z: -8.2, radius: 0.65, height: 1.5 },
    { id: 'arena_crates_w', kind: 'crate_cluster', x: -11.2, z: 0, radius: 1.05, height: 1.2 },
    { id: 'arena_crates_e', kind: 'crate_cluster', x: 11.2, z: 0, radius: 1.05, height: 1.2 },
  ],
  weaponPickups: [],
  doorways: [
    { side: 'north', width: 4.2 },
    { side: 'east', width: 4.2 },
  ],
};

export const DUNGEON_START_TEMPLATE: RoomTemplate = {
  id: 'dungeon_start_moss',
  name: 'Barrow Threshold',
  biomeId: 'mossy_forest',
  roomType: 'start',
  isCombatRoom: false,
  hasDummies: false,
  halfWidth: 10,
  halfDepth: 8,
  tileSize: 2,
  playerSpawn: { x: 0, z: 2.5, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'start_pillar_nw', kind: 'pillar', x: -6.4, z: -4.4, radius: 0.9, height: 3.2 },
    { id: 'start_pillar_ne', kind: 'pillar', x: 6.4, z: -4.4, radius: 0.9, height: 3.2 },
    { id: 'start_brazier_w', kind: 'brazier', x: -3.2, z: -5.4, radius: 0.6, height: 1.4 },
    { id: 'start_brazier_e', kind: 'brazier', x: 3.2, z: -5.4, radius: 0.6, height: 1.4 },
  ],
  weaponPickups: [],
  doorways: [],
};

export const DUNGEON_HUB_TEMPLATE: RoomTemplate = {
  id: 'dungeon_hub_sanctuary',
  name: 'Wayfarer Sanctuary',
  biomeId: 'mossy_forest',
  roomType: 'hub',
  isCombatRoom: false,
  hasDummies: false,
  hasExitPortal: true,
  halfWidth: 11,
  halfDepth: 9,
  tileSize: 2,
  playerSpawn: { x: 0, z: 4.5, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'hub_fountain', kind: 'shrine', x: 0, z: -4.5, radius: 1.35, height: 3.4 },
    { id: 'hub_shop_table', kind: 'crate_cluster', x: -5.5, z: -1.5, radius: 1.05, height: 1.2 },
    { id: 'hub_brazier_nw', kind: 'brazier', x: -3.5, z: -5.6, radius: 0.65, height: 1.4 },
    { id: 'hub_brazier_ne', kind: 'brazier', x: 3.5, z: -5.6, radius: 0.65, height: 1.4 },
    { id: 'hub_pillar_sw', kind: 'pillar', x: -7.5, z: 4.2, radius: 0.9, height: 3.2 },
    { id: 'hub_pillar_se', kind: 'pillar', x: 7.5, z: 4.2, radius: 0.9, height: 3.2 },
  ],
  weaponPickups: [
    { id: 'hub_rack_sword', weaponId: 'iron_sword', x: 4.5, z: -1.5 },
    { id: 'hub_rack_staff', weaponId: 'thorn_staff', x: 6.5, z: -1.5 },
  ],
  doorways: [],
};

export const DUNGEON_BOSS_TEMPLATE: RoomTemplate = {
  id: 'dungeon_boss_antechamber',
  name: 'Bramble Throne',
  biomeId: 'mossy_forest',
  roomType: 'boss',
  isCombatRoom: false,
  isBossArena: true,
  hasDummies: false,
  halfWidth: 14,
  halfDepth: 11,
  tileSize: 2,
  playerSpawn: { x: 0, z: 6.5, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'boss_pillar_nw', kind: 'pillar', x: -7.5, z: -5.5, radius: 1.0, height: 3.8 },
    { id: 'boss_pillar_ne', kind: 'pillar', x: 7.5, z: -5.5, radius: 1.0, height: 3.8 },
    { id: 'boss_pillar_sw', kind: 'pillar', x: -7.5, z: 4.5, radius: 1.0, height: 3.8 },
    { id: 'boss_pillar_se', kind: 'pillar', x: 7.5, z: 4.5, radius: 1.0, height: 3.8 },
    { id: 'boss_brazier_nw', kind: 'brazier', x: -4.2, z: -7.8, radius: 0.65, height: 1.5 },
    { id: 'boss_brazier_ne', kind: 'brazier', x: 4.2, z: -7.8, radius: 0.65, height: 1.5 },
  ],
  weaponPickups: [],
  doorways: [],
};

export const DUNGEON_COMBAT_OPEN_TEMPLATE: RoomTemplate = {
  id: 'dungeon_combat_open',
  name: 'Mossy Clearing',
  biomeId: 'mossy_forest',
  roomType: 'combat',
  isCombatRoom: true,
  layoutId: 'open_arena',
  halfWidth: 12,
  halfDepth: 9,
  tileSize: 2,
  playerSpawn: { x: 0, z: 5.5, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'open_brazier_nw', kind: 'brazier', x: -5.0, z: -5.0, radius: 0.65, height: 1.4 },
    { id: 'open_brazier_ne', kind: 'brazier', x: 5.0, z: -5.0, radius: 0.65, height: 1.4 },
    { id: 'open_crate_w', kind: 'crate_cluster', x: -8.6, z: 0, radius: 0.95, height: 1.2, destructible: true, hp: 30 },
    { id: 'open_crate_e', kind: 'crate_cluster', x: 8.6, z: 0, radius: 0.95, height: 1.2, destructible: true, hp: 30 },
  ],
  hazards: [
    { id: 'open_bog_c', kind: 'bog_water', x: 0, z: -0.5, radius: 2.1 },
  ],
  weaponPickups: [],
  doorways: [],
};

export const DUNGEON_COMBAT_PILLARS_TEMPLATE: RoomTemplate = {
  id: 'dungeon_combat_pillars',
  name: 'Pillared Cloister',
  biomeId: 'mossy_forest',
  roomType: 'combat',
  isCombatRoom: true,
  layoutId: 'pillars_cover',
  halfWidth: 12,
  halfDepth: 10,
  tileSize: 2,
  playerSpawn: { x: 0, z: 6.0, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'pil_nw', kind: 'pillar', x: -5.5, z: -4.2, radius: 0.95, height: 3.4 },
    { id: 'pil_ne', kind: 'pillar', x: 5.5, z: -4.2, radius: 0.95, height: 3.4 },
    { id: 'pil_sw', kind: 'pillar', x: -5.5, z: 4.2, radius: 0.95, height: 3.4 },
    { id: 'pil_se', kind: 'pillar', x: 5.5, z: 4.2, radius: 0.95, height: 3.4 },
    { id: 'pil_mid_w', kind: 'pillar', x: -2.4, z: 0, radius: 0.85, height: 2.8, destructible: true, hp: 45 },
    { id: 'pil_mid_e', kind: 'pillar', x: 2.4, z: 0, radius: 0.85, height: 2.8, destructible: true, hp: 45 },
    { id: 'pil_crate_nw', kind: 'crate_cluster', x: -9.0, z: -5.8, radius: 0.95, height: 1.2, destructible: true, hp: 28 },
    { id: 'pil_crate_se', kind: 'crate_cluster', x: 9.0, z: 5.8, radius: 0.95, height: 1.2, destructible: true, hp: 28 },
  ],
  hazards: [
    { id: 'pil_spore_n', kind: 'poison_spore', x: 0, z: -4.2, radius: 1.8 },
    { id: 'pil_thorn_s', kind: 'thorn_vines', x: 0, z: 3.4, radius: 1.45 },
  ],
  weaponPickups: [],
  doorways: [],
};

export const DUNGEON_COMBAT_CORRIDOR_TEMPLATE: RoomTemplate = {
  id: 'dungeon_combat_corridor',
  name: 'Sunken Causeway',
  biomeId: 'mossy_forest',
  roomType: 'combat',
  isCombatRoom: true,
  layoutId: 'corridor_ambush',
  halfWidth: 12,
  halfDepth: 9,
  tileSize: 2,
  playerSpawn: { x: 0, z: 5.5, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'cor_brazier_nw', kind: 'brazier', x: -3.2, z: -4.8, radius: 0.65, height: 1.4 },
    { id: 'cor_brazier_ne', kind: 'brazier', x: 3.2, z: -4.8, radius: 0.65, height: 1.4 },
    { id: 'cor_crate_nw', kind: 'crate_cluster', x: -8.5, z: -5.2, radius: 0.95, height: 1.2, destructible: true, hp: 30 },
    { id: 'cor_crate_ne', kind: 'crate_cluster', x: 8.5, z: -5.2, radius: 0.95, height: 1.2, destructible: true, hp: 30 },
  ],
  hazards: [
    { id: 'cor_pit_w1', kind: 'pit', x: -5.5, z: -2.2, radius: 1.65 },
    { id: 'cor_pit_w2', kind: 'pit', x: -5.5, z: 2.2, radius: 1.65 },
    { id: 'cor_pit_e1', kind: 'pit', x: 5.5, z: -2.2, radius: 1.65 },
    { id: 'cor_pit_e2', kind: 'pit', x: 5.5, z: 2.2, radius: 1.65 },
    { id: 'cor_thorn_c', kind: 'thorn_vines', x: 0, z: 0, radius: 1.4 },
  ],
  weaponPickups: [],
  doorways: [],
};

export const DUNGEON_COMBAT_SPLIT_LEDGE_TEMPLATE: RoomTemplate = {
  id: 'dungeon_combat_split_ledge',
  name: 'Terraced Ruin',
  biomeId: 'mossy_forest',
  roomType: 'combat',
  isCombatRoom: true,
  layoutId: 'split_level_ledge',
  halfWidth: 13,
  halfDepth: 10,
  tileSize: 2,
  playerSpawn: { x: 0, z: 6.2, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'spl_ledge_w', kind: 'pillar', x: -4.2, z: -1.2, radius: 0.95, height: 1.5 },
    { id: 'spl_ledge_e', kind: 'pillar', x: 4.2, z: -1.2, radius: 0.95, height: 1.5 },
    { id: 'spl_crate_sw', kind: 'crate_cluster', x: -8.8, z: 5.2, radius: 0.95, height: 1.2, destructible: true, hp: 30 },
    { id: 'spl_crate_se', kind: 'crate_cluster', x: 8.8, z: 5.2, radius: 0.95, height: 1.2, destructible: true, hp: 30 },
  ],
  hazards: [
    { id: 'spl_bog_w', kind: 'bog_water', x: -7.5, z: -3.2, radius: 2.2 },
    { id: 'spl_spore_e', kind: 'poison_spore', x: 7.5, z: -3.2, radius: 2.0 },
    { id: 'spl_thorn_n', kind: 'thorn_vines', x: 0, z: -4.2, radius: 1.5 },
  ],
  weaponPickups: [],
  doorways: [],
};

export const DUNGEON_COMBAT_PIT_RING_TEMPLATE: RoomTemplate = {
  id: 'dungeon_combat_pit_ring',
  name: 'Chasm Ring',
  biomeId: 'mossy_forest',
  roomType: 'combat',
  isCombatRoom: true,
  layoutId: 'pit_ring',
  halfWidth: 13,
  halfDepth: 10,
  tileSize: 2,
  playerSpawn: { x: 0, z: 6.4, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'ring_shrine_c', kind: 'brazier', x: 0, z: 0, radius: 0.7, height: 1.6 },
    { id: 'ring_crate_w', kind: 'crate_cluster', x: -9.2, z: -4.8, radius: 0.95, height: 1.2, destructible: true, hp: 30 },
    { id: 'ring_crate_e', kind: 'crate_cluster', x: 9.2, z: -4.8, radius: 0.95, height: 1.2, destructible: true, hp: 30 },
  ],
  hazards: [
    { id: 'ring_pit_nw', kind: 'pit', x: -3.6, z: -3.2, radius: 1.6 },
    { id: 'ring_pit_ne', kind: 'pit', x: 3.6, z: -3.2, radius: 1.6 },
    { id: 'ring_pit_sw', kind: 'pit', x: -3.6, z: 3.2, radius: 1.6 },
    { id: 'ring_pit_se', kind: 'pit', x: 3.6, z: 3.2, radius: 1.6 },
    { id: 'ring_spore_w', kind: 'poison_spore', x: -8.2, z: 0, radius: 1.7 },
    { id: 'ring_bog_e', kind: 'bog_water', x: 8.2, z: 0, radius: 1.8 },
  ],
  weaponPickups: [],
  doorways: [],
};

export const DUNGEON_TREASURE_TEMPLATE: RoomTemplate = {
  id: 'dungeon_treasure_vault',
  name: 'Gilded Vault',
  biomeId: 'mossy_forest',
  roomType: 'treasure',
  isCombatRoom: false,
  halfWidth: 9,
  halfDepth: 7,
  tileSize: 2,
  playerSpawn: { x: 0, z: 4.0, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'tres_chest', kind: 'shrine', x: 0, z: -0.5, radius: 1.1, height: 2.2 },
    { id: 'tres_brazier_w', kind: 'brazier', x: -4.2, z: -3.2, radius: 0.6, height: 1.4 },
    { id: 'tres_brazier_e', kind: 'brazier', x: 4.2, z: -3.2, radius: 0.6, height: 1.4 },
  ],
  weaponPickups: [],
  doorways: [],
};

export const DUNGEON_SHOP_TEMPLATE: RoomTemplate = {
  id: 'dungeon_shop_peddler',
  name: 'Mossy Peddler',
  biomeId: 'mossy_forest',
  roomType: 'shop',
  isCombatRoom: false,
  halfWidth: 10,
  halfDepth: 8,
  tileSize: 2,
  playerSpawn: { x: 0, z: 4.5, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'shop_stall', kind: 'crate_cluster', x: 0, z: -1.8, radius: 1.25, height: 1.3 },
    { id: 'shop_brazier_w', kind: 'brazier', x: -4.5, z: -4.2, radius: 0.6, height: 1.4 },
    { id: 'shop_brazier_e', kind: 'brazier', x: 4.5, z: -4.2, radius: 0.6, height: 1.4 },
  ],
  weaponPickups: [],
  doorways: [],
};

export const DUNGEON_HEAL_TEMPLATE: RoomTemplate = {
  id: 'dungeon_heal_spring',
  name: 'Verdant Spring',
  biomeId: 'mossy_forest',
  roomType: 'heal',
  isCombatRoom: false,
  halfWidth: 9,
  halfDepth: 7,
  tileSize: 2,
  playerSpawn: { x: 0, z: 4.0, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'heal_fountain', kind: 'shrine', x: 0, z: -0.5, radius: 1.2, height: 2.8 },
    { id: 'heal_pillar_w', kind: 'pillar', x: -5.5, z: -3.5, radius: 0.85, height: 3.0 },
    { id: 'heal_pillar_e', kind: 'pillar', x: 5.5, z: -3.5, radius: 0.85, height: 3.0 },
  ],
  weaponPickups: [],
  doorways: [],
};

export const DUNGEON_SECRET_TEMPLATE: RoomTemplate = {
  id: 'dungeon_secret_alcove',
  name: 'Hidden Alcove',
  biomeId: 'mossy_forest',
  roomType: 'secret',
  isCombatRoom: false,
  halfWidth: 8,
  halfDepth: 6,
  tileSize: 2,
  playerSpawn: { x: 0, z: 3.2, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'sec_crate_w', kind: 'crate_cluster', x: -4.2, z: -2.2, radius: 0.9, height: 1.2, destructible: true, hp: 20 },
    { id: 'sec_crate_e', kind: 'crate_cluster', x: 4.2, z: -2.2, radius: 0.9, height: 1.2, destructible: true, hp: 20 },
  ],
  weaponPickups: [{ id: 'sec_wep_1', weaponId: 'crag_hammer', x: 0, z: -1.2 }],
  doorways: [],
};

export const LOBBY_HUB_ROOM: RoomTemplate = {
  id: 'lobby_hub',
  name: 'Barrow Camp',
  biomeId: 'mossy_forest',
  roomType: 'lobby',
  isCombatRoom: false,
  waveCount: 0,
  hasDummies: false,
  hasExitPortal: true,
  halfWidth: 12,
  halfDepth: 9,
  tileSize: 2,
  playerSpawn: { x: 0, z: 3.2, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'lobby_table', kind: 'crate_cluster', x: 0, z: 0, radius: 1.15, height: 1.05 },
    { id: 'lobby_torch_nw', kind: 'brazier', x: -3.2, z: -6.8, radius: 0.65, height: 1.5 },
    { id: 'lobby_torch_ne', kind: 'brazier', x: 3.2, z: -6.8, radius: 0.65, height: 1.5 },
    { id: 'lobby_torch_sw', kind: 'brazier', x: -8.5, z: 5.5, radius: 0.65, height: 1.5 },
    { id: 'lobby_torch_se', kind: 'brazier', x: 8.5, z: 5.5, radius: 0.65, height: 1.5 },
    { id: 'lobby_pillar_nw', kind: 'pillar', x: -8.8, z: -5.5, radius: 0.9, height: 3.2 },
    { id: 'lobby_pillar_ne', kind: 'pillar', x: 8.8, z: -5.5, radius: 0.9, height: 3.2 },
  ],
  weaponPickups: [
    { id: 'lobby_rack_sword', weaponId: 'iron_sword', x: -5.4, z: 6.9 },
    { id: 'lobby_rack_spear', weaponId: 'oak_spear', x: -2.7, z: 6.9 },
    { id: 'lobby_rack_hammer', weaponId: 'crag_hammer', x: 0, z: 6.9 },
    { id: 'lobby_rack_pistol', weaponId: 'amber_pistol', x: 2.7, z: 6.9 },
    { id: 'lobby_rack_staff', weaponId: 'thorn_staff', x: 5.4, z: 6.9 },
  ],
  doorways: [{ side: 'north', width: 4.2 }],
};

export const VOLCANO_LAVA_RIVER_TEMPLATE: RoomTemplate = {
  id: 'volcano_lava_river',
  name: 'Magma Channel',
  biomeId: 'volcano_forge',
  roomType: 'combat',
  isCombatRoom: true,
  waveCount: 2,
  layoutId: 'volcano_lava_river',
  halfWidth: 12,
  halfDepth: 9,
  tileSize: 2,
  playerSpawn: { x: 0, z: 6.2, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'vr_basalt_nw', kind: 'basalt_column', x: -8.2, z: -5.5, radius: 0.95, height: 3.4 },
    { id: 'vr_basalt_ne', kind: 'basalt_column', x: 8.2, z: -5.5, radius: 0.95, height: 3.4 },
    { id: 'vr_anvil_sw', kind: 'forge_anvil', x: -6.5, z: 4.5, radius: 0.85, height: 1.2 },
    { id: 'vr_slag_se', kind: 'slag_pile', x: 6.5, z: 4.5, radius: 0.9, height: 0.9, destructible: true, hp: 30 },
  ],
  hazards: [
    // Lava river running horizontally with a wide solid stone central path (x in [-2.5, 2.5]) and crumbling side bridges
    { id: 'vr_lava_w1', kind: 'lava_pool', x: -7.5, z: 0, radius: 2.1 },
    { id: 'vr_lava_w2', kind: 'lava_pool', x: -4.2, z: 0, radius: 1.45 },
    { id: 'vr_lava_e2', kind: 'lava_pool', x: 4.2, z: 0, radius: 1.45 },
    { id: 'vr_lava_e1', kind: 'lava_pool', x: 7.5, z: 0, radius: 2.1 },
    { id: 'vr_bridge_w', kind: 'crumbling_bridge', x: -4.2, z: 0, radius: 1.45 },
    { id: 'vr_bridge_e', kind: 'crumbling_bridge', x: 4.2, z: 0, radius: 1.45 },
    { id: 'vr_geyser_n', kind: 'geyser', x: 0, z: -3.5, radius: 1.35 },
  ],
  doorways: [],
};

export const VOLCANO_ISLAND_RING_TEMPLATE: RoomTemplate = {
  id: 'volcano_island_ring',
  name: 'Obsidian Ring',
  biomeId: 'volcano_forge',
  roomType: 'combat',
  isCombatRoom: true,
  waveCount: 2,
  layoutId: 'volcano_island_ring',
  halfWidth: 12,
  halfDepth: 9,
  tileSize: 2,
  playerSpawn: { x: 0, z: 6.2, facingAngle: -Math.PI / 2 },
  obstacles: [
    { id: 'vi_obsidian_c', kind: 'obsidian_shard', x: 0, z: 0, radius: 0.85, height: 2.2 },
    { id: 'vi_brazier_nw', kind: 'brazier', x: -7.8, z: -5.4, radius: 0.65, height: 1.5 },
    { id: 'vi_brazier_ne', kind: 'brazier', x: 7.8, z: -5.4, radius: 0.65, height: 1.5 },
    { id: 'vi_anvil_e', kind: 'forge_anvil', x: 7.8, z: 4.8, radius: 0.85, height: 1.2 },
  ],
  hazards: [
    // Four corner-ring lava pools leaving wide central & cardinal walkways between doors
    { id: 'vi_lava_nw', kind: 'lava_pool', x: -4.8, z: -3.4, radius: 1.85 },
    { id: 'vi_lava_ne', kind: 'lava_pool', x: 4.8, z: -3.4, radius: 1.85 },
    { id: 'vi_lava_sw', kind: 'lava_pool', x: -4.8, z: 3.4, radius: 1.85 },
    { id: 'vi_lava_se', kind: 'lava_pool', x: 4.8, z: 3.4, radius: 1.85 },
    { id: 'vi_geyser_w', kind: 'geyser', x: -8.2, z: 0, radius: 1.3 },
    { id: 'vi_boulder_e', kind: 'rolling_boulder', x: 9.8, z: -1.8, radius: 0.95 },
  ],
  doorways: [],
};

export const ROOM_REGISTRY: Record<string, RoomTemplate> = {
  [PHASE1_TEST_ROOM.id]: PHASE1_TEST_ROOM,
  [LOBBY_HUB_ROOM.id]: LOBBY_HUB_ROOM,
  [COMBAT_ARENA_ROOM.id]: COMBAT_ARENA_ROOM,
  [DUNGEON_START_TEMPLATE.id]: DUNGEON_START_TEMPLATE,
  [DUNGEON_HUB_TEMPLATE.id]: DUNGEON_HUB_TEMPLATE,
  [DUNGEON_BOSS_TEMPLATE.id]: DUNGEON_BOSS_TEMPLATE,
  [DUNGEON_COMBAT_OPEN_TEMPLATE.id]: DUNGEON_COMBAT_OPEN_TEMPLATE,
  [DUNGEON_COMBAT_PILLARS_TEMPLATE.id]: DUNGEON_COMBAT_PILLARS_TEMPLATE,
  [DUNGEON_COMBAT_CORRIDOR_TEMPLATE.id]: DUNGEON_COMBAT_CORRIDOR_TEMPLATE,
  [DUNGEON_COMBAT_SPLIT_LEDGE_TEMPLATE.id]: DUNGEON_COMBAT_SPLIT_LEDGE_TEMPLATE,
  [DUNGEON_COMBAT_PIT_RING_TEMPLATE.id]: DUNGEON_COMBAT_PIT_RING_TEMPLATE,
  [DUNGEON_TREASURE_TEMPLATE.id]: DUNGEON_TREASURE_TEMPLATE,
  [DUNGEON_SHOP_TEMPLATE.id]: DUNGEON_SHOP_TEMPLATE,
  [DUNGEON_HEAL_TEMPLATE.id]: DUNGEON_HEAL_TEMPLATE,
  [DUNGEON_SECRET_TEMPLATE.id]: DUNGEON_SECRET_TEMPLATE,
  [VOLCANO_LAVA_RIVER_TEMPLATE.id]: VOLCANO_LAVA_RIVER_TEMPLATE,
  [VOLCANO_ISLAND_RING_TEMPLATE.id]: VOLCANO_ISLAND_RING_TEMPLATE,
};
