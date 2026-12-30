import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Loader2,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePrivy } from '@privy-io/react-auth';
import { PenaltyGlbPreview } from '@/components/penalty-glb-preview';
import { BallGateModal } from '@/components/ball-gate-modal';
import { useToast } from '@/hooks/use-toast';
import { useBallEconomy } from '@/hooks/use-ball-economy';
import { useSidebetAuth } from '@/lib/auth';
import { useKyc } from '@/lib/kyc';
import { pushNotification } from '@/lib/notifications';
import { AssetManager } from '@/games/penalty/assets/AssetManager';
import { DEFAULT_ASSET_MANIFEST } from '@/games/penalty/assets/AssetManifest';
import { Game } from '@/games/penalty/game/Game';
import type {
  MatchStateSnapshot,
  ShootoutMatchConfig,
} from '@/games/penalty/types';

function FlagBadge({ colors }: { colors: [string, string, string] }) {
  return (
    <span
      className="inline-block h-3.5 w-5 shrink-0 overflow-hidden rounded-[2px] border border-white/25"
      style={{
        background: `linear-gradient(90deg, ${colors[0]} 0%, ${colors[0]} 33.3%, ${colors[1]} 33.3%, ${colors[1]} 66.6%, ${colors[2]} 66.6%, ${colors[2]} 100%)`,
      }}
    />
  );
}

export function PenaltyShootoutPage() {
  const { user, authenticated } = usePrivy();
  const { openAuthModal } = useSidebetAuth();
  const {
    balls: dailyBalls,
    countdownLabel,
    consuming: consumingBall,
    consumeBall,
  } = useBallEconomy();
  const { recordGamePlay } = useKyc();
  const { toast } = useToast();

  // Shared asset manager using one unified 3D model set across all teams and roles
  const assetManager = useMemo(() => new AssetManager(DEFAULT_ASSET_MANIFEST), []);
  const activeManifest = useMemo(() => assetManager.getManifest(), [assetManager]);

  // Match setup state: ONLY Team and vs AI (Free) / Ranked PvP (1 daily ball)
  const mode = 'shootout-ai' as const;
  const local2pStyle = 'pass-and-play' as const;
  const difficulty = 55;
  const stadiumId = activeManifest.stadiums[0]?.id ?? 'floodlight-night';
  const ballId = activeManifest.balls[0]?.id ?? 'classic-toon';

  const [homeTeamCode, setHomeTeamCode] = useState<string>('ng');
  const [awayTeamCode, setAwayTeamCode] = useState<string>('br');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  // All strikers and goalkeepers share the single preloaded footballer-animated.glb model set
  const homeStrikerId = 'striker-ace';
  const awayStrikerId = 'striker-ace';
  const homeKeeperId = 'keeper-wall';
  const awayKeeperId = 'keeper-wall';

  // Free-to-play daily ball mode state
  const [wagerMode, setWagerMode] = useState<'practice' | 'pvp'>('practice');
  const [showBallGate, setShowBallGate] = useState<boolean>(false);

  // Active match runtime state
  const [inArena, setInArena] = useState<boolean>(false);
  const [matchNonce, setMatchNonce] = useState<number>(0);
  const [snapshot, setSnapshot] = useState<MatchStateSnapshot | null>(null);
  const [assetsReady, setAssetsReady] = useState<boolean>(false);
  const [settledInfo, setSettledInfo] = useState<{
    won: boolean;
    ranked: boolean;
  } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const shotPadRef = useRef<HTMLDivElement | null>(null);
  const savePadRef = useRef<HTMLDivElement | null>(null);
  const matchKeyRef = useRef<string>(`penalty-${Date.now()}`);
  const matchSettledRef = useRef<boolean>(false);

  // Preload unified 3D GLB once and dispose only on final unmount
  useEffect(() => {
    let active = true;
    void assetManager.preloadCoreAssets().then(() => {
      if (active) setAssetsReady(true);
    });
    return () => {
      active = false;
      assetManager.dispose();
    };
  }, [assetManager]);

  const homeTeam = useMemo(() => assetManager.getTeam(homeTeamCode), [assetManager, homeTeamCode]);
  const awayTeam = useMemo(() => assetManager.getTeam(awayTeamCode), [assetManager, awayTeamCode]);
  const unifiedCharacterProfile = useMemo(
    () => assetManager.getCharacter(homeStrikerId),
    [assetManager, homeStrikerId],
  );

  // F2P match completion notification (zero real-money debit or credit)
  const settleMatchIfStaked = useCallback(
    async (finalSnap: MatchStateSnapshot) => {
      if (matchSettledRef.current) return;
      matchSettledRef.current = true;
      const userWon = finalSnap.winnerTeamIndex === 0;
      const ranked = wagerMode === 'pvp';

      setSettledInfo({ won: userWon, ranked });

      if (!ranked) return;

      if (userWon) {
        toast({
          title: 'Ranked Shootout Won!',
          description: `You beat ${awayTeam.name} ${finalSnap.scores[0]}-${finalSnap.scores[1]}.`,
        });
      } else {
        toast({
          title: 'Shootout Complete',
          description: `${awayTeam.name} won ${finalSnap.scores[1]}-${finalSnap.scores[0]}.`,
        });
      }

      pushNotification({
        id: matchKeyRef.current,
        title: userWon ? 'Ranked Penalty Victory' : 'Ranked Penalty Result',
        message: userWon
          ? `Beat ${awayTeam.name} ${finalSnap.scores[0]}-${finalSnap.scores[1]}.`
          : `Lost to ${awayTeam.name} ${finalSnap.scores[0]}-${finalSnap.scores[1]}.`,
        type: userWon ? 'win' : 'system',
        href: '/games/penalty',
        userId: user?.id,
      });
    },
    [awayTeam.name, toast, user?.id, wagerMode],
  );

  const settleRef = useRef(settleMatchIfStaked);
  settleRef.current = settleMatchIfStaked;

  // Mount / tear down Three.js Broadcast Game engine only when arena starts or match config changes
  useEffect(() => {
    if (!inArena || !stageRef.current) return;

    const config: ShootoutMatchConfig = {
      mode,
      local2pStyle,
      difficulty,
      homeTeamCode,
      awayTeamCode,
      homeStrikerId,
      homeKeeperId,
      awayStrikerId,
      awayKeeperId,
      stadiumId,
      ballId,
      soundEnabled: soundEnabledRef.current,
    };

    const game = new Game({
      container: stageRef.current,
      assets: assetManager,
      config,
      onStateChange: (next) => setSnapshot(next),
      onMatchFinish: (finalSnap) => {
        setSnapshot(finalSnap);
        void settleRef.current(finalSnap);
      },
    });

    gameRef.current = game;
    setSnapshot(game.getSnapshot());

    return () => {
      game.dispose();
      gameRef.current = null;
    };
  }, [
    inArena,
    matchNonce,
    assetManager,
    mode,
    local2pStyle,
    difficulty,
    homeTeamCode,
    awayTeamCode,
    homeStrikerId,
    homeKeeperId,
    awayStrikerId,
    awayKeeperId,
    stadiumId,
    ballId,
  ]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    gameRef.current?.setSoundEnabled(next);
  };

  const handleStartMatch = async () => {
    if (consumingBall) return;
    const nextKey = `penalty-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (wagerMode === 'pvp') {
      if (!authenticated) {
        openAuthModal();
        return;
      }
      const res = await consumeBall('penalty', nextKey);
      if (!res.ok) {
        if (res.needsAuth) {
          openAuthModal();
          return;
        }
        if (res.depleted) {
          setShowBallGate(true);
          return;
        }
        toast({
          title: 'Could Not Kick Off',
          description: res.error || 'Please try again.',
          variant: 'destructive',
        });
        return;
      }
      matchKeyRef.current = res.matchKey ?? nextKey;
    } else {
      matchKeyRef.current = nextKey;
    }

    matchSettledRef.current = false;
    setSettledInfo(null);
    setInArena(true);
    setMatchNonce((n) => n + 1);
    void recordGamePlay(wagerMode === 'pvp' ? 'Penalty Shootout (Ranked)' : 'Penalty Shootout (Practice)');
  };

  const handleRematch = async () => {
    if (consumingBall) return;
    const nextKey = `penalty-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (wagerMode === 'pvp') {
      const res = await consumeBall('penalty', nextKey);
      if (!res.ok) {
        if (res.depleted) {
          setShowBallGate(true);
        } else {
          toast({
            title: 'Rematch Unavailable',
            description: res.error || 'Returning to setup — switch to Practice (Free).',
            variant: 'destructive',
          });
        }
        setInArena(false);
        return;
      }
      matchKeyRef.current = res.matchKey ?? nextKey;
    } else {
      matchKeyRef.current = nextKey;
    }

    matchSettledRef.current = false;
    setSettledInfo(null);
    gameRef.current?.restartMatch();
  };

  // Interactive Goal Circle Pad pointer helper
  const updateZoneFromPadPointer = (
    el: HTMLDivElement | null,
    clientX: number,
    clientY: number,
    targetRole: 'shoot' | 'save',
  ) => {
    if (!el || !gameRef.current) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-0.92, Math.min(0.92, (1 - (clientY - rect.top) / rect.height) * 2 - 1));
    gameRef.current.setActiveZoneFromNormalized(nx, ny, targetRole);
  };

  // Direct pointer drag on the 3D Goal moves active Shot Circle or Save Circle
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (snapshot?.phase === 'ready' || snapshot?.phase === 'countdown') {
      gameRef.current?.setGoalZoneFromClientPoint(e.clientX, e.clientY);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 0 && e.pointerType === 'mouse') return;
    if (snapshot?.phase === 'ready' || snapshot?.phase === 'countdown') {
      gameRef.current?.setGoalZoneFromClientPoint(e.clientX, e.clientY);
    }
  };

  const totalDisplaySlots = useMemo(() => {
    if (!snapshot) return 5;
    return Math.max(5, snapshot.kicksTaken[0], snapshot.kicksTaken[1], snapshot.round);
  }, [snapshot]);

  const getSlotOutcome = (teamIdx: 0 | 1, slotIndex: number) => {
    if (!snapshot) return null;
    const teamShots = snapshot.history.filter((h) => h.teamIndex === teamIdx);
    return teamShots[slotIndex] ?? null;
  };

  const activeBanner =
    snapshot?.phase === 'shot-result' && snapshot.bannerEvent ? snapshot.bannerEvent : null;

  return (
    <div className="p-3 sm:p-4 lg:p-6 max-w-6xl mx-auto space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/pvp"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft size={14} />
            <span>PvP Lobby</span>
          </Link>
          <div>
            <h1 className="text-xl lg:text-2xl font-extrabold font-display tracking-tight text-white">
              SIDEBET Champions Penalty Shootout
            </h1>
            <p className="text-[11px] text-slate-400">
              Floodlight Night Broadcast · Overlapping Circles Save Engine · Server-Synced PvP Stakes
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSound}
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-[#0B1018] text-slate-300 hover:text-white"
            title={soundEnabled ? 'Mute stadium audio' : 'Unmute stadium audio'}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          {inArena && (
            <button
              type="button"
              onClick={() => setInArena(false)}
              className="rounded-xl border border-white/10 bg-[#0B1018] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-white/25"
            >
              Match Setup
            </button>
          )}
        </div>
      </div>

      {/* PRE-MATCH SETUP SCREEN: Team Selection + Live Unified Kit Preview + vs AI / PvP */}
      {!inArena ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Teams & Live Unified 3D Kit Preview */}
          <div className="lg:col-span-8 space-y-5 rounded-3xl border border-white/[0.08] bg-[#0B1018] p-5 lg:p-6 shadow-2xl">
            {/* Team Selection */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">1. Select Teams</h2>
                <span className="text-[11px] font-mono text-[#4ADE80]">
                  {assetsReady ? '3D Arena Ready' : 'Loading 3D Model...'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { label: 'Your Team', code: homeTeamCode, setCode: setHomeTeamCode },
                  { label: 'Opponent Team', code: awayTeamCode, setCode: setAwayTeamCode },
                ].map((side) => (
                  <div key={side.label} className="space-y-2">
                    <span className="text-xs font-semibold text-slate-300 block">{side.label}</span>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                      {activeManifest.teams.map((t) => {
                        const selected = side.code === t.code;
                        return (
                          <button
                            key={t.code}
                            type="button"
                            onClick={() => side.setCode(t.code)}
                            className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-all ${
                              selected
                                ? 'border-[#22C55E] bg-[#101C15] text-white'
                                : 'border-white/[0.06] bg-[#070B12] text-slate-400 hover:text-white'
                            }`}
                          >
                            <FlagBadge colors={t.flagColors} />
                            <span className="truncate">{t.shortName}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Single Unified 3D Model Live Kit Preview */}
            <div className="space-y-3 pt-4 border-t border-white/[0.06]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">Team Kit Preview</h2>
                <span className="text-[11px] text-slate-400">
                  {homeTeam.name} · Animated 3D Player
                </span>
              </div>
              <PenaltyGlbPreview
                assets={assetManager}
                profile={unifiedCharacterProfile}
                team={homeTeam}
              />
            </div>
          </div>

          {/* Right: Mode Selection — vs AI (Free) OR PvP (Real) + Kickoff */}
          <div className="lg:col-span-4 space-y-4 rounded-3xl border border-white/[0.08] bg-[#0B1018] p-5 lg:p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <Swords size={16} className="text-[#22C55E]" />
                <h2 className="text-sm font-bold text-white">2. Choose Mode</h2>
              </div>
              <span className="text-[11px] font-mono text-[#4ADE80] tabular-nums">
                {authenticated ? `${dailyBalls}/1 ⚽` : 'Sign in'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setWagerMode('practice')}
                className={`rounded-xl border p-3 text-center transition-colors ${
                  wagerMode === 'practice'
                    ? 'border-[#22C55E] bg-[#101C15] text-white'
                    : 'border-white/10 bg-[#070B12] text-slate-400 hover:text-white'
                }`}
              >
                <span className="block text-xs font-extrabold">vs AI</span>
                <span className="mt-0.5 block text-[10px] text-[#4ADE80] font-semibold">Practice (Free)</span>
              </button>
              <button
                type="button"
                onClick={() => setWagerMode('pvp')}
                className={`rounded-xl border p-3 text-center transition-colors ${
                  wagerMode === 'pvp'
                    ? 'border-[#22C55E] bg-[#101C15] text-white'
                    : 'border-white/10 bg-[#070B12] text-slate-400 hover:text-white'
                }`}
              >
                <span className="block text-xs font-extrabold">Ranked PvP</span>
                <span className="mt-0.5 block text-[10px] text-[#4ADE80] font-semibold">
                  1 ⚽ Daily Pass
                </span>
              </button>
            </div>

            {wagerMode === 'pvp' && (
              <div className="space-y-2 rounded-xl border border-white/[0.07] bg-[#070B12] p-3.5 text-xs">
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className="text-slate-400">Daily pass</span>
                  <span className={dailyBalls >= 1 ? 'text-[#4ADE80] font-bold' : 'text-amber-300 font-bold'}>
                    {authenticated ? `${dailyBalls}/1 ⚽ ready` : 'Sign in required'}
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono text-[11px] text-slate-400 tabular-nums">
                  <span>Bursts at 23:59:59 UTC</span>
                  <span>{countdownLabel}</span>
                </div>
                <p className="text-[11px] text-slate-400 pt-1 border-t border-white/[0.06]">
                  Free-to-play ranked shootout. No real-money stakes or wallet debits.
                </p>
              </div>
            )}

            {/* Matchup Summary */}
            <div className="rounded-xl border border-white/[0.07] bg-[#070B12] p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FlagBadge colors={homeTeam.flagColors} />
                <div>
                  <span className="text-xs font-bold text-white block">{homeTeam.name}</span>
                  <span className="text-[10px] text-slate-400">Home</span>
                </div>
              </div>
              <span className="font-mono text-xs font-black text-slate-500">VS</span>
              <div className="flex items-center gap-2 text-right">
                <div>
                  <span className="text-xs font-bold text-white block">{awayTeam.name}</span>
                  <span className="text-[10px] text-slate-400">Away</span>
                </div>
                <FlagBadge colors={awayTeam.flagColors} />
              </div>
            </div>

            <button
              type="button"
              disabled={consumingBall}
              onClick={() => void handleStartMatch()}
              className={`min-h-[44px] w-full flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition-colors disabled:opacity-60 ${
                wagerMode === 'pvp' && authenticated && dailyBalls < 1
                  ? 'border border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'bg-[#22C55E] hover:bg-[#16A34A] text-black'
              }`}
            >
              {consumingBall ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
              <span>
                {consumingBall
                  ? 'Entering Arena...'
                  : wagerMode === 'pvp'
                  ? !authenticated
                    ? 'Sign in to Play (1 ⚽)'
                    : dailyBalls >= 1
                    ? 'Enter (1 ⚽)'
                    : 'Need ⚽'
                  : 'Start Practice (Free)'}
              </span>
            </button>

            <div className="text-[11px] text-slate-400 space-y-1.5 pt-1 leading-relaxed">
              <p>
                <strong className="text-slate-200">Overlapping Circles:</strong> Striker aims the Gold Shot Circle and Keeper positions the Cyan Save Circle from behind the striker. Exact circle intersection area controls save probability.
              </p>
              <p>
                <strong className="text-slate-200">Controls:</strong> Drag directly on the 3D goal or touch pad, or use Arrows/WASD · Hold Space to shoot · Space/Enter locks Save Circle.
              </p>
            </div>
          </div>
        </div>
      ) : (
        /* LIVE FIFA MOBILE BROADCAST 3D ARENA VIEWPORT */
        <div className="space-y-3">
          <div className="relative w-full h-[530px] sm:h-[600px] lg:h-[650px] overflow-hidden rounded-3xl border border-white/[0.12] bg-[#040814] shadow-2xl select-none">
            {/* Isolated Full-Bleed WebGL Canvas (Zero backdrop-blur overlays above this!) */}
            <div
              ref={stageRef}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              className="h-full w-full touch-none"
            />

            {/* UEFA / FIFA MOBILE BROADCAST TOP SCOREBOARD BUG */}
            {snapshot && (
              <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col items-center gap-2">
                <div className="w-full max-w-3xl overflow-hidden rounded-xl border border-white/15 bg-[#070B14]/90 shadow-2xl">
                  {/* Top Champions Emerald/Cyan Accent Hairline */}
                  <div className="h-[2px] w-full bg-gradient-to-r from-[#22C55E] via-[#38BDF8] to-[#FACC15]" />

                  {snapshot.mode === 'arcade-shoot' || snapshot.mode === 'arcade-save' ? (
                    <div className="flex items-center justify-between gap-4 px-4 py-2 text-xs">
                      <div className="flex items-center gap-2">
                        <FlagBadge colors={homeTeam.flagColors} />
                        <span className="font-black tracking-wide text-white uppercase">
                          {homeTeam.shortName}
                        </span>
                        <span className="text-slate-500">·</span>
                        <span className="font-mono text-[#FACC15] font-bold tabular-nums">
                          LVL {snapshot.currentLevel}/{snapshot.maxLevel}
                        </span>
                      </div>
                      <div className="font-mono font-black text-xs sm:text-sm text-[#4ADE80] tabular-nums">
                        {snapshot.levelGoals}/{snapshot.levelGoalsRequired} TARGET · SHOT{' '}
                        {snapshot.arcadeShotsTaken}/{snapshot.arcadeMaxShots}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2 px-3.5 py-2">
                      {/* Home Team + Shootout Kick Dots */}
                      <div className="flex items-center gap-2">
                        <span
                          className="h-5 w-1 rounded-full shrink-0"
                          style={{ background: homeTeam.primaryColor }}
                        />
                        <FlagBadge colors={homeTeam.flagColors} />
                        <span className="text-xs font-black tracking-wider text-white w-9">
                          {homeTeam.shortName}
                        </span>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: totalDisplaySlots }).map((_, idx) => {
                            const shot = getSlotOutcome(0, idx);
                            return (
                              <span
                                key={idx}
                                className={`h-2.5 w-2.5 rounded-full border ${
                                  shot?.outcome === 'goal'
                                    ? 'bg-[#22C55E] border-[#86EFAC]'
                                    : shot
                                    ? 'bg-rose-500 border-rose-300'
                                    : 'bg-white/10 border-white/25'
                                }`}
                                title={
                                  shot
                                    ? `${shot.outcome.toUpperCase()} (${shot.shotSpeedKmh} km/h)`
                                    : `Kick ${idx + 1}`
                                }
                              />
                            );
                          })}
                        </div>
                      </div>

                      {/* Center Broadcast Scorebox */}
                      <div className="flex items-center justify-center gap-3 font-mono">
                        <span className="text-xl font-black text-white tabular-nums">
                          {snapshot.scores[0]}
                        </span>
                        <div className="border-x border-white/15 px-3 text-center">
                          <span className="block text-[9px] font-extrabold tracking-widest text-[#FACC15] uppercase">
                            {snapshot.isSuddenDeath
                              ? `SUDDEN DEATH · R${snapshot.round}`
                              : `PENALTIES · R${Math.min(5, snapshot.round)}/5`}
                          </span>
                          {wagerMode === 'pvp' && (
                            <span className="block text-[9px] font-bold text-[#4ADE80] tabular-nums">
                              POT ${prizeUsd.toFixed(2)}
                            </span>
                          )}
                        </div>
                        <span className="text-xl font-black text-white tabular-nums">
                          {snapshot.scores[1]}
                        </span>
                      </div>

                      {/* Away Team + Shootout Kick Dots */}
                      <div className="flex items-center justify-end gap-2">
                        <div className="flex items-center gap-1">
                          {Array.from({ length: totalDisplaySlots }).map((_, idx) => {
                            const shot = getSlotOutcome(1, idx);
                            return (
                              <span
                                key={idx}
                                className={`h-2.5 w-2.5 rounded-full border ${
                                  shot?.outcome === 'goal'
                                    ? 'bg-[#22C55E] border-[#86EFAC]'
                                    : shot
                                    ? 'bg-rose-500 border-rose-300'
                                    : 'bg-white/10 border-white/25'
                                }`}
                                title={
                                  shot
                                    ? `${shot.outcome.toUpperCase()} (${shot.shotSpeedKmh} km/h)`
                                    : `Kick ${idx + 1}`
                                }
                              />
                            );
                          })}
                        </div>
                        <span className="text-xs font-black tracking-wider text-white w-9 text-right">
                          {awayTeam.shortName}
                        </span>
                        <FlagBadge colors={awayTeam.flagColors} />
                        <span
                          className="h-5 w-1 rounded-full shrink-0"
                          style={{ background: awayTeam.primaryColor }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Broadcast Lower-Third Callout Ticker (Solid dark surface, zero backdrop-blur) */}
                {!activeBanner && (
                  <div className="rounded-lg border border-white/12 bg-[#070B14]/88 px-4 py-1.5 text-center shadow-lg">
                    <span className="block text-xs sm:text-sm font-black tracking-wide text-white uppercase">
                      {snapshot.statusMessage}
                    </span>
                    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10px] font-mono text-slate-300 tabular-nums">
                      <span>{snapshot.subMessage}</span>
                      {snapshot.lastOverlapRatio !== null && snapshot.lastSaveProbability !== null && (
                        <>
                          <span className="text-slate-600">|</span>
                          <span className="text-[#FACC15] font-bold">
                            OVERLAP {Math.round(snapshot.lastOverlapRatio * 100)}%
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="text-[#38BDF8] font-bold">
                            SAVE {Math.round(snapshot.lastSaveProbability * 100)}%
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* KINETIC FIFA MOBILE BROADCAST WIPE (GOAL! / WORLD-CLASS SAVE! / WOODWORK! / OFF TARGET!) */}
            <AnimatePresence>
              {activeBanner && (
                <motion.div
                  key={activeBanner.id}
                  initial={{ opacity: 0, x: -120, skewX: -12 }}
                  animate={{ opacity: 1, x: 0, skewX: -12 }}
                  exit={{ opacity: 0, x: 140, skewX: -12 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-20 flex justify-center px-4"
                >
                  <div
                    className={`relative overflow-hidden border-y-2 px-8 sm:px-14 py-3.5 shadow-2xl ${
                      activeBanner.type === 'goal'
                        ? 'border-[#4ADE80] bg-[#061A10]/94'
                        : activeBanner.type === 'saved'
                        ? 'border-[#38BDF8] bg-[#061524]/94'
                        : activeBanner.type === 'post'
                        ? 'border-[#FACC15] bg-[#1C1606]/94'
                        : 'border-rose-500 bg-[#1F090E]/94'
                    }`}
                  >
                    {/* Kinetic diagonal accent bar */}
                    <div
                      className={`absolute inset-y-0 left-0 w-2.5 ${
                        activeBanner.type === 'goal'
                          ? 'bg-[#22C55E]'
                          : activeBanner.type === 'saved'
                          ? 'bg-[#38BDF8]'
                          : activeBanner.type === 'post'
                          ? 'bg-[#FACC15]'
                          : 'bg-rose-500'
                      }`}
                    />
                    <div style={{ transform: 'skewX(12deg)' }} className="text-center">
                      <span
                        className={`block text-3xl sm:text-5xl font-black italic tracking-tight font-display uppercase ${
                          activeBanner.type === 'goal'
                            ? 'text-[#4ADE80]'
                            : activeBanner.type === 'saved'
                            ? 'text-[#38BDF8]'
                            : activeBanner.type === 'post'
                            ? 'text-[#FACC15]'
                            : 'text-rose-400'
                        }`}
                      >
                        {activeBanner.headline}
                      </span>
                      <span className="mt-1 block font-mono text-[11px] sm:text-xs font-bold tracking-widest text-white/90 tabular-nums uppercase">
                        {activeBanner.subline}
                      </span>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Keeper Countdown Clock */}
            {snapshot?.countdownSeconds !== null && snapshot?.countdownSeconds !== undefined && (
              <div className="pointer-events-none absolute inset-x-0 top-28 z-10 flex justify-center">
                <div className="rounded-xl bg-[#070B14]/92 border border-[#38BDF8]/50 px-5 py-2 text-center shadow-xl">
                  <span className="block text-[9px] font-mono font-bold tracking-widest text-[#38BDF8]">
                    LOCK SAVE CIRCLE
                  </span>
                  <span className="block text-3xl font-black font-mono text-white tabular-nums">
                    {snapshot.countdownSeconds}
                  </span>
                </div>
              </div>
            )}

            {/* Local 2P Pass-and-Play Turn Handoff Overlay */}
            {snapshot?.phase === 'handoff' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#060911]/92 p-4">
                <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#0B1018] p-6 text-center space-y-4 shadow-2xl">
                  <Users size={28} className="mx-auto text-[#4ADE80]" />
                  <div>
                    <span className="text-xs font-mono font-bold tracking-wider text-[#FACC15]">
                      PASS CONTROLS
                    </span>
                    <h3 className="mt-1 text-xl font-extrabold text-white">
                      {snapshot.handoffNextPlayerLabel}
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">{snapshot.subMessage}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => gameRef.current?.confirmHandoff()}
                    className="w-full rounded-2xl bg-[#22C55E] hover:bg-[#16A34A] py-3 text-sm font-black text-black"
                  >
                    {snapshot.handoffNextPlayerLabel?.includes('Keeper')
                      ? 'Place Save Circle'
                      : 'Ready to Kick'}
                  </button>
                </div>
              </div>
            )}

            {/* Arcade Level Complete Overlay */}
            {snapshot?.phase === 'level-complete' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#060911]/88 p-4">
                <div className="w-full max-w-sm rounded-3xl border border-[#22C55E]/40 bg-[#0B1018] p-6 text-center space-y-4 shadow-2xl">
                  <Sparkles size={30} className="mx-auto text-[#FACC15]" />
                  <div>
                    <h3 className="text-xl font-extrabold text-white">
                      Level {snapshot.currentLevel} Cleared!
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">{snapshot.subMessage}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => gameRef.current?.advanceNextArcadeLevel()}
                    className="w-full rounded-2xl bg-[#22C55E] hover:bg-[#16A34A] py-3 text-sm font-black text-black"
                  >
                    Continue to Level {snapshot.currentLevel + 1}
                  </button>
                </div>
              </div>
            )}

            {/* BROADCAST MATCH RESULTS OVERLAY */}
            {snapshot?.phase === 'match-over' && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#050810]/90 p-4">
                <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#0B1018] p-6 space-y-4 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2.5">
                      <Trophy size={24} className="text-[#FACC15]" />
                      <div>
                        <span className="text-[10px] font-mono font-bold tracking-widest text-[#4ADE80]">
                          FULL TIME · SHOOTOUT RESULT
                        </span>
                        <h3 className="text-lg font-black text-white">{snapshot.statusMessage}</h3>
                      </div>
                    </div>
                    <div className="font-mono text-2xl font-black text-white tabular-nums">
                      {snapshot.scores[0]} - {snapshot.scores[1]}
                    </div>
                  </div>

                  <p className="text-xs text-slate-300">{snapshot.winReason}</p>

                  {settledInfo && (
                    <div
                      className={`rounded-xl border p-3 text-xs flex items-center justify-between ${
                        settledInfo.won
                          ? 'border-[#22C55E]/40 bg-[#0E1E15] text-[#4ADE80]'
                          : 'border-white/10 bg-[#070B12] text-slate-300'
                      }`}
                    >
                      <span className="font-bold">
                        {settledInfo.ranked
                          ? settledInfo.won
                            ? 'Ranked Shootout Victory'
                            : 'Ranked Shootout Complete'
                          : 'Practice Shootout Complete'}
                      </span>
                      <span className="font-mono text-[11px] font-bold tabular-nums">
                        {settledInfo.ranked ? `${dailyBalls}/1 ⚽ left` : 'Free mode'}
                      </span>
                    </div>
                  )}

                  {/* Round-by-round Kick Telemetry Ledger */}
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {snapshot.history.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#070B12] px-3 py-1.5 text-[11px] font-mono tabular-nums"
                      >
                        <span className="text-slate-300 font-bold">
                          {item.isSuddenDeath ? `SD ${item.round}` : `R${item.round}`} · {item.teamCode}
                        </span>
                        <span className="text-slate-400">
                          {item.shotSpeedKmh} km/h
                          {item.overlapPct !== undefined ? ` · ${item.overlapPct}% overlap` : ''}
                        </span>
                        <span
                          className={`font-black uppercase ${
                            item.outcome === 'goal'
                              ? 'text-[#4ADE80]'
                              : item.outcome === 'saved'
                              ? 'text-[#38BDF8]'
                              : 'text-rose-400'
                          }`}
                        >
                          {item.outcome}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={lockingStake}
                      onClick={() => void handleRematch()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] py-2.5 text-xs font-black text-black disabled:opacity-60"
                    >
                      {lockingStake ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <RotateCcw size={14} />
                      )}
                      <span>
                        {lockingStake
                          ? 'Locking Stake...'
                          : wagerMode === 'pvp'
                          ? `Rematch ($${safeStakeUsd})`
                          : 'Play Rematch'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInArena(false)}
                      className="rounded-xl border border-white/15 bg-[#121820] px-4 py-2.5 text-xs font-bold text-white hover:border-white/30"
                    >
                      Setup Menu
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* BOTTOM COMPACT TOUCH DOCK: TRUE-ASPECT CIRCULAR OVERLAPPING ZONES PAD + POWER/LOCK */}
            {snapshot &&
              snapshot.phase !== 'match-over' &&
              snapshot.phase !== 'handoff' &&
              snapshot.phase !== 'level-complete' && (
                <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-col sm:flex-row items-end justify-between gap-3">
                  {/* Striker Shot Circle Pad + Power & Shoot */}
                  {snapshot.activeControlRole === 'shoot' && (
                    <>
                      <div className="pointer-events-auto flex items-end gap-2">
                        <div className="rounded-2xl border border-[#FACC15]/35 bg-[#070B14]/92 p-2 shadow-xl">
                          <div className="flex items-center justify-between text-[9px] font-mono font-bold mb-1 px-0.5">
                            <span className="text-[#FACC15]">SHOT CIRCLE</span>
                            <span className="text-slate-400">DRAG TO AIM</span>
                          </div>
                          {/* Exact 3:1 FIFA Goal Aspect Container (192px x 64px) so circles stay true circles */}
                          <div
                            ref={shotPadRef}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              updateZoneFromPadPointer(shotPadRef.current, e.clientX, e.clientY, 'shoot');
                            }}
                            onPointerMove={(e) => {
                              if (e.buttons > 0 || e.pointerType !== 'mouse') {
                                e.stopPropagation();
                                updateZoneFromPadPointer(shotPadRef.current, e.clientX, e.clientY, 'shoot');
                              }
                            }}
                            className="relative h-16 w-48 border-t-2 border-x-2 border-white/35 bg-[#0A1320] rounded-t-sm touch-none cursor-crosshair overflow-hidden"
                          >
                            {/* Striker Gold Shot Circle */}
                            <div
                              className="absolute rounded-full border-2 border-[#FACC15] bg-[#FACC15]/25 pointer-events-none"
                              style={{
                                left: `${((snapshot.shotArea.x + 1) / 2) * 100}%`,
                                top: `${((1 - snapshot.shotArea.y) / 2) * 100}%`,
                                width: `${snapshot.shotArea.rx * 100}%`,
                                height: `${snapshot.shotArea.ry * 100}%`,
                                transform: 'translate(-50%, -50%)',
                              }}
                            />
                            {/* Revealed Keeper Cyan Save Circle */}
                            {snapshot.revealSaveArea && (
                              <div
                                className="absolute rounded-full border-2 border-[#38BDF8] bg-[#38BDF8]/25 pointer-events-none"
                                style={{
                                  left: `${((snapshot.saveArea.x + 1) / 2) * 100}%`,
                                  top: `${((1 - snapshot.saveArea.y) / 2) * 100}%`,
                                  width: `${snapshot.saveArea.rx * 100}%`,
                                  height: `${snapshot.saveArea.ry * 100}%`,
                                  transform: 'translate(-50%, -50%)',
                                }}
                              />
                            )}
                          </div>
                        </div>

                        {/* Quick Corner Aim Buttons */}
                        <div className="hidden md:grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#070B14]/92 p-1.5">
                          {[
                            { label: '↖', x: -0.72, y: 0.55 },
                            { label: '⬆', x: 0, y: 0.58 },
                            { label: '↗', x: 0.72, y: 0.55 },
                            { label: '↙', x: -0.72, y: -0.45 },
                            { label: '⬇', x: 0, y: -0.45 },
                            { label: '↘', x: 0.72, y: -0.45 },
                          ].map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => gameRef.current?.setActiveZoneFromNormalized(p.x, p.y, 'shoot')}
                              className="h-7 w-7 rounded-md bg-[#121820] hover:bg-[#FACC15] hover:text-black text-[11px] font-bold text-slate-200 transition-colors"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pointer-events-auto flex items-center gap-2.5 ml-auto">
                        {/* Broadcast Shot Power Gauge */}
                        <div className="w-36 sm:w-44 rounded-2xl border border-white/15 bg-[#070B14]/92 p-2.5 shadow-xl">
                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-200 mb-1">
                            <span>STRIKE POWER</span>
                            <span className="font-black text-[#FACC15] tabular-nums">
                              {Math.round(snapshot.power * 100)}%
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full transition-none rounded-full"
                              style={{
                                width: `${Math.round(snapshot.power * 100)}%`,
                                background:
                                  snapshot.power > 0.78
                                    ? '#EF4444'
                                    : snapshot.power > 0.45
                                    ? '#FACC15'
                                    : '#22C55E',
                              }}
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            gameRef.current?.startTouchPower();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            gameRef.current?.releaseTouchShot();
                          }}
                          onPointerLeave={() => {
                            if (snapshot.isPowerActive) gameRef.current?.releaseTouchShot();
                          }}
                          disabled={snapshot.phase !== 'ready'}
                          className="h-14 min-w-[122px] rounded-2xl bg-[#22C55E] active:scale-95 hover:bg-[#16A34A] px-5 text-xs font-black tracking-wide text-black shadow-xl shadow-[#22C55E]/30 disabled:opacity-40 touch-none"
                        >
                          {snapshot.isPowerActive ? 'RELEASE!' : 'HOLD TO SHOOT'}
                        </button>
                      </div>
                    </>
                  )}

                  {/* Keeper Save Circle Selector Pad + Lock Save Button */}
                  {snapshot.activeControlRole === 'save' && (
                    <>
                      <div className="pointer-events-auto flex items-end gap-2">
                        <div className="rounded-2xl border border-[#38BDF8]/40 bg-[#070B14]/92 p-2 shadow-xl">
                          <div className="flex items-center justify-between text-[9px] font-mono font-bold mb-1 px-0.5">
                            <span className="text-[#38BDF8]">{homeTeam.shortName} GK · SAVE CIRCLE</span>
                            <span className="text-slate-400">DRAG TO DIVE</span>
                          </div>
                          <div
                            ref={savePadRef}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              updateZoneFromPadPointer(savePadRef.current, e.clientX, e.clientY, 'save');
                            }}
                            onPointerMove={(e) => {
                              if (e.buttons > 0 || e.pointerType !== 'mouse') {
                                e.stopPropagation();
                                updateZoneFromPadPointer(savePadRef.current, e.clientX, e.clientY, 'save');
                              }
                            }}
                            className="relative h-16 w-48 border-t-2 border-x-2 border-white/35 bg-[#0A1320] rounded-t-sm touch-none cursor-crosshair overflow-hidden"
                          >
                            {/* Revealed Striker Gold Shot Circle */}
                            {snapshot.revealShotArea && (
                              <div
                                className="absolute rounded-full border-2 border-[#FACC15] bg-[#FACC15]/25 pointer-events-none"
                                style={{
                                  left: `${((snapshot.shotArea.x + 1) / 2) * 100}%`,
                                  top: `${((1 - snapshot.shotArea.y) / 2) * 100}%`,
                                  width: `${snapshot.shotArea.rx * 100}%`,
                                  height: `${snapshot.shotArea.ry * 100}%`,
                                  transform: 'translate(-50%, -50%)',
                                }}
                              />
                            )}
                            {/* Keeper Cyan Save Circle */}
                            <div
                              className="absolute rounded-full border-2 border-[#38BDF8] bg-[#38BDF8]/28 pointer-events-none"
                              style={{
                                left: `${((snapshot.saveArea.x + 1) / 2) * 100}%`,
                                top: `${((1 - snapshot.saveArea.y) / 2) * 100}%`,
                                width: `${snapshot.saveArea.rx * 100}%`,
                                height: `${snapshot.saveArea.ry * 100}%`,
                                transform: 'translate(-50%, -50%)',
                              }}
                            />
                          </div>
                        </div>

                        <div className="hidden sm:grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#070B14]/92 p-1.5">
                          {[
                            { label: '↖', x: -0.68, y: 0.5 },
                            { label: '⬆', x: 0, y: 0.52 },
                            { label: '↗', x: 0.68, y: 0.5 },
                            { label: '↙', x: -0.68, y: -0.45 },
                            { label: '⬇', x: 0, y: -0.45 },
                            { label: '↘', x: 0.68, y: -0.45 },
                          ].map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => gameRef.current?.setActiveZoneFromNormalized(p.x, p.y, 'save')}
                              className="h-7 w-7 rounded-md bg-[#121820] hover:bg-[#38BDF8] hover:text-black text-[11px] font-bold text-slate-200 transition-colors"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pointer-events-auto ml-auto flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => gameRef.current?.confirmTouchSaveZone()}
                          disabled={snapshot.phase !== 'ready' && snapshot.phase !== 'countdown'}
                          className="h-14 inline-flex items-center gap-2 rounded-2xl bg-[#38BDF8] hover:bg-[#0EA5E9] active:scale-95 px-5 text-xs font-black tracking-wide text-black shadow-xl shadow-[#38BDF8]/25 disabled:opacity-40"
                        >
                          <Shield size={16} />
                          <span>LOCK SAVE CIRCLE</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
          </div>
        </div>
      )}

      <BallGateModal
        isOpen={showBallGate}
        onClose={() => setShowBallGate(false)}
        gameTitle="ranked Penalty Shootout"
        onPractice={() => {
          setWagerMode('practice');
          matchKeyRef.current = `penalty-practice-${Date.now()}`;
          matchSettledRef.current = false;
          setSettledInfo(null);
          setInArena(true);
          setMatchNonce((n) => n + 1);
        }}
      />
    </div>
  );
}
