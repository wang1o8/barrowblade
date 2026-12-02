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

import type { EngineContext } from './context';
import { findNearestPickup } from './context';
import {
  closeCharacterSelect,
  enterLobby,
  handleLobbyInteract,
  openCharacterSelect,
  returnToTitle,
  selectCharacter,
  startRunFromLobby,
  swapCharacterLive,
} from './modes/lobby';
import {
  advanceToNextDungeon,
  advanceToNextLevel,
  beginWipeTransition,
  buyShopItem,
  checkDoorwayOrPortalTrigger,
  closeShopModal,
  debugBreakBossOrbiters,
  debugForceBossPhase,
  debugKillBoss,
  debugSpawnBossInArena,
  debugToggleHazards,
  debugTriggerBossBreak,
  debugTriggerCollapseTiles,
  handleRoomSpecialInteract,
  jumpToLevel,
  openBossGateDebug,
  resetRun,
  resolvePendingWeaponCompare,
  restartRun,
  resumeGame,
  retryArena,
  returnToTrainingCourtyard,
  spawnDebugWave,
  startGame,
  switchRoom,
  teleportToBossRoom,
  teleportToRunRoom,
  toggleFullMap,
  togglePause,
} from './modes/run';
import {
  rebuildVisualsForCurrentWorld,
  syncAllVisuals,
} from './sync';
import { syncPlayerCombatVfx } from './sync/playerVisual';
import { emitStepSimFeedback, syncUnifiedTelegraphs } from './sync/vfxSync';
import { emitDebugSnapshot } from './views/debugSnapshot';
import { emitHudSnapshot } from './views/hudSnapshot';
import {
  loadTuners,
  resetTuners,
  saveTuners,
  setDebugOpen,
  toggleMute,
  updateBloomSettings,
  updateDebugToggles,
  updatePerfOptions,
  updateSettings,
  updateTuners,
  updateWeaponTuner,
} from './settings';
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
  public setDebugOpen(open: boolean): void {
    setDebugOpen(this.ctx, open);
  }

  public getMode(): GameModeState {
    return this.ctx.mode;
  }

  public openCharacterSelect(): void {
    openCharacterSelect(this.ctx);
  }

  public closeCharacterSelect(): void {
    closeCharacterSelect(this.ctx);
  }

  public selectCharacter(characterId: string): void {
    selectCharacter(this.ctx, characterId);
  }

  public swapCharacterLive(): void {
    swapCharacterLive(this.ctx);
  }

  public resolvePendingWeaponCompare(replaceActiveSlot: boolean): void {
    resolvePendingWeaponCompare(this.ctx, replaceActiveSlot);
  }

  public updateTuners(patch: Partial<CombatFeelTuners>): void {
    updateTuners(this.ctx, patch);
  }

  public updateWeaponTuner(weaponId: string, patch: Partial<WeaponTunerOverride>): void {
    updateWeaponTuner(this.ctx, weaponId, patch);
  }

  public saveTuners(): void {
    saveTuners(this.ctx);
  }

  public loadTuners(): void {
    loadTuners(this.ctx);
  }

  public resetTuners(): void {
    resetTuners(this.ctx);
  }

  public updateDebugToggles(patch: Partial<DebugToggles>): void {
    updateDebugToggles(this.ctx, patch);
  }

  public updateSettings(patch: Partial<{ muted: boolean; shakeEnabled: boolean; showDamageNumbers: boolean }>): void {
    updateSettings(this.ctx, patch);
  }

  public enterLobby(): void {
    enterLobby(this.ctx);
  }

  public startRunFromLobby(): void {
    startRunFromLobby(this.ctx);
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
    startGame(this.ctx);
  }

  public resumeGame(): void {
    resumeGame(this.ctx);
  }

  public toggleFullMap(): void {
    toggleFullMap(this.ctx);
  }

  public switchRoom(roomId: string): void {
    switchRoom(this.ctx, roomId);
  }

  public teleportToRunRoom(roomId: string): void {
    teleportToRunRoom(this.ctx, roomId);
  }

  public advanceToNextDungeon(): void {
    advanceToNextDungeon(this.ctx);
  }

  public teleportToBossRoom(): void {
    teleportToBossRoom(this.ctx);
  }

  public openBossGateDebug(): void {
    openBossGateDebug(this.ctx);
  }

  public closeShopModal(): void {
    closeShopModal(this.ctx);
  }

  public buyShopItem(index: number): void {
    buyShopItem(this.ctx, index);
  }

  public spawnDebugWave(archetypeId: EnemyArchetypeId, count: number): void {
    spawnDebugWave(this.ctx, archetypeId, count);
  }

  public retryArena(): void {
    retryArena(this.ctx);
  }

  public advanceToNextLevel(): void {
    advanceToNextLevel(this.ctx);
  }

  public jumpToLevel(levelNumber: number, toBossRoom = false): void {
    jumpToLevel(this.ctx, levelNumber, toBossRoom);
  }

  public debugForceBossPhase(phase: 2 | 3): void {
    debugForceBossPhase(this.ctx, phase);
  }

  public debugTriggerBossBreak(): void {
    debugTriggerBossBreak(this.ctx);
  }

  public debugKillBoss(): void {
    debugKillBoss(this.ctx);
  }

  public debugSpawnBossInArena(bossId?: string): void {
    debugSpawnBossInArena(this.ctx, bossId);
  }

  public returnToTrainingCourtyard(): void {
    returnToTrainingCourtyard(this.ctx);
  }

  public restartRun(newSeed?: string): void {
    restartRun(this.ctx, newSeed);
  }

  public returnToTitle(): void {
    returnToTitle(this.ctx);
  }

  public toggleMute(): void {
    toggleMute(this.ctx);
  }

  public togglePause(): void {
    togglePause(this.ctx);
  }

  private rebuildVisualsForCurrentWorld(): void {
    rebuildVisualsForCurrentWorld(this.ctx);
  }

  private syncAllVisuals(alpha: number, realDt: number): void {
    syncAllVisuals(this.ctx, alpha, realDt);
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
    const prevNearest = findNearestPickup(this.ctx)?.id ?? null;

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

      if (emitStepSimFeedback(this.ctx, res)) {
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
    if (this.ctx.mode === 'lobby' && inputSnap.interactJustPressed && !findNearestPickup(this.ctx)) {
      handleLobbyInteract(this.ctx);
    } else if (!this.ctx.inSandboxRoom && this.ctx.mode === 'playing' && inputSnap.interactJustPressed && !findNearestPickup(this.ctx)) {
      handleRoomSpecialInteract(this.ctx);
    }

    // Lobby north portal -> Start Run with 300ms wipe
    if (this.ctx.mode === 'lobby' && this.ctx.wipePhase === 'none') {
      if (player.z <= -this.ctx.currentRoom.halfDepth + 1.45 && Math.abs(player.x) <= 1.9) {
        beginWipeTransition(this.ctx, () => {
          startRunFromLobby(this.ctx);
        });
      }
    }

    // Check doorway & portal transitions when room is unlocked
    if (this.ctx.mode === 'playing' && !this.ctx.inSandboxRoom && !this.ctx.world.encounter.locked && this.ctx.wipePhase === 'none') {
      checkDoorwayOrPortalTrigger(this.ctx);
    }

    const curNearest = findNearestPickup(this.ctx)?.id ?? null;
    syncPlayerCombatVfx(this.ctx, prevActiveSlot, prevPhase);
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

  private emitHudSnapshot(): void {
    emitHudSnapshot(this.ctx);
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
    emitDebugSnapshot(this.ctx);
  }

  public debugBreakBossOrbiters(): void {
    debugBreakBossOrbiters(this.ctx);
  }

  public debugToggleHazards(): void {
    debugToggleHazards(this.ctx);
  }

  public debugTriggerCollapseTiles(): void {
    debugTriggerCollapseTiles(this.ctx);
  }

  public updatePerfOptions(patch: Partial<PerfOptions>): void {
    updatePerfOptions(this.ctx, patch);
  }

  public updateBloomSettings(patch: Partial<BloomSettings>): void {
    updateBloomSettings(this.ctx, patch);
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

