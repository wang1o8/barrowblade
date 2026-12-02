import * as THREE from 'three';
import { EVENT_TO_VFX } from '../../data/vfx';
import { WEAPONS } from '../../data/weapons';
import { getActiveWeaponId } from '../../game/simulation';
import type { EngineContext } from '../context';

const _vfxAnchorTmp = new THREE.Vector3();

/** Sync player mesh/rig state (preview mode during character select, gameplay rig otherwise). */
export function syncPlayerVisual(
  ctx: EngineContext,
  alpha: number,
  realDt: number
): void {
  if (ctx.mode === 'char_select') {
    ctx.playerVisual.updatePreview(
      ctx.selectedCharacterId,
      realDt,
      ctx.time.elapsedReal,
      0,
      4.5
    );
    return;
  }
  ctx.playerVisual.update(
    ctx.world.player,
    alpha,
    realDt,
    ctx.time.elapsedReal,
    ctx.toggles.forceParryWindowVisible,
    ctx.toggles.showHitboxes,
    ctx.debugOpen
  );
}

/** Emit player weapon-swap, windup, and strike VFX anchored to the active rig bones. */
export function syncPlayerCombatVfx(
  ctx: EngineContext,
  prevActiveSlot: 0 | 1,
  prevPhase: string
): void {
  const player = ctx.world.player;
  const activeWid = getActiveWeaponId(player);
  const activeWepDef = WEAPONS[activeWid] ?? WEAPONS.bare_hands;

  if (prevActiveSlot !== player.activeSlotIndex) {
    ctx.playerVisual.getWeaponTipWorldPos(activeWepDef.trailAnchor, _vfxAnchorTmp);
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.weaponSwap,
      _vfxAnchorTmp.x,
      _vfxAnchorTmp.y,
      _vfxAnchorTmp.z,
      player.facingAngle,
      0xfff3d1,
      1.0
    );
  }

  if (prevPhase !== 'windup' && player.attackPhase === 'windup' && activeWid !== 'bare_hands') {
    ctx.playerVisual.getWeaponTipWorldPos(activeWepDef.trailAnchor, _vfxAnchorTmp);
    ctx.vfxManager.trigger(
      EVENT_TO_VFX.weaponWindup,
      _vfxAnchorTmp.x,
      _vfxAnchorTmp.y,
      _vfxAnchorTmp.z,
      player.facingAngle,
      0xffe48f,
      1.0
    );
  }

  if (prevPhase !== 'strike' && player.attackPhase === 'strike') {
    if (activeWid === 'bare_hands') {
      const fistId =
        EVENT_TO_VFX.bareHandsCombo[Math.min(2, Math.max(0, player.comboStep))];
      const hand = player.comboStep === 1 ? 'left' : 'right';
      ctx.playerVisual.getHandWorldPos(hand, _vfxAnchorTmp);
      ctx.vfxManager.trigger(
        fistId,
        _vfxAnchorTmp.x,
        0,
        _vfxAnchorTmp.z,
        player.facingAngle,
        0xfff3d1,
        1.0
      );
      return;
    }

    const weaponVfxId = EVENT_TO_VFX.weapons[activeWid];
    if (!weaponVfxId) return;

    if (activeWid === 'crag_hammer') {
      const step = activeWepDef.comboSteps[player.comboStep] ?? activeWepDef.comboSteps[0];
      const slamX = player.x + Math.cos(player.facingAngle) * 1.4;
      const slamZ = player.z + Math.sin(player.facingAngle) * 1.4;
      ctx.vfxManager.trigger(
        weaponVfxId,
        slamX,
        0,
        slamZ,
        player.facingAngle,
        0xff8a3d,
        step.aoeRadius ?? 2.65
      );
    } else if (activeWid === 'amber_pistol' || activeWid === 'thorn_staff') {
      ctx.playerVisual.getWeaponTipWorldPos(activeWepDef.trailAnchor, _vfxAnchorTmp);
      ctx.vfxManager.trigger(
        weaponVfxId,
        _vfxAnchorTmp.x,
        0,
        _vfxAnchorTmp.z,
        player.facingAngle,
        activeWid === 'amber_pistol' ? 0xffe48f : 0x63c75a,
        1.0
      );
    } else {
      ctx.vfxManager.trigger(
        weaponVfxId,
        player.x,
        0,
        player.z,
        player.facingAngle,
        activeWid === 'iron_sword' ? 0xe0a43b : 0x56ff8c,
        1.0
      );
    }
  }
}
