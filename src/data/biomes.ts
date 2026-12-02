import '../content';
import { listBiomes } from '../content/registry';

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

const registeredBiomes = listBiomes();

export const BIOMES: Record<BiomeId, BiomeDefinition> = Object.fromEntries(
  registeredBiomes.map((b) => [
    b.id,
    {
      id: b.id,
      name: b.name,
      palette: b.palette,
      hazards: b.loreHazards ?? b.hazards,
      bossId: b.bossId,
    } satisfies BiomeDefinition,
  ])
) as Record<BiomeId, BiomeDefinition>;

export const BIOME_ORDER: readonly BiomeId[] = registeredBiomes.map((b) => b.id);

export const BIOME_PACKS: Partial<Record<BiomeId, BiomePack>> = Object.fromEntries(
  registeredBiomes
    .filter(
      (b) =>
        b.status !== 'stub' &&
        b.materials !== undefined &&
        b.propSet !== undefined &&
        b.music !== undefined &&
        b.scaling !== undefined
    )
    .map((b) => [
      b.id,
      {
        id: b.id,
        name: b.name,
        palette: b.palette,
        materials: b.materials!,
        propSet: b.propSet!,
        ambientVfxIds: b.ambientVfx ?? [],
        hazardSet: b.hazards,
        enemyRoster: b.enemyPool,
        eliteRoster: b.elitePool,
        bossId: b.bossId,
        extraRoomLayouts: b.rooms,
        musicId: b.music!,
        scaling: b.scaling!,
      } satisfies BiomePack,
    ])
) as Partial<Record<BiomeId, BiomePack>>;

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
