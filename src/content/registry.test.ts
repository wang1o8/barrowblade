import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import './index';
import {
  biomeRegistry,
  bossRegistry,
  characterRegistry,
  createContentRegistry,
  dummyRegistry,
  enemyRegistry,
  getBiome,
  getBoss,
  getEnemy,
  getHazard,
  getLevelSpecs,
  getRoom,
  hazardRegistry,
  listBiomes,
  listBosses,
  listEnemies,
  listHazards,
  listRooms,
  roomRegistry,
  weaponRegistry,
} from './registry';
import { BIOMES, BIOME_ORDER, BIOME_PACKS } from '../data/biomes';
import { BOSSES } from '../data/bosses';
import { CHARACTERS, CHARACTER_ORDER } from '../data/characters';
import { TRAINING_DUMMIES } from '../data/dummies';
import {
  COMBAT_ARENA_WAVES,
  CRYPT_COMBAT_WAVES,
  ENEMIES,
  SPAWNABLE_ARCHETYPE_IDS,
  VOLCANO_COMBAT_WAVES,
} from '../data/enemies';
import { LEVEL_ORDER, getLevelSpec } from '../data/levels';
import { PHASE1_TEST_ROOM, ROOM_REGISTRY, type RoomTemplate } from '../data/rooms';
import { RACK_WEAPON_IDS, WEAPONS } from '../data/weapons';
import { FIXED_DT } from '../core/time';
import { DEFAULT_COMBAT_TUNERS } from '../systems/combat/feel';
import { createSimulationWorld, stepWorldSimulation } from '../game/simulation';
import {
  getHazardHandler,
  listHazardHandlers,
  registerHazardHandler,
  stepHazards,
} from '../sim/systems/hazards';
import { generateDungeonGraph, validateSafePathBetweenDoors } from '../systems/dungeon';

function sha256Json(value: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

test('ContentRegistry: all registered IDs across every registry are unique and non-empty', () => {
  const registries = [
    { name: 'biome', reg: biomeRegistry },
    { name: 'boss', reg: bossRegistry },
    { name: 'enemy', reg: enemyRegistry },
    { name: 'weapon', reg: weaponRegistry },
    { name: 'character', reg: characterRegistry },
    { name: 'hazard', reg: hazardRegistry },
    { name: 'room', reg: roomRegistry },
    { name: 'dummy', reg: dummyRegistry },
  ];

  for (const { name, reg } of registries) {
    const ids = reg.ids();
    assert.ok(ids.length > 0, `${name} registry must not be empty`);
    assert.equal(
      new Set(ids).size,
      ids.length,
      `${name} registry contains duplicate IDs`
    );
    for (const id of ids) {
      assert.ok(id.trim().length > 0, `${name} registry contains blank ID`);
      assert.equal(reg.require(id).id, id);
    }
  }

  const handlerKinds = listHazardHandlers().map((h) => h.kind);
  assert.equal(new Set(handlerKinds).size, handlerKinds.length);
  assert.ok(handlerKinds.length >= 10);

  // Generic helper enforces uniqueness and rejects blank IDs
  const scratch = createContentRegistry<{ id: string; v: number }>('scratch');
  scratch.register({ id: 'a', v: 1 });
  assert.throws(() => scratch.register({ id: 'a', v: 2 }), /Duplicate scratch id/);
  assert.throws(() => scratch.register({ id: '  ', v: 3 }), /non-empty string id/);
});

test('ContentRegistry: every biome bossId, enemies, hazards, and rooms resolve', () => {
  const biomes = listBiomes();
  assert.equal(biomes.length, 6);

  for (const biome of biomes) {
    assert.ok(biome.bossId, `${biome.id} must declare bossId`);

    if (biome.status === 'stub') {
      assert.ok(biome.palette);
      continue;
    }

    if (biome.status === 'active') {
      const boss = getBoss(biome.bossId);
      assert.ok(boss, `${biome.id} bossId '${biome.bossId}' must resolve`);
      assert.equal(boss.biomeId, biome.id);
    }

    assert.ok(biome.enemyPool.length >= 3, `${biome.id} enemyPool must have >= 3 enemies`);
    for (const eid of biome.enemyPool) {
      assert.ok(getEnemy(eid), `${biome.id} enemy '${eid}' must resolve`);
    }
    for (const eid of biome.elitePool) {
      assert.ok(getEnemy(eid), `${biome.id} elite '${eid}' must resolve`);
    }
    for (const wave of biome.combatWaves ?? []) {
      for (const entry of wave) {
        assert.ok(
          getEnemy(entry.archetypeId),
          `${biome.id} wave enemy '${entry.archetypeId}' must resolve`
        );
      }
    }

    assert.ok(biome.hazards.length >= 1, `${biome.id} must declare hazards`);
    for (const hid of biome.hazards) {
      const hDef = getHazard(hid);
      assert.ok(hDef, `${biome.id} hazard '${hid}' must resolve`);
      if (!hDef.isObstacleSpawner) {
        assert.ok(
          getHazardHandler(hid),
          `${biome.id} hazard '${hid}' must have a registered sim hazard handler`
        );
      }
    }

    assert.ok(biome.rooms.length >= 1, `${biome.id} must declare room templates`);
    for (const rid of biome.rooms) {
      assert.ok(getRoom(rid), `${biome.id} room '${rid}' must resolve`);
    }
  }

  // Cross-check boss summons & phase hazards
  for (const boss of listBosses()) {
    for (const atk of Object.values(boss.attacks)) {
      if (atk.summonArchetypeId) {
        assert.ok(getEnemy(atk.summonArchetypeId), `${boss.id}.${atk.id} summon must resolve`);
      }
    }
    for (const phase of boss.phases) {
      for (const hz of phase.hazards) {
        assert.ok(getHazard(hz.kind), `${boss.id} phase ${phase.phaseNumber} hazard '${hz.kind}' must resolve`);
        assert.ok(getHazardHandler(hz.kind), `${boss.id} hazard '${hz.kind}' handler must resolve`);
      }
    }
  }

  // Cross-check enemy summons & variant parents
  for (const enemy of listEnemies()) {
    if (enemy.summonArchetypeId) {
      assert.ok(getEnemy(enemy.summonArchetypeId), `${enemy.id} summon must resolve`);
    }
    if (enemy.variantOf) {
      assert.ok(getEnemy(enemy.variantOf), `${enemy.id} variantOf must resolve`);
    }
  }

  // Cross-check room template hazards
  for (const room of listRooms()) {
    for (const hz of room.hazards ?? []) {
      assert.ok(getHazard(hz.kind), `${room.id} hazard '${hz.kind}' must resolve`);
    }
  }
});

test('ContentRegistry: derived data views preserve exact baseline snapshot-equality', () => {
  // Exact structural checks for levels
  assert.deepEqual(LEVEL_ORDER, [
    {
      levelNumber: 1,
      biomeId: 'mossy_forest',
      bossId: 'bramble_warden',
      scaling: { hpMult: 1.0, damageMult: 1.0, eliteChanceBonus: 0, avgWaveBonus: 0 },
    },
    {
      levelNumber: 2,
      biomeId: 'crypt_catacombs',
      bossId: 'ossuary_king',
      scaling: { hpMult: 1.35, damageMult: 1.2, eliteChanceBonus: 0.15, avgWaveBonus: 0.5 },
    },
    {
      levelNumber: 3,
      biomeId: 'volcano_forge',
      bossId: 'forge_titan',
      scaling: { hpMult: 1.75, damageMult: 1.4, eliteChanceBonus: 0.3, avgWaveBonus: 1.0 },
    },
  ]);
  assert.deepEqual(getLevelSpecs(), LEVEL_ORDER);
  assert.equal(getLevelSpec(0).biomeId, 'mossy_forest');
  assert.equal(getLevelSpec(1).biomeId, 'crypt_catacombs');
  assert.equal(getLevelSpec(2).biomeId, 'volcano_forge');

  // Exact cryptographic snapshot-equality against pre-registry baseline (ee3d28c)
  assert.equal(
    sha256Json(BIOMES),
    '73e255068b00f0beff3a4bc67d3675f4157efb62c793bd25f8944682b35f4605'
  );
  assert.equal(
    sha256Json(BIOME_ORDER),
    '637a7d6549246537560e291bd90c9c544fd8adf8ac8ef43c145520762b910b92'
  );
  assert.equal(
    sha256Json(BIOME_PACKS),
    '2aabff221141ae648d97b6beb97af57dfcc2386fce2528f5dae10fb98f73a8f3'
  );
  assert.equal(
    sha256Json(LEVEL_ORDER),
    '3ab609417c8931c887613f454ee989d9f0254f767451d78d0371e795f009b4b9'
  );
  assert.equal(
    sha256Json(BOSSES),
    'f6ed5a6af2a73b8d2cecc6c7011551c94b509c55f2efde00b8137a97c3e84a27'
  );
  assert.equal(
    sha256Json(ENEMIES),
    'b5869febba0065bb059a516ced7daa7425a428ed5442354ae4fe04b99b86d6e6'
  );
  assert.equal(
    sha256Json(SPAWNABLE_ARCHETYPE_IDS),
    '2842c22f4d2b8263cf9268a984d517c90f6b56042fe1d4ef80b7b630bbee7391'
  );
  assert.equal(
    sha256Json(COMBAT_ARENA_WAVES),
    '6f8321442e9b5efd240aa09f68aa284d97a0c7d8696f0daed30d93108f8374ae'
  );
  assert.equal(
    sha256Json(CRYPT_COMBAT_WAVES),
    'd17f5b4751651f004ecb3311783cc56631058e784ced1880f05fc97af77b19f2'
  );
  assert.equal(
    sha256Json(VOLCANO_COMBAT_WAVES),
    'a834780f302e87757475eb49b3d9d111948f906a4c1a1d8f12b1922b5ceea4b4'
  );
  assert.equal(
    sha256Json(WEAPONS),
    '087a62d9d1f4e3302cf538def9d069e771c48bf39f9c1457ddeacc9d6665e78f'
  );
  assert.equal(
    sha256Json(RACK_WEAPON_IDS),
    '997efca2eead37591bbf0e55d6aefd54327a3849a0c47739e3cea49f08c841c3'
  );
  assert.equal(
    sha256Json(CHARACTERS),
    'e18b37c4b9005a46f2796543c942e84cddfc8f8beb6ac1e68da269d35ca86aa4'
  );
  assert.equal(
    sha256Json(CHARACTER_ORDER),
    '2a7fa78d8ab4cdf4b35c12fdc6ff6dba98e09a9a729a0172bd28652f813b8bdc'
  );
  assert.equal(
    sha256Json(TRAINING_DUMMIES),
    '746633113b1f26bf6c1e6bea4524b5bb1bd0d1ab08582fb7d4f89a8ecb617dd9'
  );
  assert.equal(Object.keys(ROOM_REGISTRY).length, 17);
  assert.equal(listHazards().length, 14);
});

test('ContentRegistry: dungeon generation and hazard registry dispatch preserve behavior and pluggability', () => {
  const cryptGraph = generateDungeonGraph(0x7a22, 'crypt_catacombs', 2);
  const hasCryptObs = cryptGraph.roomOrder.some((id) =>
    cryptGraph.rooms[id].template.obstacles.some((o) => o.kind === 'candelabra' || o.kind === 'grave_mound')
  );
  assert.equal(hasCryptObs, true);

  const volcGraph = generateDungeonGraph(0x7b33, 'volcano_forge', 2);
  const hasVolcObs = volcGraph.roomOrder.some((id) =>
    volcGraph.rooms[id].template.obstacles.some((o) => o.kind === 'basalt_column' || o.kind === 'hanging_chain')
  );
  assert.equal(hasVolcObs, true);

  // Verify validateSafePathBetweenDoors checks hazard registry flags
  const lavaBlockedRoom: RoomTemplate = {
    ...PHASE1_TEST_ROOM,
    doorways: [
      { side: 'north', width: 4 },
      { side: 'south', width: 4 },
    ],
    hazards: [{ id: 'big_lava', kind: 'lava_pool', x: 0, z: 0, radius: 30 }],
  };
  assert.equal(validateSafePathBetweenDoors(lavaBlockedRoom), false);

  // Verify custom hazard handler plugs into stepHazards without modifying stepHazards body
  let customStepped = false;
  registerHazardHandler({
    kind: 'test_frost_patch',
    step: () => {
      customStepped = true;
    },
  });
  const world = createSimulationWorld(PHASE1_TEST_ROOM, undefined, undefined, () => 0.99);
  world.hazards.push({
    id: 'test_hz',
    kind: 'test_frost_patch' as RoomTemplate['hazards'] extends (infer H)[] | undefined ? H extends { kind: infer K } ? K : never : never,
    x: 0,
    z: 0,
    radius: 1,
    phase: 'active',
    timer: 0,
  });
  const stepRes = stepWorldSimulation(
    world,
    {
      moveX: 0,
      moveZ: 0,
      aimAngle: -Math.PI / 2,
      attackJustPressed: false,
      attackHeld: false,
      guardJustPressed: false,
      guardHeld: false,
      dashJustPressed: false,
    },
    PHASE1_TEST_ROOM,
    FIXED_DT,
    DEFAULT_COMBAT_TUNERS,
    () => 0.99
  );
  assert.equal(customStepped, true);
  assert.ok(stepRes);
  void stepHazards;
});
