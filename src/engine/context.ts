import type * as THREE from 'three';
import type { CameraRig } from '../core/camera';
import type { InputManager } from '../core/input';
import type { TimeState } from '../core/time';
import type { RoomTemplate } from '../data/rooms';
import type { BossVisualRig } from '../entities/boss';
import type { DummyVisualRig } from '../entities/dummy';
import type { EnemyVisualRig } from '../entities/enemy';
import type { PlayerVisualRig } from '../entities/player';
import type { SimulationWorld } from '../game/simulation';
import type { SoundSynth } from '../systems/audio/sfx';
import type { CameraShakeState, CombatFeelTuners } from '../systems/combat/feel';
import type { RunState } from '../systems/dungeon';
import type { BuiltRoom } from '../systems/render/roomBuilder';
import type { SceneLightingRig, VfxRenderPipeline } from '../systems/render/rendererSetup';
import type { CombatVfxPool } from '../systems/vfx/combatVfx';
import type { VfxTextureAtlas } from '../systems/vfx/kit/ProceduralVfxTextures';
import type { ParticlePool } from '../systems/vfx/particlePool';
import type { VfxManager } from '../systems/vfx/vfxManager';
import type {
  DebugToggles,
  GameEngineCallbacks,
  GameModeState,
  LobbyHeroCardView,
} from './types';

/** Shared mutable engine state and subsystem handles passed across extracted modules. */
export interface EngineContext {
  readonly container: HTMLElement;
  readonly callbacks: GameEngineCallbacks;
  readonly isSoftwareGl: boolean;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly cameraRig: CameraRig;
  readonly input: InputManager;
  readonly sfx: SoundSynth;
  roomVisual: BuiltRoom;
  readonly playerVisual: PlayerVisualRig;
  readonly dummyVisuals: DummyVisualRig[];
  readonly enemyVisuals: Map<string, EnemyVisualRig>;
  bossVisual: BossVisualRig | null;
  readonly vfxPipeline: VfxRenderPipeline;
  readonly vfxAtlas: VfxTextureAtlas;
  readonly particles: ParticlePool;
  readonly vfxManager: VfxManager;
  vfxLabSelectedId: string;
  vfxLabPlaying: boolean;
  vfxLabLoop: boolean;
  vfxLabSpeed: 0.1 | 0.25 | 1;
  vfxLabPrevMode: GameModeState;
  vfxLabLastWarnedKey: string;
  legacyVfxCallsThisFrame: number;
  readonly enemyPrevStates: Map<string, string>;
  bossPrevAttackKey: string;
  cryptAmbientTimer: number;
  hazardsEnabledDebug: boolean;
  vfxLabTelegraphScrub: number;
  vfxLabTelegraphShape: 'circle' | 'line' | 'cone';
  readonly combatVfx: CombatVfxPool;
  readonly time: TimeState;
  readonly lighting: SceneLightingRig;
  readonly envTexture: THREE.Texture;
  readonly shake: CameraShakeState;

  tuners: CombatFeelTuners;
  toggles: DebugToggles;

  currentRoom: RoomTemplate;
  run: RunState;
  inSandboxRoom: boolean;
  fullMapOpen: boolean;
  shopModalOpen: boolean;
  levelCompleteOpen: boolean;
  showDamageNumbers: boolean;
  hasSave: boolean;
  lobbyHeroCardTimer: number;
  lobbyHeroCard: LobbyHeroCardView | null;
  bossGateWarningTimer: number;
  wipePhase: 'none' | 'closing' | 'opening';
  wipeTimer: number;
  pendingTransition: (() => void) | null;
  seedStr: string;
  seedNum: number;
  selectedCharacterId: string;
  mode: GameModeState;
  world: SimulationWorld;
  debugOpen: boolean;
  hudThrottleAccum: number;
  debugThrottleAccum: number;
  fpsAccum: number;
  fpsFrames: number;
  smoothedFps: number;
  smoothedFrameMs: number;
  lastAimAngle: number;
  viewW: number;
  viewH: number;

  // Orchestrator hooks wired by GameEngine to avoid circular module imports.
  emitHud: () => void;
  emitDebug: () => void;
  setMode: (next: GameModeState) => void;
  syncAllVisuals: (alpha: number, realDt: number) => void;
  rebuildVisuals: () => void;
}

/** Find the closest weapon pickup within interaction range (2.0m) of the player. */
export function findNearestPickup(
  ctx: EngineContext
): { id: string; weaponId: string } | null {
  const p = ctx.world.player;
  let best: { id: string; weaponId: string } | null = null;
  let bestDist = 2.0;
  for (const pk of ctx.world.weaponPickups) {
    const d = Math.hypot(pk.x - p.x, pk.z - p.z);
    if (d <= bestDist) {
      bestDist = d;
      best = pk;
    }
  }
  return best;
}
