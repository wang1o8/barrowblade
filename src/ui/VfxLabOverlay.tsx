import {
  MAX_HOLD_MS,
  MIN_HOLD_MS,
  VFX_BEAT_ORDER,
  VFX_EFFECT_IDS,
  VFX_EFFECTS,
  getVfxTotalDurationMs,
  type VfxBeatName,
} from '../data/vfx';
import type { VfxQualityTier } from '../systems/vfx/budget';

export interface VfxLabSnapshot {
  selectedEffectId: string;
  playing: boolean;
  loop: boolean;
  speed: 0.1 | 0.25 | 1;
  elapsedMs: number;
  totalMs: number;
  currentBeat: VfxBeatName;
  bloomEnabled: boolean;
  bloomSupported: boolean;
  depthSoftEnabled: boolean;
  depthSupported: boolean;
  tier: VfxQualityTier;
  vfxDrawCalls: number;
  vfxDrawCallBudget: number;
  particleCount: number;
  downgradeStage: string;
  frameMs: number;
  telegraphScrub: number;
  telegraphShape: 'circle' | 'line' | 'cone';
}

interface VfxLabOverlayProps {
  lab: VfxLabSnapshot;
  onSelectEffect: (id: string) => void;
  onPlay: () => void;
  onTogglePause: () => void;
  onToggleLoop: () => void;
  onSetSpeed: (speed: 0.1 | 0.25 | 1) => void;
  onStepFrame: (dir: -1 | 1) => void;
  onToggleBloom: () => void;
  onToggleDepthSoft: () => void;
  onSetTier: (tier: VfxQualityTier) => void;
  onStressTest: () => void;
  onBossStressTest: () => void;
  onScrubTelegraph: (progress: number, shape?: 'circle' | 'line' | 'cone') => void;
  onExit: () => void;
}

export function VfxLabOverlay({
  lab,
  onSelectEffect,
  onPlay,
  onTogglePause,
  onToggleLoop,
  onSetSpeed,
  onStepFrame,
  onToggleBloom,
  onToggleDepthSoft,
  onSetTier,
  onStressTest,
  onBossStressTest,
  onScrubTelegraph,
  onExit,
}: VfxLabOverlayProps) {
  const spec = VFX_EFFECTS[lab.selectedEffectId] ?? VFX_EFFECTS.parry;
  const totalMs = Math.max(1, getVfxTotalDurationMs(spec));
  const holdMs = spec.beats.hold.durationMs;
  const holdInvalid = holdMs < MIN_HOLD_MS || holdMs > MAX_HOLD_MS;
  const overBudget = lab.vfxDrawCalls > lab.vfxDrawCallBudget;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-4 text-[#FFF3D1]">
      {/* Top Bar */}
      <div className="pointer-events-auto flex items-center justify-between bg-[#1F1A17]/92 border-2 border-[#14100D] px-4 py-2 shadow-lg">
        <div className="flex items-center gap-3">
          <span className="font-extrabold text-[#F4B43A] text-sm">VFXLab</span>
          <span className="text-xs text-[#E5DCC8]">
            {spec.label} ({spec.silhouetteId})
          </span>
          {holdInvalid && (
            <span className="text-xs font-bold text-[#FF4B4B]">
              Hold {holdMs}ms out of 50-110ms
            </span>
          )}
          {overBudget && (
            <span className="text-xs font-bold text-[#FF4B4B]">
              Over budget ({lab.vfxDrawCalls}/{lab.vfxDrawCallBudget})
            </span>
          )}
        </div>
        <div className="flex items-center gap-4 text-xs tabular-nums">
          <span>
            Draw calls:{' '}
            <strong className={overBudget ? 'text-[#FF4B4B]' : 'text-[#56FF8C]'}>
              {lab.vfxDrawCalls} / {lab.vfxDrawCallBudget}
            </strong>
          </span>
          <span>
            Particles: <strong>{lab.particleCount}</strong>
          </span>
          <span>
            Downgrade: <strong>{lab.downgradeStage}</strong>
          </span>
          <span>
            Frame: <strong>{lab.frameMs.toFixed(1)}ms</strong>
          </span>
          <button
            type="button"
            onClick={onStressTest}
            className="cursor-pointer px-2.5 py-1 bg-[#FF7B4A] hover:bg-[#FF8F63] text-[#FFF9EB] border border-[#14100D] font-bold"
          >
            Stress Test
          </button>
          <button
            type="button"
            onClick={onBossStressTest}
            className="cursor-pointer px-2.5 py-1 bg-[#C84B8C] hover:bg-[#E05BA0] text-[#FFF9EB] border border-[#14100D] font-bold"
          >
            Boss Stress
          </button>
          <button
            type="button"
            onClick={onExit}
            className="cursor-pointer px-2.5 py-1 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold"
          >
            Exit VFXLab
          </button>
        </div>
      </div>

      {/* Left Effect List (Grouped by Category) */}
      <div className="pointer-events-auto self-start bg-[#1F1A17]/92 border-2 border-[#14100D] p-2.5 w-56 max-h-[62vh] overflow-y-auto flex flex-col gap-2">
        <div className="text-[11px] font-extrabold text-[#F4B43A]">Effects (data/vfx.ts)</div>
        {(
          [
            ['impacts', 'Impacts'],
            ['defense', 'Defense'],
            ['hands', 'Hands'],
            ['weapons', 'Weapons'],
            ['heroes', 'Heroes'],
            ['enemies', 'Enemies'],
            ['boss', 'Boss'],
            ['room', 'Room'],
            ['crypt', 'Crypt'],
          ] as const
        ).map(([cat, title]) => {
          const ids = VFX_EFFECT_IDS.filter((id) => VFX_EFFECTS[id].category === cat);
          if (ids.length === 0) return null;
          return (
            <div key={cat} className="flex flex-col gap-1">
              <div className="text-[10px] font-bold text-[#9E9584] border-b border-[#3C312B] pb-0.5">
                {title}
              </div>
              {ids.map((id) => {
                const item = VFX_EFFECTS[id];
                const active = id === lab.selectedEffectId;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectEffect(id)}
                    className={`cursor-pointer text-left px-2 py-1 text-xs border border-[#14100D] flex items-center justify-between ${
                      active
                        ? 'bg-[#FF7B4A] text-[#FFF9EB] font-bold'
                        : 'bg-[#2B231F] hover:bg-[#3A302A] text-[#E5DCC8]'
                    }`}
                  >
                    <span className="truncate">{item.id}</span>
                    <span className="text-[10px] opacity-80">{getVfxTotalDurationMs(item)}ms</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Bottom Timeline & Controls */}
      <div className="pointer-events-auto bg-[#1F1A17]/92 border-2 border-[#14100D] p-3 flex flex-col gap-2.5">
        {/* 5-beat Timeline Bar */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] tabular-nums">
            <span>
              Beat: <strong className="text-[#4CE8FF]">{lab.currentBeat}</strong>
            </span>
            <span>
              {Math.round(lab.elapsedMs)}ms / {totalMs}ms
            </span>
          </div>
          <div className="flex h-6 w-full border border-[#14100D] overflow-hidden bg-[#14100D]">
            {VFX_BEAT_ORDER.map((beat) => {
              const dur = spec.beats[beat].durationMs;
              const pct = (dur / totalMs) * 100;
              const isCur = lab.currentBeat === beat;
              return (
                <div
                  key={beat}
                  style={{ width: `${pct}%` }}
                  className={`flex items-center justify-center text-[10px] border-r border-[#14100D] last:border-r-0 truncate px-1 ${
                    isCur
                      ? 'bg-[#FF7B4A] text-[#FFF9EB] font-extrabold'
                      : 'bg-[#2C241F] text-[#E5DCC8]'
                  }`}
                  title={`${beat}: ${dur}ms (${spec.beats[beat].hook})`}
                >
                  {beat} ({dur}ms)
                </div>
              );
            })}
          </div>
        </div>

        {/* Playback & Render Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onPlay}
              className="cursor-pointer px-3 py-1 bg-[#56FF8C] text-[#14100D] font-extrabold border border-[#14100D]"
            >
              Play
            </button>
            <button
              type="button"
              onClick={onTogglePause}
              className="cursor-pointer px-2.5 py-1 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold"
            >
              {lab.playing ? 'Pause' : 'Resume'}
            </button>
            <button
              type="button"
              onClick={onToggleLoop}
              className={`cursor-pointer px-2.5 py-1 border border-[#14100D] font-bold ${
                lab.loop ? 'bg-[#F4B43A] text-[#14100D]' : 'bg-[#2B231F] text-[#E5DCC8]'
              }`}
            >
              Loop: {lab.loop ? 'On' : 'Off'}
            </button>
            {([0.1, 0.25, 1] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onSetSpeed(sp)}
                className={`cursor-pointer px-2 py-1 border border-[#14100D] font-bold tabular-nums ${
                  lab.speed === sp
                    ? 'bg-[#4CE8FF] text-[#14100D]'
                    : 'bg-[#2B231F] text-[#E5DCC8]'
                }`}
              >
                {sp}x
              </button>
            ))}
            <button
              type="button"
              onClick={() => onStepFrame(-1)}
              className="cursor-pointer px-2 py-1 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold"
            >
              Step -1f
            </button>
            <button
              type="button"
              onClick={() => onStepFrame(1)}
              className="cursor-pointer px-2 py-1 bg-[#3A302A] hover:bg-[#4D4038] border border-[#14100D] font-bold"
            >
              Step +1f
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!lab.bloomSupported}
              onClick={onToggleBloom}
              className="cursor-pointer disabled:opacity-50 px-2.5 py-1 bg-[#2B231F] hover:bg-[#3A302A] border border-[#14100D] font-bold"
            >
              Bloom: {lab.bloomSupported ? (lab.bloomEnabled ? 'On' : 'Off') : 'Fallback'}
            </button>
            <button
              type="button"
              disabled={!lab.depthSupported}
              onClick={onToggleDepthSoft}
              className="cursor-pointer disabled:opacity-50 px-2.5 py-1 bg-[#2B231F] hover:bg-[#3A302A] border border-[#14100D] font-bold"
            >
              Depth Soft: {lab.depthSupported ? (lab.depthSoftEnabled ? 'On' : 'Off') : 'Off'}
            </button>
            {(['high', 'medium', 'low'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => onSetTier(tier)}
                className={`cursor-pointer px-2 py-1 border border-[#14100D] font-bold ${
                  lab.tier === tier
                    ? 'bg-[#FF7B4A] text-[#FFF9EB]'
                    : 'bg-[#2B231F] text-[#E5DCC8]'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>
        </div>

        {/* Telegraph Windup Scrub */}
        <div className="flex items-center gap-3 border-t border-[#3C312B] pt-2 text-xs">
          <span className="font-bold text-[#FF2E7E]">Telegraph Scrub</span>
          {(['circle', 'line', 'cone'] as const).map((sh) => (
            <button
              key={sh}
              type="button"
              onClick={() => onScrubTelegraph(lab.telegraphScrub || 0.75, sh)}
              className={`cursor-pointer px-2 py-0.5 border border-[#14100D] font-bold ${
                lab.telegraphShape === sh
                  ? 'bg-[#FF2E7E] text-[#FFF9EB]'
                  : 'bg-[#2B231F] text-[#E5DCC8]'
              }`}
            >
              {sh}
            </button>
          ))}
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={lab.telegraphScrub}
            onChange={(e) => onScrubTelegraph(Number(e.target.value))}
            className="flex-1 accent-[#FF2E7E] h-1.5 cursor-pointer"
          />
          <span className="tabular-nums w-12 text-right">
            {Math.round(lab.telegraphScrub * 100)}%
          </span>
        </div>
      </div>
    </div>
  );
}
