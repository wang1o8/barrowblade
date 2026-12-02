import type { HudSnapshot } from '../game/GameEngine';
import { HandDrawnPanel } from './HandDrawnPanel';

interface LobbyOverlayProps {
  hud: HudSnapshot;
  onBackToTitle: () => void;
  onStartRun: () => void;
}

export function LobbyOverlay({ hud, onBackToTitle, onStartRun }: LobbyOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6"
      data-testid="lobby-overlay"
    >
      {/* Projected 3D Hero Name Tags & "Start Run" Portal Label */}
      {hud.lobbyLabels.map((lbl) => (
        <div
          key={lbl.id}
          style={{
            position: 'fixed',
            left: `${lbl.screenX.toFixed(1)}px`,
            top: `${lbl.screenY.toFixed(1)}px`,
            transform: 'translate(-50%, -100%)',
          }}
          className={`px-2 py-0.5 text-[11px] font-black border-2 border-[#1E1713] shadow-[0_2px_0_#1E1713] whitespace-nowrap ${
            lbl.isPortal
              ? 'bg-[#3CE09B] text-[#14100D]'
              : lbl.unlocked
              ? 'bg-[#2E2621] text-[#FFF3D1]'
              : 'bg-[#1D1815] text-[#9E9482]'
          }`}
        >
          {lbl.text}
        </div>
      ))}

      {/* Top Row: "Select a hero" Banner (Center-Left) + Coin Counter (Top-Right) */}
      <div className="flex items-start justify-between gap-4">
        <HandDrawnPanel variant="slab" fill="rgba(46, 38, 33, 0.92)">
          <div className="px-4 py-2 text-xs text-[#FFF3D1]">
            <div className="font-black text-sm text-[#FFE066]">Select a hero</div>
            <div className="text-[11px] text-[#E6DAC2]">
              Active: <span className="font-bold text-[#85BDFC]">{hud.characterName}</span> · Walk to a hero and press R to switch
            </div>
          </div>
        </HandDrawnPanel>

        <div className="flex items-center gap-2 pointer-events-auto">
          <HandDrawnPanel variant="tag" fill="rgba(46, 38, 33, 0.92)">
            <div className="px-3.5 py-1.5 text-xs font-extrabold text-[#FFE066] tabular-nums">
              {hud.coins} Gold
            </div>
          </HandDrawnPanel>
          <button
            type="button"
            tabIndex={-1}
            data-testid="lobby-start-run-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onStartRun();
            }}
            className="cursor-pointer px-4 py-2 bg-[#3CE09B] hover:bg-[#52F2AE] text-[#14100D] font-black text-xs border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
          >
            Start Run
          </button>
        </div>
      </div>

      {/* Center Prompts: Hero Switch Prompt & Stat Card */}
      <div className="mx-auto flex flex-col items-center gap-2">
        {hud.interactPrompt && (
          <HandDrawnPanel variant="tag" fill="rgba(35, 29, 25, 0.94)">
            <div className="px-4 py-1.5 text-xs font-extrabold text-[#FFE066]">
              {hud.interactPrompt}
            </div>
          </HandDrawnPanel>
        )}

        {hud.lobbyHeroCard && (
          <HandDrawnPanel variant="crest" fill="rgba(38, 31, 27, 0.96)" className="max-w-sm">
            <div className="px-5 py-3 text-xs text-[#FFF3D1]" data-testid="lobby-hero-card">
              <div className="font-black text-sm text-[#4CE8FF]">
                {hud.lobbyHeroCard.name} · {hud.lobbyHeroCard.title}
              </div>
              <div className="mt-1 text-[11px] text-[#E6DAC2]">
                <b>Dash:</b> {hud.lobbyHeroCard.dashName} · <b>Q:</b> {hud.lobbyHeroCard.skillQName} · <b>E:</b> {hud.lobbyHeroCard.skillEName}
              </div>
              <div className="mt-1 text-[11px] text-[#B9D4B0]">
                <b>{hud.lobbyHeroCard.passiveName}:</b> {hud.lobbyHeroCard.passiveSummary}
              </div>
            </div>
          </HandDrawnPanel>
        )}
      </div>

      {/* Bottom-Left Home/Back Button */}
      <div className="flex items-end justify-between">
        <button
          type="button"
          tabIndex={-1}
          data-testid="lobby-back-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            onBackToTitle();
          }}
          className="pointer-events-auto cursor-pointer px-4 py-2 bg-[#332A24] hover:bg-[#443830] text-[#FFF3D1] font-extrabold text-xs border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
        >
          Back to Title
        </button>
      </div>
    </div>
  );
}
