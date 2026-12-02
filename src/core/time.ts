export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05;
export const MAX_ACCUM_STEPS = 4;

export interface TimeState {
  elapsedReal: number;
  elapsedSim: number;
  accumulator: number;
  timeScale: number;
  slowMoTimer: number;
  slowMoScale: number;
  alpha: number;
  lastRawDt: number;
}

export function createTimeState(): TimeState {
  return {
    elapsedReal: 0,
    elapsedSim: 0,
    accumulator: 0,
    timeScale: 1.0,
    slowMoTimer: 0,
    slowMoScale: 1.0,
    alpha: 0,
    lastRawDt: FIXED_DT,
  };
}

export function clampFrameDt(rawDtSec: number): number {
  if (!Number.isFinite(rawDtSec) || rawDtSec < 0) return 0;
  return rawDtSec > MAX_FRAME_DT ? MAX_FRAME_DT : rawDtSec;
}

export function triggerSlowMo(time: TimeState, scale: number, durationSec: number): void {
  if (durationSec <= 0) return;
  const clampedScale = Math.max(0.05, Math.min(1.0, scale));
  if (time.slowMoTimer > 0) {
    time.slowMoScale = Math.min(time.slowMoScale, clampedScale);
    time.slowMoTimer = Math.max(time.slowMoTimer, durationSec);
  } else {
    time.slowMoScale = clampedScale;
    time.slowMoTimer = durationSec;
  }
}

export function getEffectiveTimeScale(time: TimeState): number {
  return time.slowMoTimer > 0 ? time.timeScale * time.slowMoScale : time.timeScale;
}

/**
 * Advances simulation clock with fixed 60Hz steps.
 * Slow-mo runs in simulation-active time (not wall-clock), scaling simDt while keeping
 * the 60Hz fixed step stable and free of spiral-of-death.
 */
export function advanceTime(time: TimeState, rawDtSec: number): number {
  const dt = clampFrameDt(rawDtSec);
  time.lastRawDt = dt;
  time.elapsedReal += dt;

  if (time.slowMoTimer > 0) {
    time.slowMoTimer = Math.max(0, time.slowMoTimer - dt);
    if (time.slowMoTimer === 0) {
      time.slowMoScale = 1.0;
    }
  }

  const effectiveScale = getEffectiveTimeScale(time);
  const simDt = dt * effectiveScale;
  time.accumulator += simDt;

  let steps = 0;
  while (time.accumulator >= FIXED_DT && steps < MAX_ACCUM_STEPS) {
    time.accumulator -= FIXED_DT;
    time.elapsedSim += FIXED_DT;
    steps++;
  }

  if (steps === MAX_ACCUM_STEPS && time.accumulator > FIXED_DT) {
    time.accumulator = FIXED_DT * 0.5;
  }

  time.alpha = time.accumulator / FIXED_DT;
  return steps;
}
