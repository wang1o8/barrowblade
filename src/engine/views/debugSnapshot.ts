import { getEffectiveTimeScale } from '../../core/time';
import { CHARACTERS, DEFAULT_CHARACTER_ID } from '../../data/characters';
import { getActiveWeaponId } from '../../game/simulation';
import { validateSafePathBetweenDoors } from '../../systems/dungeon';
import type { EngineContext } from '../context';
import { buildBossHudView, buildRunHudInfo } from './hudSnapshot';

export function emitDebugSnapshot(ctx: EngineContext): void {
  const info = ctx.renderer.info;
  const player = ctx.world.player;
  const charDef = CHARACTERS[player.characterId] ?? CHARACTERS[DEFAULT_CHARACTER_ID];
  const weaponDpsCopy: Record<string, { dps: number; totalDamage: number }> = {};
  for (const [wid, bucket] of Object.entries(ctx.world.weaponDps)) {
    weaponDpsCopy[wid] = { dps: Math.round(bucket.dps), totalDamage: bucket.totalDamage };
  }

  ctx.callbacks.onDebugChange({
    fps: ctx.smoothedFps,
    frameMs: ctx.smoothedFrameMs,
    drawCalls: info.render.calls,
    triangles: info.render.triangles,
    entityCount:
      1 +
      ctx.world.dummies.length +
      ctx.world.enemies.length +
      ctx.currentRoom.obstacles.length +
      ctx.world.weaponPickups.length +
      ctx.world.projectiles.length,
    poolActive: ctx.particles.getActiveCount() + ctx.combatVfx.getActiveCount(),
    poolCapacity: ctx.particles.capacity + 58,
    isSoftwareGl: ctx.isSoftwareGl,
    characterId: charDef.id,
    characterName: charDef.name,
    playerX: Number(player.x.toFixed(2)),
    playerZ: Number(player.z.toFixed(2)),
    playerVx: Number(player.vx.toFixed(2)),
    playerVz: Number(player.vz.toFixed(2)),
    playerState: player.state,
    hp: player.hp,
    maxHp: player.maxHp,
    armor: player.armor,
    maxArmor: player.maxArmor,
    armorRegenActive: player.armorRegenActive,
    energy: Math.round(player.energy),
    maxEnergy: player.maxEnergy,
    iFrameTimer: Number(Math.max(player.iFrameTimer, player.dashIFrameRemaining).toFixed(2)),
    dashIFrameMs: Math.round(player.dashIFrameRemaining * 1000),
    dashDirMode: player.dashDirMode,
    dashDirX: Number(player.dashDirX.toFixed(2)),
    dashDirZ: Number(player.dashDirZ.toFixed(2)),
    backstepRayBlocked: player.backstepRayBlocked,
    dashCooldown: Number(player.dashCooldownTimer.toFixed(2)),
    skillQCooldown: Number(player.skillQCooldown.toFixed(2)),
    skillECooldown: Number(player.skillECooldown.toFixed(2)),
    parryWindowRemainingMs: Math.round(player.parryWindowTimer * 1000),
    guardHeld: player.guardHeld,
    counterBuffSec: Number(player.counterBuffTimer.toFixed(1)),
    weaponId: getActiveWeaponId(player),
    weaponSlots: [player.weaponSlots[0], player.weaponSlots[1]],
    activeSlotIndex: player.activeSlotIndex,
    comboStep: player.comboStep,
    attackPhase: player.attackPhase,
    totalAttacks: player.totalAttacks,
    seed: ctx.seedStr,
    timeScale: Number(getEffectiveTimeScale(ctx.time).toFixed(2)),
    hitstopRemainingMs: Math.round(player.hitstopTimer * 1000),
    shakeTrauma: Number(ctx.shake.trauma.toFixed(2)),
    sparrerState:
      ctx.world.dummies.find((d) => d.attacksWithTelegraph)?.aiState ?? 'idle',
    sparrerTimerSec: Number(
      (ctx.world.dummies.find((d) => d.attacksWithTelegraph)?.aiTimer ?? 0).toFixed(2)
    ),
    hitLog: ctx.world.hitLog.map((e) => ({ ...e })),
    eventLog: ctx.world.eventLog.map((e) => ({ ...e })),
    weaponDps: weaponDpsCopy,
    roomId: ctx.currentRoom.id,
    simTimeSec: Number(ctx.world.simTimeSec.toFixed(2)),
    encounterStatus: ctx.world.encounter.status,
    waveNumber: ctx.world.encounter.currentWaveIndex + 1,
    totalWaves: ctx.world.encounter.totalWaves,
    activeTokenHolders: Array.from(ctx.world.attackTokens),
    maxAttackTokens: ctx.world.maxAttackTokens,
    enemyCount: ctx.world.enemies.filter((e) => e.aiState !== 'dead').length,
    hazardCount: ctx.world.hazards.length,
    destructibleRemaining: ctx.world.destructibles.filter((d) => !d.broken).length,
    inBogSlow: player.inBogSlow,
    boss: buildBossHudView(ctx),
    run: buildRunHudInfo(ctx),
    tuners: { ...ctx.tuners },
    toggles: { ...ctx.toggles },
    bloom: {
      ...ctx.vfxPipeline.bloomSettings,
      bloomSupported: ctx.vfxPipeline.bloomSupported,
      depthSupported: ctx.vfxPipeline.depthSupported,
      depthSoftEnabled: ctx.vfxPipeline.depthSoftEnabled,
    },
    vfx: {
      budget: ctx.vfxManager.getBudgetState(),
      activeEffects: ctx.vfxManager.getActiveEffectsSummary().slice(),
      particleCount: ctx.particles.getActiveCount(),
      lastEvents: ctx.vfxManager.getLast10Events().slice(),
      hotPathAllocations: ctx.vfxManager.getHotPathAllocations(),
      legacyVfxCallsThisFrame: ctx.legacyVfxCallsThisFrame,
      rendererString: ctx.vfxPipeline.rendererString,
      perfOptions: { ...ctx.vfxPipeline.perfOptions },
      telegraphCount: ctx.vfxManager.telegraphPass.getActiveTelegraphCount(),
      telegraphDrawCalls: ctx.vfxManager.telegraphPass.getTelegraphDrawCalls(),
      parryCueLog: ctx.vfxManager.getParryCueLog().slice(),
    },
    crypt: {
      hazardsEnabled: ctx.hazardsEnabledDebug,
      safeCollapsePath: validateSafePathBetweenDoors(
        ctx.currentRoom,
        new Set(
          ctx.world.hazards
            .filter((h) => h.kind === 'collapsing_tile' && h.phase === 'active')
            .map((h) => h.id)
        )
      ),
      bossOrbitersAlive: ctx.world.boss ? ctx.world.boss.orbiters.filter((o) => o.hp > 0).length : 0,
      bossOrbitersTotal: ctx.world.boss ? ctx.world.boss.orbiters.length : 0,
      activeHazards: ctx.world.hazards.length,
    },
  });
}
