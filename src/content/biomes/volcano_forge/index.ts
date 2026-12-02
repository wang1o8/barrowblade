import './enemies';
import './rooms';
import './hazards';
import { registerBiome, type BiomeDef } from '../../registry';
import { VOLCANO_FORGE_WAVES } from './enemies';

export const VOLCANO_FORGE_BIOME: BiomeDef = {
  id: 'volcano_forge',
  name: 'Volcano Forge',
  level: 3,
  status: 'partial',
  bossId: 'forge_titan',
  bossTitle: 'Forge Titan',
  rooms: [
    'dungeon_combat_open',
    'dungeon_combat_pillars',
    'dungeon_combat_corridor',
    'volcano_lava_river',
    'volcano_island_ring',
  ],
  enemyPool: [
    'magma_grunt',
    'fire_imp',
    'forge_shieldbearer',
    'magma_slime',
    'forge_brute',
    'lava_leaper',
  ],
  elitePool: ['magma_grunt', 'forge_shieldbearer', 'forge_brute'],
  combatWaves: VOLCANO_FORGE_WAVES,
  hazards: ['lava_pool', 'geyser', 'rolling_boulder', 'crumbling_bridge'],
  loreHazards: ['lava_pools', 'geysers', 'rolling_boulders', 'crumbling_bridges'],
  palette: {
    floorPrimary: '#5D403B',
    floorSecondary: '#4D3430',
    wallStone: '#43383B',
    trimWoodOrMetal: '#8F593A',
    earthOrMortar: '#352728',
    accent: '#FFD43B',
    shadowTint: '#2E1619',
    fogColor: '#3B1F1D',
    keyLightColor: '#FFC88A',
    keyLightIntensity: 1.6,
    hemiSkyColor: '#D97B48',
    hemiGroundColor: '#2E1619',
    hemiIntensity: 0.82,
  },
  materials: {
    floorRoughness: 0.86,
    floorMetalness: 0.08,
    wallRoughness: 0.9,
    wallMetalness: 0.1,
  },
  propSet: [
    { kind: 'basalt_column', weight: 3, radius: 0.95, height: 3.4 },
    { kind: 'forge_anvil', weight: 2, radius: 0.9, height: 1.3 },
    { kind: 'obsidian_shard', weight: 2, radius: 0.75, height: 2.0 },
    { kind: 'slag_pile', weight: 2, radius: 0.95, height: 0.9 },
    { kind: 'brazier', weight: 2, radius: 0.65, height: 1.5 },
  ],
  wallAccentStyle: 'crystal',
  floor: { slippery: false },
  ambientVfx: ['volcano_embers', 'volcano_ash', 'volcano_sparks', 'volcano_heat_shimmer'],
  music: 'music_volcano_forge',
  scaling: {
    hpMult: 1.75,
    damageMult: 1.4,
    eliteChanceBonus: 0.3,
    avgWaveBonus: 1.0,
  },
  dungeonRules: {
    remapObstacle: (o, idx, roomType) => {
      if (o.id.startsWith('secret_wall_')) return o;
      if (o.kind === 'crate_cluster') {
        return { ...o, kind: idx % 2 === 0 ? ('forge_anvil' as const) : ('slag_pile' as const) };
      }
      if (o.kind === 'pillar' && roomType !== 'boss') {
        return { ...o, kind: idx % 3 === 1 ? ('obsidian_shard' as const) : ('basalt_column' as const) };
      }
      return o;
    },
    extraObstacles: ({ id, roomType, halfWidth, halfDepth }) => {
      if (roomType !== 'combat' && roomType !== 'elite') return [];
      return [
        {
          id: `${id}_chain_nw`,
          kind: 'hanging_chain',
          x: -halfWidth + 1.2,
          z: -halfDepth + 1.2,
          radius: 0.55,
          height: 2.8,
        },
      ];
    },
    remapHazard: (h) => {
      if (h.kind === 'bog_water') return { ...h, kind: 'lava_pool' as const };
      if (h.kind === 'poison_spore' || h.kind === 'thorn_vines') return { ...h, kind: 'geyser' as const };
      return h;
    },
    fallbackCombatHazards: ({ id, roomType }) => {
      if (roomType !== 'combat' && roomType !== 'elite') return [];
      return [
        { id: `${id}_volc_lava_1`, kind: 'lava_pool', x: -4.2, z: -2.6, radius: 1.55 },
        { id: `${id}_volc_geyser_1`, kind: 'geyser', x: 3.8, z: 2.4, radius: 1.3 },
      ];
    },
  },
};

registerBiome(VOLCANO_FORGE_BIOME);
