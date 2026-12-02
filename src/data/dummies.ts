import '../content';
import { listDummies } from '../content/registry';
import type { WeightClass } from '../systems/combat/feel';

export interface DummyDefinition {
  id: string;
  name: string;
  weightClass: WeightClass;
  maxHp: number;
  radius: number;
  spawnX: number;
  spawnZ: number;
  attacksWithTelegraph: boolean;
  attackDamage: number;
  attackIntervalSec: number;
  telegraphDurationSec: number;
  attackRange: number;
  bodyColor: string;
  trimColor: string;
}

export const TRAINING_DUMMIES: readonly DummyDefinition[] = listDummies();
