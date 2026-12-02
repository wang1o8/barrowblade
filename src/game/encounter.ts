import '../content';
import { getBiome, requireEnemy } from '../content/registry';
import { clamp, damp, dampAngle, wrapAngle } from '../core/math';
import type { BiomeId } from '../data/biomes';
import type { EnemyArchetypeId, EnemyAttackSpec } from '../data/enemies';
import type { RoomTemplate } from '../data/rooms';
import {
  applyHitstop,
  computeHitFeel,
  evaluateDefenseOutcome,
  pushDefenseEventLog,
  pushHitLog,
  type CombatFeelTuners,
  type DefenseOutcome,
  type HitLogEntry,
  type HitstopTier,
  type WeightClass,
} from '../systems/combat/feel';

export type EnemyAIState =
  | 'idle'
  | 'alert'
  | 'approach'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stagger'
  | 'dead';

export interface EnemySimState {
  id: string;
  archetypeId: EnemyArchetypeId;
  name: string;
  weightClass: WeightClass;
  isElite: boolean;
  hasFrontShield: boolean;
  shieldArcDeg: number;
  guardPosture: number;
  maxGuardPosture: number;
  shieldBrokenTimer: number;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  radius: number;
  hp: number;
  maxHp: number;
  facingAngle: number;
  aiState: EnemyAIState;
  aiTimer: number;
  attackCooldown: number;
  activeAttackId: string | null;
  attackApplied: boolean;
  telegraphAngle: number;
  telegraphDuration: number;
  telegraphRange: number;
  telegraphWidthOrAngle: number;
  telegraphShape: 'circle' | 'line' | 'cone';
  hitstopTimer: number;
  hitFlashTimer: number;
  shieldFlashTimer: number;
  squashPulse: number;
  orbitDir: 1 | -1;
  perfectDodgeTriggeredThisAttack: boolean;
  ownerSummonerId: string | null;
  comboRemaining?: number;
  blinkTargetX?: number;
  blinkTargetZ?: number;
  bodyColor: string;
  trimColor: string;
  accentColor: string;
}

export interface PendingEnemySpawn {
  id: string;
  archetypeId: EnemyArchetypeId;
  x: number;
  z: number;
  delayRemainingSec: number;
  maxDelaySec: number;
  ownerSummonerId: string | null;
}

export type PickupKind = 'coin' | 'energy_orb' | 'heal_orb';

export interface PickupDropSimState {
  id: string;
  kind: PickupKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  ageSec: number;
  magnetized: boolean;
}

export interface RoomEncounterState {
  status: 'idle' | 'locked' | 'cleared';
  locked: boolean;
  currentWaveIndex: number;
  totalWaves: number;
  clearBannerTimer: number;
  isDebugSpawned: boolean;
}

export interface KnockbackTracker {
  hitLogId: number;
  targetKind: 'dummy' | 'enemy';
  targetId: string;
  startX: number;
  startZ: number;
  elapsedSinceImpactSec: number;
  hasMovedAfterHitstop: boolean;
  settled: boolean;
}

export const SAFE_SPAWN_MIN_PLAYER_DIST = 4.2;
export const SPAWN_POOF_DELAY_SEC = 0.65;
export const MAX_ATTACK_TOKENS = 2;

export function createDefaultEncounterState(room: RoomTemplate): RoomEncounterState {
  const waves = getBiome(room.biomeId)?.combatWaves ?? getBiome('mossy_forest')?.combatWaves ?? [];
  const totalWaves = room.waveCount ?? (room.isCombatRoom ? waves.length : 0);
  const isLocked = (Boolean(room.isCombatRoom) && totalWaves > 0) || Boolean(room.isBossArena);
  return {
    status: isLocked ? 'locked' : 'cleared',
    locked: isLocked,
    currentWaveIndex: 0,
    totalWaves,
    clearBannerTimer: 0,
    isDebugSpawned: false,
  };
}

export function resolveObstacleAndRoomBounds(
  entity: { x: number; z: number; radius: number },
  room: RoomTemplate
): boolean {
  const margin = entity.radius + 0.35;
  const maxX = Math.max(0.2, room.halfWidth - margin);
  const maxZ = Math.max(0.2, room.halfDepth - margin);
  let hitWall = false;

  if (entity.x < -maxX || entity.x > maxX || entity.z < -maxZ || entity.z > maxZ) {
    hitWall = true;
  }
  entity.x = clamp(entity.x, -maxX, maxX);
  entity.z = clamp(entity.z, -maxZ, maxZ);

  for (let i = 0; i < room.obstacles.length; i++) {
    const obs = room.obstacles[i];
    const dx = entity.x - obs.x;
    const dz = entity.z - obs.z;
    const minDist = entity.radius + obs.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      hitWall = true;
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
  return hitWall;
}

/**
 * Picks a deterministic or randomized spawn coordinate inside room bounds,
 * clear of obstacles and guaranteed outside the player's safety radius.
 */
export function findSafeSpawnPosition(
  room: RoomTemplate,
  playerX: number,
  playerZ: number,
  occupied: readonly { x: number; z: number }[],
  enemyRadius: number,
  minPlayerDist: number = SAFE_SPAWN_MIN_PLAYER_DIST,
  rng: () => number = Math.random
): { x: number; z: number } {
  const margin = enemyRadius + 0.85;
  const maxX = Math.max(0.5, room.halfWidth - margin);
  const maxZ = Math.max(0.5, room.halfDepth - margin);
  const effectiveMinDist = Math.min(minPlayerDist, Math.hypot(maxX, maxZ) * 0.95);

  const isFree = (cx: number, cz: number, minOccDist: number): boolean => {
    if (Math.hypot(cx - playerX, cz - playerZ) < effectiveMinDist) return false;
    for (const obs of room.obstacles) {
      if (Math.hypot(cx - obs.x, cz - obs.z) < obs.radius + enemyRadius + 0.45) return false;
    }
    for (const occ of occupied) {
      if (Math.hypot(cx - occ.x, cz - occ.z) < minOccDist) return false;
    }
    return true;
  };

  for (let attempt = 0; attempt < 40; attempt++) {
    const cx = (rng() * 2 - 1) * maxX;
    const cz = (rng() * 2 - 1) * maxZ;
    if (isFree(cx, cz, 1.35)) {
      return { x: Number(cx.toFixed(2)), z: Number(cz.toFixed(2)) };
    }
  }

  // Deterministic ring sweep around farthest quadrant
  let best = { x: playerX >= 0 ? -maxX : maxX, z: playerZ >= 0 ? -maxZ : maxZ };
  let bestScore = -1;
  for (let gx = -maxX; gx <= maxX; gx += 1.6) {
    for (let gz = -maxZ; gz <= maxZ; gz += 1.6) {
      const dp = Math.hypot(gx - playerX, gz - playerZ);
      if (dp < effectiveMinDist) continue;
      let blocked = false;
      for (const obs of room.obstacles) {
        if (Math.hypot(gx - obs.x, gz - obs.z) < obs.radius + enemyRadius + 0.35) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      let occPenalty = 0;
      for (const occ of occupied) {
        const dOcc = Math.hypot(gx - occ.x, gz - occ.z);
        if (dOcc < 1.3) occPenalty += 5;
      }
      const score = dp - occPenalty;
      if (score > bestScore) {
        bestScore = score;
        best = { x: Number(gx.toFixed(2)), z: Number(gz.toFixed(2)) };
      }
    }
  }
  return best;
}

export function createEnemyFromArchetype(
  id: string,
  archetypeId: EnemyArchetypeId,
  x: number,
  z: number,
  playerX: number,
  playerZ: number,
  ownerSummonerId: string | null = null,
  biomeId?: BiomeId
): EnemySimState {
  const def = requireEnemy(archetypeId);
  const variant =
    (biomeId ? def.biomeVariants[biomeId] : undefined) ??
    def.biomeVariants.mossy_forest ??
    Object.values(def.biomeVariants)[0] ?? {
      name: def.name,
      bodyColor: '#D65A38',
      trimColor: '#FFF3D1',
      accentColor: '#FFE066',
    };
  const angle = Math.atan2(playerZ - z, playerX - x);
  const firstAtk = def.attackList[0];

  return {
    id,
    archetypeId,
    name: variant.name,
    weightClass: def.weightClass,
    isElite: Boolean(def.isElite),
    hasFrontShield: Boolean(def.hasFrontShield),
    shieldArcDeg: def.shieldArcDeg ?? 130,
    guardPosture: 0,
    maxGuardPosture: def.maxGuardPosture ?? 40,
    shieldBrokenTimer: 0,
    x,
    z,
    prevX: x,
    prevZ: z,
    vx: 0,
    vz: 0,
    radius: def.radius,
    hp: def.hp,
    maxHp: def.hp,
    facingAngle: angle,
    aiState: 'alert',
    aiTimer: 0.25,
    attackCooldown: 0.45,
    activeAttackId: null,
    attackApplied: false,
    telegraphAngle: angle,
    telegraphDuration: firstAtk.windupMs / 1000,
    telegraphRange: firstAtk.range,
    telegraphWidthOrAngle: firstAtk.widthOrAngle,
    telegraphShape: firstAtk.telegraphShape,
    hitstopTimer: 0,
    hitFlashTimer: 0,
    shieldFlashTimer: 0,
    squashPulse: 0.75,
    orbitDir: id.charCodeAt(id.length - 1) % 2 === 0 ? 1 : -1,
    perfectDodgeTriggeredThisAttack: false,
    ownerSummonerId,
    bodyColor: variant.bodyColor,
    trimColor: variant.trimColor,
    accentColor: variant.accentColor,
  };
}

export function isHitBlockedByEnemyShield(
  enemy: EnemySimState,
  hitOriginX: number,
  hitOriginZ: number,
  isCounter: boolean
): boolean {
  if (!enemy.hasFrontShield) return false;
  if (enemy.aiState === 'stagger' || enemy.aiState === 'dead') return false;
  if (isCounter) return false;

  const angleToOrigin = Math.atan2(hitOriginZ - enemy.z, hitOriginX - enemy.x);
  const diff = Math.abs(wrapAngle(angleToOrigin - enemy.facingAngle));
  const halfArcRad = ((enemy.shieldArcDeg * Math.PI) / 180) * 0.5;
  return diff <= halfArcRad;
}

export function selectEnemyAttack(
  enemy: EnemySimState,
  aliveEnemies: readonly EnemySimState[]
): EnemyAttackSpec {
  const def = requireEnemy(enemy.archetypeId);
  if (def.role === 'summoner' && def.attackList.length > 1) {
    let activeMinions = 0;
    for (const other of aliveEnemies) {
      if (other.ownerSummonerId === enemy.id && other.aiState !== 'dead') {
        activeMinions++;
      }
    }
    if (activeMinions >= (def.summonLimit ?? 2)) {
      return def.attackList[1];
    }
  }
  return def.attackList[0];
}

export function registerKnockbackTracker(
  trackers: KnockbackTracker[],
  hitLogId: number,
  targetKind: 'dummy' | 'enemy',
  targetId: string,
  x: number,
  z: number
): void {
  // Settle any previous tracker for the same target before starting a fresh impact measurement
  for (const t of trackers) {
    if (!t.settled && t.targetKind === targetKind && t.targetId === targetId) {
      t.settled = true;
    }
  }
  trackers.push({
    hitLogId,
    targetKind,
    targetId,
    startX: x,
    startZ: z,
    elapsedSinceImpactSec: 0,
    hasMovedAfterHitstop: false,
    settled: false,
  });
}

export function updateKnockbackTrackers(
  trackers: KnockbackTracker[],
  hitLog: HitLogEntry[],
  getTarget: (
    kind: 'dummy' | 'enemy',
    id: string
  ) => { x: number; z: number; vx: number; vz: number; hitstopTimer: number } | undefined,
  dt: number
): void {
  for (let i = trackers.length - 1; i >= 0; i--) {
    const tr = trackers[i];
    if (tr.settled) {
      trackers.splice(i, 1);
      continue;
    }
    const target = getTarget(tr.targetKind, tr.targetId);
    if (!target) {
      tr.settled = true;
      trackers.splice(i, 1);
      continue;
    }

    tr.elapsedSinceImpactSec += dt;
    const dist = Math.hypot(target.x - tr.startX, target.z - tr.startZ);
    const speed = Math.hypot(target.vx, target.vz);

    if (target.hitstopTimer <= 0 && (dist > 0.008 || speed > 0.4)) {
      tr.hasMovedAfterHitstop = true;
    }

    const entry = hitLog.find((e) => e.id === tr.hitLogId);
    if (entry) {
      entry.distanceTravelled = Number(dist.toFixed(2));
    }

    const velocitySettled = tr.hasMovedAfterHitstop && target.hitstopTimer <= 0 && speed <= 0.25;
    if (velocitySettled || tr.elapsedSinceImpactSec >= 0.6) {
      tr.settled = true;
      trackers.splice(i, 1);
    }
  }
}

export function hasActiveKnockbackTracker(
  trackers: readonly KnockbackTracker[],
  targetKind: 'dummy' | 'enemy',
  targetId: string
): boolean {
  for (const t of trackers) {
    if (!t.settled && t.targetKind === targetKind && t.targetId === targetId) return true;
  }
  return false;
}
