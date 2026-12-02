import '../../content';
import { getHazard } from '../../content/registry';
import type { DashBackstepOverride } from '../../data/characters';
import type { RoomTemplate } from '../../data/rooms';

export type DashDirMode = 'MOVE' | 'BACKSTEP' | 'SIDESTEP_FALLBACK' | 'HOP';

export interface DashPlan {
  mode: DashDirMode;
  dirX: number;
  dirZ: number;
  distance: number;
  durationSec: number;
  recoverySec: number;
  rayStartX: number;
  rayStartZ: number;
  rayEndX: number;
  rayEndZ: number;
  rayBlocked: boolean;
}

const RAY_STEP = 0.14;
const BLOCKED_THRESHOLD = 0.5;

export function isPointSafeInRoom(
  x: number,
  z: number,
  entityRadius: number,
  room: RoomTemplate,
  ignoreObstacles = false
): boolean {
  const margin = entityRadius + 0.35;
  const maxX = room.halfWidth - margin;
  const maxZ = room.halfDepth - margin;
  if (x < -maxX || x > maxX || z < -maxZ || z > maxZ) {
    return false;
  }

  if (!ignoreObstacles) {
    for (let i = 0; i < room.obstacles.length; i++) {
      const obs = room.obstacles[i];
      const dx = x - obs.x;
      const dz = z - obs.z;
      const minDist = entityRadius + obs.radius;
      if (dx * dx + dz * dz < minDist * minDist) {
        return false;
      }
    }
  }

  if (room.hazards) {
    for (let i = 0; i < room.hazards.length; i++) {
      const h = room.hazards[i];
      const hDef = getHazard(h.kind);
      const blocksDash = hDef
        ? Boolean(hDef.blocksDashEndpoint)
        : h.kind === 'pit' ||
          h.kind === 'lava' ||
          h.kind === 'hazard' ||
          h.kind === 'thorn_vines' ||
          h.kind === 'lava_pool' ||
          h.kind === 'spike_floor';
      if (blocksDash) {
        const dx = x - h.x;
        const dz = z - h.z;
        const minDist = entityRadius * 0.7 + h.radius;
        if (dx * dx + dz * dz < minDist * minDist) {
          return false;
        }
      }
    }
  }

  return true;
}

export function raycastSafeDistance(
  startX: number,
  startZ: number,
  dirX: number,
  dirZ: number,
  maxDistance: number,
  entityRadius: number,
  room: RoomTemplate,
  ignoreObstacles = false
): { clearDistance: number; hitX: number; hitZ: number; blocked: boolean } {
  const steps = Math.max(1, Math.ceil(maxDistance / RAY_STEP));
  let lastSafe = 0;
  for (let i = 1; i <= steps; i++) {
    const d = Math.min(maxDistance, i * RAY_STEP);
    const px = startX + dirX * d;
    const pz = startZ + dirZ * d;
    if (!isPointSafeInRoom(px, pz, entityRadius, room, ignoreObstacles)) {
      return {
        clearDistance: lastSafe,
        hitX: startX + dirX * lastSafe,
        hitZ: startZ + dirZ * lastSafe,
        blocked: true,
      };
    }
    lastSafe = d;
  }
  return {
    clearDistance: maxDistance,
    hitX: startX + dirX * maxDistance,
    hitZ: startZ + dirZ * maxDistance,
    blocked: false,
  };
}

/**
 * Computes dash direction, safety-clamped distance, and mode:
 * - Move held -> dash along movement vector (MOVE)
 * - Standing still -> backstep directly away from aim (70% dist, 30% shorter recovery),
 *   raycasted against walls, obstacles, and pits/lava; falls back to perpendicular SIDESTEP_FALLBACK
 *   if blocked within 0.5u, or in-place HOP if both sides are blocked.
 */
export function computeDashPlan(params: {
  playerX: number;
  playerZ: number;
  playerRadius: number;
  moveX: number;
  moveZ: number;
  aimAngle: number;
  baseDistance: number;
  baseDurationSec: number;
  baseRecoverySec: number;
  backstepOverride?: DashBackstepOverride;
  room: RoomTemplate;
}): DashPlan {
  const {
    playerX,
    playerZ,
    playerRadius,
    moveX,
    moveZ,
    aimAngle,
    baseDistance,
    baseDurationSec,
    baseRecoverySec,
    backstepOverride,
    room,
  } = params;

  const moveMag = Math.hypot(moveX, moveZ);
  if (moveMag > 0.1) {
    const dirX = moveX / moveMag;
    const dirZ = moveZ / moveMag;
    const ray = raycastSafeDistance(
      playerX,
      playerZ,
      dirX,
      dirZ,
      baseDistance,
      playerRadius,
      room
    );
    return {
      mode: 'MOVE',
      dirX,
      dirZ,
      distance: ray.clearDistance,
      durationSec: baseDurationSec,
      recoverySec: baseRecoverySec,
      rayStartX: playerX,
      rayStartZ: playerZ,
      rayEndX: ray.hitX,
      rayEndZ: ray.hitZ,
      rayBlocked: ray.blocked,
    };
  }

  // Standing still: BACKSTEP directly away from aim direction
  const distMult = backstepOverride?.distanceMultiplier ?? 0.7;
  const recMult = backstepOverride?.recoveryMultiplier ?? 0.7;
  const targetDist = baseDistance * distMult;
  const backDuration = baseDurationSec * Math.max(0.55, distMult);
  const backRecovery = baseRecoverySec * recMult;

  const backDirX = -Math.cos(aimAngle);
  const backDirZ = -Math.sin(aimAngle);
  const backRay = raycastSafeDistance(
    playerX,
    playerZ,
    backDirX,
    backDirZ,
    targetDist,
    playerRadius,
    room
  );

  if (backRay.clearDistance >= BLOCKED_THRESHOLD) {
    return {
      mode: 'BACKSTEP',
      dirX: backDirX,
      dirZ: backDirZ,
      distance: backRay.clearDistance,
      durationSec: backDuration,
      recoverySec: backRecovery,
      rayStartX: playerX,
      rayStartZ: playerZ,
      rayEndX: backRay.hitX,
      rayEndZ: backRay.hitZ,
      rayBlocked: backRay.blocked,
    };
  }

  // Blocked within 0.5u: check perpendicular sides
  const leftDirX = -backDirZ;
  const leftDirZ = backDirX;
  const rightDirX = backDirZ;
  const rightDirZ = -backDirX;

  const leftRay = raycastSafeDistance(
    playerX,
    playerZ,
    leftDirX,
    leftDirZ,
    targetDist,
    playerRadius,
    room
  );
  const rightRay = raycastSafeDistance(
    playerX,
    playerZ,
    rightDirX,
    rightDirZ,
    targetDist,
    playerRadius,
    room
  );

  const bestIsLeft = leftRay.clearDistance >= rightRay.clearDistance;
  const bestRay = bestIsLeft ? leftRay : rightRay;
  const bestDirX = bestIsLeft ? leftDirX : rightDirX;
  const bestDirZ = bestIsLeft ? leftDirZ : rightDirZ;

  if (bestRay.clearDistance >= BLOCKED_THRESHOLD) {
    return {
      mode: 'SIDESTEP_FALLBACK',
      dirX: bestDirX,
      dirZ: bestDirZ,
      distance: bestRay.clearDistance,
      durationSec: backDuration,
      recoverySec: backRecovery,
      rayStartX: playerX,
      rayStartZ: playerZ,
      rayEndX: backRay.hitX,
      rayEndZ: backRay.hitZ,
      rayBlocked: true,
    };
  }

  // Both perpendicular sides blocked too -> in-place HOP still granting full i-frames
  return {
    mode: 'HOP',
    dirX: backDirX,
    dirZ: backDirZ,
    distance: 0,
    durationSec: backDuration,
    recoverySec: backRecovery,
    rayStartX: playerX,
    rayStartZ: playerZ,
    rayEndX: backRay.hitX,
    rayEndZ: backRay.hitZ,
    rayBlocked: true,
  };
}
