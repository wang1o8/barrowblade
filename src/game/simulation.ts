import { clamp, damp, dampAngle, wrapAngle } from '../core/math';
import { BIOMES, BIOME_PACKS } from '../data/biomes';
import { BOSSES, type BossAttackSpec } from '../data/bosses';
import { CHARACTERS, DEFAULT_CHARACTER_ID } from '../data/characters';
import { TRAINING_DUMMIES, type DummyDefinition } from '../data/dummies';
import {
  COMBAT_ARENA_WAVES,
  CRYPT_COMBAT_WAVES,
  ENEMIES,
  type EnemyArchetypeId,
} from '../data/enemies';
import type { RoomHazardZone, RoomTemplate } from '../data/rooms';
import { WEAPONS, type ComboStepData } from '../data/weapons';
import { computeDashPlan, type DashDirMode } from '../systems/combat/dash';
import {
  DEFAULT_COMBAT_TUNERS,
  applyHitstop,
  computeHitFeel,
  evaluateDefenseOutcome,
  getWeaponTuner,
  pushDefenseEventLog,
  pushHitLog,
  type CombatFeelTuners,
  type DefenseEventLogEntry,
  type DefenseOutcome,
  type HitLogEntry,
  type HitstopTier,
  type WeightClass,
} from '../systems/combat/feel';
import {
  MAX_ATTACK_TOKENS,
  SAFE_SPAWN_MIN_PLAYER_DIST,
  SPAWN_POOF_DELAY_SEC,
  createDefaultEncounterState,
  createEnemyFromArchetype,
  findSafeSpawnPosition,
  hasActiveKnockbackTracker,
  isHitBlockedByEnemyShield,
  registerKnockbackTracker,
  resolveObstacleAndRoomBounds,
  selectEnemyAttack,
  updateKnockbackTrackers,
  type EnemySimState,
  type KnockbackTracker,
  type PendingEnemySpawn,
  type PickupDropSimState,
  type PickupKind,
  type RoomEncounterState,
} from './encounter';

export type PlayerActionState =
  | 'idle'
  | 'move'
  | 'windup'
  | 'strike'
  | 'follow_through'
  | 'recovery'
  | 'dash'
  | 'guard'
  | 'swap';

export type AttackPhase = 'none' | 'windup' | 'strike' | 'follow_through' | 'recovery';

export interface PendingWeaponPickup {
  pickupId: string;
  weaponId: string;
}

export interface RoomWeaponPickupState {
  id: string;
  weaponId: string;
  x: number;
  z: number;
}

export interface ProjectileSimState {
  id: number;
  attackInstanceId: number;
  active: boolean;
  team: 'player' | 'enemy';
  ownerEnemyId?: string;
  sourceWeaponId: string;
  stepIndex: number;
  stepName: string;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  radius: number;
  lifeRemaining: number;
  baseDamage: number;
  damageMultiplier: number;
  knockback: number;
  hitstopTier: HitstopTier;
  critChance: number;
  isCounter: boolean;
  color: string;
  trailColor: string;
}

export interface PlayerSimState {
  characterId: string;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  radius: number;
  facingAngle: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  energy: number;
  maxEnergy: number;
  coins: number;
  iFrameTimer: number;
  dashTimer: number;
  dashCooldownTimer: number;
  dashIFrameRemaining: number;
  dashIFrameElapsed: number;
  dashDirX: number;
  dashDirZ: number;
  dashSpeed: number;
  dashDirMode: DashDirMode;
  backstepRayStartX: number;
  backstepRayStartZ: number;
  backstepRayEndX: number;
  backstepRayEndZ: number;
  backstepRayBlocked: boolean;
  dashBufferTimer: number;
  dashBufferedMoveX: number;
  dashBufferedMoveZ: number;
  dashBufferedAimAngle: number;
  afterimageSpawnAccum: number;
  dashBashHitTargets: Set<string>;
  guardHeld: boolean;
  parryWindowTimer: number;
  counterBuffTimer: number;
  spellflowTimer: number;
  skillQCooldown: number;
  skillECooldown: number;
  skillAnimTimer: number;
  skillAnimKind: 'none' | 'q' | 'e';
  hitstopTimer: number;
  hitFlashTimer: number;
  walkDistance: number;
  state: PlayerActionState;
  weaponSlots: [string | null, string | null];
  activeSlotIndex: 0 | 1;
  weaponId: string;
  swapTimer: number;
  chargeTimer: number;
  pendingWeaponPickup: PendingWeaponPickup | null;
  comboStep: number;
  attackPhase: AttackPhase;
  phaseTimer: number;
  phaseDuration: number;
  comboChainWindow: number;
  attackBufferTimer: number;
  hasKnockbackFinisher: boolean;
  totalAttacks: number;
  currentAttackInstanceId: number;
  lastSwingHitTargets: Set<string>;
  lastSafeX: number;
  lastSafeZ: number;
  hazardDotTimer: number;
  inBogSlow: boolean;
  timeSinceLastDamageSec: number;
  armorRegenAccumSec: number;
  armorBreakFlashTimer: number;
  armorRegenActive: boolean;
}

export interface DestructibleSimState {
  id: string;
  kind: 'pillar' | 'crate_cluster' | 'grave_mound';
  x: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  hitFlashTimer: number;
  spawnTimer?: number;
}

export type BossBeat = 'none' | 'buildup' | 'telegraph' | 'hold' | 'hit' | 'aftermath';
export type BossAIState =
  | 'intro'
  | 'chase'
  | 'attack'
  | 'recover'
  | 'phase_roar'
  | 'break'
  | 'dying'
  | 'dead';

export interface BossHitLogEntry {
  id: number;
  timeSec: number;
  stepName: string;
  rawDamage: number;
  rawMult: number;
  cappedMult: number;
  finalDamage: number;
  flags: string;
}

export interface BossOrbiterState {
  id: string;
  hp: number;
  maxHp: number;
  angle: number;
  fireTimer: number;
  x: number;
  z: number;
}

export interface BossSimState {
  id: string;
  defId: string;
  name: string;
  title: string;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  radius: number;
  facingAngle: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2 | 3;
  posture: number;
  maxPosture: number;
  postureDrainDelayTimer: number;
  state: BossAIState;
  stateTimer: number;
  beat: BossBeat;
  beatTimer: number;
  activeAttackId: string | null;
  attackCooldown: number;
  attackIndex: number;
  targetX: number;
  targetZ: number;
  telegraphAngle: number;
  telegraphZones: { x: number; z: number; radius: number }[];
  attackApplied: boolean;
  hitstopTimer: number;
  hitFlashTimer: number;
  invulnerable: boolean;
  fightTimeSec: number;
  totalDamageTaken: number;
  damageBySource: Record<string, number>;
  bossHitLog: BossHitLogEntry[];
  nextBossHitId: number;
  hitAttackInstanceIds: Set<number>;
  orbiters: BossOrbiterState[];
}

export interface HazardSimState {
  id: string;
  kind: RoomHazardZone['kind'];
  x: number;
  z: number;
  radius: number;
  phase: 'dormant' | 'telegraph' | 'active';
  timer: number;
  expiresAfterSec?: number;
  originX?: number;
  originZ?: number;
  vx?: number;
  vz?: number;
}

export type DummyAIState = 'idle' | 'telegraph' | 'attack' | 'recover' | 'stagger' | 'ko';

export interface DummySimState {
  id: string;
  name: string;
  weightClass: WeightClass;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  homeX: number;
  homeZ: number;
  radius: number;
  hp: number;
  maxHp: number;
  facingAngle: number;
  hitstopTimer: number;
  hitFlashTimer: number;
  squashPulse: number;
  knockbackTrackId: number;
  knockbackTrackStartX: number;
  knockbackTrackStartZ: number;
  knockbackTrackTimer: number;
  knockbackMaxDist: number;
  attacksWithTelegraph: boolean;
  aiState: DummyAIState;
  aiTimer: number;
  attackInterval: number;
  telegraphDuration: number;
  attackDamage: number;
  attackRange: number;
  perfectDodgeTriggeredThisSwing: boolean;
  bodyColor: string;
  trimColor: string;
}

export interface WeaponDpsBucket {
  weaponId: string;
  totalDamage: number;
  samples: { timeSec: number; amount: number }[];
  dps: number;
}

export interface SimulationWorld {
  simTimeSec: number;
  roomId: string;
  player: PlayerSimState;
  dummies: DummySimState[];
  enemies: EnemySimState[];
  boss: BossSimState | null;
  nextEnemyId: number;
  pendingSpawns: PendingEnemySpawn[];
  pickups: PickupDropSimState[];
  nextPickupId: number;
  encounter: RoomEncounterState;
  attackTokens: Set<string>;
  maxAttackTokens: number;
  knockbackTrackers: KnockbackTracker[];
  weaponPickups: RoomWeaponPickupState[];
  destructibles: DestructibleSimState[];
  hazards: HazardSimState[];
  projectiles: ProjectileSimState[];
  nextProjectileId: number;
  nextAttackInstanceId: number;
  hitLog: HitLogEntry[];
  nextHitId: number;
  eventLog: DefenseEventLogEntry[];
  nextEventId: number;
  dpsSamples: { timeSec: number; amount: number }[];
  weaponDps: Record<string, WeaponDpsBucket>;
  currentDps: number;
  peakDps: number;
  lastHitDamage: number;
  totalDamageDealt: number;
  runKills: number;
  runDamageTaken: number;
  runParries: number;
}

export interface SimInputFrame {
  moveX: number;
  moveZ: number;
  aimAngle: number;
  attackJustPressed: boolean;
  attackHeld: boolean;
  guardJustPressed: boolean;
  guardHeld: boolean;
  dashJustPressed: boolean;
  skillQJustPressed?: boolean;
  skillEJustPressed?: boolean;
  swapJustPressed?: boolean;
  interactJustPressed?: boolean;
}

export interface SwingTriggerEvent {
  weaponId: string;
  archetype: string;
  stepIndex: number;
  stepName: string;
  isFinisher: boolean;
  knockback: number;
  range: number;
  arcDegrees: number;
  aoeRadius?: number;
  angle: number;
  x: number;
  z: number;
}

export interface HitDealtEvent {
  weaponId: string;
  targetId: string;
  targetName: string;
  weightClass: WeightClass;
  stepIndex: number;
  stepName: string;
  x: number;
  z: number;
  damage: number;
  isCrit: boolean;
  isCounter: boolean;
  hitstopMs: number;
  knockback: number;
  shakeTrauma: number;
  fovPunchDeg: number;
  dirX: number;
  dirZ: number;
  killed: boolean;
}

export interface PlayerDefenseEvent {
  outcome: DefenseOutcome;
  attackerId: string;
  x: number;
  z: number;
  damageTaken: number;
  dirX: number;
  dirZ: number;
}

export interface SkillTriggerEvent {
  characterId: string;
  slot: 'Q' | 'E';
  skillId: string;
  x: number;
  z: number;
  angle: number;
  radius?: number;
}

export interface HazardHitEvent {
  hazardId: string;
  kind: string;
  x: number;
  z: number;
  damage: number;
  dirX: number;
  dirZ: number;
  respawnedFromPit: boolean;
}

export interface DestructibleHitEvent {
  id: string;
  x: number;
  z: number;
  damage: number;
  broken: boolean;
}

export interface SimStepResult {
  swingStarted: SwingTriggerEvent | null;
  strikeHitWindowOpened: SwingTriggerEvent | null;
  dashStarted: {
    x: number;
    z: number;
    angle: number;
    mechanic: string;
    mode: DashDirMode;
  } | null;
  afterimageSpawned: { x: number; z: number; facingAngle: number; colorHex: number } | null;
  steppedFoot: boolean;
  hitsDealt: HitDealtEvent[];
  defenseEvent: PlayerDefenseEvent | null;
  telegraphStarted: { id: string; x: number; z: number; range: number } | null;
  dummyRespawned: { id: string; x: number; z: number } | null;
  weaponSwapped: { activeWeaponId: string; activeSlotIndex: 0 | 1 } | null;
  weaponPickedUp: { weaponId: string; openedCompare: boolean } | null;
  skillTriggered: SkillTriggerEvent | null;
  projectileSpawned: { id: number; x: number; z: number; angle: number; color: string } | null;
  enemySpawned: { id: string; archetypeId: EnemyArchetypeId; x: number; z: number }[];
  spawnPoofStarted: { x: number; z: number }[];
  shieldBlockedHits: { enemyId: string; x: number; z: number }[];
  explosionsDetonated: { x: number; z: number; radius: number }[];
  pickupsCollected: { kind: PickupKind; x: number; z: number }[];
  waveStarted: { waveNumber: number; totalWaves: number } | null;
  roomCleared: boolean;
  gateStateChanged: { locked: boolean } | null;
  hazardHits: HazardHitEvent[];
  destructibleHits: DestructibleHitEvent[];
  bossPhaseChanged: number | null;
  bossBreakTriggered: boolean;
  bossDeathStarted: boolean;
  bossDefeated: boolean;
  armorBroke: boolean;
  playerDied: boolean;
}

export const INPUT_BUFFER_SEC = 0.12;
export const DASH_INPUT_BUFFER_SEC = 0.06;
export const COMBO_CHAIN_WINDOW_SEC = 0.45;
export const SWAP_ANIM_DURATION_SEC = 0.12;
export const DUMMY_KO_RESPAWN_SEC = 1.5;

export function getActiveWeaponId(player: PlayerSimState): string {
  return player.weaponSlots[player.activeSlotIndex] ?? 'bare_hands';
}

export function createPlayerSimState(
  room: RoomTemplate,
  characterId: string = DEFAULT_CHARACTER_ID
): PlayerSimState {
  const charDef = CHARACTERS[characterId] ?? CHARACTERS[DEFAULT_CHARACTER_ID];
  return {
    characterId: charDef.id,
    x: room.playerSpawn.x,
    z: room.playerSpawn.z,
    prevX: room.playerSpawn.x,
    prevZ: room.playerSpawn.z,
    vx: 0,
    vz: 0,
    radius: 0.52,
    facingAngle: room.playerSpawn.facingAngle,
    hp: charDef.stats.maxHp,
    maxHp: charDef.stats.maxHp,
    armor: charDef.stats.maxArmor,
    maxArmor: charDef.stats.maxArmor,
    energy: charDef.stats.maxEnergy,
    maxEnergy: charDef.stats.maxEnergy,
    coins: 0,
    iFrameTimer: 0,
    dashTimer: 0,
    dashCooldownTimer: 0,
    dashIFrameRemaining: 0,
    dashIFrameElapsed: 0,
    dashDirX: 0,
    dashDirZ: -1,
    dashSpeed: 18,
    dashDirMode: 'MOVE',
    backstepRayStartX: room.playerSpawn.x,
    backstepRayStartZ: room.playerSpawn.z,
    backstepRayEndX: room.playerSpawn.x,
    backstepRayEndZ: room.playerSpawn.z,
    backstepRayBlocked: false,
    dashBufferTimer: 0,
    dashBufferedMoveX: 0,
    dashBufferedMoveZ: 0,
    dashBufferedAimAngle: room.playerSpawn.facingAngle,
    afterimageSpawnAccum: 0,
    dashBashHitTargets: new Set<string>(),
    guardHeld: false,
    parryWindowTimer: 0,
    counterBuffTimer: 0,
    spellflowTimer: 0,
    skillQCooldown: 0,
    skillECooldown: 0,
    skillAnimTimer: 0,
    skillAnimKind: 'none',
    hitstopTimer: 0,
    hitFlashTimer: 0,
    walkDistance: 0,
    state: 'idle',
    weaponSlots: [null, null],
    activeSlotIndex: 0,
    weaponId: 'bare_hands',
    swapTimer: 0,
    chargeTimer: 0,
    pendingWeaponPickup: null,
    comboStep: 0,
    attackPhase: 'none',
    phaseTimer: 0,
    phaseDuration: 0,
    comboChainWindow: 0,
    attackBufferTimer: 0,
    hasKnockbackFinisher: false,
    totalAttacks: 0,
    currentAttackInstanceId: 0,
    lastSwingHitTargets: new Set<string>(),
    lastSafeX: room.playerSpawn.x,
    lastSafeZ: room.playerSpawn.z,
    hazardDotTimer: 0,
    inBogSlow: false,
    timeSinceLastDamageSec: 99,
    armorRegenAccumSec: 0,
    armorBreakFlashTimer: 0,
    armorRegenActive: false,
  };
}

export function createDummySimState(def: DummyDefinition): DummySimState {
  return {
    id: def.id,
    name: def.name,
    weightClass: def.weightClass,
    x: def.spawnX,
    z: def.spawnZ,
    prevX: def.spawnX,
    prevZ: def.spawnZ,
    vx: 0,
    vz: 0,
    homeX: def.spawnX,
    homeZ: def.spawnZ,
    radius: def.radius,
    hp: def.maxHp,
    maxHp: def.maxHp,
    facingAngle: Math.PI / 2,
    hitstopTimer: 0,
    hitFlashTimer: 0,
    squashPulse: 0,
    knockbackTrackId: 0,
    knockbackTrackStartX: def.spawnX,
    knockbackTrackStartZ: def.spawnZ,
    knockbackTrackTimer: 0,
    knockbackMaxDist: 0,
    attacksWithTelegraph: def.attacksWithTelegraph,
    aiState: 'idle',
    aiTimer: def.attacksWithTelegraph ? 1.2 : 0,
    attackInterval: def.attackIntervalSec,
    telegraphDuration: def.telegraphDurationSec,
    attackDamage: def.attackDamage,
    attackRange: def.attackRange,
    perfectDodgeTriggeredThisSwing: false,
    bodyColor: def.bodyColor,
    trimColor: def.trimColor,
  };
}

export function queueEnemyWave(
  world: SimulationWorld,
  room: RoomTemplate,
  entries: readonly { archetypeId: EnemyArchetypeId; count: number }[],
  rng: () => number = Math.random,
  delaySec: number = SPAWN_POOF_DELAY_SEC
): { x: number; z: number }[] {
  const occupied: { x: number; z: number }[] = [
    ...world.enemies.filter((e) => e.aiState !== 'dead').map((e) => ({ x: e.x, z: e.z })),
    ...world.pendingSpawns.map((s) => ({ x: s.x, z: s.z })),
  ];
  const poofs: { x: number; z: number }[] = [];

  for (const group of entries) {
    const def = ENEMIES[group.archetypeId];
    if (!def) continue;
    for (let i = 0; i < group.count; i++) {
      const pos = findSafeSpawnPosition(
        room,
        world.player.x,
        world.player.z,
        occupied,
        def.radius,
        SAFE_SPAWN_MIN_PLAYER_DIST,
        rng
      );
      occupied.push(pos);
      const id = `spawn_${world.nextEnemyId++}`;
      world.pendingSpawns.push({
        id,
        archetypeId: group.archetypeId,
        x: pos.x,
        z: pos.z,
        delayRemainingSec: delaySec,
        maxDelaySec: delaySec,
        ownerSummonerId: null,
      });
      poofs.push(pos);
    }
  }
  return poofs;
}

export function spawnDebugWave(
  world: SimulationWorld,
  room: RoomTemplate,
  archetypeId: EnemyArchetypeId,
  count: number,
  rng: () => number = Math.random
): { poofs: { x: number; z: number }[]; lockedChanged: boolean } {
  const wasLocked = world.encounter.locked;
  world.encounter.status = 'locked';
  world.encounter.locked = true;
  world.encounter.clearBannerTimer = 0;
  world.encounter.isDebugSpawned = true;
  if (world.encounter.totalWaves <= 0) {
    world.encounter.currentWaveIndex = 0;
    world.encounter.totalWaves = 1;
  }
  const clampedCount = clamp(Math.round(count), 1, 8);
  const poofs = queueEnemyWave(world, room, [{ archetypeId, count: clampedCount }], rng);
  return { poofs, lockedChanged: !wasLocked };
}

function buildDestructiblesFromRoom(
  room: RoomTemplate,
  brokenIds: readonly string[] = []
): DestructibleSimState[] {
  const brokenSet = new Set(brokenIds);
  const out: DestructibleSimState[] = [];
  for (const obs of room.obstacles) {
    if (!obs.destructible) continue;
    const maxHp = obs.hp ?? 30;
    const isBroken = brokenSet.has(obs.id);
    out.push({
      id: obs.id,
      kind:
        obs.kind === 'pillar'
          ? 'pillar'
          : obs.kind === 'grave_mound'
          ? 'grave_mound'
          : 'crate_cluster',
      x: obs.x,
      z: obs.z,
      radius: obs.radius,
      hp: isBroken ? 0 : maxHp,
      maxHp,
      broken: isBroken,
      hitFlashTimer: 0,
      spawnTimer: obs.kind === 'grave_mound' ? 2.5 : undefined,
    });
  }
  return out;
}

function buildHazardsFromRoom(room: RoomTemplate): HazardSimState[] {
  return (room.hazards ?? []).map((h, i) => ({
    id: h.id,
    kind: h.kind,
    x: h.x,
    z: h.z,
    radius: h.radius,
    phase:
      h.kind === 'thorn_vines' ||
      h.kind === 'spike_floor' ||
      h.kind === 'collapsing_tile' ||
      h.kind === 'geyser' ||
      h.kind === 'rolling_boulder' ||
      h.kind === 'crumbling_bridge'
        ? 'dormant'
        : 'active',
    timer:
      h.kind === 'thorn_vines' ||
      h.kind === 'spike_floor' ||
      h.kind === 'geyser' ||
      h.kind === 'rolling_boulder'
        ? 1.2 + (i % 3) * 0.45
        : 0,
    originX: h.x,
    originZ: h.z,
  }));
}

export function createBossSimState(defId = 'bramble_warden'): BossSimState {
  const def = BOSSES[defId] ?? BOSSES.bramble_warden;
  return {
    id: `boss_${def.id}`,
    defId: def.id,
    name: def.name,
    title: def.title,
    x: 0,
    z: -3.2,
    prevX: 0,
    prevZ: -3.2,
    vx: 0,
    vz: 0,
    radius: def.radius,
    facingAngle: Math.PI / 2,
    hp: def.maxHp,
    maxHp: def.maxHp,
    phase: 1,
    posture: 0,
    maxPosture: def.maxPosture,
    postureDrainDelayTimer: 0,
    state: 'intro',
    stateTimer: def.introDurationSec,
    beat: 'none',
    beatTimer: 0,
    activeAttackId: null,
    attackCooldown: 0.9,
    attackIndex: 0,
    targetX: 0,
    targetZ: 0,
    telegraphAngle: Math.PI / 2,
    telegraphZones: [],
    attackApplied: false,
    hitstopTimer: 0,
    hitFlashTimer: 0,
    invulnerable: true,
    fightTimeSec: 0,
    totalDamageTaken: 0,
    damageBySource: {},
    bossHitLog: [],
    nextBossHitId: 1,
    hitAttackInstanceIds: new Set<number>(),
    orbiters: [],
  };
}

export function spawnBossInWorld(
  world: SimulationWorld,
  room: RoomTemplate,
  defId = 'bramble_warden'
): void {
  world.boss = createBossSimState(defId);
  world.encounter.status = 'locked';
  world.encounter.locked = true;
  world.encounter.clearBannerTimer = 0;
  world.enemies = [];
  world.pendingSpawns = [];
  world.hazards = buildHazardsFromRoom(room);
}

export function triggerBossBreak(world: SimulationWorld): void {
  const boss = world.boss;
  if (!boss || boss.state === 'dying' || boss.state === 'dead') return;
  const def = BOSSES[boss.defId] ?? BOSSES.bramble_warden;
  boss.state = 'break';
  boss.stateTimer = def.breakDurationSec;
  boss.posture = 0;
  boss.beat = 'none';
  boss.beatTimer = 0;
  boss.activeAttackId = null;
  boss.telegraphZones = [];
  boss.invulnerable = false;
  boss.hitstopTimer = applyHitstop(boss.hitstopTimer, 0.14);
  world.player.hitstopTimer = applyHitstop(world.player.hitstopTimer, 0.12);
}

export function forceBossPhase(world: SimulationWorld, targetPhase: 2 | 3): void {
  const boss = world.boss;
  if (!boss || boss.state === 'dying' || boss.state === 'dead') return;
  const def = BOSSES[boss.defId] ?? BOSSES.bramble_warden;
  const pct = targetPhase === 2 ? 0.66 : 0.33;
  boss.hp = Math.ceil(boss.maxHp * pct);
  boss.phase = targetPhase;
  boss.state = 'phase_roar';
  boss.stateTimer = def.phaseRoarDurationSec;
  boss.invulnerable = true;
  boss.beat = 'none';
  boss.activeAttackId = null;
  boss.telegraphZones = [];
  const phaseSpec = def.phases[targetPhase - 1];
  const orbiterCount = phaseSpec.orbiters ?? 0;
  boss.orbiters = [];
  for (let o = 0; o < orbiterCount; o++) {
    const ang = (o / orbiterCount) * Math.PI * 2;
    boss.orbiters.push({
      id: `orbiter_${targetPhase}_${o}`,
      hp: 80,
      maxHp: 80,
      angle: ang,
      fireTimer: 1.8 + o * 0.9,
      x: boss.x + Math.cos(ang) * 2.75,
      z: boss.z + Math.sin(ang) * 2.75,
    });
  }
  world.hazards = phaseSpec.hazards.map((h, i) => ({
    id: h.id,
    kind: h.kind,
    x: h.x,
    z: h.z,
    radius: h.radius,
    phase: h.kind === 'thorn_vines' || h.kind === 'spike_floor' || h.kind === 'collapsing_tile' ? 'dormant' : 'active',
    timer: h.kind === 'thorn_vines' || h.kind === 'spike_floor' ? 1.2 + (i % 3) * 0.45 : 0,
  }));
}

export function killBossDebug(world: SimulationWorld): void {
  const boss = world.boss;
  if (!boss || boss.state === 'dead') return;
  boss.hp = 0;
  boss.state = 'dying';
  boss.stateTimer = 1.4;
  boss.invulnerable = true;
  boss.beat = 'none';
  boss.telegraphZones = [];
}

function getWavesForRoom(room: RoomTemplate) {
  return room.biomeId === 'crypt_catacombs' ? CRYPT_COMBAT_WAVES : COMBAT_ARENA_WAVES;
}

function getBossIdForRoom(room: RoomTemplate): string {
  return BIOME_PACKS[room.biomeId]?.bossId ?? BIOMES[room.biomeId]?.bossId ?? 'bramble_warden';
}

export function createSimulationWorld(
  room: RoomTemplate,
  characterId: string = DEFAULT_CHARACTER_ID,
  dummyDefs: readonly DummyDefinition[] = TRAINING_DUMMIES,
  rng: () => number = Math.random
): SimulationWorld {
  const world: SimulationWorld = {
    simTimeSec: 0,
    roomId: room.id,
    player: createPlayerSimState(room, characterId),
    dummies: room.hasDummies ? dummyDefs.map(createDummySimState) : [],
    enemies: [],
    boss: room.isBossArena ? createBossSimState(getBossIdForRoom(room)) : null,
    nextEnemyId: 1,
    pendingSpawns: [],
    pickups: [],
    nextPickupId: 1,
    encounter: createDefaultEncounterState(room),
    attackTokens: new Set<string>(),
    maxAttackTokens: MAX_ATTACK_TOKENS,
    knockbackTrackers: [],
    weaponPickups: (room.weaponPickups ?? []).map((p) => ({ ...p })),
    destructibles: buildDestructiblesFromRoom(room),
    hazards: buildHazardsFromRoom(room),
    projectiles: [],
    nextProjectileId: 1,
    nextAttackInstanceId: 1,
    hitLog: [],
    nextHitId: 1,
    eventLog: [],
    nextEventId: 1,
    dpsSamples: [],
    weaponDps: {},
    currentDps: 0,
    peakDps: 0,
    lastHitDamage: 0,
    totalDamageDealt: 0,
    runKills: 0,
    runDamageTaken: 0,
    runParries: 0,
  };

  const waves = getWavesForRoom(room);
  if (room.isBossArena && world.boss) {
    world.encounter.status = 'locked';
    world.encounter.locked = true;
  } else if (room.isCombatRoom && world.encounter.totalWaves > 0 && waves.length > 0) {
    queueEnemyWave(world, room, waves[0], rng);
  }
  return world;
}

export interface SwitchRoomOptions {
  preserveVitals?: boolean;
  spawnOverride?: { x: number; z: number; facingAngle: number };
  alreadyCleared?: boolean;
  spawnDelaySec?: number;
  brokenObstacleIds?: readonly string[];
}

/**
 * Transitions into a room while preserving session simTimeSec, combat logs, hero & weapon slots.
 */
export function switchWorldRoom(
  world: SimulationWorld,
  room: RoomTemplate,
  dummyDefs: readonly DummyDefinition[] = TRAINING_DUMMIES,
  rng: () => number = Math.random,
  options: SwitchRoomOptions = {}
): void {
  const p = world.player;
  const spawn = options.spawnOverride ?? room.playerSpawn;
  world.roomId = room.id;
  p.x = spawn.x;
  p.z = spawn.z;
  p.prevX = spawn.x;
  p.prevZ = spawn.z;
  p.vx = 0;
  p.vz = 0;
  p.facingAngle = spawn.facingAngle;
  if (!options.preserveVitals) {
    p.hp = p.maxHp;
    p.armor = p.maxArmor;
    p.energy = p.maxEnergy;
  }
  p.dashTimer = 0;
  p.dashIFrameRemaining = 0;
  p.attackPhase = 'none';
  p.phaseTimer = 0;
  p.comboStep = 0;
  p.pendingWeaponPickup = null;
  p.lastSafeX = spawn.x;
  p.lastSafeZ = spawn.z;
  p.hazardDotTimer = 0;
  p.inBogSlow = false;

  world.dummies = room.hasDummies ? dummyDefs.map(createDummySimState) : [];
  world.enemies = [];
  world.boss =
    room.isBossArena && !options.alreadyCleared ? createBossSimState(getBossIdForRoom(room)) : null;
  world.pendingSpawns = [];
  world.pickups = [];
  world.projectiles = [];
  world.attackTokens.clear();
  world.knockbackTrackers = [];
  world.weaponPickups = (room.weaponPickups ?? []).map((pk) => ({ ...pk }));
  world.destructibles = buildDestructiblesFromRoom(room, options.brokenObstacleIds);
  world.hazards = buildHazardsFromRoom(room);
  world.encounter = createDefaultEncounterState(room);

  const waves = getWavesForRoom(room);
  if (options.alreadyCleared) {
    world.encounter.status = 'cleared';
    world.encounter.locked = false;
  } else if (room.isBossArena && world.boss) {
    world.encounter.status = 'locked';
    world.encounter.locked = true;
  } else if (room.isCombatRoom && world.encounter.totalWaves > 0 && waves.length > 0) {
    queueEnemyWave(
      world,
      room,
      waves[0],
      rng,
      options.spawnDelaySec ?? SPAWN_POOF_DELAY_SEC
    );
  }
}

export function swapPlayerCharacter(world: SimulationWorld, characterId: string): void {
  const charDef = CHARACTERS[characterId];
  if (!charDef) return;
  const p = world.player;
  p.characterId = charDef.id;
  p.maxHp = charDef.stats.maxHp;
  p.hp = charDef.stats.maxHp;
  p.maxArmor = charDef.stats.maxArmor;
  p.armor = charDef.stats.maxArmor;
  p.maxEnergy = charDef.stats.maxEnergy;
  p.energy = charDef.stats.maxEnergy;
  p.skillQCooldown = 0;
  p.skillECooldown = 0;
  p.spellflowTimer = 0;
  p.dashCooldownTimer = 0;
}

/**
 * Swaps between weapon slot 0 and slot 1 (120ms swap animation).
 * Cancels attack recovery/follow_through, NEVER attack windup or strike.
 */
export function trySwapWeaponSlot(player: PlayerSimState): boolean {
  if (player.attackPhase === 'windup' || player.attackPhase === 'strike') {
    return false;
  }
  if (player.dashTimer > 0) return false;

  if (player.attackPhase === 'recovery' || player.attackPhase === 'follow_through') {
    player.attackPhase = 'none';
    player.hasKnockbackFinisher = false;
  }

  player.activeSlotIndex = player.activeSlotIndex === 0 ? 1 : 0;
  player.weaponId = getActiveWeaponId(player);
  player.comboStep = 0;
  player.comboChainWindow = 0;
  player.chargeTimer = 0;
  player.swapTimer = SWAP_ANIM_DURATION_SEC;
  player.state = 'swap';
  return true;
}

/**
 * Picks up a weapon into one of the 2 max slots, or opens the compare card if both slots are full.
 * Bare hands ('bare_hands') is the permanent base state and can never occupy a slot or be dropped.
 */
export function tryPickupWeapon(
  world: SimulationWorld,
  pickupId: string,
  weaponId: string
): { equipped: boolean; openedCompare: boolean } {
  if (weaponId === 'bare_hands' || !WEAPONS[weaponId]) {
    return { equipped: false, openedCompare: false };
  }
  const p = world.player;
  const slots = p.weaponSlots;

  // Empty active slot -> fill active slot
  if (slots[p.activeSlotIndex] === null) {
    slots[p.activeSlotIndex] = weaponId;
    p.weaponId = getActiveWeaponId(p);
    p.comboStep = 0;
    p.swapTimer = SWAP_ANIM_DURATION_SEC;
    world.weaponPickups = world.weaponPickups.filter((pk) => pk.id !== pickupId);
    return { equipped: true, openedCompare: false };
  }

  // Other slot empty -> fill other slot and switch to it
  const otherIdx: 0 | 1 = p.activeSlotIndex === 0 ? 1 : 0;
  if (slots[otherIdx] === null) {
    slots[otherIdx] = weaponId;
    p.activeSlotIndex = otherIdx;
    p.weaponId = getActiveWeaponId(p);
    p.comboStep = 0;
    p.swapTimer = SWAP_ANIM_DURATION_SEC;
    world.weaponPickups = world.weaponPickups.filter((pk) => pk.id !== pickupId);
    return { equipped: true, openedCompare: false };
  }

  // Both slots full -> open compare modal
  p.pendingWeaponPickup = { pickupId, weaponId };
  return { equipped: false, openedCompare: true };
}

export function resolveWeaponCompare(
  world: SimulationWorld,
  replaceActiveSlot: boolean
): boolean {
  const p = world.player;
  const pending = p.pendingWeaponPickup;
  if (!pending) return false;
  p.pendingWeaponPickup = null;

  if (!replaceActiveSlot) {
    return false;
  }

  const oldWeaponId = p.weaponSlots[p.activeSlotIndex];
  p.weaponSlots[p.activeSlotIndex] = pending.weaponId;
  p.weaponId = getActiveWeaponId(p);
  p.comboStep = 0;
  p.swapTimer = SWAP_ANIM_DURATION_SEC;

  // Put displaced weapon onto the pedestal so nothing vanishes
  const rack = world.weaponPickups.find((pk) => pk.id === pending.pickupId);
  if (rack && oldWeaponId && oldWeaponId !== 'bare_hands') {
    rack.weaponId = oldWeaponId;
  } else if (rack) {
    world.weaponPickups = world.weaponPickups.filter((pk) => pk.id !== pending.pickupId);
  }
  return true;
}

function getEffectiveStepDurations(
  player: PlayerSimState,
  stepData: ComboStepData,
  tuners: CombatFeelTuners
): { windupSec: number; strikeSec: number; followSec: number; recoverySec: number } {
  const wTuner = getWeaponTuner(tuners, player.weaponId);
  const spellflowBonus = player.spellflowTimer > 0 ? 1.15 : 1.0;
  const rate = Math.max(0.35, wTuner.fireRateMult * spellflowBonus);
  return {
    windupSec: stepData.windupMs / 1000 / rate,
    strikeSec: stepData.strikeMs / 1000,
    followSec: stepData.followThroughMs / 1000 / rate,
    recoverySec: stepData.recoveryMs / 1000 / rate,
  };
}

function beginComboStep(
  player: PlayerSimState,
  stepIdx: number,
  aimAngle: number,
  stepData: ComboStepData,
  tuners: CombatFeelTuners
): SwingTriggerEvent {
  const weapon = WEAPONS[player.weaponId] ?? WEAPONS.bare_hands;
  const durs = getEffectiveStepDurations(player, stepData, tuners);
  player.comboStep = stepIdx;
  player.attackPhase = 'windup';
  player.state = 'windup';
  player.phaseDuration = durs.windupSec;
  player.phaseTimer = durs.windupSec;
  player.comboChainWindow = 0;
  player.attackBufferTimer = 0;
  player.facingAngle = aimAngle;
  player.hasKnockbackFinisher = stepIdx === weapon.comboSteps.length - 1;
  player.totalAttacks++;
  player.currentAttackInstanceId = player.totalAttacks;
  player.lastSwingHitTargets.clear();

  return {
    weaponId: weapon.id,
    archetype: weapon.archetype,
    stepIndex: stepIdx,
    stepName: stepData.name,
    isFinisher: player.hasKnockbackFinisher,
    knockback: stepData.knockback,
    range: stepData.range,
    arcDegrees: stepData.arcDegrees,
    aoeRadius: stepData.aoeRadius,
    angle: player.facingAngle,
    x: player.x,
    z: player.z,
  };
}

function resolveRoomBoundsAndStatic(
  entity: { x: number; z: number; radius: number },
  room: RoomTemplate,
  destructibles?: readonly DestructibleSimState[]
): void {
  const margin = entity.radius + 0.35;
  const maxX = room.halfWidth - margin;
  const maxZ = room.halfDepth - margin;
  entity.x = clamp(entity.x, -maxX, maxX);
  entity.z = clamp(entity.z, -maxZ, maxZ);

  for (let i = 0; i < room.obstacles.length; i++) {
    const obs = room.obstacles[i];
    if (obs.destructible && destructibles) {
      const ds = destructibles.find((d) => d.id === obs.id);
      if (ds && ds.broken) continue;
    }
    const dx = entity.x - obs.x;
    const dz = entity.z - obs.z;
    const minDist = entity.radius + obs.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = (minDist - dist) / dist;
        entity.x += dx * push;
        entity.z += dz * push;
      } else {
        entity.z += minDist;
      }
    }
  }

  entity.x = clamp(entity.x, -maxX, maxX);
  entity.z = clamp(entity.z, -maxZ, maxZ);
}

function applyHitToDestructible(
  world: SimulationWorld,
  dest: DestructibleSimState,
  damage: number,
  rng: () => number,
  result: SimStepResult
): void {
  if (dest.broken) return;
  dest.hp = Math.max(0, dest.hp - damage);
  dest.hitFlashTimer = 0.12;
  const broken = dest.hp <= 0;
  if (broken) {
    dest.broken = true;
    const roll = rng();
    const kind: PickupKind = roll < 0.55 ? 'coin' : roll < 0.85 ? 'energy_orb' : 'heal_orb';
    world.pickups.push({
      id: `drop_${world.nextPickupId++}`,
      kind,
      x: dest.x,
      z: dest.z,
      vx: (rng() - 0.5) * 3.0,
      vz: (rng() - 0.5) * 3.0,
      ageSec: 0,
      magnetized: false,
    });
  }
  result.destructibleHits.push({
    id: dest.id,
    x: dest.x,
    z: dest.z,
    damage,
    broken,
  });
}

function resolveDummySeparation(player: PlayerSimState, dummies: DummySimState[]): void {
  for (let i = 0; i < dummies.length; i++) {
    const d = dummies[i];
    if (d.aiState === 'ko') continue;

    if (player.dashIFrameRemaining <= 0) {
      const dx = player.x - d.x;
      const dz = player.z - d.z;
      const minDist = player.radius + d.radius * 0.9;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = (minDist - dist) / dist;
        player.x += dx * push * 0.65;
        player.z += dz * push * 0.65;
      }
    }

    for (let j = i + 1; j < dummies.length; j++) {
      const o = dummies[j];
      if (o.aiState === 'ko') continue;
      const dx = o.x - d.x;
      const dz = o.z - d.z;
      const minDist = d.radius + o.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = ((minDist - dist) / dist) * 0.5;
        d.x -= dx * push;
        d.z -= dz * push;
        o.x += dx * push;
        o.z += dz * push;
      }
    }
  }
}

function recordWeaponDpsSample(
  world: SimulationWorld,
  weaponId: string,
  amount: number
): void {
  world.totalDamageDealt += amount;
  world.lastHitDamage = amount;
  world.dpsSamples.push({ timeSec: world.simTimeSec, amount });

  let bucket = world.weaponDps[weaponId];
  if (!bucket) {
    bucket = { weaponId, totalDamage: 0, samples: [], dps: 0 };
    world.weaponDps[weaponId] = bucket;
  }
  bucket.totalDamage += amount;
  bucket.samples.push({ timeSec: world.simTimeSec, amount });
}

function applyHitToDummy(params: {
  world: SimulationWorld;
  dummy: DummySimState;
  weaponId: string;
  stepIndex: number;
  stepName: string;
  baseDamage: number;
  damageMultiplier: number;
  baseKnockback: number;
  hitstopTierOverride?: HitstopTier;
  hitstopMsOverride?: number;
  isFinisherOverride?: boolean;
  critChance: number;
  isCounter: boolean;
  dirX: number;
  dirZ: number;
  tuners: CombatFeelTuners;
  rng: () => number;
  result: SimStepResult;
}): void {
  const {
    world,
    dummy: d,
    weaponId,
    stepIndex,
    stepName,
    baseDamage,
    damageMultiplier,
    baseKnockback,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
    critChance,
    isCounter,
    dirX,
    dirZ,
    tuners,
    rng,
    result,
  } = params;

  const player = world.player;
  const isBramFinisher =
    player.characterId === 'cobalt_warden' && (isFinisherOverride ?? stepIndex >= 2);
  const effectiveKb = isBramFinisher ? baseKnockback * 1.2 : baseKnockback;

  const isCrit = rng() < critChance;
  const feel = computeHitFeel({
    stepIndex,
    baseDamage,
    damageMultiplier,
    baseKnockback: effectiveKb,
    targetWeightClass: d.weightClass,
    isCrit,
    isCounter,
    tuners,
    weaponId,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
  });

  d.hp = Math.max(0, d.hp - feel.damage);
  d.hitFlashTimer = 0.065;
  d.squashPulse = stepIndex >= 2 || isFinisherOverride ? 1.0 : 0.65;

  // Clamp knockback impulse speed so dummies never tunnel through walls
  const clampedImpulse = clamp(feel.knockback, 0, 18.0);
  d.vx = clamp(d.vx + dirX * clampedImpulse, -20, 20);
  d.vz = clamp(d.vz + dirZ * clampedImpulse, -20, 20);

  const hsSec = feel.hitstopMs / 1000;
  player.hitstopTimer = applyHitstop(player.hitstopTimer, hsSec);
  d.hitstopTimer = applyHitstop(d.hitstopTimer, hsSec);

  const killed = d.hp <= 0;
  if (killed) {
    d.aiState = 'ko';
    d.aiTimer = DUMMY_KO_RESPAWN_SEC;
  }

  if (isCounter) {
    player.counterBuffTimer = 0;
  }

  // Lyra passive: Spellflow refunds energy on hit
  if (player.characterId === 'astral_weaver' && player.spellflowTimer > 0) {
    player.energy = Math.min(player.maxEnergy, player.energy + 4);
  }

  recordWeaponDpsSample(world, weaponId, feel.damage);

  const entryId = world.nextHitId++;
  pushHitLog(world.hitLog, {
    id: entryId,
    timeSec: Number(world.simTimeSec.toFixed(2)),
    weaponId,
    targetName: d.name,
    weightClass: d.weightClass,
    stepName,
    damage: feel.damage,
    isCrit,
    isCounter,
    hitstopMs: feel.hitstopMs,
    knockback: feel.knockback,
    distanceTravelled: 0,
    shakeTrauma: Number(feel.shakeTrauma.toFixed(2)),
  });

  // Register per-target knockback tracker (settles at velocity ~0 or 0.6s, including AoE targets)
  registerKnockbackTracker(world.knockbackTrackers, entryId, 'dummy', d.id, d.x, d.z);

  result.hitsDealt.push({
    weaponId,
    targetId: d.id,
    targetName: d.name,
    weightClass: d.weightClass,
    stepIndex,
    stepName,
    x: d.x,
    z: d.z,
    damage: feel.damage,
    isCrit,
    isCounter,
    hitstopMs: feel.hitstopMs,
    knockback: feel.knockback,
    shakeTrauma: feel.shakeTrauma,
    fovPunchDeg: feel.fovPunchDeg,
    dirX,
    dirZ,
    killed,
  });
}

export const MAX_BOSS_DAMAGE_MULT = 2.0;

/**
 * Resolves all damage multipliers on bosses in explicit order and caps the combined multiplier at 2.0x.
 */
export function resolveBossDamageMultipliers(params: {
  baseDamage: number;
  comboStepMult: number;
  weaponTunerMult: number;
  isCrit: boolean;
  isCounter: boolean;
  isBreak: boolean;
}): {
  rawDamage: number;
  rawMultiplier: number;
  cappedMultiplier: number;
  finalDamage: number;
  flags: string;
} {
  const { baseDamage, comboStepMult, weaponTunerMult, isCrit, isCounter, isBreak } = params;
  const critMult = isCrit ? 1.5 : 1.0;
  const counterMult = isCounter ? 1.4 : 1.0;
  const breakMult = isBreak ? 1.5 : 1.0;

  const rawMultiplier = Number(
    (comboStepMult * weaponTunerMult * critMult * counterMult * breakMult).toFixed(2)
  );
  const cappedMultiplier = Math.min(MAX_BOSS_DAMAGE_MULT, rawMultiplier);
  const finalDamage = Math.max(1, Math.round(baseDamage * cappedMultiplier));

  const parts: string[] = [];
  if (isCrit) parts.push('Crit');
  if (isCounter) parts.push('Counter');
  if (isBreak) parts.push('Break');
  return {
    rawDamage: baseDamage,
    rawMultiplier,
    cappedMultiplier,
    finalDamage,
    flags: parts.length > 0 ? parts.join('+') : 'Normal',
  };
}

function applyHitToBoss(params: {
  world: SimulationWorld;
  boss: BossSimState;
  attackInstanceId?: number;
  weaponId: string;
  stepIndex: number;
  stepName: string;
  baseDamage: number;
  damageMultiplier: number;
  baseKnockback: number;
  hitstopTierOverride?: HitstopTier;
  hitstopMsOverride?: number;
  isFinisherOverride?: boolean;
  critChance: number;
  isCounter: boolean;
  dirX: number;
  dirZ: number;
  tuners: CombatFeelTuners;
  rng: () => number;
  result: SimStepResult;
}): void {
  const {
    world,
    boss,
    attackInstanceId,
    weaponId,
    stepIndex,
    stepName,
    baseDamage,
    damageMultiplier,
    baseKnockback,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
    critChance,
    isCounter,
    dirX,
    dirZ,
    tuners,
    rng,
    result,
  } = params;

  if (boss.invulnerable || boss.state === 'dying' || boss.state === 'dead') return;
  if (attackInstanceId !== undefined) {
    if (boss.hitAttackInstanceIds.has(attackInstanceId)) return;
    boss.hitAttackInstanceIds.add(attackInstanceId);
  }

  const def = BOSSES[boss.defId] ?? BOSSES.bramble_warden;
  const isCrit = rng() < critChance;
  const wTuner = getWeaponTuner(tuners, weaponId);
  const resolved = resolveBossDamageMultipliers({
    baseDamage,
    comboStepMult: damageMultiplier,
    weaponTunerMult: wTuner.damageMult,
    isCrit,
    isCounter,
    isBreak: boss.state === 'break',
  });
  const feel = computeHitFeel({
    stepIndex,
    baseDamage,
    damageMultiplier,
    baseKnockback,
    targetWeightClass: 'heavy',
    isCrit,
    isCounter,
    tuners,
    weaponId,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
  });

  const livingOrbiters = boss.orbiters.filter((o) => o.hp > 0);
  const orbiterDrMult = livingOrbiters.length > 0 ? 0.4 : 1.0;
  const finalDmg = Math.max(1, Math.round(resolved.finalDamage * orbiterDrMult));
  if (livingOrbiters.length > 0) {
    // Player attacks in range also chip the nearest living orbiter so melee can break the shield
    const nearest = livingOrbiters.reduce((best, cur) =>
      Math.hypot(cur.x - world.player.x, cur.z - world.player.z) <
      Math.hypot(best.x - world.player.x, best.z - world.player.z)
        ? cur
        : best
    );
    nearest.hp = Math.max(0, nearest.hp - Math.max(18, Math.round(resolved.finalDamage * 0.8)));
  }
  boss.hp = Math.max(0, boss.hp - finalDmg);
  boss.totalDamageTaken += finalDmg;
  boss.damageBySource[stepName] = (boss.damageBySource[stepName] ?? 0) + finalDmg;
  boss.bossHitLog.unshift({
    id: boss.nextBossHitId++,
    timeSec: Number(boss.fightTimeSec.toFixed(2)),
    stepName,
    rawDamage: resolved.rawDamage,
    rawMult: resolved.rawMultiplier,
    cappedMult: resolved.cappedMultiplier,
    finalDamage: finalDmg,
    flags: resolved.flags,
  });
  if (boss.bossHitLog.length > 10) boss.bossHitLog.length = 10;

  boss.hitFlashTimer = 0.14;
  boss.hitstopTimer = applyHitstop(boss.hitstopTimer, (feel.hitstopMs / 1000) * 0.7);
  world.player.hitstopTimer = applyHitstop(world.player.hitstopTimer, feel.hitstopMs / 1000);
  if (isCounter) world.player.counterBuffTimer = 0;

  // Posture buildup from hits (heavier hits build more)
  if (boss.state !== 'break') {
    const postureGain =
      (hitstopTierOverride === 'heavy' || isFinisherOverride ? 14 : 6) + (isCounter ? 8 : 0);
    boss.posture = Math.min(boss.maxPosture, boss.posture + postureGain);
    boss.postureDrainDelayTimer = 2.6;
  }

  world.lastHitDamage = finalDmg;
  world.totalDamageDealt += finalDmg;
  world.dpsSamples.push({ timeSec: world.simTimeSec, amount: finalDmg });
  if (!world.weaponDps[weaponId]) {
    world.weaponDps[weaponId] = { weaponId, totalDamage: 0, samples: [], dps: 0 };
  }
  const wb = world.weaponDps[weaponId];
  wb.totalDamage += finalDmg;
  wb.samples.push({ timeSec: world.simTimeSec, amount: finalDmg });

  pushHitLog(world.hitLog, {
    id: world.nextHitId++,
    timeSec: Number(world.simTimeSec.toFixed(2)),
    weaponId,
    targetName: boss.name,
    weightClass: 'heavy',
    stepName,
    damage: finalDmg,
    isCrit,
    isCounter,
    hitstopMs: feel.hitstopMs,
    knockback: feel.knockback,
    distanceTravelled: 0,
    shakeTrauma: feel.shakeTrauma,
  });

  const killed = boss.hp === 0;
  result.hitsDealt.push({
    weaponId,
    targetId: boss.id,
    targetName: boss.name,
    weightClass: 'heavy',
    stepIndex,
    stepName,
    x: boss.x,
    z: boss.z,
    damage: finalDmg,
    isCrit,
    isCounter,
    hitstopMs: feel.hitstopMs,
    knockback: feel.knockback,
    shakeTrauma: feel.shakeTrauma,
    fovPunchDeg: feel.fovPunchDeg,
    dirX,
    dirZ,
    killed,
  });

  if (killed) {
    killBossDebug(world);
    result.bossDeathStarted = true;
    return;
  }

  // Check phase transitions (66% -> Phase 2, 33% -> Phase 3)
  if (boss.phase === 1 && boss.hp <= boss.maxHp * def.phases[1].hpThresholdPct) {
    forceBossPhase(world, 2);
    result.bossPhaseChanged = 2;
    return;
  }
  if (boss.phase === 2 && boss.hp <= boss.maxHp * def.phases[2].hpThresholdPct) {
    forceBossPhase(world, 3);
    result.bossPhaseChanged = 3;
    return;
  }

  // Check posture break
  if (boss.state !== 'break' && boss.posture >= boss.maxPosture) {
    triggerBossBreak(world);
    result.bossBreakTriggered = true;
  }
}

export function applyDamageToPlayer(
  world: SimulationWorld,
  rawDmg: number,
  room: RoomTemplate,
  result: SimStepResult
): void {
  const player = world.player;
  const dmg = Math.max(1, Math.round(rawDmg));
  player.timeSinceLastDamageSec = 0;
  player.armorRegenAccumSec = 0;
  player.armorRegenActive = false;
  world.runDamageTaken += dmg;

  const prevArmor = player.armor;
  let rem = dmg;
  if (player.armor > 0) {
    const absorbed = Math.min(player.armor, rem);
    player.armor -= absorbed;
    rem -= absorbed;
    if (prevArmor > 0 && player.armor === 0) {
      player.armorBreakFlashTimer = 0.28;
      result.armorBroke = true;
    }
  }
  if (rem > 0) {
    player.hp = Math.max(0, player.hp - rem);
    if (player.hp === 0) {
      if (room.isCombatRoom || room.isBossArena || world.boss) {
        result.playerDied = true;
      } else {
        player.hp = player.maxHp;
        player.armor = player.maxArmor;
      }
    }
  }
}

function applyHitToEnemy(params: {
  world: SimulationWorld;
  enemy: EnemySimState;
  hitOriginX: number;
  hitOriginZ: number;
  weaponId: string;
  stepIndex: number;
  stepName: string;
  baseDamage: number;
  damageMultiplier: number;
  baseKnockback: number;
  hitstopTierOverride?: HitstopTier;
  hitstopMsOverride?: number;
  isFinisherOverride?: boolean;
  critChance: number;
  isCounter: boolean;
  dirX: number;
  dirZ: number;
  tuners: CombatFeelTuners;
  rng: () => number;
  result: SimStepResult;
}): void {
  const {
    world,
    enemy: e,
    hitOriginX,
    hitOriginZ,
    weaponId,
    stepIndex,
    stepName,
    baseDamage,
    damageMultiplier,
    baseKnockback,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
    critChance,
    isCounter,
    dirX,
    dirZ,
    tuners,
    rng,
    result,
  } = params;

  const player = world.player;

  // Shielded enemy blocks frontal hits unless shield-broken, flanked, or parried/countered
  const def = ENEMIES[e.archetypeId];
  const shieldBlocked =
    e.shieldBrokenTimer <= 0 && isHitBlockedByEnemyShield(e, hitOriginX, hitOriginZ, isCounter);
  if (shieldBlocked) {
    const isHeavyHit =
      hitstopTierOverride === 'heavy' || isFinisherOverride || baseDamage >= 22;
    const postureGain = isHeavyHit ? 22 : 8;
    e.guardPosture += postureGain;
    e.shieldFlashTimer = 0.14;
    if (e.guardPosture >= e.maxGuardPosture) {
      e.guardPosture = 0;
      e.shieldBrokenTimer = 1.5;
      world.attackTokens.delete(e.id);
      e.aiState = 'stagger';
      e.aiTimer = 1.5;
    }
    result.shieldBlockedHits.push({ enemyId: e.id, x: e.x, z: e.z });
  }

  const isBramFinisher =
    player.characterId === 'cobalt_warden' && (isFinisherOverride ?? stepIndex >= 2);
  const rawKb = isBramFinisher ? baseKnockback * 1.2 : baseKnockback;
  const effectiveKb = shieldBlocked
    ? rawKb * (1 - (def?.shieldKnockbackReduction ?? 0.5))
    : rawKb;

  const isCrit = rng() < critChance;
  const feel = computeHitFeel({
    stepIndex,
    baseDamage,
    damageMultiplier: shieldBlocked
      ? damageMultiplier * (1 - (def?.shieldBlockDamageReduction ?? 0.6))
      : damageMultiplier,
    baseKnockback: effectiveKb,
    targetWeightClass: e.weightClass,
    isCrit,
    isCounter,
    tuners,
    weaponId,
    hitstopTierOverride,
    hitstopMsOverride,
    isFinisherOverride,
  });

  let effectiveDamage = feel.damage;
  if (def.postBlinkVulnerableMult && e.aiState === 'recover') {
    effectiveDamage = Math.round(effectiveDamage * def.postBlinkVulnerableMult);
  }
  if (def.armorDamageReduction && e.shieldBrokenTimer <= 0 && e.aiState !== 'stagger') {
    e.guardPosture += effectiveDamage * 0.85;
    effectiveDamage = Math.max(1, Math.round(effectiveDamage * (1 - def.armorDamageReduction)));
    if (e.maxGuardPosture > 0 && e.guardPosture >= e.maxGuardPosture) {
      e.guardPosture = 0;
      e.shieldBrokenTimer = 2.5;
      world.attackTokens.delete(e.id);
      e.aiState = 'stagger';
      e.aiTimer = 2.0;
    }
  }

  e.hp = Math.max(0, e.hp - effectiveDamage);
  e.hitFlashTimer = 0.07;
  e.squashPulse = stepIndex >= 2 || isFinisherOverride ? 1.0 : 0.65;

  const clampedImpulse = clamp(feel.knockback, 0, 18.0);
  e.vx = clamp(e.vx + dirX * clampedImpulse, -20, 20);
  e.vz = clamp(e.vz + dirZ * clampedImpulse, -20, 20);

  const hsSec = feel.hitstopMs / 1000;
  player.hitstopTimer = applyHitstop(player.hitstopTimer, hsSec);
  e.hitstopTimer = applyHitstop(e.hitstopTimer, hsSec);

  const killed = e.hp <= 0;
  if (killed) {
    e.aiState = 'dead';
    e.aiTimer = 0.42;
    world.attackTokens.delete(e.id);
    world.runKills++;
    if (def.despawnSummonsOnDeath) {
      for (const other of world.enemies) {
        if (other.id !== e.id && other.ownerSummonerId === e.id && other.aiState !== 'dead') {
          other.hp = 0;
          other.aiState = 'dead';
          other.aiTimer = 0.25;
          world.attackTokens.delete(other.id);
        }
      }
      world.pendingSpawns = world.pendingSpawns.filter((sp) => sp.ownerSummonerId !== e.id);
    }
  } else if (e.aiState === 'windup' && (stepIndex >= 2 || isCounter)) {
    // Heavy finishers & counter hits interrupt enemy windups
    world.attackTokens.delete(e.id);
    e.aiState = 'stagger';
    e.aiTimer = 0.5;
  }

  if (isCounter) {
    player.counterBuffTimer = 0;
  }
  if (player.characterId === 'astral_weaver' && player.spellflowTimer > 0) {
    player.energy = Math.min(player.maxEnergy, player.energy + 4);
  }

  recordWeaponDpsSample(world, weaponId, feel.damage);

  const entryId = world.nextHitId++;
  pushHitLog(world.hitLog, {
    id: entryId,
    timeSec: Number(world.simTimeSec.toFixed(2)),
    weaponId,
    targetName: e.name,
    weightClass: e.weightClass,
    stepName,
    damage: feel.damage,
    isCrit,
    isCounter,
    hitstopMs: feel.hitstopMs,
    knockback: feel.knockback,
    distanceTravelled: 0,
    shakeTrauma: Number(feel.shakeTrauma.toFixed(2)),
  });

  registerKnockbackTracker(world.knockbackTrackers, entryId, 'enemy', e.id, e.x, e.z);

  result.hitsDealt.push({
    weaponId,
    targetId: e.id,
    targetName: e.name,
    weightClass: e.weightClass,
    stepIndex,
    stepName,
    x: e.x,
    z: e.z,
    damage: feel.damage,
    isCrit,
    isCounter,
    hitstopMs: feel.hitstopMs,
    knockback: feel.knockback,
    shakeTrauma: feel.shakeTrauma,
    fovPunchDeg: feel.fovPunchDeg,
    dirX,
    dirZ,
    killed,
  });
}

function spawnProjectileFromActor(
  world: SimulationWorld,
  params: {
    team: 'player' | 'enemy';
    ownerEnemyId?: string;
    originX: number;
    originZ: number;
    weaponId: string;
    stepIndex: number;
    stepName: string;
    angle: number;
    speed: number;
    radius: number;
    lifetimeSec: number;
    baseDamage: number;
    damageMultiplier: number;
    knockback: number;
    hitstopTier: HitstopTier;
    critChance: number;
    isCounter: boolean;
    color: string;
    trailColor: string;
  },
  result: SimStepResult
): void {
  const spawnX = params.originX + Math.cos(params.angle) * 0.65;
  const spawnZ = params.originZ + Math.sin(params.angle) * 0.65;
  const proj: ProjectileSimState = {
    id: world.nextProjectileId++,
    attackInstanceId: world.nextAttackInstanceId++,
    active: true,
    team: params.team,
    ownerEnemyId: params.ownerEnemyId,
    sourceWeaponId: params.weaponId,
    stepIndex: params.stepIndex,
    stepName: params.stepName,
    x: spawnX,
    z: spawnZ,
    prevX: spawnX,
    prevZ: spawnZ,
    vx: Math.cos(params.angle) * params.speed,
    vz: Math.sin(params.angle) * params.speed,
    radius: params.radius,
    lifeRemaining: params.lifetimeSec,
    baseDamage: params.baseDamage,
    damageMultiplier: params.damageMultiplier,
    knockback: params.knockback,
    hitstopTier: params.hitstopTier,
    critChance: params.critChance,
    isCounter: params.isCounter,
    color: params.color,
    trailColor: params.trailColor,
  };
  world.projectiles.push(proj);
  result.projectileSpawned = {
    id: proj.id,
    x: spawnX,
    z: spawnZ,
    angle: params.angle,
    color: params.color,
  };
}

function spawnProjectileFromPlayer(
  world: SimulationWorld,
  weaponId: string,
  stepIndex: number,
  stepName: string,
  angle: number,
  speed: number,
  radius: number,
  lifetimeSec: number,
  baseDamage: number,
  damageMultiplier: number,
  knockback: number,
  hitstopTier: HitstopTier,
  critChance: number,
  isCounter: boolean,
  color: string,
  trailColor: string,
  result: SimStepResult
): void {
  spawnProjectileFromActor(
    world,
    {
      team: 'player',
      originX: world.player.x,
      originZ: world.player.z,
      weaponId,
      stepIndex,
      stepName,
      angle,
      speed,
      radius,
      lifetimeSec,
      baseDamage,
      damageMultiplier,
      knockback,
      hitstopTier,
      critChance,
      isCounter,
      color,
      trailColor,
    },
    result
  );
}

export function stepWorldSimulation(
  world: SimulationWorld,
  input: SimInputFrame,
  room: RoomTemplate,
  dt: number,
  tuners: CombatFeelTuners = DEFAULT_COMBAT_TUNERS,
  rng: () => number = Math.random
): SimStepResult {
  world.simTimeSec += dt;
  const player = world.player;
  const charDef = CHARACTERS[player.characterId] ?? CHARACTERS[DEFAULT_CHARACTER_ID];
  player.weaponId = getActiveWeaponId(player);
  const weapon = WEAPONS[player.weaponId] ?? WEAPONS.bare_hands;
  const steps = weapon.comboSteps;

  const result: SimStepResult = {
    swingStarted: null,
    strikeHitWindowOpened: null,
    dashStarted: null,
    afterimageSpawned: null,
    steppedFoot: false,
    hitsDealt: [],
    defenseEvent: null,
    telegraphStarted: null,
    dummyRespawned: null,
    weaponSwapped: null,
    weaponPickedUp: null,
    skillTriggered: null,
    projectileSpawned: null,
    enemySpawned: [],
    spawnPoofStarted: [],
    shieldBlockedHits: [],
    explosionsDetonated: [],
    pickupsCollected: [],
    waveStarted: null,
    roomCleared: false,
    gateStateChanged: null,
    hazardHits: [],
    destructibleHits: [],
    bossPhaseChanged: null,
    bossBreakTriggered: false,
    bossDeathStarted: false,
    bossDefeated: false,
    armorBroke: false,
    playerDied: false,
  };

  if (world.encounter.clearBannerTimer > 0) {
    world.encounter.clearBannerTimer = Math.max(0, world.encounter.clearBannerTimer - dt);
  }

  player.prevX = player.x;
  player.prevZ = player.z;

  // Passive energy regeneration so ranged/magic/skills remain responsive in the arena
  if (player.energy < player.maxEnergy) {
    player.energy = Math.min(player.maxEnergy, player.energy + 10 * dt);
  }

  // Soul Knight-style armor regeneration
  if (player.armorBreakFlashTimer > 0) {
    player.armorBreakFlashTimer = Math.max(0, player.armorBreakFlashTimer - dt);
  }
  player.timeSinceLastDamageSec += dt;
  const isSafeOrClearedRoom =
    (!room.isCombatRoom && !room.isBossArena && !world.boss) ||
    world.encounter.status === 'cleared';
  const isStandingStill = Math.hypot(player.vx, player.vz) < 0.25;
  const useFastSafeRegen = isSafeOrClearedRoom && isStandingStill;
  const regenDelay = useFastSafeRegen
    ? tuners.safeRoomArmorRegenDelaySec
    : tuners.armorRegenDelaySec;
  const regenInterval = useFastSafeRegen
    ? tuners.armorRegenIntervalSec / Math.max(0.5, tuners.safeRoomArmorRegenMult)
    : tuners.armorRegenIntervalSec;

  if (player.timeSinceLastDamageSec >= regenDelay && player.armor < player.maxArmor) {
    player.armorRegenActive = true;
    player.armorRegenAccumSec += dt;
    if (player.armorRegenAccumSec >= regenInterval) {
      player.armorRegenAccumSec -= regenInterval;
      player.armor = Math.min(player.maxArmor, player.armor + 1);
    }
  } else {
    player.armorRegenActive = false;
    player.armorRegenAccumSec = 0;
  }

  // Handle Weapon Pickup (R)
  if (input.interactJustPressed && !player.pendingWeaponPickup && player.dashTimer <= 0) {
    let bestPickup: RoomWeaponPickupState | null = null;
    let bestDist = 2.0;
    for (const pk of world.weaponPickups) {
      const d = Math.hypot(pk.x - player.x, pk.z - player.z);
      if (d <= bestDist) {
        bestDist = d;
        bestPickup = pk;
      }
    }
    if (bestPickup) {
      const pickRes = tryPickupWeapon(world, bestPickup.id, bestPickup.weaponId);
      if (pickRes.equipped || pickRes.openedCompare) {
        result.weaponPickedUp = {
          weaponId: bestPickup.weaponId,
          openedCompare: pickRes.openedCompare,
        };
      }
    }
  }

  // Handle Tab weapon swap (120ms animation, cancels recovery, not windup/strike)
  if (input.swapJustPressed) {
    if (trySwapWeaponSlot(player)) {
      result.weaponSwapped = {
        activeWeaponId: player.weaponId,
        activeSlotIndex: player.activeSlotIndex,
      };
    }
  }

  if (player.swapTimer > 0) {
    player.swapTimer = Math.max(0, player.swapTimer - dt);
  }
  if (player.skillQCooldown > 0) {
    player.skillQCooldown = Math.max(0, player.skillQCooldown - dt);
  }
  if (player.skillECooldown > 0) {
    player.skillECooldown = Math.max(0, player.skillECooldown - dt);
  }
  if (player.spellflowTimer > 0) {
    player.spellflowTimer = Math.max(0, player.spellflowTimer - dt);
  }
  if (player.skillAnimTimer > 0) {
    player.skillAnimTimer = Math.max(0, player.skillAnimTimer - dt);
    if (player.skillAnimTimer === 0) player.skillAnimKind = 'none';
  }

  // Input buffering
  if (input.attackJustPressed) {
    player.attackBufferTimer = INPUT_BUFFER_SEC;
  } else if (player.attackBufferTimer > 0 && player.hitstopTimer <= 0) {
    player.attackBufferTimer = Math.max(0, player.attackBufferTimer - dt);
  }

  // Dash 60ms input buffer capturing press-moment movement state
  if (input.dashJustPressed) {
    player.dashBufferTimer = DASH_INPUT_BUFFER_SEC;
    player.dashBufferedMoveX = input.moveX;
    player.dashBufferedMoveZ = input.moveZ;
    player.dashBufferedAimAngle = input.aimAngle;
  } else if (player.dashBufferTimer > 0 && player.hitstopTimer <= 0) {
    player.dashBufferTimer = Math.max(0, player.dashBufferTimer - dt);
  }

  // Guard / Parry input (cancels recovery/follow-through immediately)
  if (input.guardJustPressed && player.dashTimer <= 0) {
    if (player.attackPhase === 'recovery' || player.attackPhase === 'follow_through') {
      player.attackPhase = 'none';
      player.hasKnockbackFinisher = false;
    }
    player.parryWindowTimer = tuners.parryWindowMs / 1000;
  } else if (player.parryWindowTimer > 0 && player.hitstopTimer <= 0) {
    player.parryWindowTimer = Math.max(0, player.parryWindowTimer - dt);
  }
  player.guardHeld = input.guardHeld && player.dashTimer <= 0 && player.attackPhase === 'none';

  // --- PLAYER HITSTOP FREEZE ---
  const playerFrozen = player.hitstopTimer > 0 || world.boss?.state === 'intro';
  if (playerFrozen) {
    player.hitstopTimer = Math.max(0, player.hitstopTimer - dt);
  } else {
    if (player.iFrameTimer > 0) player.iFrameTimer = Math.max(0, player.iFrameTimer - dt);
    if (player.counterBuffTimer > 0) {
      player.counterBuffTimer = Math.max(0, player.counterBuffTimer - dt);
    }
    if (player.dashCooldownTimer > 0) {
      player.dashCooldownTimer = Math.max(0, player.dashCooldownTimer - dt);
    }

    if (player.dashIFrameRemaining > 0) {
      player.dashIFrameRemaining = Math.max(0, player.dashIFrameRemaining - dt);
      player.dashIFrameElapsed += dt;
    }

    let moveX = input.moveX;
    let moveZ = input.moveZ;
    const moveMag = Math.hypot(moveX, moveZ);
    if (moveMag > 1e-4) {
      moveX /= Math.max(1, moveMag);
      moveZ /= Math.max(1, moveMag);
    } else {
      moveX = 0;
      moveZ = 0;
    }

    // --- Q / E ACTIVE SKILLS ---
    if (
      input.skillQJustPressed &&
      player.skillQCooldown <= 0 &&
      player.dashTimer <= 0 &&
      player.energy >= charDef.skillQ.energyCost
    ) {
      player.energy -= charDef.skillQ.energyCost;
      player.skillQCooldown = charDef.skillQ.cooldownSec;
      player.attackPhase = 'none';
      player.skillAnimTimer = 0.28;
      player.skillAnimKind = 'q';
      player.facingAngle = input.aimAngle;

      if (charDef.skillQ.id === 'aegis_slam') {
        const slamRadius = 3.45;
        player.vx += Math.cos(input.aimAngle) * 5.0;
        player.vz += Math.sin(input.aimAngle) * 5.0;
        for (const d of world.dummies) {
          if (d.aiState === 'ko') continue;
          const dx = d.x - player.x;
          const dz = d.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= slamRadius + d.radius) {
            const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
            const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
            applyHitToDummy({
              world,
              dummy: d,
              weaponId: player.weaponId,
              stepIndex: 2,
              stepName: charDef.skillQ.name,
              baseDamage: 28,
              damageMultiplier: 1.0,
              baseKnockback: 9.2,
              hitstopTierOverride: 'heavy',
              isFinisherOverride: true,
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
        for (const e of world.enemies) {
          if (e.aiState === 'dead') continue;
          const dx = e.x - player.x;
          const dz = e.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= slamRadius + e.radius) {
            const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
            const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
            applyHitToEnemy({
              world,
              enemy: e,
              hitOriginX: player.x,
              hitOriginZ: player.z,
              weaponId: player.weaponId,
              stepIndex: 2,
              stepName: charDef.skillQ.name,
              baseDamage: 28,
              damageMultiplier: 1.0,
              baseKnockback: 9.2,
              hitstopTierOverride: 'heavy',
              isFinisherOverride: true,
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
        if (world.boss && world.boss.state !== 'dead') {
          const b = world.boss;
          const dx = b.x - player.x;
          const dz = b.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= slamRadius + b.radius) {
            const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
            const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
            applyHitToBoss({
              world,
              boss: b,
              weaponId: player.weaponId,
              stepIndex: 2,
              stepName: charDef.skillQ.name,
              baseDamage: 28,
              damageMultiplier: 1.0,
              baseKnockback: 9.2,
              hitstopTierOverride: 'heavy',
              isFinisherOverride: true,
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
        result.skillTriggered = {
          characterId: charDef.id,
          slot: 'Q',
          skillId: charDef.skillQ.id,
          x: player.x,
          z: player.z,
          angle: input.aimAngle,
          radius: slamRadius,
        };
      } else if (charDef.skillQ.id === 'arcane_volley') {
        player.spellflowTimer = 3.0;
        const offsets = [-0.26, 0, 0.26];
        for (const off of offsets) {
          spawnProjectileFromPlayer(
            world,
            player.weaponId,
            1,
            charDef.skillQ.name,
            input.aimAngle + off,
            19,
            0.3,
            1.1,
            16,
            1.0,
            3.6,
            'medium',
            charDef.stats.critChance,
            false,
            '#4CE8FF',
            '#A6FBFF',
            result
          );
        }
        result.skillTriggered = {
          characterId: charDef.id,
          slot: 'Q',
          skillId: charDef.skillQ.id,
          x: player.x,
          z: player.z,
          angle: input.aimAngle,
        };
      }
    } else if (
      input.skillEJustPressed &&
      player.skillECooldown <= 0 &&
      player.dashTimer <= 0 &&
      player.energy >= charDef.skillE.energyCost
    ) {
      player.energy -= charDef.skillE.energyCost;
      player.skillECooldown = charDef.skillE.cooldownSec;
      player.attackPhase = 'none';
      player.skillAnimTimer = 0.26;
      player.skillAnimKind = 'e';

      if (charDef.skillE.id === 'ward_brace') {
        player.armor = Math.min(player.maxArmor, player.armor + 1);
        player.counterBuffTimer = 4.0;
        player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.2);
        result.skillTriggered = {
          characterId: charDef.id,
          slot: 'E',
          skillId: charDef.skillE.id,
          x: player.x,
          z: player.z,
          angle: player.facingAngle,
          radius: 2.2,
        };
      } else if (charDef.skillE.id === 'frost_nova') {
        player.spellflowTimer = 3.0;
        const novaRadius = 4.2;
        for (const d of world.dummies) {
          if (d.aiState === 'ko') continue;
          const dx = d.x - player.x;
          const dz = d.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= novaRadius + d.radius) {
            const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
            const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
            d.aiState = 'stagger';
            d.aiTimer = 1.4;
            applyHitToDummy({
              world,
              dummy: d,
              weaponId: player.weaponId,
              stepIndex: 1,
              stepName: charDef.skillE.name,
              baseDamage: 22,
              damageMultiplier: 1.0,
              baseKnockback: 6.4,
              hitstopTierOverride: 'medium',
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
        for (const e of world.enemies) {
          if (e.aiState === 'dead') continue;
          const dx = e.x - player.x;
          const dz = e.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= novaRadius + e.radius) {
            const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
            const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
            world.attackTokens.delete(e.id);
            e.aiState = 'stagger';
            e.aiTimer = 1.4;
            applyHitToEnemy({
              world,
              enemy: e,
              hitOriginX: player.x,
              hitOriginZ: player.z,
              weaponId: player.weaponId,
              stepIndex: 1,
              stepName: charDef.skillE.name,
              baseDamage: 22,
              damageMultiplier: 1.0,
              baseKnockback: 6.4,
              hitstopTierOverride: 'medium',
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
        if (world.boss && world.boss.state !== 'dead') {
          const b = world.boss;
          const dx = b.x - player.x;
          const dz = b.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= novaRadius + b.radius) {
            const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
            const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
            applyHitToBoss({
              world,
              boss: b,
              weaponId: player.weaponId,
              stepIndex: 1,
              stepName: charDef.skillE.name,
              baseDamage: 22,
              damageMultiplier: 1.0,
              baseKnockback: 6.4,
              hitstopTierOverride: 'medium',
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
        result.skillTriggered = {
          characterId: charDef.id,
          slot: 'E',
          skillId: charDef.skillE.id,
          x: player.x,
          z: player.z,
          angle: player.facingAngle,
          radius: novaRadius,
        };
      }
    }

    // --- DASH & BACKSTEP EXECUTION (Space) ---
    const canDash =
      player.dashTimer <= 0 &&
      player.dashCooldownTimer <= 0 &&
      (player.attackPhase === 'none' ||
        player.attackPhase === 'recovery' ||
        player.attackPhase === 'follow_through');

    if (canDash && player.dashBufferTimer > 0) {
      player.dashBufferTimer = 0;
      player.attackPhase = 'none';
      player.chargeTimer = 0;

      const plan = computeDashPlan({
        playerX: player.x,
        playerZ: player.z,
        playerRadius: player.radius,
        moveX: player.dashBufferedMoveX,
        moveZ: player.dashBufferedMoveZ,
        aimAngle: player.dashBufferedAimAngle,
        baseDistance: charDef.dash.distance,
        baseDurationSec: charDef.dash.durationSec,
        baseRecoverySec: charDef.dash.recoverySec,
        backstepOverride: charDef.dash.backstep,
        room,
      });

      player.dashDirMode = plan.mode;
      player.dashDirX = plan.dirX;
      player.dashDirZ = plan.dirZ;
      player.dashTimer = plan.durationSec;
      player.dashSpeed = plan.durationSec > 0 ? plan.distance / plan.durationSec : 0;
      player.dashCooldownTimer = plan.recoverySec;
      player.dashIFrameRemaining = tuners.dashIFrameMs / 1000;
      player.dashIFrameElapsed = 0;
      player.afterimageSpawnAccum = 0.032;
      player.dashBashHitTargets.clear();

      player.backstepRayStartX = plan.rayStartX;
      player.backstepRayStartZ = plan.rayStartZ;
      player.backstepRayEndX = plan.rayEndX;
      player.backstepRayEndZ = plan.rayEndZ;
      player.backstepRayBlocked = plan.rayBlocked;

      if (plan.mode === 'MOVE') {
        player.facingAngle = Math.atan2(plan.dirZ, plan.dirX);
      } else {
        player.facingAngle = player.dashBufferedAimAngle;
      }
      player.state = 'dash';

      if (charDef.dash.mechanic === 'phase_step') {
        player.spellflowTimer = 3.0;
      }

      // Shield-bash backstep special: guarded shove back to close foes in front
      if (
        charDef.dash.mechanic === 'shield_bash' &&
        plan.mode === 'BACKSTEP' &&
        charDef.dash.backstep.specialBehavior === 'guarded_shove_back'
      ) {
        for (const d of world.dummies) {
          if (d.aiState === 'ko') continue;
          const dx = d.x - player.x;
          const dz = d.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= 1.85 + d.radius) {
            player.dashBashHitTargets.add(d.id);
            const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
            const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
            applyHitToDummy({
              world,
              dummy: d,
              weaponId: player.weaponId,
              stepIndex: 0,
              stepName: 'Shield Shove',
              baseDamage: 7,
              damageMultiplier: 1.0,
              baseKnockback: 4.4,
              hitstopTierOverride: 'light',
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
        for (const e of world.enemies) {
          if (e.aiState === 'dead') continue;
          const dx = e.x - player.x;
          const dz = e.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= 1.85 + e.radius) {
            player.dashBashHitTargets.add(e.id);
            const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
            const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
            applyHitToEnemy({
              world,
              enemy: e,
              hitOriginX: player.x,
              hitOriginZ: player.z,
              weaponId: player.weaponId,
              stepIndex: 0,
              stepName: 'Shield Shove',
              baseDamage: 7,
              damageMultiplier: 1.0,
              baseKnockback: 4.4,
              hitstopTierOverride: 'light',
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
        if (
          world.boss &&
          world.boss.state !== 'dead' &&
          !player.dashBashHitTargets.has(world.boss.id)
        ) {
          const b = world.boss;
          const dx = b.x - player.x;
          const dz = b.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= 1.85 + b.radius) {
            player.dashBashHitTargets.add(b.id);
            const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
            const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
            applyHitToBoss({
              world,
              boss: b,
              weaponId: player.weaponId,
              stepIndex: 0,
              stepName: 'Shield Shove',
              baseDamage: 7,
              damageMultiplier: 1.0,
              baseKnockback: 4.4,
              hitstopTierOverride: 'light',
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
      }

      result.dashStarted = {
        x: player.x,
        z: player.z,
        angle: player.facingAngle,
        mechanic: charDef.dash.mechanic,
        mode: plan.mode,
      };
    }

    if (player.dashTimer > 0) {
      player.dashTimer = Math.max(0, player.dashTimer - dt);
      player.vx = player.dashDirX * player.dashSpeed;
      player.vz = player.dashDirZ * player.dashSpeed;
      player.state = 'dash';

      const trailRate = charDef.dash.mechanic === 'phase_step' ? 0.022 : 0.035;
      player.afterimageSpawnAccum += dt;
      if (player.afterimageSpawnAccum >= trailRate) {
        player.afterimageSpawnAccum = 0;
        result.afterimageSpawned = {
          x: player.x,
          z: player.z,
          facingAngle: player.facingAngle,
          colorHex: charDef.dash.mechanic === 'phase_step' ? 0x62f2ff : 0x4fb3ff,
        };
      }

      // Bram Shield Bash forward collision bash
      if (charDef.dash.mechanic === 'shield_bash' && player.dashDirMode === 'MOVE') {
        for (const d of world.dummies) {
          if (d.aiState === 'ko' || player.dashBashHitTargets.has(d.id)) continue;
          const dx = d.x - player.x;
          const dz = d.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= player.radius + d.radius + 0.55) {
            player.dashBashHitTargets.add(d.id);
            const dirX = dist > 0.001 ? dx / dist : player.dashDirX;
            const dirZ = dist > 0.001 ? dz / dist : player.dashDirZ;
            d.aiState = 'stagger';
            d.aiTimer = 0.55;
            applyHitToDummy({
              world,
              dummy: d,
              weaponId: player.weaponId,
              stepIndex: 1,
              stepName: 'Shield Bash',
              baseDamage: 10,
              damageMultiplier: 1.0,
              baseKnockback: 6.2,
              hitstopTierOverride: 'medium',
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
        for (const e of world.enemies) {
          if (e.aiState === 'dead' || player.dashBashHitTargets.has(e.id)) continue;
          const dx = e.x - player.x;
          const dz = e.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= player.radius + e.radius + 0.55) {
            player.dashBashHitTargets.add(e.id);
            const dirX = dist > 0.001 ? dx / dist : player.dashDirX;
            const dirZ = dist > 0.001 ? dz / dist : player.dashDirZ;
            world.attackTokens.delete(e.id);
            e.aiState = 'stagger';
            e.aiTimer = 0.55;
            applyHitToEnemy({
              world,
              enemy: e,
              hitOriginX: player.x,
              hitOriginZ: player.z,
              weaponId: player.weaponId,
              stepIndex: 1,
              stepName: 'Shield Bash',
              baseDamage: 10,
              damageMultiplier: 1.0,
              baseKnockback: 6.2,
              hitstopTierOverride: 'medium',
              critChance: charDef.stats.critChance,
              isCounter: false,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
          }
        }
      }
    } else {
      if (player.comboChainWindow > 0 && player.attackPhase === 'none') {
        player.comboChainWindow = Math.max(0, player.comboChainWindow - dt);
        if (player.comboChainWindow === 0) {
          player.comboStep = 0;
        }
      }

      // Optional pistol charge while holding attack before release, or immediate fire on tap
      const isChargeWeapon = Boolean(weapon.projectile?.chargeMaxMs);
      if (isChargeWeapon && input.attackHeld && player.attackPhase === 'none' && !player.guardHeld) {
        player.chargeTimer = Math.min(
          (weapon.projectile!.chargeMaxMs ?? 300) / 1000,
          player.chargeTimer + dt
        );
      }

      const canStartAttack =
        !player.guardHeld &&
        player.swapTimer <= 0 &&
        (player.attackPhase === 'none' || player.attackPhase === 'recovery');

      if (
        canStartAttack &&
        (player.attackBufferTimer > 0 || (input.attackHeld && player.attackPhase === 'none'))
      ) {
        if (player.energy >= weapon.energyCost) {
          if (weapon.energyCost > 0) {
            player.energy -= weapon.energyCost;
          }
          const nextStep =
            player.attackPhase === 'recovery' || player.comboChainWindow > 0
              ? (player.comboStep + 1) % steps.length
              : 0;
          result.swingStarted = beginComboStep(
            player,
            nextStep,
            input.aimAngle,
            steps[nextStep],
            tuners
          );
        } else {
          player.attackBufferTimer = 0;
        }
      }

      if (player.attackPhase !== 'none') {
        const curStep = steps[player.comboStep] ?? steps[0];
        const durs = getEffectiveStepDurations(player, curStep, tuners);
        player.phaseTimer -= dt;

        if (player.phaseTimer <= 0) {
          if (player.attackPhase === 'windup') {
            player.attackPhase = 'strike';
            player.state = 'strike';
            player.phaseDuration = durs.strikeSec;
            player.phaseTimer = durs.strikeSec;
            player.vx = Math.cos(player.facingAngle) * curStep.lungeSpeed;
            player.vz = Math.sin(player.facingAngle) * curStep.lungeSpeed;

            // Projectile weapons spawn projectile on strike opening!
            if (weapon.projectile) {
              const pSpec = weapon.projectile;
              const chargeFrac = pSpec.chargeMaxMs
                ? clamp(player.chargeTimer / (pSpec.chargeMaxMs / 1000), 0, 1)
                : 0;
              const chargeMult =
                chargeFrac >= 0.9 ? pSpec.chargeDamageMult ?? 1.45 : 1.0;
              const isCharged = chargeMult > 1.01;
              player.chargeTimer = 0;

              spawnProjectileFromPlayer(
                world,
                weapon.id,
                player.comboStep,
                isCharged ? `${curStep.name} (Charged)` : curStep.name,
                player.facingAngle,
                pSpec.speed,
                pSpec.radius,
                pSpec.lifetimeSec,
                weapon.baseDamage,
                curStep.damageMultiplier * chargeMult,
                curStep.knockback * (isCharged ? 1.35 : 1.0),
                isCharged ? 'medium' : curStep.hitstopTier ?? weapon.hitstopTier,
                charDef.stats.critChance + weapon.critBonus,
                player.counterBuffTimer > 0,
                pSpec.color,
                pSpec.trailColor,
                result
              );
              if (player.counterBuffTimer > 0) player.counterBuffTimer = 0;
            }

            result.strikeHitWindowOpened = {
              weaponId: weapon.id,
              archetype: weapon.archetype,
              stepIndex: player.comboStep,
              stepName: curStep.name,
              isFinisher: player.hasKnockbackFinisher,
              knockback: curStep.knockback,
              range: curStep.range,
              arcDegrees: curStep.arcDegrees,
              aoeRadius: curStep.aoeRadius,
              angle: player.facingAngle,
              x: player.x,
              z: player.z,
            };
          } else if (player.attackPhase === 'strike') {
            player.attackPhase = 'follow_through';
            player.state = 'follow_through';
            player.phaseDuration = durs.followSec;
            player.phaseTimer = durs.followSec;
          } else if (player.attackPhase === 'follow_through') {
            player.attackPhase = 'recovery';
            player.state = 'recovery';
            player.phaseDuration = durs.recoverySec;
            player.phaseTimer = durs.recoverySec;
            if (player.attackBufferTimer > 0 && player.energy >= weapon.energyCost) {
              if (weapon.energyCost > 0) player.energy -= weapon.energyCost;
              const nextStep = (player.comboStep + 1) % steps.length;
              result.swingStarted = beginComboStep(
                player,
                nextStep,
                input.aimAngle,
                steps[nextStep],
                tuners
              );
            }
          } else if (player.attackPhase === 'recovery') {
            player.attackPhase = 'none';
            player.comboChainWindow = COMBO_CHAIN_WINDOW_SEC;
            player.hasKnockbackFinisher = false;
          }
        }
      }

      if (player.attackPhase === 'none') {
        const guardMoveMult = player.guardHeld ? 0.48 : 1.0;
        const bogSlowMult = player.inBogSlow ? 0.55 : 1.0;
        const targetVx = moveX * charDef.stats.moveSpeed * guardMoveMult * bogSlowMult;
        const targetVz = moveZ * charDef.stats.moveSpeed * guardMoveMult * bogSlowMult;
        const accel = moveMag > 0 ? 18 : 22;
        player.vx = damp(player.vx, targetVx, accel, dt);
        player.vz = damp(player.vz, targetVz, accel, dt);
        player.facingAngle = dampAngle(player.facingAngle, input.aimAngle, 20, dt);
        if (player.swapTimer > 0) {
          player.state = 'swap';
        } else if (player.guardHeld) {
          player.state = 'guard';
        } else {
          player.state = Math.hypot(player.vx, player.vz) > 0.35 ? 'move' : 'idle';
        }
      } else {
        const dampRate = player.attackPhase === 'strike' ? 6 : 16;
        const recoveryMoveScale = player.attackPhase === 'recovery' ? 0.35 : 0;
        player.vx = damp(
          player.vx,
          moveX * charDef.stats.moveSpeed * recoveryMoveScale,
          dampRate,
          dt
        );
        player.vz = damp(
          player.vz,
          moveZ * charDef.stats.moveSpeed * recoveryMoveScale,
          dampRate,
          dt
        );
      }
    }

    player.x += player.vx * dt;
    player.z += player.vz * dt;
    resolveRoomBoundsAndStatic(player, room, world.destructibles);

    const stepDist = Math.hypot(player.x - player.prevX, player.z - player.prevZ);
    const prevFootBucket = Math.floor(player.walkDistance / 1.55);
    player.walkDistance += stepDist;
    const newFootBucket = Math.floor(player.walkDistance / 1.55);
    result.steppedFoot =
      stepDist > 0.01 &&
      newFootBucket > prevFootBucket &&
      player.attackPhase === 'none' &&
      player.dashTimer <= 0;
  }

  // --- PLAYER ACTIVE MELEE / AOE STRIKE HIT DETECTION ---
  if (!playerFrozen && player.attackPhase === 'strike' && !weapon.projectile) {
    const curStep = steps[player.comboStep] ?? steps[0];
    const halfArcRad = ((curStep.arcDegrees * Math.PI) / 180) * 0.5;
    const isCounter = player.counterBuffTimer > 0;
    const critChance =
      charDef.stats.critChance + weapon.critBonus + (player.hasKnockbackFinisher ? 0.1 : 0);

    const aoeCenterX = player.x + Math.cos(player.facingAngle) * 1.15;
    const aoeCenterZ = player.z + Math.sin(player.facingAngle) * 1.15;

    for (let i = 0; i < world.dummies.length; i++) {
      const d = world.dummies[i];
      if (d.aiState === 'ko' || player.lastSwingHitTargets.has(d.id)) continue;

      let hitValid = false;
      let dx = d.x - player.x;
      let dz = d.z - player.z;
      let dist = Math.hypot(dx, dz);

      if (curStep.aoeRadius) {
        const adx = d.x - aoeCenterX;
        const adz = d.z - aoeCenterZ;
        const adist = Math.hypot(adx, adz);
        if (adist <= curStep.aoeRadius + d.radius) {
          hitValid = true;
          dx = adx;
          dz = adz;
          dist = adist;
        }
      } else {
        if (dist <= curStep.range + d.radius) {
          const angleToTarget = Math.atan2(dz, dx);
          const angleDiff = Math.abs(wrapAngle(angleToTarget - player.facingAngle));
          if (dist <= player.radius + d.radius + 0.35 || angleDiff <= halfArcRad) {
            hitValid = true;
          }
        }
      }

      if (!hitValid) continue;
      player.lastSwingHitTargets.add(d.id);

      const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
      const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);

      applyHitToDummy({
        world,
        dummy: d,
        weaponId: weapon.id,
        stepIndex: player.comboStep,
        stepName: curStep.name,
        baseDamage: weapon.baseDamage,
        damageMultiplier: curStep.damageMultiplier,
        baseKnockback: curStep.knockback,
        hitstopTierOverride: curStep.hitstopTier ?? weapon.hitstopTier,
        hitstopMsOverride: curStep.hitstopMs,
        isFinisherOverride: player.hasKnockbackFinisher,
        critChance,
        isCounter,
        dirX,
        dirZ,
        tuners,
        rng,
        result,
      });
    }
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (e.aiState === 'dead' || player.lastSwingHitTargets.has(e.id)) continue;

      let hitValid = false;
      let dx = e.x - player.x;
      let dz = e.z - player.z;
      let dist = Math.hypot(dx, dz);
      let originX = player.x;
      let originZ = player.z;

      if (curStep.aoeRadius) {
        const adx = e.x - aoeCenterX;
        const adz = e.z - aoeCenterZ;
        const adist = Math.hypot(adx, adz);
        if (adist <= curStep.aoeRadius + e.radius) {
          hitValid = true;
          dx = adx;
          dz = adz;
          dist = adist;
          originX = player.x;
          originZ = player.z;
        }
      } else if (dist <= curStep.range + e.radius) {
        const angleToTarget = Math.atan2(dz, dx);
        const angleDiff = Math.abs(wrapAngle(angleToTarget - player.facingAngle));
        if (dist <= player.radius + e.radius + 0.35 || angleDiff <= halfArcRad) {
          hitValid = true;
        }
      }

      if (!hitValid) continue;
      player.lastSwingHitTargets.add(e.id);

      const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
      const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);

      applyHitToEnemy({
        world,
        enemy: e,
        hitOriginX: originX,
        hitOriginZ: originZ,
        weaponId: weapon.id,
        stepIndex: player.comboStep,
        stepName: curStep.name,
        baseDamage: weapon.baseDamage,
        damageMultiplier: curStep.damageMultiplier,
        baseKnockback: curStep.knockback,
        hitstopTierOverride: curStep.hitstopTier ?? weapon.hitstopTier,
        hitstopMsOverride: curStep.hitstopMs,
        isFinisherOverride: player.hasKnockbackFinisher,
        critChance,
        isCounter,
        dirX,
        dirZ,
        tuners,
        rng,
        result,
      });
    }

    for (let i = 0; i < world.destructibles.length; i++) {
      const ds = world.destructibles[i];
      if (ds.broken || player.lastSwingHitTargets.has(ds.id)) continue;
      const dx = ds.x - player.x;
      const dz = ds.z - player.z;
      const dist = Math.hypot(dx, dz);
      const hitRange = (curStep.aoeRadius ?? curStep.range) + ds.radius;
      if (dist <= hitRange) {
        const angleToTarget = Math.atan2(dz, dx);
        const angleDiff = Math.abs(wrapAngle(angleToTarget - player.facingAngle));
        if (curStep.aoeRadius || dist <= player.radius + ds.radius + 0.5 || angleDiff <= halfArcRad) {
          player.lastSwingHitTargets.add(ds.id);
          const dmg = Math.max(1, Math.round(weapon.baseDamage * curStep.damageMultiplier));
          applyHitToDestructible(world, ds, dmg, rng, result);
        }
      }
    }

    if (world.boss && world.boss.state !== 'dead' && !player.lastSwingHitTargets.has(world.boss.id)) {
      const b = world.boss;
      let hitValid = false;
      let dx = b.x - player.x;
      let dz = b.z - player.z;
      let dist = Math.hypot(dx, dz);
      if (curStep.aoeRadius) {
        const adx = b.x - aoeCenterX;
        const adz = b.z - aoeCenterZ;
        const adist = Math.hypot(adx, adz);
        if (adist <= curStep.aoeRadius + b.radius) {
          hitValid = true;
          dx = adx;
          dz = adz;
          dist = adist;
        }
      } else if (dist <= curStep.range + b.radius) {
        const angleToTarget = Math.atan2(dz, dx);
        const angleDiff = Math.abs(wrapAngle(angleToTarget - player.facingAngle));
        if (dist <= player.radius + b.radius + 0.45 || angleDiff <= halfArcRad) {
          hitValid = true;
        }
      }
      if (hitValid) {
        player.lastSwingHitTargets.add(b.id);
        const dirX = dist > 0.001 ? dx / dist : Math.cos(player.facingAngle);
        const dirZ = dist > 0.001 ? dz / dist : Math.sin(player.facingAngle);
        applyHitToBoss({
          world,
          boss: b,
          attackInstanceId: player.currentAttackInstanceId,
          weaponId: weapon.id,
          stepIndex: player.comboStep,
          stepName: curStep.name,
          baseDamage: weapon.baseDamage,
          damageMultiplier: curStep.damageMultiplier,
          baseKnockback: curStep.knockback,
          hitstopTierOverride: curStep.hitstopTier ?? weapon.hitstopTier,
          hitstopMsOverride: curStep.hitstopMs,
          isFinisherOverride: player.hasKnockbackFinisher,
          critChance,
          isCounter,
          dirX,
          dirZ,
          tuners,
          rng,
          result,
        });
      }
    }
  }

  // --- PROJECTILES SIMULATION (PLAYER & ENEMY WITH PARRY REFLECTION) ---
  for (let i = world.projectiles.length - 1; i >= 0; i--) {
    const proj = world.projectiles[i];
    if (!proj.active) {
      world.projectiles.splice(i, 1);
      continue;
    }
    proj.prevX = proj.x;
    proj.prevZ = proj.z;
    proj.x += proj.vx * dt;
    proj.z += proj.vz * dt;
    proj.lifeRemaining -= dt;

    let hitSomething = false;

    if (proj.team === 'player') {
      for (const d of world.dummies) {
        if (d.aiState === 'ko') continue;
        const dx = d.x - proj.x;
        const dz = d.z - proj.z;
        const minDist = proj.radius + d.radius;
        if (dx * dx + dz * dz <= minDist * minDist) {
          const mag = Math.hypot(proj.vx, proj.vz);
          const dirX = mag > 0.001 ? proj.vx / mag : 1;
          const dirZ = mag > 0.001 ? proj.vz / mag : 0;
          applyHitToDummy({
            world,
            dummy: d,
            weaponId: proj.sourceWeaponId,
            stepIndex: proj.stepIndex,
            stepName: proj.stepName,
            baseDamage: proj.baseDamage,
            damageMultiplier: proj.damageMultiplier,
            baseKnockback: proj.knockback,
            hitstopTierOverride: proj.hitstopTier,
            critChance: proj.critChance,
            isCounter: proj.isCounter,
            dirX,
            dirZ,
            tuners,
            rng,
            result,
          });
          hitSomething = true;
          break;
        }
      }

      if (!hitSomething) {
        for (const e of world.enemies) {
          if (e.aiState === 'dead') continue;
          const dx = e.x - proj.x;
          const dz = e.z - proj.z;
          const minDist = proj.radius + e.radius;
          if (dx * dx + dz * dz <= minDist * minDist) {
            const mag = Math.hypot(proj.vx, proj.vz);
            const dirX = mag > 0.001 ? proj.vx / mag : 1;
            const dirZ = mag > 0.001 ? proj.vz / mag : 0;
            applyHitToEnemy({
              world,
              enemy: e,
              hitOriginX: proj.prevX,
              hitOriginZ: proj.prevZ,
              weaponId: proj.sourceWeaponId,
              stepIndex: proj.stepIndex,
              stepName: proj.stepName,
              baseDamage: proj.baseDamage,
              damageMultiplier: proj.damageMultiplier,
              baseKnockback: proj.knockback,
              hitstopTierOverride: proj.hitstopTier,
              critChance: proj.critChance,
              isCounter: proj.isCounter,
              dirX,
              dirZ,
              tuners,
              rng,
              result,
            });
            hitSomething = true;
            break;
          }
        }
      }

      if (!hitSomething && world.boss && world.boss.state !== 'dead') {
        const b = world.boss;
        const dx = b.x - proj.x;
        const dz = b.z - proj.z;
        const minDist = proj.radius + b.radius;
        if (dx * dx + dz * dz <= minDist * minDist) {
          const mag = Math.hypot(proj.vx, proj.vz);
          const dirX = mag > 0.001 ? proj.vx / mag : 1;
          const dirZ = mag > 0.001 ? proj.vz / mag : 0;
          applyHitToBoss({
            world,
            boss: b,
            attackInstanceId: proj.attackInstanceId,
            weaponId: proj.sourceWeaponId,
            stepIndex: proj.stepIndex,
            stepName: proj.stepName,
            baseDamage: proj.baseDamage,
            damageMultiplier: proj.damageMultiplier,
            baseKnockback: proj.knockback,
            hitstopTierOverride: proj.hitstopTier,
            critChance: proj.critChance,
            isCounter: proj.isCounter,
            dirX,
            dirZ,
            tuners,
            rng,
            result,
          });
          hitSomething = true;
        }
      }

      if (!hitSomething) {
        for (const ds of world.destructibles) {
          if (ds.broken) continue;
          const dx = ds.x - proj.x;
          const dz = ds.z - proj.z;
          const minDist = proj.radius + ds.radius;
          if (dx * dx + dz * dz <= minDist * minDist) {
            const dmg = Math.max(1, Math.round(proj.baseDamage * proj.damageMultiplier));
            applyHitToDestructible(world, ds, dmg, rng, result);
            hitSomething = true;
            break;
          }
        }
      }
    } else {
      // Enemy projectile colliding with player
      const dx = player.x - proj.x;
      const dz = player.z - proj.z;
      const minDist = proj.radius + player.radius;
      if (dx * dx + dz * dz <= minDist * minDist) {
        const outcome = evaluateDefenseOutcome({
          parryWindowRemainingSec: player.parryWindowTimer,
          guardHeld: player.guardHeld,
          dashIFrameRemainingSec: player.dashIFrameRemaining,
          dashIFrameElapsedSec: player.dashIFrameElapsed,
          tuners,
        });
        const mag = Math.hypot(proj.vx, proj.vz);
        const dirX = mag > 0.001 ? proj.vx / mag : 0;
        const dirZ = mag > 0.001 ? proj.vz / mag : 1;
        const sourceEnemy = world.enemies.find((en) => en.id === proj.ownerEnemyId);
        const attackerName = sourceEnemy?.name ?? 'Enemy Bolt';

        if (outcome === 'parry') {
          // Parrying an orbiter wisp shatters one living Bone Regent orbiter!
          if (proj.sourceWeaponId === 'orbiter_wisp' && world.boss) {
            const liveOrb = world.boss.orbiters.find((o) => o.hp > 0);
            if (liveOrb) liveOrb.hp = 0;
          }
          // Reflect enemy projectile back cleanly!
          const parryHsSec = tuners.hitstopParryMs / 1000;
          player.hitstopTimer = applyHitstop(player.hitstopTimer, parryHsSec);
          player.parryWindowTimer = 0;
          player.counterBuffTimer = 3.0;
          player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.3);

          const speed = Math.max(14, mag * 1.65);
          let rx = -dirX;
          let rz = -dirZ;
          if (sourceEnemy && sourceEnemy.aiState !== 'dead') {
            const tx = sourceEnemy.x - proj.x;
            const tz = sourceEnemy.z - proj.z;
            const td = Math.hypot(tx, tz);
            if (td > 0.01) {
              rx = tx / td;
              rz = tz / td;
            }
          }
          proj.team = 'player';
          proj.vx = rx * speed;
          proj.vz = rz * speed;
          proj.sourceWeaponId = player.weaponId;
          proj.stepName = 'Parry Reflect';
          proj.baseDamage = Math.max(26, Math.round(proj.baseDamage * 22));
          proj.damageMultiplier = 1.0;
          proj.knockback = 7.5;
          proj.hitstopTier = 'heavy';
          proj.isCounter = true;
          proj.color = '#4CE8FF';
          proj.trailColor = '#A6FBFF';
          proj.lifeRemaining = 1.4;

          pushDefenseEventLog(world.eventLog, {
            id: world.nextEventId++,
            timeSec: Number(world.simTimeSec.toFixed(2)),
            type: 'PARRY',
            attacker: attackerName,
            result: '0 dmg · Reflected · Counter +60%',
          });

          result.defenseEvent = {
            outcome: 'parry',
            attackerId: proj.ownerEnemyId ?? 'projectile',
            x: player.x,
            z: player.z,
            damageTaken: 0,
            dirX,
            dirZ,
          };
          continue;
        } else if (outcome === 'perfect_dodge') {
          pushDefenseEventLog(world.eventLog, {
            id: world.nextEventId++,
            timeSec: Number(world.simTimeSec.toFixed(2)),
            type: 'PERFECT_DODGE',
            attacker: attackerName,
            result: `0 dmg · Slow-mo ${tuners.perfectDodgeSlowMoScale}x`,
          });
          result.defenseEvent = {
            outcome: 'perfect_dodge',
            attackerId: proj.ownerEnemyId ?? 'projectile',
            x: player.x,
            z: player.z,
            damageTaken: 0,
            dirX,
            dirZ,
          };
          hitSomething = true;
        } else if (outcome === 'dodge') {
          hitSomething = true;
        } else if (player.iFrameTimer <= 0) {
          const rawDmg = Math.max(1, Math.round(proj.baseDamage));
          const dmg =
            outcome === 'guard'
              ? Math.max(1, Math.round(rawDmg * (1 - tuners.guardDamageReduction)))
              : rawDmg;
          applyDamageToPlayer(world, dmg, room, result);
          player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.38);
          player.vx += dirX * (outcome === 'guard' ? 3.5 : 6.0);
          player.vz += dirZ * (outcome === 'guard' ? 3.5 : 6.0);

          if (outcome === 'guard') {
            pushDefenseEventLog(world.eventLog, {
              id: world.nextEventId++,
              timeSec: Number(world.simTimeSec.toFixed(2)),
              type: 'GUARD_BLOCK',
              attacker: attackerName,
              result: `Blocked (${dmg} dmg taken, -50%)`,
            });
          }
          result.defenseEvent = {
            outcome,
            attackerId: proj.ownerEnemyId ?? 'projectile',
            x: player.x,
            z: player.z,
            damageTaken: dmg,
            dirX,
            dirZ,
          };
          hitSomething = true;
        }
      }
    }

    const outOfBounds =
      Math.abs(proj.x) >= room.halfWidth - 0.25 ||
      Math.abs(proj.z) >= room.halfDepth - 0.25;

    let hitObs = false;
    for (const obs of room.obstacles) {
      const dx = proj.x - obs.x;
      const dz = proj.z - obs.z;
      const minDist = proj.radius + obs.radius * 0.85;
      if (dx * dx + dz * dz <= minDist * minDist) {
        hitObs = true;
        break;
      }
    }

    if (hitSomething || outOfBounds || hitObs || proj.lifeRemaining <= 0) {
      proj.active = false;
      world.projectiles.splice(i, 1);
    }
  }

  // --- DUMMIES SIMULATION ---
  for (let i = 0; i < world.dummies.length; i++) {
    const d = world.dummies[i];
    d.prevX = d.x;
    d.prevZ = d.z;

    if (d.hitFlashTimer > 0) d.hitFlashTimer = Math.max(0, d.hitFlashTimer - dt);
    if (d.squashPulse > 0) d.squashPulse = Math.max(0, d.squashPulse - dt * 5.0);

    if (d.hitstopTimer > 0) {
      d.hitstopTimer = Math.max(0, d.hitstopTimer - dt);
      continue;
    }

    if (d.aiState === 'ko') {
      d.aiTimer -= dt;
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      d.vx = damp(d.vx, 0, 10, dt);
      d.vz = damp(d.vz, 0, 10, dt);
      resolveRoomBoundsAndStatic(d, room);

      if (d.aiTimer <= 0) {
        d.hp = d.maxHp;
        d.x = d.homeX;
        d.z = d.homeZ;
        d.prevX = d.homeX;
        d.prevZ = d.homeZ;
        d.vx = 0;
        d.vz = 0;
        d.aiState = 'idle';
        d.aiTimer = d.attacksWithTelegraph ? 1.4 : 0;
        d.squashPulse = 0.85;
        result.dummyRespawned = { id: d.id, x: d.x, z: d.z };
      }
      continue;
    }

    const trackingKnockback = hasActiveKnockbackTracker(world.knockbackTrackers, 'dummy', d.id);
    const springStrength = trackingKnockback
      ? 0.05
      : d.aiState === 'stagger'
      ? 0.5
      : 3.2;
    const toHomeX = d.homeX - d.x;
    const toHomeZ = d.homeZ - d.z;
    d.vx += toHomeX * springStrength * dt;
    d.vz += toHomeZ * springStrength * dt;
    d.vx = damp(d.vx, 0, 9.5, dt);
    d.vz = damp(d.vz, 0, 9.5, dt);

    d.x += d.vx * dt;
    d.z += d.vz * dt;
    resolveRoomBoundsAndStatic(d, room);

    // Sparring Dummy AI State Machine
    if (d.attacksWithTelegraph) {
      const toPlayerX = player.x - d.x;
      const toPlayerZ = player.z - d.z;
      const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);

      if (d.aiState === 'idle') {
        d.facingAngle = dampAngle(d.facingAngle, Math.atan2(toPlayerZ, toPlayerX), 8, dt);
        d.aiTimer -= dt;
        if (d.aiTimer <= 0 && distToPlayer <= d.attackRange + 1.8) {
          d.aiState = 'telegraph';
          d.aiTimer = d.telegraphDuration;
          d.perfectDodgeTriggeredThisSwing = false;
          result.telegraphStarted = {
            id: d.id,
            x: d.x,
            z: d.z,
            range: d.attackRange,
          };
        } else if (d.aiTimer <= 0) {
          d.aiTimer = 0.35;
        }
      } else if (d.aiState === 'telegraph') {
        d.facingAngle = dampAngle(d.facingAngle, Math.atan2(toPlayerZ, toPlayerX), 10, dt);
        d.aiTimer -= dt;
        if (d.aiTimer <= 0) {
          d.aiState = 'attack';
          d.aiTimer = 0.14;

          if (distToPlayer <= d.attackRange + player.radius) {
            const outcome = evaluateDefenseOutcome({
              parryWindowRemainingSec: player.parryWindowTimer,
              guardHeld: player.guardHeld,
              dashIFrameRemainingSec: player.dashIFrameRemaining,
              dashIFrameElapsedSec: player.dashIFrameElapsed,
              tuners,
            });

            const dirX = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 0;
            const dirZ = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 1;

            if (outcome === 'parry') {
              const parryHsSec = tuners.hitstopParryMs / 1000;
              player.hitstopTimer = applyHitstop(player.hitstopTimer, parryHsSec);
              d.hitstopTimer = applyHitstop(d.hitstopTimer, parryHsSec);
              d.aiState = 'stagger';
              d.aiTimer = 1.2;
              d.vx -= dirX * 5.2;
              d.vz -= dirZ * 5.2;
              player.parryWindowTimer = 0;
              player.counterBuffTimer = 3.0;
              player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.35);

              pushDefenseEventLog(world.eventLog, {
                id: world.nextEventId++,
                timeSec: Number(world.simTimeSec.toFixed(2)),
                type: 'PARRY',
                attacker: d.name,
                result: '0 dmg · Stun 1.2s · Counter +60%',
              });

              result.defenseEvent = {
                outcome: 'parry',
                attackerId: d.id,
                x: player.x,
                z: player.z,
                damageTaken: 0,
                dirX,
                dirZ,
              };
            } else if (outcome === 'perfect_dodge') {
              d.perfectDodgeTriggeredThisSwing = true;

              pushDefenseEventLog(world.eventLog, {
                id: world.nextEventId++,
                timeSec: Number(world.simTimeSec.toFixed(2)),
                type: 'PERFECT_DODGE',
                attacker: d.name,
                result: `0 dmg · Slow-mo ${tuners.perfectDodgeSlowMoScale}x`,
              });

              result.defenseEvent = {
                outcome: 'perfect_dodge',
                attackerId: d.id,
                x: player.x,
                z: player.z,
                damageTaken: 0,
                dirX,
                dirZ,
              };
            } else if (outcome === 'dodge') {
              result.defenseEvent = {
                outcome: 'dodge',
                attackerId: d.id,
                x: player.x,
                z: player.z,
                damageTaken: 0,
                dirX,
                dirZ,
              };
            } else if (player.iFrameTimer <= 0) {
              const rawDmg = d.attackDamage;
              const dmg =
                outcome === 'guard'
                  ? Math.max(1, Math.round(rawDmg * (1 - tuners.guardDamageReduction)))
                  : rawDmg;
              applyDamageToPlayer(world, dmg, room, result);
              player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.38);
              player.vx += dirX * (outcome === 'guard' ? 4.0 : 7.5);
              player.vz += dirZ * (outcome === 'guard' ? 4.0 : 7.5);

              if (outcome === 'guard') {
                pushDefenseEventLog(world.eventLog, {
                  id: world.nextEventId++,
                  timeSec: Number(world.simTimeSec.toFixed(2)),
                  type: 'GUARD_BLOCK',
                  attacker: d.name,
                  result: `Blocked (${dmg} dmg taken, -50%)`,
                });
              }

              result.defenseEvent = {
                outcome,
                attackerId: d.id,
                x: player.x,
                z: player.z,
                damageTaken: dmg,
                dirX,
                dirZ,
              };
            }
          }
        }
      } else if (d.aiState === 'attack') {
        d.aiTimer -= dt;
        if (!d.perfectDodgeTriggeredThisSwing && player.dashIFrameRemaining > 0) {
          if (distToPlayer <= d.attackRange + player.radius) {
            const outcome = evaluateDefenseOutcome({
              parryWindowRemainingSec: player.parryWindowTimer,
              guardHeld: player.guardHeld,
              dashIFrameRemainingSec: player.dashIFrameRemaining,
              dashIFrameElapsedSec: player.dashIFrameElapsed,
              tuners,
            });
            if (outcome === 'perfect_dodge') {
              d.perfectDodgeTriggeredThisSwing = true;
              const dirX = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 0;
              const dirZ = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 1;

              pushDefenseEventLog(world.eventLog, {
                id: world.nextEventId++,
                timeSec: Number(world.simTimeSec.toFixed(2)),
                type: 'PERFECT_DODGE',
                attacker: d.name,
                result: `0 dmg · Slow-mo ${tuners.perfectDodgeSlowMoScale}x`,
              });

              result.defenseEvent = {
                outcome: 'perfect_dodge',
                attackerId: d.id,
                x: player.x,
                z: player.z,
                damageTaken: 0,
                dirX,
                dirZ,
              };
            }
          }
        }
        if (d.aiTimer <= 0) {
          d.aiState = 'recover';
          d.aiTimer = Math.max(0.6, d.attackInterval - d.telegraphDuration);
        }
      } else if (d.aiState === 'recover' || d.aiState === 'stagger') {
        d.aiTimer -= dt;
        if (d.aiTimer <= 0) {
          d.aiState = 'idle';
          d.aiTimer = 0.45;
        }
      }
    }
  }

  resolveDummySeparation(player, world.dummies);

  // --- PENDING ENEMY SPAWNS (POOF TELEGRAPHS) ---
  for (let i = world.pendingSpawns.length - 1; i >= 0; i--) {
    const sp = world.pendingSpawns[i];
    sp.delayRemainingSec -= dt;
    if (sp.delayRemainingSec <= 0) {
      world.pendingSpawns.splice(i, 1);
      const enemyId = `enemy_${world.nextEnemyId++}`;
      const enemy = createEnemyFromArchetype(
        enemyId,
        sp.archetypeId,
        sp.x,
        sp.z,
        player.x,
        player.z,
        sp.ownerSummonerId
      );
      if (room.roomType === 'elite') {
        enemy.isElite = true;
        enemy.hp = Math.round(enemy.hp * 1.45);
        enemy.maxHp = enemy.hp;
      }
      world.enemies.push(enemy);
      result.enemySpawned.push({
        id: enemy.id,
        archetypeId: enemy.archetypeId,
        x: enemy.x,
        z: enemy.z,
      });
    }
  }

  // --- DATA-DRIVEN ENEMIES SIMULATION & AI ---
  for (let i = world.enemies.length - 1; i >= 0; i--) {
    const e = world.enemies[i];
    e.prevX = e.x;
    e.prevZ = e.z;

    if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
    if (e.shieldFlashTimer > 0) e.shieldFlashTimer = Math.max(0, e.shieldFlashTimer - dt);
    if (e.shieldBrokenTimer > 0) e.shieldBrokenTimer = Math.max(0, e.shieldBrokenTimer - dt);
    if (e.squashPulse > 0) e.squashPulse = Math.max(0, e.squashPulse - dt * 5.0);

    if (e.hitstopTimer > 0) {
      e.hitstopTimer = Math.max(0, e.hitstopTimer - dt);
      continue;
    }

    if (e.aiState === 'dead') {
      world.attackTokens.delete(e.id);
      e.aiTimer -= dt;
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      e.vx = damp(e.vx, 0, 10, dt);
      e.vz = damp(e.vz, 0, 10, dt);
      resolveObstacleAndRoomBounds(e, room);
      if (e.aiTimer <= 0 && !hasActiveKnockbackTracker(world.knockbackTrackers, 'enemy', e.id)) {
        world.enemies.splice(i, 1);
      }
      continue;
    }

    const def = ENEMIES[e.archetypeId];
    if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

    const toPlayerX = player.x - e.x;
    const toPlayerZ = player.z - e.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
    const angleToPlayer = Math.atan2(toPlayerZ, toPlayerX);

    if (e.aiState === 'stagger') {
      world.attackTokens.delete(e.id);
      e.aiTimer -= dt;
      e.vx = damp(e.vx, 0, 9.5, dt);
      e.vz = damp(e.vz, 0, 9.5, dt);
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      resolveObstacleAndRoomBounds(e, room);
      if (e.aiTimer <= 0) {
        e.aiState = 'approach';
      }
      continue;
    }

    if (e.aiState === 'idle') {
      e.vx = damp(e.vx, 0, 12, dt);
      e.vz = damp(e.vz, 0, 12, dt);
      if (distToPlayer <= def.aggroRange) {
        e.aiState = 'alert';
        e.aiTimer = 0.22;
      }
    } else if (e.aiState === 'alert') {
      e.facingAngle = dampAngle(e.facingAngle, angleToPlayer, 10, dt);
      e.vx = damp(e.vx, 0, 12, dt);
      e.vz = damp(e.vz, 0, 12, dt);
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.aiState = 'approach';
      }
    } else if (e.aiState === 'approach') {
      e.facingAngle = dampAngle(e.facingAngle, angleToPlayer, 9, dt);

      const dirX = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 1;
      const dirZ = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 0;
      const perpX = -dirZ * e.orbitDir;
      const perpZ = dirX * e.orbitDir;

      let wishVx = 0;
      let wishVz = 0;

      if (def.kiteBackRange && distToPlayer < def.kiteBackRange) {
        wishVx = (-dirX * 0.85 + perpX * 0.4) * def.speed;
        wishVz = (-dirZ * 0.85 + perpZ * 0.4) * def.speed;
      } else if (distToPlayer > def.preferredRange) {
        const hasTokenOrReady = e.attackCooldown <= 0;
        const strafeWeight = hasTokenOrReady ? 0.15 : 0.45;
        wishVx = (dirX + perpX * strafeWeight) * def.speed;
        wishVz = (dirZ + perpZ * strafeWeight) * def.speed;
      } else {
        wishVx = perpX * def.speed * 0.65;
        wishVz = perpZ * def.speed * 0.65;
      }

      const wishMag = Math.hypot(wishVx, wishVz);
      if (wishMag > def.speed && wishMag > 0.001) {
        wishVx = (wishVx / wishMag) * def.speed;
        wishVz = (wishVz / wishMag) * def.speed;
      }

      e.vx = damp(e.vx, wishVx, 9.5, dt);
      e.vz = damp(e.vz, wishVz, 9.5, dt);

      const chosen = selectEnemyAttack(e, world.enemies);
      const triggerRange = chosen.kind === 'summon' ? 99 : chosen.range * 0.96;
      if (e.attackCooldown <= 0 && distToPlayer <= triggerRange) {
        const canAcquireToken =
          !chosen.requiresToken || world.attackTokens.size < world.maxAttackTokens;
        if (canAcquireToken) {
          if (chosen.requiresToken) world.attackTokens.add(e.id);
          e.aiState = 'windup';
          e.activeAttackId = chosen.id;
          e.attackApplied = false;
          e.perfectDodgeTriggeredThisAttack = false;
          e.telegraphDuration = Math.max(0.4, chosen.windupMs / 1000);
          e.aiTimer = e.telegraphDuration;
          e.telegraphAngle = angleToPlayer;
          e.telegraphRange = chosen.range;
          e.telegraphWidthOrAngle = chosen.widthOrAngle;
          e.telegraphShape = chosen.telegraphShape;
          e.facingAngle = angleToPlayer;
          result.telegraphStarted = {
            id: e.id,
            x: e.x,
            z: e.z,
            range: chosen.range,
          };
        }
      }
    } else if (e.aiState === 'windup') {
      const atk =
        def.attackList.find((a) => a.id === e.activeAttackId) ?? def.attackList[0];
      e.vx = damp(e.vx, 0, 11, dt);
      e.vz = damp(e.vz, 0, 11, dt);

      // Lock telegraph angle early for line charges/bombs; track gently during early 55% for melee/kiter
      const progress = 1 - Math.max(0, e.aiTimer / Math.max(0.01, e.telegraphDuration));
      if (atk.kind !== 'charge' && atk.kind !== 'explode' && progress < 0.55) {
        e.telegraphAngle = dampAngle(e.telegraphAngle, angleToPlayer, 7, dt);
      }
      e.facingAngle = e.telegraphAngle;

      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.aiState = 'attack';
        e.aiTimer = atk.activeMs / 1000;
        e.attackApplied = false;
      }
    } else if (e.aiState === 'attack') {
      const atk =
        def.attackList.find((a) => a.id === e.activeAttackId) ?? def.attackList[0];
      e.aiTimer -= dt;

      const applyPlayerHitFromEnemy = (
        hitX: number,
        hitZ: number,
        knockbackScale: number
      ): DefenseOutcome | null => {
        const outcome = evaluateDefenseOutcome({
          parryWindowRemainingSec: player.parryWindowTimer,
          guardHeld: player.guardHeld,
          dashIFrameRemainingSec: player.dashIFrameRemaining,
          dashIFrameElapsedSec: player.dashIFrameElapsed,
          tuners,
        });

        const dirX = distToPlayer > 0.001 ? toPlayerX / distToPlayer : Math.cos(e.telegraphAngle);
        const dirZ = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : Math.sin(e.telegraphAngle);

        if (outcome === 'parry') {
          const parryHsSec = tuners.hitstopParryMs / 1000;
          player.hitstopTimer = applyHitstop(player.hitstopTimer, parryHsSec);
          e.hitstopTimer = applyHitstop(e.hitstopTimer, parryHsSec);
          world.attackTokens.delete(e.id);
          e.aiState = 'stagger';
          e.aiTimer = 1.4;
          e.vx -= dirX * 5.8;
          e.vz -= dirZ * 5.8;
          player.parryWindowTimer = 0;
          player.counterBuffTimer = 3.0;
          player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.35);

          pushDefenseEventLog(world.eventLog, {
            id: world.nextEventId++,
            timeSec: Number(world.simTimeSec.toFixed(2)),
            type: 'PARRY',
            attacker: e.name,
            result: '0 dmg · Stun 1.4s · Counter +60%',
          });

          result.defenseEvent = {
            outcome: 'parry',
            attackerId: e.id,
            x: hitX,
            z: hitZ,
            damageTaken: 0,
            dirX,
            dirZ,
          };
          return outcome;
        }

        if (outcome === 'perfect_dodge') {
          if (!e.perfectDodgeTriggeredThisAttack) {
            e.perfectDodgeTriggeredThisAttack = true;
            pushDefenseEventLog(world.eventLog, {
              id: world.nextEventId++,
              timeSec: Number(world.simTimeSec.toFixed(2)),
              type: 'PERFECT_DODGE',
              attacker: e.name,
              result: `0 dmg · Slow-mo ${tuners.perfectDodgeSlowMoScale}x`,
            });
            result.defenseEvent = {
              outcome: 'perfect_dodge',
              attackerId: e.id,
              x: hitX,
              z: hitZ,
              damageTaken: 0,
              dirX,
              dirZ,
            };
          }
          return outcome;
        }

        if (outcome === 'dodge') {
          return outcome;
        }

        if (player.iFrameTimer <= 0) {
          const dmg =
            outcome === 'guard'
              ? Math.max(1, Math.round(atk.damage * (1 - tuners.guardDamageReduction)))
              : atk.damage;
          applyDamageToPlayer(world, dmg, room, result);
          player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.42);
          player.vx += dirX * (outcome === 'guard' ? 4.0 : knockbackScale);
          player.vz += dirZ * (outcome === 'guard' ? 4.0 : knockbackScale);

          if (outcome === 'guard') {
            pushDefenseEventLog(world.eventLog, {
              id: world.nextEventId++,
              timeSec: Number(world.simTimeSec.toFixed(2)),
              type: 'GUARD_BLOCK',
              attacker: e.name,
              result: `Blocked (${dmg} dmg taken, -50%)`,
            });
          }
          result.defenseEvent = {
            outcome,
            attackerId: e.id,
            x: hitX,
            z: hitZ,
            damageTaken: dmg,
            dirX,
            dirZ,
          };
          return outcome;
        }
        return null;
      };

      if (atk.kind === 'charge') {
        const dashSpd = atk.dashSpeed ?? 16;
        e.vx = Math.cos(e.telegraphAngle) * dashSpd;
        e.vz = Math.sin(e.telegraphAngle) * dashSpd;

        if (!e.attackApplied && distToPlayer <= e.radius + player.radius + 0.42) {
          e.attackApplied = true;
          const out = applyPlayerHitFromEnemy(player.x, player.z, atk.knockback);
          if (out === 'parry') continue;
        }

        const hitWall = resolveObstacleAndRoomBounds(e, room);
        if (hitWall) {
          world.attackTokens.delete(e.id);
          e.aiState = 'stagger';
          e.aiTimer = 0.85;
          e.vx = -Math.cos(e.telegraphAngle) * 3.5;
          e.vz = -Math.sin(e.telegraphAngle) * 3.5;
          continue;
        }
      } else if (!e.attackApplied) {
        e.attackApplied = true;

        if (atk.kind === 'melee') {
          if (atk.comboSteps && atk.comboSteps > 1 && e.comboRemaining === undefined) {
            e.comboRemaining = atk.comboSteps - 1;
          }
          if (atk.telegraphShape === 'circle') {
            if (distToPlayer <= atk.range + player.radius) {
              applyPlayerHitFromEnemy(player.x, player.z, atk.knockback);
            }
          } else {
            const halfCone = ((atk.widthOrAngle * Math.PI) / 180) * 0.5;
            const angDiff = Math.abs(wrapAngle(angleToPlayer - e.telegraphAngle));
            const hitDist = atk.range + player.radius;
            if (distToPlayer <= hitDist && angDiff <= halfCone) {
              applyPlayerHitFromEnemy(player.x, player.z, atk.knockback);
            }
          }
        } else if (atk.kind === 'blink') {
          const destX = clamp(
            player.x - Math.cos(e.telegraphAngle) * 1.4,
            -room.halfWidth + 1.4,
            room.halfWidth - 1.4
          );
          const destZ = clamp(
            player.z - Math.sin(e.telegraphAngle) * 1.4,
            -room.halfDepth + 1.4,
            room.halfDepth - 1.4
          );
          e.x = e.blinkTargetX ?? destX;
          e.z = e.blinkTargetZ ?? destZ;
          e.prevX = e.x;
          e.prevZ = e.z;
          e.blinkTargetX = undefined;
          e.blinkTargetZ = undefined;
          if (Math.hypot(player.x - e.x, player.z - e.z) <= atk.widthOrAngle + player.radius) {
            const out = applyPlayerHitFromEnemy(player.x, player.z, atk.knockback);
            if (out === 'parry') continue;
          }
        } else if (atk.kind === 'projectile') {
          spawnProjectileFromActor(
            world,
            {
              team: 'enemy',
              ownerEnemyId: e.id,
              originX: e.x,
              originZ: e.z,
              weaponId: atk.id,
              stepIndex: 0,
              stepName: atk.name,
              angle: e.telegraphAngle,
              speed: atk.projectileSpeed ?? 10,
              radius: atk.projectileRadius ?? 0.32,
              lifetimeSec: atk.range / Math.max(2, atk.projectileSpeed ?? 10),
              baseDamage: atk.damage,
              damageMultiplier: 1.0,
              knockback: atk.knockback,
              hitstopTier: 'light',
              critChance: 0,
              isCounter: false,
              color: '#FF2E7E',
              trailColor: '#FF8AB8',
            },
            result
          );
        } else if (atk.kind === 'explode') {
          result.explosionsDetonated.push({ x: e.x, z: e.z, radius: atk.range });
          if (distToPlayer <= atk.range + player.radius) {
            applyPlayerHitFromEnemy(player.x, player.z, atk.knockback);
          }
          // Blast nearby non-exploding enemies slightly too
          for (const other of world.enemies) {
            if (other.id === e.id || other.aiState === 'dead') continue;
            const odx = other.x - e.x;
            const odz = other.z - e.z;
            const od = Math.hypot(odx, odz);
            if (od <= atk.range + other.radius && od > 0.001) {
              other.vx += (odx / od) * 7.0;
              other.vz += (odz / od) * 7.0;
            }
          }
          if (atk.selfDestruct) {
            world.attackTokens.delete(e.id);
            e.hp = 0;
            e.aiState = 'dead';
            e.aiTimer = 0.35;
            continue;
          }
        } else if (atk.kind === 'summon') {
          const summonId = def.summonArchetypeId ?? 'thorn_sprite';
          const batchCount = def.teleportAfterSummon ? 2 : 1;
          for (let sIdx = 0; sIdx < batchCount; sIdx++) {
            const occupied = [
              ...world.enemies.filter((x) => x.aiState !== 'dead').map((x) => ({ x: x.x, z: x.z })),
              ...world.pendingSpawns.map((s) => ({ x: s.x, z: s.z })),
            ];
            const pos = findSafeSpawnPosition(
              room,
              player.x,
              player.z,
              occupied,
              ENEMIES[summonId].radius,
              SAFE_SPAWN_MIN_PLAYER_DIST,
              rng
            );
            world.pendingSpawns.push({
              id: `spawn_${world.nextEnemyId++}`,
              archetypeId: summonId,
              x: pos.x,
              z: pos.z,
              delayRemainingSec: 0.55,
              maxDelaySec: 0.55,
              ownerSummonerId: e.id,
            });
            result.spawnPoofStarted.push(pos);
          }
          if (def.teleportAfterSummon) {
            const away = findSafeSpawnPosition(
              room,
              player.x,
              player.z,
              [],
              e.radius,
              SAFE_SPAWN_MIN_PLAYER_DIST + 2.0,
              rng
            );
            e.x = away.x;
            e.z = away.z;
            e.prevX = away.x;
            e.prevZ = away.z;
          }
        }
      }

      if (e.aiTimer <= 0 && e.aiState === 'attack') {
        if (e.comboRemaining && e.comboRemaining > 0) {
          e.comboRemaining -= 1;
          e.aiState = 'windup';
          e.aiTimer = 0.4;
          e.telegraphDuration = 0.4;
          e.attackApplied = false;
          e.telegraphAngle = Math.atan2(player.z - e.z, player.x - e.x);
        } else {
          e.comboRemaining = undefined;
          world.attackTokens.delete(e.id);
          e.attackCooldown = atk.recoveryMs / 1000;
          e.aiState = 'recover';
          e.aiTimer = atk.recoveryMs / 1000;
        }
      }
    } else if (e.aiState === 'recover') {
      e.vx = damp(e.vx, 0, 10, dt);
      e.vz = damp(e.vz, 0, 10, dt);
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.aiState = 'approach';
      }
    }

    e.x += e.vx * dt;
    e.z += e.vz * dt;
    resolveObstacleAndRoomBounds(e, room);
  }

  // Soft separation between living enemies & player
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i];
    if (e.aiState === 'dead') continue;
    if (player.dashIFrameRemaining <= 0) {
      const dx = player.x - e.x;
      const dz = player.z - e.z;
      const minDist = player.radius + e.radius * 0.9;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 1e-6) {
        const dist = Math.sqrt(dSq);
        const push = (minDist - dist) / dist;
        player.x += dx * push * 0.5;
        player.z += dz * push * 0.5;
      }
    }
    for (let j = i + 1; j < world.enemies.length; j++) {
      const o = world.enemies[j];
      if (o.aiState === 'dead') continue;
      const dx = o.x - e.x;
      const dz = o.z - e.z;
      const minDist = e.radius + o.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 1e-6) {
        const dist = Math.sqrt(dSq);
        const push = ((minDist - dist) / dist) * 0.5;
        e.x -= dx * push;
        e.z -= dz * push;
        o.x += dx * push;
        o.z += dz * push;
      }
    }
  }

  // --- BOSS SIMULATION & 5-BEAT ATTACK MACHINE ---
  if (world.boss && world.boss.state !== 'dead') {
    const boss = world.boss;
    const def = BOSSES[boss.defId] ?? BOSSES.bramble_warden;
    const phaseSpec = def.phases[boss.phase - 1];
    boss.prevX = boss.x;
    boss.prevZ = boss.z;

    if (boss.state !== 'intro' && boss.state !== 'dead') {
      boss.fightTimeSec += dt;
    }

    if (boss.hitFlashTimer > 0) boss.hitFlashTimer = Math.max(0, boss.hitFlashTimer - dt);
    if (boss.postureDrainDelayTimer > 0) {
      boss.postureDrainDelayTimer = Math.max(0, boss.postureDrainDelayTimer - dt);
    } else if (boss.state !== 'break' && boss.posture > 0) {
      boss.posture = Math.max(0, boss.posture - def.postureDrainPerSec * dt);
    }

    const toPlayerX = player.x - boss.x;
    const toPlayerZ = player.z - boss.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);

    const resolveBossHitOnPlayer = (
      hitX: number,
      hitZ: number,
      damage: number,
      knockback: number,
      parryPostureBonus: number
    ) => {
      const outcome = evaluateDefenseOutcome({
        parryWindowRemainingSec: player.parryWindowTimer,
        guardHeld: player.guardHeld,
        dashIFrameRemainingSec: player.dashIFrameRemaining,
        dashIFrameElapsedSec: player.dashIFrameElapsed,
        tuners,
      });
      const dirX = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 0;
      const dirZ = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 1;

      if (outcome === 'parry') {
        world.runParries++;
        const parryHsSec = tuners.hitstopParryMs / 1000;
        player.hitstopTimer = applyHitstop(player.hitstopTimer, parryHsSec);
        boss.hitstopTimer = applyHitstop(boss.hitstopTimer, parryHsSec);
        player.parryWindowTimer = 0;
        player.counterBuffTimer = 3.0;
        player.iFrameTimer = applyHitstop(player.iFrameTimer, 0.35);
        boss.posture = Math.min(boss.maxPosture, boss.posture + parryPostureBonus);
        boss.postureDrainDelayTimer = 2.6;
        if (boss.posture >= boss.maxPosture && boss.state !== 'break') {
          triggerBossBreak(world);
          result.bossBreakTriggered = true;
        }
        pushDefenseEventLog(world.eventLog, {
          id: world.nextEventId++,
          timeSec: Number(world.simTimeSec.toFixed(2)),
          type: 'PARRY',
          attacker: boss.name,
          result: `0 dmg · +${parryPostureBonus} Posture`,
        });
        result.defenseEvent = {
          outcome: 'parry',
          attackerId: boss.id,
          x: hitX,
          z: hitZ,
          damageTaken: 0,
          dirX,
          dirZ,
        };
      } else if (outcome === 'perfect_dodge') {
        pushDefenseEventLog(world.eventLog, {
          id: world.nextEventId++,
          timeSec: Number(world.simTimeSec.toFixed(2)),
          type: 'PERFECT_DODGE',
          attacker: boss.name,
          result: `0 dmg · Slow-mo ${tuners.perfectDodgeSlowMoScale}x`,
        });
        result.defenseEvent = {
          outcome: 'perfect_dodge',
          attackerId: boss.id,
          x: hitX,
          z: hitZ,
          damageTaken: 0,
          dirX,
          dirZ,
        };
      } else if (outcome === 'dodge') {
        result.defenseEvent = {
          outcome: 'dodge',
          attackerId: boss.id,
          x: hitX,
          z: hitZ,
          damageTaken: 0,
          dirX,
          dirZ,
        };
      } else if (player.iFrameTimer <= 0) {
        const dmg =
          outcome === 'guard'
            ? Math.max(1, Math.round(damage * (1 - tuners.guardDamageReduction)))
            : damage;
        applyDamageToPlayer(world, dmg, room, result);
        player.iFrameTimer = 0.55;
        player.hitFlashTimer = 0.16;
        player.vx += dirX * knockback;
        player.vz += dirZ * knockback;
        if (outcome === 'guard') {
          pushDefenseEventLog(world.eventLog, {
            id: world.nextEventId++,
            timeSec: Number(world.simTimeSec.toFixed(2)),
            type: 'GUARD_BLOCK',
            attacker: boss.name,
            result: `Blocked (${dmg} dmg taken, -50%)`,
          });
        }
        result.defenseEvent = {
          outcome,
          attackerId: boss.id,
          x: hitX,
          z: hitZ,
          damageTaken: dmg,
          dirX,
          dirZ,
        };
      }
    };

    if (boss.hitstopTimer > 0) {
      boss.hitstopTimer = Math.max(0, boss.hitstopTimer - dt);
    } else if (boss.state === 'intro') {
      boss.stateTimer -= dt;
      boss.facingAngle = dampAngle(boss.facingAngle, Math.atan2(toPlayerZ, toPlayerX), 8, dt);
      if (boss.stateTimer <= 0) {
        boss.state = 'chase';
        boss.invulnerable = false;
      }
    } else if (boss.state === 'phase_roar') {
      boss.vx = 0;
      boss.vz = 0;
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.state = 'chase';
        boss.invulnerable = false;
        boss.attackCooldown = 0.65;
      }
    } else if (boss.state === 'break') {
      boss.vx = damp(boss.vx, 0, 10, dt);
      boss.vz = damp(boss.vz, 0, 10, dt);
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.state = 'chase';
        boss.attackCooldown = 0.85;
      }
    } else if (boss.state === 'dying') {
      boss.vx = 0;
      boss.vz = 0;
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.state = 'dead';
        world.runKills++;
        world.encounter.status = 'cleared';
        world.encounter.locked = false;
        world.encounter.clearBannerTimer = 4.0;
        result.roomCleared = true;
        result.gateStateChanged = { locked: false };
        result.bossDefeated = true;

        // Big reward drop: 6 coins, 3 energy orbs, 2 heal orbs + guaranteed weapon chest drop
        for (let c = 0; c < 6; c++) {
          const ang = (c / 6) * Math.PI * 2;
          world.pickups.push({
            id: `drop_${world.nextPickupId++}`,
            kind: 'coin',
            x: clamp(boss.x + Math.cos(ang) * 1.4, -room.halfWidth + 1, room.halfWidth - 1),
            z: clamp(boss.z + Math.sin(ang) * 1.4, -room.halfDepth + 1, room.halfDepth - 1),
            vx: Math.cos(ang) * 5.0,
            vz: Math.sin(ang) * 5.0,
            ageSec: 0,
            magnetized: false,
          });
        }
        for (let e = 0; e < 3; e++) {
          const ang = (e / 3) * Math.PI * 2 + 0.4;
          world.pickups.push({
            id: `drop_${world.nextPickupId++}`,
            kind: 'energy_orb',
            x: boss.x,
            z: boss.z,
            vx: Math.cos(ang) * 4.2,
            vz: Math.sin(ang) * 4.2,
            ageSec: 0,
            magnetized: false,
          });
        }
        for (let h = 0; h < 2; h++) {
          world.pickups.push({
            id: `drop_${world.nextPickupId++}`,
            kind: 'heal_orb',
            x: boss.x + (h === 0 ? -1 : 1),
            z: boss.z,
            vx: (h === 0 ? -1 : 1) * 3.5,
            vz: 1.5,
            ageSec: 0,
            magnetized: false,
          });
        }
        world.weaponPickups.push({
          id: `boss_chest_wep_${Date.now()}`,
          weaponId: 'crag_hammer',
          x: clamp(boss.x, -room.halfWidth + 2, room.halfWidth - 2),
          z: clamp(boss.z + 2.2, -room.halfDepth + 2, room.halfDepth - 2),
        });
      }
    } else if (boss.state === 'chase' || boss.state === 'recover') {
      if (boss.attackCooldown > 0) {
        boss.attackCooldown = Math.max(0, boss.attackCooldown - dt);
      }
      boss.facingAngle = dampAngle(boss.facingAngle, Math.atan2(toPlayerZ, toPlayerX), 7, dt);
      if (boss.state === 'chase' && distToPlayer > 2.8) {
        const dirX = toPlayerX / Math.max(0.001, distToPlayer);
        const dirZ = toPlayerZ / Math.max(0.001, distToPlayer);
        boss.vx = damp(boss.vx, dirX * def.speed, 8, dt);
        boss.vz = damp(boss.vz, dirZ * def.speed, 8, dt);
      } else {
        boss.vx = damp(boss.vx, 0, 10, dt);
        boss.vz = damp(boss.vz, 0, 10, dt);
      }

      if (boss.attackCooldown <= 0) {
        const pool = phaseSpec.attackIds;
        const chosenId = pool[boss.attackIndex % pool.length];
        boss.attackIndex++;
        const atk: BossAttackSpec = def.attacks[chosenId] ?? def.attacks.root_slam;
        boss.state = 'attack';
        boss.activeAttackId = atk.id;
        boss.beat = 'buildup';
        boss.beatTimer = atk.beats.buildupMs / 1000;
        boss.attackApplied = false;
        boss.telegraphZones = [];
        boss.targetX = player.x;
        boss.targetZ = player.z;
        boss.telegraphAngle = Math.atan2(toPlayerZ, toPlayerX);
      }
    } else if (boss.state === 'attack' && boss.activeAttackId) {
      const atk = def.attacks[boss.activeAttackId];
      if (!atk) {
        boss.state = 'chase';
      } else {
        boss.beatTimer -= dt;
        if (boss.beat === 'buildup') {
          boss.vx = damp(boss.vx, 0, 12, dt);
          boss.vz = damp(boss.vz, 0, 12, dt);
          boss.facingAngle = dampAngle(boss.facingAngle, Math.atan2(toPlayerZ, toPlayerX), 10, dt);
          if (boss.beatTimer <= 0) {
            boss.beat = 'telegraph';
            boss.beatTimer = (atk.beats.telegraphMs / 1000) * phaseSpec.cadenceMultiplier;
            boss.targetX = player.x;
            boss.targetZ = player.z;
            boss.telegraphAngle = Math.atan2(toPlayerZ, toPlayerX);
            if (atk.kind === 'circle_aoe') {
              boss.telegraphZones = [{ x: boss.targetX, z: boss.targetZ, radius: atk.widthOrAngle }];
            } else if (atk.kind === 'thorn_burst') {
              boss.telegraphZones = [
                { x: boss.targetX, z: boss.targetZ, radius: atk.widthOrAngle },
                {
                  x: clamp(boss.targetX - 3.2, -room.halfWidth + 2, room.halfWidth - 2),
                  z: clamp(boss.targetZ - 2.0, -room.halfDepth + 2, room.halfDepth - 2),
                  radius: atk.widthOrAngle,
                },
                {
                  x: clamp(boss.targetX + 3.2, -room.halfWidth + 2, room.halfWidth - 2),
                  z: clamp(boss.targetZ + 2.0, -room.halfDepth + 2, room.halfDepth - 2),
                  radius: atk.widthOrAngle,
                },
              ];
            } else if (atk.kind === 'ring_barrage' || atk.kind === 'summon') {
              boss.telegraphZones = [{ x: boss.x, z: boss.z, radius: atk.widthOrAngle }];
            } else if (atk.kind === 'bone_spear_volley') {
              boss.telegraphZones = [
                { x: boss.targetX, z: boss.targetZ, radius: 1.2 },
                {
                  x: clamp(boss.targetX + Math.cos(boss.telegraphAngle + 0.35) * 3.0, -room.halfWidth + 2, room.halfWidth - 2),
                  z: clamp(boss.targetZ + Math.sin(boss.telegraphAngle + 0.35) * 3.0, -room.halfDepth + 2, room.halfDepth - 2),
                  radius: 1.2,
                },
                {
                  x: clamp(boss.targetX + Math.cos(boss.telegraphAngle - 0.35) * 3.0, -room.halfWidth + 2, room.halfWidth - 2),
                  z: clamp(boss.targetZ + Math.sin(boss.telegraphAngle - 0.35) * 3.0, -room.halfDepth + 2, room.halfDepth - 2),
                  radius: 1.2,
                },
              ];
            } else if (atk.kind === 'crypt_collapse') {
              boss.telegraphZones = world.hazards
                .filter((h) => h.kind === 'collapsing_tile' && h.phase === 'dormant')
                .slice(0, 2)
                .map((h) => ({ x: h.x, z: h.z, radius: h.radius }));
            } else {
              boss.telegraphZones = [];
            }
          }
        } else if (boss.beat === 'telegraph') {
          if (boss.beatTimer <= 0) {
            boss.beat = 'hold';
            boss.beatTimer = atk.beats.holdMs / 1000;
          }
        } else if (boss.beat === 'hold') {
          if (boss.beatTimer <= 0) {
            boss.beat = 'hit';
            boss.beatTimer = atk.beats.hitMs / 1000;
          }
        } else if (boss.beat === 'hit') {
          if (atk.kind === 'line_charge') {
            const spd = atk.dashSpeed ?? 18;
            boss.vx = Math.cos(boss.telegraphAngle) * spd;
            boss.vz = Math.sin(boss.telegraphAngle) * spd;
            if (!boss.attackApplied && distToPlayer <= boss.radius + player.radius + 0.5) {
              boss.attackApplied = true;
              resolveBossHitOnPlayer(player.x, player.z, atk.damage, atk.knockback, atk.parryPostureBonus);
            }
          } else if (!boss.attackApplied) {
            boss.attackApplied = true;
            if (atk.kind === 'circle_aoe' || atk.kind === 'thorn_burst') {
              for (const z of boss.telegraphZones) {
                if (Math.hypot(player.x - z.x, player.z - z.z) <= z.radius + player.radius * 0.6) {
                  resolveBossHitOnPlayer(z.x, z.z, atk.damage, atk.knockback, atk.parryPostureBonus);
                  break;
                }
              }
            } else if (atk.kind === 'cone_sweep') {
              const halfCone = ((atk.widthOrAngle * Math.PI) / 180) * 0.5;
              const angleToP = Math.atan2(toPlayerZ, toPlayerX);
              if (
                distToPlayer <= atk.range + player.radius &&
                Math.abs(wrapAngle(angleToP - boss.telegraphAngle)) <= halfCone
              ) {
                resolveBossHitOnPlayer(player.x, player.z, atk.damage, atk.knockback, atk.parryPostureBonus);
              }
            } else if (atk.kind === 'ring_barrage') {
              const count = atk.projectileCount ?? 10;
              const spd = atk.projectileSpeed ?? 9.5;
              for (let pIdx = 0; pIdx < count; pIdx++) {
                const ang = (pIdx / count) * Math.PI * 2 + boss.attackIndex * 0.25;
                spawnProjectileFromActor(
                  world,
                  {
                    team: 'enemy',
                    originX: boss.x + Math.cos(ang) * (boss.radius + 0.2),
                    originZ: boss.z + Math.sin(ang) * (boss.radius + 0.2),
                    weaponId: atk.id,
                    stepIndex: 0,
                    stepName: atk.name,
                    angle: ang,
                    speed: spd,
                    radius: 0.34,
                    lifetimeSec: 2.0,
                    baseDamage: atk.damage,
                    damageMultiplier: 1.0,
                    knockback: atk.knockback,
                    hitstopTier: 'medium',
                    critChance: 0,
                    isCounter: false,
                    color: '#FFE066',
                    trailColor: '#FF7B4A',
                  },
                  result
                );
              }
            } else if (atk.kind === 'summon') {
              const aliveMinions = world.enemies.filter((e) => e.aiState !== 'dead').length;
              if (aliveMinions < 4) {
                const count = atk.summonCount ?? 2;
                for (let sIdx = 0; sIdx < count; sIdx++) {
                  const pos = findSafeSpawnPosition(
                    room,
                    player.x,
                    player.z,
                    [{ x: boss.x, z: boss.z }],
                    0.45,
                    SAFE_SPAWN_MIN_PLAYER_DIST,
                    rng
                  );
                  world.pendingSpawns.push({
                    id: `spawn_${world.nextEnemyId++}`,
                    archetypeId: atk.summonArchetypeId ?? 'thorn_sprite',
                    x: pos.x,
                    z: pos.z,
                    delayRemainingSec: SPAWN_POOF_DELAY_SEC,
                    maxDelaySec: SPAWN_POOF_DELAY_SEC,
                    ownerSummonerId: boss.id,
                  });
                  result.spawnPoofStarted.push(pos);
                }
              }
            } else if (atk.kind === 'bone_spear_volley') {
              const count = atk.projectileCount ?? 3;
              const spd = atk.projectileSpeed ?? 13.5;
              const spread = 0.24;
              for (let pIdx = 0; pIdx < count; pIdx++) {
                const offset = (pIdx - (count - 1) * 0.5) * spread;
                const ang = boss.telegraphAngle + offset;
                spawnProjectileFromActor(
                  world,
                  {
                    team: 'enemy',
                    originX: boss.x + Math.cos(ang) * (boss.radius + 0.25),
                    originZ: boss.z + Math.sin(ang) * (boss.radius + 0.25),
                    weaponId: atk.id,
                    stepIndex: 0,
                    stepName: atk.name,
                    angle: ang,
                    speed: spd,
                    radius: 0.36,
                    lifetimeSec: 1.8,
                    baseDamage: atk.damage,
                    damageMultiplier: 1.0,
                    knockback: atk.knockback,
                    hitstopTier: 'medium',
                    critChance: 0,
                    isCounter: false,
                    color: '#E8DFCA',
                    trailColor: '#76F7B4',
                  },
                  result
                );
              }
            } else if (atk.kind === 'crypt_collapse') {
              // Trigger collapsing tiles in telegraphed pattern while leaving a safe path
              for (const tz of boss.telegraphZones) {
                const hz = world.hazards.find(
                  (h) => h.kind === 'collapsing_tile' && Math.hypot(h.x - tz.x, h.z - tz.z) < 0.5
                );
                if (hz && hz.phase === 'dormant') {
                  hz.phase = 'telegraph';
                  hz.timer = 0.75;
                }
              }
            }
          }

          if (boss.beatTimer <= 0) {
            boss.vx = 0;
            boss.vz = 0;
            boss.beat = 'aftermath';
            boss.beatTimer = Math.max(
              def.minRecoveryMs / 1000,
              (atk.beats.aftermathMs / 1000) * phaseSpec.cadenceMultiplier
            );
            boss.telegraphZones = [];
          }
        } else if (boss.beat === 'aftermath') {
          boss.vx = damp(boss.vx, 0, 12, dt);
          boss.vz = damp(boss.vz, 0, 12, dt);
          if (boss.beatTimer <= 0) {
            boss.state = 'recover';
            boss.beat = 'none';
            boss.activeAttackId = null;
            boss.attackCooldown = Math.max(
              def.minRecoveryMs / 1000,
              (atk.beats.aftermathMs / 1000) * phaseSpec.cadenceMultiplier
            );
          }
        }
      }
    }

    // Update Boss Orbiters (Bone Regent Phase 2): orbit & fire parryable wisps
    if (
      boss.orbiters.length > 0 &&
      boss.state !== 'intro' &&
      boss.state !== 'dying' &&
      boss.state !== 'dead'
    ) {
      for (const orb of boss.orbiters) {
        if (orb.hp <= 0) continue;
        orb.angle = wrapAngle(orb.angle + 1.35 * dt);
        orb.x = boss.x + Math.cos(orb.angle) * 2.75;
        orb.z = boss.z + Math.sin(orb.angle) * 2.75;
        orb.fireTimer -= dt;
        if (orb.fireTimer <= 0) {
          orb.fireTimer = 3.1;
          const aimAng = Math.atan2(player.z - orb.z, player.x - orb.x);
          spawnProjectileFromActor(
            world,
            {
              team: 'enemy',
              originX: orb.x,
              originZ: orb.z,
              weaponId: 'orbiter_wisp',
              stepIndex: 0,
              stepName: 'Skull Wisp',
              angle: aimAng,
              speed: 7.4,
              radius: 0.34,
              lifetimeSec: 2.8,
              baseDamage: 1,
              damageMultiplier: 1.0,
              knockback: 4.5,
              hitstopTier: 'light',
              critChance: 0,
              isCounter: false,
              color: '#66F2FF',
              trailColor: '#76F7B4',
            },
            result
          );
        }
      }
    }

    boss.x += boss.vx * dt;
    boss.z += boss.vz * dt;
    const maxBx = room.halfWidth - boss.radius - 0.5;
    const maxBz = room.halfDepth - boss.radius - 0.5;
    boss.x = clamp(boss.x, -maxBx, maxBx);
    boss.z = clamp(boss.z, -maxBz, maxBz);
  }

  // --- HAZARDS & DESTRUCTIBLES UPDATE ---
  const activeGraveCombat =
    world.encounter.locked &&
    (room.isCombatRoom ||
      (world.boss !== null && world.boss.state !== 'dead' && world.boss.state !== 'intro'));
  for (const ds of world.destructibles) {
    if (ds.hitFlashTimer > 0) ds.hitFlashTimer = Math.max(0, ds.hitFlashTimer - dt);
    if (
      ds.kind === 'grave_mound' &&
      !ds.broken &&
      activeGraveCombat &&
      world.enemies.length < 7
    ) {
      ds.spawnTimer = (ds.spawnTimer ?? 2.5) - dt;
      if (ds.spawnTimer <= 0) {
        ds.spawnTimer = 7.5;
        const ang = Math.atan2(player.z - ds.z, player.x - ds.x);
        const sx = ds.x + Math.cos(ang) * (ds.radius + 0.9);
        const sz = ds.z + Math.sin(ang) * (ds.radius + 0.9);
        const gruntId = ENEMIES.skeleton_grunt ? 'skeleton_grunt' : 'moss_rusher';
        const spawned = createEnemyFromArchetype(
          `enemy_${world.nextEnemyId++}`,
          gruntId,
          sx,
          sz,
          player.x,
          player.z,
          ds.id
        );
        world.enemies.push(spawned);
        result.enemySpawned.push({
          id: spawned.id,
          archetypeId: spawned.archetypeId,
          x: spawned.x,
          z: spawned.z,
        });
      }
    }
  }

  player.inBogSlow = false;
  if (player.hazardDotTimer > 0) {
    player.hazardDotTimer = Math.max(0, player.hazardDotTimer - dt);
  }

  // Prune expired temporary hazards (e.g. forge_brute / forge_titan lava puddles)
  for (let hi = world.hazards.length - 1; hi >= 0; hi--) {
    const hz = world.hazards[hi];
    if (hz.expiresAfterSec !== undefined) {
      hz.expiresAfterSec -= dt;
      if (hz.expiresAfterSec <= 0) {
        world.hazards.splice(hi, 1);
      }
    }
  }

  let onSafeGround = true;
  for (const h of world.hazards) {
    if (h.kind === 'thorn_vines' || h.kind === 'spike_floor' || h.kind === 'geyser') {
      h.timer -= dt;
      if (h.phase === 'dormant' && h.timer <= 0) {
        h.phase = 'telegraph';
        h.timer = 0.65; // >= 600ms
      } else if (h.phase === 'telegraph' && h.timer <= 0) {
        h.phase = 'active';
        h.timer = 0.85;
      } else if (h.phase === 'active' && h.timer <= 0) {
        h.phase = 'dormant';
        h.timer = 1.8;
      }
    } else if (h.kind === 'collapsing_tile' || h.kind === 'crumbling_bridge') {
      if (h.phase === 'telegraph') {
        h.timer -= dt;
        if (h.timer <= 0) {
          h.phase = 'active';
          h.timer = h.kind === 'crumbling_bridge' ? 5.0 : 4.5;
        }
      } else if (h.phase === 'active') {
        h.timer -= dt;
        if (h.timer <= 0) {
          h.phase = 'dormant';
          h.timer = 0;
        }
      }
    } else if (h.kind === 'rolling_boulder') {
      if (h.phase === 'dormant') {
        h.timer -= dt;
        if (h.timer <= 0) {
          h.phase = 'telegraph';
          h.timer = 0.75; // >= 700ms line telegraph
          const dir = (h.originX ?? h.x) >= 0 ? -1 : 1;
          h.vx = dir * 10.5;
          h.vz = 0;
        }
      } else if (h.phase === 'telegraph') {
        h.timer -= dt;
        if (h.timer <= 0) {
          h.phase = 'active';
          h.timer = 3.5;
        }
      } else if (h.phase === 'active') {
        h.x += (h.vx ?? -10.5) * dt;
        h.z += (h.vz ?? 0) * dt;
        h.timer -= dt;
        // Damage enemies it touches too!
        for (const e of world.enemies) {
          if (e.aiState === 'dead') continue;
          if (Math.hypot(e.x - h.x, e.z - h.z) <= h.radius + e.radius) {
            e.hp = Math.max(0, e.hp - 18);
            e.hitFlashTimer = 0.08;
            if (e.hp <= 0) {
              e.aiState = 'dead';
              e.aiTimer = 0.35;
              world.attackTokens.delete(e.id);
              world.runKills++;
            }
          }
        }
        // Break on opposite wall
        if (Math.abs(h.x) >= room.halfWidth - h.radius * 0.5 || h.timer <= 0) {
          h.phase = 'dormant';
          h.timer = 2.4;
          h.x = h.originX ?? h.x;
          h.z = h.originZ ?? h.z;
        }
      }
    }

    const dx = player.x - h.x;
    const dz = player.z - h.z;
    const dist = Math.hypot(dx, dz);

    if (
      h.kind === 'pit' ||
      (h.kind === 'collapsing_tile' && h.phase === 'active') ||
      (h.kind === 'crumbling_bridge' && h.phase === 'active')
    ) {
      if (dist < h.radius + 0.15) onSafeGround = false;
      if (dist < h.radius - 0.12 && player.state !== 'dash') {
        if (player.iFrameTimer <= 0) {
          applyDamageToPlayer(world, 1, room, result);
          player.iFrameTimer = 0.65;
          player.hitFlashTimer = 0.16;
        }
        player.x = player.lastSafeX;
        player.z = player.lastSafeZ;
        player.vx = 0;
        player.vz = 0;
        result.hazardHits.push({
          hazardId: h.id,
          kind: h.kind,
          x: player.x,
          z: player.z,
          damage: 1,
          dirX: 0,
          dirZ: 1,
          respawnedFromPit: true,
        });
      }
    } else if ((h.kind === 'collapsing_tile' || h.kind === 'crumbling_bridge') && h.phase === 'dormant') {
      if (dist < h.radius * 0.78 && player.state !== 'dash') {
        h.phase = 'telegraph';
        h.timer = h.kind === 'crumbling_bridge' ? 1.0 : 0.75;
      }
    } else if (h.kind === 'lava_pool') {
      if (dist < h.radius + 0.15) onSafeGround = false;
      // Dash over lava counts only at landing point (player.state !== 'dash')
      if (dist < h.radius + player.radius * 0.35 && player.state !== 'dash' && player.hazardDotTimer <= 0) {
        player.hazardDotTimer = 0.85;
        if (player.iFrameTimer <= 0 && player.dashIFrameRemaining <= 0) {
          applyDamageToPlayer(world, 1, room, result);
          player.hitFlashTimer = 0.14;
          result.hazardHits.push({
            hazardId: h.id,
            kind: h.kind,
            x: player.x,
            z: player.z,
            damage: 1,
            dirX: 0,
            dirZ: 1,
            respawnedFromPit: false,
          });
        }
      }
      // Temporary lava puddles also damage enemies
      if (h.expiresAfterSec !== undefined) {
        for (const e of world.enemies) {
          if (e.aiState === 'dead') continue;
          if (Math.hypot(e.x - h.x, e.z - h.z) <= h.radius + e.radius * 0.5 && e.hitFlashTimer <= 0) {
            e.hp = Math.max(0, e.hp - 1);
            e.hitFlashTimer = 0.35;
          }
        }
      }
    } else if (h.kind === 'rolling_boulder' && h.phase === 'active') {
      if (dist < h.radius + player.radius * 0.6 && player.iFrameTimer <= 0 && player.dashIFrameRemaining <= 0) {
        applyDamageToPlayer(world, 1, room, result);
        player.iFrameTimer = 0.55;
        player.hitFlashTimer = 0.15;
        const mag = Math.max(0.001, dist);
        const kx = dx / mag;
        const kz = dz / mag;
        player.vx = kx * 9.5;
        player.vz = kz * 9.5;
        result.hazardHits.push({
          hazardId: h.id,
          kind: h.kind,
          x: player.x,
          z: player.z,
          damage: 1,
          dirX: kx,
          dirZ: kz,
          respawnedFromPit: false,
        });
      }
    } else if (h.kind === 'bog_water') {
      if (dist < h.radius + player.radius * 0.5) {
        player.inBogSlow = true;
      }
    } else if (h.kind === 'poison_spore') {
      if (dist < h.radius + player.radius * 0.5 && player.hazardDotTimer <= 0) {
        player.hazardDotTimer = 0.9;
        if (player.iFrameTimer <= 0 && player.dashIFrameRemaining <= 0) {
          applyDamageToPlayer(world, 1, room, result);
          player.hitFlashTimer = 0.14;
          result.hazardHits.push({
            hazardId: h.id,
            kind: h.kind,
            x: player.x,
            z: player.z,
            damage: 1,
            dirX: 0,
            dirZ: 1,
            respawnedFromPit: false,
          });
        }
      }
    } else if (h.kind === 'thorn_vines' || h.kind === 'spike_floor' || h.kind === 'geyser') {
      if (dist < h.radius + 0.15) onSafeGround = false;
      if (
        h.phase === 'active' &&
        dist < h.radius + player.radius * 0.65 &&
        player.iFrameTimer <= 0 &&
        player.dashIFrameRemaining <= 0
      ) {
        applyDamageToPlayer(world, 1, room, result);
        player.iFrameTimer = 0.55;
        player.hitFlashTimer = 0.15;
        const mag = Math.max(0.001, dist);
        const kx = dx / mag;
        const kz = dz / mag;
        player.vx = kx * 9.0;
        player.vz = kz * 9.0;
        result.hazardHits.push({
          hazardId: h.id,
          kind: h.kind,
          x: player.x,
          z: player.z,
          damage: 1,
          dirX: kx,
          dirZ: kz,
          respawnedFromPit: false,
        });
      }
    }
  }
  if (onSafeGround && player.state !== 'dash') {
    player.lastSafeX = player.x;
    player.lastSafeZ = player.z;
  }

  // --- ROOM WAVE PROGRESSION & CLEAR / DROPS ---
  if (world.encounter.status === 'locked' && !room.isBossArena && !world.boss) {
    const aliveCount = world.enemies.filter((e) => e.aiState !== 'dead').length;
    if (aliveCount === 0 && world.pendingSpawns.length === 0) {
      if (
        !world.encounter.isDebugSpawned &&
        room.isCombatRoom &&
        world.encounter.currentWaveIndex + 1 < world.encounter.totalWaves
      ) {
        world.encounter.currentWaveIndex++;
        const waves = getWavesForRoom(room);
        const nextWave = waves[world.encounter.currentWaveIndex % waves.length] ?? [];
        const poofs = queueEnemyWave(world, room, nextWave, rng);
        result.spawnPoofStarted.push(...poofs);
        result.waveStarted = {
          waveNumber: world.encounter.currentWaveIndex + 1,
          totalWaves: world.encounter.totalWaves,
        };
      } else {
        world.encounter.status = 'cleared';
        world.encounter.locked = false;
        world.encounter.clearBannerTimer = 3.2;
        result.roomCleared = true;
        result.gateStateChanged = { locked: false };

        // Spawn reward drops with bouncy pop velocities
        const dropSpecs: { kind: PickupKind; angle: number }[] = [
          { kind: 'coin', angle: 0.4 },
          { kind: 'coin', angle: 2.1 },
          { kind: 'coin', angle: 4.1 },
          { kind: 'energy_orb', angle: 1.2 },
          { kind: 'heal_orb', angle: 3.1 },
        ];
        if (room.roomType === 'elite') {
          dropSpecs.push(
            { kind: 'coin', angle: 0.9 },
            { kind: 'coin', angle: 2.8 },
            { kind: 'energy_orb', angle: 4.9 },
            { kind: 'heal_orb', angle: 5.5 }
          );
        }
        for (const ds of dropSpecs) {
          world.pickups.push({
            id: `drop_${world.nextPickupId++}`,
            kind: ds.kind,
            x: clamp(Math.cos(ds.angle) * 1.4, -room.halfWidth + 1, room.halfWidth - 1),
            z: clamp(Math.sin(ds.angle) * 1.4, -room.halfDepth + 1, room.halfDepth - 1),
            vx: Math.cos(ds.angle) * 4.5,
            vz: Math.sin(ds.angle) * 4.5,
            ageSec: 0,
            magnetized: false,
          });
        }
      }
    }
  }

  // --- MAGNET PICKUPS SIMULATION ---
  for (let i = world.pickups.length - 1; i >= 0; i--) {
    const pk = world.pickups[i];
    pk.ageSec += dt;
    const dx = player.x - pk.x;
    const dz = player.z - pk.z;
    const dist = Math.hypot(dx, dz);

    if (pk.ageSec >= 0.22 && dist <= 4.8) {
      pk.magnetized = true;
    }

    if (pk.magnetized && dist > 0.001) {
      const pullSpeed = 12.0;
      pk.vx = damp(pk.vx, (dx / dist) * pullSpeed, 14, dt);
      pk.vz = damp(pk.vz, (dz / dist) * pullSpeed, 14, dt);
    } else {
      pk.vx = damp(pk.vx, 0, 8, dt);
      pk.vz = damp(pk.vz, 0, 8, dt);
    }

    pk.x += pk.vx * dt;
    pk.z += pk.vz * dt;
    pk.x = clamp(pk.x, -room.halfWidth + 0.6, room.halfWidth - 0.6);
    pk.z = clamp(pk.z, -room.halfDepth + 0.6, room.halfDepth - 0.6);

    if (pk.ageSec >= 0.18 && dist <= player.radius + 0.45) {
      if (pk.kind === 'coin') {
        player.coins += 5;
      } else if (pk.kind === 'energy_orb') {
        player.energy = Math.min(player.maxEnergy, player.energy + 25);
      } else if (pk.kind === 'heal_orb') {
        if (player.hp < player.maxHp) {
          player.hp = Math.min(player.maxHp, player.hp + 1);
        } else {
          player.armor = Math.min(player.maxArmor, player.armor + 1);
        }
      }
      result.pickupsCollected.push({ kind: pk.kind, x: pk.x, z: pk.z });
      world.pickups.splice(i, 1);
    }
  }

  // --- SETTLED KNOCKBACK DISTANCE TRACKERS (Fix A) ---
  updateKnockbackTrackers(
    world.knockbackTrackers,
    world.hitLog,
    (kind, id) => {
      if (kind === 'dummy') return world.dummies.find((d) => d.id === id);
      return world.enemies.find((e) => e.id === id);
    },
    dt
  );

  // Rolling 4-second global + per-weapon DPS calculation
  const windowSec = 4.0;
  let windowSum = 0;
  let keepIdx = 0;
  for (let i = 0; i < world.dpsSamples.length; i++) {
    const s = world.dpsSamples[i];
    if (world.simTimeSec - s.timeSec <= windowSec) {
      windowSum += s.amount;
      world.dpsSamples[keepIdx++] = s;
    }
  }
  world.dpsSamples.length = keepIdx;
  world.currentDps = Number((windowSum / windowSec).toFixed(1));
  if (world.currentDps > world.peakDps) {
    world.peakDps = world.currentDps;
  }

  for (const bucket of Object.values(world.weaponDps)) {
    let wSum = 0;
    let wKeep = 0;
    for (let i = 0; i < bucket.samples.length; i++) {
      const s = bucket.samples[i];
      if (world.simTimeSec - s.timeSec <= windowSec) {
        wSum += s.amount;
        bucket.samples[wKeep++] = s;
      }
    }
    bucket.samples.length = wKeep;
    bucket.dps = Number((wSum / windowSec).toFixed(1));
  }

  return result;
}
