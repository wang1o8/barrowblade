import type { BiomeDefinition } from '../../data/biomes';
import { createBossVisualRig } from '../../entities/boss';
import type { EngineContext } from '../context';

/** Reconcile and update the active boss visual rig if a living boss is present. */
export function syncBossVisual(
  ctx: EngineContext,
  biome: BiomeDefinition,
  alpha: number,
  realDt: number
): void {
  if (ctx.world.boss && ctx.world.boss.state !== 'dead') {
    if (!ctx.bossVisual) {
      ctx.bossVisual = createBossVisualRig(ctx.world.boss, biome);
      ctx.scene.add(ctx.bossVisual.root);
    }
    ctx.bossVisual.update(
      ctx.world.boss,
      alpha,
      realDt,
      ctx.time.elapsedReal,
      ctx.toggles.showTelegraphs
    );
  } else {
    clearBossVisual(ctx);
  }
}

/** Remove and dispose the active boss visual rig if one exists. */
export function clearBossVisual(ctx: EngineContext): void {
  if (ctx.bossVisual) {
    ctx.scene.remove(ctx.bossVisual.root);
    ctx.bossVisual.dispose();
    ctx.bossVisual = null;
  }
}
