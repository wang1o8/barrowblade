import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  EVENT_TO_VFX,
  MAX_HOLD_MS,
  MIN_HOLD_MS,
  VFX_BEAT_ORDER,
  VFX_EFFECTS,
} from '../data/vfx';
import { VFX_BLOOM_LAYER } from '../systems/render/rendererSetup';
import { VfxBudgetManager } from '../systems/vfx/budget';
import { ParticlePool } from '../systems/vfx/particlePool';
import { RESERVED_TELEGRAPH_COLOR, TelegraphPass } from '../systems/vfx/telegraphPass';
import { VfxManager, computeGuardBlockTransform } from '../systems/vfx/vfxManager';
import {
  FIXED_DT,
  advanceTime,
  createTimeState,
  getEffectiveTimeScale,
  triggerSlowMo,
} from '../core/time';
import { BOSSES } from '../data/bosses';
import {
  BIOMES,
  BIOME_ORDER,
  BIOME_PACKS,
  contrastRatio,
  hueDistanceDeg,
  hexToHueAndSat,
  validateBiomePack,
} from '../data/biomes';
import { LEVEL_ORDER, getLevelSpec } from '../data/levels';
import { CHARACTERS, DEFAULT_CHARACTER_ID } from '../data/characters';
import { ENEMIES } from '../data/enemies';
import {
  DUNGEON_BOSS_TEMPLATE,
  COMBAT_ARENA_ROOM,
  PHASE1_TEST_ROOM,
  VOLCANO_ISLAND_RING_TEMPLATE,
  VOLCANO_LAVA_RIVER_TEMPLATE,
  type RoomTemplate,
} from '../data/rooms';
import { TRAINING_DUMMIES } from '../data/dummies';
import { WEAPONS } from '../data/weapons';
import { computeDashPlan } from '../systems/combat/dash';
import {
  generateDungeonGraph,
  generateRunState,
  isDungeonBossGateLocked,
  markRoomVisitedAndRevealNeighbors,
  validateSafePathBetweenDoors,
} from '../systems/dungeon';
import {
  DEFAULT_COMBAT_TUNERS,
  applyHitstop,
  computeHitFeel,
  evaluateDefenseOutcome,
} from '../systems/combat/feel';
import { SAFE_SPAWN_MIN_PLAYER_DIST, createEnemyFromArchetype } from './encounter';
import {
  applyDamageToPlayer,
  createSimulationWorld,
  forceBossPhase,
  getActiveWeaponId,
  queueEnemyWave,
  resolveWeaponCompare,
  stepWorldSimulation,
  swapPlayerCharacter,
  switchWorldRoom,
  triggerBossBreak,
  tryPickupWeapon,
  trySwapWeaponSlot,
  type SimInputFrame,
} from './simulation';

function idleInput(overrides: Partial<SimInputFrame> = {}): SimInputFrame {
  return {
    moveX: 0,
    moveZ: 0,
    aimAngle: -Math.PI / 2,
    attackJustPressed: false,
    attackHeld: false,
    guardJustPressed: false,
    guardHeld: false,
    dashJustPressed: false,
    skillQJustPressed: false,
    skillEJustPressed: false,
    swapJustPressed: false,
    interactJustPressed: false,
    ...overrides,
  };
}

test('hitstop max-merge never stacks additively', () => {
  let hs = 0;
  hs = applyHitstop(hs, 0.048);
  assert.equal(hs, 0.048);
  hs = applyHitstop(hs, 0.11);
  assert.equal(hs, 0.11);
  hs = applyHitstop(hs, 0.045);
  assert.equal(hs, 0.11);
});

test('parry window boundaries: 119ms succeeds as parry, 121ms misses parry and falls back to guard', () => {
  const tuners = { ...DEFAULT_COMBAT_TUNERS, parryWindowMs: 120 };
  const world = createSimulationWorld(PHASE1_TEST_ROOM);
  const sparrer = world.dummies.find((d) => d.id === 'dummy_sparrer')!;
  assert.ok(sparrer);

  world.player.x = sparrer.x;
  world.player.z = sparrer.z + 1.4;

  const outcome119 = evaluateDefenseOutcome({
    parryWindowRemainingSec: 0.12 - 0.119,
    guardHeld: true,
    dashIFrameRemainingSec: 0,
    dashIFrameElapsedSec: 0,
    tuners,
  });
  assert.equal(outcome119, 'parry');

  const outcome121 = evaluateDefenseOutcome({
    parryWindowRemainingSec: Math.max(0, 0.12 - 0.121),
    guardHeld: true,
    dashIFrameRemainingSec: 0,
    dashIFrameElapsedSec: 0,
    tuners,
  });
  assert.equal(outcome121, 'guard');

  stepWorldSimulation(
    world,
    idleInput({ guardJustPressed: true, guardHeld: true }),
    PHASE1_TEST_ROOM,
    FIXED_DT,
    tuners
  );
  for (let i = 0; i < 6; i++) {
    stepWorldSimulation(world, idleInput({ guardHeld: true }), PHASE1_TEST_ROOM, FIXED_DT, tuners);
  }
  assert.ok(world.player.parryWindowTimer > 0, 'parry window must remain open at ~117ms');

  for (let i = 0; i < 2; i++) {
    stepWorldSimulation(world, idleInput({ guardHeld: true }), PHASE1_TEST_ROOM, FIXED_DT, tuners);
  }
  assert.equal(world.player.parryWindowTimer, 0, 'parry window must expire past 120ms');

  world.player.attackPhase = 'recovery';
  world.player.phaseTimer = 0.2;
  stepWorldSimulation(
    world,
    idleInput({ guardJustPressed: true, guardHeld: true }),
    PHASE1_TEST_ROOM,
    FIXED_DT,
    tuners
  );
  assert.equal(world.player.attackPhase, 'none');
  assert.equal(world.player.state, 'guard');
  assert.ok(world.player.parryWindowTimer > 0);
});

test('dash i-frames last 180ms and perfect-dodge dilation only triggers in first 100ms', () => {
  const tuners = {
    ...DEFAULT_COMBAT_TUNERS,
    dashIFrameMs: 180,
    perfectDodgeWindowMs: 100,
  };

  assert.equal(
    evaluateDefenseOutcome({
      parryWindowRemainingSec: 0,
      guardHeld: false,
      dashIFrameRemainingSec: 0.095,
      dashIFrameElapsedSec: 0.085,
      tuners,
    }),
    'perfect_dodge'
  );

  assert.equal(
    evaluateDefenseOutcome({
      parryWindowRemainingSec: 0,
      guardHeld: false,
      dashIFrameRemainingSec: 0.05,
      dashIFrameElapsedSec: 0.13,
      tuners,
    }),
    'dodge'
  );

  for (const charId of ['cobalt_warden', 'astral_weaver']) {
    const world = createSimulationWorld(PHASE1_TEST_ROOM, charId);
    const res = stepWorldSimulation(
      world,
      idleInput({ moveZ: -1, dashJustPressed: true }),
      PHASE1_TEST_ROOM,
      FIXED_DT,
      tuners
    );
    assert.ok(res.dashStarted);
    assert.equal(world.player.state, 'dash');
    assert.ok(Math.abs(world.player.dashIFrameRemaining - 0.18) < 0.001);
  }
});

test('slow-mo scales sim dt cleanly without breaking fixed 60Hz step or spiral of death', () => {
  const time = createTimeState();
  triggerSlowMo(time, 0.15, 0.25);
  assert.equal(getEffectiveTimeScale(time), 0.15);

  let totalSteps = 0;
  for (let i = 0; i < 30; i++) {
    const steps = advanceTime(time, 0.01667);
    assert.ok(steps <= 4);
    totalSteps += steps;
  }
  assert.ok(totalSteps >= 12 && totalSteps <= 22, `unexpected step count ${totalSteps}`);
  assert.equal(time.slowMoTimer, 0, 'slow-mo timer expires cleanly in simulation time');
  assert.equal(getEffectiveTimeScale(time), 1.0);
});

test('hit 3 (Crag Uppercut) is strictly heavier than hit 1 and hit 2', () => {
  const h1 = computeHitFeel({
    stepIndex: 0,
    baseDamage: 14,
    damageMultiplier: 1.0,
    baseKnockback: 2.2,
    targetWeightClass: 'medium',
    isCrit: false,
    isCounter: false,
    tuners: DEFAULT_COMBAT_TUNERS,
  });
  const h2 = computeHitFeel({
    stepIndex: 1,
    baseDamage: 14,
    damageMultiplier: 1.15,
    baseKnockback: 3.0,
    targetWeightClass: 'medium',
    isCrit: false,
    isCounter: false,
    tuners: DEFAULT_COMBAT_TUNERS,
  });
  const h3 = computeHitFeel({
    stepIndex: 2,
    baseDamage: 14,
    damageMultiplier: 1.65,
    baseKnockback: 8.5,
    targetWeightClass: 'medium',
    isCrit: false,
    isCounter: false,
    tuners: DEFAULT_COMBAT_TUNERS,
  });

  assert.ok(h3.hitstopMs > h2.hitstopMs && h2.hitstopMs > h1.hitstopMs);
  assert.ok(h3.shakeTrauma > h2.shakeTrauma && h2.shakeTrauma > h1.shakeTrauma);
  assert.ok(h3.knockback > h2.knockback && h2.knockback > h1.knockback);
});

test('3-hit combo against dummy logs distinct heavier hit 3 stats and tracks distance travelled within room bounds', () => {
  const world = createSimulationWorld(PHASE1_TEST_ROOM);
  const lightDummy = world.dummies.find((d) => d.id === 'dummy_light')!;
  const heavyDummy = world.dummies.find((d) => d.id === 'dummy_heavy')!;

  const testDummyTravel = (dummyId: string) => {
    const w = createSimulationWorld(PHASE1_TEST_ROOM);
    const d = w.dummies.find((x) => x.id === dummyId)!;
    w.player.x = d.x;
    w.player.z = d.z + 1.3;
    w.player.facingAngle = -Math.PI / 2;

    for (let tick = 0; tick < 150; tick++) {
      const press = tick === 0 || w.player.attackPhase === 'follow_through';
      stepWorldSimulation(
        w,
        idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: press }),
        PHASE1_TEST_ROOM,
        FIXED_DT,
        DEFAULT_COMBAT_TUNERS,
        () => 0.99
      );
    }
    return { world: w, dummy: d };
  };

  const lightRes = testDummyTravel(lightDummy.id);
  const heavyRes = testDummyTravel(heavyDummy.id);

  const hit3Light = lightRes.world.hitLog.find((e) => e.stepName === 'Crag Uppercut')!;
  const hit2Light = lightRes.world.hitLog.find((e) => e.stepName === 'Hook Cross')!;
  const hit1Light = lightRes.world.hitLog.find((e) => e.stepName === 'Quick Jab')!;
  assert.ok(hit1Light && hit2Light && hit3Light);
  assert.ok(hit3Light.hitstopMs > hit2Light.hitstopMs && hit2Light.hitstopMs > hit1Light.hitstopMs);
  assert.ok(hit3Light.knockback > hit2Light.knockback && hit2Light.knockback > hit1Light.knockback);

  const hit3Heavy = heavyRes.world.hitLog.find((e) => e.stepName === 'Crag Uppercut')!;
  assert.ok(hit3Heavy);
  assert.ok(
    hit3Light.distanceTravelled > hit3Heavy.distanceTravelled,
    `light dummy travel (${hit3Light.distanceTravelled}) must exceed heavy dummy travel (${hit3Heavy.distanceTravelled})`
  );

  // Bounds clamp check: even extreme knockback never leaves room bounds
  assert.ok(Math.abs(lightRes.dummy.x) <= PHASE1_TEST_ROOM.halfWidth);
  assert.ok(Math.abs(lightRes.dummy.z) <= PHASE1_TEST_ROOM.halfDepth);
  void world;
});

test('PARRY, PERFECT_DODGE, and GUARD_BLOCK emit into F3 eventLog', () => {
  const noCritRng = () => 0.99;
  const triggerSparrerImpact = (setupAction: (world: ReturnType<typeof createSimulationWorld>, tick: number) => SimInputFrame) => {
    const w = createSimulationWorld(PHASE1_TEST_ROOM, DEFAULT_CHARACTER_ID, TRAINING_DUMMIES, noCritRng);
    const sparrer = w.dummies.find((d) => d.id === 'dummy_sparrer')!;
    w.player.x = sparrer.x;
    w.player.z = sparrer.z + 1.4;
    sparrer.aiState = 'telegraph';
    sparrer.aiTimer = 0.04;
    for (let t = 0; t < 6; t++) {
      stepWorldSimulation(
        w,
        setupAction(w, t),
        PHASE1_TEST_ROOM,
        FIXED_DT,
        DEFAULT_COMBAT_TUNERS,
        noCritRng
      );
    }
    return w;
  };

  const parryWorld = triggerSparrerImpact((_w, t) =>
    idleInput({ guardJustPressed: t === 1, guardHeld: t >= 1 })
  );
  assert.ok(parryWorld.eventLog.some((e) => e.type === 'PARRY'));

  const dodgeWorld = triggerSparrerImpact((_w, t) =>
    idleInput({ dashJustPressed: t === 1 })
  );
  assert.ok(dodgeWorld.eventLog.some((e) => e.type === 'PERFECT_DODGE'));

  // Guard pressed >120ms earlier -> falls back to GUARD_BLOCK
  const guardWorld = createSimulationWorld(
    PHASE1_TEST_ROOM,
    DEFAULT_CHARACTER_ID,
    TRAINING_DUMMIES,
    noCritRng
  );
  const sparrer = guardWorld.dummies.find((d) => d.id === 'dummy_sparrer')!;
  guardWorld.player.x = sparrer.x;
  guardWorld.player.z = sparrer.z + 1.4;
  sparrer.aiState = 'telegraph';
  sparrer.aiTimer = 0.2;
  for (let t = 0; t < 16; t++) {
    stepWorldSimulation(
      guardWorld,
      idleInput({ guardJustPressed: t === 0, guardHeld: true }),
      PHASE1_TEST_ROOM,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      noCritRng
    );
  }
  assert.ok(guardWorld.eventLog.some((e) => e.type === 'GUARD_BLOCK'));
});

test('weapon system: 2-slot cap, Tab swap (120ms, cancels recovery, not windup), fists never dropped, compare replacement', () => {
  const world = createSimulationWorld(PHASE1_TEST_ROOM);
  assert.deepEqual(world.player.weaponSlots, [null, null]);
  assert.equal(getActiveWeaponId(world.player), 'bare_hands');

  // Fists cannot be picked up into a slot
  const fistPick = tryPickupWeapon(world, 'fake', 'bare_hands');
  assert.equal(fistPick.equipped, false);
  assert.deepEqual(world.player.weaponSlots, [null, null]);

  // Pick up 1st & 2nd weapons -> fills 2 slots
  const p1 = tryPickupWeapon(world, 'rack_sword', 'iron_sword');
  assert.equal(p1.equipped, true);
  assert.equal(p1.openedCompare, false);
  assert.equal(getActiveWeaponId(world.player), 'iron_sword');

  const p2 = tryPickupWeapon(world, 'rack_spear', 'oak_spear');
  assert.equal(p2.equipped, true);
  assert.equal(p2.openedCompare, false);
  assert.deepEqual(world.player.weaponSlots, ['iron_sword', 'oak_spear']);
  assert.equal(getActiveWeaponId(world.player), 'oak_spear');

  // Tab swap blocked during windup
  world.player.attackPhase = 'windup';
  assert.equal(trySwapWeaponSlot(world.player), false);
  assert.equal(getActiveWeaponId(world.player), 'oak_spear');

  // Tab swap cancels recovery and sets 120ms swap animation
  world.player.attackPhase = 'recovery';
  assert.equal(trySwapWeaponSlot(world.player), true);
  assert.equal(world.player.attackPhase, 'none');
  assert.ok(Math.abs(world.player.swapTimer - 0.12) < 0.001);
  assert.equal(getActiveWeaponId(world.player), 'iron_sword');

  // 3rd weapon opens compare card; cancelling keeps iron_sword; confirming replaces active slot
  const p3 = tryPickupWeapon(world, 'rack_hammer', 'crag_hammer');
  assert.equal(p3.equipped, false);
  assert.equal(p3.openedCompare, true);
  assert.ok(world.player.pendingWeaponPickup);

  resolveWeaponCompare(world, false);
  assert.equal(world.player.pendingWeaponPickup, null);
  assert.deepEqual(world.player.weaponSlots, ['iron_sword', 'oak_spear']);

  tryPickupWeapon(world, 'rack_hammer', 'crag_hammer');
  resolveWeaponCompare(world, true);
  assert.deepEqual(world.player.weaponSlots, ['crag_hammer', 'oak_spear']);
  assert.equal(getActiveWeaponId(world.player), 'crag_hammer');
  assert.ok(!world.player.weaponSlots.includes('bare_hands'));
});

test('Q and E skills enforce energy cost and cooldowns for both Bram and Lyra', () => {
  const bramWorld = createSimulationWorld(PHASE1_TEST_ROOM, 'cobalt_warden');
  bramWorld.player.armor = 1;
  stepWorldSimulation(
    bramWorld,
    idleInput({ skillQJustPressed: true }),
    PHASE1_TEST_ROOM,
    FIXED_DT
  );
  assert.ok(bramWorld.player.skillQCooldown > 4.5);
  assert.equal(bramWorld.player.energy < 100, true);

  stepWorldSimulation(
    bramWorld,
    idleInput({ skillEJustPressed: true }),
    PHASE1_TEST_ROOM,
    FIXED_DT
  );
  assert.equal(bramWorld.player.armor, 2);
  assert.ok(bramWorld.player.counterBuffTimer > 3.5);
  assert.ok(bramWorld.player.skillECooldown > 7.5);

  swapPlayerCharacter(bramWorld, 'astral_weaver');
  assert.equal(bramWorld.player.characterId, 'astral_weaver');
  assert.equal(bramWorld.player.maxEnergy, CHARACTERS.astral_weaver.stats.maxEnergy);

  const qRes = stepWorldSimulation(
    bramWorld,
    idleInput({ skillQJustPressed: true }),
    PHASE1_TEST_ROOM,
    FIXED_DT
  );
  assert.equal(qRes.skillTriggered?.skillId, 'arcane_volley');
  assert.equal(bramWorld.projectiles.length, 3);
  assert.ok(bramWorld.player.skillQCooldown > 3.5);
});

test('backstep & dash safety rules: move vs stand-still direction, wall clamp, pit avoidance, sidestep & hop fallbacks', () => {
  const bramDash = CHARACTERS.cobalt_warden.dash;

  // 1. Standing still + Space -> BACKSTEP opposite aim vector (70% dist, 30% shorter recovery)
  const backPlan = computeDashPlan({
    playerX: 0,
    playerZ: 0,
    playerRadius: 0.52,
    moveX: 0,
    moveZ: 0,
    aimAngle: -Math.PI / 2, // aiming north (0, -1)
    baseDistance: bramDash.distance,
    baseDurationSec: bramDash.durationSec,
    baseRecoverySec: bramDash.recoverySec,
    backstepOverride: bramDash.backstep,
    room: PHASE1_TEST_ROOM,
  });
  assert.equal(backPlan.mode, 'BACKSTEP');
  assert.ok(Math.abs(backPlan.dirX) < 0.001 && backPlan.dirZ > 0.99, 'must dash south away from north aim');
  assert.ok(Math.abs(backPlan.distance - bramDash.distance * 0.7) < 0.05);
  assert.ok(Math.abs(backPlan.recoverySec - bramDash.recoverySec * 0.7) < 0.01);

  // 2. Moving + Space -> MOVE follows move vector
  const movePlan = computeDashPlan({
    playerX: 0,
    playerZ: 0,
    playerRadius: 0.52,
    moveX: 1,
    moveZ: 0,
    aimAngle: -Math.PI / 2,
    baseDistance: bramDash.distance,
    baseDurationSec: bramDash.durationSec,
    baseRecoverySec: bramDash.recoverySec,
    backstepOverride: bramDash.backstep,
    room: PHASE1_TEST_ROOM,
  });
  assert.equal(movePlan.mode, 'MOVE');
  assert.ok(movePlan.dirX > 0.99 && Math.abs(movePlan.dirZ) < 0.001);

  // 3. Backstep stops safely before south wall
  const wallEdgePlan = computeDashPlan({
    playerX: 0,
    playerZ: 7.0,
    playerRadius: 0.52,
    moveX: 0,
    moveZ: 0,
    aimAngle: -Math.PI / 2,
    baseDistance: bramDash.distance,
    baseDurationSec: bramDash.durationSec,
    baseRecoverySec: bramDash.recoverySec,
    backstepOverride: bramDash.backstep,
    room: PHASE1_TEST_ROOM,
  });
  assert.equal(wallEdgePlan.mode, 'BACKSTEP');
  assert.ok(wallEdgePlan.rayBlocked);
  assert.ok(7.0 + wallEdgePlan.dirZ * wallEdgePlan.distance <= PHASE1_TEST_ROOM.halfDepth - 0.85);

  // 4. Backstep never ends in a pit hazard
  const pitRoom: RoomTemplate = {
    ...PHASE1_TEST_ROOM,
    hazards: [{ id: 'pit_south', kind: 'pit', x: 0, z: 2.0, radius: 1.0 }],
  };
  const pitPlan = computeDashPlan({
    playerX: 0,
    playerZ: 0,
    playerRadius: 0.52,
    moveX: 0,
    moveZ: 0,
    aimAngle: -Math.PI / 2, // backstep south toward pit at z=2.0
    baseDistance: bramDash.distance,
    baseDurationSec: bramDash.durationSec,
    baseRecoverySec: bramDash.recoverySec,
    backstepOverride: bramDash.backstep,
    room: pitRoom,
  });
  assert.equal(pitPlan.mode, 'BACKSTEP');
  assert.ok(pitPlan.rayBlocked);
  assert.ok(pitPlan.distance < 1.0, 'backstep must stop before pit edge');

  // 5. Blocked within 0.5u against south wall -> SIDESTEP_FALLBACK
  const sidestepPlan = computeDashPlan({
    playerX: 0,
    playerZ: 8.0, // wall limit is 9 - (0.52+0.35) = 8.13, so only 0.13u behind
    playerRadius: 0.52,
    moveX: 0,
    moveZ: 0,
    aimAngle: -Math.PI / 2,
    baseDistance: bramDash.distance,
    baseDurationSec: bramDash.durationSec,
    baseRecoverySec: bramDash.recoverySec,
    backstepOverride: bramDash.backstep,
    room: PHASE1_TEST_ROOM,
  });
  assert.equal(sidestepPlan.mode, 'SIDESTEP_FALLBACK');
  assert.ok(Math.abs(sidestepPlan.dirX) > 0.99);

  // 6. Boxed in behind + both sides -> HOP in place while still granting 180ms i-frames
  const boxedRoom: RoomTemplate = {
    ...PHASE1_TEST_ROOM,
    halfWidth: 1.1,
    halfDepth: 1.1,
    obstacles: [],
  };
  const world = createSimulationWorld(boxedRoom);
  world.player.x = 0;
  world.player.z = 0.2;
  const dashRes = stepWorldSimulation(
    world,
    idleInput({ aimAngle: -Math.PI / 2, dashJustPressed: true }),
    boxedRoom,
    FIXED_DT
  );
  assert.equal(dashRes.dashStarted?.mode, 'HOP');
  assert.equal(world.player.dashSpeed, 0);
  assert.ok(Math.abs(world.player.dashIFrameRemaining - 0.18) < 0.001);
});

test('all 5 weapons and 6 biomes remain valid and complete', () => {
  assert.equal(BIOME_ORDER.length, 6);
  for (const id of BIOME_ORDER) {
    assert.ok(BIOMES[id].hazards.length >= 3);
  }
  for (const wid of ['bare_hands', 'iron_sword', 'oak_spear', 'crag_hammer', 'amber_pistol', 'thorn_staff']) {
    assert.ok(WEAPONS[wid], `missing weapon ${wid}`);
    assert.ok(WEAPONS[wid].comboSteps.length >= 1);
  }
});

test('Phase 3 Fix A & B: Crag Hammer records settled AoE knockback distance and simTimeSec never resets across room switches', () => {
  const world = createSimulationWorld(PHASE1_TEST_ROOM);
  tryPickupWeapon(world, 'rack_hammer', 'crag_hammer');
  const lightDummy = world.dummies.find((d) => d.id === 'dummy_light')!;
  const medDummy = world.dummies.find((d) => d.id === 'dummy_medium')!;
  world.player.x = (lightDummy.x + medDummy.x) * 0.5;
  world.player.z = lightDummy.z + 1.6;

  // Step through full Earthbreaker Slam + settle window
  for (let i = 0; i < 120; i++) {
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: i === 0 }),
      PHASE1_TEST_ROOM,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
  }

  const hammerHits = world.hitLog.filter((h) => h.stepName === 'Earthbreaker Slam');
  assert.ok(hammerHits.length >= 1, 'Earthbreaker Slam should hit nearby dummies');
  for (const h of hammerHits) {
    assert.ok(
      h.distanceTravelled > 0.05,
      `Earthbreaker Slam hit on ${h.targetName} must measure >0m travel (got ${h.distanceTravelled})`
    );
  }

  const timeBeforeSwitch = world.simTimeSec;
  assert.ok(timeBeforeSwitch > 1.5);
  switchWorldRoom(world, COMBAT_ARENA_ROOM);
  assert.equal(world.simTimeSec, timeBeforeSwitch, 'simTimeSec must persist across room switch');
});

test('Phase 4: all enemy attacks define telegraph windup >= 400ms', () => {
  for (const def of Object.values(ENEMIES)) {
    assert.ok(def.attackList.length >= 1, `${def.id} must have at least one attack`);
    for (const atk of def.attackList) {
      assert.ok(
        atk.windupMs >= 400,
        `${def.id}.${atk.id} windupMs (${atk.windupMs}) must be >= 400ms`
      );
    }
  }
});

test('Phase 4: attack token cap (max 2) is strictly enforced across simultaneous rushers', () => {
  const world = createSimulationWorld(COMBAT_ARENA_ROOM);
  world.pendingSpawns = [];
  world.enemies = [];

  for (let i = 0; i < 5; i++) {
    const enemy = createEnemyFromArchetype(
      `rusher_${i}`,
      'moss_rusher',
      world.player.x + (i - 2) * 0.4,
      world.player.z - 1.2,
      world.player.x,
      world.player.z
    );
    enemy.aiState = 'approach';
    enemy.attackCooldown = 0;
    world.enemies.push(enemy);
  }

  for (let t = 0; t < 15; t++) {
    stepWorldSimulation(world, idleInput(), COMBAT_ARENA_ROOM, FIXED_DT);
    assert.ok(
      world.attackTokens.size <= world.maxAttackTokens,
      `attackTokens (${world.attackTokens.size}) exceeded cap (${world.maxAttackTokens})`
    );
  }
  const windingOrAttacking = world.enemies.filter(
    (e) => e.aiState === 'windup' || e.aiState === 'attack'
  ).length;
  assert.equal(windingOrAttacking, world.maxAttackTokens);
});

test('Phase 4: shielded enemy blocks frontal hits but takes damage from rear/flank hits', () => {
  const world = createSimulationWorld(COMBAT_ARENA_ROOM);
  world.pendingSpawns = [];
  world.enemies = [];

  const bulwark = createEnemyFromArchetype(
    'shield_1',
    'bark_shieldbearer',
    0,
    0,
    0,
    2
  );
  // Facing south (+PI/2 -> +Z)
  bulwark.facingAngle = Math.PI / 2;
  bulwark.aiState = 'approach';
  world.enemies.push(bulwark);

  // 1. Attack from the front (+Z side, aiming north -PI/2) -> must be BLOCKED
  world.player.x = 0;
  world.player.z = 1.3;
  let blockedCount = 0;
  for (let t = 0; t < 25; t++) {
    const res = stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: t === 0 }),
      COMBAT_ARENA_ROOM,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
    blockedCount += res.shieldBlockedHits.length;
  }
  assert.ok(blockedCount >= 1, 'frontal hit must be blocked by Bark Shieldbearer shield');
  const frontalChipDmg = bulwark.maxHp - bulwark.hp;
  assert.ok(frontalChipDmg > 0 && frontalChipDmg < 10, 'blocked frontal hit must deal 60%-reduced chip damage');

  // 2. Attack from behind (-Z side, aiming south +PI/2) -> must DEAL FULL DAMAGE
  const hpBeforeRear = bulwark.hp;
  world.player.x = 0;
  world.player.z = -1.3;
  world.player.attackPhase = 'none';
  world.player.comboStep = 0;
  for (let t = 0; t < 25; t++) {
    // Keep enemy facing south so player stays behind it
    bulwark.facingAngle = Math.PI / 2;
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: Math.PI / 2, attackJustPressed: t === 0 }),
      COMBAT_ARENA_ROOM,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
  }
  const rearDmg = hpBeforeRear - bulwark.hp;
  assert.ok(rearDmg > frontalChipDmg, 'rear flank hit must bypass front shield and deal more damage than blocked frontal hit');
});

test('Phase 4: combat room locks on entry, advances waves, unlocks on last kill, and drops pickups', () => {
  const world = createSimulationWorld(COMBAT_ARENA_ROOM);
  assert.equal(world.encounter.locked, true);
  assert.equal(world.encounter.status, 'locked');

  // Let wave 1 spawns materialize, then defeat each wave cleanly
  let cleared = false;
  for (let step = 0; step < 300; step++) {
    for (const e of world.enemies) {
      if (e.aiState !== 'dead') {
        e.hp = 0;
        e.aiState = 'dead';
        e.aiTimer = 0.01;
        world.attackTokens.delete(e.id);
      }
    }
    const res = stepWorldSimulation(world, idleInput(), COMBAT_ARENA_ROOM, FIXED_DT);
    if (res.roomCleared) {
      cleared = true;
      break;
    }
  }

  assert.ok(cleared, 'killing all waves in combat arena must clear the room');
  assert.equal(world.encounter.status, 'cleared');
  assert.equal(world.encounter.locked, false);
  assert.ok(world.pickups.length >= 3, 'room clear must spawn reward pickups');
});

test('Phase 4: wave and summoner spawns never land inside player safe radius', () => {
  const world = createSimulationWorld(COMBAT_ARENA_ROOM);
  world.pendingSpawns = [];
  world.player.x = 2.0;
  world.player.z = -1.5;

  const poofs = queueEnemyWave(
    world,
    COMBAT_ARENA_ROOM,
    [
      { archetypeId: 'moss_rusher', count: 4 },
      { archetypeId: 'spore_kiter', count: 3 },
      { archetypeId: 'bramble_charger', count: 2 },
    ],
    () => 0.5
  );

  assert.equal(poofs.length, 9);
  for (const pos of poofs) {
    const dist = Math.hypot(pos.x - world.player.x, pos.z - world.player.z);
    assert.ok(
      dist >= SAFE_SPAWN_MIN_PLAYER_DIST - 0.05,
      `spawn at (${pos.x}, ${pos.z}) is too close to player (${dist.toFixed(2)}m)`
    );
  }
});

test('Phase 5A: dungeon graph is connected for 100 seeds, 6-10 rooms, 1 start & 1 final, D3 final is boss', () => {
  for (let s = 1; s <= 100; s++) {
    const run = generateRunState(`seed-${s}`);
    assert.equal(run.dungeons.length, 3);
    for (const d of run.dungeons) {
      assert.ok(d.roomOrder.length >= 6 && d.roomOrder.length <= 10);
      const starts = d.roomOrder.filter((id) => d.rooms[id].isStart);
      const finals = d.roomOrder.filter((id) => d.rooms[id].isFinal);
      assert.equal(starts.length, 1);
      assert.equal(finals.length, 1);
      assert.notEqual(starts[0], finals[0]);

      // BFS connectivity check
      const visited = new Set<string>([d.startRoomId]);
      const queue = [d.startRoomId];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const nextId of Object.values(d.rooms[cur].doors)) {
          if (nextId && !visited.has(nextId)) {
            visited.add(nextId);
            queue.push(nextId);
          }
        }
      }
      assert.equal(visited.size, d.roomOrder.length, `seed-${s} D${d.dungeonIndex} not connected`);
    }
    const d3Final = run.dungeons[2].rooms[run.dungeons[2].finalRoomId];
    assert.equal(d3Final.roomType, 'boss');
  }
});

test('Phase 5A: same seed produces identical dungeon layout and cleared rooms stay cleared on return', () => {
  const gA = generateDungeonGraph(123456, 'mossy_forest', 1);
  const gB = generateDungeonGraph(123456, 'mossy_forest', 1);
  assert.deepEqual(gA.roomOrder, gB.roomOrder);
  for (const id of gA.roomOrder) {
    assert.equal(gA.rooms[id].roomType, gB.rooms[id].roomType);
    assert.deepEqual(gA.rooms[id].doors, gB.rooms[id].doors);
  }

  const world = createSimulationWorld(COMBAT_ARENA_ROOM);
  switchWorldRoom(world, COMBAT_ARENA_ROOM, TRAINING_DUMMIES, Math.random, {
    preserveVitals: true,
    alreadyCleared: true,
  });
  assert.equal(world.encounter.locked, false);
  assert.equal(world.encounter.status, 'cleared');
  assert.equal(world.enemies.length, 0);
  assert.equal(world.pendingSpawns.length, 0);
});

test('Phase 5B: every boss attack has telegraph >= 600ms and defines all 5 beats with hold 50-110ms', () => {
  for (const bossDef of Object.values(BOSSES)) {
    for (const atk of Object.values(bossDef.attacks)) {
      assert.ok(atk.beats.buildupMs > 0, `${atk.id} buildupMs must be > 0`);
      assert.ok(atk.beats.telegraphMs >= 600, `${atk.id} telegraphMs (${atk.beats.telegraphMs}) must be >= 600ms`);
      assert.ok(
        atk.beats.holdMs >= 50 && atk.beats.holdMs <= 110,
        `${atk.id} holdMs (${atk.beats.holdMs}) must be 50-110ms`
      );
      assert.ok(atk.beats.hitMs > 0, `${atk.id} hitMs must be > 0`);
      assert.ok(atk.beats.aftermathMs >= 800, `${atk.id} aftermathMs (${atk.beats.aftermathMs}) must be >= 800ms`);
    }
  }
});

test('Phase 5B: boss phase transitions happen at 66% and 33% HP', () => {
  const world = createSimulationWorld(DUNGEON_BOSS_TEMPLATE);
  const boss = world.boss!;
  assert.ok(boss);
  boss.state = 'chase';
  boss.invulnerable = false;

  // Position player in melee range of boss
  world.player.x = boss.x;
  world.player.z = boss.z + boss.radius + 1.1;
  boss.hp = Math.floor(boss.maxHp * 0.66) + 2;

  for (let t = 0; t < 20; t++) {
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: t === 0 }),
      DUNGEON_BOSS_TEMPLATE,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
    if (boss.phase === 2) break;
  }
  assert.equal(boss.phase, 2, 'boss must transition to phase 2 at <= 66% HP');
  assert.equal(boss.state, 'phase_roar');

  boss.state = 'chase';
  boss.invulnerable = false;
  boss.hp = Math.floor(boss.maxHp * 0.33) + 2;
  world.player.attackPhase = 'none';
  world.player.hitstopTimer = 0;

  for (let t = 0; t < 20; t++) {
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: t === 0 }),
      DUNGEON_BOSS_TEMPLATE,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
    if ((boss.phase as number) === 3) break;
  }
  assert.equal(boss.phase, 3, 'boss must transition to phase 3 at <= 33% HP');
  assert.ok(world.hazards.some((h) => h.kind === 'poison_spore'), 'phase 3 adds poison spore hazards');
});

test('Phase 5B: posture break triggers at full posture and grants +50% damage bonus', () => {
  const world = createSimulationWorld(DUNGEON_BOSS_TEMPLATE);
  const boss = world.boss!;
  boss.state = 'chase';
  boss.invulnerable = false;
  world.player.x = boss.x;
  world.player.z = boss.z + boss.radius + 1.1;

  // Normal hit
  const hpBeforeNormal = boss.hp;
  for (let t = 0; t < 15; t++) {
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: t === 0 }),
      DUNGEON_BOSS_TEMPLATE,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
  }
  const normalDmg = hpBeforeNormal - boss.hp;
  assert.ok(normalDmg > 0);

  // Trigger posture break at full posture
  boss.posture = boss.maxPosture;
  triggerBossBreak(world);
  assert.equal(boss.state, 'break');

  const hpBeforeBreak = boss.hp;
  world.player.attackPhase = 'none';
  world.player.comboStep = 0;
  world.player.hitstopTimer = 0;
  for (let t = 0; t < 15; t++) {
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: t === 0 }),
      DUNGEON_BOSS_TEMPLATE,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
  }
  const breakDmg = hpBeforeBreak - boss.hp;
  assert.ok(breakDmg > normalDmg, `break damage (${breakDmg}) must exceed normal damage (${normalDmg})`);
});

test('Phase 5C: armor takes damage before HP and regen starts only after delay and not while being hit', () => {
  const world = createSimulationWorld(COMBAT_ARENA_ROOM, 'cobalt_warden');
  const keepLocked = createEnemyFromArchetype('keep_locked', 'thorn_sprite', 11, -8, 11, -8);
  keepLocked.aiState = 'idle';
  keepLocked.aiTimer = 99;
  keepLocked.attackCooldown = 99;
  world.enemies = [keepLocked];
  world.pendingSpawns = [];
  const p = world.player;
  const startHp = p.hp;
  assert.equal(p.armor, 5);

  const dummyRes = stepWorldSimulation(world, idleInput(), COMBAT_ARENA_ROOM, FIXED_DT);
  applyDamageToPlayer(world, 3, COMBAT_ARENA_ROOM, dummyRes);
  assert.equal(p.armor, 2, 'armor must absorb damage first');
  assert.equal(p.hp, startHp, 'HP must not drop while armor absorbs');
  assert.equal(p.timeSinceLastDamageSec, 0);

  // Step 2.0s (< 3.0s combat regen delay) -> armor must NOT regen yet
  for (let i = 0; i < 120; i++) {
    stepWorldSimulation(world, idleInput(), COMBAT_ARENA_ROOM, FIXED_DT);
  }
  assert.equal(p.armor, 2);

  // Step another 2.0s (total 4.0s > 3.0s + 0.8s) -> armor regens at least 1 point
  for (let i = 0; i < 120; i++) {
    stepWorldSimulation(world, idleInput(), COMBAT_ARENA_ROOM, FIXED_DT);
  }
  assert.ok(p.armor >= 3, `armor (${p.armor}) should regenerate after 3s delay`);
});

test('Phase 5C: boss room is enterable once seen/revealed on minimap without clearing anything', () => {
  const run = generateRunState('barrow-5c-test');
  const d3 = run.dungeons[2];
  const bossNode = d3.rooms[d3.finalRoomId];
  assert.equal(bossNode.revealed, false);
  assert.equal(isDungeonBossGateLocked(run), true);

  // Visit an adjacent room -> reveals boss room -> gate unlocks immediately without clearing elites
  const adjId = Object.values(bossNode.doors)[0]!;
  markRoomVisitedAndRevealNeighbors(d3, adjId);
  assert.equal(bossNode.revealed, true);
  assert.equal(isDungeonBossGateLocked(run), false);
});

test('Phase 5C: rooms support 0..3 variable waves', () => {
  const zeroWaveRoom: RoomTemplate = { ...COMBAT_ARENA_ROOM, waveCount: 0 };
  const w0 = createSimulationWorld(zeroWaveRoom);
  assert.equal(w0.encounter.totalWaves, 0);
  assert.equal(w0.encounter.locked, false);
  assert.equal(w0.encounter.status, 'cleared');

  const twoWaveRoom: RoomTemplate = { ...COMBAT_ARENA_ROOM, waveCount: 2 };
  const w2 = createSimulationWorld(twoWaveRoom);
  assert.equal(w2.encounter.totalWaves, 2);
  assert.equal(w2.encounter.locked, true);
});

test('Phase 5C: single attack hits boss once and phase thresholds clamp overkill', () => {
  const world = createSimulationWorld(DUNGEON_BOSS_TEMPLATE);
  const boss = world.boss!;
  boss.state = 'chase';
  boss.invulnerable = false;
  world.player.x = boss.x;
  world.player.z = boss.z + boss.radius + 1.0;

  // One full swing should log exactly 1 hit on boss
  for (let t = 0; t < 18; t++) {
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: t === 0 }),
      DUNGEON_BOSS_TEMPLATE,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
  }
  assert.equal(boss.bossHitLog.length, 1, 'one attack must hit boss at most once');

  // Set boss HP 1 above 66% threshold and hit -> must clamp at ceil(maxHp * 0.66) without overkill
  const threshold66 = Math.ceil(boss.maxHp * 0.66);
  boss.hp = threshold66 + 1;
  world.player.attackPhase = 'none';
  world.player.hitstopTimer = 0;
  for (let t = 0; t < 18; t++) {
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: t === 0 }),
      DUNGEON_BOSS_TEMPLATE,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
  }
  assert.equal(boss.phase, 2);
  assert.equal(boss.hp, threshold66, 'phase transition must clamp HP at 66% without overkill');
});

test('Phase 6A: every VFX effect defines 5 beats with hold 50-110ms and unique silhouetteId', () => {
  const seenSilhouettes = new Set<string>();
  const specs = Object.values(VFX_EFFECTS);
  assert.ok(specs.length >= 1, 'VFX_EFFECTS must not be empty');
  for (const spec of specs) {
    for (const beat of VFX_BEAT_ORDER) {
      assert.ok(spec.beats[beat], `${spec.id} missing beat ${beat}`);
      assert.ok(spec.beats[beat].durationMs > 0, `${spec.id}.${beat} duration must be > 0`);
      assert.ok(spec.beats[beat].hook.length > 0, `${spec.id}.${beat} hook must be non-empty`);
    }
    const holdMs = spec.beats.hold.durationMs;
    assert.ok(
      holdMs >= MIN_HOLD_MS && holdMs <= MAX_HOLD_MS,
      `${spec.id} hold (${holdMs}ms) must be within ${MIN_HOLD_MS}-${MAX_HOLD_MS}ms`
    );
    assert.ok(
      !seenSilhouettes.has(spec.silhouetteId),
      `duplicate silhouetteId '${spec.silhouetteId}' on '${spec.id}'`
    );
    seenSilhouettes.add(spec.silhouetteId);
  }
});

test('Phase 6A: VFX budget manager downgrades in order when over budget and logs once per id', () => {
  const budget = new VfxBudgetManager(false);
  assert.equal(budget.tier, 'high');
  assert.equal(budget.downgradeStage, 'none');

  for (let f = 0; f < 3; f++) {
    budget.beginFrame(50, 16.6);
  }
  assert.equal(budget.downgradeStage, 'fewer_particles');
  assert.equal(budget.particleCountScale, 0.5);

  for (let f = 0; f < 3; f++) {
    budget.beginFrame(50, 16.6);
  }
  assert.equal(budget.downgradeStage, 'smaller_particles');
  assert.equal(budget.particleSizeScale, 0.75);

  for (let f = 0; f < 3; f++) {
    budget.beginFrame(50, 16.6);
  }
  assert.equal(budget.downgradeStage, 'bloom_off');
  assert.equal(budget.bloomAllowed, false);

  for (let f = 0; f < 3; f++) {
    budget.beginFrame(50, 16.6);
  }
  assert.equal(budget.downgradeStage, 'drop_lowest_priority');
  assert.equal(budget.dropLowPriority, true);
  assert.equal(budget.canSpawnEffect('ambient_mote', 'low', 1), false);
  assert.equal(budget.canSpawnEffect('ambient_mote', 'low', 1), false);
  assert.equal(budget.warnings.length, 1, 'warning must be logged once per effect id');
});

test('Phase 6A: VfxManager pool does not grow after 1000 plays and hot update has zero allocations', () => {
  const scene = new THREE.Scene();
  const particles = new ParticlePool(scene, 96);
  const manager = new VfxManager(scene, particles, null, null, false);
  const initialCapacity = manager.poolCapacity;
  const initialChildren = scene.children.length;

  for (let i = 0; i < 1000; i++) {
    manager.trigger('parry', 0, 0, 0, 0, 0xffe48f, 1.0, false);
    manager.update(0.05, 16.6);
  }

  assert.equal(manager.poolCapacity, initialCapacity, 'pool capacity must remain fixed');
  assert.equal(scene.children.length, initialChildren, 'no extra scene objects allocated');
  const allocs = manager.runZeroAllocCheck(100);
  assert.equal(allocs, 0, 'VfxManager hot update loop must perform zero allocations');
  manager.dispose();
  particles.dispose();
});

test('Phase 6B: every effect respects maxDrawCalls (4 frequent / 8 spells) and every weapon has trailAnchor', () => {
  for (const spec of Object.values(VFX_EFFECTS)) {
    const isSpell =
      spec.id === 'bram_q' ||
      spec.id === 'bram_e' ||
      spec.id === 'lyra_q' ||
      spec.id === 'lyra_e' ||
      spec.category === 'boss';
    const expectedCap = spec.id === 'boss_death' ? 12 : isSpell ? 8 : 4;
    assert.ok(
      spec.maxDrawCalls <= expectedCap,
      `${spec.id} maxDrawCalls (${spec.maxDrawCalls}) exceeds cap ${expectedCap}`
    );
    assert.ok(
      spec.drawCalls <= spec.maxDrawCalls,
      `${spec.id} drawCalls (${spec.drawCalls}) exceeds declared maxDrawCalls (${spec.maxDrawCalls})`
    );
  }
  for (const weapon of Object.values(WEAPONS)) {
    assert.ok(weapon.trailAnchor, `${weapon.id} missing trailAnchor`);
    assert.ok(Number.isFinite(weapon.trailAnchor.x));
    assert.ok(Number.isFinite(weapon.trailAnchor.y));
    assert.ok(Number.isFinite(weapon.trailAnchor.z));
  }
});

test('Phase 6B: stress test stays within budget on desktop (<=45) and mobile (<=20)', () => {
  for (const isMobile of [false, true]) {
    const scene = new THREE.Scene();
    const particles = new ParticlePool(scene, 96);
    const manager = new VfxManager(scene, particles, null, null, isMobile);
    manager.runStressTestBurst();
    const budget = manager.getBudgetState();
    const cap = isMobile ? 20 : 45;
    assert.ok(
      budget.drawCallsUsed <= cap,
      `stress test draw calls (${budget.drawCallsUsed}) exceeded ${cap} (isMobile=${isMobile})`
    );
    manager.dispose();
    particles.dispose();
  }
});

test('Phase 6B: VfxManager pool does not grow after 1000 plays across all new effects', () => {
  const scene = new THREE.Scene();
  const particles = new ParticlePool(scene, 96);
  const manager = new VfxManager(scene, particles, null, null, false);
  const initialCapacity = manager.poolCapacity;
  const initialChildren = scene.children.length;
  const ids = Object.keys(VFX_EFFECTS);

  for (let i = 0; i < 1000; i++) {
    const id = ids[i % ids.length];
    manager.trigger(id, 0, 0, 0, 0, 0xffe48f, 1.0, false);
    manager.update(0.05, 16.6);
  }

  assert.equal(manager.poolCapacity, initialCapacity);
  assert.equal(scene.children.length, initialChildren);
  manager.dispose();
  particles.dispose();
});

test('Phase 6B-fix: guard_block spawns in front toward attacker from all 4 directions', () => {
  const playerX = 2.0;
  const playerZ = -1.5;
  const dirs: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [toAttackerX, toAttackerZ] of dirs) {
    // hit vector points from attacker to victim = (-toAttackerX, -toAttackerZ)
    const xform = computeGuardBlockTransform(
      playerX,
      playerZ,
      0,
      -toAttackerX,
      -toAttackerZ
    );
    const offsetX = xform.plateWorldX - playerX;
    const offsetZ = xform.plateWorldZ - playerZ;
    const dot = offsetX * toAttackerX + offsetZ * toAttackerZ;
    assert.ok(
      dot > 0.5,
      `guard_block must spawn in front toward attacker (${toAttackerX},${toAttackerZ}), got dot=${dot}`
    );
  }
});

test('Phase 6B-fix: hit, parry, guard block, dash, weapon swing, and skill each trigger 1 effect id and healthy perf stays high', () => {
  const scene = new THREE.Scene();
  const particles = new ParticlePool(scene, 96);
  const manager = new VfxManager(scene, particles, null, null, false);

  const mappings: [string, string][] = [
    ['HIT_MEDIUM', EVENT_TO_VFX.hitTier.medium],
    ['PARRY', EVENT_TO_VFX.defense.parry],
    ['GUARD_BLOCK', EVENT_TO_VFX.defense.guard_block],
    ['DASH_BRAM', EVENT_TO_VFX.heroes.cobalt_warden.dash],
    ['SWING_SPEAR', EVENT_TO_VFX.weapons.oak_spear],
    ['SKILL_Q_LYRA', EVENT_TO_VFX.heroes.astral_weaver.q],
  ];

  for (const [eventName, expectedId] of mappings) {
    const beforeLen = manager.getLast10Events().length;
    manager.trigger(expectedId, 0, 0, 0, 0, 0xffe48f, 1.0, false, eventName);
    const events = manager.getLast10Events();
    assert.equal(events.length, Math.min(20, beforeLen + 1));
    assert.equal(events[events.length - 1].effectId, expectedId);
    assert.equal(events[events.length - 1].eventName, eventName);
  }

  for (let i = 0; i < 10; i++) {
    manager.budget.beginFrame(12, 16.6);
  }
  assert.equal(manager.budget.tier, 'high');
  assert.equal(manager.budget.downgradeStage, 'none');

  manager.dispose();
  particles.dispose();
});

test('Phase 6C: enemy & boss telegraph durations match data windups, telegraphs never bloom, parry cues log, and 0 LEGACY-6C', () => {
  // 1. Enemy & boss telegraph duration sync
  assert.equal(VFX_EFFECTS.enemy_moss_claw.beats.telegraph.durationMs, ENEMIES.moss_rusher.attackList[0].windupMs);
  assert.equal(VFX_EFFECTS.enemy_spore_pod.beats.telegraph.durationMs, ENEMIES.spore_kiter.attackList[0].windupMs);
  assert.equal(VFX_EFFECTS.enemy_bramble_ram.beats.telegraph.durationMs, ENEMIES.bramble_charger.attackList[0].windupMs);
  assert.equal(VFX_EFFECTS.enemy_bark_bash.beats.telegraph.durationMs, ENEMIES.bark_shieldbearer.attackList[0].windupMs);
  assert.equal(VFX_EFFECTS.enemy_puffball_explode.beats.telegraph.durationMs, ENEMIES.puffball_bomber.attackList[0].windupMs);
  assert.equal(VFX_EFFECTS.enemy_shaman_summon.beats.telegraph.durationMs, ENEMIES.root_shaman.attackList[0].windupMs);

  const bossAtks = BOSSES.bramble_warden.attacks;
  assert.equal(VFX_EFFECTS.boss_root_slam.beats.telegraph.durationMs, bossAtks.root_slam.beats.telegraphMs);
  assert.equal(VFX_EFFECTS.boss_vine_sweep.beats.telegraph.durationMs, bossAtks.vine_sweep.beats.telegraphMs);
  assert.equal(VFX_EFFECTS.boss_seed_barrage.beats.telegraph.durationMs, bossAtks.seed_barrage.beats.telegraphMs);
  assert.equal(VFX_EFFECTS.boss_thorn_burst.beats.telegraph.durationMs, bossAtks.thorn_burst.beats.telegraphMs);
  assert.equal(VFX_EFFECTS.boss_summon_thornlings.beats.telegraph.durationMs, bossAtks.summon_thornlings.beats.telegraphMs);
  assert.equal(VFX_EFFECTS.boss_rolling_charge.beats.telegraph.durationMs, bossAtks.rolling_root_charge.beats.telegraphMs);

  // 2. TelegraphPass never uses VFX_BLOOM_LAYER & uses RESERVED_TELEGRAPH_COLOR + parry cue
  const scene = new THREE.Scene();
  const tp = new TelegraphPass(scene);
  assert.equal(RESERVED_TELEGRAPH_COLOR, 0xff2e7e);
  for (const m of [tp.circleMesh, tp.lineMesh, tp.coneMesh]) {
    assert.equal(m.layers.isEnabled(VFX_BLOOM_LAYER), false, 'telegraph mesh must never be on bloom layer');
  }
  tp.beginFrame(1.0);
  tp.pushParryCue('moss_1', 0, 1.0, 0, 110, 1.0);
  tp.commit();
  assert.equal(tp.getParryCueLog().length, 1);
  tp.dispose();

  // 3. Zero LEGACY-6C or spawnShockwave in GameEngine.ts
  const engineSrc = fs.readFileSync(path.resolve('src/game/GameEngine.ts'), 'utf8');
  assert.equal(engineSrc.includes('LEGACY-6C'), false, 'GameEngine.ts must have zero LEGACY-6C calls');
  assert.equal(engineSrc.includes('spawnShockwave'), false, 'GameEngine.ts must have zero spawnShockwave calls');
});

test('Phase 6C: boss stress test stays within budget on desktop (<=45) and mobile (<=20) and P0 is never dropped', () => {
  for (const isMobile of [false, true]) {
    const scene = new THREE.Scene();
    const particles = new ParticlePool(scene, 96);
    const manager = new VfxManager(scene, particles, null, null, isMobile);
    manager.runBossStressTestBurst();
    const budget = manager.getBudgetState();
    const cap = isMobile ? 20 : 45;
    assert.ok(
      budget.drawCallsUsed <= cap,
      `boss stress test draw calls (${budget.drawCallsUsed}) exceeded ${cap} (isMobile=${isMobile})`
    );
    // P0 must never be dropped even on low tier
    manager.budget.setTierManual('low');
    assert.equal(manager.budget.canSpawnEffect('telegraph_pass', 'critical', 3, 'low', 'P0'), true);
    manager.dispose();
    particles.dispose();
  }
});

test('Phase 6C-fix: swirl is false by default and only lyra_dash / lyra_backstep may set swirl: true', () => {
  for (const spec of Object.values(VFX_EFFECTS)) {
    const allowed = spec.id === 'lyra_dash' || spec.id === 'lyra_backstep';
    if (allowed) {
      assert.equal(spec.swirl, true, `${spec.id} must set swirl: true`);
    } else {
      assert.equal(
        Boolean(spec.swirl),
        false,
        `${spec.id} must not enable swirl (reserved for Lyra black hole)`
      );
    }
  }
});

test('Phase 7A M1: validateBiomePack validates mossy_forest and crypt_catacombs and rejects broken packs', () => {
  assert.deepEqual(validateBiomePack(BIOME_PACKS.mossy_forest), []);
  assert.deepEqual(validateBiomePack(BIOME_PACKS.crypt_catacombs), []);
  const brokenErrors = validateBiomePack({ id: 'broken' });
  assert.ok(brokenErrors.length >= 4, 'broken pack must report missing fields');
});

test('Phase 7A M1: all biome palette colors stay distinct from reserved telegraph #FF2E7E', () => {
  const telegraphHue = hexToHueAndSat('#FF2E7E').hueDeg;
  for (const biome of Object.values(BIOMES)) {
    const colors = [
      biome.palette.floorPrimary,
      biome.palette.floorSecondary,
      biome.palette.wallStone,
      biome.palette.trimWoodOrMetal,
      biome.palette.earthOrMortar,
      biome.palette.accent,
      biome.palette.fogColor,
    ];
    for (const hex of colors) {
      const { hueDeg, sat } = hexToHueAndSat(hex);
      const dist = hueDistanceDeg(hueDeg, telegraphHue);
      const r = parseInt(hex.slice(1, 3), 16) / 255;
      const g = parseInt(hex.slice(3, 5), 16) / 255;
      const b = parseInt(hex.slice(5, 7), 16) / 255;
      const val = Math.max(r, g, b);
      if (sat > 0.35 && val > 0.35) {
        const minDeg = BIOME_PACKS[biome.id] ? 30 : 25;
        assert.ok(
          dist >= minDeg,
          `${biome.id} color ${hex} is too close in hue (${dist.toFixed(1)}deg) to #FF2E7E`
        );
      }
    }
  }
});

test('Phase 7A M1: level progression & scaling for L1 Mossy Forest -> L2 Crypt Catacombs', () => {
  assert.ok(LEVEL_ORDER.length >= 2);
  const l1 = getLevelSpec(0);
  const l2 = getLevelSpec(1);
  assert.equal(l1.biomeId, 'mossy_forest');
  assert.equal(l2.biomeId, 'crypt_catacombs');
  assert.equal(l1.scaling.hpMult, 1.0);
  assert.equal(l2.scaling.hpMult, 1.35);
  assert.equal(l2.scaling.damageMult, 1.2);

  const run2 = generateRunState('SEED7A', 2);
  assert.equal(run2.levelIndex, 2);
  assert.equal(run2.biomeId, 'crypt_catacombs');
  assert.equal(run2.bossId, 'ossuary_king');
  assert.equal(run2.scaling.hpMult, 1.35);
  const currentGraph = run2.dungeons[run2.currentDungeonIndex - 1];
  assert.equal(currentGraph.biomeId, 'crypt_catacombs');
});

test('Phase 7A M2: Crypt Catacombs rooms have Crypt hazards/props and collapsing_tile leaves safe path between doors', () => {
  const graph = generateDungeonGraph(0x7a22, 'crypt_catacombs', 2);
  for (const roomId of graph.roomOrder) {
    const tpl = graph.rooms[roomId].template;
    const collapsed = new Set(
      (tpl.hazards ?? []).filter((h) => h.kind === 'collapsing_tile').map((h) => h.id)
    );
    assert.equal(
      validateSafePathBetweenDoors(tpl, collapsed),
      true,
      `crypt room ${roomId} must keep a walkable path between doors even with collapsing_tile pits`
    );
  }
});

test('Phase 7A M2: Crypt enemies (wraith 500ms blink + post-blink vuln, coffin_brute armor DR, necromancer summon despawn)', () => {
  assert.equal(ENEMIES.wraith.attackList[0].windupMs, 500);
  assert.equal(ENEMIES.wraith.postBlinkVulnerableMult, 1.35);
  assert.equal(ENEMIES.coffin_brute.attackList[0].comboSteps, 3);
  assert.ok((ENEMIES.coffin_brute.armorDamageReduction ?? 0) > 0);
  assert.equal(ENEMIES.necromancer.summonLimit, 2);
  assert.equal(ENEMIES.necromancer.despawnSummonsOnDeath, true);

  // Necromancer death despawns its summons
  const room: RoomTemplate = { ...COMBAT_ARENA_ROOM, biomeId: 'crypt_catacombs', waveCount: 0, isCombatRoom: false };
  const world = createSimulationWorld(room);
  const necro = createEnemyFromArchetype('necro_1', 'necromancer', 0, -4, 0, 4, null);
  const s1 = createEnemyFromArchetype('skel_1', 'skeleton_grunt', -2, -2, 0, 4, necro.id);
  const s2 = createEnemyFromArchetype('skel_2', 'skeleton_grunt', 2, -2, 0, 4, necro.id);
  world.enemies.push(necro, s1, s2);
  // Kill necromancer via player melee
  necro.hp = 1;
  world.player.x = 0;
  world.player.z = -2.8;
  for (let t = 0; t < 16; t++) {
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: t === 0 }),
      room,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
  }
  assert.equal(necro.aiState, 'dead');
  assert.equal(s1.aiState, 'dead', 'necromancer summon 1 must despawn on necromancer death');
  assert.equal(s2.aiState, 'dead', 'necromancer summon 2 must despawn on necromancer death');
});

test('Phase 7A M2: Bone Regent (ossuary_king) Phase 2 3-orbiter -60% DR & break, Phase 3 crypt_collapse, 90-120s HP', () => {
  const king = BOSSES.ossuary_king;
  assert.ok(king, 'ossuary_king must exist in BOSSES');
  assert.ok(king.maxHp >= 3600 && king.maxHp <= 4600, `ossuary_king maxHp (${king.maxHp}) tuned for 90-120s`);
  assert.equal(king.phases[1].orbiters, 3);

  const bossRoom: RoomTemplate = { ...DUNGEON_BOSS_TEMPLATE, biomeId: 'crypt_catacombs' };
  const world = createSimulationWorld(bossRoom);
  assert.equal(world.boss?.defId, 'ossuary_king');

  // Force Phase 2 -> spawns 3 orbiters
  forceBossPhase(world, 2);
  const boss = world.boss!;
  assert.equal(boss.orbiters.length, 3);
  boss.invulnerable = false;
  boss.state = 'chase';
  world.player.x = boss.x;
  world.player.z = boss.z + boss.radius + 1.0;

  // Hit boss with orbiters alive -> -60% DR applies
  const hpBeforeWithOrb = boss.hp;
  for (let t = 0; t < 18; t++) {
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: t === 0 }),
      bossRoom,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
  }
  const dmgWithOrb = hpBeforeWithOrb - boss.hp;
  assert.ok(dmgWithOrb > 0);

  // Break all orbiters -> full damage without -60% DR
  for (const o of boss.orbiters) o.hp = 0;
  world.player.attackPhase = 'none';
  world.player.hitstopTimer = 0;
  const hpBeforeNoOrb = boss.hp;
  for (let t = 0; t < 18; t++) {
    stepWorldSimulation(
      world,
      idleInput({ aimAngle: -Math.PI / 2, attackJustPressed: t === 0 }),
      bossRoom,
      FIXED_DT,
      DEFAULT_COMBAT_TUNERS,
      () => 0.99
    );
  }
  const dmgNoOrb = hpBeforeNoOrb - boss.hp;
  assert.ok(dmgNoOrb > dmgWithOrb * 1.8, `breaking orbiters must remove -60% DR (${dmgWithOrb} -> ${dmgNoOrb})`);
});

test('Phase 7A M3: Crypt & Bone Regent VFX derive timings from data and keep swirl false', () => {
  assert.equal(VFX_EFFECTS.enemy_skeleton_slash.beats.telegraph.durationMs, ENEMIES.skeleton_grunt.attackList[0].windupMs);
  assert.equal(VFX_EFFECTS.enemy_bone_bolt.beats.telegraph.durationMs, ENEMIES.skeleton_archer.attackList[0].windupMs);
  assert.equal(VFX_EFFECTS.enemy_ossuary_bash.beats.telegraph.durationMs, ENEMIES.bone_shieldbearer.attackList[0].windupMs);
  assert.equal(VFX_EFFECTS.enemy_wraith_blink.beats.telegraph.durationMs, ENEMIES.wraith.attackList[0].windupMs);
  assert.equal(VFX_EFFECTS.enemy_coffin_slam.beats.telegraph.durationMs, ENEMIES.coffin_brute.attackList[0].windupMs);
  assert.equal(VFX_EFFECTS.enemy_necro_summon.beats.telegraph.durationMs, ENEMIES.necromancer.attackList[0].windupMs);

  const kingAtks = BOSSES.ossuary_king.attacks;
  assert.equal(VFX_EFFECTS.boss_scepter_slam.beats.telegraph.durationMs, kingAtks.scepter_slam.beats.telegraphMs);
  assert.equal(VFX_EFFECTS.boss_bone_spear_volley.beats.telegraph.durationMs, kingAtks.bone_spear_volley.beats.telegraphMs);
  assert.equal(VFX_EFFECTS.boss_call_skeletons.beats.telegraph.durationMs, kingAtks.call_skeletons.beats.telegraphMs);
  assert.equal(VFX_EFFECTS.boss_orbiter_barrage.beats.telegraph.durationMs, kingAtks.orbiter_barrage.beats.telegraphMs);
  assert.equal(VFX_EFFECTS.boss_crypt_collapse.beats.telegraph.durationMs, kingAtks.crypt_collapse.beats.telegraphMs);
  assert.equal(VFX_EFFECTS.boss_spectral_dash.beats.telegraph.durationMs, kingAtks.spectral_dash.beats.telegraphMs);

  assert.equal(VFX_EFFECTS.crypt_dust_motes.budgetPriority, 'P3');
  assert.equal(VFX_EFFECTS.crypt_candle_glow.budgetPriority, 'P3');
  assert.equal(VFX_EFFECTS.crypt_pebbles.budgetPriority, 'P3');
});

test('Phase 7B M1: Volcano Forge pack validates, Level 3 scales 1.75/1.4, telegraph contrast >= 2.2, and volcano layouts keep safe path', () => {
  assert.deepEqual(validateBiomePack(BIOME_PACKS.volcano_forge), []);
  assert.equal(LEVEL_ORDER.length, 3);
  const l3 = getLevelSpec(2);
  assert.equal(l3.biomeId, 'volcano_forge');
  assert.equal(l3.bossId, 'forge_titan');
  assert.equal(l3.scaling.hpMult, 1.75);
  assert.equal(l3.scaling.damageMult, 1.4);

  // Telegraph contrast ratio (with dark underlay #1A1217) vs every biome floor & lava color >= 2.2
  const telegraphHex = '#FF2E7E';
  const underlayHex = '#1A1217';
  const surfaces = [
    ...Object.values(BIOMES).flatMap((b) => [b.palette.floorPrimary, b.palette.floorSecondary]),
    '#D64010', // baseLava
    '#FA8F1F', // hotLava
  ];
  for (const bg of surfaces) {
    const bestContrast = Math.max(contrastRatio(telegraphHex, bg), contrastRatio(underlayHex, bg));
    assert.ok(bestContrast >= 2.2, `telegraph+underlay contrast vs ${bg} too low: ${bestContrast.toFixed(2)}`);
  }

  for (const layout of [VOLCANO_LAVA_RIVER_TEMPLATE, VOLCANO_ISLAND_RING_TEMPLATE]) {
    const withDoors: RoomTemplate = {
      ...layout,
      doorways: [
        { side: 'north', width: 4 },
        { side: 'south', width: 4 },
        { side: 'west', width: 4 },
        { side: 'east', width: 4 },
      ],
    };
    const collapsed = new Set(
      (withDoors.hazards ?? []).filter((h) => h.kind === 'crumbling_bridge').map((h) => h.id)
    );
    assert.equal(validateSafePathBetweenDoors(withDoors, collapsed), true);
  }
});
