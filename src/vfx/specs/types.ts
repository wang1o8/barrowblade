import type { BossAttackSpec } from '../../data/bosses';
import type { EnemyAttackSpec } from '../../data/enemies';

export type VfxBeatName = 'buildup' | 'telegraph' | 'hold' | 'hit' | 'aftermath';

export type VfxCategory =
  | 'impacts'
  | 'defense'
  | 'hands'
  | 'weapons'
  | 'heroes'
  | 'enemies'
  | 'boss'
  | 'room'
  | 'crypt';

export type VfxQualityTier = 'high' | 'medium' | 'low';
export type VfxBudgetTier = 'P0' | 'P1' | 'P2' | 'P3';

export interface VfxBeatSpec {
  durationMs: number;
  hook: string;
}

export type VfxPriority = 'critical' | 'high' | 'medium' | 'low';

export interface VfxEffectSpec {
  id: string;
  label: string;
  category: VfxCategory;
  silhouetteId: string;
  priority: VfxPriority;
  budgetPriority?: VfxBudgetTier;
  swirl?: boolean;
  minTier: VfxQualityTier;
  drawCalls: number;
  maxDrawCalls: number;
  particles: number;
  beats: Record<VfxBeatName, VfxBeatSpec>;
}

export function deriveEnemyVfxBeats(
  atk: EnemyAttackSpec,
  hooks: Record<VfxBeatName, string>,
  holdMs = 65
): Record<VfxBeatName, VfxBeatSpec> {
  return {
    buildup: {
      durationMs: Math.max(30, Math.round(atk.windupMs * 0.15)),
      hook: hooks.buildup,
    },
    telegraph: {
      durationMs: atk.windupMs,
      hook: hooks.telegraph,
    },
    hold: {
      durationMs: Math.max(50, Math.min(110, holdMs)),
      hook: hooks.hold,
    },
    hit: {
      durationMs: Math.max(85, atk.activeMs),
      hook: hooks.hit,
    },
    aftermath: {
      durationMs: Math.min(300, Math.max(120, Math.round(atk.recoveryMs * 0.35))),
      hook: hooks.aftermath,
    },
  };
}

export function deriveBossVfxBeats(
  atk: BossAttackSpec,
  hooks: Record<VfxBeatName, string>
): Record<VfxBeatName, VfxBeatSpec> {
  return {
    buildup: { durationMs: atk.beats.buildupMs, hook: hooks.buildup },
    telegraph: { durationMs: atk.beats.telegraphMs, hook: hooks.telegraph },
    hold: {
      durationMs: Math.max(50, Math.min(110, atk.beats.holdMs)),
      hook: hooks.hold,
    },
    hit: { durationMs: atk.beats.hitMs, hook: hooks.hit },
    aftermath: { durationMs: atk.beats.aftermathMs, hook: hooks.aftermath },
  };
}

export const VFX_BEAT_ORDER: readonly VfxBeatName[] = [
  'buildup',
  'telegraph',
  'hold',
  'hit',
  'aftermath',
];

export const MIN_HOLD_MS = 50;
export const MAX_HOLD_MS = 110;

export function getVfxTotalDurationMs(spec: VfxEffectSpec): number {
  let total = 0;
  for (let i = 0; i < VFX_BEAT_ORDER.length; i++) {
    total += spec.beats[VFX_BEAT_ORDER[i]].durationMs;
  }
  return total;
}
