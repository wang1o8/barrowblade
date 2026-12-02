import { registerHazard, type HazardDef } from '../../registry';

export const CRYPT_CATACOMBS_HAZARDS: readonly HazardDef[] = [
  {
    id: 'spike_floor',
    name: 'Spike Floor',
    initialPhase: 'dormant',
    initialTimerBase: 1.2,
    initialTimerStep: 0.45,
    blocksDashEndpoint: true,
  },
  {
    id: 'collapsing_tile',
    name: 'Collapsing Tile',
    initialPhase: 'dormant',
    blocksPathWhenCollapsed: true,
  },
  {
    id: 'grave_mound',
    name: 'Grave Mound',
    initialPhase: 'active',
    isObstacleSpawner: true,
  },
];

for (const h of CRYPT_CATACOMBS_HAZARDS) {
  registerHazard(h);
}
