import './enemies';
import './boss';
import './rooms';
import './hazards';
import { registerBiome, type BiomeDef } from '../../registry';
import { MOSSY_FOREST_WAVES } from './enemies';

export const MOSSY_FOREST_BIOME: BiomeDef = {
  id: 'mossy_forest',
  name: 'Mossy Forest Ruins',
  level: 1,
  status: 'active',
  bossId: 'bramble_warden',
  bossTitle: 'Bramble Throne',
  rooms: [
    'dungeon_combat_open',
    'dungeon_combat_pillars',
    'dungeon_combat_corridor',
    'dungeon_combat_split_ledge',
    'dungeon_combat_pit_ring',
  ],
  enemyPool: [
    'moss_rusher',
    'spore_kiter',
    'bramble_charger',
    'bark_shieldbearer',
    'puffball_bomber',
    'root_shaman',
  ],
  elitePool: ['moss_rusher', 'bark_shieldbearer', 'bramble_charger'],
  combatWaves: MOSSY_FOREST_WAVES,
  hazards: ['thorn_vines', 'poison_spore', 'bog_water'],
  loreHazards: ['thorn_vines', 'poison_spores', 'bog_water', 'falling_logs'],
  palette: {
    floorPrimary: '#719168',
    floorSecondary: '#62805B',
    wallStone: '#838A7E',
    trimWoodOrMetal: '#7D5A40',
    earthOrMortar: '#52473B',
    accent: '#FF7B4A',
    shadowTint: '#253D32',
    fogColor: '#2E4539',
    keyLightColor: '#FFF1CF',
    keyLightIntensity: 1.75,
    hemiSkyColor: '#A9D1AE',
    hemiGroundColor: '#2D473A',
    hemiIntensity: 1.05,
  },
  materials: {
    floorRoughness: 0.88,
    floorMetalness: 0.04,
    wallRoughness: 0.9,
    wallMetalness: 0.05,
  },
  propSet: [
    { kind: 'pillar', weight: 3, radius: 0.95, height: 3.4 },
    { kind: 'brazier', weight: 2, radius: 0.65, height: 1.5 },
    { kind: 'crate_cluster', weight: 2, radius: 1.05, height: 1.2 },
  ],
  wallAccentStyle: 'mushroom',
  floor: { slippery: false },
  ambientVfx: ['room_hazard_cue'],
  music: 'music_mossy_ruins',
  scaling: {
    hpMult: 1.0,
    damageMult: 1.0,
    eliteChanceBonus: 0,
    avgWaveBonus: 0,
  },
};

registerBiome(MOSSY_FOREST_BIOME);
