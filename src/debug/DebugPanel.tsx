import { useState } from 'react';
import { CHARACTERS, DEFAULT_CHARACTER_ID } from '../data/characters';
import {
  ENEMIES,
  SPAWNABLE_ARCHETYPE_IDS,
  type EnemyArchetypeId,
} from '../data/enemies';
import { COMBAT_ARENA_ROOM, PHASE1_TEST_ROOM } from '../data/rooms';
import { WEAPONS } from '../data/weapons';
import type { DebugSnapshot, DebugToggles } from '../game/GameEngine';
import type { BloomSettings, PerfOptions } from '../systems/render/rendererSetup';
import {
  getWeaponTuner,
  type CombatFeelTuners,
  type HitstopTier,
  type WeaponTunerOverride,
} from '../systems/combat/feel';

interface DebugPanelProps {
  debug: DebugSnapshot;
  onClose: () => void;
  onReloadSeed: (seed: string) => void;
  onRestartRun: () => void;
  onSwitchRoom: (roomId: string) => void;
  onTeleportRunRoom: (roomId: string) => void;
  onNextDungeon: () => void;
  onGoToBossRoom: () => void;
  onJumpToLevel: (levelNumber: number, toBossRoom?: boolean) => void;
  onOpenBossGate: () => void;
  onForceBossPhase: (phase: 2 | 3) => void;
  onTriggerBossBreak: () => void;
  onKillBoss: () => void;
  onSpawnBossInArena: (bossId?: string) => void;
  onBreakBossOrbiters: () => void;
  onToggleHazards: () => void;
  onTriggerCollapseTiles: () => void;
  onJumpToLobby: () => void;
  onSpawnWave: (archetypeId: EnemyArchetypeId, count: number) => void;
  onSwapCharacter: () => void;
  onUpdateTuners: (patch: Partial<CombatFeelTuners>) => void;
  onUpdateWeaponTuner: (weaponId: string, patch: Partial<WeaponTunerOverride>) => void;
  onSaveTuners: () => void;
  onLoadTuners: () => void;
  onResetTuners: () => void;
  onUpdateToggles: (patch: Partial<DebugToggles>) => void;
  onUpdateBloom: (patch: Partial<BloomSettings>) => void;
  onUpdatePerf: (patch: Partial<PerfOptions>) => void;
  onOpenVfxLab: () => void;
  onRunVfxAllocCheck: () => void;
}

const TUNABLE_WEAPON_IDS = [
  'bare_hands',
  'iron_sword',
  'oak_spear',
  'crag_hammer',
  'amber_pistol',
  'thorn_staff',
] as const;

function TunerSlider({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (val: number) => void;
}) {
  return (
    <label className="flex flex-col gap-0">
      <div className="flex items-center justify-between text-[10px] leading-tight text-[#E5DCC8]">
        <span>{label}</span>
        <span className="tabular-nums font-bold text-[#FFF3D1]">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#FF7B4A] h-1 cursor-pointer"
      />
    </label>
  );
}

export function DebugPanel({
  debug,
  onClose,
  onReloadSeed,
  onRestartRun,
  onSwitchRoom,
  onTeleportRunRoom,
  onNextDungeon,
  onGoToBossRoom,
  onJumpToLevel,
  onOpenBossGate,
  onForceBossPhase,
  onTriggerBossBreak,
  onKillBoss,
  onSpawnBossInArena,
  onBreakBossOrbiters,
  onToggleHazards,
  onTriggerCollapseTiles,
  onJumpToLobby,
  onSpawnWave,
  onSwapCharacter,
  onUpdateTuners,
  onUpdateWeaponTuner,
  onSaveTuners,
  onLoadTuners,
  onResetTuners,
  onUpdateToggles,
  onUpdateBloom,
  onUpdatePerf,
  onOpenVfxLab,
  onRunVfxAllocCheck,
}: DebugPanelProps) {
  const [perfOpen, setPerfOpen] = useState(true);
  const [runOpen, setRunOpen] = useState(true);
  const [bossOpen, setBossOpen] = useState(true);
  const [arenaOpen, setArenaOpen] = useState(true);
  const [playerOpen, setPlayerOpen] = useState(true);
  const [charOpen, setCharOpen] = useState(true);
  const [weaponOpen, setWeaponOpen] = useState(true);
  const [combatOpen, setCombatOpen] = useState(true);
  const [spawnArchetype, setSpawnArchetype] = useState<EnemyArchetypeId>('moss_rusher');
  const [spawnCount, setSpawnCount] = useState(2);
  const [tunerWeaponChoice, setTunerWeaponChoice] = useState<string>('active');
  const [seedInput, setSeedInput] = useState(debug.seed);
  const [copied, setCopied] = useState(false);

  const handleCopySeed = () => {
    void navigator.clipboard?.writeText(debug.seed);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  const t = debug.tuners;
  const charDef = CHARACTERS[debug.characterId] ?? CHARACTERS[DEFAULT_CHARACTER_ID];
  const editedWeaponId = tunerWeaponChoice === 'active' ? debug.weaponId : tunerWeaponChoice;
  const weaponTuner = getWeaponTuner(t, editedWeaponId);

  const weaponDpsEntries = Object.entries(debug.weaponDps);

  return (
    <aside
      data-hud-interactive="true"
      aria-label="Debug panel"
      className="fixed top-16 right-4 z-40 w-[420px] max-h-[calc(100vh-8.25rem)] overflow-y-auto bg-[#231D19] text-[#F2E9D5] border-[3px] border-[#14100D] shadow-[0_5px_0_#14100D] p-2.5 text-[11px]"
    >
      <div className="flex items-center justify-between border-b-2 border-[#3C312B] pb-1.5 mb-1.5">
        <span className="font-black text-xs text-[#FF9B6A]">
          Debug Inspector (F3)
        </span>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="cursor-pointer px-2 py-0.5 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold"
        >
          Close
        </button>
      </div>

      {/* Performance Section */}
      <div className="mb-1.5 border-b border-[#3C312B] pb-1.5">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setPerfOpen((v) => !v)}
          className="cursor-pointer w-full flex items-center justify-between font-extrabold text-[#B8D8B0] mb-1"
        >
          <span>Performance</span>
          <span>{perfOpen ? '▾' : '▸'}</span>
        </button>
        {perfOpen && (
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums text-[#E5DCC8]">
            <span>Fps: {debug.fps}</span>
            <span>Frame: {debug.frameMs} ms</span>
            <span>Draw calls: {debug.drawCalls}</span>
            <span>Triangles: {debug.triangles}</span>
            <span>Entities: {debug.entityCount}</span>
            <span>
              Pool: {debug.poolActive}/{debug.poolCapacity}
            </span>
            <span>Time scale: {debug.timeScale}x</span>
            <span>Shake: {debug.shakeTrauma}</span>
            <span>Sim clock: {debug.simTimeSec}s</span>
            <span className="text-[#C8BEAA]">
              {debug.isSoftwareGl ? 'Software WebGL' : 'Hardware GPU'}
            </span>
          </div>
        )}
      </div>

      {/* Run Section */}
      {debug.run && (
        <div className="mb-1.5 border-b border-[#3C312B] pb-1.5" data-testid="f3-run-panel">
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setRunOpen((v) => !v)}
            className="cursor-pointer w-full flex items-center justify-between font-extrabold text-[#56FF8C] mb-1"
          >
            <span>Run (L{debug.run.levelIndex} · D{debug.run.dungeonIndex}/3)</span>
            <span>{runOpen ? '▾' : '▸'}</span>
          </button>
          {runOpen && (
            <div className="flex flex-col gap-1.5 text-[#E5DCC8]">
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums text-[10px] bg-[#181310] border border-[#3C312B] px-2 py-1">
                <span>Seed: {debug.run.seed}</span>
                <span>Level: {debug.run.levelIndex} ({debug.run.biomeName})</span>
                <span>
                  Dungeon: {debug.run.inHub ? 'Hub' : `${debug.run.dungeonIndex}/3`}
                </span>
                <span>
                  Visited: {debug.run.roomsVisited}/{debug.run.totalRooms}
                </span>
                <span className="col-span-2 text-[#FFE066]">
                  Room: {debug.run.currentRoomId} (
                  {debug.run.inHub
                    ? 'hub'
                    : debug.run.rooms.find((r) => r.id === debug.run?.currentRoomId)?.roomType ??
                      'unknown'}
                  )
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="f3-next-dungeon"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onNextDungeon();
                  }}
                  className="cursor-pointer py-1 px-1.5 bg-[#2B59A3] hover:bg-[#376EC4] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
                >
                  Next Dungeon
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="f3-goto-boss"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onGoToBossRoom();
                  }}
                  className="cursor-pointer py-1 px-1.5 bg-[#73372C] hover:bg-[#8C4538] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
                >
                  Go to Boss Room
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onJumpToLevel(1, false);
                  }}
                  className="cursor-pointer py-1 px-1.5 bg-[#3B5946] hover:bg-[#496D56] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
                >
                  L1 Mossy Start
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onJumpToLevel(2, false);
                  }}
                  className="cursor-pointer py-1 px-1.5 bg-[#4C3E6B] hover:bg-[#5E4E82] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
                >
                  L2 Crypt Start
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onJumpToLevel(2, true);
                  }}
                  className="cursor-pointer py-1 px-1.5 bg-[#6E3B6B] hover:bg-[#844880] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
                >
                  L2 Crypt Boss
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onJumpToLevel(3, false);
                  }}
                  className="cursor-pointer py-1 px-1.5 bg-[#8A4424] hover:bg-[#A6532D] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
                >
                  L3 Volcano Start
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onJumpToLevel(3, true);
                  }}
                  className="cursor-pointer py-1 px-1.5 bg-[#A83820] hover:bg-[#C74327] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
                >
                  L3 Volcano Boss
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="f3-regen-seed"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    const nextSeed = `barrow-${Math.floor(1000 + Math.random() * 9000)}`;
                    setSeedInput(nextSeed);
                    onReloadSeed(nextSeed);
                  }}
                  className="cursor-pointer py-1 px-1.5 bg-[#3B5946] hover:bg-[#4B7058] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
                >
                  Regenerate Seed
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="f3-open-boss-gate"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenBossGate();
                  }}
                  className="cursor-pointer py-1 px-1.5 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold text-[10px] text-[#FFE066]"
                >
                  {debug.run.bossGateLocked ? 'Open Boss Gate' : 'Boss Gate Open'}
                </button>
              </div>

              <label className="flex items-center justify-between bg-[#1A1512] px-2 py-1 border border-[#3C312B] text-[10px] cursor-pointer">
                <span>Room Graph Overlay</span>
                <input
                  type="checkbox"
                  checked={debug.toggles.showRoomGraphOverlay}
                  onChange={(e) =>
                    onUpdateToggles({ showRoomGraphOverlay: e.target.checked })
                  }
                />
              </label>

              {debug.toggles.showRoomGraphOverlay && (
                <div className="bg-[#181310] border border-[#3C312B] p-1.5 text-[10px] font-mono">
                  {debug.run.rooms.map((r) => (
                    <div key={r.id} className="flex justify-between">
                      <span className={r.id === debug.run?.currentRoomId ? 'text-[#56FF8C] font-bold' : ''}>
                        {r.id} [{r.roomType}] ({r.gx},{r.gz})
                      </span>
                      <span className="text-[#9E9482]">
                        {Object.entries(r.doors)
                          .map(([s, tid]) => `${s[0]}→${tid}`)
                          .join(' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <div className="text-[10px] font-bold text-[#B8D8B0] mb-1">
                  Teleport to Room
                </div>
                <div className="flex flex-wrap gap-1" data-testid="f3-teleport-list">
                  {debug.run.rooms.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      tabIndex={-1}
                      data-testid={`f3-tp-${r.id}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onTeleportRunRoom(r.id);
                      }}
                      className={`cursor-pointer px-1.5 py-0.5 border text-[10px] font-bold ${
                        !debug.run?.inHub && debug.run?.currentRoomId === r.id
                          ? 'bg-[#2F7CF6] border-[#FFF3D1] text-[#FFF3D1]'
                          : 'bg-[#181310] border-[#3C312B] text-[#E5DCC8] hover:bg-[#2B221D]'
                      }`}
                    >
                      {r.id} ({r.roomType})
                    </button>
                  ))}
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="f3-tp-hub"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onTeleportRunRoom('hub');
                    }}
                    className={`cursor-pointer px-1.5 py-0.5 border text-[10px] font-bold ${
                      debug.run.inHub
                        ? 'bg-[#3CE09B] border-[#FFF3D1] text-[#14100D]'
                        : 'bg-[#181310] border-[#3C312B] text-[#3CE09B] hover:bg-[#2B221D]'
                    }`}
                  >
                    Hub
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Boss Section */}
      <div className="mb-1.5 border-b border-[#3C312B] pb-1.5" data-testid="f3-boss-panel">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setBossOpen((v) => !v)}
          className="cursor-pointer w-full flex items-center justify-between font-extrabold text-[#FF7B6B] mb-1"
        >
          <span>Boss {debug.boss ? `(${debug.boss.name})` : '(Inactive)'}</span>
          <span>{bossOpen ? '▾' : '▸'}</span>
        </button>
        {bossOpen && (
          <div className="flex flex-col gap-1.5 text-[#E5DCC8]">
            {debug.boss ? (
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums text-[10px] bg-[#181310] border border-[#3C312B] px-2 py-1">
                <span>
                  Hp: {debug.boss.hp}/{debug.boss.maxHp}
                </span>
                <span>Phase: {debug.boss.phase}/3</span>
                <span>
                  Posture: {debug.boss.posture}/{debug.boss.maxPosture}
                </span>
                <span>State: {debug.boss.state}</span>
                <span className="col-span-2 text-[#FFE066]">
                  Attack: {debug.boss.activeAttackName ?? 'None'} · Beat: {debug.boss.beat}
                </span>
                <span>Fight time: {debug.boss.fightTimeSec}s</span>
                <span>Total dmg: {debug.boss.totalDamageTaken}</span>
              </div>
            ) : (
              <div className="text-[10px] text-[#9E9482]">
                No active boss in this room.
              </div>
            )}

            {debug.boss && Object.keys(debug.boss.damageBySource).length > 0 && (
              <div className="bg-[#181310] border border-[#3C312B] px-2 py-1 text-[10px]">
                <div className="font-bold text-[#B8D8B0] mb-0.5">Damage by Source</div>
                <div className="grid grid-cols-2 gap-x-2 tabular-nums">
                  {Object.entries(debug.boss.damageBySource).map(([src, amt]) => (
                    <div key={src} className="flex justify-between">
                      <span className="truncate">{src}</span>
                      <span className="text-[#FFE066] font-bold">{amt}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {debug.boss && debug.boss.bossHitLog.length > 0 && (
              <div className="bg-[#181310] border border-[#3C312B] px-2 py-1 text-[10px] max-h-24 overflow-y-auto tabular-nums">
                <div className="font-bold text-[#F4B43A] mb-0.5">
                  Last 10 Boss Hits (raw · mult → final)
                </div>
                {debug.boss.bossHitLog.map((h) => (
                  <div key={h.id} className="flex justify-between gap-1 border-b border-[#29211C] py-0.5">
                    <span className="truncate">{h.stepName}</span>
                    <span className="shrink-0">
                      {h.rawDamage} · {h.cappedMult}x ({h.flags}) → <b>{h.finalDamage}</b>
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-boss-p2"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onForceBossPhase(2);
                }}
                className="cursor-pointer py-1 px-1.5 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold text-[10px]"
              >
                Skip to Phase 2
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-boss-p3"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onForceBossPhase(3);
                }}
                className="cursor-pointer py-1 px-1.5 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold text-[10px]"
              >
                Skip to Phase 3
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-boss-break"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerBossBreak();
                }}
                className="cursor-pointer py-1 px-1.5 bg-[#6B4E23] hover:bg-[#85622D] border border-[#14100D] font-bold text-[10px] text-[#FFE066]"
              >
                Trigger Break
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-boss-kill"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onKillBoss();
                }}
                className="cursor-pointer py-1 px-1.5 bg-[#73372C] hover:bg-[#8C4538] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
              >
                Kill Boss
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-boss-spawn-arena"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSpawnBossInArena('bramble_warden');
                }}
                className="cursor-pointer py-1 px-1.5 bg-[#2B59A3] hover:bg-[#376EC4] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
              >
                Spawn Bramble Throne
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-boss-spawn-ossuary"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSpawnBossInArena('ossuary_king');
                }}
                className="cursor-pointer py-1 px-1.5 bg-[#4C3B6E] hover:bg-[#604B8B] border border-[#14100D] font-bold text-[10px] text-[#FFF9EB]"
              >
                Spawn Bone Regent
              </button>
            </div>

            <div className="bg-[#1A1512] border border-[#3C312B] p-1.5 text-[10px] flex flex-col gap-1">
              <div className="flex justify-between">
                <span className="text-[#9E9584]">Orbiters / Safe Path:</span>
                <span>
                  {debug.crypt.bossOrbitersAlive}/{debug.crypt.bossOrbitersTotal} ·{' '}
                  <span className={debug.crypt.safeCollapsePath ? 'text-[#56FF8C]' : 'text-[#FF5A5A]'}>
                    {debug.crypt.safeCollapsePath ? 'Path OK' : 'Blocked'}
                  </span>
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onBreakBossOrbiters();
                  }}
                  className="cursor-pointer py-0.5 px-1 bg-[#523828] hover:bg-[#6B4A35] border border-[#14100D] font-bold text-[9px] text-[#FFF3D1]"
                >
                  Break Orbiters
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleHazards();
                  }}
                  className="cursor-pointer py-0.5 px-1 bg-[#2D3846] hover:bg-[#3A4A5D] border border-[#14100D] font-bold text-[9px] text-[#FFF3D1]"
                >
                  Hazards: {debug.crypt.hazardsEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTriggerCollapseTiles();
                  }}
                  className="cursor-pointer py-0.5 px-1 bg-[#462D3E] hover:bg-[#5E3C53] border border-[#14100D] font-bold text-[9px] text-[#FFF3D1]"
                >
                  Collapse Tiles
                </button>
              </div>
            </div>

            <label className="flex items-center justify-between bg-[#1A1512] px-2 py-1 border border-[#3C312B] text-[10px] cursor-pointer">
              <span>Show Telegraph Zones</span>
              <input
                type="checkbox"
                checked={debug.toggles.showTelegraphs}
                onChange={(e) => onUpdateToggles({ showTelegraphs: e.target.checked })}
              />
            </label>
          </div>
        )}
      </div>

      {/* Room Switcher & Wave Spawner */}
      <div className="mb-1.5 border-b border-[#3C312B] pb-1.5">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setArenaOpen((v) => !v)}
          className="cursor-pointer w-full flex items-center justify-between font-extrabold text-[#FFE066] mb-1"
        >
          <span>Arena & Wave Spawner</span>
          <span>{arenaOpen ? '▾' : '▸'}</span>
        </button>
        {arenaOpen && (
          <div className="flex flex-col gap-1.5 text-[#E5DCC8]">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-room-courtyard"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSwitchRoom(PHASE1_TEST_ROOM.id);
                }}
                className={`cursor-pointer py-1 px-1.5 border font-bold text-[10px] ${
                  debug.roomId === PHASE1_TEST_ROOM.id
                    ? 'bg-[#3B5946] border-[#56FF8C] text-[#FFF3D1]'
                    : 'bg-[#1A1512] border-[#3C312B] text-[#B8AE9B] hover:bg-[#2B221D]'
                }`}
              >
                Training Courtyard
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-room-arena"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSwitchRoom(COMBAT_ARENA_ROOM.id);
                }}
                className={`cursor-pointer py-1 px-1.5 border font-bold text-[10px] ${
                  debug.roomId === COMBAT_ARENA_ROOM.id
                    ? 'bg-[#73372C] border-[#FF9B6A] text-[#FFF3D1]'
                    : 'bg-[#1A1512] border-[#3C312B] text-[#B8AE9B] hover:bg-[#2B221D]'
                }`}
              >
                Combat Arena
              </button>
            </div>

            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums text-[10px] bg-[#181310] border border-[#3C312B] px-2 py-1">
              <span>Encounter: {debug.encounterStatus}</span>
              <span>
                Wave: {debug.waveNumber}/{debug.totalWaves || 1}
              </span>
              <span>Enemies: {debug.enemyCount}</span>
              <span>
                Tokens: {debug.activeTokenHolders.length}/{debug.maxAttackTokens}
              </span>
              <span>Hazards: {debug.hazardCount}</span>
              <span>
                Destructibles: {debug.destructibleRemaining} {debug.inBogSlow ? '· Bog Slow' : ''}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                aria-label="Wave spawner archetype"
                data-testid="f3-spawn-archetype"
                value={spawnArchetype}
                onChange={(e) => setSpawnArchetype(e.target.value as EnemyArchetypeId)}
                className="flex-1 min-w-0 bg-[#181310] border border-[#3C312B] text-[#FFF3D1] text-[10px] px-1.5 py-1"
              >
                {SPAWNABLE_ARCHETYPE_IDS.map((aid) => (
                  <option key={aid} value={aid}>
                    {ENEMIES[aid].name} ({ENEMIES[aid].role})
                  </option>
                ))}
                <option value="thorn_sprite">
                  {ENEMIES.thorn_sprite.name} (minion)
                </option>
              </select>
              <input
                type="number"
                aria-label="Wave spawner count"
                data-testid="f3-spawn-count"
                min={1}
                max={5}
                value={spawnCount}
                onChange={(e) => setSpawnCount(Math.max(1, Math.min(5, Number(e.target.value) || 1)))}
                className="w-11 bg-[#181310] border border-[#3C312B] text-[#FFF3D1] text-[10px] px-1.5 py-1 tabular-nums"
              />
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-spawn-now"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSpawnWave(spawnArchetype, spawnCount);
                }}
                className="cursor-pointer px-2 py-1 bg-[#FF7B4A] hover:bg-[#FF8F63] text-[#FFF9EB] border border-[#14100D] font-bold text-[10px]"
              >
                Spawn Now
              </button>
            </div>

            <button
              type="button"
              tabIndex={-1}
              data-testid="f3-restart-run"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestartRun();
              }}
              className="cursor-pointer w-full py-1 bg-[#3A302A] hover:bg-[#4D4038] text-[#FFF3D1] border border-[#14100D] font-bold text-[10px]"
            >
              Restart Run (Reset Sim Clock)
            </button>
          </div>
        )}
      </div>

      {/* Player & Dash Section */}
      <div className="mb-1.5 border-b border-[#3C312B] pb-1.5">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setPlayerOpen((v) => !v)}
          className="cursor-pointer w-full flex items-center justify-between font-extrabold text-[#85BDFC] mb-0.5"
        >
          <span>Player</span>
          <span>{playerOpen ? '▾' : '▸'}</span>
        </button>
        {playerOpen && (
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums text-[#E5DCC8]">
            <span>
              Pos: {debug.playerX}, {debug.playerZ}
            </span>
            <span>
              Vel: {debug.playerVx}, {debug.playerVz}
            </span>
            <span>State: {debug.playerState}</span>
            <span>
              Hp: {debug.hp}/{debug.maxHp}
            </span>
            <span>
              Armor: {debug.armor}/{debug.maxArmor} {debug.armorRegenActive ? '(Regen)' : ''}
            </span>
            <span>I-frames: {debug.dashIFrameMs} ms</span>
            <span>Hitstop: {debug.hitstopRemainingMs} ms</span>
            <span>Parry win: {debug.parryWindowRemainingMs} ms</span>
            <span>Guard: {debug.guardHeld ? 'Held' : 'Off'}</span>
            <span>
              Combo: {debug.comboStep + 1} ({debug.attackPhase})
            </span>
            <span>Counter: {debug.counterBuffSec}s</span>
            <span className="col-span-2 text-[#8CFFA8]" data-testid="f3-dash-mode">
              Dash dir mode: {debug.dashDirMode}
            </span>
            <span>
              Dash dir: ({debug.dashDirX}, {debug.dashDirZ})
            </span>
            <span>
              Backstep ray: {debug.backstepRayBlocked ? 'Blocked' : 'Clear'}
            </span>
            <span>Dash cd: {debug.dashCooldown}s</span>
            <span>
              Q cd: {debug.skillQCooldown}s · E cd: {debug.skillECooldown}s
            </span>
            <span className="col-span-2 text-[#F4B43A]" data-testid="f3-sparrer-state">
              Sparrer AI: {debug.sparrerState} ({debug.sparrerTimerSec}s)
            </span>
          </div>
        )}
      </div>

      {/* Character Section */}
      <div className="mb-1.5 border-b border-[#3C312B] pb-1.5">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setCharOpen((v) => !v)}
          className="cursor-pointer w-full flex items-center justify-between font-extrabold text-[#4CE8FF] mb-1"
        >
          <span>Character ({debug.characterName})</span>
          <span>{charOpen ? '▾' : '▸'}</span>
        </button>
        {charOpen && (
          <div className="flex flex-col gap-1 text-[#E5DCC8]">
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums">
              <span>
                Hero: {debug.characterName} ({debug.characterId})
              </span>
              <span>
                Energy: {debug.energy}/{debug.maxEnergy}
              </span>
              <span>
                Dash: {charDef.dash.name} ({charDef.dash.mechanic})
              </span>
              <span>
                Skills: {charDef.skillQ.name} / {charDef.skillE.name}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-jump-lobby"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onJumpToLobby();
                }}
                className="cursor-pointer py-1 px-1.5 bg-[#3B5946] hover:bg-[#4B7058] text-[#FFF9EB] border border-[#14100D] font-bold"
              >
                Jump to Lobby
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="f3-swap-hero"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSwapCharacter();
                }}
                className="cursor-pointer py-1 px-1.5 bg-[#2B59A3] hover:bg-[#376EC4] text-[#FFF9EB] border border-[#14100D] font-bold"
              >
                Swap Hero (Bram / Lyra)
              </button>
            </div>
            <label className="flex items-center justify-between bg-[#1A1512] px-2 py-1 border border-[#3C312B] text-[10px] cursor-pointer">
              <span>Unlock All Heroes</span>
              <input
                type="checkbox"
                data-testid="f3-unlock-all-heroes"
                checked={debug.toggles.unlockAllHeroes}
                onChange={(e) => onUpdateToggles({ unlockAllHeroes: e.target.checked })}
              />
            </label>
          </div>
        )}
      </div>

      {/* Weapons & Per-Weapon Tuners */}
      <div className="mb-1.5 border-b border-[#3C312B] pb-1.5">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setWeaponOpen((v) => !v)}
          className="cursor-pointer w-full flex items-center justify-between font-extrabold text-[#F4B43A] mb-1"
        >
          <span>Weapons ({WEAPONS[debug.weaponId]?.name ?? debug.weaponId})</span>
          <span>{weaponOpen ? '▾' : '▸'}</span>
        </button>
        {weaponOpen && (
          <div className="flex flex-col gap-1.5 text-[#E5DCC8]">
            <div className="grid grid-cols-2 gap-1.5" data-testid="f3-weapon-slots">
              {[0, 1].map((idx) => {
                const slotId = debug.weaponSlots[idx];
                const active = debug.activeSlotIndex === idx;
                const label = slotId ? WEAPONS[slotId]?.name ?? slotId : 'Bare Hands (Base)';
                return (
                  <div
                    key={idx}
                    className={`px-2 py-1 border ${
                      active
                        ? 'bg-[#362B24] border-[#FF9B6A] text-[#FFF3D1]'
                        : 'bg-[#1A1512] border-[#3C312B] text-[#B8AE9B]'
                    }`}
                  >
                    <div className="text-[10px] font-bold">
                      Slot {idx + 1} {active ? '(Active)' : ''}
                    </div>
                    <div className="font-bold truncate">{label}</div>
                  </div>
                );
              })}
            </div>

            {/* Per-Weapon Rolling DPS */}
            <div className="bg-[#181310] border border-[#3C312B] p-1.5" data-testid="f3-weapon-dps">
              <div className="text-[10px] font-bold text-[#B8D8B0] mb-0.5">
                Per-Weapon Rolling DPS
              </div>
              {weaponDpsEntries.length === 0 ? (
                <div className="text-[10px] text-[#9E9482]">Deal damage to measure weapon DPS.</div>
              ) : (
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums text-[10px]">
                  {weaponDpsEntries.map(([wid, stat]) => (
                    <div key={wid} className="flex justify-between">
                      <span className="truncate text-[#FFF3D1]">
                        {WEAPONS[wid]?.name ?? wid}
                      </span>
                      <span className="text-[#F4B43A] font-bold">
                        {stat.dps} dps ({stat.totalDamage})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Per-Weapon Tuner Override */}
            <div className="bg-[#181310] border border-[#3C312B] p-1.5 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-[#FF9B6A]">Weapon Tuner</span>
                <select
                  aria-label="Weapon tuner target"
                  value={tunerWeaponChoice}
                  onChange={(e) => setTunerWeaponChoice(e.target.value)}
                  className="bg-[#231D19] border border-[#3C312B] text-[#FFF3D1] text-[10px] px-1.5 py-0.5"
                >
                  <option value="active">
                    Active ({WEAPONS[debug.weaponId]?.name ?? debug.weaponId})
                  </option>
                  {TUNABLE_WEAPON_IDS.map((wid) => (
                    <option key={wid} value={wid}>
                      {WEAPONS[wid]?.name ?? wid}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
                <TunerSlider
                  label="Damage Mult"
                  value={weaponTuner.damageMult}
                  min={0.5}
                  max={2.5}
                  step={0.05}
                  suffix="x"
                  onChange={(v) => onUpdateWeaponTuner(editedWeaponId, { damageMult: v })}
                />
                <TunerSlider
                  label="Rate Mult"
                  value={weaponTuner.fireRateMult}
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  suffix="x"
                  onChange={(v) => onUpdateWeaponTuner(editedWeaponId, { fireRateMult: v })}
                />
                <TunerSlider
                  label="Knockback Mult"
                  value={weaponTuner.knockbackMult}
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  suffix="x"
                  onChange={(v) => onUpdateWeaponTuner(editedWeaponId, { knockbackMult: v })}
                />
                <label className="flex flex-col gap-0 text-[10px] text-[#E5DCC8]">
                  <span>Hitstop Tier</span>
                  <select
                    aria-label="Weapon hitstop tier"
                    value={weaponTuner.hitstopTier}
                    onChange={(e) =>
                      onUpdateWeaponTuner(editedWeaponId, {
                        hitstopTier: e.target.value as HitstopTier,
                      })
                    }
                    className="bg-[#231D19] border border-[#3C312B] text-[#FFF3D1] text-[10px] px-1 py-0.5"
                  >
                    <option value="light">light</option>
                    <option value="medium">medium</option>
                    <option value="heavy">heavy</option>
                  </select>
                </label>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Combat Feel Section */}
      <div className="mb-1.5 border-b border-[#3C312B] pb-1.5">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setCombatOpen((v) => !v)}
          className="cursor-pointer w-full flex items-center justify-between font-extrabold text-[#FF9B6A] mb-1"
        >
          <span>Combat & Feel Tuners</span>
          <span>{combatOpen ? '▾' : '▸'}</span>
        </button>

        {combatOpen && (
          <div className="flex flex-col gap-1.5">
            {/* Debug Toggles */}
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-1 bg-[#1A1512] px-2 py-1.5 border border-[#3C312B] text-[10px]">
              <label className="flex items-center justify-between gap-1 cursor-pointer">
                <span>Force parry window visible</span>
                <input
                  type="checkbox"
                  checked={debug.toggles.forceParryWindowVisible}
                  onChange={(e) =>
                    onUpdateToggles({ forceParryWindowVisible: e.target.checked })
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-1 cursor-pointer">
                <span>Hitboxes / hurtboxes</span>
                <input
                  type="checkbox"
                  checked={debug.toggles.showHitboxes}
                  onChange={(e) => onUpdateToggles({ showHitboxes: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between gap-1 cursor-pointer">
                <span>Telegraph zones</span>
                <input
                  type="checkbox"
                  checked={debug.toggles.showTelegraphs}
                  onChange={(e) => onUpdateToggles({ showTelegraphs: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between gap-1 cursor-pointer">
                <span>AI debug overlay</span>
                <input
                  type="checkbox"
                  data-testid="f3-toggle-ai-debug"
                  checked={debug.toggles.showAiDebug}
                  onChange={(e) => onUpdateToggles({ showAiDebug: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between gap-1 cursor-pointer">
                <span>Screen shake enabled</span>
                <input
                  type="checkbox"
                  checked={t.shakeEnabled}
                  onChange={(e) => onUpdateTuners({ shakeEnabled: e.target.checked })}
                />
              </label>
            </div>

            {/* Sliders */}
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
              <TunerSlider
                label="Hitstop Light"
                value={t.hitstopLightMs}
                min={20}
                max={120}
                step={2}
                suffix="ms"
                onChange={(v) => onUpdateTuners({ hitstopLightMs: v })}
              />
              <TunerSlider
                label="Hitstop Med"
                value={t.hitstopMediumMs}
                min={30}
                max={140}
                step={2}
                suffix="ms"
                onChange={(v) => onUpdateTuners({ hitstopMediumMs: v })}
              />
              <TunerSlider
                label="Hitstop Heavy"
                value={t.hitstopHeavyMs}
                min={60}
                max={200}
                step={5}
                suffix="ms"
                onChange={(v) => onUpdateTuners({ hitstopHeavyMs: v })}
              />
              <TunerSlider
                label="Crit Bonus"
                value={t.hitstopCritBonusMs}
                min={0}
                max={80}
                step={5}
                suffix="ms"
                onChange={(v) => onUpdateTuners({ hitstopCritBonusMs: v })}
              />
              <TunerSlider
                label="Hitstop Parry"
                value={t.hitstopParryMs}
                min={60}
                max={240}
                step={5}
                suffix="ms"
                onChange={(v) => onUpdateTuners({ hitstopParryMs: v })}
              />
              <TunerSlider
                label="Parry Window"
                value={t.parryWindowMs}
                min={60}
                max={220}
                step={5}
                suffix="ms"
                onChange={(v) => onUpdateTuners({ parryWindowMs: v })}
              />
              <TunerSlider
                label="Shake Scale"
                value={t.shakeTraumaScale}
                min={0}
                max={2}
                step={0.1}
                suffix="x"
                onChange={(v) => onUpdateTuners({ shakeTraumaScale: v })}
              />
              <TunerSlider
                label="Shake Decay"
                value={t.shakeDecay}
                min={1}
                max={10}
                step={0.5}
                onChange={(v) => onUpdateTuners({ shakeDecay: v })}
              />
              <TunerSlider
                label="KB Light"
                value={t.knockbackLightMult}
                min={0.3}
                max={2.5}
                step={0.05}
                suffix="x"
                onChange={(v) => onUpdateTuners({ knockbackLightMult: v })}
              />
              <TunerSlider
                label="KB Medium"
                value={t.knockbackMediumMult}
                min={0.3}
                max={2.5}
                step={0.05}
                suffix="x"
                onChange={(v) => onUpdateTuners({ knockbackMediumMult: v })}
              />
              <TunerSlider
                label="KB Heavy"
                value={t.knockbackHeavyMult}
                min={0.1}
                max={2.0}
                step={0.05}
                suffix="x"
                onChange={(v) => onUpdateTuners({ knockbackHeavyMult: v })}
              />
              <TunerSlider
                label="KB Armored"
                value={t.knockbackArmoredMult}
                min={0.1}
                max={2.0}
                step={0.05}
                suffix="x"
                onChange={(v) => onUpdateTuners({ knockbackArmoredMult: v })}
              />
              <TunerSlider
                label="FOV Punch"
                value={t.fovPunchDeg}
                min={0}
                max={4}
                step={0.2}
                suffix="°"
                onChange={(v) => onUpdateTuners({ fovPunchDeg: v })}
              />
              <TunerSlider
                label="Dash I-Frames"
                value={t.dashIFrameMs}
                min={80}
                max={320}
                step={10}
                suffix="ms"
                onChange={(v) => onUpdateTuners({ dashIFrameMs: v })}
              />
              <TunerSlider
                label="Slow-Mo Scale"
                value={t.parrySlowMoScale}
                min={0.05}
                max={0.8}
                step={0.05}
                suffix="x"
                onChange={(v) => onUpdateTuners({ parrySlowMoScale: v })}
              />
              <TunerSlider
                label="Slow-Mo Dur"
                value={t.parrySlowMoDurationMs}
                min={100}
                max={600}
                step={10}
                suffix="ms"
                onChange={(v) => onUpdateTuners({ parrySlowMoDurationMs: v })}
              />
              <TunerSlider
                label="Armor Delay"
                value={t.armorRegenDelaySec}
                min={0.5}
                max={6.0}
                step={0.2}
                suffix="s"
                onChange={(v) => onUpdateTuners({ armorRegenDelaySec: v })}
              />
              <TunerSlider
                label="Armor Rate"
                value={t.armorRegenIntervalSec}
                min={0.2}
                max={2.0}
                step={0.1}
                suffix="s"
                onChange={(v) => onUpdateTuners({ armorRegenIntervalSec: v })}
              />
            </div>

            {/* Save / Load / Reset Buttons */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                onClick={onSaveTuners}
                className="cursor-pointer flex-1 py-1 bg-[#3B5946] hover:bg-[#4B7058] border border-[#14100D] font-bold"
              >
                Save
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={onLoadTuners}
                className="cursor-pointer flex-1 py-1 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold"
              >
                Load
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={onResetTuners}
                className="cursor-pointer flex-1 py-1 bg-[#73372C] hover:bg-[#8C4538] border border-[#14100D] font-bold"
              >
                Reset
              </button>
            </div>

            {/* Defense Event Log (PARRY, PERFECT_DODGE, GUARD_BLOCK) */}
            <div className="bg-[#181310] border border-[#3C312B] p-1.5">
              <div className="font-bold text-[#4CE8FF] mb-1">
                Defense Event Log ({debug.eventLog.length})
              </div>
              {debug.eventLog.length === 0 ? (
                <div className="text-[11px] text-[#9E9482]">
                  No parry / dodge / block events yet.
                </div>
              ) : (
                <div
                  data-testid="f3-event-log"
                  className="flex flex-col gap-0.5 max-h-28 overflow-y-auto tabular-nums text-[10px]"
                >
                  {debug.eventLog.map((ev) => (
                    <div
                      key={ev.id}
                      data-event-row="true"
                      className="flex items-center justify-between gap-2 border-b border-[#29211C] pb-0.5"
                    >
                      <span className="text-[#4CE8FF] font-bold shrink-0">
                        {ev.timeSec}s · {ev.type}
                      </span>
                      <span className="truncate text-[#E5DCC8]">
                        {ev.attacker} → {ev.result}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Last 10 Hits Log */}
            <div className="bg-[#181310] border border-[#3C312B] p-1.5">
              <div className="font-bold text-[#F4B43A] mb-1">
                Last 10 Hits ({debug.hitLog.length})
              </div>
              {debug.hitLog.length === 0 ? (
                <div className="text-[11px] text-[#9E9482]">No hits recorded yet.</div>
              ) : (
                <div
                  data-testid="f3-hit-log"
                  className="flex flex-col gap-0.5 max-h-36 overflow-y-auto tabular-nums text-[10px]"
                >
                  {debug.hitLog.map((h) => (
                    <div
                      key={h.id}
                      data-hit-row="true"
                      className="flex items-center justify-between gap-2 border-b border-[#29211C] pb-0.5"
                    >
                      <span className="truncate text-[#FFF3D1]">
                        {h.stepName} → {h.targetName}
                      </span>
                      <span className="shrink-0 text-[#E5DCC8]">
                        {h.damage}
                        {h.isCrit ? '!' : ''} · {h.hitstopMs}ms · kb {h.knockback} ·{' '}
                        {h.distanceTravelled}m
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* VFX & Bloom Section */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="font-extrabold text-[#F4B43A]">VFX & Bloom</span>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenVfxLab();
            }}
            className="cursor-pointer px-2 py-0.5 bg-[#FF7B4A] hover:bg-[#FF8F63] text-[#FFF9EB] border border-[#14100D] text-[10px] font-bold"
          >
            Open VFXLab
          </button>
        </div>
        <div className="bg-[#181310] border border-[#3C312B] px-2 py-1.5 flex flex-col gap-1.5 text-[10px]">
          <div className="flex items-center justify-between tabular-nums">
            <span className="text-[#E5DCC8]">
              Tier: <strong className="text-[#FFF3D1]">{debug.vfx.budget.tier}</strong> (
              {debug.vfx.budget.downgradeStage})
            </span>
            <span className="text-[#9E9584]">
              Particles: <strong className="text-[#FFF3D1]">{debug.vfx.particleCount}</strong>
            </span>
          </div>

          <div>
            <div className="flex items-center justify-between tabular-nums mb-0.5">
              <span className="text-[#E5DCC8]">VFX Draw Calls</span>
              <span
                className={
                  debug.vfx.budget.drawCallsUsed > debug.vfx.budget.drawCallBudget
                    ? 'font-bold text-[#FF4B4B]'
                    : 'font-bold text-[#56FF8C]'
                }
              >
                {debug.vfx.budget.drawCallsUsed} / {debug.vfx.budget.drawCallBudget}
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#14100D] border border-[#3C312B] overflow-hidden">
              <div
                style={{
                  width: `${Math.min(
                    100,
                    (debug.vfx.budget.drawCallsUsed /
                      Math.max(1, debug.vfx.budget.drawCallBudget)) *
                      100
                  )}%`,
                }}
                className={`h-full ${
                  debug.vfx.budget.drawCallsUsed > debug.vfx.budget.drawCallBudget
                    ? 'bg-[#FF4B4B]'
                    : 'bg-[#56FF8C]'
                }`}
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[#E5DCC8]">
              Bloom: {debug.bloom.bloomSupported ? (debug.bloom.enabled ? 'On' : 'Off') : 'Fallback (Off)'}
            </span>
            <span className="text-[#9E9584]">
              Depth: {debug.bloom.depthSupported && debug.bloom.depthSoftEnabled ? 'Soft' : 'Off'}
            </span>
          </div>
          <button
            type="button"
            tabIndex={-1}
            disabled={!debug.bloom.bloomSupported}
            onClick={(e) => {
              e.currentTarget.blur();
              onUpdateBloom({ enabled: !debug.bloom.enabled });
            }}
            className="cursor-pointer disabled:opacity-50 px-2 py-1 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] text-[10px] font-bold text-[#FFF3D1]"
          >
            {debug.bloom.enabled ? 'Disable Bloom' : 'Enable Bloom'}
          </button>
          <TunerSlider
            label="Bloom Threshold"
            value={Number(debug.bloom.threshold.toFixed(2))}
            min={0.8}
            max={2.0}
            step={0.05}
            onChange={(v) => onUpdateBloom({ threshold: v })}
          />
          <TunerSlider
            label="Bloom Intensity"
            value={Number(debug.bloom.strength.toFixed(2))}
            min={0}
            max={1.2}
            step={0.05}
            onChange={(v) => onUpdateBloom({ strength: v })}
          />
          <TunerSlider
            label="Bloom Radius"
            value={Number(debug.bloom.radius.toFixed(2))}
            min={0}
            max={0.8}
            step={0.02}
            onChange={(v) => onUpdateBloom({ radius: v })}
          />

          <div className="flex items-center justify-between pt-1 border-t border-[#3C312B]">
            <span className="text-[#E5DCC8] tabular-nums">
              Hot-path allocs: <strong>{debug.vfx.hotPathAllocations}</strong>
            </span>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRunVfxAllocCheck();
              }}
              className="cursor-pointer px-2 py-0.5 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold"
            >
              Check Allocs
            </button>
          </div>

          <div className="flex items-center justify-between tabular-nums">
            <span className="text-[#E5DCC8]">
              Telegraphs: <strong className="text-[#FF2E7E]">{debug.vfx.telegraphCount}</strong> (
              {debug.vfx.telegraphDrawCalls} dc)
            </span>
            <span className="text-[#9E9584]">
              P0/1/2/3: {debug.vfx.budget.p0DrawCalls}/{debug.vfx.budget.p1DrawCalls}/
              {debug.vfx.budget.p2DrawCalls}/{debug.vfx.budget.p3DrawCalls}
            </span>
          </div>

          <div className="text-[#E5DCC8] tabular-nums">
            Parry Cues:{' '}
            {debug.vfx.parryCueLog.length === 0
              ? 'none'
              : debug.vfx.parryCueLog
                  .slice(-3)
                  .map((c) => `${c.attackerId}@${c.remainingMs}ms`)
                  .join(', ')}
          </div>

          <div className="flex items-center justify-between tabular-nums">
            <span className="text-[#E5DCC8]">Legacy VFX calls this frame:</span>
            <strong
              className={
                debug.vfx.legacyVfxCallsThisFrame === 0
                  ? 'text-[#56FF8C]'
                  : 'text-[#FF4B4B]'
              }
            >
              {debug.vfx.legacyVfxCallsThisFrame}
            </strong>
          </div>

          <div className="text-[#9E9584] truncate" title={debug.vfx.rendererString}>
            GL: {debug.vfx.rendererString}
          </div>

          <div className="grid grid-cols-2 gap-1 pt-1 border-t border-[#3C312B]">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onUpdatePerf({ msaaEnabled: !debug.vfx.perfOptions.msaaEnabled });
              }}
              className="cursor-pointer px-1.5 py-0.5 bg-[#2B231F] hover:bg-[#3A302A] border border-[#14100D] font-bold text-[#E5DCC8]"
            >
              MSAA: {debug.vfx.perfOptions.msaaEnabled ? '4x' : 'Off'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onUpdatePerf({ bloomHalfRes: !debug.vfx.perfOptions.bloomHalfRes });
              }}
              className="cursor-pointer px-1.5 py-0.5 bg-[#2B231F] hover:bg-[#3A302A] border border-[#14100D] font-bold text-[#E5DCC8]"
            >
              Bloom Res: {debug.vfx.perfOptions.bloomHalfRes ? 'Half' : 'Full'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onUpdatePerf({ depthPrepassEnabled: !debug.vfx.perfOptions.depthPrepassEnabled });
              }}
              className="cursor-pointer px-1.5 py-0.5 bg-[#2B231F] hover:bg-[#3A302A] border border-[#14100D] font-bold text-[#E5DCC8]"
            >
              Depth Pass: {debug.vfx.perfOptions.depthPrepassEnabled ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onUpdatePerf({ halfFloatEnabled: !debug.vfx.perfOptions.halfFloatEnabled });
              }}
              className="cursor-pointer px-1.5 py-0.5 bg-[#2B231F] hover:bg-[#3A302A] border border-[#14100D] font-bold text-[#E5DCC8]"
            >
              HalfFloat: {debug.vfx.perfOptions.halfFloatEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="text-[#E5DCC8]">
            Active: {debug.vfx.activeEffects.length > 0 ? debug.vfx.activeEffects.join(', ') : 'none'}
          </div>

          <div className="max-h-28 overflow-y-auto border-t border-[#3C312B] pt-1 flex flex-col gap-0.5 tabular-nums">
            <div className="text-[#9E9584] font-bold">Last 20 Gameplay VFX Events</div>
            {debug.vfx.lastEvents.length === 0 ? (
              <div className="text-[#9E9584]">No VFX events yet</div>
            ) : (
              debug.vfx.lastEvents
                .slice()
                .reverse()
                .map((ev, idx) => (
                  <div key={`${ev.effectId}-${idx}`} className="flex justify-between gap-1 text-[#E5DCC8]">
                    <span className="font-bold text-[#4CE8FF] truncate">
                      {ev.eventName} → {ev.effectId}
                    </span>
                    <span className="shrink-0 text-[#9E9584]">{ev.beatTimings}</span>
                  </div>
                ))
            )}
          </div>
        </div>
      </div>

      {/* Seed Section */}
      <div>
        <div className="font-extrabold text-[#F4B43A] mb-1">Run Seed</div>
        <div className="flex items-center gap-1.5 mb-1.5">
          <code className="px-2 py-1 bg-[#181310] border border-[#3C312B] flex-1 truncate">
            {debug.seed}
          </code>
          <button
            type="button"
            tabIndex={-1}
            onClick={handleCopySeed}
            className="cursor-pointer px-2 py-1 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            aria-label="Seed input"
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
            className="px-2 py-1 bg-[#181310] border border-[#3C312B] flex-1 min-w-0 text-[#FFF3D1]"
          />
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onReloadSeed(seedInput);
            }}
            className="cursor-pointer px-2.5 py-1 bg-[#FF7B4A] hover:bg-[#FF8F63] text-[#FFF9EB] border border-[#14100D] font-bold"
          >
            Reload
          </button>
        </div>
      </div>
    </aside>
  );
}
