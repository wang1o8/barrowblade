import { clamp, damp } from '../../core/math';
import type { RoomTemplate } from '../../data/rooms';
import { updateKnockbackTrackers, type PickupKind } from '../../game/encounter';
import type { SimStepResult, SimulationWorld } from '../types';
import { queueEnemyWave } from './enemy';
import { getWavesForRoom } from './roomBounds';

export function stepRoomWavesAndDrops(
  world: SimulationWorld,
  room: RoomTemplate,
  rng: () => number,
  result: SimStepResult
): void {
  if (world.encounter.status === 'locked' && !room.isBossArena && !world.boss) {
    const aliveCount = world.enemies.filter((e) => e.aiState !== 'dead').length;
    if (aliveCount === 0 && world.pendingSpawns.length === 0) {
      if (
        !world.encounter.isDebugSpawned &&
        room.isCombatRoom &&
        world.encounter.currentWaveIndex + 1 < world.encounter.totalWaves
      ) {
        world.encounter.currentWaveIndex++;
        const waves = getWavesForRoom(room);
        const nextWave = waves[world.encounter.currentWaveIndex % waves.length] ?? [];
        const poofs = queueEnemyWave(world, room, nextWave, rng);
        result.spawnPoofStarted.push(...poofs);
        result.waveStarted = {
          waveNumber: world.encounter.currentWaveIndex + 1,
          totalWaves: world.encounter.totalWaves,
        };
      } else {
        world.encounter.status = 'cleared';
        world.encounter.locked = false;
        world.encounter.clearBannerTimer = 3.2;
        result.roomCleared = true;
        result.gateStateChanged = { locked: false };

        // Spawn reward drops with bouncy pop velocities
        const dropSpecs: { kind: PickupKind; angle: number }[] = [
          { kind: 'coin', angle: 0.4 },
          { kind: 'coin', angle: 2.1 },
          { kind: 'coin', angle: 4.1 },
          { kind: 'energy_orb', angle: 1.2 },
          { kind: 'heal_orb', angle: 3.1 },
        ];
        if (room.roomType === 'elite') {
          dropSpecs.push(
            { kind: 'coin', angle: 0.9 },
            { kind: 'coin', angle: 2.8 },
            { kind: 'energy_orb', angle: 4.9 },
            { kind: 'heal_orb', angle: 5.5 }
          );
        }
        for (const ds of dropSpecs) {
          world.pickups.push({
            id: `drop_${world.nextPickupId++}`,
            kind: ds.kind,
            x: clamp(Math.cos(ds.angle) * 1.4, -room.halfWidth + 1, room.halfWidth - 1),
            z: clamp(Math.sin(ds.angle) * 1.4, -room.halfDepth + 1, room.halfDepth - 1),
            vx: Math.cos(ds.angle) * 4.5,
            vz: Math.sin(ds.angle) * 4.5,
            ageSec: 0,
            magnetized: false,
          });
        }
      }
    }
  }
}

export function stepMagnetPickups(
  world: SimulationWorld,
  room: RoomTemplate,
  dt: number,
  result: SimStepResult
): void {
  const player = world.player;

  for (let i = world.pickups.length - 1; i >= 0; i--) {
    const pk = world.pickups[i];
    pk.ageSec += dt;
    const dx = player.x - pk.x;
    const dz = player.z - pk.z;
    const dist = Math.hypot(dx, dz);

    if (pk.ageSec >= 0.22 && dist <= 4.8) {
      pk.magnetized = true;
    }

    if (pk.magnetized && dist > 0.001) {
      const pullSpeed = 12.0;
      pk.vx = damp(pk.vx, (dx / dist) * pullSpeed, 14, dt);
      pk.vz = damp(pk.vz, (dz / dist) * pullSpeed, 14, dt);
    } else {
      pk.vx = damp(pk.vx, 0, 8, dt);
      pk.vz = damp(pk.vz, 0, 8, dt);
    }

    pk.x += pk.vx * dt;
    pk.z += pk.vz * dt;
    pk.x = clamp(pk.x, -room.halfWidth + 0.6, room.halfWidth - 0.6);
    pk.z = clamp(pk.z, -room.halfDepth + 0.6, room.halfDepth - 0.6);

    if (pk.ageSec >= 0.18 && dist <= player.radius + 0.45) {
      if (pk.kind === 'coin') {
        player.coins += 5;
      } else if (pk.kind === 'energy_orb') {
        player.energy = Math.min(player.maxEnergy, player.energy + 25);
      } else if (pk.kind === 'heal_orb') {
        if (player.hp < player.maxHp) {
          player.hp = Math.min(player.maxHp, player.hp + 1);
        } else {
          player.armor = Math.min(player.maxArmor, player.armor + 1);
        }
      }
      result.pickupsCollected.push({ kind: pk.kind, x: pk.x, z: pk.z });
      world.pickups.splice(i, 1);
    }
  }
}

export function stepKnockbackAndDps(world: SimulationWorld, dt: number): void {
  // --- SETTLED KNOCKBACK DISTANCE TRACKERS (Fix A) ---
  updateKnockbackTrackers(
    world.knockbackTrackers,
    world.hitLog,
    (kind, id) => {
      if (kind === 'dummy') return world.dummies.find((d) => d.id === id);
      return world.enemies.find((e) => e.id === id);
    },
    dt
  );

  // Rolling 4-second global + per-weapon DPS calculation
  const windowSec = 4.0;
  let windowSum = 0;
  let keepIdx = 0;
  for (let i = 0; i < world.dpsSamples.length; i++) {
    const s = world.dpsSamples[i];
    if (world.simTimeSec - s.timeSec <= windowSec) {
      windowSum += s.amount;
      world.dpsSamples[keepIdx++] = s;
    }
  }
  world.dpsSamples.length = keepIdx;
  world.currentDps = Number((windowSum / windowSec).toFixed(1));
  if (world.currentDps > world.peakDps) {
    world.peakDps = world.currentDps;
  }

  for (const bucket of Object.values(world.weaponDps)) {
    let wSum = 0;
    let wKeep = 0;
    for (let i = 0; i < bucket.samples.length; i++) {
      const s = bucket.samples[i];
      if (world.simTimeSec - s.timeSec <= windowSec) {
        wSum += s.amount;
        bucket.samples[wKeep++] = s;
      }
    }
    bucket.samples.length = wKeep;
    bucket.dps = Number((wSum / windowSec).toFixed(1));
  }
}
