import type { BiomeDefinition } from '../../data/biomes';
import { createDummyVisualRig } from '../../entities/dummy';
import type { EngineContext } from '../context';

/** Update all active training dummy visual rigs for the current frame. */
export function syncDummyVisuals(
  ctx: EngineContext,
  alpha: number,
  realDt: number
): void {
  for (let i = 0; i < ctx.world.dummies.length; i++) {
    ctx.dummyVisuals[i]?.update(
      ctx.world.dummies[i],
      alpha,
      realDt,
      ctx.time.elapsedReal,
      ctx.toggles.showHitboxes,
      ctx.toggles.showTelegraphs,
      ctx.tuners.parryWindowMs
    );
  }
}

/** Dispose existing dummy rigs and rebuild them for the current simulation world. */
export function rebuildDummyVisuals(
  ctx: EngineContext,
  biome: BiomeDefinition
): void {
  for (const d of ctx.dummyVisuals) {
    ctx.scene.remove(d.root);
    d.dispose();
  }
  ctx.dummyVisuals.length = 0;
  for (const dSim of ctx.world.dummies) {
    const rig = createDummyVisualRig(dSim, biome);
    ctx.dummyVisuals.push(rig);
    ctx.scene.add(rig.root);
  }
}
