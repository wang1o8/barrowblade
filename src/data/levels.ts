import type { BiomeId } from './biomes';

export interface LevelScalingSpec {
  hpMult: number;
  damageMult: number;
  eliteChanceBonus: number;
  avgWaveBonus: number;
}

export interface LevelSpec {
  levelNumber: number;
  biomeId: BiomeId;
  bossId: string;
  scaling: LevelScalingSpec;
}

export const LEVEL_ORDER: readonly LevelSpec[] = [
  {
    levelNumber: 1,
    biomeId: 'mossy_forest',
    bossId: 'bramble_warden',
    scaling: {
      hpMult: 1.0,
      damageMult: 1.0,
      eliteChanceBonus: 0,
      avgWaveBonus: 0,
    },
  },
  {
    levelNumber: 2,
    biomeId: 'crypt_catacombs',
    bossId: 'ossuary_king',
    scaling: {
      hpMult: 1.35,
      damageMult: 1.2,
      eliteChanceBonus: 0.15,
      avgWaveBonus: 0.5,
    },
  },
  {
    levelNumber: 3,
    biomeId: 'volcano_forge',
    bossId: 'forge_titan',
    scaling: {
      hpMult: 1.75,
      damageMult: 1.4,
      eliteChanceBonus: 0.3,
      avgWaveBonus: 1.0,
    },
  },
];

export function getLevelSpec(levelIndex: number): LevelSpec {
  const clamped = Math.max(0, Math.min(LEVEL_ORDER.length - 1, levelIndex));
  return LEVEL_ORDER[clamped];
}
