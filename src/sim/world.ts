import '../content';
import { listDummies } from '../content/registry';
import { DEFAULT_CHARACTER_ID } from '../data/characters';
import type { DummyDefinition } from '../data/dummies';
import type { RoomTemplate } from '../data/rooms';
import {
  MAX_ATTACK_TOKENS,
  SPAWN_POOF_DELAY_SEC,
  createDefaultEncounterState,
} from '../game/encounter';
import { createBossSimState } from './systems/boss';
import { createDummySimState } from './systems/dummy';
import { queueEnemyWave } from './systems/enemy';
import { createPlayerSimState } from './systems/player';
import {
  buildDestructiblesFromRoom,
  buildHazardsFromRoom,
  getBossIdForRoom,
  getWavesForRoom,
} from './systems/roomBounds';
import type { SimulationWorld, SwitchRoomOptions } from './types';

export function createSimulationWorld(
  room: RoomTemplate,
  characterId: string = DEFAULT_CHARACTER_ID,
  dummyDefs: readonly DummyDefinition[] = listDummies(),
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
  dummyDefs: readonly DummyDefinition[] = listDummies(),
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
