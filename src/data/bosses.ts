import type { BiomeId } from './biomes';
import type { EnemyArchetypeId } from './enemies';
import type { RoomHazardZone } from './rooms';

export type BossAttackKind =
  | 'circle_aoe'
  | 'cone_sweep'
  | 'ring_barrage'
  | 'thorn_burst'
  | 'summon'
  | 'line_charge'
  | 'bone_spear_volley'
  | 'crypt_collapse';

export type BossTelegraphShape = 'circle' | 'line' | 'cone';

export interface BossAttackBeatSpec {
  buildupMs: number;
  /** Minimum 600ms for big boss attacks */
  telegraphMs: number;
  /** Brief anticipation hold between telegraph and hit (50-110ms) */
  holdMs: number;
  hitMs: number;
  aftermathMs: number;
}

export interface BossAttackSpec {
  id: string;
  name: string;
  kind: BossAttackKind;
  telegraphShape: BossTelegraphShape;
  beats: BossAttackBeatSpec;
  damage: number;
  knockback: number;
  range: number;
  widthOrAngle: number;
  projectileCount?: number;
  projectileSpeed?: number;
  dashSpeed?: number;
  summonArchetypeId?: EnemyArchetypeId;
  summonCount?: number;
  parryPostureBonus: number;
}

export interface BossPhaseSpec {
  phaseNumber: 1 | 2 | 3;
  hpThresholdPct: number;
  attackIds: readonly string[];
  cadenceMultiplier: number;
  orbiters?: number;
  hazards: readonly RoomHazardZone[];
}

export interface BossDefinition {
  id: string;
  name: string;
  title: string;
  biomeId: BiomeId;
  maxHp: number;
  maxPosture: number;
  postureDrainPerSec: number;
  breakDurationSec: number;
  breakDamageMultiplier: number;
  radius: number;
  speed: number;
  introDurationSec: number;
  phaseRoarDurationSec: number;
  minRecoveryMs: number;
  colors: {
    bark: string;
    throne: string;
    crown: string;
    eyeGlow: string;
    accent: string;
  };
  attacks: Record<string, BossAttackSpec>;
  phases: readonly [BossPhaseSpec, BossPhaseSpec, BossPhaseSpec];
}

export const BOSSES: Record<string, BossDefinition> = {
  bramble_warden: {
    id: 'bramble_warden',
    name: 'Bramble Throne',
    title: 'Treant-King of the Mossy Ruins',
    biomeId: 'mossy_forest',
    maxHp: 3200,
    maxPosture: 100,
    postureDrainPerSec: 6.0,
    breakDurationSec: 3.0,
    breakDamageMultiplier: 1.5,
    radius: 1.65,
    speed: 2.5,
    introDurationSec: 1.6,
    phaseRoarDurationSec: 1.5,
    minRecoveryMs: 850,
    colors: {
      bark: '#6E4A32',
      throne: '#52473B',
      crown: '#4E7D44',
      eyeGlow: '#FFE066',
      accent: '#FF7B4A',
    },
    attacks: {
      root_slam: {
        id: 'root_slam',
        name: 'Root Slam',
        kind: 'circle_aoe',
        telegraphShape: 'circle',
        beats: {
          buildupMs: 180,
          telegraphMs: 740,
          holdMs: 85,
          hitMs: 140,
          aftermathMs: 920,
        },
        damage: 2,
        knockback: 11.5,
        range: 3.4,
        widthOrAngle: 3.4,
        parryPostureBonus: 28,
      },
      vine_sweep: {
        id: 'vine_sweep',
        name: 'Vine Sweep',
        kind: 'cone_sweep',
        telegraphShape: 'cone',
        beats: {
          buildupMs: 160,
          telegraphMs: 680,
          holdMs: 75,
          hitMs: 160,
          aftermathMs: 880,
        },
        damage: 1,
        knockback: 9.0,
        range: 4.8,
        widthOrAngle: 135,
        parryPostureBonus: 26,
      },
      seed_barrage: {
        id: 'seed_barrage',
        name: 'Seed Barrage',
        kind: 'ring_barrage',
        telegraphShape: 'circle',
        beats: {
          buildupMs: 200,
          telegraphMs: 650,
          holdMs: 65,
          hitMs: 120,
          aftermathMs: 950,
        },
        damage: 1,
        knockback: 5.5,
        range: 14.0,
        widthOrAngle: 3.0,
        projectileCount: 10,
        projectileSpeed: 9.8,
        parryPostureBonus: 18,
      },
      thorn_burst: {
        id: 'thorn_burst',
        name: 'Thorn Burst',
        kind: 'thorn_burst',
        telegraphShape: 'circle',
        beats: {
          buildupMs: 180,
          telegraphMs: 720,
          holdMs: 90,
          hitMs: 140,
          aftermathMs: 900,
        },
        damage: 1,
        knockback: 8.0,
        range: 2.3,
        widthOrAngle: 2.3,
        parryPostureBonus: 24,
      },
      summon_thornlings: {
        id: 'summon_thornlings',
        name: 'Briar Call',
        kind: 'summon',
        telegraphShape: 'circle',
        beats: {
          buildupMs: 220,
          telegraphMs: 640,
          holdMs: 70,
          hitMs: 120,
          aftermathMs: 1050,
        },
        damage: 0,
        knockback: 0,
        range: 2.8,
        widthOrAngle: 2.8,
        summonArchetypeId: 'thorn_sprite',
        summonCount: 2,
        parryPostureBonus: 0,
      },
      rolling_root_charge: {
        id: 'rolling_root_charge',
        name: 'Rolling Root Charge',
        kind: 'line_charge',
        telegraphShape: 'line',
        beats: {
          buildupMs: 200,
          telegraphMs: 760,
          holdMs: 95,
          hitMs: 440,
          aftermathMs: 950,
        },
        damage: 2,
        knockback: 13.0,
        range: 12.5,
        widthOrAngle: 1.5,
        dashSpeed: 19.0,
        parryPostureBonus: 34,
      },
    },
    phases: [
      {
        phaseNumber: 1,
        hpThresholdPct: 1.0,
        attackIds: ['root_slam', 'vine_sweep', 'seed_barrage'],
        cadenceMultiplier: 1.0,
        hazards: [],
      },
      {
        phaseNumber: 2,
        hpThresholdPct: 0.66,
        attackIds: ['root_slam', 'vine_sweep', 'seed_barrage', 'thorn_burst', 'summon_thornlings'],
        cadenceMultiplier: 0.9,
        hazards: [
          { id: 'boss_thorn_w', kind: 'thorn_vines', x: -5.2, z: 0, radius: 1.5 },
          { id: 'boss_thorn_e', kind: 'thorn_vines', x: 5.2, z: 0, radius: 1.5 },
        ],
      },
      {
        phaseNumber: 3,
        hpThresholdPct: 0.33,
        attackIds: [
          'root_slam',
          'vine_sweep',
          'seed_barrage',
          'thorn_burst',
          'rolling_root_charge',
        ],
        cadenceMultiplier: 0.78,
        hazards: [
          { id: 'boss_thorn_w', kind: 'thorn_vines', x: -5.2, z: 0, radius: 1.5 },
          { id: 'boss_thorn_e', kind: 'thorn_vines', x: 5.2, z: 0, radius: 1.5 },
          { id: 'boss_spore_nw', kind: 'poison_spore', x: -10.8, z: -7.5, radius: 2.2 },
          { id: 'boss_spore_ne', kind: 'poison_spore', x: 10.8, z: -7.5, radius: 2.2 },
          { id: 'boss_spore_sw', kind: 'poison_spore', x: -10.8, z: 7.5, radius: 2.2 },
          { id: 'boss_spore_se', kind: 'poison_spore', x: 10.8, z: 7.5, radius: 2.2 },
        ],
      },
    ],
  },
  ossuary_king: {
    id: 'ossuary_king',
    name: 'Bone Regent',
    title: 'Sovereign of the Crypt Catacombs',
    biomeId: 'crypt_catacombs',
    // Tuned for ~90-120s at ~40-45 effective player DPS (including Phase 2 orbiter DR break)
    maxHp: 4000,
    maxPosture: 110,
    postureDrainPerSec: 5.5,
    breakDurationSec: 3.2,
    breakDamageMultiplier: 1.5,
    radius: 1.68,
    speed: 2.65,
    introDurationSec: 1.6,
    phaseRoarDurationSec: 1.5,
    minRecoveryMs: 850,
    colors: {
      bark: '#E8DFCA',
      throne: '#4D5263',
      crown: '#FFB347',
      eyeGlow: '#66F2FF',
      accent: '#76F7B4',
    },
    attacks: {
      scepter_slam: {
        id: 'scepter_slam',
        name: 'Scepter Slam',
        kind: 'cone_sweep',
        telegraphShape: 'cone',
        beats: {
          buildupMs: 180,
          telegraphMs: 680,
          holdMs: 85,
          hitMs: 160,
          aftermathMs: 880,
        },
        damage: 2,
        knockback: 10.5,
        range: 4.9,
        widthOrAngle: 120,
        parryPostureBonus: 28,
      },
      bone_spear_volley: {
        id: 'bone_spear_volley',
        name: 'Bone Spear Volley',
        kind: 'bone_spear_volley',
        telegraphShape: 'line',
        beats: {
          buildupMs: 180,
          telegraphMs: 700,
          holdMs: 80,
          hitMs: 220,
          aftermathMs: 920,
        },
        damage: 1,
        knockback: 6.5,
        range: 13.5,
        widthOrAngle: 0.9,
        projectileCount: 3,
        projectileSpeed: 13.5,
        parryPostureBonus: 20,
      },
      call_skeletons: {
        id: 'call_skeletons',
        name: 'Ossuary Call',
        kind: 'summon',
        telegraphShape: 'circle',
        beats: {
          buildupMs: 200,
          telegraphMs: 640,
          holdMs: 75,
          hitMs: 120,
          aftermathMs: 980,
        },
        damage: 0,
        knockback: 0,
        range: 2.8,
        widthOrAngle: 2.8,
        summonArchetypeId: 'skeleton_grunt',
        summonCount: 2,
        parryPostureBonus: 0,
      },
      orbiter_barrage: {
        id: 'orbiter_barrage',
        name: 'Skull Wisp Barrage',
        kind: 'ring_barrage',
        telegraphShape: 'circle',
        beats: {
          buildupMs: 180,
          telegraphMs: 650,
          holdMs: 75,
          hitMs: 140,
          aftermathMs: 900,
        },
        damage: 1,
        knockback: 5.5,
        range: 14.0,
        widthOrAngle: 2.8,
        projectileCount: 6,
        projectileSpeed: 9.2,
        parryPostureBonus: 22,
      },
      crypt_collapse: {
        id: 'crypt_collapse',
        name: 'Crypt Collapse',
        kind: 'crypt_collapse',
        telegraphShape: 'circle',
        beats: {
          buildupMs: 200,
          telegraphMs: 750,
          holdMs: 90,
          hitMs: 150,
          aftermathMs: 950,
        },
        damage: 1,
        knockback: 7.5,
        range: 3.0,
        widthOrAngle: 3.0,
        parryPostureBonus: 24,
      },
      spectral_dash: {
        id: 'spectral_dash',
        name: 'Spectral Dash',
        kind: 'line_charge',
        telegraphShape: 'line',
        beats: {
          buildupMs: 180,
          telegraphMs: 720,
          holdMs: 90,
          hitMs: 420,
          aftermathMs: 920,
        },
        damage: 2,
        knockback: 12.5,
        range: 13.0,
        widthOrAngle: 1.45,
        dashSpeed: 20.5,
        parryPostureBonus: 34,
      },
    },
    phases: [
      {
        phaseNumber: 1,
        hpThresholdPct: 1.0,
        attackIds: ['scepter_slam', 'bone_spear_volley', 'call_skeletons'],
        cadenceMultiplier: 1.0,
        hazards: [],
      },
      {
        phaseNumber: 2,
        hpThresholdPct: 0.66,
        attackIds: ['scepter_slam', 'bone_spear_volley', 'orbiter_barrage', 'call_skeletons'],
        cadenceMultiplier: 0.9,
        orbiters: 3,
        hazards: [
          { id: 'crypt_boss_spike_w', kind: 'spike_floor', x: -5.4, z: 0, radius: 1.5 },
          { id: 'crypt_boss_spike_e', kind: 'spike_floor', x: 5.4, z: 0, radius: 1.5 },
        ],
      },
      {
        phaseNumber: 3,
        hpThresholdPct: 0.33,
        attackIds: ['scepter_slam', 'bone_spear_volley', 'crypt_collapse', 'spectral_dash'],
        cadenceMultiplier: 0.78,
        hazards: [
          { id: 'crypt_boss_spike_w', kind: 'spike_floor', x: -5.4, z: 0, radius: 1.5 },
          { id: 'crypt_boss_spike_e', kind: 'spike_floor', x: 5.4, z: 0, radius: 1.5 },
          { id: 'crypt_collapse_nw', kind: 'collapsing_tile', x: -7.5, z: -5.2, radius: 1.45 },
          { id: 'crypt_collapse_ne', kind: 'collapsing_tile', x: 7.5, z: -5.2, radius: 1.45 },
          { id: 'crypt_collapse_sw', kind: 'collapsing_tile', x: -7.5, z: 5.2, radius: 1.45 },
          { id: 'crypt_collapse_se', kind: 'collapsing_tile', x: 7.5, z: 5.2, radius: 1.45 },
        ],
      },
    ],
  },
};
