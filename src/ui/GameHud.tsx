import { useState } from 'react';
import { WEAPONS } from '../data/weapons';
import type { HudSnapshot } from '../game/GameEngine';
import { HandDrawnPanel } from './HandDrawnPanel';
import { Minimap } from './Minimap';

interface GameHudProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleDebug: () => void;
  onToggleFullMap: () => void;
  onBuyShopItem: (index: number) => void;
  onCloseShop: () => void;
  onNextLevel: () => void;
  onReturnToTitle: () => void;
}

function HeartPip({ state }: { state: 'full' | 'cracked' | 'empty' }) {
  const fill = state === 'full' ? '#E8524A' : state === 'cracked' ? '#C97B4B' : '#3E342E';
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path
        d="M12 20.5 C12 20.5 4 14.8 4 8.9 C4 6.1 6.2 4 8.8 4 C10.3 4 11.4 4.8 12 5.9 C12.6 4.8 13.7 4 15.2 4 C17.8 4 20 6.1 20 8.9 C20 14.8 12 20.5 12 20.5 Z"
        fill={fill}
        stroke="#1E1713"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {state === 'full' && (
        <path
          d="M7.4 7.8 C7.8 6.8 8.8 6.4 9.6 6.6"
          stroke="#FFD6D1"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
        />
      )}
    </svg>
  );
}

function ShieldPip({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
      <path
        d="M12 3 L19 6 V11.5 C19 16 15.8 19.3 12 21 C8.2 19.3 5 16 5 11.5 V6 Z"
        fill={active ? '#58A8F8' : '#3E342E'}
        stroke="#1E1713"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      {active && (
        <path
          d="M9 8.5 L12 7 L15 8.5"
          stroke="#DFF1FF"
          strokeWidth="1.7"
          strokeLinecap="round"
          fill="none"
        />
      )}
    </svg>
  );
}

function SkillBadge({
  keyLabel,
  name,
  cooldown,
  accent,
}: {
  keyLabel: string;
  name: string;
  cooldown: number;
  accent: string;
}) {
  const ready = cooldown <= 0;
  return (
    <div
      className={`px-2 py-1 border-2 border-[#1B1410] flex items-center gap-1.5 text-[11px] ${
        ready ? 'bg-[#2C241E]' : 'bg-[#1B1613] opacity-75'
      }`}
    >
      <span
        className="px-1 font-black text-[10px] text-[#1A1410]"
        style={{ backgroundColor: ready ? accent : '#6E6458' }}
      >
        {keyLabel}
      </span>
      <span className="font-bold text-[#FFF3D1]">{name}</span>
      {!ready && (
        <span className="tabular-nums font-extrabold text-[#F4B43A]">{cooldown}s</span>
      )}
    </div>
  );
}

export function GameHud({
  hud,
  onToggleMute,
  onTogglePause,
  onToggleDebug,
  onToggleFullMap,
  onBuyShopItem,
  onCloseShop,
  onNextLevel,
  onReturnToTitle,
}: GameHudProps) {
  const [nextLevelNotice, setNextLevelNotice] = useState(false);
  const energyPct = Math.max(0, Math.min(100, (hud.energy / Math.max(1, hud.maxEnergy)) * 100));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-5">
      {/* 300ms Chunky Ink Room Transition Wipe */}
      {hud.wipePhase !== 'none' && (
        <div
          data-testid="room-wipe-overlay"
          className="fixed inset-0 z-50 bg-[#1B1512] border-y-8 border-[#FFF3D1] transition-opacity duration-150 pointer-events-none"
          style={{ opacity: hud.wipePhase === 'closing' ? 1 : 0 }}
        />
      )}

      {/* Top Row: Vitality + Minimap (Top-Left) + Utility Icons (Top-Right) */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col items-start gap-2">
          <HandDrawnPanel variant="slab" fill="rgba(46, 38, 33, 0.92)">
          <div className="px-4 py-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-black text-[#FFF3D1]">{hud.characterName}</span>
              <div className="flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 text-[10px] font-extrabold bg-[#3B2F25] text-[#FFE066] border border-[#1A1614] tabular-nums">
                  {hud.coins} Gold
                </span>
                {hud.spellflowSec > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-black bg-[#4CE8FF] text-[#1A1614] border border-[#1A1614]">
                    Spellflow {hud.spellflowSec}s
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#E6DAC2] w-11">Hp</span>
              <div className="flex items-center gap-0.5">
                {Array.from({ length: hud.maxHp }).map((_, i) => (
                  <HeartPip key={i} state={i < hud.hp ? 'full' : 'empty'} />
                ))}
              </div>
              <span className="ml-1.5 text-sm font-extrabold text-[#FFF3D1] tabular-nums">
                {hud.hp}/{hud.maxHp}
              </span>
            </div>

            <div
              className={`flex items-center gap-2 ${
                hud.armorRegenActive ? 'animate-pulse' : ''
              } ${hud.armorBreakFlash ? 'brightness-150' : ''}`}
            >
              <span className="text-xs font-bold text-[#BFD9F5] w-11">Armor</span>
              <div className="flex items-center gap-1">
                {Array.from({ length: hud.maxArmor }).map((_, i) => (
                  <ShieldPip key={i} active={i < hud.armor} />
                ))}
              </div>
              <span className="ml-2 text-xs font-bold text-[#C9E2FF] tabular-nums">
                {hud.armor}/{hud.maxArmor}
              </span>
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-xs font-bold text-[#F7D774] w-11">Energy</span>
              <div className="w-28 h-2.5 bg-[#241C18] border-2 border-[#1B1411] overflow-hidden">
                <div
                  className="h-full bg-[#F4B43A] transition-[width] duration-100"
                  style={{ width: `${energyPct}%` }}
                />
              </div>
              <span className="text-xs font-bold text-[#F7D774] tabular-nums">
                {hud.energy}/{hud.maxEnergy}
              </span>
            </div>
            </div>
          </HandDrawnPanel>

          {hud.run && (
            <Minimap
              run={hud.run}
              fullMapOpen={hud.fullMapOpen}
              onToggleFullMap={onToggleFullMap}
            />
          )}
        </div>

        <div className="flex items-center gap-2.5 pointer-events-auto">
          <HandDrawnPanel variant="tag" fill="rgba(46, 38, 33, 0.9)">
            <div className="px-3 py-1.5 text-right">
              <div className="text-xs font-extrabold text-[#FFF3D1] leading-tight">
                {hud.roomName}
              </div>
              <div className="text-[11px] font-semibold text-[#B9D4B0] leading-tight">
                {(hud.isCombatRoom || hud.encounterStatus === 'locked') && hud.totalWaves > 0
                  ? hud.encounterStatus === 'cleared'
                    ? 'Arena Cleared'
                    : `Wave ${hud.waveNumber}/${hud.totalWaves} · ${hud.enemiesRemaining} foes`
                  : hud.biomeName}
              </div>
            </div>
          </HandDrawnPanel>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle debug panel (F3)"
            title="Debug (F3)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleDebug();
            }}
            className="cursor-pointer w-10 h-10 flex items-center justify-center bg-[#332A24] hover:bg-[#443830] text-[#FFF3D1] font-extrabold text-xs border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
          >
            F3
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
            title="Mute (M)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="cursor-pointer w-10 h-10 flex items-center justify-center bg-[#332A24] hover:bg-[#443830] text-[#FFF3D1] border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M11 5 L6 9 H3 V15 H6 L11 19 Z" fill="currentColor" />
              {hud.muted ? (
                <path d="M16 9 L21 15 M21 9 L16 15" stroke="#FF7B4A" />
              ) : (
                <path d="M15.5 8.5 C17 10 17 14 15.5 15.5 M18.5 6 C21.5 9 21.5 15 18.5 18" />
              )}
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause game (P)"
            title="Pause (P)"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="cursor-pointer w-10 h-10 flex items-center justify-center bg-[#332A24] hover:bg-[#443830] text-[#FFF3D1] border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
              <rect x="6" y="5" width="4.5" height="14" rx="1" />
              <rect x="13.5" y="5" width="4.5" height="14" rx="1" />
            </svg>
          </button>
        </div>
      </div>

      {/* Large Boss HP Bar & Posture Bar (Top-Center Safe Margin, <= 8% screen height) */}
      {hud.boss && (
        <div
          className="fixed top-3 left-1/2 -translate-x-1/2 z-20 w-[min(400px,calc(100vw-22rem))] pointer-events-none"
          data-testid="hud-boss-bar"
        >
          <HandDrawnPanel variant="slab" fill="rgba(35, 25, 22, 0.94)">
            <div className="px-3 py-1.5 flex flex-col gap-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-[#FFE066] hud-text-stroke truncate">
                  {hud.boss.name}
                  {hud.boss.state === 'break' && (
                    <span className="ml-1.5 px-1 py-0.5 text-[9px] bg-[#FFE066] text-[#1A1410]">
                      Break! +50%
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {[1, 2, 3].map((pNum) => (
                    <span
                      key={pNum}
                      className={`w-2 h-2 border border-[#14100D] ${
                        hud.boss && hud.boss.phase >= pNum ? 'bg-[#FF7B4A]' : 'bg-[#2E2420]'
                      }`}
                      title={`Phase ${pNum}`}
                    />
                  ))}
                  <span className="ml-1 text-[10px] font-bold tabular-nums text-[#FFF3D1]">
                    {hud.boss.hp}/{hud.boss.maxHp}
                  </span>
                </div>
              </div>
              <div className="relative w-full h-2.5 bg-[#1E1613] border-2 border-[#14100D] overflow-hidden">
                <div
                  className="h-full bg-[#E8524A] transition-[width] duration-75"
                  style={{
                    width: `${Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100))}%`,
                  }}
                />
                <div className="absolute top-0 bottom-0 left-[33%] w-[2px] bg-[#14100D]" />
                <div className="absolute top-0 bottom-0 left-[66%] w-[2px] bg-[#14100D]" />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] font-bold text-[#F7D774] w-10">Posture</span>
                <div className="flex-1 h-1 bg-[#1E1613] border border-[#14100D] overflow-hidden">
                  <div
                    className="h-full bg-[#F4B43A] transition-[width] duration-75"
                    style={{
                      width: `${Math.max(0, Math.min(100, (hud.boss.posture / Math.max(1, hud.boss.maxPosture)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </HandDrawnPanel>
        </div>
      )}

      {/* Boss Intro Name Card */}
      {hud.boss?.state === 'intro' && (
        <div className="mx-auto" data-testid="boss-intro-card">
          <HandDrawnPanel variant="crest" fill="rgba(38, 28, 24, 0.96)">
            <div className="px-8 py-4 text-center">
              <div className="text-2xl font-black text-[#FFE066] hud-text-stroke">
                {hud.boss.name}
              </div>
              <div className="text-xs font-bold text-[#E6DAC2] mt-0.5">{hud.boss.title}</div>
            </div>
          </HandDrawnPanel>
        </div>
      )}

      {/* Room Clear Celebration Banner */}
      {hud.clearBannerSec > 0 && (
        <div className="mx-auto">
          <HandDrawnPanel variant="crest" fill="rgba(41, 68, 49, 0.95)">
            <div className="px-6 py-2 text-center">
              <div className="text-lg font-black text-[#FFE066] hud-text-stroke">
                Room Cleared!
              </div>
              <div className="text-xs font-bold text-[#DFF5E1]">
                Gates unlocked · Collect your spoils
              </div>
            </div>
          </HandDrawnPanel>
        </div>
      )}

      {/* Nearby Weapon Pickup or Room Interaction Prompt */}
      {hud.nearbyPickupWeaponName && !hud.pendingWeaponCompare ? (
        <div className="mx-auto">
          <HandDrawnPanel variant="tag" fill="rgba(35, 29, 25, 0.94)">
            <div className="px-4 py-1.5 text-xs font-extrabold text-[#FFF3D1] flex items-center gap-2">
              <span className="px-1.5 py-0.5 bg-[#56FF8C] text-[#1A1410] font-black">R</span>
              <span>Pick up {hud.nearbyPickupWeaponName}</span>
            </div>
          </HandDrawnPanel>
        </div>
      ) : hud.interactPrompt && !hud.shopModalOpen ? (
        <div className="mx-auto" data-testid="hud-interact-prompt">
          <HandDrawnPanel variant="tag" fill="rgba(35, 29, 25, 0.94)">
            <div className="px-4 py-1.5 text-xs font-extrabold text-[#FFE066]">
              {hud.interactPrompt}
            </div>
          </HandDrawnPanel>
        </div>
      ) : null}

      {/* Level Complete / Run Complete Summary Modal */}
      {hud.levelCompleteOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[rgba(18,24,20,0.75)] pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label={hud.levelNumber >= hud.totalLevels ? 'Run Complete' : 'Level Complete'}
          data-testid="level-complete-modal"
        >
          <HandDrawnPanel variant="crest" fill="rgba(38, 31, 27, 0.98)" className="w-[380px]">
            <div className="px-7 py-6 flex flex-col items-center text-center gap-4">
              <h2 className="text-2xl font-black text-[#FFE066] hud-text-stroke">
                {hud.levelNumber >= hud.totalLevels ? 'Run Complete!' : 'Level Complete!'}
              </h2>
              <p className="text-xs font-bold text-[#B9D4B0]">
                {hud.biomeName} · {hud.levelBossName} Vanquished
              </p>

              <div className="w-full grid grid-cols-2 gap-2 bg-[#221B17] border-2 border-[#14100D] p-3 text-xs tabular-nums">
                <div className="text-left text-[#E6DAC2]">Time</div>
                <div className="text-right font-black text-[#FFF3D1]">{hud.levelStats.timeSec}s</div>
                <div className="text-left text-[#E6DAC2]">Kills</div>
                <div className="text-right font-black text-[#FFF3D1]">{hud.levelStats.kills}</div>
                <div className="text-left text-[#E6DAC2]">Damage Taken</div>
                <div className="text-right font-black text-[#FF7B6B]">{hud.levelStats.damageTaken}</div>
                <div className="text-left text-[#E6DAC2]">Parries</div>
                <div className="text-right font-black text-[#4CE8FF]">{hud.levelStats.parries}</div>
              </div>

              {hud.levelNumber >= hud.totalLevels && (
                <div className="text-xs font-extrabold text-[#7CF5B5]">
                  More levels coming soon!
                </div>
              )}

              <div className="w-full flex flex-col gap-2">
                {hud.levelNumber < hud.totalLevels ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setNextLevelNotice(false);
                      onNextLevel();
                    }}
                    className="cursor-pointer w-full py-2.5 bg-[#3B5946] hover:bg-[#496D56] text-[#FFF3D1] font-extrabold text-sm border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
                  >
                    Next Level
                  </button>
                ) : null}
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setNextLevelNotice(false);
                    onReturnToTitle();
                  }}
                  className="cursor-pointer w-full py-2 bg-[#3A302A] hover:bg-[#4D4038] text-[#E6DAC2] font-bold text-sm border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
                >
                  Return to Lobby
                </button>
              </div>
            </div>
          </HandDrawnPanel>
        </div>
      )}

      {/* Peddler Shop Modal (3 items for coins) */}
      {hud.shopModalOpen && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[rgba(18,22,20,0.68)] pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Peddler Shop"
          data-testid="shop-modal"
        >
          <HandDrawnPanel variant="crest" fill="rgba(38, 31, 27, 0.97)" className="w-[380px]">
            <div className="px-6 py-5 flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-[#4B3D35] pb-2">
                <div>
                  <h2 className="text-lg font-black text-[#FFE066] hud-text-stroke">
                    Mossy Peddler
                  </h2>
                  <p className="text-xs font-bold text-[#E6DAC2]">
                    Your Gold: <span className="text-[#FFE066]">{hud.coins}</span>
                  </p>
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCloseShop();
                  }}
                  className="cursor-pointer px-2.5 py-1 bg-[#3A302A] hover:bg-[#4D4038] text-[#FFF3D1] border-2 border-[#1E1713] font-bold text-xs"
                >
                  Close
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {hud.shopItems.map((item) => {
                  const canAfford = hud.coins >= item.cost && !item.bought;
                  return (
                    <div
                      key={item.index}
                      className="flex items-center justify-between gap-3 bg-[#241C18] border-2 border-[#1B1411] px-3 py-2"
                    >
                      <div>
                        <div className="text-xs font-black text-[#FFF3D1]">{item.name}</div>
                        <div className="text-[11px] font-semibold text-[#B9D4B0]">{item.desc}</div>
                      </div>
                      <button
                        type="button"
                        tabIndex={-1}
                        disabled={!canAfford}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onBuyShopItem(item.index);
                        }}
                        className={`px-3 py-1 border-2 border-[#1E1713] font-extrabold text-xs ${
                          item.bought
                            ? 'bg-[#2E2621] text-[#7D7566] cursor-default'
                            : canAfford
                            ? 'cursor-pointer bg-[#FF7B4A] hover:bg-[#FF8F63] text-[#FFF9EB]'
                            : 'bg-[#3A302A] text-[#9E9482] cursor-not-allowed'
                        }`}
                      >
                        {item.bought ? 'Sold' : `${item.cost} Gold`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </HandDrawnPanel>
        </div>
      )}

      {/* Bottom Row: 2 Weapon Slots + Q/E Skills (Bottom-Left) + DPS Meter (Bottom-Right) */}
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          {/* Active Q / E / Dash Skill Strip */}
          <div className="flex items-center gap-1.5">
            <SkillBadge
              keyLabel="Q"
              name={hud.skillQName}
              cooldown={hud.skillQCooldown}
              accent="#FF9B6A"
            />
            <SkillBadge
              keyLabel="E"
              name={hud.skillEName}
              cooldown={hud.skillECooldown}
              accent="#4CE8FF"
            />
            <SkillBadge
              keyLabel="Space"
              name={hud.dashName}
              cooldown={hud.dashReady ? 0 : hud.dashCooldown}
              accent="#85BDFC"
            />
          </div>

          <HandDrawnPanel variant="banner" fill="rgba(46, 38, 33, 0.92)">
            <div className="pl-3.5 pr-7 py-2 flex items-center gap-3">
              {/* Two Weapon Slots (Tab swaps) */}
              <div className="flex items-center gap-1.5">
                {[0, 1].map((idx) => {
                  const slotId = hud.weaponSlots[idx];
                  const isActive = hud.activeSlotIndex === idx;
                  const wepName = slotId ? WEAPONS[slotId]?.name ?? slotId : 'Bare Hands';
                  return (
                    <div
                      key={idx}
                      data-testid={`weapon-slot-${idx}`}
                      className={`px-2.5 py-1 border-2 text-xs transition-colors ${
                        isActive
                          ? 'bg-[#3D3129] border-[#FF9B6A] text-[#FFF3D1]'
                          : 'bg-[#211A16] border-[#181310] text-[#B8AE9B]'
                      }`}
                    >
                      <div className="text-[10px] font-bold flex items-center gap-1">
                        <span className={isActive ? 'text-[#FF9B6A]' : 'text-[#7D7566]'}>
                          Slot {idx + 1}
                        </span>
                        {!slotId && <span className="text-[#85BDFC]">(Base)</span>}
                      </div>
                      <div className="font-extrabold leading-tight">{wepName}</div>
                    </div>
                  );
                })}
              </div>

              <div className="border-l border-[#4B3D35] pl-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#F4B43A]">{hud.comboStepName}</span>
                  {hud.counterBuffSec > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-black bg-[#4CE8FF] text-[#1A1614] border border-[#1A1614]">
                      Counter {hud.counterBuffSec}s
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[11px] font-semibold text-[#C8BEAA]">
                  Tab Swap · Rmb {hud.parryActive ? 'Parry!' : hud.guardActive ? 'Guarding' : 'Parry'}
                </div>
              </div>
            </div>
          </HandDrawnPanel>
        </div>

        <HandDrawnPanel variant="tag" fill="rgba(46, 38, 33, 0.92)">
          <div className="px-4 py-2 flex items-center gap-4 tabular-nums">
            <div>
              <div className="text-[11px] font-bold text-[#B9D4B0]">Dps</div>
              <div className="text-lg font-black text-[#FFF3D1] leading-none">
                {hud.currentDps}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-[#F4B43A]">Peak</div>
              <div className="text-sm font-extrabold text-[#F7D774] leading-tight">
                {hud.peakDps}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-[#E6DAC2]">Last</div>
              <div className="text-sm font-extrabold text-[#FF9B6A] leading-tight">
                {hud.lastHitDamage}
              </div>
            </div>
          </div>
        </HandDrawnPanel>
      </div>
    </div>
  );
}
