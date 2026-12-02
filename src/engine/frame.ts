import { FIXED_DT, advanceTime } from '../core/time';
import { stepWorldSimulation } from '../game/simulation';
import { stepCameraShake } from '../systems/combat/feel';
import { findNearestPickup, type EngineContext } from './context';
import { handleLobbyInteract, startRunFromLobby } from './modes/lobby';
import {
  beginWipeTransition,
  checkDoorwayOrPortalTrigger,
  handleRoomSpecialInteract,
} from './modes/run';
import { stepVfxLabFrame } from './modes/vfxLab';
import { syncAllVisuals } from './sync';
import { syncPlayerCombatVfx } from './sync/playerVisual';
import { emitStepSimFeedback } from './sync/vfxSync';

function renderScene(ctx: EngineContext): void {
  ctx.vfxPipeline.render(
    ctx.scene,
    ctx.cameraRig.camera,
    ctx.particles.getActiveCount() > 0 || ctx.vfxManager.getActiveCount() > 0
  );
}

/** Advance one render/simulation frame for whichever GameModeState is active. */
export function runEngineFrame(ctx: EngineContext, rawDtSec: number): void {
  ctx.legacyVfxCallsThisFrame = 0;
  const dt = Math.min(rawDtSec, 0.05);

  ctx.fpsAccum += rawDtSec;
  ctx.fpsFrames++;
  if (ctx.fpsAccum >= 0.4) {
    ctx.smoothedFps = Math.round(ctx.fpsFrames / ctx.fpsAccum);
    ctx.smoothedFrameMs = Number(((ctx.fpsAccum / ctx.fpsFrames) * 1000).toFixed(1));
    ctx.fpsAccum = 0;
    ctx.fpsFrames = 0;
  }

  if (ctx.mode === 'title') {
    ctx.time.elapsedReal += dt;
    ctx.roomVisual.updateAmbient(ctx.time.elapsedReal);
    syncAllVisuals(ctx, 1, dt);
    ctx.cameraRig.updateTitlePan(ctx.time.elapsedReal, dt);
    renderScene(ctx);
    return;
  }

  if (ctx.mode === 'char_select') {
    ctx.time.elapsedReal += dt;
    ctx.roomVisual.updateAmbient(ctx.time.elapsedReal);
    syncAllVisuals(ctx, 1, dt);
    ctx.cameraRig.updateCharacterSelect(0, 4.5, dt);
    renderScene(ctx);
    return;
  }

  if (ctx.mode === 'paused' || ctx.mode === 'gameover') {
    renderScene(ctx);
    return;
  }

  if (ctx.mode === 'vfxlab') {
    stepVfxLabFrame(ctx, dt);
    return;
  }

  const player = ctx.world.player;
  const prevNearest = findNearestPickup(ctx)?.id ?? null;

  // Handle 300ms chunky wipe transition
  if (ctx.wipePhase !== 'none') {
    ctx.wipeTimer -= dt;
    if (ctx.wipePhase === 'closing' && ctx.wipeTimer <= 0) {
      const fn = ctx.pendingTransition;
      ctx.pendingTransition = null;
      fn?.();
      ctx.wipePhase = 'opening';
      ctx.wipeTimer = 0.15;
      ctx.emitHud();
    } else if (ctx.wipePhase === 'opening' && ctx.wipeTimer <= 0) {
      ctx.wipePhase = 'none';
      ctx.wipeTimer = 0;
      ctx.emitHud();
    }
    ctx.time.elapsedReal += dt;
    ctx.roomVisual.updateAmbient(ctx.time.elapsedReal, dt);
    syncAllVisuals(ctx, ctx.time.alpha, dt);
    renderScene(ctx);
    return;
  }

  // Pause simulation while Weapon Compare Card, Full Map, Shop, or Level Complete is open
  if (
    player.pendingWeaponPickup ||
    ctx.fullMapOpen ||
    ctx.shopModalOpen ||
    ctx.levelCompleteOpen
  ) {
    ctx.time.elapsedReal += dt;
    ctx.roomVisual.updateAmbient(ctx.time.elapsedReal, dt);
    syncAllVisuals(ctx, ctx.time.alpha, dt);
    renderScene(ctx);
    return;
  }

  if (ctx.bossGateWarningTimer > 0) {
    ctx.bossGateWarningTimer = Math.max(0, ctx.bossGateWarningTimer - dt);
  }
  if (ctx.lobbyHeroCardTimer > 0) {
    ctx.lobbyHeroCardTimer = Math.max(0, ctx.lobbyHeroCardTimer - dt);
    if (ctx.lobbyHeroCardTimer === 0) {
      ctx.lobbyHeroCard = null;
      ctx.emitHud();
    }
  }

  const inputSnap = ctx.input.sample(ctx.cameraRig.camera, player.x, player.z);
  const dx = inputSnap.aimWorldX - player.x;
  const dz = inputSnap.aimWorldZ - player.z;
  if (dx * dx + dz * dz > 0.01) {
    ctx.lastAimAngle = Math.atan2(dz, dx);
  }

  const steps = advanceTime(ctx.time, dt);
  let hudDirty = false;
  let diedThisFrame = false;
  const prevComboStep = player.comboStep;
  const prevPhase = player.attackPhase;
  const prevState = player.state;
  const prevActiveSlot = player.activeSlotIndex;

  for (let s = 0; s < steps; s++) {
    const res = stepWorldSimulation(
      ctx.world,
      {
        moveX: inputSnap.moveX,
        moveZ: inputSnap.moveZ,
        aimAngle: ctx.lastAimAngle,
        attackJustPressed: s === 0 ? inputSnap.attackJustPressed : false,
        attackHeld: inputSnap.attackHeld,
        guardJustPressed: s === 0 ? inputSnap.guardJustPressed : false,
        guardHeld: inputSnap.guardHeld,
        dashJustPressed: s === 0 ? inputSnap.dashJustPressed : false,
        skillQJustPressed: s === 0 ? inputSnap.skillQJustPressed : false,
        skillEJustPressed: s === 0 ? inputSnap.skillEJustPressed : false,
        swapJustPressed: s === 0 ? inputSnap.swapJustPressed : false,
        interactJustPressed: s === 0 ? inputSnap.interactJustPressed : false,
      },
      ctx.currentRoom,
      FIXED_DT,
      ctx.tuners
    );

    if (emitStepSimFeedback(ctx, res)) {
      hudDirty = true;
    }

    if (res.playerDied) {
      diedThisFrame = true;
      break;
    }
  }

  if (diedThisFrame) {
    ctx.setMode('gameover');
    syncAllVisuals(ctx, 1, dt);
    renderScene(ctx);
    return;
  }

  // Room special interactions (Lobby hero switch, Treasure Chest, Heal Spring, Shop)
  if (ctx.mode === 'lobby' && inputSnap.interactJustPressed && !findNearestPickup(ctx)) {
    handleLobbyInteract(ctx);
  } else if (
    !ctx.inSandboxRoom &&
    ctx.mode === 'playing' &&
    inputSnap.interactJustPressed &&
    !findNearestPickup(ctx)
  ) {
    handleRoomSpecialInteract(ctx);
  }

  // Lobby north portal -> Start Run with 300ms wipe
  if (ctx.mode === 'lobby' && ctx.wipePhase === 'none') {
    if (player.z <= -ctx.currentRoom.halfDepth + 1.45 && Math.abs(player.x) <= 1.9) {
      beginWipeTransition(ctx, () => {
        startRunFromLobby(ctx);
      });
    }
  }

  // Check doorway & portal transitions when room is unlocked
  if (
    ctx.mode === 'playing' &&
    !ctx.inSandboxRoom &&
    !ctx.world.encounter.locked &&
    ctx.wipePhase === 'none'
  ) {
    checkDoorwayOrPortalTrigger(ctx);
  }

  const curNearest = findNearestPickup(ctx)?.id ?? null;
  syncPlayerCombatVfx(ctx, prevActiveSlot, prevPhase);
  if (
    prevNearest !== curNearest ||
    prevComboStep !== player.comboStep ||
    prevPhase !== player.attackPhase ||
    prevState !== player.state
  ) {
    hudDirty = true;
  }

  ctx.roomVisual.updateAmbient(ctx.time.elapsedReal, dt);
  ctx.vfxManager.update(dt, ctx.smoothedFrameMs || dt * 1000);
  ctx.particles.update(dt);
  ctx.combatVfx.update(dt, ctx.cameraRig.camera, ctx.viewW, ctx.viewH);
  stepCameraShake(ctx.shake, dt, ctx.time.elapsedReal, ctx.tuners);
  syncAllVisuals(ctx, ctx.time.alpha, dt);
  if (ctx.world.boss?.state === 'intro') {
    ctx.cameraRig.updateGameplayFollow(
      ctx.world.boss.x * 0.4,
      ctx.world.boss.z * 0.45,
      -Math.PI / 2,
      dt,
      ctx.shake
    );
  } else {
    ctx.cameraRig.updateGameplayFollow(
      player.x,
      player.z,
      ctx.lastAimAngle,
      dt,
      ctx.shake
    );
  }

  renderScene(ctx);

  ctx.hudThrottleAccum += dt;
  if (hudDirty || ctx.hudThrottleAccum >= 0.1) {
    ctx.hudThrottleAccum = 0;
    ctx.emitHud();
  }

  if (ctx.debugOpen) {
    ctx.debugThrottleAccum += dt;
    if (hudDirty || ctx.debugThrottleAccum >= 0.1) {
      ctx.debugThrottleAccum = 0;
      ctx.emitDebug();
    }
  }
}
