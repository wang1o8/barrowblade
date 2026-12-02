import {
  loadCombatTuners,
  resetCombatTuners,
  saveCombatTuners,
  type CombatFeelTuners,
  type WeaponTunerOverride,
} from '../systems/combat/feel';
import type { BloomSettings, PerfOptions } from '../systems/render/rendererSetup';
import type { EngineContext } from './context';
import type { DebugToggles } from './types';

export function setDebugOpen(ctx: EngineContext, open: boolean): void {
  ctx.debugOpen = open;
  if (open) ctx.emitDebug();
}

export function updateTuners(
  ctx: EngineContext,
  patch: Partial<CombatFeelTuners>
): void {
  ctx.tuners = { ...ctx.tuners, ...patch };
  if (ctx.debugOpen) ctx.emitDebug();
}

export function updateWeaponTuner(
  ctx: EngineContext,
  weaponId: string,
  patch: Partial<WeaponTunerOverride>
): void {
  const prev = ctx.tuners.weaponTuners[weaponId] ?? {
    damageMult: 1.0,
    fireRateMult: 1.0,
    hitstopTier: 'medium' as const,
    knockbackMult: 1.0,
  };
  ctx.tuners = {
    ...ctx.tuners,
    weaponTuners: {
      ...ctx.tuners.weaponTuners,
      [weaponId]: { ...prev, ...patch },
    },
  };
  if (ctx.debugOpen) ctx.emitDebug();
}

export function saveTuners(ctx: EngineContext): void {
  saveCombatTuners(ctx.tuners);
  if (ctx.debugOpen) ctx.emitDebug();
}

export function loadTuners(ctx: EngineContext): void {
  ctx.tuners = loadCombatTuners();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function resetTuners(ctx: EngineContext): void {
  ctx.tuners = resetCombatTuners();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function updateDebugToggles(
  ctx: EngineContext,
  patch: Partial<DebugToggles>
): void {
  ctx.toggles = { ...ctx.toggles, ...patch };
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function updateSettings(
  ctx: EngineContext,
  patch: Partial<{ muted: boolean; shakeEnabled: boolean; showDamageNumbers: boolean }>
): void {
  if (patch.muted !== undefined) ctx.sfx.setMuted(patch.muted);
  if (patch.shakeEnabled !== undefined) {
    ctx.tuners = { ...ctx.tuners, shakeEnabled: patch.shakeEnabled };
  }
  if (patch.showDamageNumbers !== undefined) {
    ctx.showDamageNumbers = patch.showDamageNumbers;
  }
  ctx.emitHud();
}

export function toggleMute(ctx: EngineContext): void {
  ctx.sfx.toggleMute();
  ctx.emitHud();
}

export function updatePerfOptions(
  ctx: EngineContext,
  patch: Partial<PerfOptions>
): void {
  ctx.vfxPipeline.applyPerfOptions(patch);
  if (ctx.debugOpen) ctx.emitDebug();
}

export function updateBloomSettings(
  ctx: EngineContext,
  patch: Partial<BloomSettings>
): void {
  ctx.vfxPipeline.applyBloomSettings(patch);
  if (ctx.debugOpen) ctx.emitDebug();
}
