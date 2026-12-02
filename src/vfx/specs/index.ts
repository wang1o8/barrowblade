import { BOSSES } from '../../data/bosses';
import { BOSSES_VFX_SPECS } from './bosses';
import { COMMON_VFX_SPECS } from './common';
import { ENEMIES_VFX_SPECS } from './enemies';
import { HEROES_VFX_SPECS } from './heroes';
import { ROOM_VFX_SPECS } from './room';
import type { VfxEffectSpec } from './types';
import { WEAPONS_VFX_SPECS } from './weapons';

export * from './types';
export { COMMON_VFX_SPECS } from './common';
export { WEAPONS_VFX_SPECS } from './weapons';
export { HEROES_VFX_SPECS } from './heroes';
export { ENEMIES_VFX_SPECS } from './enemies';
export { BOSSES_VFX_SPECS } from './bosses';
export { ROOM_VFX_SPECS } from './room';

export const VFX_EFFECTS: Record<string, VfxEffectSpec> = {
  ...COMMON_VFX_SPECS,
  ...WEAPONS_VFX_SPECS,
  ...HEROES_VFX_SPECS,
  ...ENEMIES_VFX_SPECS,
  ...BOSSES_VFX_SPECS,
  ...ROOM_VFX_SPECS,
};

export const BOSS_SPEC_REF = BOSSES.bramble_warden;

export const EVENT_TO_VFX = {
  hitTier: {
    light: 'impact_light',
    medium: 'impact_medium',
    heavy: 'impact_heavy',
    crit: 'impact_crit',
  },
  defense: {
    parry: 'parry',
    guard_block: 'guard_block',
    perfect_dodge: 'perfect_dodge',
  },
  bareHandsCombo: ['fist_jab', 'fist_cross', 'fist_uppercut'] as const,
  weapons: {
    iron_sword: 'weapon_sword_slash',
    oak_spear: 'weapon_spear_thrust',
    crag_hammer: 'weapon_hammer_slam',
    amber_pistol: 'weapon_pistol_shot',
    thorn_staff: 'weapon_staff_bolt',
  } as Record<string, string>,
  weaponWindup: 'weapon_windup_glint',
  weaponSwap: 'weapon_swap_glint',
  heroes: {
    cobalt_warden: {
      dash: 'bram_dash',
      backstep: 'bram_backstep',
      q: 'bram_q',
      e: 'bram_e',
    },
    astral_weaver: {
      dash: 'lyra_dash',
      backstep: 'lyra_backstep',
      q: 'lyra_q',
      e: 'lyra_e',
    },
  } as Record<string, { dash: string; backstep: string; q: string; e: string }>,
  enemies: {
    moss_rusher: 'enemy_moss_claw',
    spore_kiter: 'enemy_spore_pod',
    bramble_charger: 'enemy_bramble_ram',
    bark_shieldbearer: 'enemy_bark_bash',
    guard_break: 'enemy_guard_break',
    puffball_bomber: 'enemy_puffball_explode',
    root_shaman: 'enemy_shaman_summon',
    thorn_sprite: 'enemy_sprite_spawn',
    skeleton_grunt: 'enemy_skeleton_slash',
    skeleton_archer: 'enemy_bone_bolt',
    bone_shieldbearer: 'enemy_ossuary_bash',
    wraith: 'enemy_wraith_blink',
    coffin_brute: 'enemy_coffin_slam',
    necromancer: 'enemy_necro_summon',
  } as Record<string, string>,
  bossAttacks: {
    root_slam: 'boss_root_slam',
    vine_sweep: 'boss_vine_sweep',
    seed_barrage: 'boss_seed_barrage',
    thorn_burst: 'boss_thorn_burst',
    summon_thornlings: 'boss_summon_thornlings',
    rolling_root_charge: 'boss_rolling_charge',
    scepter_slam: 'boss_scepter_slam',
    bone_spear_volley: 'boss_bone_spear_volley',
    call_skeletons: 'boss_call_skeletons',
    orbiter_barrage: 'boss_orbiter_barrage',
    crypt_collapse: 'boss_crypt_collapse',
    spectral_dash: 'boss_spectral_dash',
  } as Record<string, string>,
  bossLifecycle: {
    intro: 'boss_intro',
    phase_roar: 'boss_phase_roar',
    posture_break: 'boss_posture_break',
    death: 'boss_death',
  } as const,
  room: {
    gate: 'room_gate_slam',
    portal: 'room_exit_portal',
    pickup: 'room_pickup_burst',
    hazard: 'room_hazard_cue',
  } as const,
  deathPoof: {
    light: 'death_poof_leaf',
    armored: 'death_poof_rock',
    heavy: 'death_poof_rock',
    spore: 'death_poof_spore',
  },
} as const;

export const VFX_EFFECT_IDS = Object.keys(VFX_EFFECTS);
