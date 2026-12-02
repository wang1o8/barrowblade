import * as THREE from 'three';
import {
  VFX_BEAT_ORDER,
  VFX_EFFECTS,
  getVfxTotalDurationMs,
  type VfxBeatName,
  type VfxEffectSpec,
} from '../../data/vfx';
import { VFX_BLOOM_LAYER, type VfxRenderPipeline } from '../render/rendererSetup';
import { VfxBudgetManager, type VfxBudgetState } from './budget';
import {
  DEPTH_FADE_GLSL,
  makeDepthUniforms,
  type DepthSharedUniforms,
} from './kit/VfxShaders';
import type { VfxTextureAtlas } from './kit/ProceduralVfxTextures';
import { clamp01, easeInQuad, easeOutCubic, easeOutExpo, lerp } from './kit/VfxTimeline';
import type { ParticlePool } from './particlePool';
import {
  createDeathPoofRig,
  createFistComboRig,
  createPerfectDodgeRig,
  createRoomVfxRig,
  createWeaponVfxRig,
  updateDeathPoofRig,
  updateFistComboRig,
  updatePerfectDodgeRig,
  updateRoomVfxRig,
  updateWeaponVfxRig,
  type DeathPoofRig,
  type FistComboRig,
  type PerfectDodgeRig,
  type RoomVfxRig,
  type WeaponVfxRig,
} from './vfxRigs';
import { getRig, type VfxRig } from '../../vfx/core';
import {
  impactVfxRig,
  type ImpactRig,
  type ImpactRigParams,
} from '../../vfx/rigs/common/impact';
import {
  guardHexVfxRig,
  type GuardHexRig,
  type GuardHexRigParams,
} from '../../vfx/rigs/common/guardHex';
import {
  createBramAegisRig,
  createBramDashRig,
  createBramWardRig,
  createLyraFrostNovaRig,
  createLyraPhaseRig,
  createLyraVolleyRig,
  updateBramAegisRig,
  updateBramDashRig,
  updateBramWardRig,
  updateLyraFrostNovaRig,
  updateLyraPhaseRig,
  updateLyraVolleyRig,
  type BramAegisRig,
  type BramDashRig,
  type BramWardRig,
  type LyraFrostNovaRig,
  type LyraPhaseRig,
  type LyraVolleyRig,
} from './heroVfxRigs';
import {
  createEnemyVfxRig,
  updateEnemyVfxRig,
  type EnemyVfxRig,
} from './enemyVfxRigs';
import {
  createBossVfxRig,
  updateBossVfxRig,
  type BossVfxRig,
} from './bossVfxRigs';
import { TelegraphPass, type ParryCueLogEntry } from './telegraphPass';

export interface VfxEventLogEntry {
  effectId: string;
  eventName: string;
  timeSec: number;
  totalMs: number;
  holdMs: number;
  silhouetteId: string;
  beatTimings: string;
}

export function computeGuardBlockTransform(
  playerX: number,
  playerZ: number,
  facingAngle: number,
  hitDirX: number,
  hitDirZ: number
): {
  x: number;
  z: number;
  angle: number;
  plateWorldX: number;
  plateWorldZ: number;
} {
  // hitDir points from attacker to victim; shield faces opposite (-hitDir) toward attacker
  let toAttackerX = -hitDirX;
  let toAttackerZ = -hitDirZ;
  const lenSq = toAttackerX * toAttackerX + toAttackerZ * toAttackerZ;
  if (lenSq < 1e-4) {
    toAttackerX = Math.cos(facingAngle);
    toAttackerZ = Math.sin(facingAngle);
  } else {
    const inv = 1 / Math.sqrt(lenSq);
    toAttackerX *= inv;
    toAttackerZ *= inv;
  }
  const angle = Math.atan2(toAttackerZ, toAttackerX);
  return {
    x: playerX,
    z: playerZ,
    angle,
    plateWorldX: playerX + toAttackerX * 0.8,
    plateWorldZ: playerZ + toAttackerZ * 0.8,
  };
}

interface PooledVfxSlot {
  active: boolean;
  effectId: string;
  spec: VfxEffectSpec;
  elapsedMs: number;
  prevElapsedMs: number;
  totalMs: number;
  currentBeat: VfxBeatName;
  beatIndex: number;
  beatStartsMs: Float64Array;
  beatEndsMs: Float64Array;
  x: number;
  y: number;
  z: number;
  angle: number;
  scale: number;
  colorHex: number;
  loop: boolean;
  parryRigIndex: number;
  impactRigIndex: number;
  guardRigIndex: number;
  dodgeRigIndex: number;
  fistRigIndex: number;
  deathRigIndex: number;
  weaponRigIndex: number;
  bramDashRigIndex: number;
  bramAegisRigIndex: number;
  bramWardRigIndex: number;
  lyraPhaseRigIndex: number;
  lyraVolleyRigIndex: number;
  lyraFrostRigIndex: number;
  enemyRigIndex: number;
  bossRigIndex: number;
  roomRigIndex: number;
}

interface PooledParryRig {
  inUse: boolean;
  root: THREE.Group;
  domeMesh: THREE.Mesh;
  domeMat: THREE.ShaderMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  shardInstanced: THREE.InstancedMesh;
  shardMat: THREE.MeshBasicMaterial;
  shardAngles: Float32Array;
  shardTilts: Float32Array;
}

const MAX_TIMELINE_SLOTS = 24;
const MAX_PARRY_RIGS = 4;
const MAX_IMPACT_RIGS = 6;
const MAX_GUARD_RIGS = 4;
const MAX_DODGE_RIGS = 2;
const MAX_FIST_RIGS = 4;
const MAX_DEATH_RIGS = 6;
const MAX_WEAPON_RIGS = 6;
const MAX_BRAM_DASH_RIGS = 3;
const MAX_BRAM_AEGIS_RIGS = 2;
const MAX_BRAM_WARD_RIGS = 2;
const MAX_LYRA_PHASE_RIGS = 3;
const MAX_LYRA_VOLLEY_RIGS = 2;
const MAX_LYRA_FROST_RIGS = 2;
const MAX_ENEMY_RIGS = 8;
const MAX_BOSS_RIGS = 3;
const MAX_ROOM_RIGS = 4;
const PARRY_SHARD_COUNT = 12;

const _shardDummy = new THREE.Object3D();

export class VfxManager {
  public readonly budget: VfxBudgetManager;
  public readonly telegraphPass: TelegraphPass;
  public readonly poolCapacity = MAX_TIMELINE_SLOTS;

  private readonly slots: PooledVfxSlot[] = [];
  private readonly parryRigs: PooledParryRig[] = [];
  private readonly impactRigs: ImpactRig[] = [];
  private readonly guardRigs: GuardHexRig[] = [];
  private readonly dodgeRigs: PerfectDodgeRig[] = [];
  private readonly fistRigs: FistComboRig[] = [];
  private readonly deathRigs: DeathPoofRig[] = [];
  private readonly weaponRigs: WeaponVfxRig[] = [];
  private readonly bramDashRigs: BramDashRig[] = [];
  private readonly bramAegisRigs: BramAegisRig[] = [];
  private readonly bramWardRigs: BramWardRig[] = [];
  private readonly lyraPhaseRigs: LyraPhaseRig[] = [];
  private readonly lyraVolleyRigs: LyraVolleyRig[] = [];
  private readonly lyraFrostRigs: LyraFrostNovaRig[] = [];
  private readonly enemyRigs: EnemyVfxRig[] = [];
  private readonly bossRigs: BossVfxRig[] = [];
  private readonly roomRigs: RoomVfxRig[] = [];
  private readonly particles: ParticlePool;
  private readonly pipeline: VfxRenderPipeline | null;
  private camera: THREE.Camera | null = null;
  private readonly lastEvents: VfxEventLogEntry[] = [];
  private readonly activeSummaryScratch: string[] = [];
  private readonly impactRigDef: VfxRig<ImpactRigParams, ImpactRig>;
  private readonly guardHexRigDef: VfxRig<GuardHexRigParams, GuardHexRig>;
  private readonly impactParamsScratch: ImpactRigParams = {
    spec: VFX_EFFECTS.impact_light,
    effectId: 'impact_light',
    x: 0,
    y: 0,
    z: 0,
    angle: 0,
    scale: 1,
    colorHex: 0xffe48f,
  };
  private readonly guardHexParamsScratch: GuardHexRigParams = {
    spec: VFX_EFFECTS.guard_block,
    x: 0,
    y: 0,
    z: 0,
    angle: 0,
    scale: 1,
  };

  private simTimeSec = 0;
  private activeCount = 0;
  private activeDrawCalls = 0;
  private cursor = 0;
  private hotPathAllocations = 0;

  constructor(
    scene: THREE.Scene,
    particles: ParticlePool,
    pipeline: VfxRenderPipeline | null,
    atlas: VfxTextureAtlas | null,
    isMobile = false
  ) {
    this.particles = particles;
    this.pipeline = pipeline;
    this.budget = new VfxBudgetManager(isMobile);
    this.telegraphPass = new TelegraphPass(scene);

    const defaultSpec = VFX_EFFECTS.parry;
    for (let i = 0; i < MAX_TIMELINE_SLOTS; i++) {
      this.slots.push({
        active: false,
        effectId: defaultSpec.id,
        spec: defaultSpec,
        elapsedMs: 0,
        prevElapsedMs: -1,
        totalMs: getVfxTotalDurationMs(defaultSpec),
        currentBeat: 'buildup',
        beatIndex: 0,
        beatStartsMs: new Float64Array(5),
        beatEndsMs: new Float64Array(5),
        x: 0,
        y: 0,
        z: 0,
        angle: 0,
        scale: 1,
        colorHex: 0xffd166,
        loop: false,
        parryRigIndex: -1,
        impactRigIndex: -1,
        guardRigIndex: -1,
        dodgeRigIndex: -1,
        fistRigIndex: -1,
        deathRigIndex: -1,
        weaponRigIndex: -1,
        bramDashRigIndex: -1,
        bramAegisRigIndex: -1,
        bramWardRigIndex: -1,
        lyraPhaseRigIndex: -1,
        lyraVolleyRigIndex: -1,
        lyraFrostRigIndex: -1,
        enemyRigIndex: -1,
        bossRigIndex: -1,
        roomRigIndex: -1,
      });
    }

    void impactVfxRig;
    void guardHexVfxRig;
    this.impactRigDef = getRig<ImpactRigParams, ImpactRig>('impact')!;
    this.guardHexRigDef = getRig<GuardHexRigParams, GuardHexRig>('guardHex')!;

    const depthShared: DepthSharedUniforms | null = pipeline?.depthShared ?? null;
    for (let i = 0; i < MAX_PARRY_RIGS; i++) {
      this.parryRigs.push(this.createParryRig(scene, depthShared, atlas));
    }
    for (let i = 0; i < MAX_IMPACT_RIGS; i++) {
      this.impactRigs.push(this.impactRigDef.create(scene));
    }
    for (let i = 0; i < MAX_GUARD_RIGS; i++) {
      this.guardRigs.push(this.guardHexRigDef.create(scene, { depthShared, pipeline }));
    }
    for (let i = 0; i < MAX_DODGE_RIGS; i++) {
      this.dodgeRigs.push(createPerfectDodgeRig(scene));
    }
    for (let i = 0; i < MAX_FIST_RIGS; i++) {
      this.fistRigs.push(createFistComboRig(scene, atlas));
    }
    for (let i = 0; i < MAX_DEATH_RIGS; i++) {
      this.deathRigs.push(createDeathPoofRig(scene));
    }
    for (let i = 0; i < MAX_WEAPON_RIGS; i++) {
      this.weaponRigs.push(createWeaponVfxRig(scene, atlas));
    }
    for (let i = 0; i < MAX_BRAM_DASH_RIGS; i++) {
      this.bramDashRigs.push(createBramDashRig(scene, atlas));
    }
    for (let i = 0; i < MAX_BRAM_AEGIS_RIGS; i++) {
      this.bramAegisRigs.push(createBramAegisRig(scene));
    }
    for (let i = 0; i < MAX_BRAM_WARD_RIGS; i++) {
      this.bramWardRigs.push(createBramWardRig(scene));
    }
    for (let i = 0; i < MAX_LYRA_PHASE_RIGS; i++) {
      this.lyraPhaseRigs.push(createLyraPhaseRig(scene, atlas));
    }
    for (let i = 0; i < MAX_LYRA_VOLLEY_RIGS; i++) {
      this.lyraVolleyRigs.push(createLyraVolleyRig(scene));
    }
    for (let i = 0; i < MAX_LYRA_FROST_RIGS; i++) {
      this.lyraFrostRigs.push(createLyraFrostNovaRig(scene));
    }
    for (let i = 0; i < MAX_ENEMY_RIGS; i++) {
      this.enemyRigs.push(createEnemyVfxRig(scene, atlas));
    }
    for (let i = 0; i < MAX_BOSS_RIGS; i++) {
      this.bossRigs.push(createBossVfxRig(scene, atlas));
    }
    for (let i = 0; i < MAX_ROOM_RIGS; i++) {
      this.roomRigs.push(createRoomVfxRig(scene));
    }
  }

  public setCamera(camera: THREE.Camera): void {
    this.camera = camera;
  }

  private createParryRig(
    scene: THREE.Scene,
    depthShared: DepthSharedUniforms | null,
    atlas: VfxTextureAtlas | null
  ): PooledParryRig {
    const root = new THREE.Group();
    root.visible = false;

    // 1. Non-circular faceted 9-sided dome/crown shell with depth-softened contact rim
    const domeGeo = new THREE.CylinderGeometry(0.32, 1.35, 1.15, 9, 1, true);
    domeGeo.translate(0, 0.575, 0);
    const du = makeDepthUniforms(depthShared);
    const domeMat = new THREE.ShaderMaterial({
      uniforms: {
        ...du,
        tNoise: { value: atlas?.noise ?? null },
        uHasNoise: { value: atlas ? 1.0 : 0.0 },
        uProgress: { value: 0.0 },
        uIntensity: { value: 1.0 },
        uColorOuter: { value: new THREE.Color('#2EE6A6') },
        uColorInner: { value: new THREE.Color('#FFF3D1') },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying float vHeight;
        void main() {
          vUv = uv;
          vHeight = uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        ${DEPTH_FADE_GLSL}
        uniform sampler2D tNoise;
        uniform float uHasNoise;
        uniform float uProgress;
        uniform float uIntensity;
        uniform vec3 uColorOuter;
        uniform vec3 uColorInner;
        varying vec2 vUv;
        varying float vHeight;
        void main() {
          float depthDiff = getSceneDepthDiff();
          float depthFade = smoothstep(0.0, 0.48, depthDiff);
          float contactRim = (1.0 - smoothstep(0.0, 0.32, depthDiff)) * step(0.5, uHasDepth);

          float noiseVal = 0.65;
          if (uHasNoise > 0.5) {
            noiseVal = texture2D(tNoise, vec2(vUv.x * 2.0 + uProgress * 0.4, vUv.y * 1.5 - uProgress * 0.6)).r;
          }

          float band = smoothstep(0.15, 0.85, 1.0 - vHeight + (noiseVal - 0.5) * 0.35);
          vec3 col = mix(uColorOuter, uColorInner, band);
          col += uColorInner * contactRim * 0.65;

          float dissolve = smoothstep(uProgress * 1.15 - 0.25, uProgress * 1.15 + 0.1, noiseVal * 0.7 + (1.0 - vHeight) * 0.35);
          float alpha = clamp((1.0 - vHeight * 0.72) * dissolve * depthFade * uIntensity, 0.0, 1.0);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    const domeMesh = new THREE.Mesh(domeGeo, domeMat);
    domeMesh.raycast = () => {};
    this.pipeline?.registerDepthHiddenObject(domeMesh);
    root.add(domeMesh);

    // 2. Hot HDR faceted core (ONLY this mesh sits on VFX_BLOOM_LAYER)
    const coreGeo = new THREE.OctahedronGeometry(0.45, 0);
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 1.75, 1.15),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.y = 0.85;
    coreMesh.layers.set(VFX_BLOOM_LAYER);
    coreMesh.raycast = () => {};
    root.add(coreMesh);

    // 3. Radial burst of 12 tapered diamond shards (single InstancedMesh draw call)
    const shardGeo = new THREE.ConeGeometry(0.11, 0.56, 4);
    shardGeo.rotateX(Math.PI * 0.5);
    const shardMat = new THREE.MeshBasicMaterial({
      color: 0xffe48f,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const shardInstanced = new THREE.InstancedMesh(shardGeo, shardMat, PARRY_SHARD_COUNT);
    shardInstanced.frustumCulled = false;
    shardInstanced.raycast = () => {};
    const shardAngles = new Float32Array(PARRY_SHARD_COUNT);
    const shardTilts = new Float32Array(PARRY_SHARD_COUNT);
    for (let s = 0; s < PARRY_SHARD_COUNT; s++) {
      shardAngles[s] = (s / PARRY_SHARD_COUNT) * Math.PI * 2 + (s % 2 === 0 ? 0.08 : -0.08);
      shardTilts[s] = s % 2 === 0 ? 0.18 : 0.42;
      _shardDummy.position.set(0, 0, 0);
      _shardDummy.scale.setScalar(0);
      _shardDummy.updateMatrix();
      shardInstanced.setMatrixAt(s, _shardDummy.matrix);
    }
    shardInstanced.instanceMatrix.needsUpdate = true;
    root.add(shardInstanced);

    scene.add(root);
    return {
      inUse: false,
      root,
      domeMesh,
      domeMat,
      coreMesh,
      coreMat,
      shardInstanced,
      shardMat,
      shardAngles,
      shardTilts,
    };
  }

  public trigger(
    effectId: string,
    x: number,
    y: number,
    z: number,
    angle = 0,
    colorHex = 0xffe48f,
    scale = 1.0,
    loop = false,
    eventName = effectId
  ): number {
    const spec = VFX_EFFECTS[effectId];
    if (!spec) return -1;

    const budgetPrio =
      spec.budgetPriority ??
      (spec.category === 'enemies' || spec.category === 'boss'
        ? 'P2'
        : spec.category === 'room'
          ? 'P3'
          : 'P1');
    if (
      !this.budget.canSpawnEffect(
        effectId,
        spec.priority,
        spec.drawCalls,
        spec.minTier,
        budgetPrio
      )
    ) {
      return -1;
    }
    this.budget.drawCallsUsed += spec.drawCalls;

    let slotIndex = -1;
    for (let i = 0; i < MAX_TIMELINE_SLOTS; i++) {
      const idx = (this.cursor + i) % MAX_TIMELINE_SLOTS;
      if (!this.slots[idx].active) {
        slotIndex = idx;
        break;
      }
    }
    if (slotIndex === -1) {
      slotIndex = this.cursor;
      this.releaseSlotVisuals(this.slots[slotIndex]);
    }
    this.cursor = (slotIndex + 1) % MAX_TIMELINE_SLOTS;

    const slot = this.slots[slotIndex];
    slot.active = true;
    slot.effectId = spec.id;
    slot.spec = spec;
    slot.elapsedMs = 0;
    slot.prevElapsedMs = -1;
    slot.currentBeat = 'buildup';
    slot.beatIndex = 0;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.angle = angle;
    slot.scale = scale;
    slot.colorHex = colorHex;
    slot.loop = loop;

    let acc = 0;
    for (let b = 0; b < 5; b++) {
      const dur = spec.beats[VFX_BEAT_ORDER[b]].durationMs;
      slot.beatStartsMs[b] = acc;
      acc += dur;
      slot.beatEndsMs[b] = acc;
    }
    slot.totalMs = acc;

    slot.parryRigIndex = -1;
    slot.impactRigIndex = -1;
    slot.guardRigIndex = -1;
    slot.dodgeRigIndex = -1;
    slot.fistRigIndex = -1;
    slot.deathRigIndex = -1;
    slot.weaponRigIndex = -1;
    slot.bramDashRigIndex = -1;
    slot.bramAegisRigIndex = -1;
    slot.bramWardRigIndex = -1;
    slot.lyraPhaseRigIndex = -1;
    slot.lyraVolleyRigIndex = -1;
    slot.lyraFrostRigIndex = -1;
    slot.enemyRigIndex = -1;
    slot.bossRigIndex = -1;
    slot.roomRigIndex = -1;

    if (spec.id === 'parry') {
      slot.parryRigIndex = this.claimRig(this.parryRigs, x, y, z, angle, scale);
    } else if (
      spec.id === 'impact_light' ||
      spec.id === 'impact_medium' ||
      spec.id === 'impact_heavy' ||
      spec.id === 'impact_crit'
    ) {
      const idx = this.claimRig(this.impactRigs, x, y, z, angle, scale);
      slot.impactRigIndex = idx;
      if (idx >= 0) {
        this.impactParamsScratch.spec = spec;
        this.impactParamsScratch.effectId = spec.id;
        this.impactParamsScratch.x = x;
        this.impactParamsScratch.y = y;
        this.impactParamsScratch.z = z;
        this.impactParamsScratch.angle = angle;
        this.impactParamsScratch.scale = scale;
        this.impactParamsScratch.colorHex = colorHex;
        this.impactRigDef.play(this.impactRigs[idx], this.impactParamsScratch);
      }
    } else if (spec.id === 'guard_block') {
      const idx = this.claimRig(this.guardRigs, x, y, z, angle, scale);
      slot.guardRigIndex = idx;
      if (idx >= 0) {
        this.guardHexParamsScratch.spec = spec;
        this.guardHexParamsScratch.x = x;
        this.guardHexParamsScratch.y = y;
        this.guardHexParamsScratch.z = z;
        this.guardHexParamsScratch.angle = angle;
        this.guardHexParamsScratch.scale = scale;
        this.guardHexRigDef.play(this.guardRigs[idx], this.guardHexParamsScratch);
      }
    } else if (spec.id === 'perfect_dodge') {
      slot.dodgeRigIndex = this.claimRig(this.dodgeRigs, x, y, z, angle, scale);
    } else if (
      spec.id === 'fist_jab' ||
      spec.id === 'fist_cross' ||
      spec.id === 'fist_uppercut'
    ) {
      slot.fistRigIndex = this.claimRig(this.fistRigs, x, y, z, angle, scale);
    } else if (
      spec.id === 'death_poof_leaf' ||
      spec.id === 'death_poof_rock' ||
      spec.id === 'death_poof_spore'
    ) {
      slot.deathRigIndex = this.claimRig(this.deathRigs, x, y, z, angle, scale);
    } else if (spec.category === 'weapons') {
      slot.weaponRigIndex = this.claimRig(this.weaponRigs, x, y, z, angle, scale);
    } else if (spec.id === 'bram_dash' || spec.id === 'bram_backstep') {
      slot.bramDashRigIndex = this.claimRig(this.bramDashRigs, x, y, z, angle, scale);
    } else if (spec.id === 'bram_q') {
      slot.bramAegisRigIndex = this.claimRig(this.bramAegisRigs, x, y, z, angle, scale);
    } else if (spec.id === 'bram_e') {
      slot.bramWardRigIndex = this.claimRig(this.bramWardRigs, x, y, z, angle, scale);
    } else if (spec.id === 'lyra_dash' || spec.id === 'lyra_backstep') {
      slot.lyraPhaseRigIndex = this.claimRig(this.lyraPhaseRigs, x, y, z, angle, scale);
    } else if (spec.id === 'lyra_q') {
      slot.lyraVolleyRigIndex = this.claimRig(this.lyraVolleyRigs, x, y, z, angle, scale);
    } else if (spec.id === 'lyra_e') {
      slot.lyraFrostRigIndex = this.claimRig(this.lyraFrostRigs, x, y, z, angle, scale);
    } else if (spec.category === 'enemies' || (spec.category === 'crypt' && spec.id.startsWith('enemy_'))) {
      slot.enemyRigIndex = this.claimRig(this.enemyRigs, x, y, z, angle, scale);
    } else if (spec.category === 'boss' || (spec.category === 'crypt' && spec.id.startsWith('boss_'))) {
      slot.bossRigIndex = this.claimRig(this.bossRigs, x, y, z, angle, scale);
    } else if (spec.category === 'room' || spec.category === 'crypt') {
      slot.roomRigIndex = this.claimRig(this.roomRigs, x, y, z, angle, scale);
    }

    this.recordEvent(spec, eventName);
    return slotIndex;
  }

  private claimRig<T extends { inUse: boolean; root: THREE.Group }>(
    pool: T[],
    x: number,
    y: number,
    z: number,
    angle: number,
    scale: number
  ): number {
    for (let r = 0; r < pool.length; r++) {
      if (!pool[r].inUse) {
        pool[r].inUse = true;
        pool[r].root.visible = true;
        pool[r].root.position.set(x, y, z);
        pool[r].root.rotation.y = -angle;
        pool[r].root.scale.setScalar(scale);
        return r;
      }
    }
    return -1;
  }

  private recordEvent(spec: VfxEffectSpec, eventName: string): void {
    const b = spec.beats;
    const timingStr = `${b.buildup.durationMs}/${b.telegraph.durationMs}/${b.hold.durationMs}/${b.hit.durationMs}/${b.aftermath.durationMs}ms`;
    if (this.lastEvents.length >= 20) {
      this.lastEvents.shift();
    }
    this.lastEvents.push({
      effectId: spec.id,
      eventName,
      timeSec: Number(this.simTimeSec.toFixed(2)),
      totalMs: getVfxTotalDurationMs(spec),
      holdMs: b.hold.durationMs,
      silhouetteId: spec.silhouetteId,
      beatTimings: timingStr,
    });
  }

  private releaseSlotVisuals(slot: PooledVfxSlot): void {
    if (slot.parryRigIndex >= 0) {
      this.parryRigs[slot.parryRigIndex].inUse = false;
      this.parryRigs[slot.parryRigIndex].root.visible = false;
      slot.parryRigIndex = -1;
    }
    if (slot.impactRigIndex >= 0) {
      this.impactRigs[slot.impactRigIndex].inUse = false;
      this.impactRigs[slot.impactRigIndex].root.visible = false;
      slot.impactRigIndex = -1;
    }
    if (slot.guardRigIndex >= 0) {
      this.guardRigs[slot.guardRigIndex].inUse = false;
      this.guardRigs[slot.guardRigIndex].root.visible = false;
      slot.guardRigIndex = -1;
    }
    if (slot.dodgeRigIndex >= 0) {
      this.dodgeRigs[slot.dodgeRigIndex].inUse = false;
      this.dodgeRigs[slot.dodgeRigIndex].root.visible = false;
      slot.dodgeRigIndex = -1;
    }
    if (slot.fistRigIndex >= 0) {
      this.fistRigs[slot.fistRigIndex].inUse = false;
      this.fistRigs[slot.fistRigIndex].root.visible = false;
      slot.fistRigIndex = -1;
    }
    if (slot.deathRigIndex >= 0) {
      this.deathRigs[slot.deathRigIndex].inUse = false;
      this.deathRigs[slot.deathRigIndex].root.visible = false;
      slot.deathRigIndex = -1;
    }
    if (slot.weaponRigIndex >= 0) {
      this.weaponRigs[slot.weaponRigIndex].inUse = false;
      this.weaponRigs[slot.weaponRigIndex].root.visible = false;
      slot.weaponRigIndex = -1;
    }
    if (slot.bramDashRigIndex >= 0) {
      this.bramDashRigs[slot.bramDashRigIndex].inUse = false;
      this.bramDashRigs[slot.bramDashRigIndex].root.visible = false;
      slot.bramDashRigIndex = -1;
    }
    if (slot.bramAegisRigIndex >= 0) {
      this.bramAegisRigs[slot.bramAegisRigIndex].inUse = false;
      this.bramAegisRigs[slot.bramAegisRigIndex].root.visible = false;
      slot.bramAegisRigIndex = -1;
    }
    if (slot.bramWardRigIndex >= 0) {
      this.bramWardRigs[slot.bramWardRigIndex].inUse = false;
      this.bramWardRigs[slot.bramWardRigIndex].root.visible = false;
      slot.bramWardRigIndex = -1;
    }
    if (slot.lyraPhaseRigIndex >= 0) {
      this.lyraPhaseRigs[slot.lyraPhaseRigIndex].inUse = false;
      this.lyraPhaseRigs[slot.lyraPhaseRigIndex].root.visible = false;
      slot.lyraPhaseRigIndex = -1;
    }
    if (slot.lyraVolleyRigIndex >= 0) {
      this.lyraVolleyRigs[slot.lyraVolleyRigIndex].inUse = false;
      this.lyraVolleyRigs[slot.lyraVolleyRigIndex].root.visible = false;
      slot.lyraVolleyRigIndex = -1;
    }
    if (slot.lyraFrostRigIndex >= 0) {
      this.lyraFrostRigs[slot.lyraFrostRigIndex].inUse = false;
      this.lyraFrostRigs[slot.lyraFrostRigIndex].root.visible = false;
      slot.lyraFrostRigIndex = -1;
    }
    if (slot.enemyRigIndex >= 0) {
      this.enemyRigs[slot.enemyRigIndex].inUse = false;
      this.enemyRigs[slot.enemyRigIndex].root.visible = false;
      slot.enemyRigIndex = -1;
    }
    if (slot.bossRigIndex >= 0) {
      this.bossRigs[slot.bossRigIndex].inUse = false;
      this.bossRigs[slot.bossRigIndex].root.visible = false;
      slot.bossRigIndex = -1;
    }
    if (slot.roomRigIndex >= 0) {
      this.roomRigs[slot.roomRigIndex].inUse = false;
      this.roomRigs[slot.roomRigIndex].root.visible = false;
      slot.roomRigIndex = -1;
    }
    slot.active = false;
  }

  public clearAll(): void {
    for (let i = 0; i < MAX_TIMELINE_SLOTS; i++) {
      if (this.slots[i].active) {
        this.releaseSlotVisuals(this.slots[i]);
      }
    }
    this.activeCount = 0;
    this.activeDrawCalls = 0;
    this.budget.drawCallsUsed = 0;
  }

  /**
   * Advances all active 5-beat timelines using unscaled dt so VFX stay alive
   * during combat hitstop freeze frames. Zero heap allocations.
   */
  public update(dtSec: number, frameMs = dtSec * 1000): void {
    const dtMs = Math.max(0, dtSec * 1000);
    this.simTimeSec += dtSec;

    let count = 0;
    const p0Calls =
      this.telegraphPass.getTelegraphDrawCalls() +
      this.telegraphPass.getParryCueDrawCalls();
    let p1Calls = this.particles.getActiveCount() > 0 ? 1 : 0;
    let p2Calls = 0;
    let p3Calls = 0;

    for (let i = 0; i < MAX_TIMELINE_SLOTS; i++) {
      const slot = this.slots[i];
      if (!slot.active) continue;

      slot.prevElapsedMs = slot.elapsedMs;
      slot.elapsedMs += dtMs;

      if (slot.elapsedMs >= slot.totalMs) {
        if (slot.loop) {
          slot.elapsedMs = slot.elapsedMs % Math.max(1, slot.totalMs);
          slot.prevElapsedMs = -1;
        } else {
          this.releaseSlotVisuals(slot);
          continue;
        }
      }

      // Resolve current beat
      let bIdx = 4;
      for (let b = 0; b < 5; b++) {
        if (slot.elapsedMs < slot.beatEndsMs[b]) {
          bIdx = b;
          break;
        }
      }
      const prevBeatIdx = slot.beatIndex;
      slot.beatIndex = bIdx;
      slot.currentBeat = VFX_BEAT_ORDER[bIdx];

      // Anticipation ground dust puff for fist_uppercut
      if (
        slot.effectId === 'fist_uppercut' &&
        bIdx === 0 &&
        slot.prevElapsedMs < 0
      ) {
        this.particles.spawnBurst(
          slot.x,
          0.08,
          slot.z,
          slot.angle,
          4,
          0xd8c8ae,
          2.2,
          0.75 * this.budget.particleSizeScale
        );
      }

      // Trigger particle bursts on entering 'hit' beat
      if (bIdx === 3 && (prevBeatIdx < 3 || slot.prevElapsedMs < 0)) {
        const pCount = Math.max(
          1,
          Math.round(slot.spec.particles * this.budget.particleCountScale)
        );
        const pSize = 0.9 * this.budget.particleSizeScale;
        this.particles.spawnBurst(
          slot.x,
          slot.y + 0.7,
          slot.z,
          slot.angle,
          pCount,
          slot.colorHex,
          5.6,
          pSize
        );
      }

      const slotCalls = this.updateSlotVisuals(slot, dtSec);
      const prio =
        slot.spec.budgetPriority ??
        (slot.spec.category === 'enemies' || slot.spec.category === 'boss'
          ? 'P2'
          : slot.spec.category === 'room'
            ? 'P3'
            : 'P1');
      if (prio === 'P0') {
        // P0 handled by telegraphPass
      } else if (prio === 'P2') {
        p2Calls += slotCalls;
      } else if (prio === 'P3') {
        p3Calls += slotCalls;
      } else {
        p1Calls += slotCalls;
      }

      count += 1;
    }

    const totalDrawCalls = p0Calls + p1Calls + p2Calls + p3Calls;
    this.activeCount = count;
    this.activeDrawCalls = totalDrawCalls;
    this.budget.beginFrame(totalDrawCalls, frameMs, p0Calls, p1Calls, p2Calls, p3Calls);
  }

  private updateSlotVisuals(slot: PooledVfxSlot, dtSec = 0): number {
    const bIdx = slot.beatIndex;
    const bStart = slot.beatStartsMs[bIdx];
    const bDur = Math.max(1, slot.beatEndsMs[bIdx] - bStart);
    const localT = clamp01((slot.elapsedMs - bStart) / bDur);
    const globalT = clamp01(slot.elapsedMs / Math.max(1, slot.totalMs));

    if (slot.parryRigIndex >= 0) {
      this.updateParryRig(slot, this.parryRigs[slot.parryRigIndex]);
      return slot.spec.drawCalls;
    }
    if (slot.impactRigIndex >= 0) {
      this.impactRigDef.update(
        this.impactRigs[slot.impactRigIndex],
        slot.elapsedMs,
        dtSec
      );
      return slot.spec.drawCalls;
    }
    if (slot.guardRigIndex >= 0) {
      this.guardHexRigDef.update(
        this.guardRigs[slot.guardRigIndex],
        slot.elapsedMs,
        dtSec
      );
      return slot.spec.drawCalls;
    }
    if (slot.dodgeRigIndex >= 0) {
      updatePerfectDodgeRig(
        this.dodgeRigs[slot.dodgeRigIndex],
        bIdx,
        localT,
        this.pipeline,
        this.camera,
        slot.x,
        slot.y,
        slot.z
      );
      return slot.spec.drawCalls;
    }
    if (slot.fistRigIndex >= 0) {
      updateFistComboRig(
        this.fistRigs[slot.fistRigIndex],
        slot.effectId,
        bIdx,
        localT,
        globalT,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    if (slot.deathRigIndex >= 0) {
      updateDeathPoofRig(
        this.deathRigs[slot.deathRigIndex],
        slot.effectId,
        bIdx,
        localT,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    if (slot.weaponRigIndex >= 0) {
      updateWeaponVfxRig(
        this.weaponRigs[slot.weaponRigIndex],
        slot.effectId,
        bIdx,
        localT,
        globalT,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    if (slot.bramDashRigIndex >= 0) {
      updateBramDashRig(
        this.bramDashRigs[slot.bramDashRigIndex],
        slot.effectId === 'bram_backstep',
        bIdx,
        localT,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    if (slot.bramAegisRigIndex >= 0) {
      updateBramAegisRig(
        this.bramAegisRigs[slot.bramAegisRigIndex],
        bIdx,
        localT,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    if (slot.bramWardRigIndex >= 0) {
      updateBramWardRig(
        this.bramWardRigs[slot.bramWardRigIndex],
        bIdx,
        localT,
        globalT,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    if (slot.lyraPhaseRigIndex >= 0) {
      updateLyraPhaseRig(
        this.lyraPhaseRigs[slot.lyraPhaseRigIndex],
        slot.effectId === 'lyra_backstep',
        bIdx,
        localT,
        globalT,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    if (slot.lyraVolleyRigIndex >= 0) {
      updateLyraVolleyRig(
        this.lyraVolleyRigs[slot.lyraVolleyRigIndex],
        bIdx,
        localT,
        globalT,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    if (slot.lyraFrostRigIndex >= 0) {
      updateLyraFrostNovaRig(
        this.lyraFrostRigs[slot.lyraFrostRigIndex],
        bIdx,
        localT,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    if (slot.enemyRigIndex >= 0) {
      updateEnemyVfxRig(
        this.enemyRigs[slot.enemyRigIndex],
        slot.effectId,
        bIdx,
        localT,
        globalT,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    if (slot.bossRigIndex >= 0) {
      updateBossVfxRig(
        this.bossRigs[slot.bossRigIndex],
        slot.effectId,
        bIdx,
        localT,
        globalT,
        slot.scale,
        this.pipeline,
        this.camera,
        this.budget.tier !== 'low',
        slot.x,
        slot.y,
        slot.z
      );
      return slot.spec.drawCalls;
    }
    if (slot.roomRigIndex >= 0) {
      updateRoomVfxRig(
        this.roomRigs[slot.roomRigIndex],
        slot.effectId,
        bIdx,
        localT,
        globalT,
        slot.colorHex,
        slot.scale
      );
      return slot.spec.drawCalls;
    }
    return 0;
  }

  public stepExactMs(deltaMs: number): void {
    for (let i = 0; i < MAX_TIMELINE_SLOTS; i++) {
      const slot = this.slots[i];
      if (!slot.active) continue;
      slot.prevElapsedMs = slot.elapsedMs;
      slot.elapsedMs =
        ((slot.elapsedMs + deltaMs) % Math.max(1, slot.totalMs) + slot.totalMs) %
        Math.max(1, slot.totalMs);

      let bIdx = 4;
      for (let b = 0; b < 5; b++) {
        if (slot.elapsedMs < slot.beatEndsMs[b]) {
          bIdx = b;
          break;
        }
      }
      slot.beatIndex = bIdx;
      slot.currentBeat = VFX_BEAT_ORDER[bIdx];

      this.updateSlotVisuals(slot, deltaMs / 1000);
    }
  }

  private updateParryRig(slot: PooledVfxSlot, rig: PooledParryRig): void {
    const bIdx = slot.beatIndex;
    const bStart = slot.beatStartsMs[bIdx];
    const bDur = Math.max(1, slot.beatEndsMs[bIdx] - bStart);
    const localT = clamp01((slot.elapsedMs - bStart) / bDur);
    const globalT = clamp01(slot.elapsedMs / Math.max(1, slot.totalMs));

    rig.domeMat.uniforms.uProgress.value = globalT;

    if (bIdx === 0) {
      // Beat 1: buildup — tight inward gather
      const s = lerp(0.25, 0.55, easeInQuad(localT));
      rig.domeMesh.scale.set(s, s * 0.8, s);
      rig.domeMat.uniforms.uIntensity.value = lerp(0.3, 0.7, localT);
      rig.coreMesh.scale.setScalar(lerp(0.25, 0.75, localT));
      rig.coreMat.opacity = 0.85;
      rig.shardInstanced.visible = false;
    } else if (bIdx === 1) {
      // Beat 2: telegraph — converging rim before snap
      const s = lerp(0.55, 0.42, localT);
      rig.domeMesh.scale.set(s, 0.9, s);
      rig.domeMat.uniforms.uIntensity.value = 0.95;
      rig.coreMesh.scale.setScalar(lerp(0.75, 1.05, localT));
      rig.coreMat.opacity = 1.0;
      rig.shardInstanced.visible = false;
    } else if (bIdx === 2) {
      // Beat 3: hold (50-110ms) — compressed hot core locked at apex
      rig.domeMesh.scale.set(0.42, 1.05, 0.42);
      rig.domeMat.uniforms.uIntensity.value = 1.15;
      rig.coreMesh.scale.setScalar(1.28);
      rig.coreMat.opacity = 1.0;
      rig.shardInstanced.visible = false;
    } else if (bIdx === 3) {
      // Beat 4: hit — explosive faceted dome + 12 radial shard burst (no Y swirl)
      const expand = easeOutExpo(localT);
      const xz = lerp(0.45, 2.25, expand);
      const y = lerp(1.05, 1.55, easeOutCubic(localT));
      rig.domeMesh.scale.set(xz, y, xz);
      rig.domeMesh.rotation.y = 0;
      rig.domeMat.uniforms.uIntensity.value = lerp(1.25, 0.7, localT);

      rig.coreMesh.scale.setScalar(lerp(1.4, 0.35, expand));
      rig.coreMat.opacity = lerp(1.0, 0.25, localT);

      rig.shardInstanced.visible = true;
      rig.shardMat.opacity = lerp(1.0, 0.65, localT);
      const dist = lerp(0.35, 2.55, expand);
      for (let s = 0; s < PARRY_SHARD_COUNT; s++) {
        const ang = rig.shardAngles[s];
        const tilt = rig.shardTilts[s];
        _shardDummy.position.set(
          Math.cos(ang) * dist,
          0.72 + Math.sin(tilt) * dist * 0.42,
          Math.sin(ang) * dist
        );
        _shardDummy.rotation.set(-tilt, -ang + Math.PI * 0.5, 0);
        const sc = lerp(1.25, 0.75, localT);
        _shardDummy.scale.set(sc, sc, sc * 1.45);
        _shardDummy.updateMatrix();
        rig.shardInstanced.setMatrixAt(s, _shardDummy.matrix);
      }
      rig.shardInstanced.instanceMatrix.needsUpdate = true;
    } else {
      // Beat 5: aftermath — cooling embers & dissolving dome
      const fade = 1.0 - easeOutCubic(localT);
      rig.domeMesh.scale.set(lerp(2.25, 2.6, localT), lerp(1.55, 0.85, localT), lerp(2.25, 2.6, localT));
      rig.domeMat.uniforms.uIntensity.value = fade * 0.65;
      rig.coreMesh.scale.setScalar(Math.max(0.01, 0.35 * fade));
      rig.coreMat.opacity = fade * 0.25;

      rig.shardInstanced.visible = fade > 0.05;
      rig.shardMat.opacity = fade * 0.65;
      const dist = lerp(2.55, 3.15, localT);
      for (let s = 0; s < PARRY_SHARD_COUNT; s++) {
        const ang = rig.shardAngles[s];
        const tilt = rig.shardTilts[s];
        _shardDummy.position.set(
          Math.cos(ang) * dist,
          Math.max(0.12, 0.72 + Math.sin(tilt) * dist * 0.42 - localT * 0.55),
          Math.sin(ang) * dist
        );
        _shardDummy.rotation.set(-tilt, -ang + Math.PI * 0.5, 0);
        _shardDummy.scale.setScalar(Math.max(0.01, 0.75 * fade));
        _shardDummy.updateMatrix();
        rig.shardInstanced.setMatrixAt(s, _shardDummy.matrix);
      }
      rig.shardInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  public getActiveDrawCalls(): number {
    return this.activeDrawCalls;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public getActiveSlotInfo(index = 0): {
    active: boolean;
    effectId: string;
    elapsedMs: number;
    totalMs: number;
    currentBeat: VfxBeatName;
    beatIndex: number;
  } | null {
    for (let i = 0; i < MAX_TIMELINE_SLOTS; i++) {
      const slot = this.slots[i];
      if (!slot.active) continue;
      if (index === 0) {
        return {
          active: true,
          effectId: slot.effectId,
          elapsedMs: slot.elapsedMs,
          totalMs: slot.totalMs,
          currentBeat: slot.currentBeat,
          beatIndex: slot.beatIndex,
        };
      }
      index--;
    }
    return null;
  }

  public getActiveEffectsSummary(): string[] {
    this.activeSummaryScratch.length = 0;
    for (let i = 0; i < MAX_TIMELINE_SLOTS; i++) {
      const s = this.slots[i];
      if (s.active) {
        this.activeSummaryScratch.push(`${s.effectId} (${s.currentBeat})`);
      }
    }
    return this.activeSummaryScratch;
  }

  public getLast10Events(): VfxEventLogEntry[] {
    return this.lastEvents;
  }

  public getBudgetState(): VfxBudgetState {
    return this.budget.getSnapshot();
  }

  public runStressTestBurst(): void {
    this.clearAll();
    this.trigger('impact_medium', -1.2, 0.85, -0.5, 0.3, 0xffe48f, 1.0);
    this.trigger('impact_medium', 1.2, 0.85, -0.5, -0.3, 0xc8a97e, 1.0);
    this.trigger('impact_crit', 0, 0.9, -1.2, 0, 0xffb830, 1.0);
    this.trigger('weapon_sword_slash', 0, 0, 0.4, -Math.PI / 2, 0xe0a43b, 1.0);
    this.trigger('lyra_e', 0, 0, 0, 0, 0xb8f6ff, 1.0);
    this.trigger('bram_dash', -0.5, 0, 0.8, -Math.PI / 2, 0x2f7cf6, 1.0);
    this.trigger('parry', 0.5, 0, 0.8, 0, 0xffe48f, 1.0);
    this.update(0.016, 16.6);
  }

  public getParryCueLog(): ParryCueLogEntry[] {
    return this.telegraphPass.getParryCueLog();
  }

  public runBossStressTestBurst(): void {
    this.clearAll();
    this.telegraphPass.beginFrame(this.simTimeSec);
    this.telegraphPass.pushCircle(0, 0, 3.4, 0.85, 90);
    this.telegraphPass.pushLine(-2, -1, 0.3, 5.0, 1.2, 0.9, 60);
    this.telegraphPass.pushCone(2, 1, -2.5, 2.5, 1.4, 0.92, 80);
    this.telegraphPass.pushParryCue('boss_stress', 0, 1.6, 0, 80, this.simTimeSec);
    this.telegraphPass.commit();
    this.budget.drawCallsUsed =
      this.telegraphPass.getTelegraphDrawCalls() +
      this.telegraphPass.getParryCueDrawCalls();

    this.trigger('boss_root_slam', 0, 0, 0, 0, 0x6e4a32, 1.0);
    this.trigger('enemy_moss_claw', -2, 0, 1, 0.4, 0x56c74c, 1.0);
    this.trigger('enemy_spore_pod', 2, 0, 1, -0.4, 0x9e6bff, 1.0);
    this.trigger('enemy_bramble_ram', -2, 0, -1.5, 0.8, 0xc8a97e, 1.0);
    this.trigger('enemy_bark_bash', 2, 0, -1.5, -0.8, 0x8c6239, 1.0);
    this.trigger('lyra_e', 0, 0, 1.2, 0, 0xb8f6ff, 1.0);
    this.trigger('bram_dash', -0.8, 0, 1.5, -Math.PI / 2, 0x2f7cf6, 1.0);
    this.trigger('impact_medium', 0.5, 0.8, 0.2, 0, 0xffe48f, 1.0);
    this.trigger('impact_crit', -0.5, 0.8, 0.2, 0, 0xffb830, 1.0);
    this.update(0.016, 16.6);
  }

  public getHotPathAllocations(): number {
    return this.hotPathAllocations;
  }

  public runZeroAllocCheck(iterations = 100): number {
    const origPush = Array.prototype.push;
    let allocs = 0;
    Array.prototype.push = function (...args: unknown[]) {
      allocs += 1;
      return origPush.apply(this, args);
    };
    const beforeSlots = this.slots.length;
    const beforeRigs = this.parryRigs.length;
    try {
      for (let i = 0; i < iterations; i++) {
        this.update(0.016, 16.6);
      }
    } finally {
      Array.prototype.push = origPush;
    }
    if (this.slots.length !== beforeSlots || this.parryRigs.length !== beforeRigs) {
      allocs += 1;
    }
    this.hotPathAllocations = allocs;
    return allocs;
  }

  public dispose(): void {
    for (const rig of this.parryRigs) {
      this.pipeline?.unregisterDepthHiddenObject(rig.domeMesh);
      rig.domeMesh.geometry.dispose();
      rig.domeMat.dispose();
      rig.coreMesh.geometry.dispose();
      rig.coreMat.dispose();
      rig.shardInstanced.geometry.dispose();
      rig.shardMat.dispose();
    }
    for (const rig of this.impactRigs) {
      this.impactRigDef.dispose(rig);
    }
    for (const rig of this.guardRigs) {
      this.guardHexRigDef.dispose(rig, { pipeline: this.pipeline });
    }
    for (const rig of this.dodgeRigs) {
      rig.streakMesh.geometry.dispose();
      rig.streakMat.dispose();
    }
    for (const rig of this.fistRigs) {
      rig.jabLines.geometry.dispose();
      rig.jabMat.dispose();
      rig.crossRibbon.geometry.dispose();
      rig.crossMat.dispose();
      rig.uppercutChevrons.geometry.dispose();
      rig.uppercutMat.dispose();
      rig.uppercutChips.geometry.dispose();
      rig.uppercutChipMat.dispose();
      rig.core.geometry.dispose();
      rig.coreMat.dispose();
    }
    for (const rig of this.deathRigs) {
      rig.chunks.geometry.dispose();
      rig.chunkMat.dispose();
      rig.puff.geometry.dispose();
      rig.puffMat.dispose();
    }
    for (const rig of this.weaponRigs) {
      rig.swordRibbon.geometry.dispose();
      rig.swordMat.dispose();
      rig.spearNeedle.geometry.dispose();
      rig.spearMat.dispose();
      rig.spearSpeedLines.geometry.dispose();
      rig.spearLineMat.dispose();
      rig.hammerFissures.geometry.dispose();
      rig.hammerFissureMat.dispose();
      rig.hammerShards.geometry.dispose();
      rig.hammerShardMat.dispose();
      rig.pistolTracer.geometry.dispose();
      rig.pistolTracerMat.dispose();
      rig.staffThorns.geometry.dispose();
      rig.staffThornMat.dispose();
      rig.core.geometry.dispose();
      rig.coreMat.dispose();
    }
    for (const rig of this.bramDashRigs) {
      rig.skidTrails.geometry.dispose();
      rig.skidMat.dispose();
      rig.sideChips.geometry.dispose();
      rig.chipMat.dispose();
      rig.speedLines.geometry.dispose();
      rig.speedMat.dispose();
    }
    for (const rig of this.bramAegisRigs) {
      rig.leftHand.geometry.dispose();
      rig.handMat.dispose();
      rig.sigilMesh.geometry.dispose();
      rig.sigilMat.dispose();
      rig.rockShards.geometry.dispose();
      rig.rockMat.dispose();
      rig.core.geometry.dispose();
      rig.coreMat.dispose();
    }
    for (const rig of this.bramWardRigs) {
      rig.chainRings.geometry.dispose();
      rig.chainMat.dispose();
      rig.core.geometry.dispose();
      rig.coreMat.dispose();
    }
    for (const rig of this.lyraPhaseRigs) {
      rig.discMesh.geometry.dispose();
      rig.discMat.dispose();
      rig.streakMesh.geometry.dispose();
      rig.streakMat.dispose();
      rig.coreMesh.geometry.dispose();
      rig.coreMat.dispose();
    }
    for (const rig of this.lyraVolleyRigs) {
      rig.orbs.geometry.dispose();
      rig.orbMat.dispose();
      rig.ribbons.geometry.dispose();
      rig.ribbonMat.dispose();
    }
    for (const rig of this.lyraFrostRigs) {
      rig.spikes.geometry.dispose();
      rig.spikeMat.dispose();
      rig.frostDecal.geometry.dispose();
      rig.frostDecalMat.dispose();
      rig.core.geometry.dispose();
      rig.coreMat.dispose();
    }
    for (const rig of this.enemyRigs) {
      rig.clawSlashes.geometry.dispose();
      rig.clawMat.dispose();
      rig.chunks.geometry.dispose();
      rig.chunkMat.dispose();
      rig.puffDome.geometry.dispose();
      rig.puffMat.dispose();
      rig.blastDisc.geometry.dispose();
      rig.blastMat.dispose();
      rig.sigil.geometry.dispose();
      rig.sigilMat.dispose();
      rig.core.geometry.dispose();
      rig.coreMat.dispose();
    }
    for (const rig of this.bossRigs) {
      rig.pillars.geometry.dispose();
      rig.pillarMat.dispose();
      rig.vineSegments.geometry.dispose();
      rig.vineMat.dispose();
      rig.seeds.geometry.dispose();
      rig.seedMat.dispose();
      rig.hookedThorns.geometry.dispose();
      rig.thornMat.dispose();
      rig.core.geometry.dispose();
      rig.coreMat.dispose();
    }
    for (const rig of this.roomRigs) {
      rig.pillarMesh.geometry.dispose();
      rig.pillarMat.dispose();
      rig.motes.geometry.dispose();
      rig.moteMat.dispose();
    }
    this.telegraphPass.dispose();
  }
}
