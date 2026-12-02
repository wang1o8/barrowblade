import * as THREE from 'three';
import { BIOMES } from '../../data/biomes';
import { BOSSES } from '../../data/bosses';
import { CHARACTERS, DEFAULT_CHARACTER_ID, LOBBY_HERO_SLOTS } from '../../data/characters';
import { LEVEL_ORDER } from '../../data/levels';
import { VFX_EFFECTS, getVfxTotalDurationMs } from '../../data/vfx';
import { WEAPONS } from '../../data/weapons';
import { getActiveWeaponId } from '../../game/simulation';
import {
  getActiveDungeon,
  getCurrentRunRoomNode,
  isDungeonBossGateLocked,
} from '../../systems/dungeon';
import type { RunHudInfo } from '../../ui/Minimap';
import type { VfxLabSnapshot } from '../../ui/VfxLabOverlay';
import { findNearestPickup, type EngineContext } from '../context';
import type { BossHudView, LobbyLabelView } from '../types';

export function buildLobbyLabels(ctx: EngineContext): LobbyLabelView[] {
  if (ctx.mode !== 'lobby') return [];
  const out: LobbyLabelView[] = [];
  const proj = new THREE.Vector3();
  for (const slot of LOBBY_HERO_SLOTS) {
    if (slot.id === ctx.world.player.characterId) continue;
    proj.set(slot.x, 2.0, slot.z).project(ctx.cameraRig.camera);
    if (proj.z >= -1 && proj.z <= 1) {
      const isUnlocked = slot.unlocked || ctx.toggles.unlockAllHeroes;
      out.push({
        id: slot.id,
        text: isUnlocked ? `${slot.name} (${slot.title})` : '?',
        screenX: (proj.x * 0.5 + 0.5) * ctx.viewW,
        screenY: (-proj.y * 0.5 + 0.5) * ctx.viewH,
        unlocked: isUnlocked,
      });
    }
  }
  proj.set(0, 2.3, -ctx.currentRoom.halfDepth + 0.9).project(ctx.cameraRig.camera);
  if (proj.z >= -1 && proj.z <= 1) {
    out.push({
      id: 'lobby_start_portal',
      text: 'Start Run',
      screenX: (proj.x * 0.5 + 0.5) * ctx.viewW,
      screenY: (-proj.y * 0.5 + 0.5) * ctx.viewH,
      unlocked: true,
      isPortal: true,
    });
  }
  return out;
}

export function getInteractPrompt(ctx: EngineContext): string | null {
  if (ctx.bossGateWarningTimer > 0) {
    return 'Boss gate locked — reveal the Boss Room on your minimap first!';
  }
  const p = ctx.world.player;
  if (ctx.mode === 'lobby') {
    for (const slot of LOBBY_HERO_SLOTS) {
      if (slot.id === p.characterId) continue;
      if (Math.hypot(p.x - slot.x, p.z - slot.z) <= 2.2) {
        const isUnlocked = slot.unlocked || ctx.toggles.unlockAllHeroes;
        return isUnlocked
          ? `R · Switch to ${slot.name} (${slot.title})`
          : 'Locked Hero';
      }
    }
    return null;
  }
  if (ctx.inSandboxRoom) return null;
  const node = getCurrentRunRoomNode(ctx.run);
  const rt = ctx.currentRoom.roomType;
  if (rt === 'treasure' && !node.chestOpened && Math.hypot(p.x, p.z + 0.5) <= 2.6) {
    return 'R · Open Treasure Chest';
  }
  const healZ = rt === 'hub' ? -4.5 : -0.5;
  if ((rt === 'heal' || rt === 'hub') && !node.healUsed && Math.hypot(p.x, p.z - healZ) <= 2.6) {
    return 'R · Drink from Healing Spring';
  }
  const shopX = rt === 'hub' ? -5.5 : 0;
  const shopZ = rt === 'hub' ? -1.5 : -1.8;
  if ((rt === 'shop' || rt === 'hub') && Math.hypot(p.x - shopX, p.z - shopZ) <= 2.8) {
    return 'R · Browse Peddler Shop';
  }
  return null;
}

export function getShopItems(
  ctx: EngineContext
): { index: number; name: string; cost: number; desc: string; bought: boolean }[] {
  if (ctx.inSandboxRoom) return [];
  const node = getCurrentRunRoomNode(ctx.run);
  const bought = node.shopPurchasedIndices;
  return [
    { index: 0, name: 'Heart Vessel', cost: 20, desc: '+1 Max Hp & +1 Hp', bought: bought.includes(0) },
    { index: 1, name: 'Iron Plate', cost: 12, desc: '+1 Armor', bought: bought.includes(1) },
    { index: 2, name: 'Mystery Armament', cost: 25, desc: 'Drops a random weapon', bought: bought.includes(2) },
  ];
}

export function buildBossHudView(ctx: EngineContext): BossHudView | null {
  const b = ctx.world.boss;
  if (!b || b.state === 'dead') return null;
  const def = BOSSES[b.defId] ?? BOSSES.bramble_warden;
  const atk = b.activeAttackId ? def.attacks[b.activeAttackId] : null;
  return {
    name: b.name,
    title: b.title,
    hp: Math.round(b.hp),
    maxHp: b.maxHp,
    phase: b.phase,
    posture: Math.round(b.posture),
    maxPosture: b.maxPosture,
    state: b.state,
    beat: b.beat,
    activeAttackName: atk ? atk.name : null,
    fightTimeSec: Number(b.fightTimeSec.toFixed(1)),
    totalDamageTaken: b.totalDamageTaken,
    damageBySource: { ...b.damageBySource },
    bossHitLog: b.bossHitLog.map((h) => ({ ...h })),
  };
}

export function buildRunHudInfo(ctx: EngineContext): RunHudInfo | null {
  if (ctx.inSandboxRoom) return null;
  const dungeon = getActiveDungeon(ctx.run);
  const rooms = dungeon.roomOrder.map((id) => {
    const r = dungeon.rooms[id];
    return {
      id: r.id,
      gx: r.gx,
      gz: r.gz,
      roomType: r.roomType,
      visited: r.visited,
      revealed: r.revealed,
      cleared: r.cleared,
      doors: { ...r.doors },
      secretDoors: { ...r.secretDoors },
    };
  });
  const roomsVisited = rooms.filter((r) => r.visited).length;
  return {
    seed: ctx.run.seedStr,
    levelIndex: ctx.run.levelIndex,
    biomeName: BIOMES[ctx.run.biomeId].name,
    dungeonIndex: ctx.run.currentDungeonIndex,
    inHub: ctx.run.inHub,
    currentRoomId: ctx.run.currentRoomId,
    roomsVisited,
    totalRooms: rooms.length,
    rooms,
    bossGateLocked: isDungeonBossGateLocked(ctx.run),
  };
}

export function buildVfxLabSnapshot(ctx: EngineContext): VfxLabSnapshot {
  const spec = VFX_EFFECTS[ctx.vfxLabSelectedId] ?? VFX_EFFECTS.parry;
  const active = ctx.vfxManager.getActiveSlotInfo(0);
  const budget = ctx.vfxManager.getBudgetState();
  return {
    selectedEffectId: ctx.vfxLabSelectedId,
    playing: ctx.vfxLabPlaying,
    loop: ctx.vfxLabLoop,
    speed: ctx.vfxLabSpeed,
    elapsedMs: active ? active.elapsedMs : 0,
    totalMs: active ? active.totalMs : getVfxTotalDurationMs(spec),
    currentBeat: active ? active.currentBeat : 'buildup',
    bloomEnabled: ctx.vfxPipeline.bloomSettings.enabled,
    bloomSupported: ctx.vfxPipeline.bloomSupported,
    depthSoftEnabled: ctx.vfxPipeline.depthSoftEnabled,
    depthSupported: ctx.vfxPipeline.depthSupported,
    tier: budget.tier,
    vfxDrawCalls: ctx.vfxManager.getActiveDrawCalls(),
    vfxDrawCallBudget: budget.drawCallBudget,
    particleCount: ctx.particles.getActiveCount(),
    downgradeStage: budget.downgradeStage,
    frameMs: ctx.smoothedFrameMs || 16.6,
    telegraphScrub: ctx.vfxLabTelegraphScrub,
    telegraphShape: ctx.vfxLabTelegraphShape,
  };
}

export function emitHudSnapshot(ctx: EngineContext): void {
  const player = ctx.world.player;
  const activeWepId = getActiveWeaponId(player);
  const weapon = WEAPONS[activeWepId] ?? WEAPONS.bare_hands;
  const step = weapon.comboSteps[player.comboStep] ?? weapon.comboSteps[0];
  const biome = BIOMES[ctx.currentRoom.biomeId];
  const charDef = CHARACTERS[player.characterId] ?? CHARACTERS[DEFAULT_CHARACTER_ID];
  const nearest = findNearestPickup(ctx);
  const aliveEnemies = ctx.world.enemies.filter((e) => e.aiState !== 'dead').length;

  ctx.callbacks.onHudChange({
    mode: ctx.mode,
    characterId: charDef.id,
    characterName: charDef.name,
    hp: Math.round(player.hp),
    maxHp: player.maxHp,
    armor: Math.round(player.armor),
    maxArmor: player.maxArmor,
    armorRegenActive: player.armorRegenActive,
    armorBreakFlash: player.armorBreakFlashTimer > 0,
    energy: Math.round(player.energy),
    maxEnergy: player.maxEnergy,
    weaponId: weapon.id,
    weaponName: weapon.name,
    weaponSlots: [player.weaponSlots[0], player.weaponSlots[1]],
    activeSlotIndex: player.activeSlotIndex,
    comboStep: player.comboStep,
    comboStepName: step.name,
    attackPhase: player.attackPhase,
    guardActive: player.guardHeld,
    parryActive: player.parryWindowTimer > 0,
    counterBuffSec: Number(player.counterBuffTimer.toFixed(1)),
    spellflowSec: Number(player.spellflowTimer.toFixed(1)),
    dashName: charDef.dash.name,
    dashReady: player.dashCooldownTimer <= 0,
    dashCooldown: Number(player.dashCooldownTimer.toFixed(1)),
    skillQName: charDef.skillQ.name,
    skillQCooldown: Number(player.skillQCooldown.toFixed(1)),
    skillQMaxCooldown: charDef.skillQ.cooldownSec,
    skillEName: charDef.skillE.name,
    skillECooldown: Number(player.skillECooldown.toFixed(1)),
    skillEMaxCooldown: charDef.skillE.cooldownSec,
    nearbyPickupWeaponName: nearest ? WEAPONS[nearest.weaponId]?.name ?? null : null,
    pendingWeaponCompare: player.pendingWeaponPickup
      ? {
          pickupId: player.pendingWeaponPickup.pickupId,
          activeWeaponId: activeWepId,
          newWeaponId: player.pendingWeaponPickup.weaponId,
        }
      : null,
    currentDps: Math.round(ctx.world.currentDps),
    peakDps: Math.round(ctx.world.peakDps),
    lastHitDamage: ctx.world.lastHitDamage,
    muted: ctx.sfx.isMuted(),
    coins: player.coins,
    roomId: ctx.currentRoom.id,
    roomName: ctx.currentRoom.name,
    biomeName: biome.name,
    isCombatRoom: Boolean(ctx.currentRoom.isCombatRoom),
    encounterStatus: ctx.world.encounter.status,
    waveNumber: ctx.world.encounter.currentWaveIndex + 1,
    totalWaves: ctx.world.encounter.totalWaves,
    enemiesRemaining: aliveEnemies + ctx.world.pendingSpawns.length,
    clearBannerSec: Number(ctx.world.encounter.clearBannerTimer.toFixed(1)),
    wipePhase: ctx.wipePhase,
    fullMapOpen: ctx.fullMapOpen,
    interactPrompt: getInteractPrompt(ctx),
    shopModalOpen: ctx.shopModalOpen,
    shopItems: getShopItems(ctx),
    boss: buildBossHudView(ctx),
    levelCompleteOpen: ctx.levelCompleteOpen,
    levelNumber: ctx.run.levelIndex,
    totalLevels: LEVEL_ORDER.length,
    levelBossName: BOSSES[ctx.run.bossId]?.name ?? 'Boss',
    levelStats: {
      timeSec: Number(ctx.world.simTimeSec.toFixed(1)),
      kills: ctx.world.runKills,
      damageTaken: ctx.world.runDamageTaken,
      parries: ctx.world.runParries,
    },
    hasSave: ctx.hasSave,
    settings: {
      muted: ctx.sfx.isMuted(),
      shakeEnabled: ctx.tuners.shakeEnabled,
      showDamageNumbers: ctx.showDamageNumbers,
    },
    lobbyLabels: buildLobbyLabels(ctx),
    lobbyHeroCard: ctx.lobbyHeroCard,
    run: ctx.inSandboxRoom || ctx.mode === 'lobby' || ctx.mode === 'title' ? null : buildRunHudInfo(ctx),
    vfxLab: ctx.mode === 'vfxlab' ? buildVfxLabSnapshot(ctx) : null,
  });
}
