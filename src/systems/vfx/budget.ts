import type { VfxPriority, VfxQualityTier } from '../../data/vfx';

export type { VfxQualityTier };

export type VfxDowngradeStage =
  | 'none'
  | 'fewer_particles'
  | 'smaller_particles'
  | 'bloom_off'
  | 'drop_lowest_priority';

export const DESKTOP_VFX_DRAW_CALL_BUDGET = 45;
export const MOBILE_VFX_DRAW_CALL_BUDGET = 20;

export const DOWNGRADE_ORDER: readonly VfxDowngradeStage[] = [
  'none',
  'fewer_particles',
  'smaller_particles',
  'bloom_off',
  'drop_lowest_priority',
];

export type VfxBudgetPriority = 'P0' | 'P1' | 'P2' | 'P3';

export interface VfxBudgetState {
  isMobile: boolean;
  tier: VfxQualityTier;
  downgradeStage: VfxDowngradeStage;
  drawCallBudget: number;
  drawCallsUsed: number;
  p0DrawCalls: number;
  p1DrawCalls: number;
  p2DrawCalls: number;
  p3DrawCalls: number;
  particleCountScale: number;
  particleSizeScale: number;
  bloomAllowed: boolean;
  dropLowPriority: boolean;
  avgFrameMs: number;
  warnings: string[];
}

const PRIORITY_RANK: Record<VfxPriority, number> = {
  critical: 3,
  high: 2,
  medium: 1,
  low: 0,
};

const TIER_RANK: Record<VfxQualityTier, number> = {
  high: 2,
  medium: 1,
  low: 0,
};

export function detectMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );
}

export class VfxBudgetManager {
  public isMobile: boolean;
  public tier: VfxQualityTier;
  public downgradeIndex = 0;
  public drawCallBudget: number;
  public drawCallsUsed = 0;
  public p0DrawCalls = 0;
  public p1DrawCalls = 0;
  public p2DrawCalls = 0;
  public p3DrawCalls = 0;
  public avgFrameMs = 16.6;

  private readonly warnedIds = new Set<string>();
  public readonly warnings: string[] = [];
  private overBudgetFrames = 0;
  private healthyFrames = 0;

  constructor(isMobile = detectMobileDevice()) {
    this.isMobile = isMobile;
    this.tier = isMobile ? 'medium' : 'high';
    this.drawCallBudget = isMobile
      ? MOBILE_VFX_DRAW_CALL_BUDGET
      : DESKTOP_VFX_DRAW_CALL_BUDGET;
  }

  public get downgradeStage(): VfxDowngradeStage {
    return DOWNGRADE_ORDER[this.downgradeIndex];
  }

  public get particleCountScale(): number {
    return this.downgradeIndex >= 1 ? (this.downgradeIndex >= 3 ? 0.4 : 0.5) : 1.0;
  }

  public get particleSizeScale(): number {
    return this.downgradeIndex >= 2 ? (this.downgradeIndex >= 3 ? 0.65 : 0.75) : 1.0;
  }

  public get bloomAllowed(): boolean {
    return this.downgradeIndex < 3;
  }

  public get dropLowPriority(): boolean {
    return this.downgradeIndex >= 4;
  }

  public setTierManual(tier: VfxQualityTier): void {
    this.tier = tier;
    if (tier === 'high') {
      this.downgradeIndex = 0;
    } else if (tier === 'medium') {
      this.downgradeIndex = 1;
    } else {
      this.downgradeIndex = 3;
    }
  }

  public beginFrame(
    activeDrawCalls: number,
    frameMs: number,
    p0 = 0,
    p1 = activeDrawCalls,
    p2 = 0,
    p3 = 0
  ): void {
    this.drawCallsUsed = activeDrawCalls;
    this.p0DrawCalls = p0;
    this.p1DrawCalls = p1;
    this.p2DrawCalls = p2;
    this.p3DrawCalls = p3;
    this.avgFrameMs = this.avgFrameMs * 0.9 + frameMs * 0.1;

    const overBudget = activeDrawCalls > this.drawCallBudget;
    const verySlowFrame = this.avgFrameMs > 36.0;

    if (overBudget || verySlowFrame) {
      this.overBudgetFrames += 1;
      this.healthyFrames = 0;
      if (this.overBudgetFrames >= 3 && this.downgradeIndex < DOWNGRADE_ORDER.length - 1) {
        this.downgradeIndex += 1;
        this.overBudgetFrames = 0;
        this.syncTierFromDowngrade();
      }
    } else {
      this.overBudgetFrames = 0;
      this.healthyFrames += 1;
      if (this.healthyFrames >= 120 && this.downgradeIndex > 0) {
        this.downgradeIndex -= 1;
        this.healthyFrames = 0;
        this.syncTierFromDowngrade();
      }
    }
  }

  private syncTierFromDowngrade(): void {
    if (this.downgradeIndex === 0) {
      this.tier = 'high';
    } else if (this.downgradeIndex <= 2) {
      this.tier = 'medium';
    } else {
      this.tier = 'low';
    }
  }

  public canSpawnEffect(
    effectId: string,
    priority: VfxPriority,
    estimatedDrawCalls: number,
    minTier: VfxQualityTier = 'low',
    budgetPriority: VfxBudgetPriority = 'P1'
  ): boolean {
    // P0 telegraphs & parry cues are NEVER dropped or downgraded
    if (budgetPriority === 'P0') return true;

    if (TIER_RANK[this.tier] < TIER_RANK[minTier]) {
      this.warnOnce(effectId, `Gated VFX '${effectId}' (requires ${minTier} tier, current ${this.tier})`);
      return false;
    }
    // P3 ambient/room dressing is dropped first when downgraded
    if (budgetPriority === 'P3' && this.downgradeIndex >= 1) {
      this.warnOnce(effectId, `Dropped P3 VFX '${effectId}' (downgrade ${this.downgradeStage})`);
      return false;
    }
    if (this.dropLowPriority && PRIORITY_RANK[priority] <= PRIORITY_RANK.low) {
      this.warnOnce(effectId, `Dropped low-priority VFX '${effectId}' (budget/tier low)`);
      return false;
    }
    if (
      this.drawCallsUsed + estimatedDrawCalls > this.drawCallBudget
    ) {
      this.stepDownImmediate();
      this.warnOnce(
        effectId,
        `VFX '${effectId}' exceeded draw-call budget (${this.drawCallsUsed + estimatedDrawCalls}/${this.drawCallBudget}), downgraded to ${this.downgradeStage}`
      );
      if (budgetPriority === 'P3') return false;
      if (PRIORITY_RANK[priority] < PRIORITY_RANK.critical) return false;
      if (this.drawCallsUsed + estimatedDrawCalls > this.drawCallBudget) return false;
    }
    return true;
  }

  public stepDownImmediate(): void {
    if (this.downgradeIndex < DOWNGRADE_ORDER.length - 1) {
      this.downgradeIndex += 1;
      this.syncTierFromDowngrade();
    }
  }

  public warnOnce(effectId: string, message: string): void {
    if (this.warnedIds.has(effectId)) return;
    this.warnedIds.add(effectId);
    if (this.warnings.length >= 20) {
      this.warnings.shift();
    }
    this.warnings.push(message);
  }

  public getSnapshot(): VfxBudgetState {
    return {
      isMobile: this.isMobile,
      tier: this.tier,
      downgradeStage: this.downgradeStage,
      drawCallBudget: this.drawCallBudget,
      drawCallsUsed: this.drawCallsUsed,
      p0DrawCalls: this.p0DrawCalls,
      p1DrawCalls: this.p1DrawCalls,
      p2DrawCalls: this.p2DrawCalls,
      p3DrawCalls: this.p3DrawCalls,
      particleCountScale: this.particleCountScale,
      particleSizeScale: this.particleSizeScale,
      bloomAllowed: this.bloomAllowed,
      dropLowPriority: this.dropLowPriority,
      avgFrameMs: Number(this.avgFrameMs.toFixed(1)),
      warnings: this.warnings.slice(),
    };
  }
}
