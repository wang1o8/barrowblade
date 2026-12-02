import '../content';
import { buildRecordFromList, listWeapons } from '../content/registry';
import type { HitstopTier } from '../systems/combat/feel';

export type WeaponCategory = 'melee' | 'ranged' | 'magic' | 'heavy';
export type WeaponRarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'epic';
export type WeaponAttackArchetype =
  | 'brawler_combo'
  | 'sword_slash'
  | 'spear_thrust'
  | 'hammer_slam'
  | 'pistol_shot'
  | 'staff_bolt';

export interface ProjectileWeaponSpec {
  speed: number;
  radius: number;
  lifetimeSec: number;
  color: string;
  trailColor: string;
  chargeMaxMs?: number;
  chargeDamageMult?: number;
}

export interface ComboStepData {
  name: string;
  damageMultiplier: number;
  range: number;
  arcDegrees: number;
  windupMs: number;
  strikeMs: number;
  followThroughMs: number;
  recoveryMs: number;
  lungeSpeed: number;
  knockback: number;
  hitstopTier?: HitstopTier;
  hitstopMs?: number;
  aoeRadius?: number;
}

export interface WeaponDefinition {
  id: string;
  name: string;
  category: WeaponCategory;
  rarity: WeaponRarity;
  archetype: WeaponAttackArchetype;
  baseDamage: number;
  energyCost: number;
  critBonus: number;
  weight: number;
  hitstopTier: HitstopTier;
  tintHex: string;
  accentHex: string;
  trailAnchor: { x: number; y: number; z: number };
  description: string;
  projectile?: ProjectileWeaponSpec;
  comboSteps: readonly ComboStepData[];
}

const registeredWeapons = listWeapons();

export const WEAPONS: Record<string, WeaponDefinition> = buildRecordFromList(registeredWeapons);

export const RACK_WEAPON_IDS: readonly string[] = registeredWeapons
  .filter((w) => w.rarity !== 'starter')
  .map((w) => w.id);
