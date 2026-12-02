import { registerHazard, type HazardDef } from '../registry';

export const CORE_HAZARDS: readonly HazardDef[] = [
  {
    id: 'pit',
    name: 'Bottomless Pit',
    initialPhase: 'active',
    isPitLikeForPathing: true,
    blocksDashEndpoint: true,
  },
  {
    id: 'lava',
    name: 'Molten Lava',
    initialPhase: 'active',
    isPitLikeForPathing: true,
    blocksDashEndpoint: true,
  },
  {
    id: 'spike',
    name: 'Floor Spikes',
    initialPhase: 'active',
  },
  {
    id: 'hazard',
    name: 'Generic Hazard',
    initialPhase: 'active',
    blocksDashEndpoint: true,
  },
];

for (const h of CORE_HAZARDS) {
  registerHazard(h);
}
