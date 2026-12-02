import type { BiomeDefinition } from '../../data/biomes';
import { createEnemyVisualRig } from '../../entities/enemy';
import type { EngineContext } from '../context';

/** Reconcile EnemyVisualRig map against world.enemies and update each active enemy rig. */
export function syncEnemyVisuals(
  ctx: EngineContext,
  biome: BiomeDefinition,
  alpha: number,
  realDt: number
): void {
  const activeEnemyIds = new Set<string>();
  for (const eSim of ctx.world.enemies) {
    activeEnemyIds.add(eSim.id);
    let rig = ctx.enemyVisuals.get(eSim.id);
    if (!rig) {
      rig = createEnemyVisualRig(eSim, biome);
      ctx.enemyVisuals.set(eSim.id, rig);
      ctx.scene.add(rig.root);
    }
    rig.update(eSim, alpha, realDt, ctx.time.elapsedReal, {
      showHurtbox: ctx.toggles.showHitboxes,
      showTelegraphsAlways: ctx.toggles.showTelegraphs,
      showAiDebug: ctx.toggles.showAiDebug,
      hasToken: ctx.world.attackTokens.has(eSim.id),
      parryWindowMs: ctx.tuners.parryWindowMs,
      playerX: ctx.world.player.x,
      playerZ: ctx.world.player.z,
    });
  }
  for (const [id, rig] of ctx.enemyVisuals.entries()) {
    if (!activeEnemyIds.has(id)) {
      ctx.scene.remove(rig.root);
      rig.dispose();
      ctx.enemyVisuals.delete(id);
    }
  }
}

/** Sync 2D screen-space enemy health/token/debug overlays. */
export function syncEnemyOverlays(
  ctx: EngineContext,
  alpha: number,
  realDt: number
): void {
  ctx.combatVfx.syncEnemyOverlays(
    ctx.world.enemies,
    alpha,
    realDt,
    ctx.cameraRig.camera,
    ctx.viewW,
    ctx.viewH,
    ctx.world.attackTokens,
    ctx.toggles.showAiDebug
  );
}

/** Remove and dispose all enemy visual rigs from the scene. */
export function clearEnemyVisuals(ctx: EngineContext): void {
  for (const rig of ctx.enemyVisuals.values()) {
    ctx.scene.remove(rig.root);
    rig.dispose();
  }
  ctx.enemyVisuals.clear();
}
