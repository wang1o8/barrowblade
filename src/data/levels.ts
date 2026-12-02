import '../content';
import { getLevelSpecs } from '../content/registry';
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

export const LEVEL_ORDER: readonly LevelSpec[] = getLevelSpecs();

export function getLevelSpec(levelIndex: number): LevelSpec {
  const clamped = Math.max(0, Math.min(LEVEL_ORDER.length - 1, levelIndex));
  return LEVEL_ORDER[clamped];
}
