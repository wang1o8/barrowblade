import type { RoomTemplate } from '../data/rooms';
import { DEFAULT_COMBAT_TUNERS, type CombatFeelTuners } from '../systems/combat/feel';
import { stepBoss } from './systems/boss';
import { stepDestructibles } from './systems/destructibles';
import { stepDummies } from './systems/dummy';
import {
  stepKnockbackAndDps,
  stepMagnetPickups,
  stepRoomWavesAndDrops,
} from './systems/encounterFlow';
import { stepEnemies, stepPendingSpawns } from './systems/enemy';
import { stepHazards } from './systems/hazards';
import { stepPlayer, stepPlayerMeleeStrike } from './systems/player';
import { stepProjectiles } from './systems/projectiles';
import type { SimInputFrame, SimStepResult, SimulationWorld } from './types';

export function stepWorldSimulation(
  world: SimulationWorld,
  input: SimInputFrame,
  room: RoomTemplate,
  dt: number,
  tuners: CombatFeelTuners = DEFAULT_COMBAT_TUNERS,
  rng: () => number = Math.random
): SimStepResult {
  world.simTimeSec += dt;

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
  stepPlayerMeleeStrike(world, tuners, rng, result, playerFrozen);
  stepProjectiles(world, room, dt, tuners, rng, result);
  stepDummies(world, room, dt, tuners, result);
  stepPendingSpawns(world, room, dt, result);
  stepEnemies(world, room, dt, tuners, rng, result);
  stepBoss(world, room, dt, tuners, rng, result);
  stepDestructibles(world, room, dt, result);
  stepHazards(world, room, dt, result);
  stepRoomWavesAndDrops(world, room, rng, result);
  stepMagnetPickups(world, room, dt, result);
  stepKnockbackAndDps(world, dt);

  return result;
}
