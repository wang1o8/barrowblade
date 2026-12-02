import type { HitstopTier } from '../../systems/combat/feel';
import type { ProjectileSimState, SimStepResult, SimulationWorld } from '../types';

export function spawnProjectileFromActor(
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

export function spawnProjectileFromPlayer(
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
