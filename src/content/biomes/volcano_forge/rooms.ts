import type { RoomTemplate } from '../../../data/rooms';
import { registerRoom } from '../../registry';

export const VOLCANO_FORGE_ROOMS: readonly RoomTemplate[] = [
  {
    id: 'volcano_lava_river',
    name: 'Magma Channel',
    biomeId: 'volcano_forge',
    roomType: 'combat',
    isCombatRoom: true,
    waveCount: 2,
    layoutId: 'volcano_lava_river',
    halfWidth: 12,
    halfDepth: 9,
    tileSize: 2,
    playerSpawn: { x: 0, z: 6.2, facingAngle: -Math.PI / 2 },
    obstacles: [
      { id: 'vr_basalt_nw', kind: 'basalt_column', x: -8.2, z: -5.5, radius: 0.95, height: 3.4 },
      { id: 'vr_basalt_ne', kind: 'basalt_column', x: 8.2, z: -5.5, radius: 0.95, height: 3.4 },
      { id: 'vr_anvil_sw', kind: 'forge_anvil', x: -6.5, z: 4.5, radius: 0.85, height: 1.2 },
      { id: 'vr_slag_se', kind: 'slag_pile', x: 6.5, z: 4.5, radius: 0.9, height: 0.9, destructible: true, hp: 30 },
    ],
    hazards: [
      { id: 'vr_lava_w1', kind: 'lava_pool', x: -7.5, z: 0, radius: 2.1 },
      { id: 'vr_lava_w2', kind: 'lava_pool', x: -4.2, z: 0, radius: 1.45 },
      { id: 'vr_lava_e2', kind: 'lava_pool', x: 4.2, z: 0, radius: 1.45 },
      { id: 'vr_lava_e1', kind: 'lava_pool', x: 7.5, z: 0, radius: 2.1 },
      { id: 'vr_bridge_w', kind: 'crumbling_bridge', x: -4.2, z: 0, radius: 1.45 },
      { id: 'vr_bridge_e', kind: 'crumbling_bridge', x: 4.2, z: 0, radius: 1.45 },
      { id: 'vr_geyser_n', kind: 'geyser', x: 0, z: -3.5, radius: 1.35 },
    ],
    doorways: [],
  },
  {
    id: 'volcano_island_ring',
    name: 'Obsidian Ring',
    biomeId: 'volcano_forge',
    roomType: 'combat',
    isCombatRoom: true,
    waveCount: 2,
    layoutId: 'volcano_island_ring',
    halfWidth: 12,
    halfDepth: 9,
    tileSize: 2,
    playerSpawn: { x: 0, z: 6.2, facingAngle: -Math.PI / 2 },
    obstacles: [
      { id: 'vi_obsidian_c', kind: 'obsidian_shard', x: 0, z: 0, radius: 0.85, height: 2.2 },
      { id: 'vi_brazier_nw', kind: 'brazier', x: -7.8, z: -5.4, radius: 0.65, height: 1.5 },
      { id: 'vi_brazier_ne', kind: 'brazier', x: 7.8, z: -5.4, radius: 0.65, height: 1.5 },
      { id: 'vi_anvil_e', kind: 'forge_anvil', x: 7.8, z: 4.8, radius: 0.85, height: 1.2 },
    ],
    hazards: [
      { id: 'vi_lava_nw', kind: 'lava_pool', x: -4.8, z: -3.4, radius: 1.85 },
      { id: 'vi_lava_ne', kind: 'lava_pool', x: 4.8, z: -3.4, radius: 1.85 },
      { id: 'vi_lava_sw', kind: 'lava_pool', x: -4.8, z: 3.4, radius: 1.85 },
      { id: 'vi_lava_se', kind: 'lava_pool', x: 4.8, z: 3.4, radius: 1.85 },
      { id: 'vi_geyser_w', kind: 'geyser', x: -8.2, z: 0, radius: 1.3 },
      { id: 'vi_boulder_e', kind: 'rolling_boulder', x: 9.8, z: -1.8, radius: 0.95 },
    ],
    doorways: [],
  },
];

for (const r of VOLCANO_FORGE_ROOMS) {
  registerRoom(r);
}
