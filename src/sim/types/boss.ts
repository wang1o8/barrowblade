export type BossBeat = 'none' | 'buildup' | 'telegraph' | 'hold' | 'hit' | 'aftermath';
export type BossAIState =
  | 'intro'
  | 'chase'
  | 'attack'
  | 'recover'
  | 'phase_roar'
  | 'break'
  | 'dying'
  | 'dead';

export interface BossHitLogEntry {
  id: number;
  timeSec: number;
  stepName: string;
  rawDamage: number;
  rawMult: number;
  cappedMult: number;
  finalDamage: number;
  flags: string;
}

export interface BossOrbiterState {
  id: string;
  hp: number;
  maxHp: number;
  angle: number;
  fireTimer: number;
  x: number;
  z: number;
}

export interface BossSimState {
  id: string;
  defId: string;
  name: string;
  title: string;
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
  phase: 1 | 2 | 3;
  posture: number;
  maxPosture: number;
  postureDrainDelayTimer: number;
  state: BossAIState;
  stateTimer: number;
  beat: BossBeat;
  beatTimer: number;
  activeAttackId: string | null;
  attackCooldown: number;
  attackIndex: number;
  targetX: number;
  targetZ: number;
  telegraphAngle: number;
  telegraphZones: { x: number; z: number; radius: number }[];
  attackApplied: boolean;
  hitstopTimer: number;
  hitFlashTimer: number;
  invulnerable: boolean;
  fightTimeSec: number;
  totalDamageTaken: number;
  damageBySource: Record<string, number>;
  bossHitLog: BossHitLogEntry[];
  nextBossHitId: number;
  hitAttackInstanceIds: Set<number>;
  orbiters: BossOrbiterState[];
}
