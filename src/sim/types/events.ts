import type { EnemyArchetypeId } from '../../data/enemies';
import type { PickupKind } from '../../game/encounter';
import type { DashDirMode } from '../../systems/combat/dash';
import type { DefenseOutcome, WeightClass } from '../../systems/combat/feel';

export interface SimInputFrame {
  moveX: number;
  moveZ: number;
  aimAngle: number;
  attackJustPressed: boolean;
  attackHeld: boolean;
  guardJustPressed: boolean;
  guardHeld: boolean;
  dashJustPressed: boolean;
  skillQJustPressed?: boolean;
  skillEJustPressed?: boolean;
  swapJustPressed?: boolean;
  interactJustPressed?: boolean;
}

export interface SwingTriggerEvent {
  weaponId: string;
  archetype: string;
  stepIndex: number;
  stepName: string;
  isFinisher: boolean;
  knockback: number;
  range: number;
  arcDegrees: number;
  aoeRadius?: number;
  angle: number;
  x: number;
  z: number;
}

export interface HitDealtEvent {
  weaponId: string;
  targetId: string;
  targetName: string;
  weightClass: WeightClass;
  stepIndex: number;
  stepName: string;
  x: number;
  z: number;
  damage: number;
  isCrit: boolean;
  isCounter: boolean;
  hitstopMs: number;
  knockback: number;
  shakeTrauma: number;
  fovPunchDeg: number;
  dirX: number;
  dirZ: number;
  killed: boolean;
}

export interface PlayerDefenseEvent {
  outcome: DefenseOutcome;
  attackerId: string;
  x: number;
  z: number;
  damageTaken: number;
  dirX: number;
  dirZ: number;
}

export interface SkillTriggerEvent {
  characterId: string;
  slot: 'Q' | 'E';
  skillId: string;
  x: number;
  z: number;
  angle: number;
  radius?: number;
}

export interface HazardHitEvent {
  hazardId: string;
  kind: string;
  x: number;
  z: number;
  damage: number;
  dirX: number;
  dirZ: number;
  respawnedFromPit: boolean;
}

export interface DestructibleHitEvent {
  id: string;
  x: number;
  z: number;
  damage: number;
  broken: boolean;
}

export interface SimStepResult {
  swingStarted: SwingTriggerEvent | null;
  strikeHitWindowOpened: SwingTriggerEvent | null;
  dashStarted: {
    x: number;
    z: number;
    angle: number;
    mechanic: string;
    mode: DashDirMode;
  } | null;
  afterimageSpawned: { x: number; z: number; facingAngle: number; colorHex: number } | null;
  steppedFoot: boolean;
  hitsDealt: HitDealtEvent[];
  defenseEvent: PlayerDefenseEvent | null;
  telegraphStarted: { id: string; x: number; z: number; range: number } | null;
  dummyRespawned: { id: string; x: number; z: number } | null;
  weaponSwapped: { activeWeaponId: string; activeSlotIndex: 0 | 1 } | null;
  weaponPickedUp: { weaponId: string; openedCompare: boolean } | null;
  skillTriggered: SkillTriggerEvent | null;
  projectileSpawned: { id: number; x: number; z: number; angle: number; color: string } | null;
  enemySpawned: { id: string; archetypeId: EnemyArchetypeId; x: number; z: number }[];
  spawnPoofStarted: { x: number; z: number }[];
  shieldBlockedHits: { enemyId: string; x: number; z: number }[];
  explosionsDetonated: { x: number; z: number; radius: number }[];
  pickupsCollected: { kind: PickupKind; x: number; z: number }[];
  waveStarted: { waveNumber: number; totalWaves: number } | null;
  roomCleared: boolean;
  gateStateChanged: { locked: boolean } | null;
  hazardHits: HazardHitEvent[];
  destructibleHits: DestructibleHitEvent[];
  bossPhaseChanged: number | null;
  bossBreakTriggered: boolean;
  bossDeathStarted: boolean;
  bossDefeated: boolean;
  armorBroke: boolean;
  playerDied: boolean;
}
