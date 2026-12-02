import type { BiomeId } from './biomes';
import type { WeightClass } from '../systems/combat/feel';

export type EnemyArchetypeId =
  | 'moss_rusher'
  | 'spore_kiter'
  | 'bramble_charger'
  | 'bark_shieldbearer'
  | 'puffball_bomber'
  | 'root_shaman'
  | 'thorn_sprite'
  | 'skeleton_grunt'
  | 'skeleton_archer'
  | 'bone_shieldbearer'
  | 'wraith'
  | 'coffin_brute'
  | 'necromancer'
  | 'magma_grunt'
  | 'fire_imp'
  | 'forge_shieldbearer'
  | 'magma_slime'
  | 'forge_brute'
  | 'lava_leaper';

export type EnemyBehaviorRole =
  | 'rusher'
  | 'kiter'
  | 'charger'
  | 'shielded'
  | 'exploder'
  | 'summoner'
  | 'minion';

export type TelegraphShape = 'circle' | 'line' | 'cone';
export type EnemyAttackKind = 'melee' | 'projectile' | 'charge' | 'explode' | 'summon' | 'blink';

export interface EnemyAttackSpec {
  id: string;
  name: string;
  /** Minimum 400ms for all enemy attacks so players always have fair reaction & parry timing */
  windupMs: number;
  telegraphShape: TelegraphShape;
  activeMs: number;
  recoveryMs: number;
  damage: number;
  knockback: number;
  range: number;
  /** Cone full angle (degrees), line half-width (units), or circle AoE radius (units) */
  widthOrAngle: number;
  requiresToken: boolean;
  kind: EnemyAttackKind;
  projectileSpeed?: number;
  projectileRadius?: number;
  dashSpeed?: number;
  selfDestruct?: boolean;
  comboSteps?: number;
}

export interface EnemyBiomeVariant {
  name: string;
  bodyColor: string;
  trimColor: string;
  accentColor: string;
}

export interface EnemyDefinition {
  id: EnemyArchetypeId;
  name: string;
  role: EnemyBehaviorRole;
  silhouetteId: string;
  variantOf?: EnemyArchetypeId;
  accessory?: 'skull' | 'helmet' | 'bones' | 'crown';
  hp: number;
  speed: number;
  radius: number;
  weightClass: WeightClass;
  isElite?: boolean;
  hasFrontShield?: boolean;
  shieldArcDeg?: number;
  shieldBlockDamageReduction?: number;
  shieldKnockbackReduction?: number;
  maxGuardPosture?: number;
  preferredRange: number;
  kiteBackRange?: number;
  aggroRange: number;
  summonLimit?: number;
  summonArchetypeId?: EnemyArchetypeId;
  armorDamageReduction?: number;
  postBlinkVulnerableMult?: number;
  teleportAfterSummon?: boolean;
  despawnSummonsOnDeath?: boolean;
  splitOnDeath?: boolean;
  leavesLavaPuddle?: boolean;
  submergesInLava?: boolean;
  attackList: readonly EnemyAttackSpec[];
  biomeVariants: Partial<Record<BiomeId, EnemyBiomeVariant>>;
}

export const ENEMIES: Record<EnemyArchetypeId, EnemyDefinition> = {
  moss_rusher: {
    id: 'moss_rusher',
    name: 'Bramble Fang',
    role: 'rusher',
    silhouetteId: 'hunched_wolf_goblin',
    hp: 46,
    speed: 4.9,
    radius: 0.56,
    weightClass: 'light',
    preferredRange: 1.65,
    aggroRange: 18,
    attackList: [
      {
        id: 'claw_lunge',
        name: 'Claw Lunge',
        windupMs: 480,
        telegraphShape: 'cone',
        activeMs: 140,
        recoveryMs: 650,
        damage: 1,
        knockback: 5.5,
        range: 2.35,
        widthOrAngle: 95,
        requiresToken: true,
        kind: 'melee',
      },
    ],
    biomeVariants: {
      mossy_forest: {
        name: 'Bramble Fang',
        bodyColor: '#D65A38',
        trimColor: '#E8C57B',
        accentColor: '#FFE066',
      },
    },
  },
  spore_kiter: {
    id: 'spore_kiter',
    name: 'Spore Slinger',
    role: 'kiter',
    silhouetteId: 'bulbous_mushroom_cap',
    hp: 38,
    speed: 3.6,
    radius: 0.55,
    weightClass: 'light',
    preferredRange: 7.4,
    kiteBackRange: 4.5,
    aggroRange: 20,
    attackList: [
      {
        id: 'spore_shot',
        name: 'Spore Volley',
        windupMs: 560,
        telegraphShape: 'line',
        activeMs: 120,
        recoveryMs: 1050,
        damage: 1,
        knockback: 4.0,
        range: 12.5,
        widthOrAngle: 0.34,
        requiresToken: true,
        kind: 'projectile',
        projectileSpeed: 10.5,
        projectileRadius: 0.32,
      },
    ],
    biomeVariants: {
      mossy_forest: {
        name: 'Spore Slinger',
        bodyColor: '#E54E5A',
        trimColor: '#F6E4BA',
        accentColor: '#FF4D94',
      },
    },
  },
  bramble_charger: {
    id: 'bramble_charger',
    name: 'Timberhorn Boar',
    role: 'charger',
    silhouetteId: 'tusked_horned_beast',
    hp: 76,
    speed: 3.4,
    radius: 0.72,
    weightClass: 'heavy',
    preferredRange: 7.6,
    aggroRange: 20,
    attackList: [
      {
        id: 'tusk_stampede',
        name: 'Tusk Stampede',
        windupMs: 680,
        telegraphShape: 'line',
        activeMs: 460,
        recoveryMs: 950,
        damage: 2,
        knockback: 10.5,
        range: 8.6,
        widthOrAngle: 0.76,
        requiresToken: true,
        kind: 'charge',
        dashSpeed: 16.5,
      },
    ],
    biomeVariants: {
      mossy_forest: {
        name: 'Timberhorn Boar',
        bodyColor: '#C46233',
        trimColor: '#F3DFB6',
        accentColor: '#FF9E3B',
      },
    },
  },
  bark_shieldbearer: {
    id: 'bark_shieldbearer',
    name: 'Oakheart Bulwark',
    role: 'shielded',
    silhouetteId: 'tower_shield_knight',
    hp: 64,
    speed: 2.75,
    radius: 0.68,
    weightClass: 'armored',
    isElite: true,
    hasFrontShield: true,
    shieldArcDeg: 135,
    shieldBlockDamageReduction: 0.6,
    shieldKnockbackReduction: 0.5,
    maxGuardPosture: 40,
    preferredRange: 1.85,
    aggroRange: 18,
    attackList: [
      {
        id: 'shield_cleave',
        name: 'Bulwark Slam',
        windupMs: 680,
        telegraphShape: 'cone',
        activeMs: 160,
        recoveryMs: 950,
        damage: 1,
        knockback: 5.5,
        range: 2.5,
        widthOrAngle: 110,
        requiresToken: true,
        kind: 'melee',
      },
    ],
    biomeVariants: {
      mossy_forest: {
        name: 'Oakheart Bulwark',
        bodyColor: '#4389A8',
        trimColor: '#D69B4E',
        accentColor: '#FFF3D1',
      },
    },
  },
  puffball_bomber: {
    id: 'puffball_bomber',
    name: 'Blight Puffball',
    role: 'exploder',
    silhouetteId: 'spiked_fuse_sphere',
    hp: 32,
    speed: 5.3,
    radius: 0.58,
    weightClass: 'light',
    preferredRange: 2.1,
    aggroRange: 20,
    attackList: [
      {
        id: 'spore_detonation',
        name: 'Spore Detonation',
        windupMs: 760,
        telegraphShape: 'circle',
        activeMs: 150,
        recoveryMs: 400,
        damage: 2,
        knockback: 11.0,
        range: 3.15,
        widthOrAngle: 3.15,
        requiresToken: false,
        kind: 'explode',
        selfDestruct: true,
      },
    ],
    biomeVariants: {
      mossy_forest: {
        name: 'Blight Puffball',
        bodyColor: '#E5B832',
        trimColor: '#D9438A',
        accentColor: '#FFF078',
      },
    },
  },
  root_shaman: {
    id: 'root_shaman',
    name: 'Lichen Shaman',
    role: 'summoner',
    silhouetteId: 'antler_totem_mystic',
    hp: 62,
    speed: 2.9,
    radius: 0.62,
    weightClass: 'medium',
    isElite: true,
    preferredRange: 8.8,
    kiteBackRange: 5.2,
    aggroRange: 22,
    summonLimit: 2,
    summonArchetypeId: 'thorn_sprite',
    attackList: [
      {
        id: 'summon_thornlings',
        name: 'Briar Summon',
        windupMs: 740,
        telegraphShape: 'circle',
        activeMs: 160,
        recoveryMs: 2600,
        damage: 0,
        knockback: 0,
        range: 2.2,
        widthOrAngle: 2.2,
        requiresToken: true,
        kind: 'summon',
      },
      {
        id: 'hex_bolt',
        name: 'Lichen Bolt',
        windupMs: 540,
        telegraphShape: 'line',
        activeMs: 120,
        recoveryMs: 1200,
        damage: 1,
        knockback: 4.5,
        range: 12.5,
        widthOrAngle: 0.34,
        requiresToken: true,
        kind: 'projectile',
        projectileSpeed: 9.2,
        projectileRadius: 0.34,
      },
    ],
    biomeVariants: {
      mossy_forest: {
        name: 'Lichen Shaman',
        bodyColor: '#7B4CE0',
        trimColor: '#E0C794',
        accentColor: '#66FFB2',
      },
    },
  },
  thorn_sprite: {
    id: 'thorn_sprite',
    name: 'Thornling',
    role: 'minion',
    silhouetteId: 'spiky_acorn_imp',
    hp: 20,
    speed: 4.8,
    radius: 0.42,
    weightClass: 'light',
    preferredRange: 1.4,
    aggroRange: 18,
    attackList: [
      {
        id: 'thorn_nip',
        name: 'Thorn Nip',
        windupMs: 440,
        telegraphShape: 'circle',
        activeMs: 120,
        recoveryMs: 780,
        damage: 1,
        knockback: 3.4,
        range: 1.75,
        widthOrAngle: 1.75,
        requiresToken: true,
        kind: 'melee',
      },
    ],
    biomeVariants: {
      mossy_forest: {
        name: 'Thornling',
        bodyColor: '#A6C447',
        trimColor: '#8C5835',
        accentColor: '#FFE875',
      },
    },
  },
  skeleton_grunt: {
    id: 'skeleton_grunt',
    name: 'Crypt Skeleton',
    role: 'rusher',
    variantOf: 'moss_rusher',
    accessory: 'skull',
    silhouetteId: 'crypt_skeleton_grunt',
    hp: 34,
    speed: 4.5,
    radius: 0.56,
    weightClass: 'light',
    preferredRange: 1.7,
    aggroRange: 19,
    attackList: [
      {
        id: 'bone_slash',
        name: 'Bone Slash',
        windupMs: 440,
        telegraphShape: 'cone',
        activeMs: 120,
        recoveryMs: 740,
        damage: 1,
        knockback: 4.8,
        range: 2.05,
        widthOrAngle: 92,
        requiresToken: true,
        kind: 'melee',
      },
    ],
    biomeVariants: {
      crypt_catacombs: {
        name: 'Crypt Skeleton',
        bodyColor: '#E8DFCA',
        trimColor: '#5B6275',
        accentColor: '#FFB347',
      },
    },
  },
  skeleton_archer: {
    id: 'skeleton_archer',
    name: 'Bone Marksman',
    role: 'kiter',
    variantOf: 'spore_kiter',
    accessory: 'skull',
    silhouetteId: 'crypt_skeleton_archer',
    hp: 30,
    speed: 3.4,
    radius: 0.55,
    weightClass: 'light',
    preferredRange: 8.6,
    kiteBackRange: 4.8,
    aggroRange: 21,
    attackList: [
      {
        id: 'bone_bolt',
        name: 'Bone Bolt',
        windupMs: 520,
        telegraphShape: 'line',
        activeMs: 120,
        recoveryMs: 1120,
        damage: 1,
        knockback: 4.2,
        range: 13.5,
        widthOrAngle: 0.34,
        requiresToken: true,
        kind: 'projectile',
        projectileSpeed: 11.2,
        projectileRadius: 0.3,
      },
    ],
    biomeVariants: {
      crypt_catacombs: {
        name: 'Bone Marksman',
        bodyColor: '#E8DFCA',
        trimColor: '#4E5468',
        accentColor: '#78E0FF',
      },
    },
  },
  bone_shieldbearer: {
    id: 'bone_shieldbearer',
    name: 'Bone Shieldbearer',
    role: 'shielded',
    variantOf: 'bark_shieldbearer',
    accessory: 'helmet',
    silhouetteId: 'crypt_bone_shieldbearer',
    hp: 58,
    speed: 2.9,
    radius: 0.68,
    weightClass: 'heavy',
    hasFrontShield: true,
    shieldArcDeg: 135,
    shieldBlockDamageReduction: 0.85,
    shieldKnockbackReduction: 0.75,
    maxGuardPosture: 48,
    preferredRange: 1.9,
    aggroRange: 19,
    attackList: [
      {
        id: 'ossuary_bash',
        name: 'Ossuary Bash',
        windupMs: 560,
        telegraphShape: 'cone',
        activeMs: 150,
        recoveryMs: 980,
        damage: 1,
        knockback: 7.4,
        range: 2.25,
        widthOrAngle: 88,
        requiresToken: true,
        kind: 'melee',
      },
    ],
    biomeVariants: {
      crypt_catacombs: {
        name: 'Bone Shieldbearer',
        bodyColor: '#D6CEBA',
        trimColor: '#3E4354',
        accentColor: '#FFB347',
      },
    },
  },
  wraith: {
    id: 'wraith',
    name: 'Crypt Wraith',
    role: 'rusher',
    silhouetteId: 'floating_tattered_wraith',
    hp: 42,
    speed: 4.9,
    radius: 0.56,
    weightClass: 'light',
    preferredRange: 4.8,
    aggroRange: 21,
    postBlinkVulnerableMult: 1.35,
    attackList: [
      {
        id: 'wraith_blink_slash',
        name: 'Spectral Blink',
        windupMs: 500,
        telegraphShape: 'circle',
        activeMs: 150,
        recoveryMs: 950,
        damage: 1,
        knockback: 5.5,
        range: 6.2,
        widthOrAngle: 1.95,
        requiresToken: true,
        kind: 'blink',
      },
    ],
    biomeVariants: {
      crypt_catacombs: {
        name: 'Crypt Wraith',
        bodyColor: '#56617A',
        trimColor: '#2B3040',
        accentColor: '#66F2FF',
      },
    },
  },
  coffin_brute: {
    id: 'coffin_brute',
    name: 'Coffin Brute',
    role: 'charger',
    silhouetteId: 'armored_coffin_juggernaut',
    hp: 86,
    speed: 2.5,
    radius: 0.84,
    weightClass: 'heavy',
    isElite: true,
    maxGuardPosture: 65,
    armorDamageReduction: 0.4,
    preferredRange: 2.4,
    aggroRange: 20,
    attackList: [
      {
        id: 'coffin_three_slam',
        name: 'Triple Coffin Slam',
        windupMs: 620,
        telegraphShape: 'circle',
        activeMs: 160,
        recoveryMs: 1180,
        damage: 1,
        knockback: 7.8,
        range: 2.75,
        widthOrAngle: 2.55,
        requiresToken: true,
        kind: 'melee',
        comboSteps: 3,
      },
    ],
    biomeVariants: {
      crypt_catacombs: {
        name: 'Coffin Brute',
        bodyColor: '#6E697A',
        trimColor: '#3C3947',
        accentColor: '#FFB347',
      },
    },
  },
  necromancer: {
    id: 'necromancer',
    name: 'Crypt Necromancer',
    role: 'summoner',
    silhouetteId: 'horned_skull_necromancer',
    hp: 66,
    speed: 2.8,
    radius: 0.62,
    weightClass: 'medium',
    isElite: true,
    preferredRange: 9.2,
    kiteBackRange: 5.5,
    aggroRange: 22,
    summonLimit: 2,
    summonArchetypeId: 'skeleton_grunt',
    teleportAfterSummon: true,
    despawnSummonsOnDeath: true,
    attackList: [
      {
        id: 'necro_summon',
        name: 'Raise Dead',
        windupMs: 680,
        telegraphShape: 'circle',
        activeMs: 160,
        recoveryMs: 2500,
        damage: 0,
        knockback: 0,
        range: 2.4,
        widthOrAngle: 2.4,
        requiresToken: true,
        kind: 'summon',
      },
      {
        id: 'necro_bolt',
        name: 'Soul Lance',
        windupMs: 520,
        telegraphShape: 'line',
        activeMs: 120,
        recoveryMs: 1250,
        damage: 1,
        knockback: 4.6,
        range: 13.0,
        widthOrAngle: 0.34,
        requiresToken: true,
        kind: 'projectile',
        projectileSpeed: 9.8,
        projectileRadius: 0.34,
      },
    ],
    biomeVariants: {
      crypt_catacombs: {
        name: 'Crypt Necromancer',
        bodyColor: '#483D5C',
        trimColor: '#E8DFCA',
        accentColor: '#76F7B4',
      },
    },
  },
  magma_grunt: {
    id: 'magma_grunt',
    name: 'Magma Grunt',
    role: 'rusher',
    variantOf: 'moss_rusher',
    accessory: 'helmet',
    silhouetteId: 'volcano_basalt_rusher',
    hp: 40,
    speed: 4.5,
    radius: 0.58,
    weightClass: 'medium',
    preferredRange: 1.8,
    aggroRange: 19,
    attackList: [
      {
        id: 'magma_claw',
        name: 'Magma Claw',
        windupMs: 440,
        telegraphShape: 'cone',
        activeMs: 120,
        recoveryMs: 740,
        damage: 1,
        knockback: 5.0,
        range: 2.1,
        widthOrAngle: 92,
        requiresToken: true,
        kind: 'melee',
      },
    ],
    biomeVariants: {
      volcano_forge: {
        name: 'Magma Grunt',
        bodyColor: '#5C3A34',
        trimColor: '#3B2B2D',
        accentColor: '#FF8A2B',
      },
    },
  },
  fire_imp: {
    id: 'fire_imp',
    name: 'Fire Imp',
    role: 'kiter',
    variantOf: 'spore_kiter',
    accessory: 'skull',
    silhouetteId: 'volcano_fire_imp_kiter',
    hp: 34,
    speed: 3.6,
    radius: 0.54,
    weightClass: 'light',
    preferredRange: 8.6,
    kiteBackRange: 4.8,
    aggroRange: 21,
    attackList: [
      {
        id: 'imp_fireball',
        name: 'Lobbed Fireball',
        windupMs: 520,
        telegraphShape: 'circle',
        activeMs: 120,
        recoveryMs: 1120,
        damage: 1,
        knockback: 4.5,
        range: 13.0,
        widthOrAngle: 1.25,
        requiresToken: true,
        kind: 'projectile',
        projectileSpeed: 10.6,
        projectileRadius: 0.34,
      },
    ],
    biomeVariants: {
      volcano_forge: {
        name: 'Fire Imp',
        bodyColor: '#B84A27',
        trimColor: '#43383B',
        accentColor: '#FFD43B',
      },
    },
  },
  forge_shieldbearer: {
    id: 'forge_shieldbearer',
    name: 'Forge Shieldbearer',
    role: 'shielded',
    variantOf: 'bark_shieldbearer',
    accessory: 'helmet',
    silhouetteId: 'volcano_anvil_shieldbearer',
    hp: 64,
    speed: 2.9,
    radius: 0.68,
    weightClass: 'heavy',
    hasFrontShield: true,
    shieldArcDeg: 135,
    shieldBlockDamageReduction: 0.6,
    shieldKnockbackReduction: 0.75,
    maxGuardPosture: 52,
    preferredRange: 1.9,
    aggroRange: 19,
    attackList: [
      {
        id: 'anvil_bash',
        name: 'Anvil Bash',
        windupMs: 560,
        telegraphShape: 'cone',
        activeMs: 150,
        recoveryMs: 980,
        damage: 1,
        knockback: 7.5,
        range: 2.25,
        widthOrAngle: 90,
        requiresToken: true,
        kind: 'melee',
      },
    ],
    biomeVariants: {
      volcano_forge: {
        name: 'Forge Shieldbearer',
        bodyColor: '#4E4348',
        trimColor: '#8F593A',
        accentColor: '#FFD43B',
      },
    },
  },
  magma_slime: {
    id: 'magma_slime',
    name: 'Magma Slime',
    role: 'rusher',
    silhouetteId: 'volcano_blob_slime',
    hp: 46,
    speed: 3.8,
    radius: 0.68,
    weightClass: 'medium',
    splitOnDeath: true,
    preferredRange: 1.8,
    aggroRange: 19,
    attackList: [
      {
        id: 'slime_hop',
        name: 'Magma Hop',
        windupMs: 460,
        telegraphShape: 'circle',
        activeMs: 140,
        recoveryMs: 820,
        damage: 1,
        knockback: 5.2,
        range: 2.1,
        widthOrAngle: 1.9,
        requiresToken: true,
        kind: 'melee',
      },
    ],
    biomeVariants: {
      volcano_forge: {
        name: 'Magma Slime',
        bodyColor: '#E05319',
        trimColor: '#7A2512',
        accentColor: '#FFD43B',
      },
    },
  },
  forge_brute: {
    id: 'forge_brute',
    name: 'Forge Brute',
    role: 'charger',
    silhouetteId: 'volcano_molten_hammer_brute',
    hp: 94,
    speed: 2.4,
    radius: 0.86,
    weightClass: 'heavy',
    isElite: true,
    leavesLavaPuddle: true,
    preferredRange: 2.5,
    aggroRange: 20,
    attackList: [
      {
        id: 'forge_hammer_slam',
        name: 'Molten Hammer Slam',
        windupMs: 620,
        telegraphShape: 'circle',
        activeMs: 160,
        recoveryMs: 1180,
        damage: 2,
        knockback: 8.0,
        range: 2.8,
        widthOrAngle: 2.6,
        requiresToken: true,
        kind: 'melee',
        comboSteps: 2,
      },
    ],
    biomeVariants: {
      volcano_forge: {
        name: 'Forge Brute',
        bodyColor: '#4A3638',
        trimColor: '#8F593A',
        accentColor: '#FF7A1F',
      },
    },
  },
  lava_leaper: {
    id: 'lava_leaper',
    name: 'Lava Leaper',
    role: 'rusher',
    silhouetteId: 'volcano_amphibian_leaper',
    hp: 44,
    speed: 4.7,
    radius: 0.56,
    weightClass: 'light',
    submergesInLava: true,
    postBlinkVulnerableMult: 1.4,
    preferredRange: 5.0,
    aggroRange: 21,
    attackList: [
      {
        id: 'lava_leap',
        name: 'Magma Leap',
        windupMs: 560,
        telegraphShape: 'circle',
        activeMs: 150,
        recoveryMs: 980,
        damage: 1,
        knockback: 6.0,
        range: 6.5,
        widthOrAngle: 2.0,
        requiresToken: true,
        kind: 'blink',
      },
    ],
    biomeVariants: {
      volcano_forge: {
        name: 'Lava Leaper',
        bodyColor: '#D94B1E',
        trimColor: '#3D2726',
        accentColor: '#FFD43B',
      },
    },
  },
};

export const SPAWNABLE_ARCHETYPE_IDS: readonly EnemyArchetypeId[] = [
  'moss_rusher',
  'spore_kiter',
  'bramble_charger',
  'bark_shieldbearer',
  'puffball_bomber',
  'root_shaman',
  'skeleton_grunt',
  'skeleton_archer',
  'bone_shieldbearer',
  'wraith',
  'coffin_brute',
  'necromancer',
  'magma_grunt',
  'fire_imp',
  'forge_shieldbearer',
  'magma_slime',
  'forge_brute',
  'lava_leaper',
];

export const COMBAT_ARENA_WAVES: readonly (readonly {
  archetypeId: EnemyArchetypeId;
  count: number;
}[])[] = [
  [
    { archetypeId: 'moss_rusher', count: 2 },
    { archetypeId: 'spore_kiter', count: 1 },
  ],
  [
    { archetypeId: 'bark_shieldbearer', count: 1 },
    { archetypeId: 'bramble_charger', count: 1 },
    { archetypeId: 'puffball_bomber', count: 1 },
  ],
  [
    { archetypeId: 'root_shaman', count: 1 },
    { archetypeId: 'bark_shieldbearer', count: 1 },
    { archetypeId: 'spore_kiter', count: 1 },
    { archetypeId: 'moss_rusher', count: 1 },
  ],
];

export const CRYPT_COMBAT_WAVES: readonly (readonly {
  archetypeId: EnemyArchetypeId;
  count: number;
}[])[] = [
  [
    { archetypeId: 'skeleton_grunt', count: 2 },
    { archetypeId: 'skeleton_archer', count: 1 },
  ],
  [
    { archetypeId: 'bone_shieldbearer', count: 1 },
    { archetypeId: 'wraith', count: 1 },
    { archetypeId: 'skeleton_grunt', count: 1 },
  ],
  [
    { archetypeId: 'necromancer', count: 1 },
    { archetypeId: 'coffin_brute', count: 1 },
    { archetypeId: 'skeleton_archer', count: 1 },
  ],
  [
    { archetypeId: 'coffin_brute', count: 1 },
    { archetypeId: 'wraith', count: 2 },
    { archetypeId: 'bone_shieldbearer', count: 1 },
  ],
];

export const VOLCANO_COMBAT_WAVES: readonly (readonly {
  archetypeId: EnemyArchetypeId;
  count: number;
}[])[] = [
  [
    { archetypeId: 'magma_grunt', count: 2 },
    { archetypeId: 'fire_imp', count: 1 },
  ],
  [
    { archetypeId: 'forge_shieldbearer', count: 1 },
    { archetypeId: 'magma_slime', count: 1 },
    { archetypeId: 'magma_grunt', count: 1 },
  ],
  [
    { archetypeId: 'forge_brute', count: 1 },
    { archetypeId: 'fire_imp', count: 2 },
    { archetypeId: 'lava_leaper', count: 1 },
  ],
  [
    { archetypeId: 'forge_brute', count: 1 },
    { archetypeId: 'magma_slime', count: 2 },
    { archetypeId: 'forge_shieldbearer', count: 1 },
  ],
];
