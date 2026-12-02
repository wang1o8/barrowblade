import type * as THREE from 'three';
import type { VfxRenderPipeline } from '../../systems/render/rendererSetup';
import type { DepthSharedUniforms } from '../../systems/vfx/kit/VfxShaders';
import type { VfxTextureAtlas } from '../../systems/vfx/kit/ProceduralVfxTextures';
import { VFX_BEAT_ORDER, type VfxBudgetTier, type VfxEffectSpec } from '../specs/types';

export interface VfxRigCreateContext {
  depthShared?: DepthSharedUniforms | null;
  pipeline?: VfxRenderPipeline | null;
  atlas?: VfxTextureAtlas | null;
}

export interface VfxRigBudget {
  poolSize: number;
  maxDrawCalls: number;
  priority?: VfxBudgetTier;
}

export interface VfxRig<TParams = unknown, TInst = unknown> {
  readonly id: string;
  readonly budget: VfxRigBudget;
  create(scene: THREE.Scene, ctx?: VfxRigCreateContext): TInst;
  play(inst: TInst, params: TParams): void;
  update(inst: TInst, tMs: number, dtSec: number): boolean;
  dispose(inst: TInst, ctx?: VfxRigCreateContext): void;
}

export interface BeatCursorState {
  beatIdx: number;
  localT: number;
  globalT: number;
}

/**
 * Resolves the active 5-beat index, normalized beat progress, and normalized
 * global progress at `tMs` without allocating heap objects.
 */
export function resolveSpecBeatAtTime(
  spec: VfxEffectSpec,
  tMs: number,
  out: BeatCursorState
): void {
  let totalMs = 0;
  for (let b = 0; b < VFX_BEAT_ORDER.length; b++) {
    totalMs += spec.beats[VFX_BEAT_ORDER[b]].durationMs;
  }

  let acc = 0;
  let bIdx = 4;
  let bStart = 0;
  let bDur = 1;
  for (let b = 0; b < VFX_BEAT_ORDER.length; b++) {
    const dur = spec.beats[VFX_BEAT_ORDER[b]].durationMs;
    const end = acc + dur;
    if (tMs < end || b === 4) {
      bIdx = b;
      bStart = acc;
      bDur = Math.max(1, dur);
      break;
    }
    acc = end;
  }

  const rawLocal = (tMs - bStart) / bDur;
  const rawGlobal = tMs / Math.max(1, totalMs);
  out.beatIdx = bIdx;
  out.localT = rawLocal < 0 ? 0 : rawLocal > 1 ? 1 : rawLocal;
  out.globalT = rawGlobal < 0 ? 0 : rawGlobal > 1 ? 1 : rawGlobal;
}
