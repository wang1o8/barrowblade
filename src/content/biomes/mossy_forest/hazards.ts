import { registerHazard, type HazardDef } from '../../registry';

export const MOSSY_FOREST_HAZARDS: readonly HazardDef[] = [
  {
    id: 'thorn_vines',
    name: 'Thorn Vines',
    initialPhase: 'dormant',
    initialTimerBase: 1.2,
    initialTimerStep: 0.45,
    blocksDashEndpoint: true,
  },
  {
    id: 'poison_spore',
    name: 'Poison Spore',
    initialPhase: 'active',
  },
  {
    id: 'bog_water',
    name: 'Bog Water',
    initialPhase: 'active',
  },
];

for (const h of MOSSY_FOREST_HAZARDS) {
  registerHazard(h);
}
