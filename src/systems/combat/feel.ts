import { clamp } from '../../core/math';

export type WeightClass = 'light' | 'medium' | 'heavy' | 'armored';
export type HitstopTier = 'light' | 'medium' | 'heavy';

export interface WeaponTunerOverride {
  damageMult: number;
  fireRateMult: number;
  hitstopTier: HitstopTier;
  knockbackMult: number;
}

export interface CombatFeelTuners {
  hitstopLightMs: number;
  hitstopMediumMs: number;
  hitstopHeavyMs: number;
  hitstopCritBonusMs: number;
  hitstopParryMs: number;
  shakeEnabled: boolean;
  shakeTraumaScale: number;
  shakeDecay: number;
  knockbackLightMult: number;
  knockbackMediumMult: number;
  knockbackHeavyMult: number;
  knockbackArmoredMult: number;
  fovPunchDeg: number;
  parryWindowMs: number;
  parrySlowMoScale: number;
  parrySlowMoDurationMs: number;
  perfectDodgeSlowMoScale: number;
  perfectDodgeSlowMoDurationMs: number;
  dashIFrameMs: number;
  perfectDodgeWindowMs: number;
  guardDamageReduction: number;
  armorRegenDelaySec: number;
  armorRegenIntervalSec: number;
  safeRoomArmorRegenDelaySec: number;
  safeRoomArmorRegenMult: number;
  weaponTuners: Record<string, WeaponTunerOverride>;
}

export const DEFAULT_WEAPON_TUNERS: Record<string, WeaponTunerOverride> = {
  bare_hands: { damageMult: 1.0, fireRateMult: 1.0, hitstopTier: 'light', knockbackMult: 1.0 },
  iron_sword: { damageMult: 1.0, fireRateMult: 1.0, hitstopTier: 'medium', knockbackMult: 1.0 },
  oak_spear: { damageMult: 1.0, fireRateMult: 1.0, hitstopTier: 'light', knockbackMult: 1.0 },
  crag_hammer: { damageMult: 1.0, fireRateMult: 1.0, hitstopTier: 'heavy', knockbackMult: 1.0 },
  amber_pistol: { damageMult: 1.0, fireRateMult: 1.0, hitstopTier: 'light', knockbackMult: 1.0 },
  thorn_staff: { damageMult: 1.0, fireRateMult: 1.0, hitstopTier: 'medium', knockbackMult: 1.0 },
};

export const DEFAULT_COMBAT_TUNERS: CombatFeelTuners = {
  hitstopLightMs: 48,
  hitstopMediumMs: 68,
  hitstopHeavyMs: 110,
  hitstopCritBonusMs: 30,
  hitstopParryMs: 140,
  shakeEnabled: true,
  shakeTraumaScale: 1.0,
  shakeDecay: 4.5,
  knockbackLightMult: 1.45,
  knockbackMediumMult: 1.0,
  knockbackHeavyMult: 0.5,
  knockbackArmoredMult: 0.65,
  fovPunchDeg: 2.4,
  parryWindowMs: 120,
  parrySlowMoScale: 0.15,
  parrySlowMoDurationMs: 250,
  perfectDodgeSlowMoScale: 0.35,
  perfectDodgeSlowMoDurationMs: 180,
  dashIFrameMs: 180,
  perfectDodgeWindowMs: 100,
  guardDamageReduction: 0.5,
  armorRegenDelaySec: 3.0,
  armorRegenIntervalSec: 0.8,
  safeRoomArmorRegenDelaySec: 1.0,
  safeRoomArmorRegenMult: 2.0,
  weaponTuners: {
    bare_hands: { ...DEFAULT_WEAPON_TUNERS.bare_hands },
    iron_sword: { ...DEFAULT_WEAPON_TUNERS.iron_sword },
    oak_spear: { ...DEFAULT_WEAPON_TUNERS.oak_spear },
    crag_hammer: { ...DEFAULT_WEAPON_TUNERS.crag_hammer },
    amber_pistol: { ...DEFAULT_WEAPON_TUNERS.amber_pistol },
    thorn_staff: { ...DEFAULT_WEAPON_TUNERS.thorn_staff },
  },
};

const STORAGE_KEY = 'barrowblade_combat_tuners_v2';

export function cloneDefaultTuners(): CombatFeelTuners {
  const weaponTuners: Record<string, WeaponTunerOverride> = {};
  for (const [k, v] of Object.entries(DEFAULT_COMBAT_TUNERS.weaponTuners)) {
    weaponTuners[k] = { ...v };
  }
  return { ...DEFAULT_COMBAT_TUNERS, weaponTuners };
}

export function getWeaponTuner(
  tuners: CombatFeelTuners,
  weaponId: string
): WeaponTunerOverride {
  return (
    tuners.weaponTuners[weaponId] ??
    DEFAULT_WEAPON_TUNERS[weaponId] ?? {
      damageMult: 1.0,
      fireRateMult: 1.0,
      hitstopTier: 'medium',
      knockbackMult: 1.0,
    }
  );
}

export function saveCombatTuners(tuners: CombatFeelTuners): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tuners));
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function loadCombatTuners(): CombatFeelTuners {
  const base = cloneDefaultTuners();
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CombatFeelTuners>;
        const mergedWeapons: Record<string, WeaponTunerOverride> = { ...base.weaponTuners };
        if (parsed.weaponTuners) {
          for (const [k, v] of Object.entries(parsed.weaponTuners)) {
            if (v) {
              mergedWeapons[k] = { ...(mergedWeapons[k] ?? DEFAULT_WEAPON_TUNERS.bare_hands), ...v };
            }
          }
        }
        return { ...base, ...parsed, weaponTuners: mergedWeapons };
      }
    }
  } catch {
    // Fallback to defaults
  }
  return base;
}

export function resetCombatTuners(): CombatFeelTuners {
  const fresh = cloneDefaultTuners();
  saveCombatTuners(fresh);
  return fresh;
}

/**
 * Hitstop requests never stack additively — always take the max remaining duration.
 */
export function applyHitstop(currentSec: number, requestedSec: number): number {
  if (requestedSec <= 0) return currentSec;
  return Math.max(currentSec, requestedSec);
}

export function getWeightKnockbackMultiplier(
  weightClass: WeightClass,
  tuners: CombatFeelTuners
): number {
  switch (weightClass) {
    case 'light':
      return tuners.knockbackLightMult;
    case 'medium':
      return tuners.knockbackMediumMult;
    case 'heavy':
      return tuners.knockbackHeavyMult;
    case 'armored':
      return tuners.knockbackArmoredMult;
  }
}

export function resolveHitstopMsFromTier(
  tier: HitstopTier,
  tuners: CombatFeelTuners
): number {
  switch (tier) {
    case 'light':
      return tuners.hitstopLightMs;
    case 'medium':
      return tuners.hitstopMediumMs;
    case 'heavy':
      return tuners.hitstopHeavyMs;
  }
}

export interface ComputedHitFeel {
  damage: number;
  hitstopMs: number;
  knockback: number;
  shakeTrauma: number;
  fovPunchDeg: number;
}

export function computeHitFeel(params: {
  stepIndex: number;
  baseDamage: number;
  damageMultiplier: number;
  baseKnockback: number;
  targetWeightClass: WeightClass;
  isCrit: boolean;
  isCounter: boolean;
  tuners: CombatFeelTuners;
  weaponId?: string;
  hitstopTierOverride?: HitstopTier;
  hitstopMsOverride?: number;
  isFinisherOverride?: boolean;
}): ComputedHitFeel {
  const {
    stepIndex,
    baseDamage,
    damageMultiplier,
    baseKnockback,
    targetWeightClass,
    isCrit,
    isCounter,
    tuners,
    weaponId,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
  } = params;

  const wTuner = weaponId ? getWeaponTuner(tuners, weaponId) : null;
  const wDamageMult = wTuner ? wTuner.damageMult : 1.0;
  const wKbMult = wTuner ? wTuner.knockbackMult : 1.0;

  const isFinisher = isFinisherOverride ?? stepIndex >= 2;
  const critMult = isCrit ? 1.65 : 1.0;
  const counterMult = isCounter ? 1.6 : 1.0;
  const armorMitigation = targetWeightClass === 'armored' && !isCrit ? 0.65 : 1.0;

  const damage = Math.max(
    1,
    Math.round(baseDamage * damageMultiplier * wDamageMult * critMult * counterMult * armorMitigation)
  );

  // Determine hitstop tier: weapon tuner override (if user changed it or weapon specifies) -> step default
  let tier: HitstopTier =
    hitstopTierOverride ??
    (stepIndex === 0 ? 'light' : stepIndex === 1 ? 'medium' : 'heavy');

  // Allow F3 per-weapon hitstop tier override when weaponId is set
  if (wTuner) {
    const defaultTier = DEFAULT_WEAPON_TUNERS[weaponId ?? '']?.hitstopTier;
    if (defaultTier && wTuner.hitstopTier !== defaultTier) {
      tier = wTuner.hitstopTier;
    }
  }

  let hitstopMs =
    hitstopMsOverride !== undefined && (!wTuner || wTuner.hitstopTier === DEFAULT_WEAPON_TUNERS[weaponId ?? '']?.hitstopTier)
      ? hitstopMsOverride
      : resolveHitstopMsFromTier(tier, tuners);

  if (isCrit) hitstopMs += tuners.hitstopCritBonusMs;
  if (isCounter) hitstopMs += 20;

  const weightMult = getWeightKnockbackMultiplier(targetWeightClass, tuners);
  const knockback = Number(
    (baseKnockback * wKbMult * weightMult * (isFinisher ? 1.25 : 1.0) * (isCounter ? 1.2 : 1.0)).toFixed(2)
  );

  const baseTrauma = tier === 'light' ? 0.2 : tier === 'medium' ? 0.34 : 0.72;
  const shakeTrauma = clamp(
    (baseTrauma + (isCrit ? 0.14 : 0)) * tuners.shakeTraumaScale,
    0,
    1.0
  );

  const fovPunchDeg =
    isFinisher || tier === 'heavy'
      ? tuners.fovPunchDeg
      : isCrit
      ? tuners.fovPunchDeg * 0.45
      : 0;

  return {
    damage,
    hitstopMs: Math.round(hitstopMs),
    knockback,
    shakeTrauma,
    fovPunchDeg,
  };
}

export type DefenseOutcome = 'parry' | 'perfect_dodge' | 'dodge' | 'guard' | 'hit';

/**
 * Pure defense resolution for boundary-exact unit testing (119ms vs 121ms parry, 100ms perfect dodge, 180ms dash i-frames).
 */
export function evaluateDefenseOutcome(params: {
  parryWindowRemainingSec: number;
  guardHeld: boolean;
  dashIFrameRemainingSec: number;
  dashIFrameElapsedSec: number;
  tuners: CombatFeelTuners;
}): DefenseOutcome {
  const {
    parryWindowRemainingSec,
    guardHeld,
    dashIFrameRemainingSec,
    dashIFrameElapsedSec,
    tuners,
  } = params;

  // Dash i-frames take precedence while dashing
  if (dashIFrameRemainingSec > 0) {
    const perfectLimitSec = tuners.perfectDodgeWindowMs / 1000;
    if (dashIFrameElapsedSec <= perfectLimitSec) {
      return 'perfect_dodge';
    }
    return 'dodge';
  }

  // Parry window (default 120ms after pressing guard)
  if (parryWindowRemainingSec > 0) {
    return 'parry';
  }

  if (guardHeld) {
    return 'guard';
  }

  return 'hit';
}

export interface HitLogEntry {
  id: number;
  timeSec: number;
  weaponId: string;
  targetName: string;
  weightClass: WeightClass;
  stepName: string;
  damage: number;
  isCrit: boolean;
  isCounter: boolean;
  hitstopMs: number;
  knockback: number;
  distanceTravelled: number;
  shakeTrauma: number;
}

export function pushHitLog(
  log: HitLogEntry[],
  entry: HitLogEntry,
  maxEntries = 10
): void {
  log.unshift(entry);
  if (log.length > maxEntries) {
    log.length = maxEntries;
  }
}

export type CombatDefenseEventType = 'PARRY' | 'PERFECT_DODGE' | 'GUARD_BLOCK';

export interface DefenseEventLogEntry {
  id: number;
  timeSec: number;
  type: CombatDefenseEventType;
  attacker: string;
  result: string;
}

export function pushDefenseEventLog(
  log: DefenseEventLogEntry[],
  entry: DefenseEventLogEntry,
  maxEntries = 12
): void {
  log.push(entry);
  log.sort((a, b) => a.timeSec - b.timeSec || a.id - b.id);
  if (log.length > maxEntries) {
    log.splice(0, log.length - maxEntries);
  }
}

export interface CameraShakeState {
  trauma: number;
  dirX: number;
  dirZ: number;
  fovKickDeg: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

export function createCameraShakeState(): CameraShakeState {
  return {
    trauma: 0,
    dirX: 0,
    dirZ: 1,
    fovKickDeg: 0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
  };
}

export function triggerCameraShake(
  shake: CameraShakeState,
  trauma: number,
  dirX: number,
  dirZ: number,
  fovPunchDeg = 0
): void {
  const mag = Math.hypot(dirX, dirZ);
  if (mag > 0.001) {
    shake.dirX = dirX / mag;
    shake.dirZ = dirZ / mag;
  }
  shake.trauma = clamp(Math.max(shake.trauma, trauma), 0, 1);
  if (fovPunchDeg > shake.fovKickDeg) {
    shake.fovKickDeg = clamp(fovPunchDeg, 0, 4.0);
  }
}

export function stepCameraShake(
  shake: CameraShakeState,
  realDt: number,
  elapsedReal: number,
  tuners: CombatFeelTuners
): void {
  if (shake.trauma > 0) {
    shake.trauma = Math.max(0, shake.trauma - tuners.shakeDecay * realDt);
  }
  if (shake.fovKickDeg > 0) {
    shake.fovKickDeg = Math.max(0, shake.fovKickDeg - 14 * realDt);
  }

  if (!tuners.shakeEnabled || shake.trauma <= 0.001) {
    shake.offsetX = 0;
    shake.offsetY = 0;
    shake.offsetZ = 0;
    return;
  }

  const intensity = shake.trauma * shake.trauma;
  const maxImpulse = 0.72 * intensity;
  const wave = Math.sin(elapsedReal * 68);
  const cross = Math.cos(elapsedReal * 91) * 0.35;
  // Directional along hit vector + slight orthogonal crunch
  shake.offsetX = (shake.dirX * wave + -shake.dirZ * cross) * maxImpulse;
  shake.offsetY = Math.sin(elapsedReal * 83) * maxImpulse * 0.45;
  shake.offsetZ = (shake.dirZ * wave + shake.dirX * cross) * maxImpulse;
}
