import { FIXED_DT, triggerSlowMo } from '../../core/time';
import { BOSSES } from '../../data/bosses';
import { ENEMIES } from '../../data/enemies';
import { EVENT_TO_VFX } from '../../data/vfx';
import type { SimStepResult } from '../../game/simulation';
import { triggerCameraShake } from '../../systems/combat/feel';
import { getCurrentRunRoomNode } from '../../systems/dungeon';
import { computeGuardBlockTransform } from '../../systems/vfx/vfxManager';
import type { EngineContext } from '../context';

/** Push active dummy, enemy, boss, and VFXLab telegraphs into the unified TelegraphPass. */
export function syncUnifiedTelegraphs(ctx: EngineContext): void {
  const tp = ctx.vfxManager.telegraphPass;
  tp.beginFrame(ctx.time.elapsedReal);

  if (ctx.mode === 'vfxlab') {
    const p = ctx.vfxLabTelegraphScrub;
    if (p > 0.005) {
      const remMs = (1 - p) * 600;
      if (ctx.vfxLabTelegraphShape === 'circle') {
        tp.pushCircle(0, 0, 2.4, p, remMs);
      } else if (ctx.vfxLabTelegraphShape === 'line') {
        tp.pushLine(0, 0, 0, 4.5, 1.3, p, remMs);
      } else {
        tp.pushCone(0, 0, 0, 3.0, Math.PI * 0.55, p, remMs);
      }
      if (remMs <= 120) {
        tp.pushParryCue('vfxlab_dummy', 0.4, 1.1, 0, remMs, ctx.time.elapsedReal);
      }
    }
    tp.commit();
    return;
  }

  for (const d of ctx.world.dummies) {
    if (d.attacksWithTelegraph && d.aiState === 'telegraph') {
      const dur = Math.max(0.01, d.telegraphDuration);
      const p = Math.max(0, Math.min(1, 1 - d.aiTimer / dur));
      const remMs = Math.max(0, d.aiTimer * 1000);
      tp.pushCircle(d.x, d.z, 2.3, p, remMs);
      if (remMs <= 120) {
        tp.pushParryCue(d.id, d.x, 1.35, d.z, remMs, ctx.world.simTimeSec);
      }
    }
  }

  for (const e of ctx.world.enemies) {
    if (e.aiState === 'windup') {
      const def = ENEMIES[e.archetypeId];
      const atk =
        def.attackList.find((a) => a.id === e.activeAttackId) ?? def.attackList[0];
      const dur = Math.max(0.01, e.telegraphDuration);
      const p = Math.max(0, Math.min(1, 1 - e.aiTimer / dur));
      const remMs = Math.max(0, e.aiTimer * 1000);
      if (e.telegraphShape === 'circle') {
        tp.pushCircle(e.x, e.z, atk.widthOrAngle, p, remMs);
      } else if (e.telegraphShape === 'line') {
        tp.pushLine(e.x, e.z, e.telegraphAngle, atk.range, atk.widthOrAngle * 2, p, remMs);
      } else {
        tp.pushCone(
          e.x,
          e.z,
          e.telegraphAngle,
          atk.range,
          (atk.widthOrAngle * Math.PI) / 180,
          p,
          remMs
        );
      }
      if (remMs <= 120 && e.telegraphShape !== 'circle') {
        tp.pushParryCue(
          e.id,
          e.x + Math.cos(e.telegraphAngle) * 0.55,
          1.05,
          e.z + Math.sin(e.telegraphAngle) * 0.55,
          remMs,
          ctx.world.simTimeSec
        );
      }
    }
  }

  const b = ctx.world.boss;
  if (
    b &&
    b.state === 'attack' &&
    (b.beat === 'telegraph' || b.beat === 'hold' || ctx.toggles.showTelegraphs)
  ) {
    const def = BOSSES[b.defId] ?? BOSSES.bramble_warden;
    const atk = b.activeAttackId ? def.attacks[b.activeAttackId] : null;
    const dur = Math.max(0.01, (atk?.beats.telegraphMs ?? 680) / 1000);
    const remMs = b.beat === 'hold' ? 60 : Math.max(0, b.beatTimer * 1000);
    const p = b.beat === 'hold' ? 1.0 : Math.max(0, Math.min(1, 1 - b.beatTimer / dur));
    if (b.telegraphZones.length > 0) {
      for (const z of b.telegraphZones) {
        tp.pushCircle(z.x, z.z, z.radius, p, remMs);
      }
    } else if (atk) {
      if (atk.telegraphShape === 'line') {
        tp.pushLine(b.x, b.z, b.telegraphAngle, atk.range, atk.widthOrAngle * 2, p, remMs);
      } else if (atk.telegraphShape === 'cone') {
        tp.pushCone(
          b.x,
          b.z,
          b.telegraphAngle,
          atk.range,
          (atk.widthOrAngle * Math.PI) / 180,
          p,
          remMs
        );
      }
    }
    if (
      (b.beat === 'hold' || remMs <= 120) &&
      atk &&
      (atk.id === 'root_slam' ||
        atk.id === 'vine_sweep' ||
        atk.id === 'seed_barrage' ||
        atk.id === 'rolling_root_charge')
    ) {
      tp.pushParryCue(
        b.id,
        b.x + Math.cos(b.telegraphAngle) * 1.35,
        1.75,
        b.z + Math.sin(b.telegraphAngle) * 1.35,
        remMs,
        ctx.world.simTimeSec
      );
    }
  }

  tp.commit();
}

/** Dispatch SFX, VFX, particles, camera shake, slow-mo, and floating text for one fixed sim step. */
export function emitStepSimFeedback(
  ctx: EngineContext,
  res: SimStepResult
): boolean {
  const player = ctx.world.player;
  let hudDirty = false;

  if (res.weaponSwapped || res.weaponPickedUp) {
    ctx.sfx.playWeaponSwap();
    hudDirty = true;
  }

  if (res.skillTriggered) {
    const sk = res.skillTriggered;
    ctx.sfx.playSkillCast(sk.slot, sk.characterId);
    const heroMap = EVENT_TO_VFX.heroes[sk.characterId] ?? EVENT_TO_VFX.heroes.cobalt_warden;
    const skillVfxId = sk.slot === 'Q' ? heroMap.q : heroMap.e;
    const skillColor =
      sk.skillId === 'frost_nova'
        ? 0xb8f6ff
        : sk.skillId === 'aegis_slam'
          ? 0x2f7cf6
          : 0x4ce8ff;
    ctx.vfxManager.trigger(skillVfxId, sk.x, 0, sk.z, sk.angle, skillColor, 1.0);
    if (sk.skillId === 'aegis_slam') {
      triggerCameraShake(ctx.shake, 0.68, 0, 1, ctx.tuners.fovPunchDeg);
    } else if (sk.skillId === 'frost_nova') {
      triggerCameraShake(ctx.shake, 0.45, 0, 1, 1.2);
    }
    hudDirty = true;
  }

  if (res.dashStarted) {
    const isPhase = res.dashStarted.mechanic === 'phase_step';
    const isBackstep = player.dashDirMode === 'BACKSTEP';
    const heroMap = EVENT_TO_VFX.heroes[player.characterId] ?? EVENT_TO_VFX.heroes.cobalt_warden;
    const dashVfxId = isBackstep ? heroMap.backstep : heroMap.dash;
    ctx.sfx.playDash(isPhase);
    ctx.vfxManager.trigger(
      dashVfxId,
      res.dashStarted.x,
      0,
      res.dashStarted.z,
      res.dashStarted.angle,
      isPhase ? 0x62f2ff : 0x2f7cf6,
      1.0
    );
    hudDirty = true;
  }

  if (res.afterimageSpawned && player.characterId === 'cobalt_warden') {
    ctx.combatVfx.spawnAfterimage(
      res.afterimageSpawned.x,
      res.afterimageSpawned.z,
      res.afterimageSpawned.facingAngle,
      res.afterimageSpawned.colorHex
    );
  }

  if (res.steppedFoot) {
    ctx.sfx.playFootstep();
    ctx.particles.spawnBurst(
      player.x,
      0.1,
      player.z,
      player.facingAngle + Math.PI,
      2,
      0xd8d2c0,
      1.6,
      0.65
    );
  }

  if (res.strikeHitWindowOpened) {
    const ev = res.strikeHitWindowOpened;
    ctx.sfx.playWeaponSwing(ev.archetype, ev.stepIndex);
    hudDirty = true;
  }

  if (res.telegraphStarted) {
    ctx.sfx.playTelegraphCue();
  }

  if (res.dummyRespawned) {
    ctx.particles.spawnBurst(
      res.dummyRespawned.x,
      0.5,
      res.dummyRespawned.z,
      0,
      8,
      0xb9d4b0,
      3.4,
      0.85
    );
  }

  for (const hit of res.hitsDealt) {
    ctx.sfx.playHitImpact(hit.stepIndex, hit.isCrit, hit.weightClass);
    triggerCameraShake(
      ctx.shake,
      hit.shakeTrauma,
      hit.dirX,
      hit.dirZ,
      hit.fovPunchDeg
    );

    const isFinisher = hit.stepIndex >= 2;
    const hitVfxId = hit.isCrit
      ? EVENT_TO_VFX.hitTier.crit
      : hit.hitstopMs >= 80
        ? EVENT_TO_VFX.hitTier.heavy
        : hit.hitstopMs >= 45
          ? EVENT_TO_VFX.hitTier.medium
          : EVENT_TO_VFX.hitTier.light;
    const weightColor =
      hit.weightClass === 'armored'
        ? 0xd1dfee
        : hit.weightClass === 'heavy'
          ? 0xc8a97e
          : 0x72d665;
    const hitColor = hit.isCounter ? 0x4ce8ff : hit.isCrit ? 0xffb830 : weightColor;
    const hitAngle = Math.atan2(hit.dirZ, hit.dirX);
    ctx.vfxManager.trigger(hitVfxId, hit.x, 0.85, hit.z, hitAngle, hitColor, 1.0);

    if (hit.killed) {
      const deathVfxId =
        hit.weightClass === 'heavy' || hit.weightClass === 'armored'
          ? EVENT_TO_VFX.deathPoof.heavy
          : hit.targetName.toLowerCase().includes('spore')
            ? EVENT_TO_VFX.deathPoof.spore
            : EVENT_TO_VFX.deathPoof.light;
      ctx.vfxManager.trigger(deathVfxId, hit.x, 0, hit.z, hitAngle, weightColor, 1.0);
    }

    const dmgColor = hit.isCounter
      ? '#4CE8FF'
      : hit.isCrit
      ? '#FFB830'
      : hit.weightClass === 'armored'
      ? '#D1DFEE'
      : '#FFF3D1';

    const dmgLabel = hit.isCrit
      ? `${hit.damage}!`
      : hit.isCounter
      ? `${hit.damage}*`
      : `${hit.damage}`;

    ctx.combatVfx.spawnDamageNumber({
      x: hit.x,
      y: 1.75,
      z: hit.z,
      text: dmgLabel,
      color: dmgColor,
      scale: hit.isCrit ? 1.4 : isFinisher ? 1.25 : 1.0,
    });
    hudDirty = true;
  }

  if (res.defenseEvent) {
    const def = res.defenseEvent;
    if (def.outcome === 'parry') {
      triggerSlowMo(
        ctx.time,
        ctx.tuners.parrySlowMoScale,
        ctx.tuners.parrySlowMoDurationMs / 1000
      );
      ctx.sfx.playParrySuccess();
      triggerCameraShake(ctx.shake, 0.62, def.dirX, def.dirZ, ctx.tuners.fovPunchDeg);
      ctx.vfxManager.trigger('parry', def.x, 0, def.z, Math.atan2(def.dirZ, def.dirX), 0xffe48f, 1.0);
      ctx.combatVfx.spawnDamageNumber({
        x: def.x,
        y: 2.05,
        z: def.z,
        text: 'Parry!',
        color: '#4CE8FF',
        scale: 1.45,
      });
    } else if (def.outcome === 'perfect_dodge') {
      triggerSlowMo(
        ctx.time,
        ctx.tuners.perfectDodgeSlowMoScale,
        ctx.tuners.perfectDodgeSlowMoDurationMs / 1000
      );
      ctx.sfx.playDash(true);
      ctx.vfxManager.trigger(
        EVENT_TO_VFX.defense.perfect_dodge,
        def.x,
        0,
        def.z,
        Math.atan2(def.dirZ, def.dirX),
        0x4ce8ff,
        1.0
      );
      ctx.combatVfx.spawnDamageNumber({
        x: def.x,
        y: 1.95,
        z: def.z,
        text: 'Perfect Dodge',
        color: '#8CFFA8',
        scale: 1.25,
      });
    } else if (def.outcome === 'guard') {
      ctx.sfx.playGuardBlock();
      triggerCameraShake(ctx.shake, 0.28, def.dirX, def.dirZ, 0);
      const guardXform = computeGuardBlockTransform(
        player.x,
        player.z,
        player.facingAngle,
        def.dirX,
        def.dirZ
      );
      ctx.vfxManager.trigger(
        EVENT_TO_VFX.defense.guard_block,
        guardXform.x,
        0,
        guardXform.z,
        guardXform.angle,
        0x56ff8c,
        1.0,
        false,
        'GUARD_BLOCK'
      );
      ctx.combatVfx.spawnDamageNumber({
        x: def.x,
        y: 1.85,
        z: def.z,
        text: `Block -${def.damageTaken}`,
        color: '#9CC8F8',
        scale: 1.0,
      });
    } else if (def.outcome === 'hit') {
      ctx.sfx.playHitImpact(1, false, 'medium');
      triggerCameraShake(ctx.shake, 0.48, def.dirX, def.dirZ, 1.1);
      ctx.vfxManager.trigger(
        EVENT_TO_VFX.hitTier.light,
        def.x,
        0.85,
        def.z,
        Math.atan2(def.dirZ, def.dirX),
        0xff5a5a,
        1.0,
        false,
        'PLAYER_HIT'
      );
      ctx.combatVfx.spawnDamageNumber({
        x: def.x,
        y: 1.9,
        z: def.z,
        text: `-${def.damageTaken}`,
        color: '#FF5A5A',
        scale: 1.15,
      });
    }
    hudDirty = true;
  }

  for (const sp of res.enemySpawned) {
    ctx.sfx.playEnemySpawnPoof();
    const spawnVfxId =
      sp.archetypeId === 'thorn_sprite'
        ? EVENT_TO_VFX.enemies.thorn_sprite
        : EVENT_TO_VFX.deathPoof.light;
    ctx.vfxManager.trigger(
      spawnVfxId,
      sp.x,
      0,
      sp.z,
      0,
      0x72d665,
      1.0,
      false,
      'ENEMY_SPAWN'
    );
    hudDirty = true;
  }

  for (const blk of res.shieldBlockedHits) {
    ctx.sfx.playShieldBlock();
    const enemy = ctx.world.enemies.find((en) => en.id === blk.enemyId);
    if (enemy && enemy.shieldBrokenTimer > 0) {
      ctx.vfxManager.trigger(
        EVENT_TO_VFX.enemies.guard_break,
        blk.x,
        0,
        blk.z,
        enemy.facingAngle,
        0xffe066,
        1.0,
        false,
        'SHIELD_GUARD_BREAK'
      );
    } else {
      ctx.vfxManager.trigger(
        EVENT_TO_VFX.hitTier.light,
        blk.x,
        0.85,
        blk.z,
        0,
        0x9cc8f8,
        0.85,
        false,
        'ENEMY_SHIELD_CHIP'
      );
    }
    ctx.combatVfx.spawnDamageNumber({
      x: blk.x,
      y: 1.85,
      z: blk.z,
      text: 'Blocked!',
      color: '#9CC8F8',
      scale: 1.05,
    });
    hudDirty = true;
  }

  for (const exp of res.explosionsDetonated) {
    ctx.sfx.playExplosion();
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.enemies.puffball_bomber,
      exp.x,
      0,
      exp.z,
      0,
      0x8ce650,
      1.0,
      false,
      'PUFFBALL_EXPLODE'
    );
    triggerCameraShake(ctx.shake, 0.68, 0, 1, 1.4);
    hudDirty = true;
  }

  for (const e of ctx.world.enemies) {
    const prev = ctx.enemyPrevStates.get(e.id);
    if (prev !== 'windup' && e.aiState === 'windup' && e.archetypeId !== 'puffball_bomber') {
      const enemyVfxId = EVENT_TO_VFX.enemies[e.archetypeId];
      if (enemyVfxId) {
        ctx.vfxManager.trigger(
          enemyVfxId,
          e.x,
          0,
          e.z,
          e.telegraphAngle,
          0x8ce650,
          1.0,
          false,
          `ENEMY_${e.archetypeId.toUpperCase()}`
        );
      }
    }
    ctx.enemyPrevStates.set(e.id, e.aiState);
  }

  for (const pk of res.pickupsCollected) {
    ctx.sfx.playPickup(pk.kind);
    const pkColor =
      pk.kind === 'coin'
        ? 0xffe066
        : pk.kind === 'energy_orb'
          ? 0x4ce8ff
          : 0x56ff8c;
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.room.pickup,
      pk.x,
      0.5,
      pk.z,
      0,
      pkColor,
      1.0,
      false,
      'PICKUP_COLLECT'
    );
    ctx.combatVfx.spawnDamageNumber({
      x: pk.x,
      y: 1.5,
      z: pk.z,
      text: pk.kind === 'coin' ? '+5 Gold' : pk.kind === 'energy_orb' ? '+25 Energy' : '+1 Hp',
      color: pk.kind === 'coin' ? '#FFE066' : pk.kind === 'energy_orb' ? '#4CE8FF' : '#56FF8C',
      scale: 1.0,
    });
    hudDirty = true;
  }

  if (res.gateStateChanged) {
    ctx.roomVisual.setGatesLocked(res.gateStateChanged.locked);
    ctx.sfx.playGateSlam(res.gateStateChanged.locked);
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.room.gate,
      0,
      0,
      0,
      0,
      res.gateStateChanged.locked ? 0xff7b4a : 0x56ff8c,
      1.0,
      false,
      'ROOM_GATE'
    );
    hudDirty = true;
  }

  if (res.waveStarted) {
    ctx.sfx.playEnemySpawnPoof();
    hudDirty = true;
  }

  for (const hz of res.hazardHits) {
    ctx.sfx.playHitImpact(1, false, 'light');
    triggerCameraShake(ctx.shake, 0.42, hz.dirX, hz.dirZ, 0.8);
    const hazardVfxId =
      hz.kind === 'spike_floor'
        ? 'crypt_spike_floor'
        : hz.kind === 'collapsing_tile'
        ? 'crypt_tile_collapse'
        : EVENT_TO_VFX.room.hazard;
    ctx.vfxManager.trigger(
      hazardVfxId,
      hz.x,
      0,
      hz.z,
      0,
      hz.kind === 'poison_spore' ? 0x9eff5a : hz.kind === 'spike_floor' ? 0xe8dfca : 0xff5a5a,
      1.0,
      false,
      'HAZARD_HIT'
    );
    ctx.combatVfx.spawnDamageNumber({
      x: hz.x,
      y: 1.9,
      z: hz.z,
      text: hz.respawnedFromPit ? 'Pit -1' : `-${hz.damage}`,
      color: hz.kind === 'poison_spore' ? '#9EFF5A' : '#FF5A5A',
      scale: 1.1,
    });
    hudDirty = true;
  }

  for (const dh of res.destructibleHits) {
    ctx.sfx.playHitImpact(dh.broken ? 2 : 0, false, 'medium');
    ctx.particles.spawnBurst(
      dh.x,
      0.7,
      dh.z,
      0,
      dh.broken ? 14 : 6,
      0xc9a36b,
      dh.broken ? 5.8 : 3.5,
      dh.broken ? 1.1 : 0.8
    );
    ctx.combatVfx.spawnDamageNumber({
      x: dh.x,
      y: 1.4,
      z: dh.z,
      text: dh.broken ? 'Smash!' : `${dh.damage}`,
      color: '#F4B43A',
      scale: dh.broken ? 1.15 : 0.9,
    });
    hudDirty = true;
  }

  if (res.armorBroke) {
    ctx.sfx.playArmorBreak();
    ctx.combatVfx.spawnDamageNumber({
      x: player.x,
      y: 2.1,
      z: player.z,
      text: 'Armor Break!',
      color: '#85BDFC',
      scale: 1.2,
    });
    hudDirty = true;
  }

  if (res.bossPhaseChanged) {
    ctx.sfx.playGateSlam(true);
    triggerCameraShake(ctx.shake, 0.85, 0, 1, 2.2);
    if (ctx.world.boss) {
      ctx.vfxManager.trigger(
        EVENT_TO_VFX.bossLifecycle.phase_roar,
        ctx.world.boss.x,
        0,
        ctx.world.boss.z,
        0,
        0x63c75a,
        1.0,
        false,
        'BOSS_PHASE_ROAR'
      );
      ctx.combatVfx.spawnDamageNumber({
        x: ctx.world.boss.x,
        y: 3.2,
        z: ctx.world.boss.z,
        text: `Phase ${res.bossPhaseChanged}!`,
        color: '#FF7B4A',
        scale: 1.5,
      });
    }
    hudDirty = true;
  }

  if (res.bossBreakTriggered && ctx.world.boss) {
    ctx.sfx.playParrySuccess();
    triggerSlowMo(ctx.time, 0.25, 0.28);
    triggerCameraShake(ctx.shake, 0.88, 0, 1, 2.4);
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.bossLifecycle.posture_break,
      ctx.world.boss.x,
      0,
      ctx.world.boss.z,
      0,
      0xffe066,
      1.0,
      false,
      'BOSS_POSTURE_BREAK'
    );
    ctx.combatVfx.spawnDamageNumber({
      x: ctx.world.boss.x,
      y: 3.4,
      z: ctx.world.boss.z,
      text: 'BREAK! +50% DMG',
      color: '#FFE066',
      scale: 1.55,
    });
    hudDirty = true;
  }

  if (res.bossDeathStarted && ctx.world.boss) {
    triggerSlowMo(ctx.time, 0.22, 0.65);
    triggerCameraShake(ctx.shake, 0.95, 0, 1, 2.6);
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.bossLifecycle.death,
      ctx.world.boss.x,
      0,
      ctx.world.boss.z,
      0,
      0xffe066,
      1.0,
      false,
      'BOSS_DEATH'
    );
    ctx.sfx.playExplosion();
    hudDirty = true;
  }

  if (ctx.world.boss && ctx.world.boss.state === 'attack' && ctx.world.boss.activeAttackId) {
    const b = ctx.world.boss;
    const attackId = b.activeAttackId;
    if (attackId) {
      const atkKey = `${attackId}:${b.beat}`;
      if (b.beat === 'buildup' && ctx.bossPrevAttackKey !== atkKey) {
        const bossVfxId = EVENT_TO_VFX.bossAttacks[attackId];
        if (bossVfxId) {
          const tx = b.telegraphZones[0]?.x ?? b.x;
          const tz = b.telegraphZones[0]?.z ?? b.z;
          ctx.vfxManager.trigger(
            bossVfxId,
            tx,
            0,
            tz,
            b.telegraphAngle,
            0x6e4a32,
            1.0,
            false,
            `BOSS_${attackId.toUpperCase()}`
          );
        }
      }
      ctx.bossPrevAttackKey = atkKey;
    }
  } else {
    ctx.bossPrevAttackKey = '';
  }

  if (res.bossDefeated) {
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.room.portal,
      0,
      0,
      -3.2,
      0,
      0x3ce09b,
      1.2,
      false,
      'BOSS_EXIT_PORTAL'
    );
    hudDirty = true;
  }

  if (ctx.currentRoom.biomeId === 'crypt_catacombs') {
    ctx.cryptAmbientTimer -= FIXED_DT;
    if (ctx.cryptAmbientTimer <= 0) {
      ctx.cryptAmbientTimer = 1.6;
      const rx = (Math.random() - 0.5) * ctx.currentRoom.halfWidth * 1.4;
      const rz = (Math.random() - 0.5) * ctx.currentRoom.halfDepth * 1.4;
      ctx.vfxManager.trigger('crypt_dust_motes', rx, 0.8, rz, 0, 0x9aa4c2, 1.0, false, 'CRYPT_AMBIENT');
      ctx.vfxManager.trigger('crypt_candle_glow', rx * 0.7, 1.2, rz * 0.7, 0, 0xffb347, 1.0, false, 'CRYPT_CANDLE');
      ctx.vfxManager.trigger('crypt_pebbles', -rx * 0.5, 2.2, -rz * 0.5, 0, 0x5b6275, 1.0, false, 'CRYPT_PEBBLE');
    }
  }

  if (res.roomCleared) {
    if (!ctx.inSandboxRoom && !ctx.run.inHub) {
      getCurrentRunRoomNode(ctx.run).cleared = true;
    }
    ctx.sfx.playRoomClearFanfare();
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.room.portal,
      player.x,
      0,
      player.z,
      0,
      0x56ff8c,
      1.0,
      false,
      'ROOM_CLEAR'
    );
    hudDirty = true;
  }

  return hudDirty;
}
