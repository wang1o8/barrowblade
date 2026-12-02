import { hashStringSeed } from '../../core/math';
import { TRAINING_DUMMIES } from '../../data/dummies';
import type { EnemyArchetypeId } from '../../data/enemies';
import { LEVEL_ORDER } from '../../data/levels';
import {
  PHASE1_TEST_ROOM,
  ROOM_REGISTRY,
  type DoorSide,
} from '../../data/rooms';
import { EVENT_TO_VFX } from '../../data/vfx';
import { RACK_WEAPON_IDS } from '../../data/weapons';
import {
  createSimulationWorld,
  forceBossPhase,
  killBossDebug,
  resolveWeaponCompare,
  spawnBossInWorld,
  spawnDebugWave as simSpawnDebugWave,
  switchWorldRoom,
  triggerBossBreak,
} from '../../game/simulation';
import {
  createHubNode,
  generateRunState,
  getActiveDungeon,
  getCurrentRunRoomNode,
  getDoorSpawnPosition,
  getOppositeDoor,
  isDungeonBossGateLocked,
  markRoomVisitedAndRevealNeighbors,
} from '../../systems/dungeon';
import type { EngineContext } from '../context';
import { syncUnifiedTelegraphs } from '../sync/vfxSync';
import { enterLobby } from './lobby';

const SHOP_CATALOG = [
  { index: 0, name: 'Heart Vessel', cost: 20, desc: '+1 Max Hp & +1 Hp' },
  { index: 1, name: 'Iron Plate', cost: 12, desc: '+1 Armor' },
  { index: 2, name: 'Mystery Armament', cost: 25, desc: 'Drops a random weapon' },
] as const;

function finishModeTransitionToPlaying(ctx: EngineContext): void {
  if (ctx.mode !== 'playing') {
    ctx.setMode('playing');
  } else {
    ctx.emitHud();
    if (ctx.debugOpen) ctx.emitDebug();
  }
}

export function resolvePendingWeaponCompare(
  ctx: EngineContext,
  replaceActiveSlot: boolean
): void {
  const replaced = resolveWeaponCompare(ctx.world, replaceActiveSlot);
  if (replaced) {
    ctx.sfx.playWeaponSwap();
  }
  ctx.input.clearHeld();
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function startGame(ctx: EngineContext): void {
  ctx.sfx.unlock();
  ctx.inSandboxRoom = false;
  ctx.fullMapOpen = false;
  resetRun(ctx);
  ctx.cameraRig.snapToPlayer(ctx.world.player.x, ctx.world.player.z);
  ctx.setMode('playing');
}

export function resumeGame(ctx: EngineContext): void {
  if (ctx.mode === 'paused') {
    ctx.setMode('playing');
  }
}

export function togglePause(ctx: EngineContext): void {
  if (ctx.mode === 'playing') ctx.setMode('paused');
  else if (ctx.mode === 'paused') ctx.setMode('playing');
}

export function toggleFullMap(ctx: EngineContext): void {
  if (ctx.mode === 'playing' && !ctx.inSandboxRoom) {
    ctx.fullMapOpen = !ctx.fullMapOpen;
    ctx.emitHud();
  }
}

export function switchRoom(ctx: EngineContext, roomId: string): void {
  const nextRoom = ROOM_REGISTRY[roomId];
  if (!nextRoom) return;
  ctx.inSandboxRoom = true;
  ctx.fullMapOpen = false;
  ctx.currentRoom = nextRoom;
  switchWorldRoom(ctx.world, nextRoom);
  ctx.rebuildVisuals();
  ctx.lastAimAngle = ctx.world.player.facingAngle;
  ctx.cameraRig.snapToPlayer(ctx.world.player.x, ctx.world.player.z);
  if (nextRoom.isCombatRoom) {
    ctx.sfx.playGateSlam(true);
  }
  ctx.syncAllVisuals(1, 0.016);
  finishModeTransitionToPlaying(ctx);
}

export function teleportToRunRoom(ctx: EngineContext, roomId: string): void {
  ctx.inSandboxRoom = false;
  ctx.fullMapOpen = false;
  if (roomId === 'hub') {
    enterHubImmediate(
      ctx,
      ctx.run.currentDungeonIndex === 3 ? 2 : ctx.run.currentDungeonIndex
    );
  } else {
    enterRunRoomImmediate(ctx, roomId);
  }
  finishModeTransitionToPlaying(ctx);
}

export function advanceToNextDungeon(ctx: EngineContext): void {
  ctx.inSandboxRoom = false;
  ctx.fullMapOpen = false;
  const nextIdx = ctx.run.inHub
    ? ctx.run.currentDungeonIndex
    : (Math.min(3, ctx.run.currentDungeonIndex + 1) as 1 | 2 | 3);
  ctx.run.inHub = false;
  ctx.run.currentDungeonIndex = nextIdx;
  const dungeon = getActiveDungeon(ctx.run);
  enterRunRoomImmediate(ctx, dungeon.startRoomId);
  finishModeTransitionToPlaying(ctx);
}

export function teleportToBossRoom(ctx: EngineContext): void {
  ctx.inSandboxRoom = false;
  ctx.fullMapOpen = false;
  ctx.run.inHub = false;
  ctx.run.currentDungeonIndex = 3;
  const d3 = getActiveDungeon(ctx.run);
  enterRunRoomImmediate(ctx, d3.finalRoomId);
  finishModeTransitionToPlaying(ctx);
}

export function openBossGateDebug(ctx: EngineContext): void {
  ctx.run.bossGateOpenedByDebug = true;
  ctx.bossGateWarningTimer = 0;
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function closeShopModal(ctx: EngineContext): void {
  ctx.shopModalOpen = false;
  ctx.input.clearHeld();
  ctx.emitHud();
}

export function getShopItems(
  ctx: EngineContext
): { index: number; name: string; cost: number; desc: string; bought: boolean }[] {
  if (ctx.inSandboxRoom) return [];
  const node = getCurrentRunRoomNode(ctx.run);
  const bought = node.shopPurchasedIndices;
  return SHOP_CATALOG.map((item) => ({
    index: item.index,
    name: item.name,
    cost: item.cost,
    desc: item.desc,
    bought: bought.includes(item.index),
  }));
}

export function buyShopItem(ctx: EngineContext, index: number): void {
  if (ctx.inSandboxRoom) return;
  const node = getCurrentRunRoomNode(ctx.run);
  if (node.shopPurchasedIndices.includes(index)) return;
  const p = ctx.world.player;
  const cost = SHOP_CATALOG[index]?.cost ?? 999;
  if (p.coins < cost) return;

  p.coins -= cost;
  node.shopPurchasedIndices.push(index);
  if (index === 0) {
    p.maxHp += 1;
    p.hp = Math.min(p.maxHp, p.hp + 1);
  } else if (index === 1) {
    p.armor = Math.min(p.maxArmor, p.armor + 1);
  } else if (index === 2) {
    const wid = RACK_WEAPON_IDS[(node.roomSeed + index) % RACK_WEAPON_IDS.length];
    ctx.world.weaponPickups.push({
      id: `shop_wep_${node.id}_${Date.now()}`,
      weaponId: wid,
      x: p.x,
      z: p.z + 1.2,
    });
  }
  ctx.sfx.playPickup('coin');
  ctx.emitHud();
}

export function beginWipeTransition(
  ctx: EngineContext,
  action: () => void
): void {
  if (ctx.wipePhase !== 'none') return;
  ctx.wipePhase = 'closing';
  ctx.wipeTimer = 0.15;
  ctx.pendingTransition = action;
  ctx.input.clearHeld();
  ctx.emitHud();
}

export function enterRunRoomImmediate(
  ctx: EngineContext,
  targetRoomId: string,
  entrySide?: DoorSide
): void {
  // Persist current room cleared & destructible state before leaving
  if (!ctx.inSandboxRoom && !ctx.run.inHub) {
    const prevNode = getCurrentRunRoomNode(ctx.run);
    if (!ctx.world.encounter.locked) {
      prevNode.cleared = true;
    }
    prevNode.brokenObstacleIds = ctx.world.destructibles
      .filter((d) => d.broken)
      .map((d) => d.id);
  }

  ctx.run.inHub = false;
  const dungeon = getActiveDungeon(ctx.run);
  const targetNode = dungeon.rooms[targetRoomId] ?? dungeon.rooms[dungeon.startRoomId];
  ctx.run.currentRoomId = targetNode.id;
  markRoomVisitedAndRevealNeighbors(dungeon, targetNode.id);

  const spawnOverride = entrySide
    ? getDoorSpawnPosition(targetNode.template, entrySide)
    : targetNode.template.playerSpawn;

  ctx.currentRoom = targetNode.template;
  switchWorldRoom(ctx.world, targetNode.template, TRAINING_DUMMIES, Math.random, {
    preserveVitals: true,
    spawnOverride,
    alreadyCleared: targetNode.cleared,
    spawnDelaySec: 0.45,
    brokenObstacleIds: targetNode.brokenObstacleIds,
  });
  ctx.rebuildVisuals();
  ctx.lastAimAngle = ctx.world.player.facingAngle;
  ctx.cameraRig.snapToPlayer(ctx.world.player.x, ctx.world.player.z);
  if (ctx.world.encounter.locked) {
    ctx.sfx.playGateSlam(true);
  }
  ctx.syncAllVisuals(1, 0.016);
}

export function enterHubImmediate(
  ctx: EngineContext,
  afterDungeon: 1 | 2
): void {
  if (!ctx.inSandboxRoom && !ctx.run.inHub) {
    const prevNode = getCurrentRunRoomNode(ctx.run);
    if (!ctx.world.encounter.locked) {
      prevNode.cleared = true;
    }
  }
  const nextDungeon = Math.min(3, afterDungeon + 1) as 1 | 2 | 3;
  ctx.run.currentDungeonIndex = nextDungeon;
  ctx.run.inHub = true;
  ctx.run.hubNode = createHubNode(ctx.run.biomeId, ctx.run.seedNum, afterDungeon);
  ctx.run.currentRoomId = ctx.run.hubNode.id;

  ctx.currentRoom = ctx.run.hubNode.template;
  switchWorldRoom(ctx.world, ctx.currentRoom, TRAINING_DUMMIES, Math.random, {
    preserveVitals: true,
    alreadyCleared: true,
  });
  ctx.rebuildVisuals();
  ctx.lastAimAngle = ctx.world.player.facingAngle;
  ctx.cameraRig.snapToPlayer(ctx.world.player.x, ctx.world.player.z);
  ctx.syncAllVisuals(1, 0.016);
}

export function spawnDebugWave(
  ctx: EngineContext,
  archetypeId: EnemyArchetypeId,
  count: number
): void {
  const res = simSpawnDebugWave(ctx.world, ctx.currentRoom, archetypeId, count);
  if (res.lockedChanged) {
    ctx.roomVisual.setGatesLocked(true);
    ctx.sfx.playGateSlam(true);
  }
  if (res.poofs.length > 0) {
    ctx.sfx.playEnemySpawnPoof();
  }
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function retryArena(ctx: EngineContext): void {
  if (ctx.currentRoom.isBossArena && !ctx.inSandboxRoom) {
    enterRunRoomImmediate(ctx, ctx.run.currentRoomId);
    ctx.world.player.hp = ctx.world.player.maxHp;
    ctx.world.player.armor = ctx.world.player.maxArmor;
    ctx.world.player.energy = ctx.world.player.maxEnergy;
    ctx.setMode('playing');
    return;
  }
  resetRun(ctx);
  ctx.cameraRig.snapToPlayer(ctx.world.player.x, ctx.world.player.z);
  ctx.setMode('playing');
}

export function advanceToNextLevel(ctx: EngineContext): void {
  if (ctx.run.levelIndex >= LEVEL_ORDER.length) {
    enterLobby(ctx);
    return;
  }
  const p = ctx.world.player;
  const savedHp = p.hp;
  const savedArmor = p.armor;
  const savedWeapons: [string | null, string | null] = [p.weaponSlots[0], p.weaponSlots[1]];
  const savedSlotIdx = p.activeSlotIndex;
  const savedCoins = p.coins;
  const savedDashCd = p.dashCooldownTimer;
  const savedQCd = p.skillQCooldown;
  const savedECd = p.skillECooldown;

  ctx.levelCompleteOpen = false;
  ctx.inSandboxRoom = false;
  ctx.fullMapOpen = false;
  ctx.run = generateRunState(ctx.seedStr, ctx.run.levelIndex + 1);
  const startId = ctx.run.dungeons[0].startRoomId;
  enterRunRoomImmediate(ctx, startId);

  const np = ctx.world.player;
  np.hp = Math.min(np.maxHp, Math.max(1, savedHp + 2));
  np.armor = Math.max(np.maxArmor, savedArmor);
  np.energy = np.maxEnergy;
  np.weaponSlots[0] = savedWeapons[0];
  np.weaponSlots[1] = savedWeapons[1];
  np.activeSlotIndex = savedSlotIdx;
  np.coins = savedCoins;
  np.dashCooldownTimer = savedDashCd;
  np.skillQCooldown = savedQCd;
  np.skillECooldown = savedECd;
  ctx.setMode('playing');
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function jumpToLevel(
  ctx: EngineContext,
  levelNumber: number,
  toBossRoom = false
): void {
  const clamped = Math.max(1, Math.min(LEVEL_ORDER.length, levelNumber));
  ctx.levelCompleteOpen = false;
  ctx.inSandboxRoom = false;
  ctx.fullMapOpen = false;
  ctx.run = generateRunState(ctx.seedStr, clamped);
  if (toBossRoom) {
    ctx.run.currentDungeonIndex = 3;
    ctx.run.inHub = false;
    ctx.run.bossGateOpenedByDebug = true;
    const d3 = ctx.run.dungeons[2];
    d3.rooms[d3.finalRoomId].revealed = true;
    enterRunRoomImmediate(ctx, d3.finalRoomId);
  } else {
    enterRunRoomImmediate(ctx, ctx.run.dungeons[0].startRoomId);
  }
  ctx.setMode('playing');
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function debugForceBossPhase(ctx: EngineContext, phase: 2 | 3): void {
  forceBossPhase(ctx.world, phase);
  ctx.roomVisual.syncHazards(ctx.world.hazards, ctx.time.elapsedReal);
  syncUnifiedTelegraphs(ctx);
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function debugTriggerBossBreak(ctx: EngineContext): void {
  triggerBossBreak(ctx.world);
  ctx.vfxManager.trigger(
    EVENT_TO_VFX.bossLifecycle.posture_break,
    ctx.world.boss?.x ?? 0,
    0,
    ctx.world.boss?.z ?? 0,
    0,
    0xffe066,
    1.0,
    false,
    'DEBUG_BOSS_BREAK'
  );
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function debugKillBoss(ctx: EngineContext): void {
  killBossDebug(ctx.world);
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function debugSpawnBossInArena(
  ctx: EngineContext,
  bossId?: string
): void {
  if (ctx.currentRoom.id !== 'moss_combat_arena') {
    switchRoom(ctx, 'moss_combat_arena');
  }
  spawnBossInWorld(
    ctx.world,
    ctx.currentRoom,
    bossId ?? ctx.run.bossId ?? 'bramble_warden'
  );
  ctx.roomVisual.setGatesLocked(true);
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function debugBreakBossOrbiters(ctx: EngineContext): void {
  if (ctx.world.boss) {
    for (const orb of ctx.world.boss.orbiters) orb.hp = 0;
  }
  if (ctx.debugOpen) ctx.emitDebug();
}

export function debugToggleHazards(ctx: EngineContext): void {
  ctx.hazardsEnabledDebug = !ctx.hazardsEnabledDebug;
  if (!ctx.hazardsEnabledDebug) {
    ctx.world.hazards = [];
  } else {
    ctx.world.hazards = (ctx.currentRoom.hazards ?? []).map((h, i) => ({
      id: h.id,
      kind: h.kind,
      x: h.x,
      z: h.z,
      radius: h.radius,
      phase:
        h.kind === 'thorn_vines' || h.kind === 'spike_floor' || h.kind === 'collapsing_tile'
          ? 'dormant'
          : 'active',
      timer: h.kind === 'thorn_vines' || h.kind === 'spike_floor' ? 1.2 + (i % 3) * 0.45 : 0,
    }));
  }
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function debugTriggerCollapseTiles(ctx: EngineContext): void {
  for (const h of ctx.world.hazards) {
    if (h.kind === 'collapsing_tile' && h.phase === 'dormant') {
      h.phase = 'telegraph';
      h.timer = 0.75;
    }
  }
  if (ctx.debugOpen) ctx.emitDebug();
}

export function returnToTrainingCourtyard(ctx: EngineContext): void {
  switchRoom(ctx, PHASE1_TEST_ROOM.id);
}

export function restartRun(ctx: EngineContext, newSeed?: string): void {
  if (newSeed && newSeed.trim().length > 0) {
    ctx.seedStr = newSeed.trim();
    ctx.seedNum = hashStringSeed(ctx.seedStr);
  }
  resetRun(ctx);
  ctx.cameraRig.snapToPlayer(ctx.world.player.x, ctx.world.player.z);
  ctx.setMode('playing');
}

export function resetRun(ctx: EngineContext): void {
  ctx.run = generateRunState(ctx.seedStr, 1);
  ctx.inSandboxRoom = false;
  ctx.levelCompleteOpen = false;
  ctx.shopModalOpen = false;
  ctx.wipePhase = 'none';
  ctx.wipeTimer = 0;
  ctx.pendingTransition = null;
  const startNode = getCurrentRunRoomNode(ctx.run);
  ctx.currentRoom = startNode.template;
  ctx.world = createSimulationWorld(ctx.currentRoom, ctx.selectedCharacterId);
  ctx.rebuildVisuals();
  ctx.lastAimAngle = ctx.world.player.facingAngle;
  ctx.time.accumulator = 0;
  ctx.time.slowMoTimer = 0;
  ctx.time.slowMoScale = 1.0;
  ctx.shake.trauma = 0;
  ctx.shake.fovKickDeg = 0;
  ctx.syncAllVisuals(1, 0.016);
}

export function checkDoorwayOrPortalTrigger(ctx: EngineContext): void {
  const p = ctx.world.player;
  const room = ctx.currentRoom;

  if (ctx.run.inHub) {
    // North portal enters next dungeon
    if (p.z <= -room.halfDepth + 1.45 && Math.abs(p.x) <= 1.8) {
      beginWipeTransition(ctx, () => {
        ctx.run.inHub = false;
        const dungeon = getActiveDungeon(ctx.run);
        enterRunRoomImmediate(ctx, dungeon.startRoomId);
      });
    }
    return;
  }

  const node = getCurrentRunRoomNode(ctx.run);

  // Exit portal in cleared Dungeon 1/2 final rooms leads to Hub; Boss room leads to Level Complete
  if (room.hasExitPortal && Math.hypot(p.x, p.z) <= 1.25) {
    if (room.isBossArena) {
      ctx.levelCompleteOpen = true;
      ctx.input.clearHeld();
      ctx.emitHud();
      return;
    }
    const afterDungeon = ctx.run.currentDungeonIndex === 1 ? 1 : 2;
    beginWipeTransition(ctx, () => {
      enterHubImmediate(ctx, afterDungeon);
    });
    return;
  }

  for (const d of room.doorways) {
    const halfDoor = d.width * 0.44;
    let hit = false;
    if (d.side === 'north' && p.z <= -room.halfDepth + 1.05 && Math.abs(p.x) <= halfDoor) hit = true;
    else if (d.side === 'south' && p.z >= room.halfDepth - 1.05 && Math.abs(p.x) <= halfDoor) hit = true;
    else if (d.side === 'east' && p.x >= room.halfWidth - 1.05 && Math.abs(p.z) <= halfDoor) hit = true;
    else if (d.side === 'west' && p.x <= -room.halfWidth + 1.05 && Math.abs(p.z) <= halfDoor) hit = true;

    if (hit) {
      const targetId = node.doors[d.side];
      if (targetId) {
        const dungeon = getActiveDungeon(ctx.run);
        const targetNode = dungeon.rooms[targetId];
        if (targetNode?.roomType === 'boss' && isDungeonBossGateLocked(ctx.run)) {
          ctx.bossGateWarningTimer = 2.0;
          ctx.emitHud();
          return;
        }
        const entrySide = getOppositeDoor(d.side);
        beginWipeTransition(ctx, () => {
          enterRunRoomImmediate(ctx, targetId, entrySide);
        });
        return;
      }
    }
  }
}

type SpecialRoomTarget = 'chest' | 'heal' | 'shop';

function findNearbySpecialTarget(
  ctx: EngineContext
): { kind: SpecialRoomTarget; healZ: number } | null {
  if (ctx.inSandboxRoom) return null;
  const p = ctx.world.player;
  const node = getCurrentRunRoomNode(ctx.run);
  const rt = ctx.currentRoom.roomType;
  const healZ = rt === 'hub' ? -4.5 : -0.5;

  if (rt === 'treasure' && !node.chestOpened && Math.hypot(p.x, p.z + 0.5) <= 2.6) {
    return { kind: 'chest', healZ };
  }
  if ((rt === 'heal' || rt === 'hub') && !node.healUsed && Math.hypot(p.x, p.z - healZ) <= 2.6) {
    return { kind: 'heal', healZ };
  }
  const shopX = rt === 'hub' ? -5.5 : 0;
  const shopZ = rt === 'hub' ? -1.5 : -1.8;
  if ((rt === 'shop' || rt === 'hub') && Math.hypot(p.x - shopX, p.z - shopZ) <= 2.8) {
    return { kind: 'shop', healZ };
  }
  return null;
}

export function getRunInteractPrompt(ctx: EngineContext): string | null {
  const target = findNearbySpecialTarget(ctx);
  if (!target) return null;
  if (target.kind === 'chest') return 'R · Open Treasure Chest';
  if (target.kind === 'heal') return 'R · Drink from Healing Spring';
  return 'R · Browse Peddler Shop';
}

export function handleRoomSpecialInteract(ctx: EngineContext): void {
  const target = findNearbySpecialTarget(ctx);
  if (!target) return;
  const p = ctx.world.player;
  const node = getCurrentRunRoomNode(ctx.run);

  if (target.kind === 'chest') {
    node.chestOpened = true;
    const wid = RACK_WEAPON_IDS[node.roomSeed % RACK_WEAPON_IDS.length];
    ctx.world.weaponPickups.push({
      id: `tres_wep_${node.id}`,
      weaponId: wid,
      x: 0,
      z: 1.5,
    });
    for (let i = 0; i < 3; i++) {
      ctx.world.pickups.push({
        id: `drop_${ctx.world.nextPickupId++}`,
        kind: 'coin',
        x: (i - 1) * 1.1,
        z: 0.9,
        vx: (i - 1) * 2.5,
        vz: 2.5,
        ageSec: 0,
        magnetized: false,
      });
    }
    ctx.sfx.playRoomClearFanfare();
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.room.pickup,
      0,
      0.5,
      -0.5,
      0,
      0xffe066,
      1.3,
      false,
      'CHEST_OPEN'
    );
    ctx.combatVfx.spawnDamageNumber({
      x: 0,
      y: 1.8,
      z: -0.5,
      text: 'Treasure!',
      color: '#FFE066',
      scale: 1.35,
    });
    ctx.emitHud();
    return;
  }

  if (target.kind === 'heal') {
    node.healUsed = true;
    p.hp = p.maxHp;
    p.armor = p.maxArmor;
    p.energy = p.maxEnergy;
    ctx.sfx.playPickup('heal_orb');
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.room.pickup,
      0,
      0.5,
      target.healZ,
      0,
      0x56ff8c,
      1.3,
      false,
      'HEAL_SPRING'
    );
    ctx.combatVfx.spawnDamageNumber({
      x: p.x,
      y: 1.9,
      z: p.z,
      text: 'Full Restore!',
      color: '#56FF8C',
      scale: 1.3,
    });
    ctx.emitHud();
    return;
  }

  ctx.shopModalOpen = true;
  ctx.input.clearHeld();
  ctx.emitHud();
}
