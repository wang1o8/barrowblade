import '../content';
import { buildRecordFromList, listBosses } from '../content/registry';
import type { BiomeId } from './biomes';
import type { EnemyArchetypeId } from './enemies';
import type { RoomHazardZone } from './rooms';

export type BossAttackKind =
  | 'circle_aoe'
  | 'cone_sweep'
  | 'ring_barrage'
  | 'thorn_burst'
  | 'summon'
  | 'line_charge'
  | 'bone_spear_volley'
  | 'crypt_collapse';

export type BossTelegraphShape = 'circle' | 'line' | 'cone';

export interface BossAttackBeatSpec {
  buildupMs: number;
  /** Minimum 600ms for big boss attacks */
  telegraphMs: number;
  /** Brief anticipation hold between telegraph and hit (50-110ms) */
  holdMs: number;
  hitMs: number;
  aftermathMs: number;
}

export interface BossAttackSpec {
  id: string;
  name: string;
  kind: BossAttackKind;
  telegraphShape: BossTelegraphShape;
  beats: BossAttackBeatSpec;
  damage: number;
  knockback: number;
  range: number;
  widthOrAngle: number;
  projectileCount?: number;
  projectileSpeed?: number;
  dashSpeed?: number;
  summonArchetypeId?: EnemyArchetypeId;
  summonCount?: number;
  parryPostureBonus: number;
}

export interface BossPhaseSpec {
  phaseNumber: 1 | 2 | 3;
  hpThresholdPct: number;
  attackIds: readonly string[];
  cadenceMultiplier: number;
  orbiters?: number;
  hazards: readonly RoomHazardZone[];
}

export interface BossDefinition {
  id: string;
  name: string;
  title: string;
  biomeId: BiomeId;
  maxHp: number;
  maxPosture: number;
  postureDrainPerSec: number;
  breakDurationSec: number;
  breakDamageMultiplier: number;
  radius: number;
  speed: number;
  introDurationSec: number;
  phaseRoarDurationSec: number;
  minRecoveryMs: number;
  colors: {
    bark: string;
    throne: string;
    crown: string;
    eyeGlow: string;
    accent: string;
  };
  attacks: Record<string, BossAttackSpec>;
  phases: readonly [BossPhaseSpec, BossPhaseSpec, BossPhaseSpec];
}

export const BOSSES: Record<string, BossDefinition> = buildRecordFromList(listBosses());
