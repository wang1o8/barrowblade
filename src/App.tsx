import { useEffect, useRef, useState } from 'react';
import { DebugPanel } from './debug/DebugPanel';
import {
  GameEngine,
  type DebugSnapshot,
  type HudSnapshot,
} from './game/GameEngine';
import { GameHud } from './ui/GameHud';
import { HandDrawnPanel } from './ui/HandDrawnPanel';
import { LobbyOverlay } from './ui/LobbyOverlay';
import { PauseModal } from './ui/PauseModal';
import { TitleScreen } from './ui/TitleScreen';
import { VfxLabOverlay } from './ui/VfxLabOverlay';
import { WeaponCompareModal } from './ui/WeaponCompareModal';

const INITIAL_HUD: HudSnapshot = {
  mode: 'title',
  characterId: 'cobalt_warden',
  characterName: 'Bram',
  hp: 6,
  maxHp: 6,
  armor: 5,
  maxArmor: 5,
  armorRegenActive: false,
  armorBreakFlash: false,
  energy: 100,
  maxEnergy: 100,
  weaponId: 'bare_hands',
  weaponName: 'Bare Hands',
  weaponSlots: [null, null],
  activeSlotIndex: 0,
  comboStep: 0,
  comboStepName: 'Quick Jab',
  attackPhase: 'none',
  guardActive: false,
  parryActive: false,
  counterBuffSec: 0,
  spellflowSec: 0,
  dashName: 'Shield Bash',
  dashReady: true,
  dashCooldown: 0,
  skillQName: 'Stonebreaker',
  skillQCooldown: 0,
  skillQMaxCooldown: 5,
  skillEName: 'Bulwark Chant',
  skillECooldown: 0,
  skillEMaxCooldown: 8,
  nearbyPickupWeaponName: null,
  pendingWeaponCompare: null,
  currentDps: 0,
  peakDps: 0,
  lastHitDamage: 0,
  muted: false,
  coins: 0,
  roomId: 'moss_shrine_courtyard',
  roomName: 'Mossy Shrine Courtyard',
  biomeName: 'Mossy Forest Ruins',
  isCombatRoom: false,
  encounterStatus: 'idle',
  waveNumber: 1,
  totalWaves: 0,
  enemiesRemaining: 0,
  clearBannerSec: 0,
  wipePhase: 'none',
  fullMapOpen: false,
  interactPrompt: null,
  shopModalOpen: false,
  shopItems: [],
  boss: null,
  levelCompleteOpen: false,
  levelNumber: 1,
  totalLevels: 2,
  levelBossName: 'Bramble Throne',
  levelStats: { timeSec: 0, kills: 0, damageTaken: 0, parries: 0 },
  hasSave: false,
  settings: { muted: false, shakeEnabled: true, showDamageNumbers: true },
  lobbyLabels: [],
  lobbyHeroCard: null,
  run: null,
  vfxLab: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugSnap, setDebugSnap] = useState<DebugSnapshot | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const seed = params.get('seed') || 'barrow-0104';

    const engine = new GameEngine(
      container,
      {
        onHudChange: (nextHud) => setHud(nextHud),
        onDebugChange: (nextDbg) => setDebugSnap(nextDbg),
        onToggleDebug: () => setDebugOpen((prev) => !prev),
      },
      seed,
      autostart
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleToggleDebug = () => {
    setDebugOpen((prev) => {
      const next = !prev;
      engineRef.current?.setDebugOpen(next);
      return next;
    });
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden">
      <div
        ref={mountRef}
        data-testid="game-viewport"
        className="fixed inset-0 w-full h-full"
      />

      {hud.mode === 'title' && (
        <TitleScreen
          selectedHeroName={hud.characterName}
          hasSave={hud.hasSave}
          settings={hud.settings}
          onStart={() => engineRef.current?.enterLobby()}
          onUpdateSettings={(patch) => engineRef.current?.updateSettings(patch)}
        />
      )}

      {hud.mode === 'lobby' && (
        <LobbyOverlay
          hud={hud}
          onBackToTitle={() => engineRef.current?.returnToTitle()}
          onStartRun={() => engineRef.current?.startRunFromLobby()}
        />
      )}

      {(hud.mode === 'playing' || hud.mode === 'paused' || hud.mode === 'gameover') && (
        <GameHud
          hud={hud}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleDebug={handleToggleDebug}
          onToggleFullMap={() => engineRef.current?.toggleFullMap()}
          onBuyShopItem={(idx) => engineRef.current?.buyShopItem(idx)}
          onCloseShop={() => engineRef.current?.closeShopModal()}
          onNextLevel={() => engineRef.current?.advanceToNextLevel()}
          onReturnToTitle={() => engineRef.current?.enterLobby()}
        />
      )}

      {hud.mode === 'playing' && hud.pendingWeaponCompare && (
        <WeaponCompareModal
          activeWeaponId={hud.pendingWeaponCompare.activeWeaponId}
          newWeaponId={hud.pendingWeaponCompare.newWeaponId}
          activeSlotIndex={hud.activeSlotIndex}
          onReplace={() => engineRef.current?.resolvePendingWeaponCompare(true)}
          onCancel={() => engineRef.current?.resolvePendingWeaponCompare(false)}
        />
      )}

      {hud.mode === 'paused' && (
        <PauseModal
          onResume={() => engineRef.current?.resumeGame()}
          onRestart={() => engineRef.current?.restartRun()}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}

      {hud.mode === 'gameover' && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[rgba(18,24,20,0.68)]"
          role="dialog"
          aria-modal="true"
          aria-label="Defeated"
        >
          <HandDrawnPanel variant="crest" fill="rgba(46, 38, 33, 0.97)" className="w-[340px]">
            <div className="px-7 py-6 flex flex-col items-center text-center gap-4">
              <h2 className="text-2xl font-black text-[#FF7B6B] hud-text-stroke">
                Fallen in the Ruins
              </h2>
              <p className="text-xs font-semibold text-[#E6DAC2]">
                Reached Wave {hud.waveNumber}/{hud.totalWaves || 1} with {hud.coins} Gold.
              </p>
              <div className="w-full flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engineRef.current?.retryArena();
                  }}
                  className="cursor-pointer w-full py-2.5 bg-[#FF7B4A] hover:bg-[#FF8F63] text-[#FFF9EB] font-extrabold text-base border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
                >
                  Retry Arena
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engineRef.current?.enterLobby();
                  }}
                  className="cursor-pointer w-full py-2 bg-[#3B5946] hover:bg-[#496D56] text-[#FFF3D1] font-bold text-sm border-[3px] border-[#1F1814] shadow-[0_3px_0_#1F1814]"
                >
                  Return to Lobby
                </button>
              </div>
            </div>
          </HandDrawnPanel>
        </div>
      )}

      {hud.mode === 'vfxlab' && hud.vfxLab && (
        <VfxLabOverlay
          lab={hud.vfxLab}
          onSelectEffect={(id) => engineRef.current?.vfxLabSelectEffect(id)}
          onPlay={() => engineRef.current?.vfxLabPlay()}
          onTogglePause={() => engineRef.current?.vfxLabTogglePause()}
          onToggleLoop={() => engineRef.current?.vfxLabToggleLoop()}
          onSetSpeed={(sp) => engineRef.current?.vfxLabSetSpeed(sp)}
          onStepFrame={(dir) => engineRef.current?.vfxLabStepFrame(dir)}
          onToggleBloom={() => engineRef.current?.vfxLabToggleBloom()}
          onToggleDepthSoft={() => engineRef.current?.vfxLabToggleDepthSoft()}
          onSetTier={(t) => engineRef.current?.vfxLabSetTier(t)}
          onStressTest={() => engineRef.current?.vfxLabStressTest()}
          onBossStressTest={() => engineRef.current?.vfxLabBossStressTest()}
          onScrubTelegraph={(p, sh) => engineRef.current?.vfxLabSetTelegraphScrub(p, sh)}
          onExit={() => engineRef.current?.exitVfxLab()}
        />
      )}

      {debugOpen && debugSnap && (
        <DebugPanel
          debug={debugSnap}
          onClose={() => {
            setDebugOpen(false);
            engineRef.current?.setDebugOpen(false);
          }}
          onReloadSeed={(seed) => engineRef.current?.restartRun(seed)}
          onRestartRun={() => engineRef.current?.restartRun()}
          onSwitchRoom={(roomId) => engineRef.current?.switchRoom(roomId)}
          onTeleportRunRoom={(roomId) => engineRef.current?.teleportToRunRoom(roomId)}
          onNextDungeon={() => engineRef.current?.advanceToNextDungeon()}
          onGoToBossRoom={() => engineRef.current?.teleportToBossRoom()}
          onJumpToLevel={(lvl, boss) => engineRef.current?.jumpToLevel(lvl, boss)}
          onOpenBossGate={() => engineRef.current?.openBossGateDebug()}
          onForceBossPhase={(phase) => engineRef.current?.debugForceBossPhase(phase)}
          onTriggerBossBreak={() => engineRef.current?.debugTriggerBossBreak()}
          onKillBoss={() => engineRef.current?.debugKillBoss()}
          onSpawnBossInArena={(bossId) => engineRef.current?.debugSpawnBossInArena(bossId)}
          onBreakBossOrbiters={() => engineRef.current?.debugBreakBossOrbiters()}
          onToggleHazards={() => engineRef.current?.debugToggleHazards()}
          onTriggerCollapseTiles={() => engineRef.current?.debugTriggerCollapseTiles()}
          onJumpToLobby={() => engineRef.current?.enterLobby()}
          onSpawnWave={(archetypeId, count) =>
            engineRef.current?.spawnDebugWave(archetypeId, count)
          }
          onSwapCharacter={() => engineRef.current?.swapCharacterLive()}
          onUpdateTuners={(patch) => engineRef.current?.updateTuners(patch)}
          onUpdateWeaponTuner={(weaponId, patch) =>
            engineRef.current?.updateWeaponTuner(weaponId, patch)
          }
          onSaveTuners={() => engineRef.current?.saveTuners()}
          onLoadTuners={() => engineRef.current?.loadTuners()}
          onResetTuners={() => engineRef.current?.resetTuners()}
          onUpdateToggles={(patch) => engineRef.current?.updateDebugToggles(patch)}
          onUpdateBloom={(patch) => engineRef.current?.updateBloomSettings(patch)}
          onUpdatePerf={(patch) => engineRef.current?.updatePerfOptions(patch)}
          onOpenVfxLab={() => engineRef.current?.enterVfxLab()}
          onRunVfxAllocCheck={() => engineRef.current?.runVfxAllocCheck()}
        />
      )}
    </main>
  );
}
