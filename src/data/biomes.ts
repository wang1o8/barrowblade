export type BiomeId =
  | 'mossy_forest'
  | 'crypt_catacombs'
  | 'volcano_forge'
  | 'frozen_caverns'
  | 'sunken_temple'
  | 'mountain_peaks';

export interface BiomePalette {
  /** 5 base environment colors (lower saturation) */
  floorPrimary: string;
  floorSecondary: string;
  wallStone: string;
  trimWoodOrMetal: string;
  earthOrMortar: string;
  /** 1 high-contrast biome accent */
  accent: string;
  /** Shadow band tint (never neutral gray or pure black) */
  shadowTint: string;
  /** Horizon / background fog color */
  fogColor: string;
  /** Directional key light color + intensity */
  keyLightColor: string;
  keyLightIntensity: number;
  /** Hemisphere sky & ground fill colors */
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
}

export interface BiomePropRule {
  kind: string;
  weight: number;
  radius: number;
  height: number;
}

export interface BiomeMaterialSpec {
  floorRoughness: number;
  floorMetalness: number;
  wallRoughness: number;
  wallMetalness: number;
}

export interface BiomePack {
  id: BiomeId;
  name: string;
  palette: BiomePalette;
  materials: BiomeMaterialSpec;
  propSet: readonly BiomePropRule[];
  ambientVfxIds: readonly string[];
  hazardSet: readonly string[];
  enemyRoster: readonly string[];
  eliteRoster: readonly string[];
  bossId: string;
  extraRoomLayouts: readonly string[];
  musicId: string;
  scaling: {
    hpMult: number;
    damageMult: number;
    eliteChanceBonus: number;
    avgWaveBonus: number;
  };
}

export interface BiomeDefinition {
  id: BiomeId;
  name: string;
  palette: BiomePalette;
  hazards: readonly string[];
  bossId: string;
}

/** Constant across ALL biomes so the player is always immediately findable */
export const PLAYER_TEAM_ACCENT = {
  tunicPrimary: '#2F7CF6',
  tunicSecondary: '#2259B8',
  scarfCream: '#FFF3D1',
  skinWarm: '#F5C49E',
  leatherDark: '#5C3D2E',
  steelBright: '#C7D8E8',
  goldBuckle: '#F4B43A',
} as const;

export const BIOMES: Record<BiomeId, BiomeDefinition> = {
  mossy_forest: {
    id: 'mossy_forest',
    name: 'Mossy Forest Ruins',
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
    hazards: ['thorn_vines', 'poison_spores', 'bog_water', 'falling_logs'],
    bossId: 'bramble_warden',
  },
  crypt_catacombs: {
    id: 'crypt_catacombs',
    name: 'Crypt Catacombs',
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
    hazards: ['spike_floors', 'collapsing_tiles', 'skeleton_spawners'],
    bossId: 'ossuary_king',
  },
  volcano_forge: {
    id: 'volcano_forge',
    name: 'Volcano Forge',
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
    hazards: ['lava_pools', 'geysers', 'rolling_boulders', 'crumbling_bridges'],
    bossId: 'forge_titan',
  },
  frozen_caverns: {
    id: 'frozen_caverns',
    name: 'Frozen Caverns',
    palette: {
      floorPrimary: '#7BA5BE',
      floorSecondary: '#668FA8',
      wallStone: '#B8D4E3',
      trimWoodOrMetal: '#3E6B80',
      earthOrMortar: '#48677A',
      accent: '#7CF5B5',
      shadowTint: '#1B2D47',
      fogColor: '#243C57',
      keyLightColor: '#EBF8FF',
      keyLightIntensity: 1.5,
      hemiSkyColor: '#AEE0F5',
      hemiGroundColor: '#1B2D47',
      hemiIntensity: 0.9,
    },
    hazards: ['ice_floor', 'icicle_drops', 'freezing_water', 'blizzard_gusts'],
    bossId: 'glacier_wyrm',
  },
  sunken_temple: {
    id: 'sunken_temple',
    name: 'Sunken Temple',
    palette: {
      floorPrimary: '#5A8D87',
      floorSecondary: '#4C7A75',
      wallStone: '#B59E72',
      trimWoodOrMetal: '#8C744F',
      earthOrMortar: '#385C5B',
      accent: '#FF6B5E',
      shadowTint: '#16313A',
      fogColor: '#1F434C',
      keyLightColor: '#DDFBF2',
      keyLightIntensity: 1.48,
      hemiSkyColor: '#7EC4BA',
      hemiGroundColor: '#16313A',
      hemiIntensity: 0.86,
    },
    hazards: ['flooding_rooms', 'current_streams', 'tide_traps', 'pressure_plates'],
    bossId: 'coral_leviathan',
  },
  mountain_peaks: {
    id: 'mountain_peaks',
    name: 'Mountain Peaks',
    palette: {
      floorPrimary: '#788496',
      floorSecondary: '#677385',
      wallStone: '#B89E94',
      trimWoodOrMetal: '#8C6249',
      earthOrMortar: '#4F5969',
      accent: '#3CE09B',
      shadowTint: '#252F4A',
      fogColor: '#3E4B69',
      keyLightColor: '#FFD6B0',
      keyLightIntensity: 1.62,
      hemiSkyColor: '#F2B89B',
      hemiGroundColor: '#252F4A',
      hemiIntensity: 0.88,
    },
    hazards: ['wind_gusts', 'falling_rocks', 'narrow_ledges', 'lightning_strikes'],
    bossId: 'sky_monarch',
  },
};

export const BIOME_ORDER: readonly BiomeId[] = [
  'mossy_forest',
  'crypt_catacombs',
  'volcano_forge',
  'frozen_caverns',
  'sunken_temple',
  'mountain_peaks',
];

export const BIOME_PACKS: Partial<Record<BiomeId, BiomePack>> = {
  mossy_forest: {
    id: 'mossy_forest',
    name: BIOMES.mossy_forest.name,
    palette: BIOMES.mossy_forest.palette,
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
    ambientVfxIds: ['room_hazard_cue'],
    hazardSet: ['thorn_vines', 'poison_spore', 'bog_water'],
    enemyRoster: [
      'moss_rusher',
      'spore_kiter',
      'bramble_charger',
      'bark_shieldbearer',
      'puffball_bomber',
      'root_shaman',
    ],
    eliteRoster: ['moss_rusher', 'bark_shieldbearer', 'bramble_charger'],
    bossId: 'bramble_warden',
    extraRoomLayouts: [
      'dungeon_combat_open',
      'dungeon_combat_pillars',
      'dungeon_combat_corridor',
      'dungeon_combat_split_ledge',
      'dungeon_combat_pit_ring',
    ],
    musicId: 'music_mossy_ruins',
    scaling: {
      hpMult: 1.0,
      damageMult: 1.0,
      eliteChanceBonus: 0,
      avgWaveBonus: 0,
    },
  },
  crypt_catacombs: {
    id: 'crypt_catacombs',
    name: BIOMES.crypt_catacombs.name,
    palette: BIOMES.crypt_catacombs.palette,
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
    ambientVfxIds: ['crypt_dust_motes', 'crypt_candle_glow'],
    hazardSet: ['spike_floor', 'collapsing_tile', 'grave_mound'],
    enemyRoster: [
      'skeleton_grunt',
      'skeleton_archer',
      'bone_shieldbearer',
      'wraith',
      'coffin_brute',
      'necromancer',
    ],
    eliteRoster: ['skeleton_grunt', 'bone_shieldbearer', 'coffin_brute'],
    bossId: 'ossuary_king',
    extraRoomLayouts: [
      'dungeon_combat_open',
      'dungeon_combat_pillars',
      'dungeon_combat_corridor',
      'dungeon_combat_split_ledge',
      'dungeon_combat_pit_ring',
    ],
    musicId: 'music_crypt_catacombs',
    scaling: {
      hpMult: 1.35,
      damageMult: 1.2,
      eliteChanceBonus: 0.15,
      avgWaveBonus: 0.5,
    },
  },
  volcano_forge: {
    id: 'volcano_forge',
    name: BIOMES.volcano_forge.name,
    palette: BIOMES.volcano_forge.palette,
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
    ambientVfxIds: ['volcano_embers', 'volcano_ash', 'volcano_sparks', 'volcano_heat_shimmer'],
    hazardSet: ['lava_pool', 'geyser', 'rolling_boulder', 'crumbling_bridge'],
    enemyRoster: [
      'magma_grunt',
      'fire_imp',
      'forge_shieldbearer',
      'magma_slime',
      'forge_brute',
      'lava_leaper',
    ],
    eliteRoster: ['magma_grunt', 'forge_shieldbearer', 'forge_brute'],
    bossId: 'forge_titan',
    extraRoomLayouts: [
      'dungeon_combat_open',
      'dungeon_combat_pillars',
      'dungeon_combat_corridor',
      'volcano_lava_river',
      'volcano_island_ring',
    ],
    musicId: 'music_volcano_forge',
    scaling: {
      hpMult: 1.75,
      damageMult: 1.4,
      eliteChanceBonus: 0.3,
      avgWaveBonus: 1.0,
    },
  },
};

export function validateBiomePack(pack: unknown): string[] {
  const errors: string[] = [];
  if (!pack || typeof pack !== 'object') {
    return ['BiomePack must be an object'];
  }
  const p = pack as Partial<BiomePack>;
  if (!p.id) errors.push('missing id');
  if (!p.name) errors.push('missing name');
  if (!p.palette) {
    errors.push('missing palette');
  } else {
    const reqPalette: (keyof BiomePalette)[] = [
      'floorPrimary',
      'floorSecondary',
      'wallStone',
      'trimWoodOrMetal',
      'earthOrMortar',
      'accent',
      'shadowTint',
      'fogColor',
      'keyLightColor',
      'hemiSkyColor',
      'hemiGroundColor',
    ];
    for (const k of reqPalette) {
      if (!p.palette[k]) errors.push(`missing palette.${k}`);
    }
  }
  if (!p.materials) errors.push('missing materials');
  if (!Array.isArray(p.propSet) || p.propSet.length === 0) errors.push('missing propSet');
  if (!Array.isArray(p.ambientVfxIds)) errors.push('missing ambientVfxIds');
  if (!Array.isArray(p.hazardSet) || p.hazardSet.length === 0) errors.push('missing hazardSet');
  if (!Array.isArray(p.enemyRoster) || p.enemyRoster.length < 3) errors.push('enemyRoster must have >= 3 enemies');
  if (!Array.isArray(p.eliteRoster) || p.eliteRoster.length === 0) errors.push('missing eliteRoster');
  if (!p.bossId) errors.push('missing bossId');
  if (!Array.isArray(p.extraRoomLayouts) || p.extraRoomLayouts.length === 0) errors.push('missing extraRoomLayouts');
  if (!p.musicId) errors.push('missing musicId');
  if (!p.scaling || typeof p.scaling.hpMult !== 'number') errors.push('missing scaling');
  return errors;
}

export function hexToHueAndSat(hex: string): { hueDeg: number; sat: number } {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const sat = max === 0 ? 0 : d / max;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { hueDeg: h * 360, sat };
}

export function hueDistanceDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const toLin = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const r = toLin(parseInt(clean.slice(0, 2), 16) / 255);
  const g = toLin(parseInt(clean.slice(2, 4), 16) / 255);
  const b = toLin(parseInt(clean.slice(4, 6), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

if (typeof import.meta !== 'undefined' && (import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
  for (const pack of Object.values(BIOME_PACKS)) {
    const errs = validateBiomePack(pack);
    if (errs.length > 0) {
      console.error(`[BiomePack] Invalid pack '${pack?.id}':`, errs);
    }
  }
}
