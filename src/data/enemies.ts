import '../content';
import { buildRecordFromList, getBiome, listEnemies } from '../content/registry';
import type { WeightClass } from '../systems/combat/feel';
import type { BiomeId } from './biomes';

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

const registeredEnemies = listEnemies();

export const ENEMIES: Record<EnemyArchetypeId, EnemyDefinition> = buildRecordFromList(
  registeredEnemies
) as Record<EnemyArchetypeId, EnemyDefinition>;

export const SPAWNABLE_ARCHETYPE_IDS: readonly EnemyArchetypeId[] = registeredEnemies
  .filter((e) => e.role !== 'minion')
  .map((e) => e.id);

export const COMBAT_ARENA_WAVES: readonly (readonly {
  archetypeId: EnemyArchetypeId;
  count: number;
}[])[] = getBiome('mossy_forest')?.combatWaves ?? [];

export const CRYPT_COMBAT_WAVES: readonly (readonly {
  archetypeId: EnemyArchetypeId;
  count: number;
}[])[] = getBiome('crypt_catacombs')?.combatWaves ?? [];

export const VOLCANO_COMBAT_WAVES: readonly (readonly {
  archetypeId: EnemyArchetypeId;
  count: number;
}[])[] = getBiome('volcano_forge')?.combatWaves ?? [];
