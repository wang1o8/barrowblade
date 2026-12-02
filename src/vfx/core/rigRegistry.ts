import type { VfxRig } from './rig';

const registry = new Map<string, VfxRig<any, any>>();

export function registerRig<TParams, TInst>(
  rig: VfxRig<TParams, TInst>
): VfxRig<TParams, TInst> {
  registry.set(rig.id, rig);
  return rig;
}

export function getRig<TParams = unknown, TInst = unknown>(
  id: string
): VfxRig<TParams, TInst> | undefined {
  return registry.get(id) as VfxRig<TParams, TInst> | undefined;
}

export function listRigs(): VfxRig<unknown, unknown>[] {
  return Array.from(registry.values());
}

export const rigRegistry = {
  registerRig,
  getRig,
  listRigs,
};
