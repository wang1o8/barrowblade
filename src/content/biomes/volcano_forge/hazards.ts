import { registerHazard, type HazardDef } from '../../registry';

export const VOLCANO_FORGE_HAZARDS: readonly HazardDef[] = [
  {
    id: 'lava_pool',
    name: 'Lava Pool',
    initialPhase: 'active',
    isPitLikeForPathing: true,
    blocksDashEndpoint: true,
  },
  {
    id: 'geyser',
    name: 'Magma Geyser',
    initialPhase: 'dormant',
    initialTimerBase: 1.2,
    initialTimerStep: 0.45,
  },
  {
    id: 'rolling_boulder',
    name: 'Rolling Boulder',
    initialPhase: 'dormant',
    initialTimerBase: 1.2,
    initialTimerStep: 0.45,
  },
  {
    id: 'crumbling_bridge',
    name: 'Crumbling Bridge',
    initialPhase: 'dormant',
    blocksPathWhenCollapsed: true,
  },
];

for (const h of VOLCANO_FORGE_HAZARDS) {
  registerHazard(h);
}
