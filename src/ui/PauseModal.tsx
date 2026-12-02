import { HandDrawnPanel } from './HandDrawnPanel';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function PauseModal({ onResume, onRestart, onTitle }: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[rgba(18,24,20,0.62)]"
      role="dialog"
      aria-modal="true"
      aria-label="Game paused"
    >
      <HandDrawnPanel variant="crest" fill="rgba(46, 38, 33, 0.97)" className="w-[320px]">
        <div className="px-7 py-6 flex flex-col items-center text-center gap-4">
          <h2 className="text-2xl font-black text-[#FFF3D1] hud-text-stroke">
            Paused
          </h2>

          <div className="w-full flex flex-col gap-2.5">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onResume();
              }}
              className="cursor-pointer w-full py-2.5 bg-[#FF7B4A] hover:bg-[#FF8F63] text-[#FFF9EB] font-extrabold text-base border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="cursor-pointer w-full py-2 bg-[#3B5946] hover:bg-[#496D56] text-[#FFF3D1] font-bold text-sm border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
            >
              Restart Room
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onTitle();
              }}
              className="cursor-pointer w-full py-2 bg-[#3A312B] hover:bg-[#4B4038] text-[#E6DAC2] font-bold text-sm border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
            >
              Return to Title
            </button>
          </div>

          <p className="text-xs font-semibold text-[#B9AF9B]">
            Press Esc or P to resume
          </p>
        </div>
      </HandDrawnPanel>
    </div>
  );
}
