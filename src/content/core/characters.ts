import type { CharacterDefinition } from '../../data/characters';
import { registerCharacter } from '../registry';

export const CORE_CHARACTERS: readonly CharacterDefinition[] = [
  {
    id: 'cobalt_warden',
    name: 'Bram',
    title: 'Cobalt Warden',
    role: 'Melee Bruiser',
    accentHex: '#2F7CF6',
    stats: {
      maxHp: 6,
      maxArmor: 5,
      armorRegenDelaySec: 3.0,
      armorRegenIntervalSec: 0.8,
      maxEnergy: 100,
      moveSpeed: 7.4,
      critChance: 0.12,
    },
    passiveName: 'Iron Knuckles',
    passiveSummary: 'Combo finishers and melee slams deal +20% stagger and wider shockwaves.',
    startingWeaponId: 'bare_hands',
    dash: {
      id: 'shield_bash',
      name: 'Shield Bash',
      mechanic: 'shield_bash',
      distance: 3.3,
      durationSec: 0.17,
      recoverySec: 0.45,
      cooldownSec: 0.62,
      energyCost: 0,
      summary:
        'Charges forward behind a cobalt shield, bashing enemies back with 180ms i-frames. Standing still triggers a guarded shove backstep.',
      backstep: {
        distanceMultiplier: 0.7,
        recoveryMultiplier: 0.7,
        specialBehavior: 'guarded_shove_back',
      },
    },
    skillQ: {
      id: 'aegis_slam',
      name: 'Stonebreaker',
      cooldownSec: 5.0,
      energyCost: 20,
      summary: 'Leaping ground slam dealing AoE damage, heavy hitstop, and knockback.',
    },
    skillE: {
      id: 'ward_brace',
      name: 'Bulwark Chant',
      cooldownSec: 8.0,
      energyCost: 25,
      summary: 'Restores 1 armor pip and empowers your next hit with Counter force.',
    },
    headGearStyle: 'hood_crest',
  },
  {
    id: 'astral_weaver',
    name: 'Lyra',
    title: 'Astral Weaver',
    role: 'Agile Caster',
    accentHex: '#4CE8FF',
    stats: {
      maxHp: 4,
      maxArmor: 3,
      armorRegenDelaySec: 3.0,
      armorRegenIntervalSec: 0.8,
      maxEnergy: 140,
      moveSpeed: 8.8,
      critChance: 0.18,
    },
    passiveName: 'Spellflow',
    passiveSummary: 'Casting Q/E or landing a Phase Step restores 10 energy and boosts attack speed +15%.',
    startingWeaponId: 'bare_hands',
    dash: {
      id: 'phase_step',
      name: 'Phase Step',
      mechanic: 'phase_step',
      distance: 4.1,
      durationSec: 0.11,
      recoverySec: 0.38,
      cooldownSec: 0.54,
      energyCost: 0,
      summary:
        'Blinks instantaneously through enemies leaving arcane afterimages with 180ms i-frames. Standing still blinks backward away from aim.',
      backstep: {
        distanceMultiplier: 0.7,
        recoveryMultiplier: 0.7,
        specialBehavior: 'short_blink_back',
      },
    },
    skillQ: {
      id: 'arcane_volley',
      name: 'Arcane Volley',
      cooldownSec: 4.0,
      energyCost: 22,
      summary: 'Launches a 3-bolt fan of cel-arcane orbs toward the cursor.',
    },
    skillE: {
      id: 'frost_nova',
      name: 'Frost Nova',
      cooldownSec: 7.0,
      energyCost: 28,
      summary: 'Detonates a wide crystal ring around Lyra, staggering and knocking foes outward.',
    },
    headGearStyle: 'arcane_hat',
  },
];

for (const c of CORE_CHARACTERS) {
  registerCharacter(c);
}
