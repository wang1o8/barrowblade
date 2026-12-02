import type {
  EnemySimState,
  KnockbackTracker,
  PendingEnemySpawn,
  PickupDropSimState,
  RoomEncounterState,
} from '../../game/encounter';
import type { DefenseEventLogEntry, HitLogEntry, HitstopTier } from '../../systems/combat/feel';
import type { BossSimState } from './boss';
import type { DummySimState } from './dummy';
import type { DestructibleSimState, HazardSimState } from './hazard';
import type { PlayerSimState, RoomWeaponPickupState } from './player';

export interface ProjectileSimState {
  id: number;
  attackInstanceId: number;
  active: boolean;
  team: 'player' | 'enemy';
  ownerEnemyId?: string;
  sourceWeaponId: string;
  stepIndex: number;
  stepName: string;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  radius: number;
  lifeRemaining: number;
  baseDamage: number;
  damageMultiplier: number;
  knockback: number;
  hitstopTier: HitstopTier;
  critChance: number;
  isCounter: boolean;
  color: string;
  trailColor: string;
}

export interface WeaponDpsBucket {
  weaponId: string;
  totalDamage: number;
  samples: { timeSec: number; amount: number }[];
  dps: number;
}

export interface SimulationWorld {
  simTimeSec: number;
  roomId: string;
  player: PlayerSimState;
  dummies: DummySimState[];
  enemies: EnemySimState[];
  boss: BossSimState | null;
  nextEnemyId: number;
  pendingSpawns: PendingEnemySpawn[];
  pickups: PickupDropSimState[];
  nextPickupId: number;
  encounter: RoomEncounterState;
  attackTokens: Set<string>;
  maxAttackTokens: number;
  knockbackTrackers: KnockbackTracker[];
  weaponPickups: RoomWeaponPickupState[];
  destructibles: DestructibleSimState[];
  hazards: HazardSimState[];
  projectiles: ProjectileSimState[];
  nextProjectileId: number;
  nextAttackInstanceId: number;
  hitLog: HitLogEntry[];
  nextHitId: number;
  eventLog: DefenseEventLogEntry[];
  nextEventId: number;
  dpsSamples: { timeSec: number; amount: number }[];
  weaponDps: Record<string, WeaponDpsBucket>;
  currentDps: number;
  peakDps: number;
  lastHitDamage: number;
  totalDamageDealt: number;
  runKills: number;
  runDamageTaken: number;
  runParries: number;
}

export interface SwitchRoomOptions {
  preserveVitals?: boolean;
  spawnOverride?: { x: number; z: number; facingAngle: number };
  alreadyCleared?: boolean;
  spawnDelaySec?: number;
  brokenObstacleIds?: readonly string[];
}
