import { clamp, damp } from '../core/math';
import { DEFAULT_CHARACTER_ID } from '../data/characters';
import { TRAINING_DUMMIES, type DummyDefinition } from '../data/dummies';
import type { RoomTemplate } from '../data/rooms';
import { DEFAULT_COMBAT_TUNERS, type CombatFeelTuners } from '../systems/combat/feel';
import {
  MAX_ATTACK_TOKENS,
  SPAWN_POOF_DELAY_SEC,
  createDefaultEncounterState,
  updateKnockbackTrackers,
  type PickupKind,
} from './encounter';
import {
  COMBO_CHAIN_WINDOW_SEC,
  DASH_INPUT_BUFFER_SEC,
  DUMMY_KO_RESPAWN_SEC,
  INPUT_BUFFER_SEC,
  MAX_BOSS_DAMAGE_MULT,
  SWAP_ANIM_DURATION_SEC,
} from '../sim/constants';
import type {
  SimInputFrame,
  SimStepResult,
  SimulationWorld,
  SwitchRoomOptions,
} from '../sim/types';
import {
  buildDestructiblesFromRoom,
  buildHazardsFromRoom,
  getBossIdForRoom,
  getWavesForRoom,
} from '../sim/systems/roomBounds';
import { stepDestructibles } from '../sim/systems/destructibles';
import { createDummySimState, stepDummies } from '../sim/systems/dummy';
import {
  queueEnemyWave,
  spawnDebugWave,
  stepEnemies,
  stepPendingSpawns,
} from '../sim/systems/enemy';
import {
  createBossSimState,
  forceBossPhase,
  killBossDebug,
  resolveBossDamageMultipliers,
  spawnBossInWorld,
  stepBoss,
  triggerBossBreak,
} from '../sim/systems/boss';
import { stepProjectiles } from '../sim/systems/projectiles';
import { stepHazards } from '../sim/systems/hazards';
import {
  createPlayerSimState,
  stepPlayer,
  stepPlayerMeleeStrike,
  swapPlayerCharacter,
} from '../sim/systems/player';

export {
  COMBO_CHAIN_WINDOW_SEC,
  DASH_INPUT_BUFFER_SEC,
  DUMMY_KO_RESPAWN_SEC,
  INPUT_BUFFER_SEC,
  MAX_BOSS_DAMAGE_MULT,
  SWAP_ANIM_DURATION_SEC,
};
export * from '../sim/types/player';
export * from '../sim/types/boss';
export * from '../sim/types/dummy';
export * from '../sim/types/hazard';
export * from '../sim/types/events';
export * from '../sim/types/world';
export { applyDamageToPlayer } from '../sim/systems/damage';
export {
  getActiveWeaponId,
  resolveWeaponCompare,
  tryPickupWeapon,
  trySwapWeaponSlot,
} from '../sim/systems/weapons';
export { createDummySimState } from '../sim/systems/dummy';
export { queueEnemyWave, spawnDebugWave } from '../sim/systems/enemy';
export {
  createBossSimState,
  forceBossPhase,
  killBossDebug,
  resolveBossDamageMultipliers,
  spawnBossInWorld,
  triggerBossBreak,
} from '../sim/systems/boss';
export { createPlayerSimState, swapPlayerCharacter } from '../sim/systems/player';

export function createSimulationWorld(
  room: RoomTemplate,
  characterId: string = DEFAULT_CHARACTER_ID,
  dummyDefs: readonly DummyDefinition[] = TRAINING_DUMMIES,
  rng: () => number = Math.random
): SimulationWorld {
  const world: SimulationWorld = {
    simTimeSec: 0,
    roomId: room.id,
    player: createPlayerSimState(room, characterId),
    dummies: room.hasDummies ? dummyDefs.map(createDummySimState) : [],
    enemies: [],
    boss: room.isBossArena ? createBossSimState(getBossIdForRoom(room)) : null,
    nextEnemyId: 1,
    pendingSpawns: [],
    pickups: [],
    nextPickupId: 1,
    encounter: createDefaultEncounterState(room),
    attackTokens: new Set<string>(),
    maxAttackTokens: MAX_ATTACK_TOKENS,
    knockbackTrackers: [],
    weaponPickups: (room.weaponPickups ?? []).map((p) => ({ ...p })),
    destructibles: buildDestructiblesFromRoom(room),
    hazards: buildHazardsFromRoom(room),
    projectiles: [],
    nextProjectileId: 1,
    nextAttackInstanceId: 1,
    hitLog: [],
    nextHitId: 1,
    eventLog: [],
    nextEventId: 1,
    dpsSamples: [],
    weaponDps: {},
    currentDps: 0,
    peakDps: 0,
    lastHitDamage: 0,
    totalDamageDealt: 0,
    runKills: 0,
    runDamageTaken: 0,
    runParries: 0,
  };

  const waves = getWavesForRoom(room);
  if (room.isBossArena && world.boss) {
    world.encounter.status = 'locked';
    world.encounter.locked = true;
  } else if (room.isCombatRoom && world.encounter.totalWaves > 0 && waves.length > 0) {
    queueEnemyWave(world, room, waves[0], rng);
  }
  return world;
}

/**
 * Transitions into a room while preserving session simTimeSec, combat logs, hero & weapon slots.
 */
export function switchWorldRoom(
  world: SimulationWorld,
  room: RoomTemplate,
  dummyDefs: readonly DummyDefinition[] = TRAINING_DUMMIES,
  rng: () => number = Math.random,
  options: SwitchRoomOptions = {}
): void {
  const p = world.player;
  const spawn = options.spawnOverride ?? room.playerSpawn;
  world.roomId = room.id;
  p.x = spawn.x;
  p.z = spawn.z;
  p.prevX = spawn.x;
  p.prevZ = spawn.z;
  p.vx = 0;
  p.vz = 0;
  p.facingAngle = spawn.facingAngle;
  if (!options.preserveVitals) {
    p.hp = p.maxHp;
    p.armor = p.maxArmor;
    p.energy = p.maxEnergy;
  }
  p.dashTimer = 0;
  p.dashIFrameRemaining = 0;
  p.attackPhase = 'none';
  p.phaseTimer = 0;
  p.comboStep = 0;
  p.pendingWeaponPickup = null;
  p.lastSafeX = spawn.x;
  p.lastSafeZ = spawn.z;
  p.hazardDotTimer = 0;
  p.inBogSlow = false;

  world.dummies = room.hasDummies ? dummyDefs.map(createDummySimState) : [];
  world.enemies = [];
  world.boss =
    room.isBossArena && !options.alreadyCleared ? createBossSimState(getBossIdForRoom(room)) : null;
  world.pendingSpawns = [];
  world.pickups = [];
  world.projectiles = [];
  world.attackTokens.clear();
  world.knockbackTrackers = [];
  world.weaponPickups = (room.weaponPickups ?? []).map((pk) => ({ ...pk }));
  world.destructibles = buildDestructiblesFromRoom(room, options.brokenObstacleIds);
  world.hazards = buildHazardsFromRoom(room);
  world.encounter = createDefaultEncounterState(room);

  const waves = getWavesForRoom(room);
  if (options.alreadyCleared) {
    world.encounter.status = 'cleared';
    world.encounter.locked = false;
  } else if (room.isBossArena && world.boss) {
    world.encounter.status = 'locked';
    world.encounter.locked = true;
  } else if (room.isCombatRoom && world.encounter.totalWaves > 0 && waves.length > 0) {
    queueEnemyWave(
      world,
      room,
      waves[0],
      rng,
      options.spawnDelaySec ?? SPAWN_POOF_DELAY_SEC
    );
  }
}

export function stepWorldSimulation(
  world: SimulationWorld,
  input: SimInputFrame,
  room: RoomTemplate,
  dt: number,
  tuners: CombatFeelTuners = DEFAULT_COMBAT_TUNERS,
  rng: () => number = Math.random
): SimStepResult {
  world.simTimeSec += dt;
  const player = world.player;

  const result: SimStepResult = {
    swingStarted: null,
    strikeHitWindowOpened: null,
    dashStarted: null,
    afterimageSpawned: null,
    steppedFoot: false,
    hitsDealt: [],
    defenseEvent: null,
    telegraphStarted: null,
    dummyRespawned: null,
    weaponSwapped: null,
    weaponPickedUp: null,
    skillTriggered: null,
    projectileSpawned: null,
    enemySpawned: [],
    spawnPoofStarted: [],
    shieldBlockedHits: [],
    explosionsDetonated: [],
    pickupsCollected: [],
    waveStarted: null,
    roomCleared: false,
    gateStateChanged: null,
    hazardHits: [],
    destructibleHits: [],
    bossPhaseChanged: null,
    bossBreakTriggered: false,
    bossDeathStarted: false,
    bossDefeated: false,
    armorBroke: false,
    playerDied: false,
  };

  const playerFrozen = stepPlayer(world, input, room, dt, tuners, rng, result);

  // --- PLAYER ACTIVE MELEE / AOE STRIKE HIT DETECTION ---
  stepPlayerMeleeStrike(world, tuners, rng, result, playerFrozen);

  // --- PROJECTILES SIMULATION (PLAYER & ENEMY WITH PARRY REFLECTION) ---
  stepProjectiles(world, room, dt, tuners, rng, result);

  // --- DUMMIES SIMULATION ---
  stepDummies(world, room, dt, tuners, result);

  // --- PENDING ENEMY SPAWNS (POOF TELEGRAPHS) ---
  stepPendingSpawns(world, room, dt, result);

  // --- DATA-DRIVEN ENEMIES SIMULATION & AI ---
  stepEnemies(world, room, dt, tuners, rng, result);

  // --- BOSS SIMULATION & 5-BEAT ATTACK MACHINE ---
  stepBoss(world, room, dt, tuners, rng, result);

  // --- HAZARDS & DESTRUCTIBLES UPDATE ---
  stepDestructibles(world, room, dt, result);
  stepHazards(world, room, dt, result);

  // --- ROOM WAVE PROGRESSION & CLEAR / DROPS ---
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

  // --- MAGNET PICKUPS SIMULATION ---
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

  return result;
}
