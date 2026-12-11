import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Loader2,
  Play,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePrivy } from '@privy-io/react-auth';
import { WalletAuthButton } from '@/components/wallet-auth';
import { useToast } from '@/hooks/use-toast';
import { useUserWalletBalance } from '@/lib/balance';
import { useDepositSheet } from '@/lib/deposit-sheet';
import { useKyc } from '@/lib/kyc';
import { pushNotification } from '@/lib/notifications';
import { AssetManager } from '@/games/penalty/assets/AssetManager';
import { DEFAULT_ASSET_MANIFEST } from '@/games/penalty/assets/AssetManifest';
import { Game } from '@/games/penalty/game/Game';
import type {
  CharacterProfile,
  Local2PControlStyle,
  MatchStateSnapshot,
  PenaltyGameMode,
  ShootoutMatchConfig,
  SoundEffectKey,
} from '@/games/penalty/types';

type CryptoType = 'SOL' | 'ETH' | 'BTC' | 'USDT';

const CRYPTO_RATES: Record<CryptoType, number> = {
  SOL: 148.5,
  ETH: 3233.0,
  BTC: 91420.0,
  USDT: 1.0,
};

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
  const { user, authenticated, getAccessToken } = usePrivy();
  const { balance, setBalance, refreshBalance } = useUserWalletBalance();
  const { openDepositSheet } = useDepositSheet();
  const { recordGamePlay } = useKyc();
  const { toast } = useToast();

  // Shared asset manager (manifest-driven so characters/stadiums/SFX swap cleanly)
  const [manifestVersion, setManifestVersion] = useState<number>(0);
  const assetManager = useMemo(() => new AssetManager(DEFAULT_ASSET_MANIFEST), []);
  const activeManifest = useMemo(() => assetManager.getManifest(), [assetManager, manifestVersion]);

  const strikers = useMemo(
    () => activeManifest.characters.filter((c) => c.role === 'striker' || c.role === 'both'),
    [activeManifest.characters],
  );
  const keepers = useMemo(
    () => activeManifest.characters.filter((c) => c.role === 'goalkeeper' || c.role === 'both'),
    [activeManifest.characters],
  );

  // Match setup state (defaults to Floodlight Night Champions League Broadcast)
  const [mode, setMode] = useState<PenaltyGameMode>('shootout-ai');
  const [local2pStyle, setLocal2pStyle] = useState<Local2PControlStyle>('pass-and-play');
  const [difficulty, setDifficulty] = useState<number>(55);
  const [homeTeamCode, setHomeTeamCode] = useState<string>('ng');
  const [awayTeamCode, setAwayTeamCode] = useState<string>('br');
  const [homeStrikerId, setHomeStrikerId] = useState<string>(strikers[0]?.id ?? 'striker-ace');
  const [homeKeeperId, setHomeKeeperId] = useState<string>(keepers[0]?.id ?? 'keeper-wall');
  const [awayStrikerId, setAwayStrikerId] = useState<string>(
    strikers[1]?.id ?? strikers[0]?.id ?? 'striker-acrobat',
  );
  const [awayKeeperId, setAwayKeeperId] = useState<string>(
    keepers[1]?.id ?? keepers[0]?.id ?? 'keeper-cat',
  );
  const [stadiumId, setStadiumId] = useState<string>(
    activeManifest.stadiums[0]?.id ?? 'floodlight-night',
  );
  const [ballId, setBallId] = useState<string>(activeManifest.balls[0]?.id ?? 'classic-toon');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  // Custom Assets Studio state
  const [showAssetStudio, setShowAssetStudio] = useState<boolean>(false);
  const [customCharRole, setCustomCharRole] = useState<'striker' | 'goalkeeper' | 'both'>('both');
  const [customAssetType, setCustomAssetType] = useState<'gltf' | 'spritesheet'>('gltf');
  const [customModelUrl, setCustomModelUrl] = useState<string>('');
  const [customSpriteCols, setCustomSpriteCols] = useState<number>(4);
  const [customSpriteRows, setCustomSpriteRows] = useState<number>(4);
  const [customSpriteFps, setCustomSpriteFps] = useState<number>(10);
  const [customSfxKey, setCustomSfxKey] = useState<SoundEffectKey>('goal');
  const [customSfxUrl, setCustomSfxUrl] = useState<string>('');

  // SIDEBET PvP wager state (server-synced USD balance ledger)
  const [wagerMode, setWagerMode] = useState<'practice' | 'pvp'>('practice');
  const [selectedCrypto, setSelectedCrypto] = useState<CryptoType>('SOL');
  const [stakeUsd, setStakeUsd] = useState<number>(5);
  const [lockingStake, setLockingStake] = useState<boolean>(false);

  // Active match runtime state
  const [inArena, setInArena] = useState<boolean>(false);
  const [matchNonce, setMatchNonce] = useState<number>(0);
  const [snapshot, setSnapshot] = useState<MatchStateSnapshot | null>(null);
  const [assetsReady, setAssetsReady] = useState<boolean>(false);
  const [settledInfo, setSettledInfo] = useState<{
    won: boolean;
    payoutUsd: number;
    cryptoAmount: string;
    cryptoType: CryptoType;
    serverSynced: boolean;
  } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const shotPadRef = useRef<HTMLDivElement | null>(null);
  const savePadRef = useRef<HTMLDivElement | null>(null);
  const matchKeyRef = useRef<string>(`penalty-${Date.now()}`);
  const matchSettledRef = useRef<boolean>(false);

  const safeStakeUsd = Number.isFinite(stakeUsd) && stakeUsd > 0 ? stakeUsd : 0;
  const cryptoAmount = (safeStakeUsd / CRYPTO_RATES[selectedCrypto]).toFixed(
    selectedCrypto === 'BTC' ? 6 : selectedCrypto === 'ETH' ? 4 : 2,
  );
  const prizeUsd = wagerMode === 'pvp' ? Number((safeStakeUsd * 2 * 0.96).toFixed(2)) : 0;

  // Preload rigged GLB + sync server balance on mount
  useEffect(() => {
    let active = true;
    void assetManager.preloadCoreAssets().then(() => {
      if (active) setAssetsReady(true);
    });
    if (authenticated) {
      void refreshBalance();
    }
    return () => {
      active = false;
      assetManager.dispose();
    };
  }, [assetManager, authenticated, refreshBalance]);

  const homeTeam = useMemo(() => assetManager.getTeam(homeTeamCode), [assetManager, homeTeamCode]);
  const awayTeam = useMemo(() => assetManager.getTeam(awayTeamCode), [assetManager, awayTeamCode]);

  const lockServerPvpStake = useCallback(
    async (matchKey: string): Promise<{ ok: boolean; matchKey: string; error?: string }> => {
      if (!authenticated) {
        return { ok: false, matchKey, error: 'Sign in first to place server-synced PvP stakes.' };
      }
      const token = await getAccessToken().catch(() => null);
      if (!token) {
        return { ok: false, matchKey, error: 'Session expired. Please sign in again.' };
      }

      const baseApi = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/$/, '');
      const res = await fetch(`${baseApi}/pvp/stake`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          matchKey,
          game: 'penalty',
          stakeUsd: safeStakeUsd,
          cryptoType: selectedCrypto,
          cryptoAmount: Number(cryptoAmount),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (typeof data?.balanceUsd === 'number') {
          setBalance(data.balanceUsd, true);
        }
        return {
          ok: false,
          matchKey,
          error: data?.error || 'Could not lock PvP stake on server.',
        };
      }
      if (typeof data?.balanceUsd === 'number') {
        setBalance(data.balanceUsd, true);
      }
      return {
        ok: true,
        matchKey: typeof data?.matchKey === 'string' ? data.matchKey : matchKey,
      };
    },
    [authenticated, cryptoAmount, getAccessToken, safeStakeUsd, selectedCrypto, setBalance],
  );

  // Server-authoritative SIDEBET PvP settlement when staked Shootout vs AI finishes
  const settleMatchIfStaked = useCallback(
    async (finalSnap: MatchStateSnapshot) => {
      if (matchSettledRef.current) return;
      matchSettledRef.current = true;
      if (wagerMode !== 'pvp' || mode !== 'shootout-ai') return;

      const userWon = finalSnap.winnerTeamIndex === 0;
      let payout = userWon ? prizeUsd : 0;
      const rake = Number(Math.max(0, safeStakeUsd * 2 - payout).toFixed(2));
      let serverSynced = false;

      try {
        const token = await getAccessToken().catch(() => null);
        if (token) {
          const baseApi = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/$/, '');
          const res = await fetch(`${baseApi}/pvp/auto-settle`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              matchKey: matchKeyRef.current,
              game: 'penalty',
              stakeUsd: safeStakeUsd,
              cryptoType: selectedCrypto,
              cryptoAmount: Number(cryptoAmount),
              won: userWon,
              payoutUsd: payout,
              rakeUsd: rake,
            }),
          });
          const data = await res.json().catch(() => null);
          if (res.ok && data) {
            serverSynced = true;
            if (typeof data?.settlement?.payoutUsd === 'number') {
              payout = data.settlement.payoutUsd;
            }
            if (typeof data?.balanceUsd === 'number') {
              setBalance(data.balanceUsd, true);
            } else {
              void refreshBalance();
            }
          }
        }
      } catch {
        // Non-fatal sync; fall back to refresh
        void refreshBalance();
      }

      if (userWon) {
        toast({
          title: 'Champions Shootout Won!',
          description: `+$${payout.toFixed(2)} credited to your synced SIDEBET balance.`,
        });
      } else {
        toast({
          title: 'Shootout Settled',
          description: `${awayTeam.name} took the shootout ${finalSnap.scores[1]}-${finalSnap.scores[0]}.`,
          variant: 'destructive',
        });
      }

      setSettledInfo({
        won: userWon,
        payoutUsd: payout,
        cryptoAmount,
        cryptoType: selectedCrypto,
        serverSynced,
      });

      pushNotification({
        id: matchKeyRef.current,
        title: userWon ? 'Penalty Shootout Victory' : 'Penalty Shootout Result',
        message: userWon
          ? `Beat ${awayTeam.name} ${finalSnap.scores[0]}-${finalSnap.scores[1]} (+$${payout.toFixed(2)}).`
          : `Lost to ${awayTeam.name} ${finalSnap.scores[0]}-${finalSnap.scores[1]}.`,
        type: userWon ? 'win' : 'system',
        href: '/games/penalty',
        userId: user?.id,
      });
    },
    [
      awayTeam.name,
      cryptoAmount,
      getAccessToken,
      mode,
      prizeUsd,
      refreshBalance,
      safeStakeUsd,
      selectedCrypto,
      setBalance,
      toast,
      user?.id,
      wagerMode,
    ],
  );

  // Mount / tear down Three.js Broadcast Game engine whenever arena starts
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
      soundEnabled,
    };

    const game = new Game({
      container: stageRef.current,
      assets: assetManager,
      config,
      onStateChange: (next) => setSnapshot(next),
      onMatchFinish: (finalSnap) => {
        setSnapshot(finalSnap);
        void settleMatchIfStaked(finalSnap);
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
    soundEnabled,
    settleMatchIfStaked,
  ]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    gameRef.current?.setSoundEnabled(next);
  };

  const handleApplyCustomCharacter = () => {
    const url = customModelUrl.trim();
    if (!url) {
      toast({
        title: 'Enter an asset URL',
        description: 'Paste a .glb or sprite-sheet image URL.',
        variant: 'destructive',
      });
      return;
    }
    const id = `custom-${customAssetType}`;
    const customProfile: CharacterProfile = {
      id,
      name: customAssetType === 'gltf' ? 'Custom 3D Character' : 'Custom Sprite Rig',
      role: customCharRole,
      tagline:
        customAssetType === 'gltf'
          ? 'Custom GLB Model'
          : `Sprite Sheet (${customSpriteCols}x${customSpriteRows})`,
      hairColor: '#1F1B18',
      bootsColor: '#22C55E',
      gloveColor: '#FACC15',
      celebrationAnim: 'Spin',
      source:
        customAssetType === 'gltf'
          ? { type: 'gltf', url, scale: 1 }
          : {
              type: 'spritesheet',
              url,
              cols: Math.max(1, customSpriteCols),
              rows: Math.max(1, customSpriteRows),
              fps: Math.max(1, customSpriteFps),
            },
    };
    assetManager.upsertCharacter(customProfile);
    setManifestVersion((v) => v + 1);
    if (customCharRole === 'striker' || customCharRole === 'both') {
      setHomeStrikerId(id);
    }
    if (customCharRole === 'goalkeeper' || customCharRole === 'both') {
      setAwayKeeperId(id);
      setHomeKeeperId(id);
    }
    toast({
      title: 'Custom Character Registered',
      description: `${customProfile.name} is ready for kickoff.`,
    });
  };

  const handleApplyCustomSfx = () => {
    const url = customSfxUrl.trim();
    assetManager.updateManifest({
      audioUrls: { [customSfxKey]: url || undefined },
    });
    setManifestVersion((v) => v + 1);
    assetManager.soundEnabled = soundEnabled;
    assetManager.playSound(customSfxKey);
    toast({
      title: url
        ? `Custom ${customSfxKey.toUpperCase()} SFX Applied`
        : `Reset ${customSfxKey.toUpperCase()} SFX`,
      description: url ? 'Loaded into AssetManager audio bank.' : 'Restored broadcast stadium synth.',
    });
  };

  const handleStartMatch = async () => {
    if (lockingStake) return;
    if (wagerMode === 'pvp' && mode !== 'shootout-ai') {
      toast({
        title: 'PvP Stakes Require Shootout vs AI',
        description: 'Switch Mode to Shootout vs AI to stake balance, or choose Free Practice.',
        variant: 'destructive',
      });
      return;
    }

    const nextKey = `penalty-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (wagerMode === 'pvp') {
      if (safeStakeUsd <= 0) {
        toast({ title: 'Invalid Stake', description: 'Enter a stake above $0.', variant: 'destructive' });
        return;
      }
      if (authenticated && balance < safeStakeUsd) {
        openDepositSheet({
          initialTab: 'deposit',
          suggestedUsd: Math.max(1, Number((safeStakeUsd - balance).toFixed(2))),
          reason: `Top up to kick off $${safeStakeUsd} Penalty Shootout`,
        });
        return;
      }
      setLockingStake(true);
      try {
        const res = await lockServerPvpStake(nextKey);
        if (!res.ok) {
          toast({
            title: 'Stake Lock Failed',
            description: res.error || 'Insufficient balance or sign-in required.',
            variant: 'destructive',
          });
          return;
        }
        matchKeyRef.current = res.matchKey;
      } finally {
        setLockingStake(false);
      }
    } else {
      matchKeyRef.current = nextKey;
    }

    matchSettledRef.current = false;
    setSettledInfo(null);
    setInArena(true);
    setMatchNonce((n) => n + 1);
    void recordGamePlay('Champions Penalty Shootout');
  };

  const handleRematch = async () => {
    if (lockingStake) return;
    const nextKey = `penalty-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (wagerMode === 'pvp') {
      setLockingStake(true);
      try {
        const res = await lockServerPvpStake(nextKey);
        if (!res.ok) {
          toast({
            title: 'Insufficient Balance for Rematch',
            description: res.error || 'Returning to setup — switch to Free Practice or top up.',
            variant: 'destructive',
          });
          setInArena(false);
          return;
        }
        matchKeyRef.current = res.matchKey;
      } finally {
        setLockingStake(false);
      }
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

      {/* PRE-MATCH SETUP SCREEN */}
      {!inArena ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Mode, Teams, Characters, Stadium */}
          <div className="lg:col-span-8 space-y-5 rounded-3xl border border-white/[0.08] bg-[#0B1018] p-5 lg:p-6 shadow-2xl">
            {/* Mode Selection */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">1. Choose Match Mode</h2>
                <span className="text-[11px] font-mono text-slate-400">
                  {assetsReady ? 'Broadcast 3D Ready' : 'Loading 3D Athletes...'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { id: 'shootout-ai', label: 'Shootout vs AI', desc: '5 kicks + Sudden Death' },
                  { id: 'local-2p', label: 'Local 2-Player', desc: 'P1 vs P2 on 1 device' },
                  { id: 'arcade-shoot', label: 'Arcade Striker', desc: 'Levels 1–100 shooting' },
                  { id: 'arcade-save', label: 'Arcade Keeper', desc: 'Levels 1–100 diving' },
                ].map((m) => {
                  const active = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setMode(m.id as PenaltyGameMode);
                        if (m.id !== 'shootout-ai') setWagerMode('practice');
                      }}
                      className={`rounded-2xl border p-3 text-left transition-all ${
                        active
                          ? 'border-[#22C55E] bg-[#101C15] shadow-[0_0_18px_rgba(34,197,94,0.16)]'
                          : 'border-white/[0.08] bg-[#070B12] hover:border-white/20'
                      }`}
                    >
                      <span className="block text-xs font-bold text-white">{m.label}</span>
                      <span className="mt-0.5 block text-[10px] text-slate-400">{m.desc}</span>
                    </button>
                  );
                })}
              </div>

              {mode === 'local-2p' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs text-slate-400">2P Control Style:</span>
                  <button
                    type="button"
                    onClick={() => setLocal2pStyle('pass-and-play')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      local2pStyle === 'pass-and-play'
                        ? 'bg-[#22C55E] text-black'
                        : 'bg-[#070B12] text-slate-300 border border-white/10'
                    }`}
                  >
                    Pass &amp; Play (Turn Handoff)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocal2pStyle('simultaneous')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      local2pStyle === 'simultaneous'
                        ? 'bg-[#22C55E] text-black'
                        : 'bg-[#070B12] text-slate-300 border border-white/10'
                    }`}
                  >
                    Simultaneous (WASD vs Arrows)
                  </button>
                </div>
              )}
            </div>

            {/* Team Selection */}
            <div className="space-y-3 pt-2 border-t border-white/[0.06]">
              <h2 className="text-sm font-bold text-white">2. Team Selection (Home vs Away)</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { label: 'Home (Player 1)', code: homeTeamCode, setCode: setHomeTeamCode },
                  {
                    label: mode === 'local-2p' ? 'Away (Player 2)' : 'Away (CPU Rival)',
                    code: awayTeamCode,
                    setCode: setAwayTeamCode,
                  },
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

            {/* Character Selection */}
            <div className="space-y-3 pt-2 border-t border-white/[0.06]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">3. Striker &amp; Goalkeeper Profiles</h2>
                <button
                  type="button"
                  onClick={() => setShowAssetStudio((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#070B12] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-[#22C55E]"
                >
                  <Sliders size={12} className="text-[#4ADE80]" />
                  <span>{showAssetStudio ? 'Hide Asset Studio' : 'Custom GLB / SFX Loader'}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-300 block">
                    Home Striker ({homeTeam.shortName})
                  </span>
                  <div className="space-y-1.5">
                    {strikers.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setHomeStrikerId(ch.id)}
                        className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-all ${
                          homeStrikerId === ch.id
                            ? 'border-[#22C55E] bg-[#101C15] text-white'
                            : 'border-white/[0.06] bg-[#070B12] text-slate-300 hover:border-white/20'
                        }`}
                      >
                        <div>
                          <span className="text-xs font-bold block">{ch.name}</span>
                          <span className="text-[10px] text-slate-400">{ch.tagline}</span>
                        </div>
                        <span
                          className="h-4 w-4 rounded-full border border-white/30 shrink-0"
                          style={{ background: ch.bootsColor }}
                          title="Boot accent"
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-300 block">
                    Away Goalkeeper ({awayTeam.shortName})
                  </span>
                  <div className="space-y-1.5">
                    {keepers.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setAwayKeeperId(ch.id)}
                        className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-all ${
                          awayKeeperId === ch.id
                            ? 'border-[#FACC15] bg-[#19160B] text-white'
                            : 'border-white/[0.06] bg-[#070B12] text-slate-300 hover:border-white/20'
                        }`}
                      >
                        <div>
                          <span className="text-xs font-bold block">{ch.name}</span>
                          <span className="text-[10px] text-slate-400">{ch.tagline}</span>
                        </div>
                        <span
                          className="h-4 w-4 rounded-full border border-white/30 shrink-0"
                          style={{ background: ch.gloveColor }}
                          title="Glove accent"
                        />
                      </button>
                    ))}

                    <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#070B12] px-3 py-2">
                      <span className="text-[11px] text-slate-400">Home Keeper ({homeTeam.shortName})</span>
                      <select
                        value={homeKeeperId}
                        onChange={(e) => setHomeKeeperId(e.target.value)}
                        className="rounded-lg border border-white/10 bg-[#0B1018] px-2 py-1 text-xs text-white"
                      >
                        {keepers.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#070B12] px-3 py-2">
                      <span className="text-[11px] text-slate-400">
                        {mode === 'local-2p' ? 'Player 2 Striker' : `Away Striker (${awayTeam.shortName})`}
                      </span>
                      <select
                        value={awayStrikerId}
                        onChange={(e) => setAwayStrikerId(e.target.value)}
                        className="rounded-lg border border-white/10 bg-[#0B1018] px-2 py-1 text-xs text-white"
                      >
                        {strikers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {showAssetStudio && (
                <div className="rounded-2xl border border-[#22C55E]/25 bg-[#070B12] p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">Modular Asset Loader</span>
                    <span className="text-[10px] font-mono text-slate-400">GLTF · Sprite Sheet · SFX</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <span className="text-[11px] font-semibold text-slate-300 block">
                        Custom Character (.glb or Sprite Sheet)
                      </span>
                      <div className="flex gap-1.5">
                        <select
                          value={customAssetType}
                          onChange={(e) => setCustomAssetType(e.target.value as 'gltf' | 'spritesheet')}
                          className="rounded-lg border border-white/10 bg-[#0B1018] px-2 py-1.5 text-xs text-white"
                        >
                          <option value="gltf">3D GLB</option>
                          <option value="spritesheet">Sprite Sheet</option>
                        </select>
                        <select
                          value={customCharRole}
                          onChange={(e) =>
                            setCustomCharRole(e.target.value as 'striker' | 'goalkeeper' | 'both')
                          }
                          className="rounded-lg border border-white/10 bg-[#0B1018] px-2 py-1.5 text-xs text-white"
                        >
                          <option value="both">Both Roles</option>
                          <option value="striker">Striker</option>
                          <option value="goalkeeper">Keeper</option>
                        </select>
                      </div>
                      <input
                        type="url"
                        value={customModelUrl}
                        onChange={(e) => setCustomModelUrl(e.target.value)}
                        placeholder={
                          customAssetType === 'gltf'
                            ? '/models/custom-player.glb'
                            : '/assets/sprites/striker-sheet.png'
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#0B1018] px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-slate-500"
                      />
                      {customAssetType === 'spritesheet' && (
                        <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                          <label className="text-slate-400">
                            Cols
                            <input
                              type="number"
                              min={1}
                              max={32}
                              value={customSpriteCols}
                              onChange={(e) => setCustomSpriteCols(Number(e.target.value))}
                              className="mt-0.5 w-full rounded border border-white/10 bg-[#0B1018] px-2 py-1 text-white"
                            />
                          </label>
                          <label className="text-slate-400">
                            Rows
                            <input
                              type="number"
                              min={1}
                              max={32}
                              value={customSpriteRows}
                              onChange={(e) => setCustomSpriteRows(Number(e.target.value))}
                              className="mt-0.5 w-full rounded border border-white/10 bg-[#0B1018] px-2 py-1 text-white"
                            />
                          </label>
                          <label className="text-slate-400">
                            FPS
                            <input
                              type="number"
                              min={1}
                              max={60}
                              value={customSpriteFps}
                              onChange={(e) => setCustomSpriteFps(Number(e.target.value))}
                              className="mt-0.5 w-full rounded border border-white/10 bg-[#0B1018] px-2 py-1 text-white"
                            />
                          </label>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleApplyCustomCharacter}
                        className="rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-black text-black hover:bg-[#16A34A]"
                      >
                        Load Custom Character
                      </button>
                    </div>

                    <div className="space-y-2">
                      <span className="text-[11px] font-semibold text-slate-300 block">
                        Custom Sound Effect (.mp3 / .wav / .ogg)
                      </span>
                      <div className="flex gap-1.5">
                        <select
                          value={customSfxKey}
                          onChange={(e) => setCustomSfxKey(e.target.value as SoundEffectKey)}
                          className="rounded-lg border border-white/10 bg-[#0B1018] px-2 py-1.5 text-xs text-white"
                        >
                          <option value="whistle">Whistle</option>
                          <option value="kick">Kick</option>
                          <option value="goal">Goal</option>
                          <option value="save">Save</option>
                          <option value="post">Post Hit</option>
                          <option value="miss">Miss</option>
                          <option value="win">Match Win</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => assetManager.playSound(customSfxKey)}
                          className="rounded-lg border border-white/15 bg-[#0B1018] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-white/30"
                        >
                          Preview SFX
                        </button>
                      </div>
                      <input
                        type="url"
                        value={customSfxUrl}
                        onChange={(e) => setCustomSfxUrl(e.target.value)}
                        placeholder="/assets/sfx/goal-roar.mp3 (blank to reset)"
                        className="w-full rounded-lg border border-white/10 bg-[#0B1018] px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-slate-500"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCustomSfx}
                        className="rounded-lg border border-[#FACC15]/40 bg-[#19160B] px-3 py-1.5 text-xs font-bold text-[#FACC15] hover:border-[#FACC15]"
                      >
                        Apply &amp; Test SFX
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Stadium, Ball & Difficulty */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-white/[0.06]">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">Broadcast Stadium</label>
                <select
                  value={stadiumId}
                  onChange={(e) => setStadiumId(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#070B12] px-3 py-2 text-xs text-white"
                >
                  {activeManifest.stadiums.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">Match Ball</label>
                <select
                  value={ballId}
                  onChange={(e) => setBallId(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#070B12] px-3 py-2 text-xs text-white"
                >
                  {activeManifest.balls.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300">AI Difficulty</label>
                  <span className="font-mono text-xs font-bold text-[#4ADE80] tabular-nums">
                    {difficulty}/100
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={100}
                  value={difficulty}
                  onChange={(e) => setDifficulty(Number(e.target.value))}
                  className="w-full accent-[#22C55E]"
                />
              </div>
            </div>
          </div>

          {/* Right: Server-Synced SIDEBET Stake & Kickoff Card */}
          <div className="lg:col-span-4 space-y-4 rounded-3xl border border-white/[0.08] bg-[#0B1018] p-5 lg:p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <Swords size={16} className="text-[#22C55E]" />
                <h2 className="text-sm font-bold text-white">Match Stakes</h2>
              </div>
              <span className="text-[11px] font-mono text-[#4ADE80] tabular-nums">
                Bal: ${balance.toFixed(2)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setWagerMode('practice')}
                className={`rounded-xl border py-2.5 text-xs font-bold transition-all ${
                  wagerMode === 'practice'
                    ? 'border-[#22C55E] bg-[#101C15] text-white'
                    : 'border-white/10 bg-[#070B12] text-slate-400'
                }`}
              >
                Free Practice ($0)
              </button>
              <button
                type="button"
                disabled={mode !== 'shootout-ai'}
                onClick={() => setWagerMode('pvp')}
                className={`rounded-xl border py-2.5 text-xs font-bold transition-all disabled:opacity-40 ${
                  wagerMode === 'pvp'
                    ? 'border-[#FACC15] bg-[#19160B] text-[#FACC15]'
                    : 'border-white/10 bg-[#070B12] text-slate-400'
                }`}
              >
                PvP Stake (96% Pot)
              </button>
            </div>

            {wagerMode === 'pvp' && (
              <div className="space-y-3 rounded-2xl border border-white/[0.07] bg-[#070B12] p-3.5">
                {!authenticated && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FACC15]/30 bg-[#19160B] px-3 py-2.5 text-[11px]">
                    <span className="text-amber-200 font-medium">Sign in to lock server PvP stakes</span>
                    <WalletAuthButton compact hideAddress />
                  </div>
                )}

                <div className="flex gap-1.5">
                  {(['SOL', 'ETH', 'BTC', 'USDT'] as CryptoType[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSelectedCrypto(c)}
                      className={`flex-1 rounded-lg py-1.5 font-mono text-[11px] font-bold transition-colors ${
                        selectedCrypto === c
                          ? 'bg-[#22C55E] text-black'
                          : 'bg-[#0B1018] text-slate-300 border border-white/10'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {[2, 5, 10, 25].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setStakeUsd(amt)}
                      className={`rounded-lg py-1.5 font-mono text-xs font-bold tabular-nums ${
                        stakeUsd === amt
                          ? 'bg-white text-black'
                          : 'bg-[#0B1018] text-slate-300 border border-white/10'
                      }`}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>

                {authenticated && balance < safeStakeUsd && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px]">
                    <span className="text-amber-100">
                      Need <strong className="font-mono text-white">${safeStakeUsd}</strong> · Bal ${balance.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        openDepositSheet({
                          initialTab: 'deposit',
                          suggestedUsd: Math.max(1, Number((safeStakeUsd - balance).toFixed(2))),
                          reason: `Top up to stake $${safeStakeUsd} on Penalty Shootout`,
                        })
                      }
                      className="rounded-lg bg-[#22C55E] hover:bg-[#16A34A] px-2.5 py-1 text-[11px] font-extrabold text-black whitespace-nowrap shrink-0"
                    >
                      Top Up (+${Math.max(1, Number((safeStakeUsd - balance).toFixed(2))).toFixed(2)})
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs font-mono text-slate-300 pt-1 tabular-nums">
                  <span>
                    Stake: ${safeStakeUsd.toFixed(0)} ({cryptoAmount} {selectedCrypto})
                  </span>
                  <span className="text-[#4ADE80] font-bold">Win: ${prizeUsd.toFixed(2)}</span>
                </div>
              </div>
            )}

            {/* Matchup Summary */}
            <div className="rounded-2xl border border-white/[0.07] bg-[#070B12] p-4 flex items-center justify-between">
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
              disabled={lockingStake}
              onClick={() => void handleStartMatch()}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#22C55E] hover:bg-[#16A34A] py-3.5 text-sm font-black text-black shadow-lg shadow-[#22C55E]/25 transition-all disabled:opacity-60"
            >
              {lockingStake ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
              <span>
                {lockingStake
                  ? 'Locking PvP Stake...'
                  : wagerMode === 'pvp'
                  ? `Kick Off ($${safeStakeUsd} Stake)`
                  : 'Kick Off Champions Shootout'}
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
                      className={`rounded-2xl border p-3 text-xs flex items-center justify-between ${
                        settledInfo.won
                          ? 'border-[#22C55E]/40 bg-[#0E1E15] text-[#4ADE80]'
                          : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                      }`}
                    >
                      <span className="font-bold">
                        {settledInfo.won
                          ? `Synced Payout Credited: +$${settledInfo.payoutUsd.toFixed(2)}`
                          : 'PvP Stake Auto-Settled'}
                      </span>
                      <span className="font-mono text-[11px] font-bold tabular-nums">
                        Bal: ${balance.toFixed(2)}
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

                      {/* Simultaneous 2P Keeper Save Circle Pad */}
                      {mode === 'local-2p' && local2pStyle === 'simultaneous' && (
                        <div className="pointer-events-auto rounded-2xl border border-[#38BDF8]/40 bg-[#070B14]/92 p-2 shadow-xl">
                          <span className="block text-[9px] font-mono font-bold text-[#38BDF8] mb-1">
                            P2 SAVE CIRCLE (ARROWS)
                          </span>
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
                      )}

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
                            <span className="text-[#38BDF8]">SAVE CIRCLE</span>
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
    </div>
  );
}
