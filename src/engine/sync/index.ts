import { BIOMES } from '../../data/biomes';
import type { EngineContext } from '../context';
import { clearBossVisual, syncBossVisual } from './bossVisual';
import { rebuildDummyVisuals, syncDummyVisuals } from './dummyVisual';
import {
  clearEnemyVisuals,
  syncEnemyOverlays,
  syncEnemyVisuals,
} from './enemyVisual';
import {
  rebuildRoomVisual,
  syncLobbyVisuals,
  syncRoomPropsAndHazards,
} from './hazardVisual';
import { syncPlayerVisual } from './playerVisual';
import { syncUnifiedTelegraphs } from './vfxSync';

/** Rebuild room, lighting, dummies, and clear stale enemy/boss rigs after a room switch. */
export function rebuildVisualsForCurrentWorld(ctx: EngineContext): void {
  const biome = BIOMES[ctx.currentRoom.biomeId];
  rebuildRoomVisual(ctx, biome);
  rebuildDummyVisuals(ctx, biome);
  clearEnemyVisuals(ctx);
  clearBossVisual(ctx);
}

/** Sync all entity rigs, room props, hazards, telegraphs, projectiles, and overlays in exact render order. */
export function syncAllVisuals(
  ctx: EngineContext,
  alpha: number,
  realDt: number
): void {
  syncPlayerVisual(ctx, alpha, realDt);
  syncDummyVisuals(ctx, alpha, realDt);

  const biome = BIOMES[ctx.currentRoom.biomeId];
  syncEnemyVisuals(ctx, biome, alpha, realDt);
  syncBossVisual(ctx, biome, alpha, realDt);

  syncRoomPropsAndHazards(ctx);
  syncUnifiedTelegraphs(ctx);
  syncLobbyVisuals(ctx);

  ctx.combatVfx.syncProjectiles(
    ctx.world.projectiles,
    alpha,
    ctx.time.elapsedReal
  );
  syncEnemyOverlays(ctx, alpha, realDt);
}
