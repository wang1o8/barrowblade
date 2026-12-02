import type { DashDirMode } from '../systems/combat/dash';
import type {
  CombatFeelTuners,
  DefenseEventLogEntry,
  HitLogEntry,
} from '../systems/combat/feel';
import type { BloomSettings, PerfOptions } from '../systems/render/rendererSetup';
import type { VfxBudgetState } from '../systems/vfx/budget';
import type { ParryCueLogEntry } from '../systems/vfx/telegraphPass';
import type { VfxEventLogEntry } from '../systems/vfx/vfxManager';
import type { RunHudInfo } from '../ui/Minimap';
import type { VfxLabSnapshot } from '../ui/VfxLabOverlay';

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
