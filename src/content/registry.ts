import type {
  BiomeId,
  BiomeMaterialSpec,
  BiomePalette,
  BiomePropRule,
} from '../data/biomes';
import type { BossDefinition } from '../data/bosses';
import type { CharacterDefinition } from '../data/characters';
import type { DummyDefinition } from '../data/dummies';
import type { EnemyArchetypeId, EnemyDefinition } from '../data/enemies';
import type { LevelScalingSpec, LevelSpec } from '../data/levels';
import type {
  CircleObstacle,
  RoomHazardZone,
  RoomTemplate,
  RoomType,
} from '../data/rooms';
import type { WeaponDefinition } from '../data/weapons';

export type BiomeStatus = 'active' | 'partial' | 'stub';
export type BiomeWallAccentStyle = 'mushroom' | 'candle' | 'crystal';

export interface BiomeFloorPhysics {
  slippery?: boolean;
  frictionMult?: number;
}

export interface BiomeDungeonContext {
  id: string;
  roomType: RoomType;
  halfWidth: number;
  halfDepth: number;
}

export interface BiomeDungeonRules {
  secretWallKind?: CircleObstacle['kind'];
  remapObstacle?: (obs: CircleObstacle, index: number, roomType: RoomType) => CircleObstacle;
  extraObstacles?: (ctx: BiomeDungeonContext) => CircleObstacle[];
  remapHazard?: (hazard: RoomHazardZone, index: number) => RoomHazardZone;
  fallbackCombatHazards?: (ctx: BiomeDungeonContext) => RoomHazardZone[];
}

export interface BiomeWaveEntry {
  archetypeId: EnemyArchetypeId;
  count: number;
}

export interface BiomeDef {
  id: BiomeId;
  name: string;
  level?: number;
  status: BiomeStatus;
  bossId: string;
  bossTitle?: string;
  rooms: readonly string[];
  templates?: readonly RoomTemplate[];
  enemyPool: readonly EnemyArchetypeId[];
  elitePool: readonly EnemyArchetypeId[];
  combatWaves?: readonly (readonly BiomeWaveEntry[])[];
  hazards: readonly string[];
  loreHazards?: readonly string[];
  palette: BiomePalette;
  materials?: BiomeMaterialSpec;
  propSet?: readonly BiomePropRule[];
  wallAccentStyle?: BiomeWallAccentStyle;
  floor?: BiomeFloorPhysics;
  ambientVfx?: readonly string[];
  music?: string;
  scaling?: LevelScalingSpec;
  dungeonRules?: BiomeDungeonRules;
}

export interface HazardDef {
  id: string;
  name: string;
  initialPhase: 'dormant' | 'telegraph' | 'active';
  initialTimerBase?: number;
  initialTimerStep?: number;
  isPitLikeForPathing?: boolean;
  blocksPathWhenCollapsed?: boolean;
  blocksDashEndpoint?: boolean;
  isObstacleSpawner?: boolean;
}

export interface ContentRegistry<T extends { id: string }> {
  register: (item: T) => T;
  registerAll: (items: readonly T[]) => readonly T[];
  get: (id: string) => T | undefined;
  require: (id: string) => T;
  has: (id: string) => boolean;
  list: () => readonly T[];
  ids: () => readonly string[];
  clear: () => void;
}

/**
 * Creates a typed, insertion-ordered content registry that enforces unique non-empty IDs.
 */
export function createContentRegistry<T extends { id: string }>(kind: string): ContentRegistry<T> {
  const entries = new Map<string, T>();

  const register = (item: T): T => {
    if (!item || typeof item.id !== 'string' || item.id.trim().length === 0) {
      throw new Error(`[ContentRegistry] ${kind} must have a non-empty string id`);
    }
    if (entries.has(item.id)) {
      throw new Error(`[ContentRegistry] Duplicate ${kind} id: '${item.id}'`);
    }
    entries.set(item.id, item);
    return item;
  };

  return {
    register,
    registerAll: (items: readonly T[]) => items.map(register),
    get: (id: string) => entries.get(id),
    require: (id: string) => {
      const found = entries.get(id);
      if (!found) {
        throw new Error(`[ContentRegistry] Unknown ${kind} id: '${id}'`);
      }
      return found;
    },
    has: (id: string) => entries.has(id),
    list: () => Array.from(entries.values()),
    ids: () => Array.from(entries.keys()),
    clear: () => entries.clear(),
  };
}

export function buildRecordFromList<T extends { id: string }>(
  items: readonly T[]
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const item of items) {
    out[item.id] = item;
  }
  return out;
}

export const biomeRegistry = createContentRegistry<BiomeDef>('biome');
export const bossRegistry = createContentRegistry<BossDefinition>('boss');
export const enemyRegistry = createContentRegistry<EnemyDefinition>('enemy');
export const weaponRegistry = createContentRegistry<WeaponDefinition>('weapon');
export const characterRegistry = createContentRegistry<CharacterDefinition>('character');
export const hazardRegistry = createContentRegistry<HazardDef>('hazard');
export const roomRegistry = createContentRegistry<RoomTemplate>('room');
export const dummyRegistry = createContentRegistry<DummyDefinition>('dummy');

export const registerBiome = (biome: BiomeDef): BiomeDef => biomeRegistry.register(biome);
export const getBiome = (id: string): BiomeDef | undefined => biomeRegistry.get(id);
export const requireBiome = (id: string): BiomeDef => biomeRegistry.require(id);
export const listBiomes = (): readonly BiomeDef[] => biomeRegistry.list();

export const registerBoss = (boss: BossDefinition): BossDefinition => bossRegistry.register(boss);
export const getBoss = (id: string): BossDefinition | undefined => bossRegistry.get(id);
export const requireBoss = (id: string): BossDefinition => bossRegistry.require(id);
export const listBosses = (): readonly BossDefinition[] => bossRegistry.list();

export const registerEnemy = (enemy: EnemyDefinition): EnemyDefinition =>
  enemyRegistry.register(enemy);
export const getEnemy = (id: string): EnemyDefinition | undefined => enemyRegistry.get(id);
export const requireEnemy = (id: string): EnemyDefinition => enemyRegistry.require(id);
export const listEnemies = (): readonly EnemyDefinition[] => enemyRegistry.list();

export const registerWeapon = (weapon: WeaponDefinition): WeaponDefinition =>
  weaponRegistry.register(weapon);
export const getWeapon = (id: string): WeaponDefinition | undefined => weaponRegistry.get(id);
export const requireWeapon = (id: string): WeaponDefinition => weaponRegistry.require(id);
export const listWeapons = (): readonly WeaponDefinition[] => weaponRegistry.list();

export const registerCharacter = (character: CharacterDefinition): CharacterDefinition =>
  characterRegistry.register(character);
export const getCharacter = (id: string): CharacterDefinition | undefined =>
  characterRegistry.get(id);
export const requireCharacter = (id: string): CharacterDefinition =>
  characterRegistry.require(id);
export const listCharacters = (): readonly CharacterDefinition[] => characterRegistry.list();

export const registerHazard = (hazard: HazardDef): HazardDef => hazardRegistry.register(hazard);
export const getHazard = (id: string): HazardDef | undefined => hazardRegistry.get(id);
export const requireHazard = (id: string): HazardDef => hazardRegistry.require(id);
export const listHazards = (): readonly HazardDef[] => hazardRegistry.list();

export const registerRoom = (room: RoomTemplate): RoomTemplate => roomRegistry.register(room);
export const getRoom = (id: string): RoomTemplate | undefined => roomRegistry.get(id);
export const requireRoom = (id: string): RoomTemplate => roomRegistry.require(id);
export const listRooms = (): readonly RoomTemplate[] => roomRegistry.list();

export const registerDummy = (dummy: DummyDefinition): DummyDefinition =>
  dummyRegistry.register(dummy);
export const getDummy = (id: string): DummyDefinition | undefined => dummyRegistry.get(id);
export const listDummies = (): readonly DummyDefinition[] => dummyRegistry.list();

export function listPlayableBiomes(): readonly BiomeDef[] {
  return listBiomes().filter((b) => b.status !== 'stub');
}

export function getBiomeByLevel(levelNumber: number): BiomeDef | undefined {
  return listBiomes().find((b) => b.level === levelNumber);
}

export function getLevelSpecs(): LevelSpec[] {
  return listBiomes()
    .filter((b): b is BiomeDef & { level: number; scaling: LevelScalingSpec } =>
      typeof b.level === 'number' && Boolean(b.scaling)
    )
    .sort((a, b) => a.level - b.level)
    .map((b) => ({
      levelNumber: b.level,
      biomeId: b.id,
      bossId: b.bossId,
      scaling: b.scaling,
    }));
}

export function getDefaultBoss(): BossDefinition {
  const first = listBosses()[0];
  if (!first) {
    throw new Error('[ContentRegistry] No bosses registered');
  }
  return first;
}

export function getDefaultWeapon(): WeaponDefinition {
  return getWeapon('bare_hands') ?? listWeapons()[0];
}
