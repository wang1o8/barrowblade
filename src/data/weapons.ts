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

export const WEAPONS: Record<string, WeaponDefinition> = {
  bare_hands: {
    id: 'bare_hands',
    name: 'Bare Hands',
    category: 'melee',
    rarity: 'starter',
    archetype: 'brawler_combo',
    baseDamage: 14,
    energyCost: 0,
    critBonus: 0.05,
    weight: 0.85,
    hitstopTier: 'light',
    tintHex: '#FFF3D1',
    accentHex: '#2F7CF6',
    trailAnchor: { x: 0, y: -0.2, z: 0.25 },
    description: 'Permanent brawler base style ending in a heavy knockback uppercut.',
    comboSteps: [
      {
        name: 'Quick Jab',
        damageMultiplier: 1.0,
        range: 1.9,
        arcDegrees: 105,
        windupMs: 70,
        strikeMs: 85,
        followThroughMs: 65,
        recoveryMs: 130,
        lungeSpeed: 5.5,
        knockback: 2.2,
        hitstopTier: 'light',
      },
      {
        name: 'Hook Cross',
        damageMultiplier: 1.15,
        range: 2.0,
        arcDegrees: 115,
        windupMs: 75,
        strikeMs: 90,
        followThroughMs: 70,
        recoveryMs: 145,
        lungeSpeed: 6.4,
        knockback: 3.0,
        hitstopTier: 'medium',
      },
      {
        name: 'Crag Uppercut',
        damageMultiplier: 1.65,
        range: 2.25,
        arcDegrees: 140,
        windupMs: 110,
        strikeMs: 105,
        followThroughMs: 110,
        recoveryMs: 210,
        lungeSpeed: 8.8,
        knockback: 8.5,
        hitstopTier: 'heavy',
      },
    ],
  },
  iron_sword: {
    id: 'iron_sword',
    name: 'Iron Broadsword',
    category: 'melee',
    rarity: 'common',
    archetype: 'sword_slash',
    baseDamage: 18,
    energyCost: 0,
    critBonus: 0.08,
    weight: 1.0,
    hitstopTier: 'medium',
    tintHex: '#C8D4E0',
    accentHex: '#E0A43B',
    trailAnchor: { x: 0, y: 0.92, z: 0.05 },
    description: 'Balanced 3-slash broadsword combo with sweeping cleave arcs.',
    comboSteps: [
      {
        name: 'Forehand Cleave',
        damageMultiplier: 1.0,
        range: 2.45,
        arcDegrees: 135,
        windupMs: 85,
        strikeMs: 90,
        followThroughMs: 75,
        recoveryMs: 140,
        lungeSpeed: 5.8,
        knockback: 3.2,
        hitstopTier: 'medium',
      },
      {
        name: 'Backhand Arc',
        damageMultiplier: 1.15,
        range: 2.55,
        arcDegrees: 145,
        windupMs: 85,
        strikeMs: 95,
        followThroughMs: 75,
        recoveryMs: 145,
        lungeSpeed: 6.2,
        knockback: 3.8,
        hitstopTier: 'medium',
      },
      {
        name: 'Executioner Sweep',
        damageMultiplier: 1.5,
        range: 2.8,
        arcDegrees: 165,
        windupMs: 120,
        strikeMs: 110,
        followThroughMs: 110,
        recoveryMs: 215,
        lungeSpeed: 8.2,
        knockback: 6.8,
        hitstopTier: 'heavy',
      },
    ],
  },
  oak_spear: {
    id: 'oak_spear',
    name: 'Ashwood Pike',
    category: 'melee',
    rarity: 'common',
    archetype: 'spear_thrust',
    baseDamage: 16,
    energyCost: 0,
    critBonus: 0.14,
    weight: 0.9,
    hitstopTier: 'light',
    tintHex: '#B9C7D4',
    accentHex: '#8C5E3C',
    trailAnchor: { x: 0, y: 1.25, z: 0.04 },
    description: 'Long-reach thrusting pike that skewers targets safely from range.',
    comboSteps: [
      {
        name: 'Quick Poke',
        damageMultiplier: 0.95,
        range: 3.45,
        arcDegrees: 54,
        windupMs: 75,
        strikeMs: 85,
        followThroughMs: 65,
        recoveryMs: 125,
        lungeSpeed: 6.2,
        knockback: 2.6,
        hitstopTier: 'light',
      },
      {
        name: 'Lunging Thrust',
        damageMultiplier: 1.1,
        range: 3.65,
        arcDegrees: 54,
        windupMs: 85,
        strikeMs: 90,
        followThroughMs: 70,
        recoveryMs: 135,
        lungeSpeed: 7.5,
        knockback: 3.4,
        hitstopTier: 'medium',
      },
      {
        name: 'Skewer Surge',
        damageMultiplier: 1.45,
        range: 4.05,
        arcDegrees: 62,
        windupMs: 115,
        strikeMs: 105,
        followThroughMs: 95,
        recoveryMs: 195,
        lungeSpeed: 10.5,
        knockback: 7.4,
        hitstopTier: 'heavy',
      },
    ],
  },
  crag_hammer: {
    id: 'crag_hammer',
    name: 'Cragwar Hammer',
    category: 'heavy',
    rarity: 'uncommon',
    archetype: 'hammer_slam',
    baseDamage: 30,
    energyCost: 0,
    critBonus: 0.08,
    weight: 1.65,
    hitstopTier: 'heavy',
    tintHex: '#828C96',
    accentHex: '#FF8A3D',
    trailAnchor: { x: 0, y: 0.88, z: 0.14 },
    description: 'Massive maul slamming a shockwave AoE with crushing 120ms hitstop.',
    comboSteps: [
      {
        name: 'Earthbreaker Slam',
        damageMultiplier: 1.0,
        range: 2.55,
        arcDegrees: 180,
        windupMs: 225,
        strikeMs: 115,
        followThroughMs: 140,
        recoveryMs: 280,
        lungeSpeed: 4.8,
        knockback: 9.6,
        hitstopTier: 'heavy',
        hitstopMs: 120,
        aoeRadius: 2.65,
      },
      {
        name: 'Avalanche Smash',
        damageMultiplier: 1.25,
        range: 2.8,
        arcDegrees: 210,
        windupMs: 245,
        strikeMs: 120,
        followThroughMs: 160,
        recoveryMs: 320,
        lungeSpeed: 5.5,
        knockback: 11.4,
        hitstopTier: 'heavy',
        hitstopMs: 130,
        aoeRadius: 3.0,
      },
    ],
  },
  amber_pistol: {
    id: 'amber_pistol',
    name: 'Flintlock Pistol',
    category: 'ranged',
    rarity: 'common',
    archetype: 'pistol_shot',
    baseDamage: 15,
    energyCost: 3,
    critBonus: 0.16,
    weight: 0.6,
    hitstopTier: 'light',
    tintHex: '#E0A43B',
    accentHex: '#6E4A32',
    trailAnchor: { x: 0, y: 0.14, z: 0.56 },
    description: 'Crisp hand-cannon firing high-speed brass slugs; hold to charge.',
    projectile: {
      speed: 25,
      radius: 0.24,
      lifetimeSec: 0.85,
      color: '#FFD447',
      trailColor: '#FF8A3D',
      chargeMaxMs: 320,
      chargeDamageMult: 1.55,
    },
    comboSteps: [
      {
        name: 'Brass Shot',
        damageMultiplier: 1.0,
        range: 14.0,
        arcDegrees: 12,
        windupMs: 65,
        strikeMs: 55,
        followThroughMs: 55,
        recoveryMs: 165,
        lungeSpeed: -1.8,
        knockback: 3.0,
        hitstopTier: 'light',
      },
    ],
  },
  thorn_staff: {
    id: 'thorn_staff',
    name: 'Briarwood Staff',
    category: 'magic',
    rarity: 'uncommon',
    archetype: 'staff_bolt',
    baseDamage: 19,
    energyCost: 5,
    critBonus: 0.12,
    weight: 0.75,
    hitstopTier: 'medium',
    tintHex: '#5E8A47',
    accentHex: '#4CE8FF',
    trailAnchor: { x: 0, y: 1.15, z: 0.08 },
    description: 'Arcane focus casting glowing crystal bolts (placeholder VFX until Phase 6).',
    projectile: {
      speed: 16,
      radius: 0.34,
      lifetimeSec: 1.15,
      color: '#4CE8FF',
      trailColor: '#8BFAFF',
    },
    comboSteps: [
      {
        name: 'Crystal Bolt',
        damageMultiplier: 1.0,
        range: 13.0,
        arcDegrees: 16,
        windupMs: 115,
        strikeMs: 70,
        followThroughMs: 75,
        recoveryMs: 175,
        lungeSpeed: 1.2,
        knockback: 4.2,
        hitstopTier: 'medium',
      },
    ],
  },
};

export const RACK_WEAPON_IDS: readonly string[] = [
  'iron_sword',
  'oak_spear',
  'crag_hammer',
  'amber_pistol',
  'thorn_staff',
];
