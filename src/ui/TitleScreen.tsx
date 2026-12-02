import { useState } from 'react';
import { HandDrawnPanel } from './HandDrawnPanel';

export interface GameSettings {
  muted: boolean;
  shakeEnabled: boolean;
  showDamageNumbers: boolean;
}

interface TitleScreenProps {
  selectedHeroName: string;
  hasSave: boolean;
  settings: GameSettings;
  onStart: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
}

export function TitleScreen({
  selectedHeroName,
  hasSave,
  settings,
  onStart,
  onUpdateSettings,
}: TitleScreenProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none px-8 py-8 md:px-14 md:py-10"
      aria-label="Title screen"
    >
      {/* Left-third negative-space composition leaving right-center lobby camp clear */}
      <div className="my-auto max-w-lg pointer-events-auto">
        <div className="mb-5 flex items-center gap-4">
          <svg viewBox="0 0 72 72" className="w-16 h-16 shrink-0" aria-hidden="true">
            <path
              d="M36 5 L62 16 L58 46 L36 67 L14 46 L10 16 Z"
              fill="#2F7CF6"
              stroke="#231C18"
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            <path
              d="M36 13 L53 21 L50 43 L36 58 L22 43 L19 21 Z"
              fill="#2259B8"
              stroke="#FFF3D1"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path
              d="M36 18 L41 34 L36 50 L31 34 Z"
              fill="#FFF3D1"
              stroke="#231C18"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <rect
              x="26"
              y="31"
              width="20"
              height="6"
              rx="2"
              fill="#F4B43A"
              stroke="#231C18"
              strokeWidth="2.5"
            />
          </svg>

          <div>
            <h1 className="text-4xl md:text-5xl font-black tracking-tight text-[#FFF3D1] hud-text-stroke leading-none">
              Barrowblade
            </h1>
            <p className="mt-1.5 text-sm font-semibold text-[#D6E6C9] hud-text-stroke-sm">
              Mossy Forest Ruins · Hero: {selectedHeroName}
            </p>
          </div>
        </div>

        <HandDrawnPanel variant="crest" fill="rgba(42, 34, 29, 0.92)" className="inline-block">
          <div className="px-5 py-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onStart();
              }}
              className="cursor-pointer px-6 py-3 bg-[#FF7B4A] hover:bg-[#FF8F63] active:translate-y-0.5 text-[#FFF9EB] font-extrabold text-base border-[3px] border-[#231C18] shadow-[0_3px_0_#231C18] transition-colors"
            >
              {hasSave ? 'Continue' : 'Start'}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setCreditsOpen(false);
                setSettingsOpen((v) => !v);
              }}
              className="cursor-pointer px-4 py-3 bg-[#3B5946] hover:bg-[#496D56] active:translate-y-0.5 text-[#FFF3D1] font-extrabold text-sm border-[3px] border-[#231C18] shadow-[0_3px_0_#231C18] transition-colors"
            >
              Settings
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setSettingsOpen(false);
                setCreditsOpen((v) => !v);
              }}
              className="cursor-pointer px-4 py-3 bg-[#3A302A] hover:bg-[#4D4038] active:translate-y-0.5 text-[#E6DAC2] font-bold text-sm border-[3px] border-[#231C18] shadow-[0_3px_0_#231C18] transition-colors"
            >
              Credits
            </button>
          </div>
        </HandDrawnPanel>

        {settingsOpen && (
          <div className="mt-3" data-testid="title-settings-panel">
            <HandDrawnPanel variant="slab" fill="rgba(38, 31, 27, 0.95)">
              <div className="px-5 py-3 flex flex-col gap-2 text-xs text-[#FFF3D1] min-w-[280px]">
                <div className="font-black text-[#FFE066]">Settings</div>
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span>Sound Effects</span>
                  <input
                    type="checkbox"
                    checked={!settings.muted}
                    onChange={(e) => onUpdateSettings({ muted: !e.target.checked })}
                  />
                </label>
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span>Screen Shake</span>
                  <input
                    type="checkbox"
                    checked={settings.shakeEnabled}
                    onChange={(e) => onUpdateSettings({ shakeEnabled: e.target.checked })}
                  />
                </label>
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span>Show Damage Numbers</span>
                  <input
                    type="checkbox"
                    checked={settings.showDamageNumbers}
                    onChange={(e) => onUpdateSettings({ showDamageNumbers: e.target.checked })}
                  />
                </label>
              </div>
            </HandDrawnPanel>
          </div>
        )}

        {creditsOpen && (
          <div className="mt-3" data-testid="title-credits-panel">
            <HandDrawnPanel variant="slab" fill="rgba(38, 31, 27, 0.95)">
              <div className="px-5 py-3 text-xs text-[#E6DAC2] max-w-[300px]">
                <div className="font-black text-[#FFE066] mb-1">Credits</div>
                <p>Barrowblade — Three.js + TypeScript 2.5D Dungeon Crawler.</p>
                <p className="mt-1 text-[#B9D4B0]">Built in Phases 1–5C.</p>
              </div>
            </HandDrawnPanel>
          </div>
        )}
      </div>

      {/* Single flat borderless control hint line in bottom safe margin */}
      <div className="text-center md:text-left">
        <p className="text-xs md:text-sm font-bold text-[#EDE4CD] hud-text-stroke-sm">
          Wasd Move · Lmb Attack · Rmb Guard/Parry · Space Dash/Backstep · Q/E Skills · Tab Swap · R Interact · F3 Debug
        </p>
      </div>
    </div>
  );
}
