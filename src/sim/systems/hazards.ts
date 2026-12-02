import '../../content';
import { getHazard } from '../../content/registry';
import type { RoomHazardZone, RoomTemplate } from '../../data/rooms';
import type { HazardSimState, SimStepResult, SimulationWorld } from '../types';
import { applyDamageToPlayer } from './damage';

export interface HazardStepContext {
  world: SimulationWorld;
  room: RoomTemplate;
  dt: number;
  result: SimStepResult;
  /** Marks the player's current position as unsafe for pit-respawn checkpoints */
  markUnsafeGround: () => void;
}

export interface HazardHandler {
  kind: string;
  initState?: (zone: RoomHazardZone, index: number) => HazardSimState;
  step: (hazard: HazardSimState, ctx: HazardStepContext) => void;
}

const hazardHandlers = new Map<string, HazardHandler>();

/** Registers a simulation handler for a hazard type so new hazards plug in without editing stepHazards. */
export function registerHazardHandler(handler: HazardHandler): HazardHandler {
  if (!handler.kind) {
    throw new Error('[HazardRegistry] Hazard handler must define a non-empty kind');
  }
  hazardHandlers.set(handler.kind, handler);
  return handler;
}

export function getHazardHandler(kind: string): HazardHandler | undefined {
  return hazardHandlers.get(kind);
}

export function listHazardHandlers(): readonly HazardHandler[] {
  return Array.from(hazardHandlers.values());
}

/** Creates initial runtime hazard state using handler override or content HazardDef metadata. */
export function initHazardSimState(zone: RoomHazardZone, index: number): HazardSimState {
  const handler = hazardHandlers.get(zone.kind);
  if (handler?.initState) {
    return handler.initState(zone, index);
  }
  const def = getHazard(zone.kind);
  const phase = def?.initialPhase ?? 'active';
  const timer =
    def?.initialTimerBase !== undefined
      ? def.initialTimerBase + (index % 3) * (def.initialTimerStep ?? 0)
      : 0;
  return {
    id: zone.id,
    kind: zone.kind,
    x: zone.x,
    z: zone.z,
    radius: zone.radius,
    phase,
    timer,
    originX: zone.x,
    originZ: zone.z,
  };
}

function applyPitRespawnIfInside(h: HazardSimState, ctx: HazardStepContext): void {
  const { world, room, result, markUnsafeGround } = ctx;
  const player = world.player;
  const dist = Math.hypot(player.x - h.x, player.z - h.z);
  if (dist < h.radius + 0.15) markUnsafeGround();
  if (dist < h.radius - 0.12 && player.state !== 'dash') {
    if (player.iFrameTimer <= 0) {
      applyDamageToPlayer(world, 1, room, result);
      player.iFrameTimer = 0.65;
      player.hitFlashTimer = 0.16;
    }
    player.x = player.lastSafeX;
    player.z = player.lastSafeZ;
    player.vx = 0;
    player.vz = 0;
    result.hazardHits.push({
      hazardId: h.id,
      kind: h.kind,
      x: player.x,
      z: player.z,
      damage: 1,
      dirX: 0,
      dirZ: 1,
      respawnedFromPit: true,
    });
  }
}

function applyRadialHazardKnockbackHit(
  h: HazardSimState,
  ctx: HazardStepContext,
  dx: number,
  dz: number,
  dist: number,
  iFrameSec: number,
  knockback: number
): void {
  const { world, room, result } = ctx;
  const player = world.player;
  applyDamageToPlayer(world, 1, room, result);
  player.iFrameTimer = iFrameSec;
  player.hitFlashTimer = 0.15;
  const mag = Math.max(0.001, dist);
  const kx = dx / mag;
  const kz = dz / mag;
  player.vx = kx * knockback;
  player.vz = kz * knockback;
  result.hazardHits.push({
    hazardId: h.id,
    kind: h.kind,
    x: player.x,
    z: player.z,
    damage: 1,
    dirX: kx,
    dirZ: kz,
    respawnedFromPit: false,
  });
}

function createPeriodicSpikeHandler(kind: string): HazardHandler {
  return {
    kind,
    step(h, ctx) {
      const { dt, world, markUnsafeGround } = ctx;
      const player = world.player;
      h.timer -= dt;
      if (h.phase === 'dormant' && h.timer <= 0) {
        h.phase = 'telegraph';
        h.timer = 0.65; // >= 600ms
      } else if (h.phase === 'telegraph' && h.timer <= 0) {
        h.phase = 'active';
        h.timer = 0.85;
      } else if (h.phase === 'active' && h.timer <= 0) {
        h.phase = 'dormant';
        h.timer = 1.8;
      }

      const dx = player.x - h.x;
      const dz = player.z - h.z;
      const dist = Math.hypot(dx, dz);
      if (dist < h.radius + 0.15) markUnsafeGround();
      if (
        h.phase === 'active' &&
        dist < h.radius + player.radius * 0.65 &&
        player.iFrameTimer <= 0 &&
        player.dashIFrameRemaining <= 0
      ) {
        applyRadialHazardKnockbackHit(h, ctx, dx, dz, dist, 0.55, 9.0);
      }
    },
  };
}

function createCollapsingFloorHandler(
  kind: string,
  opts: { telegraphSec: number; activeSec: number }
): HazardHandler {
  return {
    kind,
    step(h, ctx) {
      const { dt, world } = ctx;
      const player = world.player;
      if (h.phase === 'telegraph') {
        h.timer -= dt;
        if (h.timer <= 0) {
          h.phase = 'active';
          h.timer = opts.activeSec;
        }
      } else if (h.phase === 'active') {
        h.timer -= dt;
        if (h.timer <= 0) {
          h.phase = 'dormant';
          h.timer = 0;
        }
      }

      if (h.phase === 'active') {
        applyPitRespawnIfInside(h, ctx);
      } else if (h.phase === 'dormant') {
        const dist = Math.hypot(player.x - h.x, player.z - h.z);
        if (dist < h.radius * 0.78 && player.state !== 'dash') {
          h.phase = 'telegraph';
          h.timer = opts.telegraphSec;
        }
      }
    },
  };
}

// Register built-in hazard handlers
registerHazardHandler({
  kind: 'pit',
  step: applyPitRespawnIfInside,
});

registerHazardHandler(createPeriodicSpikeHandler('thorn_vines'));
registerHazardHandler(createPeriodicSpikeHandler('spike_floor'));
registerHazardHandler(createPeriodicSpikeHandler('geyser'));

registerHazardHandler(
  createCollapsingFloorHandler('collapsing_tile', { telegraphSec: 0.75, activeSec: 4.5 })
);
registerHazardHandler(
  createCollapsingFloorHandler('crumbling_bridge', { telegraphSec: 1.0, activeSec: 5.0 })
);

registerHazardHandler({
  kind: 'lava_pool',
  step(h, ctx) {
    const { world, room, result, markUnsafeGround } = ctx;
    const player = world.player;
    const dist = Math.hypot(player.x - h.x, player.z - h.z);
    if (dist < h.radius + 0.15) markUnsafeGround();
    // Dash over lava counts only at landing point (player.state !== 'dash')
    if (
      dist < h.radius + player.radius * 0.35 &&
      player.state !== 'dash' &&
      player.hazardDotTimer <= 0
    ) {
      player.hazardDotTimer = 0.85;
      if (player.iFrameTimer <= 0 && player.dashIFrameRemaining <= 0) {
        applyDamageToPlayer(world, 1, room, result);
        player.hitFlashTimer = 0.14;
        result.hazardHits.push({
          hazardId: h.id,
          kind: h.kind,
          x: player.x,
          z: player.z,
          damage: 1,
          dirX: 0,
          dirZ: 1,
          respawnedFromPit: false,
        });
      }
    }
    // Temporary lava puddles also damage enemies
    if (h.expiresAfterSec !== undefined) {
      for (const e of world.enemies) {
        if (e.aiState === 'dead') continue;
        if (Math.hypot(e.x - h.x, e.z - h.z) <= h.radius + e.radius * 0.5 && e.hitFlashTimer <= 0) {
          e.hp = Math.max(0, e.hp - 1);
          e.hitFlashTimer = 0.35;
        }
      }
    }
  },
});

registerHazardHandler({
  kind: 'rolling_boulder',
  step(h, ctx) {
    const { world, room, dt } = ctx;
    const player = world.player;
    if (h.phase === 'dormant') {
      h.timer -= dt;
      if (h.timer <= 0) {
        h.phase = 'telegraph';
        h.timer = 0.75; // >= 700ms line telegraph
        const dir = (h.originX ?? h.x) >= 0 ? -1 : 1;
        h.vx = dir * 10.5;
        h.vz = 0;
      }
    } else if (h.phase === 'telegraph') {
      h.timer -= dt;
      if (h.timer <= 0) {
        h.phase = 'active';
        h.timer = 3.5;
      }
    } else if (h.phase === 'active') {
      h.x += (h.vx ?? -10.5) * dt;
      h.z += (h.vz ?? 0) * dt;
      h.timer -= dt;
      // Damage enemies it touches too!
      for (const e of world.enemies) {
        if (e.aiState === 'dead') continue;
        if (Math.hypot(e.x - h.x, e.z - h.z) <= h.radius + e.radius) {
          e.hp = Math.max(0, e.hp - 18);
          e.hitFlashTimer = 0.08;
          if (e.hp <= 0) {
            e.aiState = 'dead';
            e.aiTimer = 0.35;
            world.attackTokens.delete(e.id);
            world.runKills++;
          }
        }
      }
      // Break on opposite wall
      if (Math.abs(h.x) >= room.halfWidth - h.radius * 0.5 || h.timer <= 0) {
        h.phase = 'dormant';
        h.timer = 2.4;
        h.x = h.originX ?? h.x;
        h.z = h.originZ ?? h.z;
      }
    }

    if (h.phase === 'active') {
      const dx = player.x - h.x;
      const dz = player.z - h.z;
      const dist = Math.hypot(dx, dz);
      if (
        dist < h.radius + player.radius * 0.6 &&
        player.iFrameTimer <= 0 &&
        player.dashIFrameRemaining <= 0
      ) {
        applyRadialHazardKnockbackHit(h, ctx, dx, dz, dist, 0.55, 9.5);
      }
    }
  },
});

registerHazardHandler({
  kind: 'bog_water',
  step(h, ctx) {
    const player = ctx.world.player;
    const dist = Math.hypot(player.x - h.x, player.z - h.z);
    if (dist < h.radius + player.radius * 0.5) {
      player.inBogSlow = true;
    }
  },
});

registerHazardHandler({
  kind: 'poison_spore',
  step(h, ctx) {
    const { world, room, result } = ctx;
    const player = world.player;
    const dist = Math.hypot(player.x - h.x, player.z - h.z);
    if (dist < h.radius + player.radius * 0.5 && player.hazardDotTimer <= 0) {
      player.hazardDotTimer = 0.9;
      if (player.iFrameTimer <= 0 && player.dashIFrameRemaining <= 0) {
        applyDamageToPlayer(world, 1, room, result);
        player.hitFlashTimer = 0.14;
        result.hazardHits.push({
          hazardId: h.id,
          kind: h.kind,
          x: player.x,
          z: player.z,
          damage: 1,
          dirX: 0,
          dirZ: 1,
          respawnedFromPit: false,
        });
      }
    }
  },
});

export function stepHazards(
  world: SimulationWorld,
  room: RoomTemplate,
  dt: number,
  result: SimStepResult
): void {
  const player = world.player;

  player.inBogSlow = false;
  if (player.hazardDotTimer > 0) {
    player.hazardDotTimer = Math.max(0, player.hazardDotTimer - dt);
  }

  // Prune expired temporary hazards (e.g. forge_brute / forge_titan lava puddles)
  for (let hi = world.hazards.length - 1; hi >= 0; hi--) {
    const hz = world.hazards[hi];
    if (hz.expiresAfterSec !== undefined) {
      hz.expiresAfterSec -= dt;
      if (hz.expiresAfterSec <= 0) {
        world.hazards.splice(hi, 1);
      }
    }
  }

  let onSafeGround = true;
  const ctx: HazardStepContext = {
    world,
    room,
    dt,
    result,
    markUnsafeGround: () => {
      onSafeGround = false;
    },
  };

  for (const h of world.hazards) {
    hazardHandlers.get(h.kind)?.step(h, ctx);
  }

  if (onSafeGround && player.state !== 'dash') {
    player.lastSafeX = player.x;
    player.lastSafeZ = player.z;
  }
}
