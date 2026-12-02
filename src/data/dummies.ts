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

export const TRAINING_DUMMIES: readonly DummyDefinition[] = [
  {
    id: 'dummy_light',
    name: 'Straw Wisp',
    weightClass: 'light',
    maxHp: 60,
    radius: 0.48,
    spawnX: -6.8,
    spawnZ: 0.6,
    attacksWithTelegraph: false,
    attackDamage: 0,
    attackIntervalSec: 0,
    telegraphDurationSec: 0,
    attackRange: 0,
    bodyColor: '#E3B964',
    trimColor: '#8B5A3C',
  },
  {
    id: 'dummy_medium',
    name: 'Oak Squire',
    weightClass: 'medium',
    maxHp: 100,
    radius: 0.54,
    spawnX: -3.2,
    spawnZ: -1.4,
    attacksWithTelegraph: false,
    attackDamage: 0,
    attackIntervalSec: 0,
    telegraphDurationSec: 0,
    attackRange: 0,
    bodyColor: '#A6754B',
    trimColor: '#4E6B48',
  },
  {
    id: 'dummy_heavy',
    name: 'Basalt Hulk',
    weightClass: 'heavy',
    maxHp: 180,
    radius: 0.68,
    spawnX: 3.2,
    spawnZ: -1.4,
    attacksWithTelegraph: false,
    attackDamage: 0,
    attackIntervalSec: 0,
    telegraphDurationSec: 0,
    attackRange: 0,
    bodyColor: '#767D73',
    trimColor: '#4C5C49',
  },
  {
    id: 'dummy_armored',
    name: 'Iron Bastion',
    weightClass: 'armored',
    maxHp: 140,
    radius: 0.6,
    spawnX: 6.8,
    spawnZ: 0.6,
    attacksWithTelegraph: false,
    attackDamage: 0,
    attackIntervalSec: 0,
    telegraphDurationSec: 0,
    attackRange: 0,
    bodyColor: '#98A8B8',
    trimColor: '#D49A3A',
  },
  {
    id: 'dummy_sparrer',
    name: 'Horned Sparrer',
    weightClass: 'medium',
    maxHp: 140,
    radius: 0.58,
    spawnX: 0,
    spawnZ: 0.2,
    attacksWithTelegraph: true,
    attackDamage: 2,
    attackIntervalSec: 2.3,
    telegraphDurationSec: 0.68,
    attackRange: 2.85,
    bodyColor: '#D45A48',
    trimColor: '#F4B43A',
  },
];
