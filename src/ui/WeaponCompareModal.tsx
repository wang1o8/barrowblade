import { WEAPONS, type WeaponDefinition } from '../data/weapons';
import { HandDrawnPanel } from './HandDrawnPanel';

interface WeaponCompareModalProps {
  activeWeaponId: string;
  newWeaponId: string;
  activeSlotIndex: 0 | 1;
  onReplace: () => void;
  onCancel: () => void;
}

function getWeaponCadenceMs(w: WeaponDefinition): number {
  const s = w.comboSteps[0];
  return s.windupMs + s.strikeMs + s.followThroughMs + s.recoveryMs;
}

function DiffArrow({
  cur,
  next,
  lowerIsBetter = false,
  suffix = '',
}: {
  cur: number;
  next: number;
  lowerIsBetter?: boolean;
  suffix?: string;
}) {
  const better = lowerIsBetter ? next < cur : next > cur;
  const worse = lowerIsBetter ? next > cur : next < cur;
  const arrow = better ? '↑' : worse ? '↓' : '=';
  const color = better ? 'text-[#6DF596]' : worse ? 'text-[#FF7D6B]' : 'text-[#C8BEAA]';
  return (
    <span className={`tabular-nums font-extrabold ${color}`}>
      {next}
      {suffix} {arrow}
    </span>
  );
}

export function WeaponCompareModal({
  activeWeaponId,
  newWeaponId,
  activeSlotIndex,
  onReplace,
  onCancel,
}: WeaponCompareModalProps) {
  const cur = WEAPONS[activeWeaponId] ?? WEAPONS.bare_hands;
  const next = WEAPONS[newWeaponId] ?? WEAPONS.iron_sword;

  const curReach = cur.comboSteps[0]?.range ?? 1.9;
  const nextReach = next.comboSteps[0]?.range ?? 1.9;
  const curKb = cur.comboSteps[cur.comboSteps.length - 1]?.knockback ?? 2;
  const nextKb = next.comboSteps[next.comboSteps.length - 1]?.knockback ?? 2;
  const curMs = getWeaponCadenceMs(cur);
  const nextMs = getWeaponCadenceMs(next);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#14100D]/55 p-4"
      role="dialog"
      aria-label="Compare weapon pickup"
    >
      <HandDrawnPanel variant="slab" fill="rgba(42, 34, 29, 0.97)" className="max-w-lg w-full">
        <div className="p-5 text-[#FFF3D1] flex flex-col gap-3">
          <div className="flex items-center justify-between border-b-2 border-[#4B3D35] pb-2">
            <div>
              <h3 className="text-lg font-black text-[#F4B43A] leading-tight">
                Both Weapon Slots Full
              </h3>
              <p className="text-xs text-[#D8CEBA]">
                Replace Slot {activeSlotIndex + 1} ({cur.name}) or keep current loadout?
              </p>
            </div>
            <span className="px-2 py-0.5 text-[11px] font-bold bg-[#221B17] border border-[#14100D] text-[#85BDFC]">
              Slot {activeSlotIndex + 1} Active
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            {/* Current Active */}
            <div className="bg-[#231C18] border-2 border-[#16110E] p-3 flex flex-col gap-1.5">
              <div className="text-[11px] font-bold text-[#85BDFC]">Equipped</div>
              <div className="text-base font-black text-[#FFF3D1]">{cur.name}</div>
              <div className="text-[11px] text-[#B9D4B0] capitalize">
                {cur.category} · {cur.hitstopTier} hitstop
              </div>
              <div className="mt-1 flex flex-col gap-1 tabular-nums text-[#E5DCC8]">
                <div className="flex justify-between">
                  <span>Damage</span>
                  <span className="font-bold">{cur.baseDamage}</span>
                </div>
                <div className="flex justify-between">
                  <span>Knockback</span>
                  <span className="font-bold">{curKb}</span>
                </div>
                <div className="flex justify-between">
                  <span>Reach</span>
                  <span className="font-bold">{curReach}m</span>
                </div>
                <div className="flex justify-between">
                  <span>Swing Time</span>
                  <span className="font-bold">{curMs}ms</span>
                </div>
                <div className="flex justify-between">
                  <span>Energy</span>
                  <span className="font-bold">{cur.energyCost}</span>
                </div>
              </div>
            </div>

            {/* Candidate Weapon */}
            <div className="bg-[#2A221B] border-2 border-[#FF9B6A] p-3 flex flex-col gap-1.5">
              <div className="text-[11px] font-bold text-[#FF9B6A]">Found Weapon</div>
              <div className="text-base font-black text-[#FFF3D1]">{next.name}</div>
              <div className="text-[11px] text-[#F4B43A] capitalize">
                {next.category} · {next.hitstopTier} hitstop
              </div>
              <div className="mt-1 flex flex-col gap-1 text-[#E5DCC8]">
                <div className="flex justify-between">
                  <span>Damage</span>
                  <DiffArrow cur={cur.baseDamage} next={next.baseDamage} />
                </div>
                <div className="flex justify-between">
                  <span>Knockback</span>
                  <DiffArrow cur={curKb} next={nextKb} />
                </div>
                <div className="flex justify-between">
                  <span>Reach</span>
                  <DiffArrow cur={curReach} next={nextReach} suffix="m" />
                </div>
                <div className="flex justify-between">
                  <span>Swing Time</span>
                  <DiffArrow cur={curMs} next={nextMs} lowerIsBetter suffix="ms" />
                </div>
                <div className="flex justify-between">
                  <span>Energy</span>
                  <DiffArrow cur={cur.energyCost} next={next.energyCost} lowerIsBetter />
                </div>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#C8BEAA]">{next.description}</p>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="cursor-pointer px-4 py-2 bg-[#3A302A] hover:bg-[#4D4038] text-[#FFF3D1] font-bold text-xs border-[3px] border-[#1A1410] shadow-[0_3px_0_#1A1410]"
            >
              Keep Current (Esc)
            </button>
            <button
              type="button"
              onClick={onReplace}
              className="cursor-pointer px-5 py-2 bg-[#FF7B4A] hover:bg-[#FF8F63] text-[#FFF9EB] font-extrabold text-xs border-[3px] border-[#1A1410] shadow-[0_3px_0_#1A1410]"
            >
              Replace Slot {activeSlotIndex + 1}
            </button>
          </div>
        </div>
      </HandDrawnPanel>
    </div>
  );
}
