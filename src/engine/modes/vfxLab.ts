import { PHASE1_TEST_ROOM, type RoomTemplate } from '../../data/rooms';
import { MAX_HOLD_MS, MIN_HOLD_MS, VFX_EFFECTS } from '../../data/vfx';
import { switchWorldRoom } from '../../game/simulation';
import type { VfxQualityTier } from '../../systems/vfx/budget';
import type { EngineContext } from '../context';
import { updateBloomSettings } from '../settings';
import { enterLobby } from './lobby';

export function vfxLabSetTelegraphScrub(
  ctx: EngineContext,
  progress: number,
  shape?: 'circle' | 'line' | 'cone'
): void {
  ctx.vfxLabTelegraphScrub = Math.max(0, Math.min(1, progress));
  if (shape) ctx.vfxLabTelegraphShape = shape;
  ctx.emitHud();
}

export function vfxLabStressTest(ctx: EngineContext): void {
  ctx.vfxManager.runStressTestBurst();
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function vfxLabBossStressTest(ctx: EngineContext): void {
  ctx.vfxManager.runBossStressTestBurst();
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function enterVfxLab(ctx: EngineContext): void {
  if (ctx.mode !== 'vfxlab') {
    ctx.vfxLabPrevMode =
      ctx.mode === 'title' || ctx.mode === 'char_select' ? 'lobby' : ctx.mode;
  }
  ctx.vfxManager.clearAll();
  const labRoom: RoomTemplate = {
    ...PHASE1_TEST_ROOM,
    id: 'vfxlab_studio',
    name: 'VFXLab Studio',
    halfWidth: 10,
    halfDepth: 10,
    hasDummies: true,
    obstacles: [],
    weaponPickups: [],
    hazards: [],
  };
  ctx.inSandboxRoom = true;
  ctx.currentRoom = labRoom;
  switchWorldRoom(ctx.world, labRoom);
  if (ctx.world.dummies.length > 1) {
    ctx.world.dummies.splice(1);
  }
  if (ctx.world.dummies.length === 1) {
    ctx.world.dummies[0].x = 0;
    ctx.world.dummies[0].z = -1.2;
  }
  ctx.rebuildVisuals();
  ctx.world.player.x = 0;
  ctx.world.player.z = 3.2;
  ctx.cameraRig.snapToPlayer(0, 0.5);
  ctx.setMode('vfxlab');
  ctx.vfxLabPlaying = true;
  vfxLabPlay(ctx);
}

export function exitVfxLab(ctx: EngineContext): void {
  ctx.vfxManager.clearAll();
  if (ctx.vfxLabPrevMode === 'lobby') {
    enterLobby(ctx);
  } else {
    enterLobby(ctx);
  }
}

export function vfxLabSelectEffect(ctx: EngineContext, id: string): void {
  if (!VFX_EFFECTS[id]) return;
  ctx.vfxLabSelectedId = id;
  vfxLabPlay(ctx);
}

export function vfxLabPlay(ctx: EngineContext): void {
  ctx.vfxManager.clearAll();
  ctx.vfxManager.trigger(
    ctx.vfxLabSelectedId,
    0,
    0,
    0,
    0,
    0xffe48f,
    1.0,
    ctx.vfxLabLoop
  );
  ctx.emitHud();
}

export function vfxLabTogglePause(ctx: EngineContext): void {
  ctx.vfxLabPlaying = !ctx.vfxLabPlaying;
  ctx.emitHud();
}

export function vfxLabToggleLoop(ctx: EngineContext): void {
  ctx.vfxLabLoop = !ctx.vfxLabLoop;
  vfxLabPlay(ctx);
}

export function vfxLabSetSpeed(
  ctx: EngineContext,
  speed: 0.1 | 0.25 | 1
): void {
  ctx.vfxLabSpeed = speed;
  ctx.emitHud();
}

export function vfxLabStepFrame(ctx: EngineContext, dir: -1 | 1): void {
  ctx.vfxLabPlaying = false;
  if (ctx.vfxManager.getActiveCount() === 0) {
    ctx.vfxManager.trigger(
      ctx.vfxLabSelectedId,
      0,
      0,
      0,
      0,
      0xffe48f,
      1.0,
      ctx.vfxLabLoop
    );
  }
  ctx.vfxManager.stepExactMs(dir * 16.67);
  ctx.emitHud();
}

export function vfxLabToggleBloom(ctx: EngineContext): void {
  updateBloomSettings(ctx, { enabled: !ctx.vfxPipeline.bloomSettings.enabled });
  ctx.emitHud();
}

export function vfxLabToggleDepthSoft(ctx: EngineContext): void {
  ctx.vfxPipeline.depthSoftEnabled = !ctx.vfxPipeline.depthSoftEnabled;
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function vfxLabSetTier(ctx: EngineContext, tier: VfxQualityTier): void {
  ctx.vfxManager.budget.setTierManual(tier);
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function runVfxAllocCheck(ctx: EngineContext): void {
  ctx.vfxManager.runZeroAllocCheck(100);
  if (ctx.debugOpen) ctx.emitDebug();
}

export function stepVfxLabFrame(ctx: EngineContext, dt: number): void {
  ctx.time.elapsedReal += dt;
  const stepDt = ctx.vfxLabPlaying ? dt * ctx.vfxLabSpeed : 0;
  ctx.vfxManager.update(stepDt, ctx.smoothedFrameMs || dt * 1000);
  ctx.particles.update(stepDt);

  const spec = VFX_EFFECTS[ctx.vfxLabSelectedId] ?? VFX_EFFECTS.parry;
  const holdMs = spec.beats.hold.durationMs;
  const budget = ctx.vfxManager.getBudgetState();
  const drawCalls = ctx.vfxManager.getActiveDrawCalls();
  const warnKey = `${spec.id}:${holdMs}:${drawCalls > budget.drawCallBudget}`;
  if (ctx.vfxLabLastWarnedKey !== warnKey) {
    if (holdMs < MIN_HOLD_MS || holdMs > MAX_HOLD_MS) {
      console.error(
        `[VFXLab] Effect '${spec.id}' hold beat (${holdMs}ms) is outside 50-110ms!`
      );
    }
    if (drawCalls > budget.drawCallBudget) {
      console.error(
        `[VFXLab] VFX draw calls (${drawCalls}) exceeded budget (${budget.drawCallBudget})!`
      );
    }
    ctx.vfxLabLastWarnedKey = warnKey;
  }

  ctx.syncAllVisuals(1, dt);
  ctx.cameraRig.updateGameplayFollow(0, 0.5, -Math.PI / 2, dt, ctx.shake);
  ctx.vfxPipeline.render(
    ctx.scene,
    ctx.cameraRig.camera,
    ctx.particles.getActiveCount() > 0 || ctx.vfxManager.getActiveCount() > 0
  );
  ctx.hudThrottleAccum += dt;
  if (ctx.hudThrottleAccum >= 0.05) {
    ctx.hudThrottleAccum = 0;
    ctx.emitHud();
    if (ctx.debugOpen) ctx.emitDebug();
  }
}
