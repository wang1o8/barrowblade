import type { WeightClass } from '../../systems/combat/feel';

export type DummyAIState = 'idle' | 'telegraph' | 'attack' | 'recover' | 'stagger' | 'ko';

export interface DummySimState {
  id: string;
  name: string;
  weightClass: WeightClass;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  homeX: number;
  homeZ: number;
  radius: number;
  hp: number;
  maxHp: number;
  facingAngle: number;
  hitstopTimer: number;
  hitFlashTimer: number;
  squashPulse: number;
  knockbackTrackId: number;
  knockbackTrackStartX: number;
  knockbackTrackStartZ: number;
  knockbackTrackTimer: number;
  knockbackMaxDist: number;
  attacksWithTelegraph: boolean;
  aiState: DummyAIState;
  aiTimer: number;
  attackInterval: number;
  telegraphDuration: number;
  attackDamage: number;
  attackRange: number;
  perfectDodgeTriggeredThisSwing: boolean;
  bodyColor: string;
  trimColor: string;
}
