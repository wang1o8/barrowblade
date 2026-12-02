import {
  CHARACTERS,
  CHARACTER_ORDER,
  DEFAULT_CHARACTER_ID,
  LOBBY_HERO_SLOTS,
  type LobbyHeroSlot,
} from '../../data/characters';
import { LOBBY_HUB_ROOM } from '../../data/rooms';
import { EVENT_TO_VFX } from '../../data/vfx';
import {
  createSimulationWorld,
  swapPlayerCharacter,
} from '../../game/simulation';
import type { EngineContext } from '../context';
import { resetRun } from './run';

function findNearbyLobbySlot(ctx: EngineContext): LobbyHeroSlot | null {
  const p = ctx.world.player;
  for (const slot of LOBBY_HERO_SLOTS) {
    if (slot.id === p.characterId) continue;
    if (Math.hypot(p.x - slot.x, p.z - slot.z) <= 2.2) {
      return slot;
    }
  }
  return null;
}

export function openCharacterSelect(ctx: EngineContext): void {
  ctx.setMode('char_select');
}

export function closeCharacterSelect(ctx: EngineContext): void {
  ctx.setMode('title');
}

export function selectCharacter(ctx: EngineContext, characterId: string): void {
  if (!CHARACTERS[characterId]) return;
  ctx.selectedCharacterId = characterId;
  swapPlayerCharacter(ctx.world, characterId);
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function swapCharacterLive(ctx: EngineContext): void {
  const idx = CHARACTER_ORDER.indexOf(ctx.world.player.characterId);
  const nextId = CHARACTER_ORDER[(idx + 1) % CHARACTER_ORDER.length];
  ctx.selectedCharacterId = nextId;
  swapPlayerCharacter(ctx.world, nextId);
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}

export function enterLobby(ctx: EngineContext): void {
  ctx.sfx.unlock();
  ctx.inSandboxRoom = false;
  ctx.fullMapOpen = false;
  ctx.shopModalOpen = false;
  ctx.levelCompleteOpen = false;
  ctx.lobbyHeroCard = null;
  ctx.lobbyHeroCardTimer = 0;
  ctx.currentRoom = LOBBY_HUB_ROOM;
  ctx.world = createSimulationWorld(LOBBY_HUB_ROOM, ctx.selectedCharacterId);
  ctx.rebuildVisuals();
  ctx.lastAimAngle = ctx.world.player.facingAngle;
  ctx.cameraRig.snapToPlayer(ctx.world.player.x, ctx.world.player.z);
  ctx.setMode('lobby');
}

export function startRunFromLobby(ctx: EngineContext): void {
  ctx.sfx.unlock();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('barrowblade_save_v1', '1');
      ctx.hasSave = true;
    }
  } catch {
    // Ignore storage errors
  }
  ctx.inSandboxRoom = false;
  ctx.fullMapOpen = false;
  ctx.lobbyHeroCard = null;
  resetRun(ctx);
  ctx.cameraRig.snapToPlayer(ctx.world.player.x, ctx.world.player.z);
  ctx.setMode('playing');
}

export function returnToTitle(ctx: EngineContext): void {
  ctx.inSandboxRoom = false;
  ctx.fullMapOpen = false;
  ctx.levelCompleteOpen = false;
  ctx.currentRoom = LOBBY_HUB_ROOM;
  ctx.world = createSimulationWorld(LOBBY_HUB_ROOM, ctx.selectedCharacterId);
  ctx.rebuildVisuals();
  ctx.setMode('title');
}

export function getLobbyInteractPrompt(ctx: EngineContext): string | null {
  const slot = findNearbyLobbySlot(ctx);
  if (!slot) return null;
  const isUnlocked = slot.unlocked || ctx.toggles.unlockAllHeroes;
  return isUnlocked ? `R · Switch to ${slot.name} (${slot.title})` : 'Locked Hero';
}

export function handleLobbyInteract(ctx: EngineContext): void {
  const slot = findNearbyLobbySlot(ctx);
  if (!slot) return;
  const p = ctx.world.player;
  const isUnlocked = slot.unlocked || ctx.toggles.unlockAllHeroes;
  if (!isUnlocked) {
    ctx.combatVfx.spawnDamageNumber({
      x: slot.x,
      y: 1.9,
      z: slot.z,
      text: 'Locked Hero',
      color: '#C8BEAA',
      scale: 1.0,
    });
    return;
  }
  const targetCharId = CHARACTERS[slot.id] ? slot.id : DEFAULT_CHARACTER_ID;
  ctx.selectedCharacterId = targetCharId;
  swapPlayerCharacter(ctx.world, targetCharId);
  const cdef = CHARACTERS[targetCharId];
  ctx.sfx.playWeaponSwap();
  ctx.vfxManager.trigger(
    EVENT_TO_VFX.room.pickup,
    p.x,
    0.5,
    p.z,
    0,
    0x4ce8ff,
    1.15,
    false,
    'LOBBY_HERO_SWAP'
  );
  ctx.lobbyHeroCard = {
    id: cdef.id,
    name: cdef.name,
    title: cdef.title,
    dashName: cdef.dash.name,
    skillQName: cdef.skillQ.name,
    skillEName: cdef.skillE.name,
    passiveName: cdef.passiveName,
    passiveSummary: cdef.passiveSummary,
  };
  ctx.lobbyHeroCardTimer = 4.5;
  ctx.emitHud();
  if (ctx.debugOpen) ctx.emitDebug();
}
