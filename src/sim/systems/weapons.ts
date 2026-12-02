import '../../content';
import { getWeapon } from '../../content/registry';
import { SWAP_ANIM_DURATION_SEC } from '../constants';
import type {
  PlayerSimState,
  RoomWeaponPickupState,
  SimInputFrame,
  SimStepResult,
  SimulationWorld,
} from '../types';

export function getActiveWeaponId(player: PlayerSimState): string {
  return player.weaponSlots[player.activeSlotIndex] ?? 'bare_hands';
}

/**
 * Swaps between weapon slot 0 and slot 1 (120ms swap animation).
 * Cancels attack recovery/follow_through, NEVER attack windup or strike.
 */
export function trySwapWeaponSlot(player: PlayerSimState): boolean {
  if (player.attackPhase === 'windup' || player.attackPhase === 'strike') {
    return false;
  }
  if (player.dashTimer > 0) return false;

  if (player.attackPhase === 'recovery' || player.attackPhase === 'follow_through') {
    player.attackPhase = 'none';
    player.hasKnockbackFinisher = false;
  }

  player.activeSlotIndex = player.activeSlotIndex === 0 ? 1 : 0;
  player.weaponId = getActiveWeaponId(player);
  player.comboStep = 0;
  player.comboChainWindow = 0;
  player.chargeTimer = 0;
  player.swapTimer = SWAP_ANIM_DURATION_SEC;
  player.state = 'swap';
  return true;
}

/**
 * Picks up a weapon into one of the 2 max slots, or opens the compare card if both slots are full.
 * Bare hands ('bare_hands') is the permanent base state and can never occupy a slot or be dropped.
 */
export function tryPickupWeapon(
  world: SimulationWorld,
  pickupId: string,
  weaponId: string
): { equipped: boolean; openedCompare: boolean } {
  if (weaponId === 'bare_hands' || !getWeapon(weaponId)) {
    return { equipped: false, openedCompare: false };
  }
  const p = world.player;
  const slots = p.weaponSlots;

  // Empty active slot -> fill active slot
  if (slots[p.activeSlotIndex] === null) {
    slots[p.activeSlotIndex] = weaponId;
    p.weaponId = getActiveWeaponId(p);
    p.comboStep = 0;
    p.swapTimer = SWAP_ANIM_DURATION_SEC;
    world.weaponPickups = world.weaponPickups.filter((pk) => pk.id !== pickupId);
    return { equipped: true, openedCompare: false };
  }

  // Other slot empty -> fill other slot and switch to it
  const otherIdx: 0 | 1 = p.activeSlotIndex === 0 ? 1 : 0;
  if (slots[otherIdx] === null) {
    slots[otherIdx] = weaponId;
    p.activeSlotIndex = otherIdx;
    p.weaponId = getActiveWeaponId(p);
    p.comboStep = 0;
    p.swapTimer = SWAP_ANIM_DURATION_SEC;
    world.weaponPickups = world.weaponPickups.filter((pk) => pk.id !== pickupId);
    return { equipped: true, openedCompare: false };
  }

  // Both slots full -> open compare modal
  p.pendingWeaponPickup = { pickupId, weaponId };
  return { equipped: false, openedCompare: true };
}

export function resolveWeaponCompare(
  world: SimulationWorld,
  replaceActiveSlot: boolean
): boolean {
  const p = world.player;
  const pending = p.pendingWeaponPickup;
  if (!pending) return false;
  p.pendingWeaponPickup = null;

  if (!replaceActiveSlot) {
    return false;
  }

  const oldWeaponId = p.weaponSlots[p.activeSlotIndex];
  p.weaponSlots[p.activeSlotIndex] = pending.weaponId;
  p.weaponId = getActiveWeaponId(p);
  p.comboStep = 0;
  p.swapTimer = SWAP_ANIM_DURATION_SEC;

  // Put displaced weapon onto the pedestal so nothing vanishes
  const rack = world.weaponPickups.find((pk) => pk.id === pending.pickupId);
  if (rack && oldWeaponId && oldWeaponId !== 'bare_hands') {
    rack.weaponId = oldWeaponId;
  } else if (rack) {
    world.weaponPickups = world.weaponPickups.filter((pk) => pk.id !== pending.pickupId);
  }
  return true;
}

export function stepWeaponInteractions(
  world: SimulationWorld,
  input: SimInputFrame,
  result: SimStepResult
): void {
  const player = world.player;

  // Handle Weapon Pickup (R)
  if (input.interactJustPressed && !player.pendingWeaponPickup && player.dashTimer <= 0) {
    let bestPickup: RoomWeaponPickupState | null = null;
    let bestDist = 2.0;
    for (const pk of world.weaponPickups) {
      const d = Math.hypot(pk.x - player.x, pk.z - player.z);
      if (d <= bestDist) {
        bestDist = d;
        bestPickup = pk;
      }
    }
    if (bestPickup) {
      const pickRes = tryPickupWeapon(world, bestPickup.id, bestPickup.weaponId);
      if (pickRes.equipped || pickRes.openedCompare) {
        result.weaponPickedUp = {
          weaponId: bestPickup.weaponId,
          openedCompare: pickRes.openedCompare,
        };
      }
    }
  }

  // Handle Tab weapon swap (120ms animation, cancels recovery, not windup/strike)
  if (input.swapJustPressed) {
    if (trySwapWeaponSlot(player)) {
      result.weaponSwapped = {
        activeWeaponId: player.weaponId,
        activeSlotIndex: player.activeSlotIndex,
      };
    }
  }
}
