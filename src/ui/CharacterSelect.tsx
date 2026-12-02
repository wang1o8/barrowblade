import { CHARACTERS, CHARACTER_ORDER } from '../data/characters';
import { HandDrawnPanel } from './HandDrawnPanel';

interface CharacterSelectProps {
  selectedId: string;
  onSelect: (id: string) => void;
  onStart: () => void;
  onBack: () => void;
}

export function CharacterSelect({
  selectedId,
  onSelect,
  onStart,
  onBack,
}: CharacterSelectProps) {
  const selected = CHARACTERS[selectedId] ?? CHARACTERS[CHARACTER_ORDER[0]];

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none px-6 py-6 md:px-10 md:py-8"
      aria-label="Character select"
    >
      <div className="max-w-xl pointer-events-auto flex flex-col gap-3 my-auto">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-3xl font-black text-[#FFF3D1] hud-text-stroke leading-tight">
              Choose Your Hero
            </h2>
            <p className="text-xs font-semibold text-[#D6E6C9] hud-text-stroke-sm">
              Rotating cel preview on the shrine pedestal · More heroes unlock in future dungeons
            </p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="cursor-pointer px-3 py-1.5 bg-[#3A302A] hover:bg-[#4D4038] text-[#FFF3D1] font-bold text-xs border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
          >
            Back
          </button>
        </div>

        {/* Hero Selector Grid (2 playable + 4 upcoming slots ready for 6+ schema) */}
        <div className="grid grid-cols-3 gap-2.5">
          {CHARACTER_ORDER.map((id) => {
            const c = CHARACTERS[id];
            const active = id === selected.id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(id)}
                className={`cursor-pointer text-left p-2.5 border-[3px] transition-transform ${
                  active
                    ? 'bg-[#3B3029] border-[#FF9B6A] -translate-y-0.5 shadow-[0_4px_0_#1A1410]'
                    : 'bg-[#2A221D] border-[#1A1410] hover:bg-[#352B25] shadow-[0_3px_0_#1A1410]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-black text-sm text-[#FFF3D1]">{c.name}</span>
                  <span
                    className="w-3 h-3 border border-[#14100D]"
                    style={{ backgroundColor: c.accentHex }}
                  />
                </div>
                <div className="text-[11px] font-bold text-[#F4B43A]">{c.title}</div>
                <div className="text-[10px] text-[#C8BEAA] mt-0.5">{c.role}</div>
              </button>
            );
          })}

          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={`locked_${idx}`}
              className="p-2.5 bg-[#211B17]/80 border-[3px] border-[#1A1410] opacity-70"
            >
              <div className="font-extrabold text-xs text-[#9E9482]">Locked Hero</div>
              <div className="text-[10px] text-[#7D7566]">Dungeon unlock</div>
            </div>
          ))}
        </div>

        {/* Selected Character Details Card */}
        <HandDrawnPanel variant="slab" fill="rgba(42, 34, 29, 0.94)">
          <div className="p-4 flex flex-col gap-2.5 text-xs text-[#E8DFC8]">
            <div className="flex items-start justify-between gap-4 border-b border-[#463932] pb-2">
              <div>
                <div className="text-lg font-black text-[#FFF3D1] leading-tight">
                  {selected.name} · <span className="text-[#F4B43A]">{selected.title}</span>
                </div>
                <div className="text-[11px] text-[#B9D4B0] font-semibold mt-0.5">
                  Passive — {selected.passiveName}: {selected.passiveSummary}
                </div>
              </div>
              <div className="flex gap-3 shrink-0 tabular-nums font-bold text-[11px]">
                <span className="text-[#FF8A7A]">Hp {selected.stats.maxHp}</span>
                <span className="text-[#85BDFC]">Armor {selected.stats.maxArmor}</span>
                <span className="text-[#F4B43A]">Energy {selected.stats.maxEnergy}</span>
                <span className="text-[#B9D4B0]">Spd {selected.stats.moveSpeed}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div className="bg-[#211B17] border-2 border-[#16110E] p-2">
                <div className="font-extrabold text-[#85BDFC]">
                  Space · {selected.dash.name}
                </div>
                <p className="text-[11px] text-[#D8CEBA] mt-0.5 leading-snug">
                  {selected.dash.summary}
                </p>
              </div>
              <div className="bg-[#211B17] border-2 border-[#16110E] p-2">
                <div className="font-extrabold text-[#FF9B6A]">
                  Q · {selected.skillQ.name}{' '}
                  <span className="text-[#C8BEAA] font-normal">
                    ({selected.skillQ.cooldownSec}s · {selected.skillQ.energyCost} En)
                  </span>
                </div>
                <p className="text-[11px] text-[#D8CEBA] mt-0.5 leading-snug">
                  {selected.skillQ.summary}
                </p>
              </div>
              <div className="bg-[#211B17] border-2 border-[#16110E] p-2">
                <div className="font-extrabold text-[#4CE8FF]">
                  E · {selected.skillE.name}{' '}
                  <span className="text-[#C8BEAA] font-normal">
                    ({selected.skillE.cooldownSec}s · {selected.skillE.energyCost} En)
                  </span>
                </div>
                <p className="text-[11px] text-[#D8CEBA] mt-0.5 leading-snug">
                  {selected.skillE.summary}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[#C8BEAA]">
                Starts with Bare Hands (permanent base) + 2 weapon slots
              </span>
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="cursor-pointer px-6 py-2.5 bg-[#FF7B4A] hover:bg-[#FF8F63] text-[#FFF9EB] font-extrabold text-sm border-[3px] border-[#1B1410] shadow-[0_3px_0_#1B1410]"
              >
                Enter Dungeon as {selected.name}
              </button>
            </div>
          </div>
        </HandDrawnPanel>
      </div>
    </div>
  );
}
