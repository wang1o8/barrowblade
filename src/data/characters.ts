import '../content';
import { buildRecordFromList, listCharacters } from '../content/registry';

export interface CharacterStats {
  maxHp: number;
  maxArmor: number;
  armorRegenDelaySec: number;
  armorRegenIntervalSec: number;
  maxEnergy: number;
  moveSpeed: number;
  critChance: number;
}

export interface AbilitySpec {
  id: string;
  name: string;
  cooldownSec: number;
  energyCost: number;
  summary: string;
}

export interface DashBackstepOverride {
  distanceMultiplier: number;
  recoveryMultiplier: number;
  specialBehavior: 'guarded_shove_back' | 'short_blink_back';
}

export type DashMechanic = 'shield_bash' | 'phase_step';

export interface DashAbilitySpec extends AbilitySpec {
  mechanic: DashMechanic;
  distance: number;
  durationSec: number;
  recoverySec: number;
  backstep: DashBackstepOverride;
}

export type HeadGearStyle = 'hood_crest' | 'arcane_hat' | 'horned_helm';

export interface CharacterDefinition {
  id: string;
  name: string;
  title: string;
  role: string;
  accentHex: string;
  stats: CharacterStats;
  passiveName: string;
  passiveSummary: string;
  startingWeaponId: string;
  dash: DashAbilitySpec;
  skillQ: AbilitySpec;
  skillE: AbilitySpec;
  headGearStyle: HeadGearStyle;
}

const registeredCharacters = listCharacters();

export const CHARACTERS: Record<string, CharacterDefinition> =
  buildRecordFromList(registeredCharacters);

export const CHARACTER_ORDER: readonly string[] = registeredCharacters.map((c) => c.id);
export const DEFAULT_CHARACTER_ID = CHARACTER_ORDER[0] ?? 'cobalt_warden';

export interface LobbyHeroSlot {
  id: string;
  name: string;
  title: string;
  unlocked: boolean;
  x: number;
  z: number;
  accentHex: string;
}

export const LOBBY_HERO_SLOTS: readonly LobbyHeroSlot[] = [
  { id: 'cobalt_warden', name: 'Bram', title: 'Cobalt Warden', unlocked: true, x: -4.2, z: -1.8, accentHex: '#2F7CF6' },
  { id: 'astral_weaver', name: 'Lyra', title: 'Astral Weaver', unlocked: true, x: 4.2, z: -1.8, accentHex: '#4CE8FF' },
  { id: 'iron_vanguard', name: '?', title: 'Locked Hero', unlocked: false, x: -6.4, z: 1.6, accentHex: '#4A433D' },
  { id: 'ember_alchemist', name: '?', title: 'Locked Hero', unlocked: false, x: 6.4, z: 1.6, accentHex: '#4A433D' },
  { id: 'gale_ranger', name: '?', title: 'Locked Hero', unlocked: false, x: -4.6, z: 4.2, accentHex: '#4A433D' },
  { id: 'moss_druid', name: '?', title: 'Locked Hero', unlocked: false, x: 4.6, z: 4.2, accentHex: '#4A433D' },
];
