import type { DashDirMode } from '../../systems/combat/dash';

export type PlayerActionState =
  | 'idle'
  | 'move'
  | 'windup'
  | 'strike'
  | 'follow_through'
  | 'recovery'
  | 'dash'
  | 'guard'
  | 'swap';

export type AttackPhase = 'none' | 'windup' | 'strike' | 'follow_through' | 'recovery';

export interface PendingWeaponPickup {
  pickupId: string;
  weaponId: string;
}

export interface RoomWeaponPickupState {
  id: string;
  weaponId: string;
  x: number;
  z: number;
}

export interface PlayerSimState {
  characterId: string;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  radius: number;
  facingAngle: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  energy: number;
  maxEnergy: number;
  coins: number;
  iFrameTimer: number;
  dashTimer: number;
  dashCooldownTimer: number;
  dashIFrameRemaining: number;
  dashIFrameElapsed: number;
  dashDirX: number;
  dashDirZ: number;
  dashSpeed: number;
  dashDirMode: DashDirMode;
  backstepRayStartX: number;
  backstepRayStartZ: number;
  backstepRayEndX: number;
  backstepRayEndZ: number;
  backstepRayBlocked: boolean;
  dashBufferTimer: number;
  dashBufferedMoveX: number;
  dashBufferedMoveZ: number;
  dashBufferedAimAngle: number;
  afterimageSpawnAccum: number;
  dashBashHitTargets: Set<string>;
  guardHeld: boolean;
  parryWindowTimer: number;
  counterBuffTimer: number;
  spellflowTimer: number;
  skillQCooldown: number;
  skillECooldown: number;
  skillAnimTimer: number;
  skillAnimKind: 'none' | 'q' | 'e';
  hitstopTimer: number;
  hitFlashTimer: number;
  walkDistance: number;
  state: PlayerActionState;
  weaponSlots: [string | null, string | null];
  activeSlotIndex: 0 | 1;
  weaponId: string;
  swapTimer: number;
  chargeTimer: number;
  pendingWeaponPickup: PendingWeaponPickup | null;
  comboStep: number;
  attackPhase: AttackPhase;
  phaseTimer: number;
  phaseDuration: number;
  comboChainWindow: number;
  attackBufferTimer: number;
  hasKnockbackFinisher: boolean;
  totalAttacks: number;
  currentAttackInstanceId: number;
  lastSwingHitTargets: Set<string>;
  lastSafeX: number;
  lastSafeZ: number;
  hazardDotTimer: number;
  inBogSlow: boolean;
  timeSinceLastDamageSec: number;
  armorRegenAccumSec: number;
  armorBreakFlashTimer: number;
  armorRegenActive: boolean;
}
