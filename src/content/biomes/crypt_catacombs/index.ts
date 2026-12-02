import './enemies';
import './boss';
import './hazards';
import { registerBiome, type BiomeDef } from '../../registry';
import { CRYPT_CATACOMBS_WAVES } from './enemies';

export const CRYPT_CATACOMBS_BIOME: BiomeDef = {
  id: 'crypt_catacombs',
  name: 'Crypt Catacombs',
  level: 2,
  status: 'active',
  bossId: 'ossuary_king',
  bossTitle: 'Bone Regent',
  rooms: [
    'dungeon_combat_open',
    'dungeon_combat_pillars',
    'dungeon_combat_corridor',
    'dungeon_combat_split_ledge',
    'dungeon_combat_pit_ring',
  ],
  enemyPool: [
    'skeleton_grunt',
    'skeleton_archer',
    'bone_shieldbearer',
    'wraith',
    'coffin_brute',
    'necromancer',
  ],
  elitePool: ['skeleton_grunt', 'bone_shieldbearer', 'coffin_brute'],
  combatWaves: CRYPT_CATACOMBS_WAVES,
  hazards: ['spike_floor', 'collapsing_tile', 'grave_mound'],
  loreHazards: ['spike_floors', 'collapsing_tiles', 'skeleton_spawners'],
  palette: {
    floorPrimary: '#635D73',
    floorSecondary: '#534E63',
    wallStone: '#8A837A',
    trimWoodOrMetal: '#C9BEA8',
    earthOrMortar: '#3E394B',
    accent: '#FFA938',
    shadowTint: '#231D33',
    fogColor: '#2B253A',
    keyLightColor: '#FFD99E',
    keyLightIntensity: 1.45,
    hemiSkyColor: '#9187B3',
    hemiGroundColor: '#231D33',
    hemiIntensity: 0.8,
  },
  materials: {
    floorRoughness: 0.85,
    floorMetalness: 0.08,
    wallRoughness: 0.88,
    wallMetalness: 0.1,
  },
  propSet: [
    { kind: 'tombstone', weight: 3, radius: 0.72, height: 1.85 },
    { kind: 'coffin', weight: 2, radius: 1.05, height: 1.15 },
    { kind: 'candelabra', weight: 3, radius: 0.55, height: 1.9 },
    { kind: 'bone_pile', weight: 2, radius: 0.85, height: 0.8 },
    { kind: 'pillar', weight: 2, radius: 0.95, height: 3.4 },
  ],
  wallAccentStyle: 'candle',
  floor: { slippery: false },
  ambientVfx: ['crypt_dust_motes', 'crypt_candle_glow'],
  music: 'music_crypt_catacombs',
  scaling: {
    hpMult: 1.35,
    damageMult: 1.2,
    eliteChanceBonus: 0.15,
    avgWaveBonus: 0.5,
  },
  dungeonRules: {
    secretWallKind: 'coffin',
    remapObstacle: (o, idx, roomType) => {
      if (o.id.startsWith('secret_wall_')) return o;
      if (o.kind === 'brazier') return { ...o, kind: 'candelabra' as const };
      if (o.kind === 'crate_cluster') {
        return { ...o, kind: idx % 2 === 0 ? ('coffin' as const) : ('bone_pile' as const) };
      }
      if (o.kind === 'pillar' && idx % 3 === 1 && roomType !== 'boss') {
        return { ...o, kind: 'tombstone' as const, height: 1.8 };
      }
      return o;
    },
    extraObstacles: ({ id, roomType, halfWidth, halfDepth }) => {
      if (roomType === 'combat' || roomType === 'elite') {
        return [
          {
            id: `${id}_grave_mound_1`,
            kind: 'grave_mound',
            x: -halfWidth + 3.2,
            z: -halfDepth + 3.2,
            radius: 0.95,
            height: 0.85,
            destructible: true,
            hp: 40,
          },
          {
            id: `${id}_cobweb_nw`,
            kind: 'cobweb',
            x: -halfWidth + 1.1,
            z: -halfDepth + 1.1,
            radius: 0.65,
            height: 2.0,
          },
        ];
      }
      if (roomType === 'boss') {
        return [
          {
            id: `${id}_grave_mound_w`,
            kind: 'grave_mound',
            x: -halfWidth + 3.0,
            z: -2.5,
            radius: 0.95,
            height: 0.85,
            destructible: true,
            hp: 45,
          },
          {
            id: `${id}_grave_mound_e`,
            kind: 'grave_mound',
            x: halfWidth - 3.0,
            z: -2.5,
            radius: 0.95,
            height: 0.85,
            destructible: true,
            hp: 45,
          },
        ];
      }
      return [];
    },
    remapHazard: (h, idx) => {
      if (h.kind === 'thorn_vines' || h.kind === 'bog_water') {
        return { ...h, kind: 'spike_floor' as const };
      }
      if (h.kind === 'poison_spore') {
        return { ...h, kind: idx % 2 === 0 ? ('collapsing_tile' as const) : ('spike_floor' as const) };
      }
      return h;
    },
    fallbackCombatHazards: ({ id, roomType }) => {
      if (roomType !== 'combat' && roomType !== 'elite') return [];
      return [
        { id: `${id}_crypt_spike_1`, kind: 'spike_floor', x: -3.2, z: 0, radius: 1.45 },
        { id: `${id}_crypt_collapse_1`, kind: 'collapsing_tile', x: 3.2, z: 0, radius: 1.35 },
      ];
    },
  },
};

registerBiome(CRYPT_CATACOMBS_BIOME);
