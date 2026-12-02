import * as THREE from 'three';
import { createCameraRig, type CameraRig } from '../core/camera';
import { InputManager } from '../core/input';
import { createRenderLoop, detectSoftwareWebGL, type LoopController } from '../core/loop';
import { hashStringSeed } from '../core/math';
import {
  FIXED_DT,
  advanceTime,
  createTimeState,
  getEffectiveTimeScale,
  triggerSlowMo,
  type TimeState,
} from '../core/time';
import { BIOMES } from '../data/biomes';
import { LEVEL_ORDER } from '../data/levels';
import {
  CHARACTERS,
  CHARACTER_ORDER,
  DEFAULT_CHARACTER_ID,
  LOBBY_HERO_SLOTS,
} from '../data/characters';
import { TRAINING_DUMMIES } from '../data/dummies';
import { ENEMIES, type EnemyArchetypeId } from '../data/enemies';
import {
  LOBBY_HUB_ROOM,
  PHASE1_TEST_ROOM,
  ROOM_REGISTRY,
  type DoorSide,
  type RoomTemplate,
} from '../data/rooms';
import { BOSSES } from '../data/bosses';
import { WEAPONS, RACK_WEAPON_IDS } from '../data/weapons';
import {
  createBossVisualRig,
  type BossVisualRig,
} from '../entities/boss';
import {
  createHubNode,
  generateRunState,
  getActiveDungeon,
  getCurrentRunRoomNode,
  getDoorSpawnPosition,
  getOppositeDoor,
  isDungeonBossGateLocked,
  markRoomVisitedAndRevealNeighbors,
  validateSafePathBetweenDoors,
  type RunState,
} from '../systems/dungeon';
import type { RunHudInfo } from '../ui/Minimap';
import { createDummyVisualRig, type DummyVisualRig } from '../entities/dummy';
import { createEnemyVisualRig, type EnemyVisualRig } from '../entities/enemy';
import { createPlayerVisualRig, type PlayerVisualRig } from '../entities/player';
import { SoundSynth } from '../systems/audio/sfx';
import type { DashDirMode } from '../systems/combat/dash';
import {
  createCameraShakeState,
  loadCombatTuners,
  resetCombatTuners,
  saveCombatTuners,
  stepCameraShake,
  triggerCameraShake,
  type CameraShakeState,
  type CombatFeelTuners,
  type DefenseEventLogEntry,
  type HitLogEntry,
  type WeaponTunerOverride,
} from '../systems/combat/feel';
import {
  createConfiguredRenderer,
  createVfxRenderPipeline,
  setupSceneLighting,
  type BloomSettings,
  type PerfOptions,
  type SceneLightingRig,
  type VfxRenderPipeline,
} from '../systems/render/rendererSetup';
import {
  createVfxTextureAtlas,
  type VfxTextureAtlas,
} from '../systems/vfx/kit/ProceduralVfxTextures';
import { buildRoomScene, type BuiltRoom } from '../systems/render/roomBuilder';
import { CombatVfxPool } from '../systems/vfx/combatVfx';
import { ParticlePool } from '../systems/vfx/particlePool';
import {
  VfxManager,
  computeGuardBlockTransform,
  type VfxEventLogEntry,
} from '../systems/vfx/vfxManager';
import {
  detectMobileDevice,
  type VfxBudgetState,
  type VfxQualityTier,
} from '../systems/vfx/budget';
import {
  EVENT_TO_VFX,
  MAX_HOLD_MS,
  MIN_HOLD_MS,
  VFX_EFFECTS,
  getVfxTotalDurationMs,
} from '../data/vfx';
import type { ParryCueLogEntry } from '../systems/vfx/telegraphPass';
import type { VfxLabSnapshot } from '../ui/VfxLabOverlay';
import {
  createSimulationWorld,
  forceBossPhase,
  getActiveWeaponId,
  killBossDebug,
  resolveWeaponCompare,
  spawnBossInWorld,
  spawnDebugWave as simSpawnDebugWave,
  stepWorldSimulation,
  swapPlayerCharacter,
  switchWorldRoom,
  triggerBossBreak,
  type SimulationWorld,
} from '../game/simulation';

const _vfxAnchorTmp = new THREE.Vector3();

import type { EngineContext } from './context';
import {
  type BossHudView,
  type DebugSnapshot,
  type DebugToggles,
  type GameEngineCallbacks,
  type GameModeState,
  type HudSnapshot,
  type LobbyHeroCardView,
  type LobbyLabelView,
  type WeaponCompareView,
} from './types';

export type {
  BossHudView,
  DebugSnapshot,
  DebugToggles,
  GameEngineCallbacks,
  GameModeState,
  HudSnapshot,
  LobbyHeroCardView,
  LobbyLabelView,
  WeaponCompareView,
};
export class GameEngine {
  private readonly ctx: EngineContext;
  private readonly loop: LoopController;
  private readonly resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    callbacks: GameEngineCallbacks,
    initialSeed = 'barrow-0104',
    autostart = false
  ) {
    const seedStr = initialSeed;
    const seedNum = hashStringSeed(initialSeed);
    const run = generateRunState(seedStr, 1);
    const tuners = loadCombatTuners();
    const shake = createCameraShakeState();
    let hasSave = false;
    try {
      if (typeof localStorage !== 'undefined') {
        hasSave = Boolean(localStorage.getItem('barrowblade_save_v1'));
      }
    } catch {
      // Ignore storage errors
    }

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createConfiguredRenderer(container, isSoftwareGl);
    const scene = new THREE.Scene();

    const viewW = container.clientWidth || window.innerWidth;
    const viewH = container.clientHeight || window.innerHeight;
    const cameraRig = createCameraRig(viewW / Math.max(1, viewH));

    const biome = BIOMES[LOBBY_HUB_ROOM.biomeId];
    const lighting = setupSceneLighting(scene, renderer, biome, isSoftwareGl);
    const envTexture = lighting.envTexture;

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const roomVisual = buildRoomScene(LOBBY_HUB_ROOM, biome, seedNum, maxAniso);
    scene.add(roomVisual.group);

    const selectedCharacterId = DEFAULT_CHARACTER_ID;
    const world = createSimulationWorld(LOBBY_HUB_ROOM, selectedCharacterId);
    const playerVisual = createPlayerVisualRig(biome);
    scene.add(playerVisual.root);

    const dummyVisuals: DummyVisualRig[] = [];
    for (const dSim of world.dummies) {
      const rig = createDummyVisualRig(dSim, biome);
      dummyVisuals.push(rig);
      scene.add(rig.root);
    }

    const vfxPipeline = createVfxRenderPipeline(
      renderer,
      scene,
      cameraRig.camera,
      isSoftwareGl
    );
    const vfxAtlas = createVfxTextureAtlas(false);
    const particles = new ParticlePool(
      scene,
      96,
      vfxPipeline.depthShared,
      vfxAtlas
    );
    vfxPipeline.registerDepthHiddenObject(particles.getMesh());
    const vfxManager = new VfxManager(
      scene,
      particles,
      vfxPipeline,
      vfxAtlas,
      detectMobileDevice()
    );
    vfxManager.setCamera(cameraRig.camera);
    const combatVfx = new CombatVfxPool(scene, container);
    const sfx = new SoundSynth();
    const time = createTimeState();

    const input = new InputManager(container, {
      onToggleDebug: () => {
        this.ctx.debugOpen = !this.ctx.debugOpen;
        this.ctx.callbacks.onToggleDebug();
        if (this.ctx.debugOpen) this.emitDebugSnapshot();
      },
      onTogglePause: () => {
        if (this.ctx.mode === 'playing') {
          if (this.ctx.world.player.pendingWeaponPickup) {
            resolveWeaponCompare(this.ctx.world, false);
            this.emitHudSnapshot();
            return;
          }
          this.setMode('paused');
        } else if (this.ctx.mode === 'paused') {
          this.setMode('playing');
        } else if (this.ctx.mode === 'char_select') {
          this.setMode('title');
        }
      },
      onToggleMute: () => {
        this.ctx.sfx.toggleMute();
        this.emitHudSnapshot();
      },
      onToggleMap: () => {
        if (this.ctx.mode === 'playing' && !this.ctx.inSandboxRoom) {
          this.ctx.fullMapOpen = !this.ctx.fullMapOpen;
          this.emitHudSnapshot();
        }
      },
      onTitleConfirm: () => {
        if (this.ctx.mode === 'title' || this.ctx.mode === 'char_select') {
          this.enterLobby();
        }
      },
    });

    this.ctx = {
      container,
      callbacks,
      isSoftwareGl,
      renderer,
      scene,
      cameraRig,
      input,
      sfx,
      roomVisual,
      playerVisual,
      dummyVisuals,
      enemyVisuals: new Map(),
      bossVisual: null,
      vfxPipeline,
      vfxAtlas,
      particles,
      vfxManager,
      vfxLabSelectedId: 'parry',
      vfxLabPlaying: true,
      vfxLabLoop: true,
      vfxLabSpeed: 1,
      vfxLabPrevMode: 'lobby',
      vfxLabLastWarnedKey: '',
      legacyVfxCallsThisFrame: 0,
      enemyPrevStates: new Map(),
      bossPrevAttackKey: '',
      cryptAmbientTimer: 0,
      hazardsEnabledDebug: true,
      vfxLabTelegraphScrub: 0,
      vfxLabTelegraphShape: 'cone',
      combatVfx,
      time,
      lighting,
      envTexture,
      shake,
      tuners,
      toggles: {
        forceParryWindowVisible: false,
        showHitboxes: false,
        showTelegraphs: false,
        showAiDebug: false,
        showRoomGraphOverlay: false,
        unlockAllHeroes: false,
      },
      currentRoom: LOBBY_HUB_ROOM,
      run,
      inSandboxRoom: false,
      fullMapOpen: false,
      shopModalOpen: false,
      levelCompleteOpen: false,
      showDamageNumbers: true,
      hasSave,
      lobbyHeroCardTimer: 0,
      lobbyHeroCard: null,
      bossGateWarningTimer: 0,
      wipePhase: 'none',
      wipeTimer: 0,
      pendingTransition: null,
      seedStr,
      seedNum,
      selectedCharacterId,
      mode: 'title',
      world,
      debugOpen: false,
      hudThrottleAccum: 0,
      debugThrottleAccum: 0,
      fpsAccum: 0,
      fpsFrames: 0,
      smoothedFps: 60,
      smoothedFrameMs: 16.6,
      lastAimAngle: PHASE1_TEST_ROOM.playerSpawn.facingAngle,
      viewW,
      viewH,
      emitHud: () => this.emitHudSnapshot(),
      emitDebug: () => this.emitDebugSnapshot(),
      setMode: (next) => this.setMode(next),
      syncAllVisuals: (alpha, realDt) => this.syncAllVisuals(alpha, realDt),
      rebuildVisuals: () => this.rebuildVisualsForCurrentWorld(),
    };

    this.resizeObserver = new ResizeObserver(() => {
      this.ctx.viewW = this.ctx.container.clientWidth || window.innerWidth;
      this.ctx.viewH = this.ctx.container.clientHeight || window.innerHeight;
      this.ctx.cameraRig.setAspect(this.ctx.viewW, this.ctx.viewH);
      this.ctx.renderer.setSize(this.ctx.viewW, this.ctx.viewH);
      this.ctx.vfxPipeline.resize(this.ctx.viewW, this.ctx.viewH);
    });
    this.resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, cameraRig.camera);
    }

    const isVfxLabUrl =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).has('vfxlab');

    if (isVfxLabUrl) {
      this.enterVfxLab();
    } else if (autostart) {
      this.startGame();
    } else {
      this.setMode('title');
      this.syncAllVisuals(1, 0.016);
    }

    this.loop = createRenderLoop(renderer, isSoftwareGl, this.onFrame);
    this.loop.start();
  }
  private syncUnifiedTelegraphs(): void {
    const tp = this.ctx.vfxManager.telegraphPass;
    tp.beginFrame(this.ctx.time.elapsedReal);

    if (this.ctx.mode === 'vfxlab') {
      const p = this.ctx.vfxLabTelegraphScrub;
      if (p > 0.005) {
        const remMs = (1 - p) * 600;
        if (this.ctx.vfxLabTelegraphShape === 'circle') {
          tp.pushCircle(0, 0, 2.4, p, remMs);
        } else if (this.ctx.vfxLabTelegraphShape === 'line') {
          tp.pushLine(0, 0, 0, 4.5, 1.3, p, remMs);
        } else {
          tp.pushCone(0, 0, 0, 3.0, Math.PI * 0.55, p, remMs);
        }
        if (remMs <= 120) {
          tp.pushParryCue('vfxlab_dummy', 0.4, 1.1, 0, remMs, this.ctx.time.elapsedReal);
        }
      }
      tp.commit();
      return;
    }

    for (const d of this.ctx.world.dummies) {
      if (d.attacksWithTelegraph && d.aiState === 'telegraph') {
        const dur = Math.max(0.01, d.telegraphDuration);
        const p = Math.max(0, Math.min(1, 1 - d.aiTimer / dur));
        const remMs = Math.max(0, d.aiTimer * 1000);
        tp.pushCircle(d.x, d.z, 2.3, p, remMs);
        if (remMs <= 120) {
          tp.pushParryCue(d.id, d.x, 1.35, d.z, remMs, this.ctx.world.simTimeSec);
        }
      }
    }

    for (const e of this.ctx.world.enemies) {
      if (e.aiState === 'windup') {
        const def = ENEMIES[e.archetypeId];
        const atk =
          def.attackList.find((a) => a.id === e.activeAttackId) ?? def.attackList[0];
        const dur = Math.max(0.01, e.telegraphDuration);
        const p = Math.max(0, Math.min(1, 1 - e.aiTimer / dur));
        const remMs = Math.max(0, e.aiTimer * 1000);
        if (e.telegraphShape === 'circle') {
          tp.pushCircle(e.x, e.z, atk.widthOrAngle, p, remMs);
        } else if (e.telegraphShape === 'line') {
          tp.pushLine(e.x, e.z, e.telegraphAngle, atk.range, atk.widthOrAngle * 2, p, remMs);
        } else {
          tp.pushCone(
            e.x,
            e.z,
            e.telegraphAngle,
            atk.range,
            (atk.widthOrAngle * Math.PI) / 180,
            p,
            remMs
          );
        }
        if (remMs <= 120 && e.telegraphShape !== 'circle') {
          tp.pushParryCue(
            e.id,
            e.x + Math.cos(e.telegraphAngle) * 0.55,
            1.05,
            e.z + Math.sin(e.telegraphAngle) * 0.55,
            remMs,
            this.ctx.world.simTimeSec
          );
        }
      }
    }

    const b = this.ctx.world.boss;
    if (
      b &&
      b.state === 'attack' &&
      (b.beat === 'telegraph' || b.beat === 'hold' || this.ctx.toggles.showTelegraphs)
    ) {
      const def = BOSSES[b.defId] ?? BOSSES.bramble_warden;
      const atk = b.activeAttackId ? def.attacks[b.activeAttackId] : null;
      const dur = Math.max(0.01, (atk?.beats.telegraphMs ?? 680) / 1000);
      const remMs = b.beat === 'hold' ? 60 : Math.max(0, b.beatTimer * 1000);
      const p = b.beat === 'hold' ? 1.0 : Math.max(0, Math.min(1, 1 - b.beatTimer / dur));
      if (b.telegraphZones.length > 0) {
        for (const z of b.telegraphZones) {
          tp.pushCircle(z.x, z.z, z.radius, p, remMs);
        }
      } else if (atk) {
        if (atk.telegraphShape === 'line') {
          tp.pushLine(b.x, b.z, b.telegraphAngle, atk.range, atk.widthOrAngle * 2, p, remMs);
        } else if (atk.telegraphShape === 'cone') {
          tp.pushCone(
            b.x,
            b.z,
            b.telegraphAngle,
            atk.range,
            (atk.widthOrAngle * Math.PI) / 180,
            p,
            remMs
          );
        }
      }
      if (
        (b.beat === 'hold' || remMs <= 120) &&
        atk &&
        (atk.id === 'root_slam' ||
          atk.id === 'vine_sweep' ||
          atk.id === 'seed_barrage' ||
          atk.id === 'rolling_root_charge')
      ) {
        tp.pushParryCue(
          b.id,
          b.x + Math.cos(b.telegraphAngle) * 1.35,
          1.75,
          b.z + Math.sin(b.telegraphAngle) * 1.35,
          remMs,
          this.ctx.world.simTimeSec
        );
      }
    }

    tp.commit();
  }

  public setDebugOpen(open: boolean): void {
    this.ctx.debugOpen = open;
    if (open) this.emitDebugSnapshot();
  }

  public getMode(): GameModeState {
    return this.ctx.mode;
  }

  public openCharacterSelect(): void {
    this.setMode('char_select');
  }

  public closeCharacterSelect(): void {
    this.setMode('title');
  }

  public selectCharacter(characterId: string): void {
    if (!CHARACTERS[characterId]) return;
    this.ctx.selectedCharacterId = characterId;
    swapPlayerCharacter(this.ctx.world, characterId);
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public swapCharacterLive(): void {
    const idx = CHARACTER_ORDER.indexOf(this.ctx.world.player.characterId);
    const nextId = CHARACTER_ORDER[(idx + 1) % CHARACTER_ORDER.length];
    this.ctx.selectedCharacterId = nextId;
    swapPlayerCharacter(this.ctx.world, nextId);
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public resolvePendingWeaponCompare(replaceActiveSlot: boolean): void {
    const replaced = resolveWeaponCompare(this.ctx.world, replaceActiveSlot);
    if (replaced) {
      this.ctx.sfx.playWeaponSwap();
    }
    this.ctx.input.clearHeld();
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public updateTuners(patch: Partial<CombatFeelTuners>): void {
    this.ctx.tuners = { ...this.ctx.tuners, ...patch };
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public updateWeaponTuner(weaponId: string, patch: Partial<WeaponTunerOverride>): void {
    const prev = this.ctx.tuners.weaponTuners[weaponId] ?? {
      damageMult: 1.0,
      fireRateMult: 1.0,
      hitstopTier: 'medium' as const,
      knockbackMult: 1.0,
    };
    this.ctx.tuners = {
      ...this.ctx.tuners,
      weaponTuners: {
        ...this.ctx.tuners.weaponTuners,
        [weaponId]: { ...prev, ...patch },
      },
    };
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public saveTuners(): void {
    saveCombatTuners(this.ctx.tuners);
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public loadTuners(): void {
    this.ctx.tuners = loadCombatTuners();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public resetTuners(): void {
    this.ctx.tuners = resetCombatTuners();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public updateDebugToggles(patch: Partial<DebugToggles>): void {
    this.ctx.toggles = { ...this.ctx.toggles, ...patch };
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public updateSettings(patch: Partial<{ muted: boolean; shakeEnabled: boolean; showDamageNumbers: boolean }>): void {
    if (patch.muted !== undefined) this.ctx.sfx.setMuted(patch.muted);
    if (patch.shakeEnabled !== undefined) {
      this.ctx.tuners = { ...this.ctx.tuners, shakeEnabled: patch.shakeEnabled };
    }
    if (patch.showDamageNumbers !== undefined) {
      this.ctx.showDamageNumbers = patch.showDamageNumbers;
    }
    this.emitHudSnapshot();
  }

  public enterLobby(): void {
    this.ctx.sfx.unlock();
    this.ctx.inSandboxRoom = false;
    this.ctx.fullMapOpen = false;
    this.ctx.shopModalOpen = false;
    this.ctx.levelCompleteOpen = false;
    this.ctx.lobbyHeroCard = null;
    this.ctx.lobbyHeroCardTimer = 0;
    this.ctx.currentRoom = LOBBY_HUB_ROOM;
    this.ctx.world = createSimulationWorld(LOBBY_HUB_ROOM, this.ctx.selectedCharacterId);
    this.rebuildVisualsForCurrentWorld();
    this.ctx.lastAimAngle = this.ctx.world.player.facingAngle;
    this.ctx.cameraRig.snapToPlayer(this.ctx.world.player.x, this.ctx.world.player.z);
    this.setMode('lobby');
  }

  public startRunFromLobby(): void {
    this.ctx.sfx.unlock();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('barrowblade_save_v1', '1');
        this.ctx.hasSave = true;
      }
    } catch {
      // Ignore storage errors
    }
    this.ctx.inSandboxRoom = false;
    this.ctx.fullMapOpen = false;
    this.ctx.lobbyHeroCard = null;
    this.resetRun();
    this.ctx.cameraRig.snapToPlayer(this.ctx.world.player.x, this.ctx.world.player.z);
    this.setMode('playing');
  }

  private setMode(next: GameModeState): void {
    this.ctx.mode = next;
    document.body.dataset.state = next;
    this.ctx.input.clearHeld();
    this.ctx.roomVisual.setPreviewPedestalVisible(next === 'char_select', 0, 4.5);
    if (next !== 'playing' && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public startGame(): void {
    this.ctx.sfx.unlock();
    this.ctx.inSandboxRoom = false;
    this.ctx.fullMapOpen = false;
    this.resetRun();
    this.ctx.cameraRig.snapToPlayer(this.ctx.world.player.x, this.ctx.world.player.z);
    this.setMode('playing');
  }

  public resumeGame(): void {
    if (this.ctx.mode === 'paused') {
      this.setMode('playing');
    }
  }

  public toggleFullMap(): void {
    if (this.ctx.mode === 'playing' && !this.ctx.inSandboxRoom) {
      this.ctx.fullMapOpen = !this.ctx.fullMapOpen;
      this.emitHudSnapshot();
    }
  }

  public switchRoom(roomId: string): void {
    const nextRoom = ROOM_REGISTRY[roomId];
    if (!nextRoom) return;
    this.ctx.inSandboxRoom = true;
    this.ctx.fullMapOpen = false;
    this.ctx.currentRoom = nextRoom;
    switchWorldRoom(this.ctx.world, nextRoom);
    this.rebuildVisualsForCurrentWorld();
    this.ctx.lastAimAngle = this.ctx.world.player.facingAngle;
    this.ctx.cameraRig.snapToPlayer(this.ctx.world.player.x, this.ctx.world.player.z);
    if (nextRoom.isCombatRoom) {
      this.ctx.sfx.playGateSlam(true);
    }
    this.syncAllVisuals(1, 0.016);
    if (this.ctx.mode !== 'playing') {
      this.setMode('playing');
    } else {
      this.emitHudSnapshot();
      if (this.ctx.debugOpen) this.emitDebugSnapshot();
    }
  }

  public teleportToRunRoom(roomId: string): void {
    this.ctx.inSandboxRoom = false;
    this.ctx.fullMapOpen = false;
    if (roomId === 'hub') {
      this.enterHubImmediate(this.ctx.run.currentDungeonIndex === 3 ? 2 : this.ctx.run.currentDungeonIndex);
    } else {
      this.enterRunRoomImmediate(roomId);
    }
    if (this.ctx.mode !== 'playing') this.setMode('playing');
    else {
      this.emitHudSnapshot();
      if (this.ctx.debugOpen) this.emitDebugSnapshot();
    }
  }

  public advanceToNextDungeon(): void {
    this.ctx.inSandboxRoom = false;
    this.ctx.fullMapOpen = false;
    const nextIdx = this.ctx.run.inHub
      ? this.ctx.run.currentDungeonIndex
      : (Math.min(3, this.ctx.run.currentDungeonIndex + 1) as 1 | 2 | 3);
    this.ctx.run.inHub = false;
    this.ctx.run.currentDungeonIndex = nextIdx;
    const dungeon = getActiveDungeon(this.ctx.run);
    this.enterRunRoomImmediate(dungeon.startRoomId);
    if (this.ctx.mode !== 'playing') this.setMode('playing');
    else {
      this.emitHudSnapshot();
      if (this.ctx.debugOpen) this.emitDebugSnapshot();
    }
  }

  public teleportToBossRoom(): void {
    this.ctx.inSandboxRoom = false;
    this.ctx.fullMapOpen = false;
    this.ctx.run.inHub = false;
    this.ctx.run.currentDungeonIndex = 3;
    const d3 = getActiveDungeon(this.ctx.run);
    this.enterRunRoomImmediate(d3.finalRoomId);
    if (this.ctx.mode !== 'playing') this.setMode('playing');
    else {
      this.emitHudSnapshot();
      if (this.ctx.debugOpen) this.emitDebugSnapshot();
    }
  }

  public openBossGateDebug(): void {
    this.ctx.run.bossGateOpenedByDebug = true;
    this.ctx.bossGateWarningTimer = 0;
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public closeShopModal(): void {
    this.ctx.shopModalOpen = false;
    this.ctx.input.clearHeld();
    this.emitHudSnapshot();
  }

  public buyShopItem(index: number): void {
    if (this.ctx.inSandboxRoom) return;
    const node = getCurrentRunRoomNode(this.ctx.run);
    if (node.shopPurchasedIndices.includes(index)) return;
    const p = this.ctx.world.player;
    const costs = [20, 12, 25];
    const cost = costs[index] ?? 999;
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
      this.ctx.world.weaponPickups.push({
        id: `shop_wep_${node.id}_${Date.now()}`,
        weaponId: wid,
        x: p.x,
        z: p.z + 1.2,
      });
    }
    this.ctx.sfx.playPickup('coin');
    this.emitHudSnapshot();
  }

  private beginWipeTransition(action: () => void): void {
    if (this.ctx.wipePhase !== 'none') return;
    this.ctx.wipePhase = 'closing';
    this.ctx.wipeTimer = 0.15;
    this.ctx.pendingTransition = action;
    this.ctx.input.clearHeld();
    this.emitHudSnapshot();
  }

  private enterRunRoomImmediate(targetRoomId: string, entrySide?: DoorSide): void {
    // Persist current room cleared & destructible state before leaving
    if (!this.ctx.inSandboxRoom && !this.ctx.run.inHub) {
      const prevNode = getCurrentRunRoomNode(this.ctx.run);
      if (!this.ctx.world.encounter.locked) {
        prevNode.cleared = true;
      }
      prevNode.brokenObstacleIds = this.ctx.world.destructibles
        .filter((d) => d.broken)
        .map((d) => d.id);
    }

    this.ctx.run.inHub = false;
    const dungeon = getActiveDungeon(this.ctx.run);
    const targetNode = dungeon.rooms[targetRoomId] ?? dungeon.rooms[dungeon.startRoomId];
    this.ctx.run.currentRoomId = targetNode.id;
    markRoomVisitedAndRevealNeighbors(dungeon, targetNode.id);

    const spawnOverride = entrySide
      ? getDoorSpawnPosition(targetNode.template, entrySide)
      : targetNode.template.playerSpawn;

    this.ctx.currentRoom = targetNode.template;
    switchWorldRoom(this.ctx.world, targetNode.template, TRAINING_DUMMIES, Math.random, {
      preserveVitals: true,
      spawnOverride,
      alreadyCleared: targetNode.cleared,
      spawnDelaySec: 0.45,
      brokenObstacleIds: targetNode.brokenObstacleIds,
    });
    this.rebuildVisualsForCurrentWorld();
    this.ctx.lastAimAngle = this.ctx.world.player.facingAngle;
    this.ctx.cameraRig.snapToPlayer(this.ctx.world.player.x, this.ctx.world.player.z);
    if (this.ctx.world.encounter.locked) {
      this.ctx.sfx.playGateSlam(true);
    }
    this.syncAllVisuals(1, 0.016);
  }

  private enterHubImmediate(afterDungeon: 1 | 2): void {
    if (!this.ctx.inSandboxRoom && !this.ctx.run.inHub) {
      const prevNode = getCurrentRunRoomNode(this.ctx.run);
      if (!this.ctx.world.encounter.locked) {
        prevNode.cleared = true;
      }
    }
    const nextDungeon = Math.min(3, afterDungeon + 1) as 1 | 2 | 3;
    this.ctx.run.currentDungeonIndex = nextDungeon;
    this.ctx.run.inHub = true;
    this.ctx.run.hubNode = createHubNode(this.ctx.run.biomeId, this.ctx.run.seedNum, afterDungeon);
    this.ctx.run.currentRoomId = this.ctx.run.hubNode.id;

    this.ctx.currentRoom = this.ctx.run.hubNode.template;
    switchWorldRoom(this.ctx.world, this.ctx.currentRoom, TRAINING_DUMMIES, Math.random, {
      preserveVitals: true,
      alreadyCleared: true,
    });
    this.rebuildVisualsForCurrentWorld();
    this.ctx.lastAimAngle = this.ctx.world.player.facingAngle;
    this.ctx.cameraRig.snapToPlayer(this.ctx.world.player.x, this.ctx.world.player.z);
    this.syncAllVisuals(1, 0.016);
  }

  public spawnDebugWave(archetypeId: EnemyArchetypeId, count: number): void {
    const res = simSpawnDebugWave(this.ctx.world, this.ctx.currentRoom, archetypeId, count);
    if (res.lockedChanged) {
      this.ctx.roomVisual.setGatesLocked(true);
      this.ctx.sfx.playGateSlam(true);
    }
    if (res.poofs.length > 0) {
      this.ctx.sfx.playEnemySpawnPoof();
    }
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public retryArena(): void {
    if (this.ctx.currentRoom.isBossArena && !this.ctx.inSandboxRoom) {
      this.enterRunRoomImmediate(this.ctx.run.currentRoomId);
      this.ctx.world.player.hp = this.ctx.world.player.maxHp;
      this.ctx.world.player.armor = this.ctx.world.player.maxArmor;
      this.ctx.world.player.energy = this.ctx.world.player.maxEnergy;
      this.setMode('playing');
      return;
    }
    this.resetRun();
    this.ctx.cameraRig.snapToPlayer(this.ctx.world.player.x, this.ctx.world.player.z);
    this.setMode('playing');
  }

  public advanceToNextLevel(): void {
    if (this.ctx.run.levelIndex >= LEVEL_ORDER.length) {
      this.enterLobby();
      return;
    }
    const p = this.ctx.world.player;
    const savedHp = p.hp;
    const savedArmor = p.armor;
    const savedWeapons: [string | null, string | null] = [p.weaponSlots[0], p.weaponSlots[1]];
    const savedSlotIdx = p.activeSlotIndex;
    const savedCoins = p.coins;
    const savedDashCd = p.dashCooldownTimer;
    const savedQCd = p.skillQCooldown;
    const savedECd = p.skillECooldown;

    this.ctx.levelCompleteOpen = false;
    this.ctx.inSandboxRoom = false;
    this.ctx.fullMapOpen = false;
    this.ctx.run = generateRunState(this.ctx.seedStr, this.ctx.run.levelIndex + 1);
    const startId = this.ctx.run.dungeons[0].startRoomId;
    this.enterRunRoomImmediate(startId);

    const np = this.ctx.world.player;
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
    this.setMode('playing');
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public jumpToLevel(levelNumber: number, toBossRoom = false): void {
    const clamped = Math.max(1, Math.min(LEVEL_ORDER.length, levelNumber));
    this.ctx.levelCompleteOpen = false;
    this.ctx.inSandboxRoom = false;
    this.ctx.fullMapOpen = false;
    this.ctx.run = generateRunState(this.ctx.seedStr, clamped);
    if (toBossRoom) {
      this.ctx.run.currentDungeonIndex = 3;
      this.ctx.run.inHub = false;
      this.ctx.run.bossGateOpenedByDebug = true;
      const d3 = this.ctx.run.dungeons[2];
      d3.rooms[d3.finalRoomId].revealed = true;
      this.enterRunRoomImmediate(d3.finalRoomId);
    } else {
      this.enterRunRoomImmediate(this.ctx.run.dungeons[0].startRoomId);
    }
    this.setMode('playing');
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public debugForceBossPhase(phase: 2 | 3): void {
    forceBossPhase(this.ctx.world, phase);
    this.ctx.roomVisual.syncHazards(this.ctx.world.hazards, this.ctx.time.elapsedReal);
    this.syncUnifiedTelegraphs();
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public debugTriggerBossBreak(): void {
    triggerBossBreak(this.ctx.world);
    this.ctx.vfxManager.trigger(
      EVENT_TO_VFX.bossLifecycle.posture_break,
      this.ctx.world.boss?.x ?? 0,
      0,
      this.ctx.world.boss?.z ?? 0,
      0,
      0xffe066,
      1.0,
      false,
      'DEBUG_BOSS_BREAK'
    );
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public debugKillBoss(): void {
    killBossDebug(this.ctx.world);
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public debugSpawnBossInArena(bossId?: string): void {
    if (this.ctx.currentRoom.id !== 'moss_combat_arena') {
      this.switchRoom('moss_combat_arena');
    }
    spawnBossInWorld(this.ctx.world, this.ctx.currentRoom, bossId ?? this.ctx.run.bossId ?? 'bramble_warden');
    this.ctx.roomVisual.setGatesLocked(true);
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public returnToTrainingCourtyard(): void {
    this.switchRoom(PHASE1_TEST_ROOM.id);
  }

  public restartRun(newSeed?: string): void {
    if (newSeed && newSeed.trim().length > 0) {
      this.ctx.seedStr = newSeed.trim();
      this.ctx.seedNum = hashStringSeed(this.ctx.seedStr);
    }
    this.resetRun();
    this.ctx.cameraRig.snapToPlayer(this.ctx.world.player.x, this.ctx.world.player.z);
    this.setMode('playing');
  }

  public returnToTitle(): void {
    this.ctx.inSandboxRoom = false;
    this.ctx.fullMapOpen = false;
    this.ctx.levelCompleteOpen = false;
    this.ctx.currentRoom = LOBBY_HUB_ROOM;
    this.ctx.world = createSimulationWorld(LOBBY_HUB_ROOM, this.ctx.selectedCharacterId);
    this.rebuildVisualsForCurrentWorld();
    this.setMode('title');
  }

  public toggleMute(): void {
    this.ctx.sfx.toggleMute();
    this.emitHudSnapshot();
  }

  public togglePause(): void {
    if (this.ctx.mode === 'playing') this.setMode('paused');
    else if (this.ctx.mode === 'paused') this.setMode('playing');
  }

  private rebuildVisualsForCurrentWorld(): void {
    const biome = BIOMES[this.ctx.currentRoom.biomeId];
    const p = biome.palette;
    if (this.ctx.scene.background instanceof THREE.Color) {
      this.ctx.scene.background.set(p.fogColor);
    }
    if (this.ctx.scene.fog instanceof THREE.Fog) {
      this.ctx.scene.fog.color.set(p.fogColor);
    }
    this.ctx.lighting.hemiLight.color.set(p.hemiSkyColor);
    this.ctx.lighting.hemiLight.groundColor.set(p.hemiGroundColor);
    this.ctx.lighting.hemiLight.intensity = p.hemiIntensity;
    this.ctx.lighting.keyLight.color.set(p.keyLightColor);
    this.ctx.lighting.keyLight.intensity = p.keyLightIntensity;

    const maxAniso = this.ctx.renderer.capabilities.getMaxAnisotropy();

    this.ctx.scene.remove(this.ctx.roomVisual.group);
    this.ctx.roomVisual.dispose();
    this.ctx.roomVisual = buildRoomScene(this.ctx.currentRoom, biome, this.ctx.seedNum, maxAniso);
    this.ctx.roomVisual.setGatesLocked(this.ctx.world.encounter.locked);
    this.ctx.scene.add(this.ctx.roomVisual.group);

    for (const d of this.ctx.dummyVisuals) {
      this.ctx.scene.remove(d.root);
      d.dispose();
    }
    this.ctx.dummyVisuals.length = 0;
    for (const dSim of this.ctx.world.dummies) {
      const rig = createDummyVisualRig(dSim, biome);
      this.ctx.dummyVisuals.push(rig);
      this.ctx.scene.add(rig.root);
    }

    for (const rig of this.ctx.enemyVisuals.values()) {
      this.ctx.scene.remove(rig.root);
      rig.dispose();
    }
    this.ctx.enemyVisuals.clear();

    if (this.ctx.bossVisual) {
      this.ctx.scene.remove(this.ctx.bossVisual.root);
      this.ctx.bossVisual.dispose();
      this.ctx.bossVisual = null;
    }
  }

  private resetRun(): void {
    this.ctx.run = generateRunState(this.ctx.seedStr, 1);
    this.ctx.inSandboxRoom = false;
    this.ctx.levelCompleteOpen = false;
    this.ctx.shopModalOpen = false;
    this.ctx.wipePhase = 'none';
    this.ctx.wipeTimer = 0;
    this.ctx.pendingTransition = null;
    const startNode = getCurrentRunRoomNode(this.ctx.run);
    this.ctx.currentRoom = startNode.template;
    this.ctx.world = createSimulationWorld(this.ctx.currentRoom, this.ctx.selectedCharacterId);
    this.rebuildVisualsForCurrentWorld();
    this.ctx.lastAimAngle = this.ctx.world.player.facingAngle;
    this.ctx.time.accumulator = 0;
    this.ctx.time.slowMoTimer = 0;
    this.ctx.time.slowMoScale = 1.0;
    this.ctx.shake.trauma = 0;
    this.ctx.shake.fovKickDeg = 0;
    this.syncAllVisuals(1, 0.016);
  }

  private findNearestPickup(): { id: string; weaponId: string } | null {
    const p = this.ctx.world.player;
    let best: { id: string; weaponId: string } | null = null;
    let bestDist = 2.0;
    for (const pk of this.ctx.world.weaponPickups) {
      const d = Math.hypot(pk.x - p.x, pk.z - p.z);
      if (d <= bestDist) {
        bestDist = d;
        best = pk;
      }
    }
    return best;
  }

  private syncAllVisuals(alpha: number, realDt: number): void {
    if (this.ctx.mode === 'char_select') {
      this.ctx.playerVisual.updatePreview(
        this.ctx.selectedCharacterId,
        realDt,
        this.ctx.time.elapsedReal,
        0,
        4.5
      );
    } else {
      this.ctx.playerVisual.update(
        this.ctx.world.player,
        alpha,
        realDt,
        this.ctx.time.elapsedReal,
        this.ctx.toggles.forceParryWindowVisible,
        this.ctx.toggles.showHitboxes,
        this.ctx.debugOpen
      );
    }

    for (let i = 0; i < this.ctx.world.dummies.length; i++) {
      this.ctx.dummyVisuals[i]?.update(
        this.ctx.world.dummies[i],
        alpha,
        realDt,
        this.ctx.time.elapsedReal,
        this.ctx.toggles.showHitboxes,
        this.ctx.toggles.showTelegraphs,
        this.ctx.tuners.parryWindowMs
      );
    }

    // Reconcile EnemyVisualRig map against world.enemies
    const biome = BIOMES[this.ctx.currentRoom.biomeId];
    const activeEnemyIds = new Set<string>();
    for (const eSim of this.ctx.world.enemies) {
      activeEnemyIds.add(eSim.id);
      let rig = this.ctx.enemyVisuals.get(eSim.id);
      if (!rig) {
        rig = createEnemyVisualRig(eSim, biome);
        this.ctx.enemyVisuals.set(eSim.id, rig);
        this.ctx.scene.add(rig.root);
      }
      rig.update(eSim, alpha, realDt, this.ctx.time.elapsedReal, {
        showHurtbox: this.ctx.toggles.showHitboxes,
        showTelegraphsAlways: this.ctx.toggles.showTelegraphs,
        showAiDebug: this.ctx.toggles.showAiDebug,
        hasToken: this.ctx.world.attackTokens.has(eSim.id),
        parryWindowMs: this.ctx.tuners.parryWindowMs,
        playerX: this.ctx.world.player.x,
        playerZ: this.ctx.world.player.z,
      });
    }
    for (const [id, rig] of this.ctx.enemyVisuals.entries()) {
      if (!activeEnemyIds.has(id)) {
        this.ctx.scene.remove(rig.root);
        rig.dispose();
        this.ctx.enemyVisuals.delete(id);
      }
    }

    if (this.ctx.world.boss && this.ctx.world.boss.state !== 'dead') {
      if (!this.ctx.bossVisual) {
        this.ctx.bossVisual = createBossVisualRig(this.ctx.world.boss, biome);
        this.ctx.scene.add(this.ctx.bossVisual.root);
      }
      this.ctx.bossVisual.update(
        this.ctx.world.boss,
        alpha,
        realDt,
        this.ctx.time.elapsedReal,
        this.ctx.toggles.showTelegraphs
      );
    } else if (this.ctx.bossVisual) {
      this.ctx.scene.remove(this.ctx.bossVisual.root);
      this.ctx.bossVisual.dispose();
      this.ctx.bossVisual = null;
    }

    const nearest = this.findNearestPickup();
    this.ctx.roomVisual.syncWeaponPickups(this.ctx.world.weaponPickups, nearest ? nearest.id : null);
    this.ctx.roomVisual.syncPendingSpawns(this.ctx.world.pendingSpawns, this.ctx.time.elapsedReal);
    this.ctx.roomVisual.syncPickups(this.ctx.world.pickups, this.ctx.time.elapsedReal);
    this.ctx.roomVisual.syncDestructibles(this.ctx.world.destructibles);
    this.ctx.roomVisual.syncHazards(this.ctx.world.hazards, this.ctx.time.elapsedReal);
    this.syncUnifiedTelegraphs();
    if (this.ctx.currentRoom.roomType === 'lobby') {
      this.ctx.roomVisual.syncLobbyHeroes(
        this.ctx.world.player.characterId,
        this.ctx.toggles.unlockAllHeroes,
        this.ctx.time.elapsedReal
      );
    }
    this.ctx.combatVfx.syncProjectiles(this.ctx.world.projectiles, alpha, this.ctx.time.elapsedReal);
    this.ctx.combatVfx.syncEnemyOverlays(
      this.ctx.world.enemies,
      alpha,
      realDt,
      this.ctx.cameraRig.camera,
      this.ctx.viewW,
      this.ctx.viewH,
      this.ctx.world.attackTokens,
      this.ctx.toggles.showAiDebug
    );
  }

  private readonly onFrame = (rawDtSec: number) => {
    this.ctx.legacyVfxCallsThisFrame = 0;
    const dt = Math.min(rawDtSec, 0.05);

    this.ctx.fpsAccum += rawDtSec;
    this.ctx.fpsFrames++;
    if (this.ctx.fpsAccum >= 0.4) {
      this.ctx.smoothedFps = Math.round(this.ctx.fpsFrames / this.ctx.fpsAccum);
      this.ctx.smoothedFrameMs = Number(((this.ctx.fpsAccum / this.ctx.fpsFrames) * 1000).toFixed(1));
      this.ctx.fpsAccum = 0;
      this.ctx.fpsFrames = 0;
    }

    if (this.ctx.mode === 'title') {
      this.ctx.time.elapsedReal += dt;
      this.ctx.roomVisual.updateAmbient(this.ctx.time.elapsedReal);
      this.syncAllVisuals(1, dt);
      this.ctx.cameraRig.updateTitlePan(this.ctx.time.elapsedReal, dt);
      this.ctx.vfxPipeline.render(
      this.ctx.scene,
      this.ctx.cameraRig.camera,
      this.ctx.particles.getActiveCount() > 0 || this.ctx.vfxManager.getActiveCount() > 0
    );
      return;
    }

    if (this.ctx.mode === 'char_select') {
      this.ctx.time.elapsedReal += dt;
      this.ctx.roomVisual.updateAmbient(this.ctx.time.elapsedReal);
      this.syncAllVisuals(1, dt);
      this.ctx.cameraRig.updateCharacterSelect(0, 4.5, dt);
      this.ctx.vfxPipeline.render(
      this.ctx.scene,
      this.ctx.cameraRig.camera,
      this.ctx.particles.getActiveCount() > 0 || this.ctx.vfxManager.getActiveCount() > 0
    );
      return;
    }

    if (this.ctx.mode === 'paused' || this.ctx.mode === 'gameover') {
      this.ctx.vfxPipeline.render(
      this.ctx.scene,
      this.ctx.cameraRig.camera,
      this.ctx.particles.getActiveCount() > 0 || this.ctx.vfxManager.getActiveCount() > 0
    );
      return;
    }

    if (this.ctx.mode === 'vfxlab') {
      this.ctx.time.elapsedReal += dt;
      const stepDt = this.ctx.vfxLabPlaying ? dt * this.ctx.vfxLabSpeed : 0;
      this.ctx.vfxManager.update(stepDt, this.ctx.smoothedFrameMs || dt * 1000);
      this.ctx.particles.update(stepDt);

      const spec = VFX_EFFECTS[this.ctx.vfxLabSelectedId] ?? VFX_EFFECTS.parry;
      const holdMs = spec.beats.hold.durationMs;
      const budget = this.ctx.vfxManager.getBudgetState();
      const drawCalls = this.ctx.vfxManager.getActiveDrawCalls();
      const warnKey = `${spec.id}:${holdMs}:${drawCalls > budget.drawCallBudget}`;
      if (this.ctx.vfxLabLastWarnedKey !== warnKey) {
        if (holdMs < MIN_HOLD_MS || holdMs > MAX_HOLD_MS) {
          console.error(
            `[VFXLab] Effect '${spec.id}' hold beat (${holdMs}ms) is outside 50-110ms!`
          );
        }
        if (drawCalls > budget.drawCallBudget) {
          console.error(
            `[VFXLab] VFX draw calls (${drawCalls}) exceeded budget (${budget.drawCallBudget})!`
          );
        }
        this.ctx.vfxLabLastWarnedKey = warnKey;
      }

      this.syncAllVisuals(1, dt);
      this.ctx.cameraRig.updateGameplayFollow(0, 0.5, -Math.PI / 2, dt, this.ctx.shake);
      this.ctx.vfxPipeline.render(
      this.ctx.scene,
      this.ctx.cameraRig.camera,
      this.ctx.particles.getActiveCount() > 0 || this.ctx.vfxManager.getActiveCount() > 0
    );
      this.ctx.hudThrottleAccum += dt;
      if (this.ctx.hudThrottleAccum >= 0.05) {
        this.ctx.hudThrottleAccum = 0;
        this.emitHudSnapshot();
        if (this.ctx.debugOpen) this.emitDebugSnapshot();
      }
      return;
    }

    const player = this.ctx.world.player;
    const prevNearest = this.findNearestPickup()?.id ?? null;

    // Handle 300ms chunky wipe transition
    if (this.ctx.wipePhase !== 'none') {
      this.ctx.wipeTimer -= dt;
      if (this.ctx.wipePhase === 'closing' && this.ctx.wipeTimer <= 0) {
        const fn = this.ctx.pendingTransition;
        this.ctx.pendingTransition = null;
        fn?.();
        this.ctx.wipePhase = 'opening';
        this.ctx.wipeTimer = 0.15;
        this.emitHudSnapshot();
      } else if (this.ctx.wipePhase === 'opening' && this.ctx.wipeTimer <= 0) {
        this.ctx.wipePhase = 'none';
        this.ctx.wipeTimer = 0;
        this.emitHudSnapshot();
      }
      this.ctx.time.elapsedReal += dt;
      this.ctx.roomVisual.updateAmbient(this.ctx.time.elapsedReal, dt);
      this.syncAllVisuals(this.ctx.time.alpha, dt);
      this.ctx.vfxPipeline.render(
      this.ctx.scene,
      this.ctx.cameraRig.camera,
      this.ctx.particles.getActiveCount() > 0 || this.ctx.vfxManager.getActiveCount() > 0
    );
      return;
    }

    // Pause simulation while Weapon Compare Card, Full Map, Shop, or Level Complete is open
    if (
      player.pendingWeaponPickup ||
      this.ctx.fullMapOpen ||
      this.ctx.shopModalOpen ||
      this.ctx.levelCompleteOpen
    ) {
      this.ctx.time.elapsedReal += dt;
      this.ctx.roomVisual.updateAmbient(this.ctx.time.elapsedReal, dt);
      this.syncAllVisuals(this.ctx.time.alpha, dt);
      this.ctx.vfxPipeline.render(
      this.ctx.scene,
      this.ctx.cameraRig.camera,
      this.ctx.particles.getActiveCount() > 0 || this.ctx.vfxManager.getActiveCount() > 0
    );
      return;
    }

    if (this.ctx.bossGateWarningTimer > 0) {
      this.ctx.bossGateWarningTimer = Math.max(0, this.ctx.bossGateWarningTimer - dt);
    }
    if (this.ctx.lobbyHeroCardTimer > 0) {
      this.ctx.lobbyHeroCardTimer = Math.max(0, this.ctx.lobbyHeroCardTimer - dt);
      if (this.ctx.lobbyHeroCardTimer === 0) {
        this.ctx.lobbyHeroCard = null;
        this.emitHudSnapshot();
      }
    }

    const inputSnap = this.ctx.input.sample(this.ctx.cameraRig.camera, player.x, player.z);
    const dx = inputSnap.aimWorldX - player.x;
    const dz = inputSnap.aimWorldZ - player.z;
    if (dx * dx + dz * dz > 0.01) {
      this.ctx.lastAimAngle = Math.atan2(dz, dx);
    }

    const steps = advanceTime(this.ctx.time, dt);
    let hudDirty = false;
    let diedThisFrame = false;
    const prevComboStep = player.comboStep;
    const prevPhase = player.attackPhase;
    const prevState = player.state;
    const prevActiveSlot = player.activeSlotIndex;

    for (let s = 0; s < steps; s++) {
      const res = stepWorldSimulation(
        this.ctx.world,
        {
          moveX: inputSnap.moveX,
          moveZ: inputSnap.moveZ,
          aimAngle: this.ctx.lastAimAngle,
          attackJustPressed: s === 0 ? inputSnap.attackJustPressed : false,
          attackHeld: inputSnap.attackHeld,
          guardJustPressed: s === 0 ? inputSnap.guardJustPressed : false,
          guardHeld: inputSnap.guardHeld,
          dashJustPressed: s === 0 ? inputSnap.dashJustPressed : false,
          skillQJustPressed: s === 0 ? inputSnap.skillQJustPressed : false,
          skillEJustPressed: s === 0 ? inputSnap.skillEJustPressed : false,
          swapJustPressed: s === 0 ? inputSnap.swapJustPressed : false,
          interactJustPressed: s === 0 ? inputSnap.interactJustPressed : false,
        },
        this.ctx.currentRoom,
        FIXED_DT,
        this.ctx.tuners
      );

      if (res.weaponSwapped || res.weaponPickedUp) {
        this.ctx.sfx.playWeaponSwap();
        hudDirty = true;
      }

      if (res.skillTriggered) {
        const sk = res.skillTriggered;
        this.ctx.sfx.playSkillCast(sk.slot, sk.characterId);
        const heroMap = EVENT_TO_VFX.heroes[sk.characterId] ?? EVENT_TO_VFX.heroes.cobalt_warden;
        const skillVfxId = sk.slot === 'Q' ? heroMap.q : heroMap.e;
        const skillColor =
          sk.skillId === 'frost_nova'
            ? 0xb8f6ff
            : sk.skillId === 'aegis_slam'
              ? 0x2f7cf6
              : 0x4ce8ff;
        this.ctx.vfxManager.trigger(skillVfxId, sk.x, 0, sk.z, sk.angle, skillColor, 1.0);
        if (sk.skillId === 'aegis_slam') {
          triggerCameraShake(this.ctx.shake, 0.68, 0, 1, this.ctx.tuners.fovPunchDeg);
        } else if (sk.skillId === 'frost_nova') {
          triggerCameraShake(this.ctx.shake, 0.45, 0, 1, 1.2);
        }
        hudDirty = true;
      }

      if (res.dashStarted) {
        const isPhase = res.dashStarted.mechanic === 'phase_step';
        const isBackstep = player.dashDirMode === 'BACKSTEP';
        const heroMap = EVENT_TO_VFX.heroes[player.characterId] ?? EVENT_TO_VFX.heroes.cobalt_warden;
        const dashVfxId = isBackstep ? heroMap.backstep : heroMap.dash;
        this.ctx.sfx.playDash(isPhase);
        this.ctx.vfxManager.trigger(
          dashVfxId,
          res.dashStarted.x,
          0,
          res.dashStarted.z,
          res.dashStarted.angle,
          isPhase ? 0x62f2ff : 0x2f7cf6,
          1.0
        );
        hudDirty = true;
      }

      if (res.afterimageSpawned && player.characterId === 'cobalt_warden') {
        this.ctx.combatVfx.spawnAfterimage(
          res.afterimageSpawned.x,
          res.afterimageSpawned.z,
          res.afterimageSpawned.facingAngle,
          res.afterimageSpawned.colorHex
        );
      }

      if (res.steppedFoot) {
        this.ctx.sfx.playFootstep();
        this.ctx.particles.spawnBurst(
          player.x,
          0.1,
          player.z,
          player.facingAngle + Math.PI,
          2,
          0xd8d2c0,
          1.6,
          0.65
        );
      }

      if (res.strikeHitWindowOpened) {
        const ev = res.strikeHitWindowOpened;
        this.ctx.sfx.playWeaponSwing(ev.archetype, ev.stepIndex);
        hudDirty = true;
      }

      if (res.telegraphStarted) {
        this.ctx.sfx.playTelegraphCue();
      }

      if (res.dummyRespawned) {
        this.ctx.particles.spawnBurst(
          res.dummyRespawned.x,
          0.5,
          res.dummyRespawned.z,
          0,
          8,
          0xb9d4b0,
          3.4,
          0.85
        );
      }

      for (const hit of res.hitsDealt) {
        this.ctx.sfx.playHitImpact(hit.stepIndex, hit.isCrit, hit.weightClass);
        triggerCameraShake(
          this.ctx.shake,
          hit.shakeTrauma,
          hit.dirX,
          hit.dirZ,
          hit.fovPunchDeg
        );

        const isFinisher = hit.stepIndex >= 2;
        const hitVfxId = hit.isCrit
          ? EVENT_TO_VFX.hitTier.crit
          : hit.hitstopMs >= 80
            ? EVENT_TO_VFX.hitTier.heavy
            : hit.hitstopMs >= 45
              ? EVENT_TO_VFX.hitTier.medium
              : EVENT_TO_VFX.hitTier.light;
        const weightColor =
          hit.weightClass === 'armored'
            ? 0xd1dfee
            : hit.weightClass === 'heavy'
              ? 0xc8a97e
              : 0x72d665;
        const hitColor = hit.isCounter ? 0x4ce8ff : hit.isCrit ? 0xffb830 : weightColor;
        const hitAngle = Math.atan2(hit.dirZ, hit.dirX);
        this.ctx.vfxManager.trigger(hitVfxId, hit.x, 0.85, hit.z, hitAngle, hitColor, 1.0);

        if (hit.killed) {
          const deathVfxId =
            hit.weightClass === 'heavy' || hit.weightClass === 'armored'
              ? EVENT_TO_VFX.deathPoof.heavy
              : hit.targetName.toLowerCase().includes('spore')
                ? EVENT_TO_VFX.deathPoof.spore
                : EVENT_TO_VFX.deathPoof.light;
          this.ctx.vfxManager.trigger(deathVfxId, hit.x, 0, hit.z, hitAngle, weightColor, 1.0);
        }

        const dmgColor = hit.isCounter
          ? '#4CE8FF'
          : hit.isCrit
          ? '#FFB830'
          : hit.weightClass === 'armored'
          ? '#D1DFEE'
          : '#FFF3D1';

        const dmgLabel = hit.isCrit
          ? `${hit.damage}!`
          : hit.isCounter
          ? `${hit.damage}*`
          : `${hit.damage}`;

        this.ctx.combatVfx.spawnDamageNumber({
          x: hit.x,
          y: 1.75,
          z: hit.z,
          text: dmgLabel,
          color: dmgColor,
          scale: hit.isCrit ? 1.4 : isFinisher ? 1.25 : 1.0,
        });
        hudDirty = true;
      }

      if (res.defenseEvent) {
        const def = res.defenseEvent;
        if (def.outcome === 'parry') {
          triggerSlowMo(
            this.ctx.time,
            this.ctx.tuners.parrySlowMoScale,
            this.ctx.tuners.parrySlowMoDurationMs / 1000
          );
          this.ctx.sfx.playParrySuccess();
          triggerCameraShake(this.ctx.shake, 0.62, def.dirX, def.dirZ, this.ctx.tuners.fovPunchDeg);
          this.ctx.vfxManager.trigger('parry', def.x, 0, def.z, Math.atan2(def.dirZ, def.dirX), 0xffe48f, 1.0);
          this.ctx.combatVfx.spawnDamageNumber({
            x: def.x,
            y: 2.05,
            z: def.z,
            text: 'Parry!',
            color: '#4CE8FF',
            scale: 1.45,
          });
        } else if (def.outcome === 'perfect_dodge') {
          triggerSlowMo(
            this.ctx.time,
            this.ctx.tuners.perfectDodgeSlowMoScale,
            this.ctx.tuners.perfectDodgeSlowMoDurationMs / 1000
          );
          this.ctx.sfx.playDash(true);
          this.ctx.vfxManager.trigger(
            EVENT_TO_VFX.defense.perfect_dodge,
            def.x,
            0,
            def.z,
            Math.atan2(def.dirZ, def.dirX),
            0x4ce8ff,
            1.0
          );
          this.ctx.combatVfx.spawnDamageNumber({
            x: def.x,
            y: 1.95,
            z: def.z,
            text: 'Perfect Dodge',
            color: '#8CFFA8',
            scale: 1.25,
          });
        } else if (def.outcome === 'guard') {
          this.ctx.sfx.playGuardBlock();
          triggerCameraShake(this.ctx.shake, 0.28, def.dirX, def.dirZ, 0);
          const guardXform = computeGuardBlockTransform(
            player.x,
            player.z,
            player.facingAngle,
            def.dirX,
            def.dirZ
          );
          this.ctx.vfxManager.trigger(
            EVENT_TO_VFX.defense.guard_block,
            guardXform.x,
            0,
            guardXform.z,
            guardXform.angle,
            0x56ff8c,
            1.0,
            false,
            'GUARD_BLOCK'
          );
          this.ctx.combatVfx.spawnDamageNumber({
            x: def.x,
            y: 1.85,
            z: def.z,
            text: `Block -${def.damageTaken}`,
            color: '#9CC8F8',
            scale: 1.0,
          });
        } else if (def.outcome === 'hit') {
          this.ctx.sfx.playHitImpact(1, false, 'medium');
          triggerCameraShake(this.ctx.shake, 0.48, def.dirX, def.dirZ, 1.1);
          this.ctx.vfxManager.trigger(
            EVENT_TO_VFX.hitTier.light,
            def.x,
            0.85,
            def.z,
            Math.atan2(def.dirZ, def.dirX),
            0xff5a5a,
            1.0,
            false,
            'PLAYER_HIT'
          );
          this.ctx.combatVfx.spawnDamageNumber({
            x: def.x,
            y: 1.9,
            z: def.z,
            text: `-${def.damageTaken}`,
            color: '#FF5A5A',
            scale: 1.15,
          });
        }
        hudDirty = true;
      }

      for (const sp of res.enemySpawned) {
        this.ctx.sfx.playEnemySpawnPoof();
        const spawnVfxId =
          sp.archetypeId === 'thorn_sprite'
            ? EVENT_TO_VFX.enemies.thorn_sprite
            : EVENT_TO_VFX.deathPoof.light;
        this.ctx.vfxManager.trigger(
          spawnVfxId,
          sp.x,
          0,
          sp.z,
          0,
          0x72d665,
          1.0,
          false,
          'ENEMY_SPAWN'
        );
        hudDirty = true;
      }

      for (const blk of res.shieldBlockedHits) {
        this.ctx.sfx.playShieldBlock();
        const enemy = this.ctx.world.enemies.find((en) => en.id === blk.enemyId);
        if (enemy && enemy.shieldBrokenTimer > 0) {
          this.ctx.vfxManager.trigger(
            EVENT_TO_VFX.enemies.guard_break,
            blk.x,
            0,
            blk.z,
            enemy.facingAngle,
            0xffe066,
            1.0,
            false,
            'SHIELD_GUARD_BREAK'
          );
        } else {
          this.ctx.vfxManager.trigger(
            EVENT_TO_VFX.hitTier.light,
            blk.x,
            0.85,
            blk.z,
            0,
            0x9cc8f8,
            0.85,
            false,
            'ENEMY_SHIELD_CHIP'
          );
        }
        this.ctx.combatVfx.spawnDamageNumber({
          x: blk.x,
          y: 1.85,
          z: blk.z,
          text: 'Blocked!',
          color: '#9CC8F8',
          scale: 1.05,
        });
        hudDirty = true;
      }

      for (const exp of res.explosionsDetonated) {
        this.ctx.sfx.playExplosion();
        this.ctx.vfxManager.trigger(
          EVENT_TO_VFX.enemies.puffball_bomber,
          exp.x,
          0,
          exp.z,
          0,
          0x8ce650,
          1.0,
          false,
          'PUFFBALL_EXPLODE'
        );
        triggerCameraShake(this.ctx.shake, 0.68, 0, 1, 1.4);
        hudDirty = true;
      }

      for (const e of this.ctx.world.enemies) {
        const prev = this.ctx.enemyPrevStates.get(e.id);
        if (prev !== 'windup' && e.aiState === 'windup' && e.archetypeId !== 'puffball_bomber') {
          const enemyVfxId = EVENT_TO_VFX.enemies[e.archetypeId];
          if (enemyVfxId) {
            this.ctx.vfxManager.trigger(
              enemyVfxId,
              e.x,
              0,
              e.z,
              e.telegraphAngle,
              0x8ce650,
              1.0,
              false,
              `ENEMY_${e.archetypeId.toUpperCase()}`
            );
          }
        }
        this.ctx.enemyPrevStates.set(e.id, e.aiState);
      }

      for (const pk of res.pickupsCollected) {
        this.ctx.sfx.playPickup(pk.kind);
        const pkColor =
          pk.kind === 'coin'
            ? 0xffe066
            : pk.kind === 'energy_orb'
              ? 0x4ce8ff
              : 0x56ff8c;
        this.ctx.vfxManager.trigger(
          EVENT_TO_VFX.room.pickup,
          pk.x,
          0.5,
          pk.z,
          0,
          pkColor,
          1.0,
          false,
          'PICKUP_COLLECT'
        );
        this.ctx.combatVfx.spawnDamageNumber({
          x: pk.x,
          y: 1.5,
          z: pk.z,
          text: pk.kind === 'coin' ? '+5 Gold' : pk.kind === 'energy_orb' ? '+25 Energy' : '+1 Hp',
          color: pk.kind === 'coin' ? '#FFE066' : pk.kind === 'energy_orb' ? '#4CE8FF' : '#56FF8C',
          scale: 1.0,
        });
        hudDirty = true;
      }

      if (res.gateStateChanged) {
        this.ctx.roomVisual.setGatesLocked(res.gateStateChanged.locked);
        this.ctx.sfx.playGateSlam(res.gateStateChanged.locked);
        this.ctx.vfxManager.trigger(
          EVENT_TO_VFX.room.gate,
          0,
          0,
          0,
          0,
          res.gateStateChanged.locked ? 0xff7b4a : 0x56ff8c,
          1.0,
          false,
          'ROOM_GATE'
        );
        hudDirty = true;
      }

      if (res.waveStarted) {
        this.ctx.sfx.playEnemySpawnPoof();
        hudDirty = true;
      }

      for (const hz of res.hazardHits) {
        this.ctx.sfx.playHitImpact(1, false, 'light');
        triggerCameraShake(this.ctx.shake, 0.42, hz.dirX, hz.dirZ, 0.8);
        const hazardVfxId =
          hz.kind === 'spike_floor'
            ? 'crypt_spike_floor'
            : hz.kind === 'collapsing_tile'
            ? 'crypt_tile_collapse'
            : EVENT_TO_VFX.room.hazard;
        this.ctx.vfxManager.trigger(
          hazardVfxId,
          hz.x,
          0,
          hz.z,
          0,
          hz.kind === 'poison_spore' ? 0x9eff5a : hz.kind === 'spike_floor' ? 0xe8dfca : 0xff5a5a,
          1.0,
          false,
          'HAZARD_HIT'
        );
        this.ctx.combatVfx.spawnDamageNumber({
          x: hz.x,
          y: 1.9,
          z: hz.z,
          text: hz.respawnedFromPit ? 'Pit -1' : `-${hz.damage}`,
          color: hz.kind === 'poison_spore' ? '#9EFF5A' : '#FF5A5A',
          scale: 1.1,
        });
        hudDirty = true;
      }

      for (const dh of res.destructibleHits) {
        this.ctx.sfx.playHitImpact(dh.broken ? 2 : 0, false, 'medium');
        this.ctx.particles.spawnBurst(
          dh.x,
          0.7,
          dh.z,
          0,
          dh.broken ? 14 : 6,
          0xc9a36b,
          dh.broken ? 5.8 : 3.5,
          dh.broken ? 1.1 : 0.8
        );
        this.ctx.combatVfx.spawnDamageNumber({
          x: dh.x,
          y: 1.4,
          z: dh.z,
          text: dh.broken ? 'Smash!' : `${dh.damage}`,
          color: '#F4B43A',
          scale: dh.broken ? 1.15 : 0.9,
        });
        hudDirty = true;
      }

      if (res.armorBroke) {
        this.ctx.sfx.playArmorBreak();
        this.ctx.combatVfx.spawnDamageNumber({
          x: player.x,
          y: 2.1,
          z: player.z,
          text: 'Armor Break!',
          color: '#85BDFC',
          scale: 1.2,
        });
        hudDirty = true;
      }

      if (res.bossPhaseChanged) {
        this.ctx.sfx.playGateSlam(true);
        triggerCameraShake(this.ctx.shake, 0.85, 0, 1, 2.2);
        if (this.ctx.world.boss) {
          this.ctx.vfxManager.trigger(
            EVENT_TO_VFX.bossLifecycle.phase_roar,
            this.ctx.world.boss.x,
            0,
            this.ctx.world.boss.z,
            0,
            0x63c75a,
            1.0,
            false,
            'BOSS_PHASE_ROAR'
          );
          this.ctx.combatVfx.spawnDamageNumber({
            x: this.ctx.world.boss.x,
            y: 3.2,
            z: this.ctx.world.boss.z,
            text: `Phase ${res.bossPhaseChanged}!`,
            color: '#FF7B4A',
            scale: 1.5,
          });
        }
        hudDirty = true;
      }

      if (res.bossBreakTriggered && this.ctx.world.boss) {
        this.ctx.sfx.playParrySuccess();
        triggerSlowMo(this.ctx.time, 0.25, 0.28);
        triggerCameraShake(this.ctx.shake, 0.88, 0, 1, 2.4);
        this.ctx.vfxManager.trigger(
          EVENT_TO_VFX.bossLifecycle.posture_break,
          this.ctx.world.boss.x,
          0,
          this.ctx.world.boss.z,
          0,
          0xffe066,
          1.0,
          false,
          'BOSS_POSTURE_BREAK'
        );
        this.ctx.combatVfx.spawnDamageNumber({
          x: this.ctx.world.boss.x,
          y: 3.4,
          z: this.ctx.world.boss.z,
          text: 'BREAK! +50% DMG',
          color: '#FFE066',
          scale: 1.55,
        });
        hudDirty = true;
      }

      if (res.bossDeathStarted && this.ctx.world.boss) {
        triggerSlowMo(this.ctx.time, 0.22, 0.65);
        triggerCameraShake(this.ctx.shake, 0.95, 0, 1, 2.6);
        this.ctx.vfxManager.trigger(
          EVENT_TO_VFX.bossLifecycle.death,
          this.ctx.world.boss.x,
          0,
          this.ctx.world.boss.z,
          0,
          0xffe066,
          1.0,
          false,
          'BOSS_DEATH'
        );
        this.ctx.sfx.playExplosion();
        hudDirty = true;
      }

      if (this.ctx.world.boss && this.ctx.world.boss.state === 'attack' && this.ctx.world.boss.activeAttackId) {
        const b = this.ctx.world.boss;
        const attackId = b.activeAttackId;
        if (attackId) {
          const atkKey = `${attackId}:${b.beat}`;
          if (b.beat === 'buildup' && this.ctx.bossPrevAttackKey !== atkKey) {
            const bossVfxId = EVENT_TO_VFX.bossAttacks[attackId];
            if (bossVfxId) {
              const tx = b.telegraphZones[0]?.x ?? b.x;
              const tz = b.telegraphZones[0]?.z ?? b.z;
              this.ctx.vfxManager.trigger(
                bossVfxId,
                tx,
                0,
                tz,
                b.telegraphAngle,
                0x6e4a32,
                1.0,
                false,
                `BOSS_${attackId.toUpperCase()}`
              );
            }
          }
          this.ctx.bossPrevAttackKey = atkKey;
        }
      } else {
        this.ctx.bossPrevAttackKey = '';
      }

      if (res.bossDefeated) {
        this.ctx.vfxManager.trigger(
          EVENT_TO_VFX.room.portal,
          0,
          0,
          -3.2,
          0,
          0x3ce09b,
          1.2,
          false,
          'BOSS_EXIT_PORTAL'
        );
        hudDirty = true;
      }

      if (this.ctx.currentRoom.biomeId === 'crypt_catacombs') {
        this.ctx.cryptAmbientTimer -= FIXED_DT;
        if (this.ctx.cryptAmbientTimer <= 0) {
          this.ctx.cryptAmbientTimer = 1.6;
          const rx = (Math.random() - 0.5) * this.ctx.currentRoom.halfWidth * 1.4;
          const rz = (Math.random() - 0.5) * this.ctx.currentRoom.halfDepth * 1.4;
          this.ctx.vfxManager.trigger('crypt_dust_motes', rx, 0.8, rz, 0, 0x9aa4c2, 1.0, false, 'CRYPT_AMBIENT');
          this.ctx.vfxManager.trigger('crypt_candle_glow', rx * 0.7, 1.2, rz * 0.7, 0, 0xffb347, 1.0, false, 'CRYPT_CANDLE');
          this.ctx.vfxManager.trigger('crypt_pebbles', -rx * 0.5, 2.2, -rz * 0.5, 0, 0x5b6275, 1.0, false, 'CRYPT_PEBBLE');
        }
      }

      if (res.roomCleared) {
        if (!this.ctx.inSandboxRoom && !this.ctx.run.inHub) {
          getCurrentRunRoomNode(this.ctx.run).cleared = true;
        }
        this.ctx.sfx.playRoomClearFanfare();
        this.ctx.vfxManager.trigger(
          EVENT_TO_VFX.room.portal,
          player.x,
          0,
          player.z,
          0,
          0x56ff8c,
          1.0,
          false,
          'ROOM_CLEAR'
        );
        hudDirty = true;
      }

      if (res.playerDied) {
        diedThisFrame = true;
        break;
      }
    }

    if (diedThisFrame) {
      this.setMode('gameover');
      this.syncAllVisuals(1, dt);
      this.ctx.vfxPipeline.render(
      this.ctx.scene,
      this.ctx.cameraRig.camera,
      this.ctx.particles.getActiveCount() > 0 || this.ctx.vfxManager.getActiveCount() > 0
    );
      return;
    }

    // Room special interactions (Lobby hero switch, Treasure Chest, Heal Spring, Shop)
    if (this.ctx.mode === 'lobby' && inputSnap.interactJustPressed && !this.findNearestPickup()) {
      this.handleLobbyInteract();
    } else if (!this.ctx.inSandboxRoom && this.ctx.mode === 'playing' && inputSnap.interactJustPressed && !this.findNearestPickup()) {
      this.handleRoomSpecialInteract();
    }

    // Lobby north portal -> Start Run with 300ms wipe
    if (this.ctx.mode === 'lobby' && this.ctx.wipePhase === 'none') {
      if (player.z <= -this.ctx.currentRoom.halfDepth + 1.45 && Math.abs(player.x) <= 1.9) {
        this.beginWipeTransition(() => {
          this.startRunFromLobby();
        });
      }
    }

    // Check doorway & portal transitions when room is unlocked
    if (this.ctx.mode === 'playing' && !this.ctx.inSandboxRoom && !this.ctx.world.encounter.locked && this.ctx.wipePhase === 'none') {
      this.checkDoorwayOrPortalTrigger();
    }

    const curNearest = this.findNearestPickup()?.id ?? null;
    const activeWid = getActiveWeaponId(player);
    const activeWepDef = WEAPONS[activeWid] ?? WEAPONS.bare_hands;

    if (prevActiveSlot !== player.activeSlotIndex) {
      this.ctx.playerVisual.getWeaponTipWorldPos(activeWepDef.trailAnchor, _vfxAnchorTmp);
      this.ctx.vfxManager.trigger(
        EVENT_TO_VFX.weaponSwap,
        _vfxAnchorTmp.x,
        _vfxAnchorTmp.y,
        _vfxAnchorTmp.z,
        player.facingAngle,
        0xfff3d1,
        1.0
      );
    }

    if (prevPhase !== 'windup' && player.attackPhase === 'windup' && activeWid !== 'bare_hands') {
      this.ctx.playerVisual.getWeaponTipWorldPos(activeWepDef.trailAnchor, _vfxAnchorTmp);
      this.ctx.vfxManager.trigger(
        EVENT_TO_VFX.weaponWindup,
        _vfxAnchorTmp.x,
        _vfxAnchorTmp.y,
        _vfxAnchorTmp.z,
        player.facingAngle,
        0xffe48f,
        1.0
      );
    }

    if (prevPhase !== 'strike' && player.attackPhase === 'strike') {
      if (activeWid === 'bare_hands') {
        const fistId =
          EVENT_TO_VFX.bareHandsCombo[
            Math.min(2, Math.max(0, player.comboStep))
          ];
        const hand = player.comboStep === 1 ? 'left' : 'right';
        this.ctx.playerVisual.getHandWorldPos(hand, _vfxAnchorTmp);
        this.ctx.vfxManager.trigger(
          fistId,
          _vfxAnchorTmp.x,
          0,
          _vfxAnchorTmp.z,
          player.facingAngle,
          0xfff3d1,
          1.0
        );
      } else {
        const weaponVfxId = EVENT_TO_VFX.weapons[activeWid];
        if (weaponVfxId) {
          if (activeWid === 'crag_hammer') {
            const step = activeWepDef.comboSteps[player.comboStep] ?? activeWepDef.comboSteps[0];
            const slamX = player.x + Math.cos(player.facingAngle) * 1.4;
            const slamZ = player.z + Math.sin(player.facingAngle) * 1.4;
            this.ctx.vfxManager.trigger(
              weaponVfxId,
              slamX,
              0,
              slamZ,
              player.facingAngle,
              0xff8a3d,
              step.aoeRadius ?? 2.65
            );
          } else if (activeWid === 'amber_pistol' || activeWid === 'thorn_staff') {
            this.ctx.playerVisual.getWeaponTipWorldPos(activeWepDef.trailAnchor, _vfxAnchorTmp);
            this.ctx.vfxManager.trigger(
              weaponVfxId,
              _vfxAnchorTmp.x,
              0,
              _vfxAnchorTmp.z,
              player.facingAngle,
              activeWid === 'amber_pistol' ? 0xffe48f : 0x63c75a,
              1.0
            );
          } else {
            this.ctx.vfxManager.trigger(
              weaponVfxId,
              player.x,
              0,
              player.z,
              player.facingAngle,
              activeWid === 'iron_sword' ? 0xe0a43b : 0x56ff8c,
              1.0
            );
          }
        }
      }
    }
    if (
      prevNearest !== curNearest ||
      prevComboStep !== player.comboStep ||
      prevPhase !== player.attackPhase ||
      prevState !== player.state
    ) {
      hudDirty = true;
    }

    this.ctx.roomVisual.updateAmbient(this.ctx.time.elapsedReal, dt);
    this.ctx.vfxManager.update(dt, this.ctx.smoothedFrameMs || dt * 1000);
    this.ctx.particles.update(dt);
    this.ctx.combatVfx.update(dt, this.ctx.cameraRig.camera, this.ctx.viewW, this.ctx.viewH);
    stepCameraShake(this.ctx.shake, dt, this.ctx.time.elapsedReal, this.ctx.tuners);
    this.syncAllVisuals(this.ctx.time.alpha, dt);
    if (this.ctx.world.boss?.state === 'intro') {
      this.ctx.cameraRig.updateGameplayFollow(
        this.ctx.world.boss.x * 0.4,
        this.ctx.world.boss.z * 0.45,
        -Math.PI / 2,
        dt,
        this.ctx.shake
      );
    } else {
      this.ctx.cameraRig.updateGameplayFollow(
        player.x,
        player.z,
        this.ctx.lastAimAngle,
        dt,
        this.ctx.shake
      );
    }

    this.ctx.vfxPipeline.render(
      this.ctx.scene,
      this.ctx.cameraRig.camera,
      this.ctx.particles.getActiveCount() > 0 || this.ctx.vfxManager.getActiveCount() > 0
    );

    this.ctx.hudThrottleAccum += dt;
    if (hudDirty || this.ctx.hudThrottleAccum >= 0.1) {
      this.ctx.hudThrottleAccum = 0;
      this.emitHudSnapshot();
    }

    if (this.ctx.debugOpen) {
      this.ctx.debugThrottleAccum += dt;
      if (hudDirty || this.ctx.debugThrottleAccum >= 0.1) {
        this.ctx.debugThrottleAccum = 0;
        this.emitDebugSnapshot();
      }
    }
  };

  private checkDoorwayOrPortalTrigger(): void {
    const p = this.ctx.world.player;
    const room = this.ctx.currentRoom;

    if (this.ctx.run.inHub) {
      // North portal enters next dungeon
      if (p.z <= -room.halfDepth + 1.45 && Math.abs(p.x) <= 1.8) {
        this.beginWipeTransition(() => {
          this.ctx.run.inHub = false;
          const dungeon = getActiveDungeon(this.ctx.run);
          this.enterRunRoomImmediate(dungeon.startRoomId);
        });
      }
      return;
    }

    const node = getCurrentRunRoomNode(this.ctx.run);

    // Exit portal in cleared Dungeon 1/2 final rooms leads to Hub; Boss room leads to Level Complete
    if (room.hasExitPortal && Math.hypot(p.x, p.z) <= 1.25) {
      if (room.isBossArena) {
        this.ctx.levelCompleteOpen = true;
        this.ctx.input.clearHeld();
        this.emitHudSnapshot();
        return;
      }
      const afterDungeon = this.ctx.run.currentDungeonIndex === 1 ? 1 : 2;
      this.beginWipeTransition(() => {
        this.enterHubImmediate(afterDungeon);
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
          const dungeon = getActiveDungeon(this.ctx.run);
          const targetNode = dungeon.rooms[targetId];
          if (targetNode?.roomType === 'boss' && isDungeonBossGateLocked(this.ctx.run)) {
            this.ctx.bossGateWarningTimer = 2.0;
            this.emitHudSnapshot();
            return;
          }
          const entrySide = getOppositeDoor(d.side);
          this.beginWipeTransition(() => {
            this.enterRunRoomImmediate(targetId, entrySide);
          });
          return;
        }
      }
    }
  }

  private handleLobbyInteract(): void {
    const p = this.ctx.world.player;
    for (const slot of LOBBY_HERO_SLOTS) {
      if (slot.id === p.characterId) continue;
      if (Math.hypot(p.x - slot.x, p.z - slot.z) <= 2.2) {
        const isUnlocked = slot.unlocked || this.ctx.toggles.unlockAllHeroes;
        if (!isUnlocked) {
          this.ctx.combatVfx.spawnDamageNumber({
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
        this.ctx.selectedCharacterId = targetCharId;
        swapPlayerCharacter(this.ctx.world, targetCharId);
        const cdef = CHARACTERS[targetCharId];
        this.ctx.sfx.playWeaponSwap();
        this.ctx.vfxManager.trigger(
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
        this.ctx.lobbyHeroCard = {
          id: cdef.id,
          name: cdef.name,
          title: cdef.title,
          dashName: cdef.dash.name,
          skillQName: cdef.skillQ.name,
          skillEName: cdef.skillE.name,
          passiveName: cdef.passiveName,
          passiveSummary: cdef.passiveSummary,
        };
        this.ctx.lobbyHeroCardTimer = 4.5;
        this.emitHudSnapshot();
        if (this.ctx.debugOpen) this.emitDebugSnapshot();
        return;
      }
    }
  }

  private buildLobbyLabels(): LobbyLabelView[] {
    if (this.ctx.mode !== 'lobby') return [];
    const out: LobbyLabelView[] = [];
    const proj = new THREE.Vector3();
    for (const slot of LOBBY_HERO_SLOTS) {
      if (slot.id === this.ctx.world.player.characterId) continue;
      proj.set(slot.x, 2.0, slot.z).project(this.ctx.cameraRig.camera);
      if (proj.z >= -1 && proj.z <= 1) {
        const isUnlocked = slot.unlocked || this.ctx.toggles.unlockAllHeroes;
        out.push({
          id: slot.id,
          text: isUnlocked ? `${slot.name} (${slot.title})` : '?',
          screenX: (proj.x * 0.5 + 0.5) * this.ctx.viewW,
          screenY: (-proj.y * 0.5 + 0.5) * this.ctx.viewH,
          unlocked: isUnlocked,
        });
      }
    }
    proj.set(0, 2.3, -this.ctx.currentRoom.halfDepth + 0.9).project(this.ctx.cameraRig.camera);
    if (proj.z >= -1 && proj.z <= 1) {
      out.push({
        id: 'lobby_start_portal',
        text: 'Start Run',
        screenX: (proj.x * 0.5 + 0.5) * this.ctx.viewW,
        screenY: (-proj.y * 0.5 + 0.5) * this.ctx.viewH,
        unlocked: true,
        isPortal: true,
      });
    }
    return out;
  }

  private handleRoomSpecialInteract(): void {
    const p = this.ctx.world.player;
    const node = getCurrentRunRoomNode(this.ctx.run);
    const rt = this.ctx.currentRoom.roomType;

    if (rt === 'treasure' && !node.chestOpened && Math.hypot(p.x, p.z + 0.5) <= 2.6) {
      node.chestOpened = true;
      const wid = RACK_WEAPON_IDS[node.roomSeed % RACK_WEAPON_IDS.length];
      this.ctx.world.weaponPickups.push({
        id: `tres_wep_${node.id}`,
        weaponId: wid,
        x: 0,
        z: 1.5,
      });
      for (let i = 0; i < 3; i++) {
        this.ctx.world.pickups.push({
          id: `drop_${this.ctx.world.nextPickupId++}`,
          kind: 'coin',
          x: (i - 1) * 1.1,
          z: 0.9,
          vx: (i - 1) * 2.5,
          vz: 2.5,
          ageSec: 0,
          magnetized: false,
        });
      }
      this.ctx.sfx.playRoomClearFanfare();
      this.ctx.vfxManager.trigger(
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
      this.ctx.combatVfx.spawnDamageNumber({
        x: 0,
        y: 1.8,
        z: -0.5,
        text: 'Treasure!',
        color: '#FFE066',
        scale: 1.35,
      });
      this.emitHudSnapshot();
      return;
    }

    const healZ = rt === 'hub' ? -4.5 : -0.5;
    if ((rt === 'heal' || rt === 'hub') && !node.healUsed && Math.hypot(p.x, p.z - healZ) <= 2.6) {
      node.healUsed = true;
      p.hp = p.maxHp;
      p.armor = p.maxArmor;
      p.energy = p.maxEnergy;
      this.ctx.sfx.playPickup('heal_orb');
      this.ctx.vfxManager.trigger(
        EVENT_TO_VFX.room.pickup,
        0,
        0.5,
        healZ,
        0,
        0x56ff8c,
        1.3,
        false,
        'HEAL_SPRING'
      );
      this.ctx.combatVfx.spawnDamageNumber({
        x: p.x,
        y: 1.9,
        z: p.z,
        text: 'Full Restore!',
        color: '#56FF8C',
        scale: 1.3,
      });
      this.emitHudSnapshot();
      return;
    }

    const shopX = rt === 'hub' ? -5.5 : 0;
    const shopZ = rt === 'hub' ? -1.5 : -1.8;
    if ((rt === 'shop' || rt === 'hub') && Math.hypot(p.x - shopX, p.z - shopZ) <= 2.8) {
      this.ctx.shopModalOpen = true;
      this.ctx.input.clearHeld();
      this.emitHudSnapshot();
    }
  }

  private getInteractPrompt(): string | null {
    if (this.ctx.bossGateWarningTimer > 0) {
      return 'Boss gate locked — reveal the Boss Room on your minimap first!';
    }
    const p = this.ctx.world.player;
    if (this.ctx.mode === 'lobby') {
      for (const slot of LOBBY_HERO_SLOTS) {
        if (slot.id === p.characterId) continue;
        if (Math.hypot(p.x - slot.x, p.z - slot.z) <= 2.2) {
          const isUnlocked = slot.unlocked || this.ctx.toggles.unlockAllHeroes;
          return isUnlocked
            ? `R · Switch to ${slot.name} (${slot.title})`
            : 'Locked Hero';
        }
      }
      return null;
    }
    if (this.ctx.inSandboxRoom) return null;
    const node = getCurrentRunRoomNode(this.ctx.run);
    const rt = this.ctx.currentRoom.roomType;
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

  private getShopItems(): { index: number; name: string; cost: number; desc: string; bought: boolean }[] {
    if (this.ctx.inSandboxRoom) return [];
    const node = getCurrentRunRoomNode(this.ctx.run);
    const bought = node.shopPurchasedIndices;
    return [
      { index: 0, name: 'Heart Vessel', cost: 20, desc: '+1 Max Hp & +1 Hp', bought: bought.includes(0) },
      { index: 1, name: 'Iron Plate', cost: 12, desc: '+1 Armor', bought: bought.includes(1) },
      { index: 2, name: 'Mystery Armament', cost: 25, desc: 'Drops a random weapon', bought: bought.includes(2) },
    ];
  }

  private buildBossHudView(): BossHudView | null {
    const b = this.ctx.world.boss;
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

  private buildRunHudInfo(): RunHudInfo | null {
    if (this.ctx.inSandboxRoom) return null;
    const dungeon = getActiveDungeon(this.ctx.run);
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
      seed: this.ctx.run.seedStr,
      levelIndex: this.ctx.run.levelIndex,
      biomeName: BIOMES[this.ctx.run.biomeId].name,
      dungeonIndex: this.ctx.run.currentDungeonIndex,
      inHub: this.ctx.run.inHub,
      currentRoomId: this.ctx.run.currentRoomId,
      roomsVisited,
      totalRooms: rooms.length,
      rooms,
      bossGateLocked: isDungeonBossGateLocked(this.ctx.run),
    };
  }

  private emitHudSnapshot(): void {
    const player = this.ctx.world.player;
    const activeWepId = getActiveWeaponId(player);
    const weapon = WEAPONS[activeWepId] ?? WEAPONS.bare_hands;
    const step = weapon.comboSteps[player.comboStep] ?? weapon.comboSteps[0];
    const biome = BIOMES[this.ctx.currentRoom.biomeId];
    const charDef = CHARACTERS[player.characterId] ?? CHARACTERS[DEFAULT_CHARACTER_ID];
    const nearest = this.findNearestPickup();
    const aliveEnemies = this.ctx.world.enemies.filter((e) => e.aiState !== 'dead').length;

    this.ctx.callbacks.onHudChange({
      mode: this.ctx.mode,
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
      currentDps: Math.round(this.ctx.world.currentDps),
      peakDps: Math.round(this.ctx.world.peakDps),
      lastHitDamage: this.ctx.world.lastHitDamage,
      muted: this.ctx.sfx.isMuted(),
      coins: player.coins,
      roomId: this.ctx.currentRoom.id,
      roomName: this.ctx.currentRoom.name,
      biomeName: biome.name,
      isCombatRoom: Boolean(this.ctx.currentRoom.isCombatRoom),
      encounterStatus: this.ctx.world.encounter.status,
      waveNumber: this.ctx.world.encounter.currentWaveIndex + 1,
      totalWaves: this.ctx.world.encounter.totalWaves,
      enemiesRemaining: aliveEnemies + this.ctx.world.pendingSpawns.length,
      clearBannerSec: Number(this.ctx.world.encounter.clearBannerTimer.toFixed(1)),
      wipePhase: this.ctx.wipePhase,
      fullMapOpen: this.ctx.fullMapOpen,
      interactPrompt: this.getInteractPrompt(),
      shopModalOpen: this.ctx.shopModalOpen,
      shopItems: this.getShopItems(),
      boss: this.buildBossHudView(),
      levelCompleteOpen: this.ctx.levelCompleteOpen,
      levelNumber: this.ctx.run.levelIndex,
      totalLevels: LEVEL_ORDER.length,
      levelBossName: BOSSES[this.ctx.run.bossId]?.name ?? 'Boss',
      levelStats: {
        timeSec: Number(this.ctx.world.simTimeSec.toFixed(1)),
        kills: this.ctx.world.runKills,
        damageTaken: this.ctx.world.runDamageTaken,
        parries: this.ctx.world.runParries,
      },
      hasSave: this.ctx.hasSave,
      settings: {
        muted: this.ctx.sfx.isMuted(),
        shakeEnabled: this.ctx.tuners.shakeEnabled,
        showDamageNumbers: this.ctx.showDamageNumbers,
      },
      lobbyLabels: this.buildLobbyLabels(),
      lobbyHeroCard: this.ctx.lobbyHeroCard,
      run: this.ctx.inSandboxRoom || this.ctx.mode === 'lobby' || this.ctx.mode === 'title' ? null : this.buildRunHudInfo(),
      vfxLab: this.ctx.mode === 'vfxlab' ? this.buildVfxLabSnapshot() : null,
    });
  }

  private buildVfxLabSnapshot(): VfxLabSnapshot {
    const spec = VFX_EFFECTS[this.ctx.vfxLabSelectedId] ?? VFX_EFFECTS.parry;
    const active = this.ctx.vfxManager.getActiveSlotInfo(0);
    const budget = this.ctx.vfxManager.getBudgetState();
    return {
      selectedEffectId: this.ctx.vfxLabSelectedId,
      playing: this.ctx.vfxLabPlaying,
      loop: this.ctx.vfxLabLoop,
      speed: this.ctx.vfxLabSpeed,
      elapsedMs: active ? active.elapsedMs : 0,
      totalMs: active ? active.totalMs : getVfxTotalDurationMs(spec),
      currentBeat: active ? active.currentBeat : 'buildup',
      bloomEnabled: this.ctx.vfxPipeline.bloomSettings.enabled,
      bloomSupported: this.ctx.vfxPipeline.bloomSupported,
      depthSoftEnabled: this.ctx.vfxPipeline.depthSoftEnabled,
      depthSupported: this.ctx.vfxPipeline.depthSupported,
      tier: budget.tier,
      vfxDrawCalls: this.ctx.vfxManager.getActiveDrawCalls(),
      vfxDrawCallBudget: budget.drawCallBudget,
      particleCount: this.ctx.particles.getActiveCount(),
      downgradeStage: budget.downgradeStage,
      frameMs: this.ctx.smoothedFrameMs || 16.6,
      telegraphScrub: this.ctx.vfxLabTelegraphScrub,
      telegraphShape: this.ctx.vfxLabTelegraphShape,
    };
  }

  public vfxLabSetTelegraphScrub(progress: number, shape?: 'circle' | 'line' | 'cone'): void {
    this.ctx.vfxLabTelegraphScrub = Math.max(0, Math.min(1, progress));
    if (shape) this.ctx.vfxLabTelegraphShape = shape;
    this.emitHudSnapshot();
  }

  public vfxLabStressTest(): void {
    this.ctx.vfxManager.runStressTestBurst();
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public vfxLabBossStressTest(): void {
    this.ctx.vfxManager.runBossStressTestBurst();
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public enterVfxLab(): void {
    if (this.ctx.mode !== 'vfxlab') {
      this.ctx.vfxLabPrevMode = this.ctx.mode === 'title' || this.ctx.mode === 'char_select' ? 'lobby' : this.ctx.mode;
    }
    this.ctx.vfxManager.clearAll();
    const labRoom: RoomTemplate = {
      ...PHASE1_TEST_ROOM,
      id: 'vfxlab_studio',
      name: 'VFXLab Studio',
      halfWidth: 10,
      halfDepth: 10,
      hasDummies: true,
      obstacles: [],
      weaponPickups: [],
      hazards: [],
    };
    this.ctx.inSandboxRoom = true;
    this.ctx.currentRoom = labRoom;
    switchWorldRoom(this.ctx.world, labRoom);
    if (this.ctx.world.dummies.length > 1) {
      this.ctx.world.dummies.splice(1);
    }
    if (this.ctx.world.dummies.length === 1) {
      this.ctx.world.dummies[0].x = 0;
      this.ctx.world.dummies[0].z = -1.2;
    }
    this.rebuildVisualsForCurrentWorld();
    this.ctx.world.player.x = 0;
    this.ctx.world.player.z = 3.2;
    this.ctx.cameraRig.snapToPlayer(0, 0.5);
    this.setMode('vfxlab');
    this.ctx.vfxLabPlaying = true;
    this.vfxLabPlay();
  }

  public exitVfxLab(): void {
    this.ctx.vfxManager.clearAll();
    if (this.ctx.vfxLabPrevMode === 'lobby') {
      this.enterLobby();
    } else {
      this.enterLobby();
    }
  }

  public vfxLabSelectEffect(id: string): void {
    if (!VFX_EFFECTS[id]) return;
    this.ctx.vfxLabSelectedId = id;
    this.vfxLabPlay();
  }

  public vfxLabPlay(): void {
    this.ctx.vfxManager.clearAll();
    this.ctx.vfxManager.trigger(
      this.ctx.vfxLabSelectedId,
      0,
      0,
      0,
      0,
      0xffe48f,
      1.0,
      this.ctx.vfxLabLoop
    );
    this.emitHudSnapshot();
  }

  public vfxLabTogglePause(): void {
    this.ctx.vfxLabPlaying = !this.ctx.vfxLabPlaying;
    this.emitHudSnapshot();
  }

  public vfxLabToggleLoop(): void {
    this.ctx.vfxLabLoop = !this.ctx.vfxLabLoop;
    this.vfxLabPlay();
  }

  public vfxLabSetSpeed(speed: 0.1 | 0.25 | 1): void {
    this.ctx.vfxLabSpeed = speed;
    this.emitHudSnapshot();
  }

  public vfxLabStepFrame(dir: -1 | 1): void {
    this.ctx.vfxLabPlaying = false;
    if (this.ctx.vfxManager.getActiveCount() === 0) {
      this.ctx.vfxManager.trigger(
        this.ctx.vfxLabSelectedId,
        0,
        0,
        0,
        0,
        0xffe48f,
        1.0,
        this.ctx.vfxLabLoop
      );
    }
    this.ctx.vfxManager.stepExactMs(dir * 16.67);
    this.emitHudSnapshot();
  }

  public vfxLabToggleBloom(): void {
    this.updateBloomSettings({ enabled: !this.ctx.vfxPipeline.bloomSettings.enabled });
    this.emitHudSnapshot();
  }

  public vfxLabToggleDepthSoft(): void {
    this.ctx.vfxPipeline.depthSoftEnabled = !this.ctx.vfxPipeline.depthSoftEnabled;
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public vfxLabSetTier(tier: VfxQualityTier): void {
    this.ctx.vfxManager.budget.setTierManual(tier);
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public runVfxAllocCheck(): void {
    this.ctx.vfxManager.runZeroAllocCheck(100);
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  private emitDebugSnapshot(): void {
    const info = this.ctx.renderer.info;
    const player = this.ctx.world.player;
    const charDef = CHARACTERS[player.characterId] ?? CHARACTERS[DEFAULT_CHARACTER_ID];
    const weaponDpsCopy: Record<string, { dps: number; totalDamage: number }> = {};
    for (const [wid, bucket] of Object.entries(this.ctx.world.weaponDps)) {
      weaponDpsCopy[wid] = { dps: Math.round(bucket.dps), totalDamage: bucket.totalDamage };
    }

    this.ctx.callbacks.onDebugChange({
      fps: this.ctx.smoothedFps,
      frameMs: this.ctx.smoothedFrameMs,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      entityCount:
        1 +
        this.ctx.world.dummies.length +
        this.ctx.world.enemies.length +
        this.ctx.currentRoom.obstacles.length +
        this.ctx.world.weaponPickups.length +
        this.ctx.world.projectiles.length,
      poolActive: this.ctx.particles.getActiveCount() + this.ctx.combatVfx.getActiveCount(),
      poolCapacity: this.ctx.particles.capacity + 58,
      isSoftwareGl: this.ctx.isSoftwareGl,
      characterId: charDef.id,
      characterName: charDef.name,
      playerX: Number(player.x.toFixed(2)),
      playerZ: Number(player.z.toFixed(2)),
      playerVx: Number(player.vx.toFixed(2)),
      playerVz: Number(player.vz.toFixed(2)),
      playerState: player.state,
      hp: player.hp,
      maxHp: player.maxHp,
      armor: player.armor,
      maxArmor: player.maxArmor,
      armorRegenActive: player.armorRegenActive,
      energy: Math.round(player.energy),
      maxEnergy: player.maxEnergy,
      iFrameTimer: Number(Math.max(player.iFrameTimer, player.dashIFrameRemaining).toFixed(2)),
      dashIFrameMs: Math.round(player.dashIFrameRemaining * 1000),
      dashDirMode: player.dashDirMode,
      dashDirX: Number(player.dashDirX.toFixed(2)),
      dashDirZ: Number(player.dashDirZ.toFixed(2)),
      backstepRayBlocked: player.backstepRayBlocked,
      dashCooldown: Number(player.dashCooldownTimer.toFixed(2)),
      skillQCooldown: Number(player.skillQCooldown.toFixed(2)),
      skillECooldown: Number(player.skillECooldown.toFixed(2)),
      parryWindowRemainingMs: Math.round(player.parryWindowTimer * 1000),
      guardHeld: player.guardHeld,
      counterBuffSec: Number(player.counterBuffTimer.toFixed(1)),
      weaponId: getActiveWeaponId(player),
      weaponSlots: [player.weaponSlots[0], player.weaponSlots[1]],
      activeSlotIndex: player.activeSlotIndex,
      comboStep: player.comboStep,
      attackPhase: player.attackPhase,
      totalAttacks: player.totalAttacks,
      seed: this.ctx.seedStr,
      timeScale: Number(getEffectiveTimeScale(this.ctx.time).toFixed(2)),
      hitstopRemainingMs: Math.round(player.hitstopTimer * 1000),
      shakeTrauma: Number(this.ctx.shake.trauma.toFixed(2)),
      sparrerState:
        this.ctx.world.dummies.find((d) => d.attacksWithTelegraph)?.aiState ?? 'idle',
      sparrerTimerSec: Number(
        (this.ctx.world.dummies.find((d) => d.attacksWithTelegraph)?.aiTimer ?? 0).toFixed(2)
      ),
      hitLog: this.ctx.world.hitLog.map((e) => ({ ...e })),
      eventLog: this.ctx.world.eventLog.map((e) => ({ ...e })),
      weaponDps: weaponDpsCopy,
      roomId: this.ctx.currentRoom.id,
      simTimeSec: Number(this.ctx.world.simTimeSec.toFixed(2)),
      encounterStatus: this.ctx.world.encounter.status,
      waveNumber: this.ctx.world.encounter.currentWaveIndex + 1,
      totalWaves: this.ctx.world.encounter.totalWaves,
      activeTokenHolders: Array.from(this.ctx.world.attackTokens),
      maxAttackTokens: this.ctx.world.maxAttackTokens,
      enemyCount: this.ctx.world.enemies.filter((e) => e.aiState !== 'dead').length,
      hazardCount: this.ctx.world.hazards.length,
      destructibleRemaining: this.ctx.world.destructibles.filter((d) => !d.broken).length,
      inBogSlow: player.inBogSlow,
      boss: this.buildBossHudView(),
      run: this.buildRunHudInfo(),
      tuners: { ...this.ctx.tuners },
      toggles: { ...this.ctx.toggles },
      bloom: {
        ...this.ctx.vfxPipeline.bloomSettings,
        bloomSupported: this.ctx.vfxPipeline.bloomSupported,
        depthSupported: this.ctx.vfxPipeline.depthSupported,
        depthSoftEnabled: this.ctx.vfxPipeline.depthSoftEnabled,
      },
      vfx: {
        budget: this.ctx.vfxManager.getBudgetState(),
        activeEffects: this.ctx.vfxManager.getActiveEffectsSummary().slice(),
        particleCount: this.ctx.particles.getActiveCount(),
        lastEvents: this.ctx.vfxManager.getLast10Events().slice(),
        hotPathAllocations: this.ctx.vfxManager.getHotPathAllocations(),
        legacyVfxCallsThisFrame: this.ctx.legacyVfxCallsThisFrame,
        rendererString: this.ctx.vfxPipeline.rendererString,
        perfOptions: { ...this.ctx.vfxPipeline.perfOptions },
        telegraphCount: this.ctx.vfxManager.telegraphPass.getActiveTelegraphCount(),
        telegraphDrawCalls: this.ctx.vfxManager.telegraphPass.getTelegraphDrawCalls(),
        parryCueLog: this.ctx.vfxManager.getParryCueLog().slice(),
      },
      crypt: {
        hazardsEnabled: this.ctx.hazardsEnabledDebug,
        safeCollapsePath: validateSafePathBetweenDoors(
          this.ctx.currentRoom,
          new Set(
            this.ctx.world.hazards
              .filter((h) => h.kind === 'collapsing_tile' && h.phase === 'active')
              .map((h) => h.id)
          )
        ),
        bossOrbitersAlive: this.ctx.world.boss ? this.ctx.world.boss.orbiters.filter((o) => o.hp > 0).length : 0,
        bossOrbitersTotal: this.ctx.world.boss ? this.ctx.world.boss.orbiters.length : 0,
        activeHazards: this.ctx.world.hazards.length,
      },
    });
  }

  public debugBreakBossOrbiters(): void {
    if (this.ctx.world.boss) {
      for (const orb of this.ctx.world.boss.orbiters) orb.hp = 0;
    }
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public debugToggleHazards(): void {
    this.ctx.hazardsEnabledDebug = !this.ctx.hazardsEnabledDebug;
    if (!this.ctx.hazardsEnabledDebug) {
      this.ctx.world.hazards = [];
    } else {
      this.ctx.world.hazards = (this.ctx.currentRoom.hazards ?? []).map((h, i) => ({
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
    this.emitHudSnapshot();
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public debugTriggerCollapseTiles(): void {
    for (const h of this.ctx.world.hazards) {
      if (h.kind === 'collapsing_tile' && h.phase === 'dormant') {
        h.phase = 'telegraph';
        h.timer = 0.75;
      }
    }
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public updatePerfOptions(patch: Partial<PerfOptions>): void {
    this.ctx.vfxPipeline.applyPerfOptions(patch);
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public updateBloomSettings(patch: Partial<BloomSettings>): void {
    this.ctx.vfxPipeline.applyBloomSettings(patch);
    if (this.ctx.debugOpen) this.emitDebugSnapshot();
  }

  public dispose(): void {
    this.loop.stop();
    this.resizeObserver.disconnect();
    this.ctx.input.dispose();
    this.ctx.roomVisual.dispose();
    this.ctx.playerVisual.dispose();
    for (const d of this.ctx.dummyVisuals) d.dispose();
    for (const rig of this.ctx.enemyVisuals.values()) rig.dispose();
    this.ctx.enemyVisuals.clear();
    if (this.ctx.bossVisual) {
      this.ctx.bossVisual.dispose();
      this.ctx.bossVisual = null;
    }
    this.ctx.particles.dispose();
    this.ctx.vfxManager.dispose();
    this.ctx.combatVfx.dispose();
    this.ctx.vfxPipeline.dispose();
    this.ctx.vfxAtlas.dispose();
    this.ctx.envTexture.dispose();
    this.ctx.renderer.dispose();
    if (this.ctx.renderer.domElement.parentNode === this.ctx.container) {
      this.ctx.container.removeChild(this.ctx.renderer.domElement);
    }
  }
}

