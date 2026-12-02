import * as THREE from 'three';
import { createCameraRig } from '../core/camera';
import { InputManager } from '../core/input';
import { createRenderLoop, detectSoftwareWebGL, type LoopController } from '../core/loop';
import { hashStringSeed } from '../core/math';
import { createTimeState } from '../core/time';
import { BIOMES } from '../data/biomes';
import { DEFAULT_CHARACTER_ID } from '../data/characters';
import type { EnemyArchetypeId } from '../data/enemies';
import { LOBBY_HUB_ROOM, PHASE1_TEST_ROOM } from '../data/rooms';
import { createDummyVisualRig, type DummyVisualRig } from '../entities/dummy';
import { createPlayerVisualRig } from '../entities/player';
import { createSimulationWorld, resolveWeaponCompare } from '../game/simulation';
import { SoundSynth } from '../systems/audio/sfx';
import {
  createCameraShakeState,
  loadCombatTuners,
  type CombatFeelTuners,
  type WeaponTunerOverride,
} from '../systems/combat/feel';
import { generateRunState } from '../systems/dungeon';
import { buildRoomScene } from '../systems/render/roomBuilder';
import {
  createConfiguredRenderer,
  createVfxRenderPipeline,
  setupSceneLighting,
  type BloomSettings,
  type PerfOptions,
} from '../systems/render/rendererSetup';
import { detectMobileDevice, type VfxQualityTier } from '../systems/vfx/budget';
import { CombatVfxPool } from '../systems/vfx/combatVfx';
import { createVfxTextureAtlas } from '../systems/vfx/kit/ProceduralVfxTextures';
import { ParticlePool } from '../systems/vfx/particlePool';
import { VfxManager } from '../systems/vfx/vfxManager';
import type { EngineContext } from './context';
import { runEngineFrame } from './frame';
import {
  closeCharacterSelect,
  enterLobby,
  openCharacterSelect,
  returnToTitle,
  selectCharacter,
  startRunFromLobby,
  swapCharacterLive,
} from './modes/lobby';
import {
  advanceToNextDungeon,
  advanceToNextLevel,
  buyShopItem,
  closeShopModal,
  debugBreakBossOrbiters,
  debugForceBossPhase,
  debugKillBoss,
  debugSpawnBossInArena,
  debugToggleHazards,
  debugTriggerBossBreak,
  debugTriggerCollapseTiles,
  jumpToLevel,
  openBossGateDebug,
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
  enterVfxLab,
  exitVfxLab,
  runVfxAllocCheck,
  vfxLabBossStressTest,
  vfxLabPlay,
  vfxLabSelectEffect,
  vfxLabSetSpeed,
  vfxLabSetTelegraphScrub,
  vfxLabSetTier,
  vfxLabStepFrame,
  vfxLabStressTest,
  vfxLabToggleBloom,
  vfxLabToggleDepthSoft,
  vfxLabToggleLoop,
  vfxLabTogglePause,
} from './modes/vfxLab';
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
import { rebuildVisualsForCurrentWorld, syncAllVisuals } from './sync';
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
import { emitDebugSnapshot } from './views/debugSnapshot';
import { emitHudSnapshot } from './views/hudSnapshot';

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

/** Thin orchestrator tying together Three.js subsystems, input, frame loop, and mode/view modules. */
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
        if (this.ctx.debugOpen) emitDebugSnapshot(this.ctx);
      },
      onTogglePause: () => {
        if (this.ctx.mode === 'playing') {
          if (this.ctx.world.player.pendingWeaponPickup) {
            resolveWeaponCompare(this.ctx.world, false);
            emitHudSnapshot(this.ctx);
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
        emitHudSnapshot(this.ctx);
      },
      onToggleMap: () => {
        if (this.ctx.mode === 'playing' && !this.ctx.inSandboxRoom) {
          this.ctx.fullMapOpen = !this.ctx.fullMapOpen;
          emitHudSnapshot(this.ctx);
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
      emitHud: () => emitHudSnapshot(this.ctx),
      emitDebug: () => emitDebugSnapshot(this.ctx),
      setMode: (next) => this.setMode(next),
      syncAllVisuals: (alpha, realDt) => syncAllVisuals(this.ctx, alpha, realDt),
      rebuildVisuals: () => rebuildVisualsForCurrentWorld(this.ctx),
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
      syncAllVisuals(this.ctx, 1, 0.016);
    }

    this.loop = createRenderLoop(renderer, isSoftwareGl, (rawDtSec) =>
      runEngineFrame(this.ctx, rawDtSec)
    );
    this.loop.start();
  }

  private setMode(next: GameModeState): void {
    this.ctx.mode = next;
    document.body.dataset.state = next;
    this.ctx.input.clearHeld();
    this.ctx.roomVisual.setPreviewPedestalVisible(next === 'char_select', 0, 4.5);
    if (next !== 'playing' && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    emitHudSnapshot(this.ctx);
    if (this.ctx.debugOpen) emitDebugSnapshot(this.ctx);
  }

  public setDebugOpen(open: boolean): void { setDebugOpen(this.ctx, open); }
  public getMode(): GameModeState { return this.ctx.mode; }
  public openCharacterSelect(): void { openCharacterSelect(this.ctx); }
  public closeCharacterSelect(): void { closeCharacterSelect(this.ctx); }
  public selectCharacter(characterId: string): void { selectCharacter(this.ctx, characterId); }
  public swapCharacterLive(): void { swapCharacterLive(this.ctx); }
  public resolvePendingWeaponCompare(replaceActiveSlot: boolean): void { resolvePendingWeaponCompare(this.ctx, replaceActiveSlot); }
  public updateTuners(patch: Partial<CombatFeelTuners>): void { updateTuners(this.ctx, patch); }
  public updateWeaponTuner(weaponId: string, patch: Partial<WeaponTunerOverride>): void { updateWeaponTuner(this.ctx, weaponId, patch); }
  public saveTuners(): void { saveTuners(this.ctx); }
  public loadTuners(): void { loadTuners(this.ctx); }
  public resetTuners(): void { resetTuners(this.ctx); }
  public updateDebugToggles(patch: Partial<DebugToggles>): void { updateDebugToggles(this.ctx, patch); }
  public updateSettings(patch: Partial<{ muted: boolean; shakeEnabled: boolean; showDamageNumbers: boolean }>): void { updateSettings(this.ctx, patch); }
  public enterLobby(): void { enterLobby(this.ctx); }
  public startRunFromLobby(): void { startRunFromLobby(this.ctx); }
  public startGame(): void { startGame(this.ctx); }
  public resumeGame(): void { resumeGame(this.ctx); }
  public toggleFullMap(): void { toggleFullMap(this.ctx); }
  public switchRoom(roomId: string): void { switchRoom(this.ctx, roomId); }
  public teleportToRunRoom(roomId: string): void { teleportToRunRoom(this.ctx, roomId); }
  public advanceToNextDungeon(): void { advanceToNextDungeon(this.ctx); }
  public teleportToBossRoom(): void { teleportToBossRoom(this.ctx); }
  public openBossGateDebug(): void { openBossGateDebug(this.ctx); }
  public closeShopModal(): void { closeShopModal(this.ctx); }
  public buyShopItem(index: number): void { buyShopItem(this.ctx, index); }
  public spawnDebugWave(archetypeId: EnemyArchetypeId, count: number): void { spawnDebugWave(this.ctx, archetypeId, count); }
  public retryArena(): void { retryArena(this.ctx); }
  public advanceToNextLevel(): void { advanceToNextLevel(this.ctx); }
  public jumpToLevel(levelNumber: number, toBossRoom = false): void { jumpToLevel(this.ctx, levelNumber, toBossRoom); }
  public debugForceBossPhase(phase: 2 | 3): void { debugForceBossPhase(this.ctx, phase); }
  public debugTriggerBossBreak(): void { debugTriggerBossBreak(this.ctx); }
  public debugKillBoss(): void { debugKillBoss(this.ctx); }
  public debugSpawnBossInArena(bossId?: string): void { debugSpawnBossInArena(this.ctx, bossId); }
  public returnToTrainingCourtyard(): void { returnToTrainingCourtyard(this.ctx); }
  public restartRun(newSeed?: string): void { restartRun(this.ctx, newSeed); }
  public returnToTitle(): void { returnToTitle(this.ctx); }
  public toggleMute(): void { toggleMute(this.ctx); }
  public togglePause(): void { togglePause(this.ctx); }
  public vfxLabSetTelegraphScrub(progress: number, shape?: 'circle' | 'line' | 'cone'): void { vfxLabSetTelegraphScrub(this.ctx, progress, shape); }
  public vfxLabStressTest(): void { vfxLabStressTest(this.ctx); }
  public vfxLabBossStressTest(): void { vfxLabBossStressTest(this.ctx); }
  public enterVfxLab(): void { enterVfxLab(this.ctx); }
  public exitVfxLab(): void { exitVfxLab(this.ctx); }
  public vfxLabSelectEffect(id: string): void { vfxLabSelectEffect(this.ctx, id); }
  public vfxLabPlay(): void { vfxLabPlay(this.ctx); }
  public vfxLabTogglePause(): void { vfxLabTogglePause(this.ctx); }
  public vfxLabToggleLoop(): void { vfxLabToggleLoop(this.ctx); }
  public vfxLabSetSpeed(speed: 0.1 | 0.25 | 1): void { vfxLabSetSpeed(this.ctx, speed); }
  public vfxLabStepFrame(dir: -1 | 1): void { vfxLabStepFrame(this.ctx, dir); }
  public vfxLabToggleBloom(): void { vfxLabToggleBloom(this.ctx); }
  public vfxLabToggleDepthSoft(): void { vfxLabToggleDepthSoft(this.ctx); }
  public vfxLabSetTier(tier: VfxQualityTier): void { vfxLabSetTier(this.ctx, tier); }
  public runVfxAllocCheck(): void { runVfxAllocCheck(this.ctx); }
  public debugBreakBossOrbiters(): void { debugBreakBossOrbiters(this.ctx); }
  public debugToggleHazards(): void { debugToggleHazards(this.ctx); }
  public debugTriggerCollapseTiles(): void { debugTriggerCollapseTiles(this.ctx); }
  public updatePerfOptions(patch: Partial<PerfOptions>): void { updatePerfOptions(this.ctx, patch); }
  public updateBloomSettings(patch: Partial<BloomSettings>): void { updateBloomSettings(this.ctx, patch); }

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
