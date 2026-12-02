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
} from './simulation';

const _vfxAnchorTmp = new THREE.Vector3();

export type GameModeState =
  | 'title'
  | 'char_select'
  | 'lobby'
  | 'playing'
  | 'paused'
  | 'gameover'
  | 'vfxlab';

export interface LobbyLabelView {
  id: string;
  text: string;
  screenX: number;
  screenY: number;
  unlocked: boolean;
  isPortal?: boolean;
}

export interface LobbyHeroCardView {
  id: string;
  name: string;
  title: string;
  dashName: string;
  skillQName: string;
  skillEName: string;
  passiveName: string;
  passiveSummary: string;
}

export interface BossHudView {
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  phase: 1 | 2 | 3;
  posture: number;
  maxPosture: number;
  state: string;
  beat: string;
  activeAttackName: string | null;
  fightTimeSec: number;
  totalDamageTaken: number;
  damageBySource: Record<string, number>;
  bossHitLog: {
    id: number;
    timeSec: number;
    stepName: string;
    rawDamage: number;
    rawMult: number;
    cappedMult: number;
    finalDamage: number;
    flags: string;
  }[];
}

export interface WeaponCompareView {
  pickupId: string;
  activeWeaponId: string;
  newWeaponId: string;
}

export interface HudSnapshot {
  mode: GameModeState;
  characterId: string;
  characterName: string;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  armorRegenActive: boolean;
  armorBreakFlash: boolean;
  energy: number;
  maxEnergy: number;
  weaponId: string;
  weaponName: string;
  weaponSlots: [string | null, string | null];
  activeSlotIndex: 0 | 1;
  comboStep: number;
  comboStepName: string;
  attackPhase: string;
  guardActive: boolean;
  parryActive: boolean;
  counterBuffSec: number;
  spellflowSec: number;
  dashName: string;
  dashReady: boolean;
  dashCooldown: number;
  skillQName: string;
  skillQCooldown: number;
  skillQMaxCooldown: number;
  skillEName: string;
  skillECooldown: number;
  skillEMaxCooldown: number;
  nearbyPickupWeaponName: string | null;
  pendingWeaponCompare: WeaponCompareView | null;
  currentDps: number;
  peakDps: number;
  lastHitDamage: number;
  muted: boolean;
  coins: number;
  roomId: string;
  roomName: string;
  biomeName: string;
  isCombatRoom: boolean;
  encounterStatus: 'idle' | 'locked' | 'cleared';
  waveNumber: number;
  totalWaves: number;
  enemiesRemaining: number;
  clearBannerSec: number;
  wipePhase: 'none' | 'closing' | 'opening';
  fullMapOpen: boolean;
  interactPrompt: string | null;
  shopModalOpen: boolean;
  shopItems: { index: number; name: string; cost: number; desc: string; bought: boolean }[];
  boss: BossHudView | null;
  levelCompleteOpen: boolean;
  levelNumber: number;
  totalLevels: number;
  levelBossName: string;
  levelStats: { timeSec: number; kills: number; damageTaken: number; parries: number };
  hasSave: boolean;
  settings: { muted: boolean; shakeEnabled: boolean; showDamageNumbers: boolean };
  lobbyLabels: LobbyLabelView[];
  lobbyHeroCard: LobbyHeroCardView | null;
  run: RunHudInfo | null;
  vfxLab: VfxLabSnapshot | null;
}

export interface DebugToggles {
  forceParryWindowVisible: boolean;
  showHitboxes: boolean;
  showTelegraphs: boolean;
  showAiDebug: boolean;
  showRoomGraphOverlay: boolean;
  unlockAllHeroes: boolean;
}

export interface DebugSnapshot {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  entityCount: number;
  poolActive: number;
  poolCapacity: number;
  isSoftwareGl: boolean;
  characterId: string;
  characterName: string;
  playerX: number;
  playerZ: number;
  playerVx: number;
  playerVz: number;
  playerState: string;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  armorRegenActive: boolean;
  energy: number;
  maxEnergy: number;
  iFrameTimer: number;
  dashIFrameMs: number;
  dashDirMode: DashDirMode;
  dashDirX: number;
  dashDirZ: number;
  backstepRayBlocked: boolean;
  dashCooldown: number;
  skillQCooldown: number;
  skillECooldown: number;
  parryWindowRemainingMs: number;
  guardHeld: boolean;
  counterBuffSec: number;
  weaponId: string;
  weaponSlots: [string | null, string | null];
  activeSlotIndex: 0 | 1;
  comboStep: number;
  attackPhase: string;
  totalAttacks: number;
  seed: string;
  timeScale: number;
  hitstopRemainingMs: number;
  shakeTrauma: number;
  sparrerState: string;
  sparrerTimerSec: number;
  hitLog: HitLogEntry[];
  eventLog: DefenseEventLogEntry[];
  weaponDps: Record<string, { dps: number; totalDamage: number }>;
  roomId: string;
  simTimeSec: number;
  encounterStatus: 'idle' | 'locked' | 'cleared';
  waveNumber: number;
  totalWaves: number;
  activeTokenHolders: string[];
  maxAttackTokens: number;
  enemyCount: number;
  hazardCount: number;
  destructibleRemaining: number;
  inBogSlow: boolean;
  boss: BossHudView | null;
  run: RunHudInfo | null;
  tuners: CombatFeelTuners;
  toggles: DebugToggles;
  bloom: BloomSettings & {
    bloomSupported: boolean;
    depthSupported: boolean;
    depthSoftEnabled: boolean;
  };
  vfx: {
    budget: VfxBudgetState;
    activeEffects: string[];
    particleCount: number;
    lastEvents: VfxEventLogEntry[];
    hotPathAllocations: number;
    legacyVfxCallsThisFrame: number;
    rendererString: string;
    perfOptions: PerfOptions;
    telegraphCount: number;
    telegraphDrawCalls: number;
    parryCueLog: ParryCueLogEntry[];
  };
  crypt: {
    hazardsEnabled: boolean;
    safeCollapsePath: boolean;
    bossOrbitersAlive: number;
    bossOrbitersTotal: number;
    activeHazards: number;
  };
}

export interface GameEngineCallbacks {
  onHudChange: (hud: HudSnapshot) => void;
  onDebugChange: (dbg: DebugSnapshot) => void;
  onToggleDebug: () => void;
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: GameEngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraRig: CameraRig;
  private readonly input: InputManager;
  private readonly sfx: SoundSynth;
  private roomVisual: BuiltRoom;
  private readonly playerVisual: PlayerVisualRig;
  private readonly dummyVisuals: DummyVisualRig[] = [];
  private readonly enemyVisuals = new Map<string, EnemyVisualRig>();
  private bossVisual: BossVisualRig | null = null;
  private readonly vfxPipeline: VfxRenderPipeline;
  private readonly vfxAtlas: VfxTextureAtlas;
  private readonly particles: ParticlePool;
  private readonly vfxManager: VfxManager;
  private vfxLabSelectedId = 'parry';
  private vfxLabPlaying = true;
  private vfxLabLoop = true;
  private vfxLabSpeed: 0.1 | 0.25 | 1 = 1;
  private vfxLabPrevMode: GameModeState = 'lobby';
  private vfxLabLastWarnedKey = '';
  private legacyVfxCallsThisFrame = 0;
  private readonly enemyPrevStates = new Map<string, string>();
  private bossPrevAttackKey = '';
  private cryptAmbientTimer = 0;
  private hazardsEnabledDebug = true;
  private vfxLabTelegraphScrub = 0;
  private vfxLabTelegraphShape: 'circle' | 'line' | 'cone' = 'cone';
  private readonly combatVfx: CombatVfxPool;
  private readonly loop: LoopController;
  private readonly time: TimeState;
  private readonly lighting: SceneLightingRig;
  private readonly envTexture: THREE.Texture;
  private readonly shake: CameraShakeState;

  private tuners: CombatFeelTuners;
  private toggles: DebugToggles = {
    forceParryWindowVisible: false,
    showHitboxes: false,
    showTelegraphs: false,
    showAiDebug: false,
    showRoomGraphOverlay: false,
    unlockAllHeroes: false,
  };

  private currentRoom: RoomTemplate = LOBBY_HUB_ROOM;
  private run: RunState;
  private inSandboxRoom = false;
  private fullMapOpen = false;
  private shopModalOpen = false;
  private levelCompleteOpen = false;
  private showDamageNumbers = true;
  private hasSave = false;
  private lobbyHeroCardTimer = 0;
  private lobbyHeroCard: LobbyHeroCardView | null = null;
  private bossGateWarningTimer = 0;
  private wipePhase: 'none' | 'closing' | 'opening' = 'none';
  private wipeTimer = 0;
  private pendingTransition: (() => void) | null = null;
  private seedStr: string;
  private seedNum: number;
  private selectedCharacterId = DEFAULT_CHARACTER_ID;
  private mode: GameModeState = 'title';
  private world: SimulationWorld;
  private debugOpen = false;
  private hudThrottleAccum = 0;
  private debugThrottleAccum = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private smoothedFps = 60;
  private smoothedFrameMs = 16.6;
  private lastAimAngle = PHASE1_TEST_ROOM.playerSpawn.facingAngle;
  private viewW = 1280;
  private viewH = 720;

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    callbacks: GameEngineCallbacks,
    initialSeed = 'barrow-0104',
    autostart = false
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.seedStr = initialSeed;
    this.seedNum = hashStringSeed(initialSeed);
    this.run = generateRunState(this.seedStr, 1);
    this.tuners = loadCombatTuners();
    this.shake = createCameraShakeState();
    try {
      if (typeof localStorage !== 'undefined') {
        this.hasSave = Boolean(localStorage.getItem('barrowblade_save_v1'));
      }
    } catch {
      // Ignore storage errors
    }

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = createConfiguredRenderer(container, this.isSoftwareGl);
    this.scene = new THREE.Scene();

    this.viewW = container.clientWidth || window.innerWidth;
    this.viewH = container.clientHeight || window.innerHeight;
    this.cameraRig = createCameraRig(this.viewW / Math.max(1, this.viewH));

    const biome = BIOMES[LOBBY_HUB_ROOM.biomeId];
    this.lighting = setupSceneLighting(this.scene, this.renderer, biome, this.isSoftwareGl);
    this.envTexture = this.lighting.envTexture;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.roomVisual = buildRoomScene(LOBBY_HUB_ROOM, biome, this.seedNum, maxAniso);
    this.scene.add(this.roomVisual.group);

    this.world = createSimulationWorld(LOBBY_HUB_ROOM, this.selectedCharacterId);
    this.playerVisual = createPlayerVisualRig(biome);
    this.scene.add(this.playerVisual.root);

    for (const dSim of this.world.dummies) {
      const rig = createDummyVisualRig(dSim, biome);
      this.dummyVisuals.push(rig);
      this.scene.add(rig.root);
    }

    this.vfxPipeline = createVfxRenderPipeline(
      this.renderer,
      this.scene,
      this.cameraRig.camera,
      this.isSoftwareGl
    );
    this.vfxAtlas = createVfxTextureAtlas(false);
    this.particles = new ParticlePool(
      this.scene,
      96,
      this.vfxPipeline.depthShared,
      this.vfxAtlas
    );
    this.vfxPipeline.registerDepthHiddenObject(this.particles.getMesh());
    this.vfxManager = new VfxManager(
      this.scene,
      this.particles,
      this.vfxPipeline,
      this.vfxAtlas,
      detectMobileDevice()
    );
    this.vfxManager.setCamera(this.cameraRig.camera);
    this.combatVfx = new CombatVfxPool(this.scene, container);
    this.sfx = new SoundSynth();
    this.time = createTimeState();

    this.input = new InputManager(container, {
      onToggleDebug: () => {
        this.debugOpen = !this.debugOpen;
        this.callbacks.onToggleDebug();
        if (this.debugOpen) this.emitDebugSnapshot();
      },
      onTogglePause: () => {
        if (this.mode === 'playing') {
          if (this.world.player.pendingWeaponPickup) {
            resolveWeaponCompare(this.world, false);
            this.emitHudSnapshot();
            return;
          }
          this.setMode('paused');
        } else if (this.mode === 'paused') {
          this.setMode('playing');
        } else if (this.mode === 'char_select') {
          this.setMode('title');
        }
      },
      onToggleMute: () => {
        this.sfx.toggleMute();
        this.emitHudSnapshot();
      },
      onToggleMap: () => {
        if (this.mode === 'playing' && !this.inSandboxRoom) {
          this.fullMapOpen = !this.fullMapOpen;
          this.emitHudSnapshot();
        }
      },
      onTitleConfirm: () => {
        if (this.mode === 'title' || this.mode === 'char_select') {
          this.enterLobby();
        }
      },
    });

    this.resizeObserver = new ResizeObserver(() => {
      this.viewW = this.container.clientWidth || window.innerWidth;
      this.viewH = this.container.clientHeight || window.innerHeight;
      this.cameraRig.setAspect(this.viewW, this.viewH);
      this.renderer.setSize(this.viewW, this.viewH);
      this.vfxPipeline.resize(this.viewW, this.viewH);
    });
    this.resizeObserver.observe(container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraRig.camera);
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

    this.loop = createRenderLoop(this.renderer, this.isSoftwareGl, this.onFrame);
    this.loop.start();
  }

  private syncUnifiedTelegraphs(): void {
    const tp = this.vfxManager.telegraphPass;
    tp.beginFrame(this.time.elapsedReal);

    if (this.mode === 'vfxlab') {
      const p = this.vfxLabTelegraphScrub;
      if (p > 0.005) {
        const remMs = (1 - p) * 600;
        if (this.vfxLabTelegraphShape === 'circle') {
          tp.pushCircle(0, 0, 2.4, p, remMs);
        } else if (this.vfxLabTelegraphShape === 'line') {
          tp.pushLine(0, 0, 0, 4.5, 1.3, p, remMs);
        } else {
          tp.pushCone(0, 0, 0, 3.0, Math.PI * 0.55, p, remMs);
        }
        if (remMs <= 120) {
          tp.pushParryCue('vfxlab_dummy', 0.4, 1.1, 0, remMs, this.time.elapsedReal);
        }
      }
      tp.commit();
      return;
    }

    for (const d of this.world.dummies) {
      if (d.attacksWithTelegraph && d.aiState === 'telegraph') {
        const dur = Math.max(0.01, d.telegraphDuration);
        const p = Math.max(0, Math.min(1, 1 - d.aiTimer / dur));
        const remMs = Math.max(0, d.aiTimer * 1000);
        tp.pushCircle(d.x, d.z, 2.3, p, remMs);
        if (remMs <= 120) {
          tp.pushParryCue(d.id, d.x, 1.35, d.z, remMs, this.world.simTimeSec);
        }
      }
    }

    for (const e of this.world.enemies) {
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
            this.world.simTimeSec
          );
        }
      }
    }

    const b = this.world.boss;
    if (
      b &&
      b.state === 'attack' &&
      (b.beat === 'telegraph' || b.beat === 'hold' || this.toggles.showTelegraphs)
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
          this.world.simTimeSec
        );
      }
    }

    tp.commit();
  }

  public setDebugOpen(open: boolean): void {
    this.debugOpen = open;
    if (open) this.emitDebugSnapshot();
  }

  public getMode(): GameModeState {
    return this.mode;
  }

  public openCharacterSelect(): void {
    this.setMode('char_select');
  }

  public closeCharacterSelect(): void {
    this.setMode('title');
  }

  public selectCharacter(characterId: string): void {
    if (!CHARACTERS[characterId]) return;
    this.selectedCharacterId = characterId;
    swapPlayerCharacter(this.world, characterId);
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public swapCharacterLive(): void {
    const idx = CHARACTER_ORDER.indexOf(this.world.player.characterId);
    const nextId = CHARACTER_ORDER[(idx + 1) % CHARACTER_ORDER.length];
    this.selectedCharacterId = nextId;
    swapPlayerCharacter(this.world, nextId);
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public resolvePendingWeaponCompare(replaceActiveSlot: boolean): void {
    const replaced = resolveWeaponCompare(this.world, replaceActiveSlot);
    if (replaced) {
      this.sfx.playWeaponSwap();
    }
    this.input.clearHeld();
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public updateTuners(patch: Partial<CombatFeelTuners>): void {
    this.tuners = { ...this.tuners, ...patch };
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public updateWeaponTuner(weaponId: string, patch: Partial<WeaponTunerOverride>): void {
    const prev = this.tuners.weaponTuners[weaponId] ?? {
      damageMult: 1.0,
      fireRateMult: 1.0,
      hitstopTier: 'medium' as const,
      knockbackMult: 1.0,
    };
    this.tuners = {
      ...this.tuners,
      weaponTuners: {
        ...this.tuners.weaponTuners,
        [weaponId]: { ...prev, ...patch },
      },
    };
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public saveTuners(): void {
    saveCombatTuners(this.tuners);
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public loadTuners(): void {
    this.tuners = loadCombatTuners();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public resetTuners(): void {
    this.tuners = resetCombatTuners();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public updateDebugToggles(patch: Partial<DebugToggles>): void {
    this.toggles = { ...this.toggles, ...patch };
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public updateSettings(patch: Partial<{ muted: boolean; shakeEnabled: boolean; showDamageNumbers: boolean }>): void {
    if (patch.muted !== undefined) this.sfx.setMuted(patch.muted);
    if (patch.shakeEnabled !== undefined) {
      this.tuners = { ...this.tuners, shakeEnabled: patch.shakeEnabled };
    }
    if (patch.showDamageNumbers !== undefined) {
      this.showDamageNumbers = patch.showDamageNumbers;
    }
    this.emitHudSnapshot();
  }

  public enterLobby(): void {
    this.sfx.unlock();
    this.inSandboxRoom = false;
    this.fullMapOpen = false;
    this.shopModalOpen = false;
    this.levelCompleteOpen = false;
    this.lobbyHeroCard = null;
    this.lobbyHeroCardTimer = 0;
    this.currentRoom = LOBBY_HUB_ROOM;
    this.world = createSimulationWorld(LOBBY_HUB_ROOM, this.selectedCharacterId);
    this.rebuildVisualsForCurrentWorld();
    this.lastAimAngle = this.world.player.facingAngle;
    this.cameraRig.snapToPlayer(this.world.player.x, this.world.player.z);
    this.setMode('lobby');
  }

  public startRunFromLobby(): void {
    this.sfx.unlock();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('barrowblade_save_v1', '1');
        this.hasSave = true;
      }
    } catch {
      // Ignore storage errors
    }
    this.inSandboxRoom = false;
    this.fullMapOpen = false;
    this.lobbyHeroCard = null;
    this.resetRun();
    this.cameraRig.snapToPlayer(this.world.player.x, this.world.player.z);
    this.setMode('playing');
  }

  private setMode(next: GameModeState): void {
    this.mode = next;
    document.body.dataset.state = next;
    this.input.clearHeld();
    this.roomVisual.setPreviewPedestalVisible(next === 'char_select', 0, 4.5);
    if (next !== 'playing' && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public startGame(): void {
    this.sfx.unlock();
    this.inSandboxRoom = false;
    this.fullMapOpen = false;
    this.resetRun();
    this.cameraRig.snapToPlayer(this.world.player.x, this.world.player.z);
    this.setMode('playing');
  }

  public resumeGame(): void {
    if (this.mode === 'paused') {
      this.setMode('playing');
    }
  }

  public toggleFullMap(): void {
    if (this.mode === 'playing' && !this.inSandboxRoom) {
      this.fullMapOpen = !this.fullMapOpen;
      this.emitHudSnapshot();
    }
  }

  public switchRoom(roomId: string): void {
    const nextRoom = ROOM_REGISTRY[roomId];
    if (!nextRoom) return;
    this.inSandboxRoom = true;
    this.fullMapOpen = false;
    this.currentRoom = nextRoom;
    switchWorldRoom(this.world, nextRoom);
    this.rebuildVisualsForCurrentWorld();
    this.lastAimAngle = this.world.player.facingAngle;
    this.cameraRig.snapToPlayer(this.world.player.x, this.world.player.z);
    if (nextRoom.isCombatRoom) {
      this.sfx.playGateSlam(true);
    }
    this.syncAllVisuals(1, 0.016);
    if (this.mode !== 'playing') {
      this.setMode('playing');
    } else {
      this.emitHudSnapshot();
      if (this.debugOpen) this.emitDebugSnapshot();
    }
  }

  public teleportToRunRoom(roomId: string): void {
    this.inSandboxRoom = false;
    this.fullMapOpen = false;
    if (roomId === 'hub') {
      this.enterHubImmediate(this.run.currentDungeonIndex === 3 ? 2 : this.run.currentDungeonIndex);
    } else {
      this.enterRunRoomImmediate(roomId);
    }
    if (this.mode !== 'playing') this.setMode('playing');
    else {
      this.emitHudSnapshot();
      if (this.debugOpen) this.emitDebugSnapshot();
    }
  }

  public advanceToNextDungeon(): void {
    this.inSandboxRoom = false;
    this.fullMapOpen = false;
    const nextIdx = this.run.inHub
      ? this.run.currentDungeonIndex
      : (Math.min(3, this.run.currentDungeonIndex + 1) as 1 | 2 | 3);
    this.run.inHub = false;
    this.run.currentDungeonIndex = nextIdx;
    const dungeon = getActiveDungeon(this.run);
    this.enterRunRoomImmediate(dungeon.startRoomId);
    if (this.mode !== 'playing') this.setMode('playing');
    else {
      this.emitHudSnapshot();
      if (this.debugOpen) this.emitDebugSnapshot();
    }
  }

  public teleportToBossRoom(): void {
    this.inSandboxRoom = false;
    this.fullMapOpen = false;
    this.run.inHub = false;
    this.run.currentDungeonIndex = 3;
    const d3 = getActiveDungeon(this.run);
    this.enterRunRoomImmediate(d3.finalRoomId);
    if (this.mode !== 'playing') this.setMode('playing');
    else {
      this.emitHudSnapshot();
      if (this.debugOpen) this.emitDebugSnapshot();
    }
  }

  public openBossGateDebug(): void {
    this.run.bossGateOpenedByDebug = true;
    this.bossGateWarningTimer = 0;
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public closeShopModal(): void {
    this.shopModalOpen = false;
    this.input.clearHeld();
    this.emitHudSnapshot();
  }

  public buyShopItem(index: number): void {
    if (this.inSandboxRoom) return;
    const node = getCurrentRunRoomNode(this.run);
    if (node.shopPurchasedIndices.includes(index)) return;
    const p = this.world.player;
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
      this.world.weaponPickups.push({
        id: `shop_wep_${node.id}_${Date.now()}`,
        weaponId: wid,
        x: p.x,
        z: p.z + 1.2,
      });
    }
    this.sfx.playPickup('coin');
    this.emitHudSnapshot();
  }

  private beginWipeTransition(action: () => void): void {
    if (this.wipePhase !== 'none') return;
    this.wipePhase = 'closing';
    this.wipeTimer = 0.15;
    this.pendingTransition = action;
    this.input.clearHeld();
    this.emitHudSnapshot();
  }

  private enterRunRoomImmediate(targetRoomId: string, entrySide?: DoorSide): void {
    // Persist current room cleared & destructible state before leaving
    if (!this.inSandboxRoom && !this.run.inHub) {
      const prevNode = getCurrentRunRoomNode(this.run);
      if (!this.world.encounter.locked) {
        prevNode.cleared = true;
      }
      prevNode.brokenObstacleIds = this.world.destructibles
        .filter((d) => d.broken)
        .map((d) => d.id);
    }

    this.run.inHub = false;
    const dungeon = getActiveDungeon(this.run);
    const targetNode = dungeon.rooms[targetRoomId] ?? dungeon.rooms[dungeon.startRoomId];
    this.run.currentRoomId = targetNode.id;
    markRoomVisitedAndRevealNeighbors(dungeon, targetNode.id);

    const spawnOverride = entrySide
      ? getDoorSpawnPosition(targetNode.template, entrySide)
      : targetNode.template.playerSpawn;

    this.currentRoom = targetNode.template;
    switchWorldRoom(this.world, targetNode.template, TRAINING_DUMMIES, Math.random, {
      preserveVitals: true,
      spawnOverride,
      alreadyCleared: targetNode.cleared,
      spawnDelaySec: 0.45,
      brokenObstacleIds: targetNode.brokenObstacleIds,
    });
    this.rebuildVisualsForCurrentWorld();
    this.lastAimAngle = this.world.player.facingAngle;
    this.cameraRig.snapToPlayer(this.world.player.x, this.world.player.z);
    if (this.world.encounter.locked) {
      this.sfx.playGateSlam(true);
    }
    this.syncAllVisuals(1, 0.016);
  }

  private enterHubImmediate(afterDungeon: 1 | 2): void {
    if (!this.inSandboxRoom && !this.run.inHub) {
      const prevNode = getCurrentRunRoomNode(this.run);
      if (!this.world.encounter.locked) {
        prevNode.cleared = true;
      }
    }
    const nextDungeon = Math.min(3, afterDungeon + 1) as 1 | 2 | 3;
    this.run.currentDungeonIndex = nextDungeon;
    this.run.inHub = true;
    this.run.hubNode = createHubNode(this.run.biomeId, this.run.seedNum, afterDungeon);
    this.run.currentRoomId = this.run.hubNode.id;

    this.currentRoom = this.run.hubNode.template;
    switchWorldRoom(this.world, this.currentRoom, TRAINING_DUMMIES, Math.random, {
      preserveVitals: true,
      alreadyCleared: true,
    });
    this.rebuildVisualsForCurrentWorld();
    this.lastAimAngle = this.world.player.facingAngle;
    this.cameraRig.snapToPlayer(this.world.player.x, this.world.player.z);
    this.syncAllVisuals(1, 0.016);
  }

  public spawnDebugWave(archetypeId: EnemyArchetypeId, count: number): void {
    const res = simSpawnDebugWave(this.world, this.currentRoom, archetypeId, count);
    if (res.lockedChanged) {
      this.roomVisual.setGatesLocked(true);
      this.sfx.playGateSlam(true);
    }
    if (res.poofs.length > 0) {
      this.sfx.playEnemySpawnPoof();
    }
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public retryArena(): void {
    if (this.currentRoom.isBossArena && !this.inSandboxRoom) {
      this.enterRunRoomImmediate(this.run.currentRoomId);
      this.world.player.hp = this.world.player.maxHp;
      this.world.player.armor = this.world.player.maxArmor;
      this.world.player.energy = this.world.player.maxEnergy;
      this.setMode('playing');
      return;
    }
    this.resetRun();
    this.cameraRig.snapToPlayer(this.world.player.x, this.world.player.z);
    this.setMode('playing');
  }

  public advanceToNextLevel(): void {
    if (this.run.levelIndex >= LEVEL_ORDER.length) {
      this.enterLobby();
      return;
    }
    const p = this.world.player;
    const savedHp = p.hp;
    const savedArmor = p.armor;
    const savedWeapons: [string | null, string | null] = [p.weaponSlots[0], p.weaponSlots[1]];
    const savedSlotIdx = p.activeSlotIndex;
    const savedCoins = p.coins;
    const savedDashCd = p.dashCooldownTimer;
    const savedQCd = p.skillQCooldown;
    const savedECd = p.skillECooldown;

    this.levelCompleteOpen = false;
    this.inSandboxRoom = false;
    this.fullMapOpen = false;
    this.run = generateRunState(this.seedStr, this.run.levelIndex + 1);
    const startId = this.run.dungeons[0].startRoomId;
    this.enterRunRoomImmediate(startId);

    const np = this.world.player;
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
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public jumpToLevel(levelNumber: number, toBossRoom = false): void {
    const clamped = Math.max(1, Math.min(LEVEL_ORDER.length, levelNumber));
    this.levelCompleteOpen = false;
    this.inSandboxRoom = false;
    this.fullMapOpen = false;
    this.run = generateRunState(this.seedStr, clamped);
    if (toBossRoom) {
      this.run.currentDungeonIndex = 3;
      this.run.inHub = false;
      this.run.bossGateOpenedByDebug = true;
      const d3 = this.run.dungeons[2];
      d3.rooms[d3.finalRoomId].revealed = true;
      this.enterRunRoomImmediate(d3.finalRoomId);
    } else {
      this.enterRunRoomImmediate(this.run.dungeons[0].startRoomId);
    }
    this.setMode('playing');
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public debugForceBossPhase(phase: 2 | 3): void {
    forceBossPhase(this.world, phase);
    this.roomVisual.syncHazards(this.world.hazards, this.time.elapsedReal);
    this.syncUnifiedTelegraphs();
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public debugTriggerBossBreak(): void {
    triggerBossBreak(this.world);
    this.vfxManager.trigger(
      EVENT_TO_VFX.bossLifecycle.posture_break,
      this.world.boss?.x ?? 0,
      0,
      this.world.boss?.z ?? 0,
      0,
      0xffe066,
      1.0,
      false,
      'DEBUG_BOSS_BREAK'
    );
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public debugKillBoss(): void {
    killBossDebug(this.world);
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public debugSpawnBossInArena(bossId?: string): void {
    if (this.currentRoom.id !== 'moss_combat_arena') {
      this.switchRoom('moss_combat_arena');
    }
    spawnBossInWorld(this.world, this.currentRoom, bossId ?? this.run.bossId ?? 'bramble_warden');
    this.roomVisual.setGatesLocked(true);
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public returnToTrainingCourtyard(): void {
    this.switchRoom(PHASE1_TEST_ROOM.id);
  }

  public restartRun(newSeed?: string): void {
    if (newSeed && newSeed.trim().length > 0) {
      this.seedStr = newSeed.trim();
      this.seedNum = hashStringSeed(this.seedStr);
    }
    this.resetRun();
    this.cameraRig.snapToPlayer(this.world.player.x, this.world.player.z);
    this.setMode('playing');
  }

  public returnToTitle(): void {
    this.inSandboxRoom = false;
    this.fullMapOpen = false;
    this.levelCompleteOpen = false;
    this.currentRoom = LOBBY_HUB_ROOM;
    this.world = createSimulationWorld(LOBBY_HUB_ROOM, this.selectedCharacterId);
    this.rebuildVisualsForCurrentWorld();
    this.setMode('title');
  }

  public toggleMute(): void {
    this.sfx.toggleMute();
    this.emitHudSnapshot();
  }

  public togglePause(): void {
    if (this.mode === 'playing') this.setMode('paused');
    else if (this.mode === 'paused') this.setMode('playing');
  }

  private rebuildVisualsForCurrentWorld(): void {
    const biome = BIOMES[this.currentRoom.biomeId];
    const p = biome.palette;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.set(p.fogColor);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.set(p.fogColor);
    }
    this.lighting.hemiLight.color.set(p.hemiSkyColor);
    this.lighting.hemiLight.groundColor.set(p.hemiGroundColor);
    this.lighting.hemiLight.intensity = p.hemiIntensity;
    this.lighting.keyLight.color.set(p.keyLightColor);
    this.lighting.keyLight.intensity = p.keyLightIntensity;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    this.scene.remove(this.roomVisual.group);
    this.roomVisual.dispose();
    this.roomVisual = buildRoomScene(this.currentRoom, biome, this.seedNum, maxAniso);
    this.roomVisual.setGatesLocked(this.world.encounter.locked);
    this.scene.add(this.roomVisual.group);

    for (const d of this.dummyVisuals) {
      this.scene.remove(d.root);
      d.dispose();
    }
    this.dummyVisuals.length = 0;
    for (const dSim of this.world.dummies) {
      const rig = createDummyVisualRig(dSim, biome);
      this.dummyVisuals.push(rig);
      this.scene.add(rig.root);
    }

    for (const rig of this.enemyVisuals.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.enemyVisuals.clear();

    if (this.bossVisual) {
      this.scene.remove(this.bossVisual.root);
      this.bossVisual.dispose();
      this.bossVisual = null;
    }
  }

  private resetRun(): void {
    this.run = generateRunState(this.seedStr, 1);
    this.inSandboxRoom = false;
    this.levelCompleteOpen = false;
    this.shopModalOpen = false;
    this.wipePhase = 'none';
    this.wipeTimer = 0;
    this.pendingTransition = null;
    const startNode = getCurrentRunRoomNode(this.run);
    this.currentRoom = startNode.template;
    this.world = createSimulationWorld(this.currentRoom, this.selectedCharacterId);
    this.rebuildVisualsForCurrentWorld();
    this.lastAimAngle = this.world.player.facingAngle;
    this.time.accumulator = 0;
    this.time.slowMoTimer = 0;
    this.time.slowMoScale = 1.0;
    this.shake.trauma = 0;
    this.shake.fovKickDeg = 0;
    this.syncAllVisuals(1, 0.016);
  }

  private findNearestPickup(): { id: string; weaponId: string } | null {
    const p = this.world.player;
    let best: { id: string; weaponId: string } | null = null;
    let bestDist = 2.0;
    for (const pk of this.world.weaponPickups) {
      const d = Math.hypot(pk.x - p.x, pk.z - p.z);
      if (d <= bestDist) {
        bestDist = d;
        best = pk;
      }
    }
    return best;
  }

  private syncAllVisuals(alpha: number, realDt: number): void {
    if (this.mode === 'char_select') {
      this.playerVisual.updatePreview(
        this.selectedCharacterId,
        realDt,
        this.time.elapsedReal,
        0,
        4.5
      );
    } else {
      this.playerVisual.update(
        this.world.player,
        alpha,
        realDt,
        this.time.elapsedReal,
        this.toggles.forceParryWindowVisible,
        this.toggles.showHitboxes,
        this.debugOpen
      );
    }

    for (let i = 0; i < this.world.dummies.length; i++) {
      this.dummyVisuals[i]?.update(
        this.world.dummies[i],
        alpha,
        realDt,
        this.time.elapsedReal,
        this.toggles.showHitboxes,
        this.toggles.showTelegraphs,
        this.tuners.parryWindowMs
      );
    }

    // Reconcile EnemyVisualRig map against world.enemies
    const biome = BIOMES[this.currentRoom.biomeId];
    const activeEnemyIds = new Set<string>();
    for (const eSim of this.world.enemies) {
      activeEnemyIds.add(eSim.id);
      let rig = this.enemyVisuals.get(eSim.id);
      if (!rig) {
        rig = createEnemyVisualRig(eSim, biome);
        this.enemyVisuals.set(eSim.id, rig);
        this.scene.add(rig.root);
      }
      rig.update(eSim, alpha, realDt, this.time.elapsedReal, {
        showHurtbox: this.toggles.showHitboxes,
        showTelegraphsAlways: this.toggles.showTelegraphs,
        showAiDebug: this.toggles.showAiDebug,
        hasToken: this.world.attackTokens.has(eSim.id),
        parryWindowMs: this.tuners.parryWindowMs,
        playerX: this.world.player.x,
        playerZ: this.world.player.z,
      });
    }
    for (const [id, rig] of this.enemyVisuals.entries()) {
      if (!activeEnemyIds.has(id)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.enemyVisuals.delete(id);
      }
    }

    if (this.world.boss && this.world.boss.state !== 'dead') {
      if (!this.bossVisual) {
        this.bossVisual = createBossVisualRig(this.world.boss, biome);
        this.scene.add(this.bossVisual.root);
      }
      this.bossVisual.update(
        this.world.boss,
        alpha,
        realDt,
        this.time.elapsedReal,
        this.toggles.showTelegraphs
      );
    } else if (this.bossVisual) {
      this.scene.remove(this.bossVisual.root);
      this.bossVisual.dispose();
      this.bossVisual = null;
    }

    const nearest = this.findNearestPickup();
    this.roomVisual.syncWeaponPickups(this.world.weaponPickups, nearest ? nearest.id : null);
    this.roomVisual.syncPendingSpawns(this.world.pendingSpawns, this.time.elapsedReal);
    this.roomVisual.syncPickups(this.world.pickups, this.time.elapsedReal);
    this.roomVisual.syncDestructibles(this.world.destructibles);
    this.roomVisual.syncHazards(this.world.hazards, this.time.elapsedReal);
    this.syncUnifiedTelegraphs();
    if (this.currentRoom.roomType === 'lobby') {
      this.roomVisual.syncLobbyHeroes(
        this.world.player.characterId,
        this.toggles.unlockAllHeroes,
        this.time.elapsedReal
      );
    }
    this.combatVfx.syncProjectiles(this.world.projectiles, alpha, this.time.elapsedReal);
    this.combatVfx.syncEnemyOverlays(
      this.world.enemies,
      alpha,
      realDt,
      this.cameraRig.camera,
      this.viewW,
      this.viewH,
      this.world.attackTokens,
      this.toggles.showAiDebug
    );
  }

  private readonly onFrame = (rawDtSec: number) => {
    this.legacyVfxCallsThisFrame = 0;
    const dt = Math.min(rawDtSec, 0.05);

    this.fpsAccum += rawDtSec;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.4) {
      this.smoothedFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.smoothedFrameMs = Number(((this.fpsAccum / this.fpsFrames) * 1000).toFixed(1));
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.mode === 'title') {
      this.time.elapsedReal += dt;
      this.roomVisual.updateAmbient(this.time.elapsedReal);
      this.syncAllVisuals(1, dt);
      this.cameraRig.updateTitlePan(this.time.elapsedReal, dt);
      this.vfxPipeline.render(
      this.scene,
      this.cameraRig.camera,
      this.particles.getActiveCount() > 0 || this.vfxManager.getActiveCount() > 0
    );
      return;
    }

    if (this.mode === 'char_select') {
      this.time.elapsedReal += dt;
      this.roomVisual.updateAmbient(this.time.elapsedReal);
      this.syncAllVisuals(1, dt);
      this.cameraRig.updateCharacterSelect(0, 4.5, dt);
      this.vfxPipeline.render(
      this.scene,
      this.cameraRig.camera,
      this.particles.getActiveCount() > 0 || this.vfxManager.getActiveCount() > 0
    );
      return;
    }

    if (this.mode === 'paused' || this.mode === 'gameover') {
      this.vfxPipeline.render(
      this.scene,
      this.cameraRig.camera,
      this.particles.getActiveCount() > 0 || this.vfxManager.getActiveCount() > 0
    );
      return;
    }

    if (this.mode === 'vfxlab') {
      this.time.elapsedReal += dt;
      const stepDt = this.vfxLabPlaying ? dt * this.vfxLabSpeed : 0;
      this.vfxManager.update(stepDt, this.smoothedFrameMs || dt * 1000);
      this.particles.update(stepDt);

      const spec = VFX_EFFECTS[this.vfxLabSelectedId] ?? VFX_EFFECTS.parry;
      const holdMs = spec.beats.hold.durationMs;
      const budget = this.vfxManager.getBudgetState();
      const drawCalls = this.vfxManager.getActiveDrawCalls();
      const warnKey = `${spec.id}:${holdMs}:${drawCalls > budget.drawCallBudget}`;
      if (this.vfxLabLastWarnedKey !== warnKey) {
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
        this.vfxLabLastWarnedKey = warnKey;
      }

      this.syncAllVisuals(1, dt);
      this.cameraRig.updateGameplayFollow(0, 0.5, -Math.PI / 2, dt, this.shake);
      this.vfxPipeline.render(
      this.scene,
      this.cameraRig.camera,
      this.particles.getActiveCount() > 0 || this.vfxManager.getActiveCount() > 0
    );
      this.hudThrottleAccum += dt;
      if (this.hudThrottleAccum >= 0.05) {
        this.hudThrottleAccum = 0;
        this.emitHudSnapshot();
        if (this.debugOpen) this.emitDebugSnapshot();
      }
      return;
    }

    const player = this.world.player;
    const prevNearest = this.findNearestPickup()?.id ?? null;

    // Handle 300ms chunky wipe transition
    if (this.wipePhase !== 'none') {
      this.wipeTimer -= dt;
      if (this.wipePhase === 'closing' && this.wipeTimer <= 0) {
        const fn = this.pendingTransition;
        this.pendingTransition = null;
        fn?.();
        this.wipePhase = 'opening';
        this.wipeTimer = 0.15;
        this.emitHudSnapshot();
      } else if (this.wipePhase === 'opening' && this.wipeTimer <= 0) {
        this.wipePhase = 'none';
        this.wipeTimer = 0;
        this.emitHudSnapshot();
      }
      this.time.elapsedReal += dt;
      this.roomVisual.updateAmbient(this.time.elapsedReal, dt);
      this.syncAllVisuals(this.time.alpha, dt);
      this.vfxPipeline.render(
      this.scene,
      this.cameraRig.camera,
      this.particles.getActiveCount() > 0 || this.vfxManager.getActiveCount() > 0
    );
      return;
    }

    // Pause simulation while Weapon Compare Card, Full Map, Shop, or Level Complete is open
    if (
      player.pendingWeaponPickup ||
      this.fullMapOpen ||
      this.shopModalOpen ||
      this.levelCompleteOpen
    ) {
      this.time.elapsedReal += dt;
      this.roomVisual.updateAmbient(this.time.elapsedReal, dt);
      this.syncAllVisuals(this.time.alpha, dt);
      this.vfxPipeline.render(
      this.scene,
      this.cameraRig.camera,
      this.particles.getActiveCount() > 0 || this.vfxManager.getActiveCount() > 0
    );
      return;
    }

    if (this.bossGateWarningTimer > 0) {
      this.bossGateWarningTimer = Math.max(0, this.bossGateWarningTimer - dt);
    }
    if (this.lobbyHeroCardTimer > 0) {
      this.lobbyHeroCardTimer = Math.max(0, this.lobbyHeroCardTimer - dt);
      if (this.lobbyHeroCardTimer === 0) {
        this.lobbyHeroCard = null;
        this.emitHudSnapshot();
      }
    }

    const inputSnap = this.input.sample(this.cameraRig.camera, player.x, player.z);
    const dx = inputSnap.aimWorldX - player.x;
    const dz = inputSnap.aimWorldZ - player.z;
    if (dx * dx + dz * dz > 0.01) {
      this.lastAimAngle = Math.atan2(dz, dx);
    }

    const steps = advanceTime(this.time, dt);
    let hudDirty = false;
    let diedThisFrame = false;
    const prevComboStep = player.comboStep;
    const prevPhase = player.attackPhase;
    const prevState = player.state;
    const prevActiveSlot = player.activeSlotIndex;

    for (let s = 0; s < steps; s++) {
      const res = stepWorldSimulation(
        this.world,
        {
          moveX: inputSnap.moveX,
          moveZ: inputSnap.moveZ,
          aimAngle: this.lastAimAngle,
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
        this.currentRoom,
        FIXED_DT,
        this.tuners
      );

      if (res.weaponSwapped || res.weaponPickedUp) {
        this.sfx.playWeaponSwap();
        hudDirty = true;
      }

      if (res.skillTriggered) {
        const sk = res.skillTriggered;
        this.sfx.playSkillCast(sk.slot, sk.characterId);
        const heroMap = EVENT_TO_VFX.heroes[sk.characterId] ?? EVENT_TO_VFX.heroes.cobalt_warden;
        const skillVfxId = sk.slot === 'Q' ? heroMap.q : heroMap.e;
        const skillColor =
          sk.skillId === 'frost_nova'
            ? 0xb8f6ff
            : sk.skillId === 'aegis_slam'
              ? 0x2f7cf6
              : 0x4ce8ff;
        this.vfxManager.trigger(skillVfxId, sk.x, 0, sk.z, sk.angle, skillColor, 1.0);
        if (sk.skillId === 'aegis_slam') {
          triggerCameraShake(this.shake, 0.68, 0, 1, this.tuners.fovPunchDeg);
        } else if (sk.skillId === 'frost_nova') {
          triggerCameraShake(this.shake, 0.45, 0, 1, 1.2);
        }
        hudDirty = true;
      }

      if (res.dashStarted) {
        const isPhase = res.dashStarted.mechanic === 'phase_step';
        const isBackstep = player.dashDirMode === 'BACKSTEP';
        const heroMap = EVENT_TO_VFX.heroes[player.characterId] ?? EVENT_TO_VFX.heroes.cobalt_warden;
        const dashVfxId = isBackstep ? heroMap.backstep : heroMap.dash;
        this.sfx.playDash(isPhase);
        this.vfxManager.trigger(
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
        this.combatVfx.spawnAfterimage(
          res.afterimageSpawned.x,
          res.afterimageSpawned.z,
          res.afterimageSpawned.facingAngle,
          res.afterimageSpawned.colorHex
        );
      }

      if (res.steppedFoot) {
        this.sfx.playFootstep();
        this.particles.spawnBurst(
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
        this.sfx.playWeaponSwing(ev.archetype, ev.stepIndex);
        hudDirty = true;
      }

      if (res.telegraphStarted) {
        this.sfx.playTelegraphCue();
      }

      if (res.dummyRespawned) {
        this.particles.spawnBurst(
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
        this.sfx.playHitImpact(hit.stepIndex, hit.isCrit, hit.weightClass);
        triggerCameraShake(
          this.shake,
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
        this.vfxManager.trigger(hitVfxId, hit.x, 0.85, hit.z, hitAngle, hitColor, 1.0);

        if (hit.killed) {
          const deathVfxId =
            hit.weightClass === 'heavy' || hit.weightClass === 'armored'
              ? EVENT_TO_VFX.deathPoof.heavy
              : hit.targetName.toLowerCase().includes('spore')
                ? EVENT_TO_VFX.deathPoof.spore
                : EVENT_TO_VFX.deathPoof.light;
          this.vfxManager.trigger(deathVfxId, hit.x, 0, hit.z, hitAngle, weightColor, 1.0);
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

        this.combatVfx.spawnDamageNumber({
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
            this.time,
            this.tuners.parrySlowMoScale,
            this.tuners.parrySlowMoDurationMs / 1000
          );
          this.sfx.playParrySuccess();
          triggerCameraShake(this.shake, 0.62, def.dirX, def.dirZ, this.tuners.fovPunchDeg);
          this.vfxManager.trigger('parry', def.x, 0, def.z, Math.atan2(def.dirZ, def.dirX), 0xffe48f, 1.0);
          this.combatVfx.spawnDamageNumber({
            x: def.x,
            y: 2.05,
            z: def.z,
            text: 'Parry!',
            color: '#4CE8FF',
            scale: 1.45,
          });
        } else if (def.outcome === 'perfect_dodge') {
          triggerSlowMo(
            this.time,
            this.tuners.perfectDodgeSlowMoScale,
            this.tuners.perfectDodgeSlowMoDurationMs / 1000
          );
          this.sfx.playDash(true);
          this.vfxManager.trigger(
            EVENT_TO_VFX.defense.perfect_dodge,
            def.x,
            0,
            def.z,
            Math.atan2(def.dirZ, def.dirX),
            0x4ce8ff,
            1.0
          );
          this.combatVfx.spawnDamageNumber({
            x: def.x,
            y: 1.95,
            z: def.z,
            text: 'Perfect Dodge',
            color: '#8CFFA8',
            scale: 1.25,
          });
        } else if (def.outcome === 'guard') {
          this.sfx.playGuardBlock();
          triggerCameraShake(this.shake, 0.28, def.dirX, def.dirZ, 0);
          const guardXform = computeGuardBlockTransform(
            player.x,
            player.z,
            player.facingAngle,
            def.dirX,
            def.dirZ
          );
          this.vfxManager.trigger(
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
          this.combatVfx.spawnDamageNumber({
            x: def.x,
            y: 1.85,
            z: def.z,
            text: `Block -${def.damageTaken}`,
            color: '#9CC8F8',
            scale: 1.0,
          });
        } else if (def.outcome === 'hit') {
          this.sfx.playHitImpact(1, false, 'medium');
          triggerCameraShake(this.shake, 0.48, def.dirX, def.dirZ, 1.1);
          this.vfxManager.trigger(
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
          this.combatVfx.spawnDamageNumber({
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
        this.sfx.playEnemySpawnPoof();
        const spawnVfxId =
          sp.archetypeId === 'thorn_sprite'
            ? EVENT_TO_VFX.enemies.thorn_sprite
            : EVENT_TO_VFX.deathPoof.light;
        this.vfxManager.trigger(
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
        this.sfx.playShieldBlock();
        const enemy = this.world.enemies.find((en) => en.id === blk.enemyId);
        if (enemy && enemy.shieldBrokenTimer > 0) {
          this.vfxManager.trigger(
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
          this.vfxManager.trigger(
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
        this.combatVfx.spawnDamageNumber({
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
        this.sfx.playExplosion();
        this.vfxManager.trigger(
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
        triggerCameraShake(this.shake, 0.68, 0, 1, 1.4);
        hudDirty = true;
      }

      for (const e of this.world.enemies) {
        const prev = this.enemyPrevStates.get(e.id);
        if (prev !== 'windup' && e.aiState === 'windup' && e.archetypeId !== 'puffball_bomber') {
          const enemyVfxId = EVENT_TO_VFX.enemies[e.archetypeId];
          if (enemyVfxId) {
            this.vfxManager.trigger(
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
        this.enemyPrevStates.set(e.id, e.aiState);
      }

      for (const pk of res.pickupsCollected) {
        this.sfx.playPickup(pk.kind);
        const pkColor =
          pk.kind === 'coin'
            ? 0xffe066
            : pk.kind === 'energy_orb'
              ? 0x4ce8ff
              : 0x56ff8c;
        this.vfxManager.trigger(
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
        this.combatVfx.spawnDamageNumber({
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
        this.roomVisual.setGatesLocked(res.gateStateChanged.locked);
        this.sfx.playGateSlam(res.gateStateChanged.locked);
        this.vfxManager.trigger(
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
        this.sfx.playEnemySpawnPoof();
        hudDirty = true;
      }

      for (const hz of res.hazardHits) {
        this.sfx.playHitImpact(1, false, 'light');
        triggerCameraShake(this.shake, 0.42, hz.dirX, hz.dirZ, 0.8);
        const hazardVfxId =
          hz.kind === 'spike_floor'
            ? 'crypt_spike_floor'
            : hz.kind === 'collapsing_tile'
            ? 'crypt_tile_collapse'
            : EVENT_TO_VFX.room.hazard;
        this.vfxManager.trigger(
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
        this.combatVfx.spawnDamageNumber({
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
        this.sfx.playHitImpact(dh.broken ? 2 : 0, false, 'medium');
        this.particles.spawnBurst(
          dh.x,
          0.7,
          dh.z,
          0,
          dh.broken ? 14 : 6,
          0xc9a36b,
          dh.broken ? 5.8 : 3.5,
          dh.broken ? 1.1 : 0.8
        );
        this.combatVfx.spawnDamageNumber({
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
        this.sfx.playArmorBreak();
        this.combatVfx.spawnDamageNumber({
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
        this.sfx.playGateSlam(true);
        triggerCameraShake(this.shake, 0.85, 0, 1, 2.2);
        if (this.world.boss) {
          this.vfxManager.trigger(
            EVENT_TO_VFX.bossLifecycle.phase_roar,
            this.world.boss.x,
            0,
            this.world.boss.z,
            0,
            0x63c75a,
            1.0,
            false,
            'BOSS_PHASE_ROAR'
          );
          this.combatVfx.spawnDamageNumber({
            x: this.world.boss.x,
            y: 3.2,
            z: this.world.boss.z,
            text: `Phase ${res.bossPhaseChanged}!`,
            color: '#FF7B4A',
            scale: 1.5,
          });
        }
        hudDirty = true;
      }

      if (res.bossBreakTriggered && this.world.boss) {
        this.sfx.playParrySuccess();
        triggerSlowMo(this.time, 0.25, 0.28);
        triggerCameraShake(this.shake, 0.88, 0, 1, 2.4);
        this.vfxManager.trigger(
          EVENT_TO_VFX.bossLifecycle.posture_break,
          this.world.boss.x,
          0,
          this.world.boss.z,
          0,
          0xffe066,
          1.0,
          false,
          'BOSS_POSTURE_BREAK'
        );
        this.combatVfx.spawnDamageNumber({
          x: this.world.boss.x,
          y: 3.4,
          z: this.world.boss.z,
          text: 'BREAK! +50% DMG',
          color: '#FFE066',
          scale: 1.55,
        });
        hudDirty = true;
      }

      if (res.bossDeathStarted && this.world.boss) {
        triggerSlowMo(this.time, 0.22, 0.65);
        triggerCameraShake(this.shake, 0.95, 0, 1, 2.6);
        this.vfxManager.trigger(
          EVENT_TO_VFX.bossLifecycle.death,
          this.world.boss.x,
          0,
          this.world.boss.z,
          0,
          0xffe066,
          1.0,
          false,
          'BOSS_DEATH'
        );
        this.sfx.playExplosion();
        hudDirty = true;
      }

      if (this.world.boss && this.world.boss.state === 'attack' && this.world.boss.activeAttackId) {
        const b = this.world.boss;
        const attackId = b.activeAttackId;
        if (attackId) {
          const atkKey = `${attackId}:${b.beat}`;
          if (b.beat === 'buildup' && this.bossPrevAttackKey !== atkKey) {
            const bossVfxId = EVENT_TO_VFX.bossAttacks[attackId];
            if (bossVfxId) {
              const tx = b.telegraphZones[0]?.x ?? b.x;
              const tz = b.telegraphZones[0]?.z ?? b.z;
              this.vfxManager.trigger(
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
          this.bossPrevAttackKey = atkKey;
        }
      } else {
        this.bossPrevAttackKey = '';
      }

      if (res.bossDefeated) {
        this.vfxManager.trigger(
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

      if (this.currentRoom.biomeId === 'crypt_catacombs') {
        this.cryptAmbientTimer -= FIXED_DT;
        if (this.cryptAmbientTimer <= 0) {
          this.cryptAmbientTimer = 1.6;
          const rx = (Math.random() - 0.5) * this.currentRoom.halfWidth * 1.4;
          const rz = (Math.random() - 0.5) * this.currentRoom.halfDepth * 1.4;
          this.vfxManager.trigger('crypt_dust_motes', rx, 0.8, rz, 0, 0x9aa4c2, 1.0, false, 'CRYPT_AMBIENT');
          this.vfxManager.trigger('crypt_candle_glow', rx * 0.7, 1.2, rz * 0.7, 0, 0xffb347, 1.0, false, 'CRYPT_CANDLE');
          this.vfxManager.trigger('crypt_pebbles', -rx * 0.5, 2.2, -rz * 0.5, 0, 0x5b6275, 1.0, false, 'CRYPT_PEBBLE');
        }
      }

      if (res.roomCleared) {
        if (!this.inSandboxRoom && !this.run.inHub) {
          getCurrentRunRoomNode(this.run).cleared = true;
        }
        this.sfx.playRoomClearFanfare();
        this.vfxManager.trigger(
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
      this.vfxPipeline.render(
      this.scene,
      this.cameraRig.camera,
      this.particles.getActiveCount() > 0 || this.vfxManager.getActiveCount() > 0
    );
      return;
    }

    // Room special interactions (Lobby hero switch, Treasure Chest, Heal Spring, Shop)
    if (this.mode === 'lobby' && inputSnap.interactJustPressed && !this.findNearestPickup()) {
      this.handleLobbyInteract();
    } else if (!this.inSandboxRoom && this.mode === 'playing' && inputSnap.interactJustPressed && !this.findNearestPickup()) {
      this.handleRoomSpecialInteract();
    }

    // Lobby north portal -> Start Run with 300ms wipe
    if (this.mode === 'lobby' && this.wipePhase === 'none') {
      if (player.z <= -this.currentRoom.halfDepth + 1.45 && Math.abs(player.x) <= 1.9) {
        this.beginWipeTransition(() => {
          this.startRunFromLobby();
        });
      }
    }

    // Check doorway & portal transitions when room is unlocked
    if (this.mode === 'playing' && !this.inSandboxRoom && !this.world.encounter.locked && this.wipePhase === 'none') {
      this.checkDoorwayOrPortalTrigger();
    }

    const curNearest = this.findNearestPickup()?.id ?? null;
    const activeWid = getActiveWeaponId(player);
    const activeWepDef = WEAPONS[activeWid] ?? WEAPONS.bare_hands;

    if (prevActiveSlot !== player.activeSlotIndex) {
      this.playerVisual.getWeaponTipWorldPos(activeWepDef.trailAnchor, _vfxAnchorTmp);
      this.vfxManager.trigger(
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
      this.playerVisual.getWeaponTipWorldPos(activeWepDef.trailAnchor, _vfxAnchorTmp);
      this.vfxManager.trigger(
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
        this.playerVisual.getHandWorldPos(hand, _vfxAnchorTmp);
        this.vfxManager.trigger(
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
            this.vfxManager.trigger(
              weaponVfxId,
              slamX,
              0,
              slamZ,
              player.facingAngle,
              0xff8a3d,
              step.aoeRadius ?? 2.65
            );
          } else if (activeWid === 'amber_pistol' || activeWid === 'thorn_staff') {
            this.playerVisual.getWeaponTipWorldPos(activeWepDef.trailAnchor, _vfxAnchorTmp);
            this.vfxManager.trigger(
              weaponVfxId,
              _vfxAnchorTmp.x,
              0,
              _vfxAnchorTmp.z,
              player.facingAngle,
              activeWid === 'amber_pistol' ? 0xffe48f : 0x63c75a,
              1.0
            );
          } else {
            this.vfxManager.trigger(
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

    this.roomVisual.updateAmbient(this.time.elapsedReal, dt);
    this.vfxManager.update(dt, this.smoothedFrameMs || dt * 1000);
    this.particles.update(dt);
    this.combatVfx.update(dt, this.cameraRig.camera, this.viewW, this.viewH);
    stepCameraShake(this.shake, dt, this.time.elapsedReal, this.tuners);
    this.syncAllVisuals(this.time.alpha, dt);
    if (this.world.boss?.state === 'intro') {
      this.cameraRig.updateGameplayFollow(
        this.world.boss.x * 0.4,
        this.world.boss.z * 0.45,
        -Math.PI / 2,
        dt,
        this.shake
      );
    } else {
      this.cameraRig.updateGameplayFollow(
        player.x,
        player.z,
        this.lastAimAngle,
        dt,
        this.shake
      );
    }

    this.vfxPipeline.render(
      this.scene,
      this.cameraRig.camera,
      this.particles.getActiveCount() > 0 || this.vfxManager.getActiveCount() > 0
    );

    this.hudThrottleAccum += dt;
    if (hudDirty || this.hudThrottleAccum >= 0.1) {
      this.hudThrottleAccum = 0;
      this.emitHudSnapshot();
    }

    if (this.debugOpen) {
      this.debugThrottleAccum += dt;
      if (hudDirty || this.debugThrottleAccum >= 0.1) {
        this.debugThrottleAccum = 0;
        this.emitDebugSnapshot();
      }
    }
  };

  private checkDoorwayOrPortalTrigger(): void {
    const p = this.world.player;
    const room = this.currentRoom;

    if (this.run.inHub) {
      // North portal enters next dungeon
      if (p.z <= -room.halfDepth + 1.45 && Math.abs(p.x) <= 1.8) {
        this.beginWipeTransition(() => {
          this.run.inHub = false;
          const dungeon = getActiveDungeon(this.run);
          this.enterRunRoomImmediate(dungeon.startRoomId);
        });
      }
      return;
    }

    const node = getCurrentRunRoomNode(this.run);

    // Exit portal in cleared Dungeon 1/2 final rooms leads to Hub; Boss room leads to Level Complete
    if (room.hasExitPortal && Math.hypot(p.x, p.z) <= 1.25) {
      if (room.isBossArena) {
        this.levelCompleteOpen = true;
        this.input.clearHeld();
        this.emitHudSnapshot();
        return;
      }
      const afterDungeon = this.run.currentDungeonIndex === 1 ? 1 : 2;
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
          const dungeon = getActiveDungeon(this.run);
          const targetNode = dungeon.rooms[targetId];
          if (targetNode?.roomType === 'boss' && isDungeonBossGateLocked(this.run)) {
            this.bossGateWarningTimer = 2.0;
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
    const p = this.world.player;
    for (const slot of LOBBY_HERO_SLOTS) {
      if (slot.id === p.characterId) continue;
      if (Math.hypot(p.x - slot.x, p.z - slot.z) <= 2.2) {
        const isUnlocked = slot.unlocked || this.toggles.unlockAllHeroes;
        if (!isUnlocked) {
          this.combatVfx.spawnDamageNumber({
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
        this.selectedCharacterId = targetCharId;
        swapPlayerCharacter(this.world, targetCharId);
        const cdef = CHARACTERS[targetCharId];
        this.sfx.playWeaponSwap();
        this.vfxManager.trigger(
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
        this.lobbyHeroCard = {
          id: cdef.id,
          name: cdef.name,
          title: cdef.title,
          dashName: cdef.dash.name,
          skillQName: cdef.skillQ.name,
          skillEName: cdef.skillE.name,
          passiveName: cdef.passiveName,
          passiveSummary: cdef.passiveSummary,
        };
        this.lobbyHeroCardTimer = 4.5;
        this.emitHudSnapshot();
        if (this.debugOpen) this.emitDebugSnapshot();
        return;
      }
    }
  }

  private buildLobbyLabels(): LobbyLabelView[] {
    if (this.mode !== 'lobby') return [];
    const out: LobbyLabelView[] = [];
    const proj = new THREE.Vector3();
    for (const slot of LOBBY_HERO_SLOTS) {
      if (slot.id === this.world.player.characterId) continue;
      proj.set(slot.x, 2.0, slot.z).project(this.cameraRig.camera);
      if (proj.z >= -1 && proj.z <= 1) {
        const isUnlocked = slot.unlocked || this.toggles.unlockAllHeroes;
        out.push({
          id: slot.id,
          text: isUnlocked ? `${slot.name} (${slot.title})` : '?',
          screenX: (proj.x * 0.5 + 0.5) * this.viewW,
          screenY: (-proj.y * 0.5 + 0.5) * this.viewH,
          unlocked: isUnlocked,
        });
      }
    }
    proj.set(0, 2.3, -this.currentRoom.halfDepth + 0.9).project(this.cameraRig.camera);
    if (proj.z >= -1 && proj.z <= 1) {
      out.push({
        id: 'lobby_start_portal',
        text: 'Start Run',
        screenX: (proj.x * 0.5 + 0.5) * this.viewW,
        screenY: (-proj.y * 0.5 + 0.5) * this.viewH,
        unlocked: true,
        isPortal: true,
      });
    }
    return out;
  }

  private handleRoomSpecialInteract(): void {
    const p = this.world.player;
    const node = getCurrentRunRoomNode(this.run);
    const rt = this.currentRoom.roomType;

    if (rt === 'treasure' && !node.chestOpened && Math.hypot(p.x, p.z + 0.5) <= 2.6) {
      node.chestOpened = true;
      const wid = RACK_WEAPON_IDS[node.roomSeed % RACK_WEAPON_IDS.length];
      this.world.weaponPickups.push({
        id: `tres_wep_${node.id}`,
        weaponId: wid,
        x: 0,
        z: 1.5,
      });
      for (let i = 0; i < 3; i++) {
        this.world.pickups.push({
          id: `drop_${this.world.nextPickupId++}`,
          kind: 'coin',
          x: (i - 1) * 1.1,
          z: 0.9,
          vx: (i - 1) * 2.5,
          vz: 2.5,
          ageSec: 0,
          magnetized: false,
        });
      }
      this.sfx.playRoomClearFanfare();
      this.vfxManager.trigger(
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
      this.combatVfx.spawnDamageNumber({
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
      this.sfx.playPickup('heal_orb');
      this.vfxManager.trigger(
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
      this.combatVfx.spawnDamageNumber({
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
      this.shopModalOpen = true;
      this.input.clearHeld();
      this.emitHudSnapshot();
    }
  }

  private getInteractPrompt(): string | null {
    if (this.bossGateWarningTimer > 0) {
      return 'Boss gate locked — reveal the Boss Room on your minimap first!';
    }
    const p = this.world.player;
    if (this.mode === 'lobby') {
      for (const slot of LOBBY_HERO_SLOTS) {
        if (slot.id === p.characterId) continue;
        if (Math.hypot(p.x - slot.x, p.z - slot.z) <= 2.2) {
          const isUnlocked = slot.unlocked || this.toggles.unlockAllHeroes;
          return isUnlocked
            ? `R · Switch to ${slot.name} (${slot.title})`
            : 'Locked Hero';
        }
      }
      return null;
    }
    if (this.inSandboxRoom) return null;
    const node = getCurrentRunRoomNode(this.run);
    const rt = this.currentRoom.roomType;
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
    if (this.inSandboxRoom) return [];
    const node = getCurrentRunRoomNode(this.run);
    const bought = node.shopPurchasedIndices;
    return [
      { index: 0, name: 'Heart Vessel', cost: 20, desc: '+1 Max Hp & +1 Hp', bought: bought.includes(0) },
      { index: 1, name: 'Iron Plate', cost: 12, desc: '+1 Armor', bought: bought.includes(1) },
      { index: 2, name: 'Mystery Armament', cost: 25, desc: 'Drops a random weapon', bought: bought.includes(2) },
    ];
  }

  private buildBossHudView(): BossHudView | null {
    const b = this.world.boss;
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
    if (this.inSandboxRoom) return null;
    const dungeon = getActiveDungeon(this.run);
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
      seed: this.run.seedStr,
      levelIndex: this.run.levelIndex,
      biomeName: BIOMES[this.run.biomeId].name,
      dungeonIndex: this.run.currentDungeonIndex,
      inHub: this.run.inHub,
      currentRoomId: this.run.currentRoomId,
      roomsVisited,
      totalRooms: rooms.length,
      rooms,
      bossGateLocked: isDungeonBossGateLocked(this.run),
    };
  }

  private emitHudSnapshot(): void {
    const player = this.world.player;
    const activeWepId = getActiveWeaponId(player);
    const weapon = WEAPONS[activeWepId] ?? WEAPONS.bare_hands;
    const step = weapon.comboSteps[player.comboStep] ?? weapon.comboSteps[0];
    const biome = BIOMES[this.currentRoom.biomeId];
    const charDef = CHARACTERS[player.characterId] ?? CHARACTERS[DEFAULT_CHARACTER_ID];
    const nearest = this.findNearestPickup();
    const aliveEnemies = this.world.enemies.filter((e) => e.aiState !== 'dead').length;

    this.callbacks.onHudChange({
      mode: this.mode,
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
      currentDps: Math.round(this.world.currentDps),
      peakDps: Math.round(this.world.peakDps),
      lastHitDamage: this.world.lastHitDamage,
      muted: this.sfx.isMuted(),
      coins: player.coins,
      roomId: this.currentRoom.id,
      roomName: this.currentRoom.name,
      biomeName: biome.name,
      isCombatRoom: Boolean(this.currentRoom.isCombatRoom),
      encounterStatus: this.world.encounter.status,
      waveNumber: this.world.encounter.currentWaveIndex + 1,
      totalWaves: this.world.encounter.totalWaves,
      enemiesRemaining: aliveEnemies + this.world.pendingSpawns.length,
      clearBannerSec: Number(this.world.encounter.clearBannerTimer.toFixed(1)),
      wipePhase: this.wipePhase,
      fullMapOpen: this.fullMapOpen,
      interactPrompt: this.getInteractPrompt(),
      shopModalOpen: this.shopModalOpen,
      shopItems: this.getShopItems(),
      boss: this.buildBossHudView(),
      levelCompleteOpen: this.levelCompleteOpen,
      levelNumber: this.run.levelIndex,
      totalLevels: LEVEL_ORDER.length,
      levelBossName: BOSSES[this.run.bossId]?.name ?? 'Boss',
      levelStats: {
        timeSec: Number(this.world.simTimeSec.toFixed(1)),
        kills: this.world.runKills,
        damageTaken: this.world.runDamageTaken,
        parries: this.world.runParries,
      },
      hasSave: this.hasSave,
      settings: {
        muted: this.sfx.isMuted(),
        shakeEnabled: this.tuners.shakeEnabled,
        showDamageNumbers: this.showDamageNumbers,
      },
      lobbyLabels: this.buildLobbyLabels(),
      lobbyHeroCard: this.lobbyHeroCard,
      run: this.inSandboxRoom || this.mode === 'lobby' || this.mode === 'title' ? null : this.buildRunHudInfo(),
      vfxLab: this.mode === 'vfxlab' ? this.buildVfxLabSnapshot() : null,
    });
  }

  private buildVfxLabSnapshot(): VfxLabSnapshot {
    const spec = VFX_EFFECTS[this.vfxLabSelectedId] ?? VFX_EFFECTS.parry;
    const active = this.vfxManager.getActiveSlotInfo(0);
    const budget = this.vfxManager.getBudgetState();
    return {
      selectedEffectId: this.vfxLabSelectedId,
      playing: this.vfxLabPlaying,
      loop: this.vfxLabLoop,
      speed: this.vfxLabSpeed,
      elapsedMs: active ? active.elapsedMs : 0,
      totalMs: active ? active.totalMs : getVfxTotalDurationMs(spec),
      currentBeat: active ? active.currentBeat : 'buildup',
      bloomEnabled: this.vfxPipeline.bloomSettings.enabled,
      bloomSupported: this.vfxPipeline.bloomSupported,
      depthSoftEnabled: this.vfxPipeline.depthSoftEnabled,
      depthSupported: this.vfxPipeline.depthSupported,
      tier: budget.tier,
      vfxDrawCalls: this.vfxManager.getActiveDrawCalls(),
      vfxDrawCallBudget: budget.drawCallBudget,
      particleCount: this.particles.getActiveCount(),
      downgradeStage: budget.downgradeStage,
      frameMs: this.smoothedFrameMs || 16.6,
      telegraphScrub: this.vfxLabTelegraphScrub,
      telegraphShape: this.vfxLabTelegraphShape,
    };
  }

  public vfxLabSetTelegraphScrub(progress: number, shape?: 'circle' | 'line' | 'cone'): void {
    this.vfxLabTelegraphScrub = Math.max(0, Math.min(1, progress));
    if (shape) this.vfxLabTelegraphShape = shape;
    this.emitHudSnapshot();
  }

  public vfxLabStressTest(): void {
    this.vfxManager.runStressTestBurst();
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public vfxLabBossStressTest(): void {
    this.vfxManager.runBossStressTestBurst();
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public enterVfxLab(): void {
    if (this.mode !== 'vfxlab') {
      this.vfxLabPrevMode = this.mode === 'title' || this.mode === 'char_select' ? 'lobby' : this.mode;
    }
    this.vfxManager.clearAll();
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
    this.inSandboxRoom = true;
    this.currentRoom = labRoom;
    switchWorldRoom(this.world, labRoom);
    if (this.world.dummies.length > 1) {
      this.world.dummies.splice(1);
    }
    if (this.world.dummies.length === 1) {
      this.world.dummies[0].x = 0;
      this.world.dummies[0].z = -1.2;
    }
    this.rebuildVisualsForCurrentWorld();
    this.world.player.x = 0;
    this.world.player.z = 3.2;
    this.cameraRig.snapToPlayer(0, 0.5);
    this.setMode('vfxlab');
    this.vfxLabPlaying = true;
    this.vfxLabPlay();
  }

  public exitVfxLab(): void {
    this.vfxManager.clearAll();
    if (this.vfxLabPrevMode === 'lobby') {
      this.enterLobby();
    } else {
      this.enterLobby();
    }
  }

  public vfxLabSelectEffect(id: string): void {
    if (!VFX_EFFECTS[id]) return;
    this.vfxLabSelectedId = id;
    this.vfxLabPlay();
  }

  public vfxLabPlay(): void {
    this.vfxManager.clearAll();
    this.vfxManager.trigger(
      this.vfxLabSelectedId,
      0,
      0,
      0,
      0,
      0xffe48f,
      1.0,
      this.vfxLabLoop
    );
    this.emitHudSnapshot();
  }

  public vfxLabTogglePause(): void {
    this.vfxLabPlaying = !this.vfxLabPlaying;
    this.emitHudSnapshot();
  }

  public vfxLabToggleLoop(): void {
    this.vfxLabLoop = !this.vfxLabLoop;
    this.vfxLabPlay();
  }

  public vfxLabSetSpeed(speed: 0.1 | 0.25 | 1): void {
    this.vfxLabSpeed = speed;
    this.emitHudSnapshot();
  }

  public vfxLabStepFrame(dir: -1 | 1): void {
    this.vfxLabPlaying = false;
    if (this.vfxManager.getActiveCount() === 0) {
      this.vfxManager.trigger(
        this.vfxLabSelectedId,
        0,
        0,
        0,
        0,
        0xffe48f,
        1.0,
        this.vfxLabLoop
      );
    }
    this.vfxManager.stepExactMs(dir * 16.67);
    this.emitHudSnapshot();
  }

  public vfxLabToggleBloom(): void {
    this.updateBloomSettings({ enabled: !this.vfxPipeline.bloomSettings.enabled });
    this.emitHudSnapshot();
  }

  public vfxLabToggleDepthSoft(): void {
    this.vfxPipeline.depthSoftEnabled = !this.vfxPipeline.depthSoftEnabled;
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public vfxLabSetTier(tier: VfxQualityTier): void {
    this.vfxManager.budget.setTierManual(tier);
    this.emitHudSnapshot();
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public runVfxAllocCheck(): void {
    this.vfxManager.runZeroAllocCheck(100);
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  private emitDebugSnapshot(): void {
    const info = this.renderer.info;
    const player = this.world.player;
    const charDef = CHARACTERS[player.characterId] ?? CHARACTERS[DEFAULT_CHARACTER_ID];
    const weaponDpsCopy: Record<string, { dps: number; totalDamage: number }> = {};
    for (const [wid, bucket] of Object.entries(this.world.weaponDps)) {
      weaponDpsCopy[wid] = { dps: Math.round(bucket.dps), totalDamage: bucket.totalDamage };
    }

    this.callbacks.onDebugChange({
      fps: this.smoothedFps,
      frameMs: this.smoothedFrameMs,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      entityCount:
        1 +
        this.world.dummies.length +
        this.world.enemies.length +
        this.currentRoom.obstacles.length +
        this.world.weaponPickups.length +
        this.world.projectiles.length,
      poolActive: this.particles.getActiveCount() + this.combatVfx.getActiveCount(),
      poolCapacity: this.particles.capacity + 58,
      isSoftwareGl: this.isSoftwareGl,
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
      seed: this.seedStr,
      timeScale: Number(getEffectiveTimeScale(this.time).toFixed(2)),
      hitstopRemainingMs: Math.round(player.hitstopTimer * 1000),
      shakeTrauma: Number(this.shake.trauma.toFixed(2)),
      sparrerState:
        this.world.dummies.find((d) => d.attacksWithTelegraph)?.aiState ?? 'idle',
      sparrerTimerSec: Number(
        (this.world.dummies.find((d) => d.attacksWithTelegraph)?.aiTimer ?? 0).toFixed(2)
      ),
      hitLog: this.world.hitLog.map((e) => ({ ...e })),
      eventLog: this.world.eventLog.map((e) => ({ ...e })),
      weaponDps: weaponDpsCopy,
      roomId: this.currentRoom.id,
      simTimeSec: Number(this.world.simTimeSec.toFixed(2)),
      encounterStatus: this.world.encounter.status,
      waveNumber: this.world.encounter.currentWaveIndex + 1,
      totalWaves: this.world.encounter.totalWaves,
      activeTokenHolders: Array.from(this.world.attackTokens),
      maxAttackTokens: this.world.maxAttackTokens,
      enemyCount: this.world.enemies.filter((e) => e.aiState !== 'dead').length,
      hazardCount: this.world.hazards.length,
      destructibleRemaining: this.world.destructibles.filter((d) => !d.broken).length,
      inBogSlow: player.inBogSlow,
      boss: this.buildBossHudView(),
      run: this.buildRunHudInfo(),
      tuners: { ...this.tuners },
      toggles: { ...this.toggles },
      bloom: {
        ...this.vfxPipeline.bloomSettings,
        bloomSupported: this.vfxPipeline.bloomSupported,
        depthSupported: this.vfxPipeline.depthSupported,
        depthSoftEnabled: this.vfxPipeline.depthSoftEnabled,
      },
      vfx: {
        budget: this.vfxManager.getBudgetState(),
        activeEffects: this.vfxManager.getActiveEffectsSummary().slice(),
        particleCount: this.particles.getActiveCount(),
        lastEvents: this.vfxManager.getLast10Events().slice(),
        hotPathAllocations: this.vfxManager.getHotPathAllocations(),
        legacyVfxCallsThisFrame: this.legacyVfxCallsThisFrame,
        rendererString: this.vfxPipeline.rendererString,
        perfOptions: { ...this.vfxPipeline.perfOptions },
        telegraphCount: this.vfxManager.telegraphPass.getActiveTelegraphCount(),
        telegraphDrawCalls: this.vfxManager.telegraphPass.getTelegraphDrawCalls(),
        parryCueLog: this.vfxManager.getParryCueLog().slice(),
      },
      crypt: {
        hazardsEnabled: this.hazardsEnabledDebug,
        safeCollapsePath: validateSafePathBetweenDoors(
          this.currentRoom,
          new Set(
            this.world.hazards
              .filter((h) => h.kind === 'collapsing_tile' && h.phase === 'active')
              .map((h) => h.id)
          )
        ),
        bossOrbitersAlive: this.world.boss ? this.world.boss.orbiters.filter((o) => o.hp > 0).length : 0,
        bossOrbitersTotal: this.world.boss ? this.world.boss.orbiters.length : 0,
        activeHazards: this.world.hazards.length,
      },
    });
  }

  public debugBreakBossOrbiters(): void {
    if (this.world.boss) {
      for (const orb of this.world.boss.orbiters) orb.hp = 0;
    }
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public debugToggleHazards(): void {
    this.hazardsEnabledDebug = !this.hazardsEnabledDebug;
    if (!this.hazardsEnabledDebug) {
      this.world.hazards = [];
    } else {
      this.world.hazards = (this.currentRoom.hazards ?? []).map((h, i) => ({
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
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public debugTriggerCollapseTiles(): void {
    for (const h of this.world.hazards) {
      if (h.kind === 'collapsing_tile' && h.phase === 'dormant') {
        h.phase = 'telegraph';
        h.timer = 0.75;
      }
    }
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public updatePerfOptions(patch: Partial<PerfOptions>): void {
    this.vfxPipeline.applyPerfOptions(patch);
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public updateBloomSettings(patch: Partial<BloomSettings>): void {
    this.vfxPipeline.applyBloomSettings(patch);
    if (this.debugOpen) this.emitDebugSnapshot();
  }

  public dispose(): void {
    this.loop.stop();
    this.resizeObserver.disconnect();
    this.input.dispose();
    this.roomVisual.dispose();
    this.playerVisual.dispose();
    for (const d of this.dummyVisuals) d.dispose();
    for (const rig of this.enemyVisuals.values()) rig.dispose();
    this.enemyVisuals.clear();
    if (this.bossVisual) {
      this.bossVisual.dispose();
      this.bossVisual = null;
    }
    this.particles.dispose();
    this.vfxManager.dispose();
    this.combatVfx.dispose();
    this.vfxPipeline.dispose();
    this.vfxAtlas.dispose();
    this.envTexture.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
