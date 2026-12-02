import type { RoomHazardZone } from '../../data/rooms';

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
