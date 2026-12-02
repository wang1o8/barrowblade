import type { RoomTemplate } from '../../data/rooms';
import type { SimStepResult, SimulationWorld } from '../types';
import { applyDamageToPlayer } from './damage';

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
  for (const h of world.hazards) {
    if (h.kind === 'thorn_vines' || h.kind === 'spike_floor' || h.kind === 'geyser') {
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
    } else if (h.kind === 'collapsing_tile' || h.kind === 'crumbling_bridge') {
      if (h.phase === 'telegraph') {
        h.timer -= dt;
        if (h.timer <= 0) {
          h.phase = 'active';
          h.timer = h.kind === 'crumbling_bridge' ? 5.0 : 4.5;
        }
      } else if (h.phase === 'active') {
        h.timer -= dt;
        if (h.timer <= 0) {
          h.phase = 'dormant';
          h.timer = 0;
        }
      }
    } else if (h.kind === 'rolling_boulder') {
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
    }

    const dx = player.x - h.x;
    const dz = player.z - h.z;
    const dist = Math.hypot(dx, dz);

    if (
      h.kind === 'pit' ||
      (h.kind === 'collapsing_tile' && h.phase === 'active') ||
      (h.kind === 'crumbling_bridge' && h.phase === 'active')
    ) {
      if (dist < h.radius + 0.15) onSafeGround = false;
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
    } else if ((h.kind === 'collapsing_tile' || h.kind === 'crumbling_bridge') && h.phase === 'dormant') {
      if (dist < h.radius * 0.78 && player.state !== 'dash') {
        h.phase = 'telegraph';
        h.timer = h.kind === 'crumbling_bridge' ? 1.0 : 0.75;
      }
    } else if (h.kind === 'lava_pool') {
      if (dist < h.radius + 0.15) onSafeGround = false;
      // Dash over lava counts only at landing point (player.state !== 'dash')
      if (dist < h.radius + player.radius * 0.35 && player.state !== 'dash' && player.hazardDotTimer <= 0) {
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
    } else if (h.kind === 'rolling_boulder' && h.phase === 'active') {
      if (dist < h.radius + player.radius * 0.6 && player.iFrameTimer <= 0 && player.dashIFrameRemaining <= 0) {
        applyDamageToPlayer(world, 1, room, result);
        player.iFrameTimer = 0.55;
        player.hitFlashTimer = 0.15;
        const mag = Math.max(0.001, dist);
        const kx = dx / mag;
        const kz = dz / mag;
        player.vx = kx * 9.5;
        player.vz = kz * 9.5;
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
    } else if (h.kind === 'bog_water') {
      if (dist < h.radius + player.radius * 0.5) {
        player.inBogSlow = true;
      }
    } else if (h.kind === 'poison_spore') {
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
    } else if (h.kind === 'thorn_vines' || h.kind === 'spike_floor' || h.kind === 'geyser') {
      if (dist < h.radius + 0.15) onSafeGround = false;
      if (
        h.phase === 'active' &&
        dist < h.radius + player.radius * 0.65 &&
        player.iFrameTimer <= 0 &&
        player.dashIFrameRemaining <= 0
      ) {
        applyDamageToPlayer(world, 1, room, result);
        player.iFrameTimer = 0.55;
        player.hitFlashTimer = 0.15;
        const mag = Math.max(0.001, dist);
        const kx = dx / mag;
        const kz = dz / mag;
        player.vx = kx * 9.0;
        player.vz = kz * 9.0;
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
    }
  }
  if (onSafeGround && player.state !== 'dash') {
    player.lastSafeX = player.x;
    player.lastSafeZ = player.z;
  }
}
