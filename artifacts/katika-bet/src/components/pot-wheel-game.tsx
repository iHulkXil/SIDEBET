import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Link } from 'wouter';
import {
  Volume2,
  VolumeX,
  ArrowLeft,
  Trophy,
  Users,
  Clock,
  Zap,
  Play,
} from 'lucide-react';
import { usePrivy } from '@privy-io/react-auth';
import { useToast } from '@/hooks/use-toast';
import { useSidebetAuth } from '@/lib/auth';
import { useKyc } from '@/lib/kyc';
import { pushNotification } from '@/lib/notifications';
import { useBallEconomy } from '@/hooks/use-ball-economy';
import { BallGateModal } from '@/components/ball-gate-modal';

export type PotPlayer = {
  id: string;
  name: string;
  color: string;
  balls: number;
  isUser?: boolean;
};

type RoundHistory = {
  roundId: number;
  winnerName: string;
  winnerColor: string;
  playerCount: number;
  winnerShare: number;
  timeAgo: string;
};

const BOT_PLAYERS: Omit<PotPlayer, 'balls'>[] = [
  { id: 'bot-1', name: 'Chinedu', color: '#22C55E' },
  { id: 'bot-2', name: 'Adaeze', color: '#FACC15' },
  { id: 'bot-3', name: 'Kofi', color: '#EC4899' },
  { id: 'bot-4', name: 'Fatima', color: '#38BDF8' },
  { id: 'bot-5', name: 'Tunde', color: '#A78BFA' },
  { id: 'bot-6', name: 'Zainab', color: '#FB923C' },
];

const CYCLE_DURATION_MS = 180 * 1000;
const SPIN_DURATION_MS = 9000;
const CELEBRATE_DURATION_MS = 6000;

export function PotWheelGamePage() {
  const { authenticated, user } = usePrivy();
  const { openAuthModal } = useSidebetAuth();
  const { toast } = useToast();
  const { recordGamePlay } = useKyc();
  const {
    balls: dailyBalls,
    countdownLabel,
    consuming: consumingBall,
    consumeBall,
  } = useBallEconomy();

  const settledRoundRef = useRef<number | null>(null);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [entryMode, setEntryMode] = useState<'ranked' | 'practice'>('ranked');
  const [showBallGate, setShowBallGate] = useState(false);

  const [now, setNow] = useState<number>(Date.now());
  const [players, setPlayers] = useState<PotPlayer[]>([]);
  const [phase, setPhase] = useState<'BETTING' | 'SPINNING' | 'CELEBRATING'>('BETTING');
  const [winner, setWinner] = useState<PotPlayer | null>(null);
  const [currentWheelRotation, setCurrentWheelRotation] = useState<number>(0);
  const [history, setHistory] = useState<RoundHistory[]>([
    { roundId: 1042, winnerName: 'Adaeze', winnerColor: '#FACC15', playerCount: 4, winnerShare: 25.0, timeAgo: '3m ago' },
    { roundId: 1041, winnerName: 'Chinedu', winnerColor: '#22C55E', playerCount: 4, winnerShare: 25.0, timeAgo: '6m ago' },
    { roundId: 1040, winnerName: 'Kofi', winnerColor: '#EC4899', playerCount: 3, winnerShare: 33.3, timeAgo: '9m ago' },
  ]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const spinStartAngleRef = useRef<number>(0);
  const targetRotationRef = useRef<number>(0);
  const spinStartTimeRef = useRef<number>(0);
  const lastTickSliceIndexRef = useRef<number>(-1);
  const animationFrameRef = useRef<number | null>(null);

  const currentRoundId = Math.floor(now / CYCLE_DURATION_MS);
  const cycleElapsed = now % CYCLE_DURATION_MS;
  const bettingDuration = CYCLE_DURATION_MS - SPIN_DURATION_MS - CELEBRATE_DURATION_MS;
  const timeRemainingMs = Math.max(0, bettingDuration - cycleElapsed);

  const playWheelTick = useCallback(() => {
    if (!soundEnabled) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(150, ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.04);
    } catch {}
  }, [soundEnabled]);

  const playWinFanfare = useCallback(() => {
    if (!soundEnabled) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      [440, 554.37, 659.25, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.1);
        gain.gain.setValueAtTime(0.2, ctx.currentTime + idx * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.1 + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.1);
        osc.stop(ctx.currentTime + idx * 0.1 + 0.4);
      });
    } catch {}
  }, [soundEnabled]);

  // Equal 1-ball entries for each round participant
  useEffect(() => {
    const startIdx = currentRoundId % 3;
    const initialPlayers: PotPlayer[] = [
      { ...BOT_PLAYERS[startIdx], balls: 1 },
      { ...BOT_PLAYERS[(startIdx + 1) % BOT_PLAYERS.length], balls: 1 },
      { ...BOT_PLAYERS[(startIdx + 2) % BOT_PLAYERS.length], balls: 1 },
    ];
    setPlayers(initialPlayers);
    setWinner(null);
    setPhase('BETTING');
    setCurrentWheelRotation(0);
  }, [currentRoundId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, []);

  const totalBallsInPot = players.length;

  const playerShares = useMemo(() => {
    if (players.length === 0) return [];
    const equalFraction = 1 / players.length;
    const equalPct = equalFraction * 100;
    const angleSpan = equalFraction * 360;
    return players.map((p, idx) => ({
      ...p,
      shareFraction: equalFraction,
      sharePct: equalPct,
      startAngle: idx * angleSpan,
      endAngle: (idx + 1) * angleSpan,
    }));
  }, [players]);

  useEffect(() => {
    if (cycleElapsed >= bettingDuration && cycleElapsed < bettingDuration + SPIN_DURATION_MS) {
      if (phase !== 'SPINNING') {
        setPhase('SPINNING');
        if (playerShares.length > 0) {
          const chosenIdx = Math.floor(Math.random() * playerShares.length);
          const chosenPlayer = playerShares[chosenIdx];
          setWinner(chosenPlayer);

          const midSliceAngle = (chosenPlayer.startAngle + chosenPlayer.endAngle) / 2;
          const targetAngle = (270 - midSliceAngle + 360) % 360;
          const totalSpins = 360 * 6;
          spinStartAngleRef.current = currentWheelRotation % 360;
          targetRotationRef.current = totalSpins + targetAngle;
          spinStartTimeRef.current = Date.now();
        }
      }
    } else if (cycleElapsed >= bettingDuration + SPIN_DURATION_MS) {
      if (phase !== 'CELEBRATING') {
        setPhase('CELEBRATING');
        playWinFanfare();

        if (winner && settledRoundRef.current !== currentRoundId) {
          settledRoundRef.current = currentRoundId;
          if (winner.isUser) {
            pushNotification({
              id: `pvp-wheel-win-${currentRoundId}`,
              title: 'Wheel of Fortune Winner!',
              message: `You won bragging rights in Round #${currentRoundId} (${totalBallsInPot} players).`,
              type: 'win',
              href: '/games/wheel',
              userId: user?.id,
            });
            toast({
              title: 'Round Winner!',
              description: `You took Round #${currentRoundId} on the equal 1-ball wheel!`,
            });
          }

          setHistory((prev) => [
            {
              roundId: currentRoundId,
              winnerName: winner.name,
              winnerColor: winner.color,
              playerCount: totalBallsInPot,
              winnerShare: Number((100 / Math.max(1, totalBallsInPot)).toFixed(1)),
              timeAgo: 'Just now',
            },
            ...prev.slice(0, 4),
          ]);
        }
      }
    } else if (phase !== 'BETTING') {
      setPhase('BETTING');
      setWinner(null);
    }
  }, [
    cycleElapsed,
    bettingDuration,
    phase,
    playerShares,
    winner,
    totalBallsInPot,
    currentRoundId,
    currentWheelRotation,
    playWinFanfare,
    toast,
    user?.id,
  ]);

  useEffect(() => {
    if (phase !== 'SPINNING') return;
    const animateSpin = () => {
      const elapsed = Date.now() - spinStartTimeRef.current;
      const progress = Math.min(elapsed / SPIN_DURATION_MS, 1);
      const easeOut = 1 - Math.pow(1 - progress, 4);
      const currentAngle = spinStartAngleRef.current + (targetRotationRef.current - spinStartAngleRef.current) * easeOut;
      setCurrentWheelRotation(currentAngle);

      const pointerAngle = (270 - (currentAngle % 360) + 360) % 360;
      const sliceIndex = playerShares.findIndex((p) => pointerAngle >= p.startAngle && pointerAngle <= p.endAngle);
      if (sliceIndex !== -1 && sliceIndex !== lastTickSliceIndexRef.current) {
        lastTickSliceIndexRef.current = sliceIndex;
        playWheelTick();
      }
      if (progress < 1) {
        animationFrameRef.current = requestAnimationFrame(animateSpin);
      }
    };
    animationFrameRef.current = requestAnimationFrame(animateSpin);
    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [phase, playerShares, playWheelTick]);

  // Draw equal-slice wheel
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const center = size / 2;
    const radius = center - 20;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(center, center);
    ctx.rotate((currentWheelRotation * Math.PI) / 180);

    if (playerShares.length > 0) {
      playerShares.forEach((slice) => {
        const startRad = (slice.startAngle * Math.PI) / 180;
        const endRad = (slice.endAngle * Math.PI) / 180;

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, radius, startRad, endRad);
        ctx.closePath();
        ctx.fillStyle = slice.color;
        ctx.fill();
        ctx.strokeStyle = '#080C0F';
        ctx.lineWidth = 3;
        ctx.stroke();

        const arcDegrees = slice.endAngle - slice.startAngle;
        if (arcDegrees > 18) {
          ctx.save();
          ctx.rotate((startRad + endRad) / 2);
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#000000';
          ctx.font = 'bold 12px sans-serif';
          ctx.fillText(slice.isUser ? 'YOU' : slice.name, radius - 22, 0);
          ctx.fillStyle = 'rgba(0,0,0,0.72)';
          ctx.font = 'bold 10px monospace';
          ctx.fillText(`${slice.sharePct.toFixed(1)}%`, radius - 22, 14);
          ctx.restore();
        }
      });
    }

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#1F2937';
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(center, center, 56, 0, Math.PI * 2);
    ctx.fillStyle = '#080C0F';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#22C55E';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('EQUAL SLICE', center, center - 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`${totalBallsInPot} Players`, center, center + 2);
    ctx.fillStyle = '#4ADE80';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('1 ⚽ each', center, center + 18);
  }, [playerShares, currentWheelRotation, totalBallsInPot]);

  const userPlayer = players.find((p) => p.isUser);
  const equalSharePct = totalBallsInPot > 0 ? (100 / totalBallsInPot).toFixed(1) : '0.0';
  const userSharePct = userPlayer ? equalSharePct : '0.0';

  const handleEnterRound = async () => {
    if (consumingBall) return;
    if (userPlayer) {
      toast({
        title: 'Already Entered',
        description: `You already hold your equal 1-ball slice in Round #${currentRoundId}.`,
      });
      return;
    }
    if (phase !== 'BETTING' || timeRemainingMs < 5000) {
      toast({
        title: 'Entries Locked',
        description: 'This round is spinning—wait for the next 3-minute cycle.',
        variant: 'destructive',
      });
      return;
    }

    if (entryMode === 'practice') {
      setPlayers((prev) => [
        { id: 'user-me', name: 'You (Practice)', color: '#22C55E', balls: 1, isUser: true },
        ...prev,
      ]);
      void recordGamePlay('Wheel of Fortune (Practice)');
      toast({
        title: 'Practice Slice Added',
        description: 'You joined this round in free practice mode (0 balls spent).',
      });
      return;
    }

    if (!authenticated) {
      openAuthModal();
      return;
    }

    const entryKey = `wheel-${currentRoundId}-${Date.now()}`;
    const result = await consumeBall('wheel', entryKey);
    if (!result.ok) {
      if (result.needsAuth) {
        openAuthModal();
        return;
      }
      if (result.depleted) {
        setShowBallGate(true);
        return;
      }
      toast({
        title: 'Could Not Enter Round',
        description: result.error || 'Please try again.',
        variant: 'destructive',
      });
      return;
    }

    setPlayers((prev) => [
      { id: 'user-me', name: 'You', color: '#22C55E', balls: 1, isUser: true },
      ...prev,
    ]);
    void recordGamePlay('Wheel of Fortune (Ranked)');
    toast({
      title: 'Entered Round!',
      description: '1 daily ball used. You hold an equal slice on the wheel.',
    });
  };

  const formatTime = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  return (
    <div className="p-4 lg:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center gap-3">
          <Link
            href="/pvp"
            className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-[#121820] text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft size={16} />
          </Link>
          <div>
            <p className="font-mono text-xs text-slate-400">
              PvP Arena · 3-min cycle · equal 1-ball slice
            </p>
            <h1 className="text-2xl font-extrabold font-display text-white">Wheel of Fortune</h1>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-[#121820] text-slate-300 hover:text-white"
            aria-label="Toggle sound"
          >
            {soundEnabled ? <Volume2 size={16} className="text-[#4ADE80]" /> : <VolumeX size={16} />}
          </button>
          <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0F1713] px-3.5 py-2 font-mono text-xs tabular-nums">
            <span aria-hidden="true">⚽</span>
            <span className="font-bold text-white">{authenticated ? `${dailyBalls}/1` : 'Sign in'}</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300">{countdownLabel}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0E1318] p-6 lg:p-8 shadow-xl">
          <div className="w-full flex items-center justify-between border-b border-white/[0.06] pb-4 mb-4">
            <span className="font-mono text-xs text-slate-400 tabular-nums">Round #{currentRoundId}</span>
            <div className="flex items-center gap-2">
              <Clock size={14} className="text-[#FACC15]" />
              <span
                className={`font-mono text-sm font-bold px-3 py-1 rounded-xl border tabular-nums ${
                  phase === 'SPINNING'
                    ? 'bg-pink-500/15 text-pink-300 border-pink-500/35'
                    : timeRemainingMs < 15000
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                    : 'bg-[#121820] text-white border-white/10'
                }`}
              >
                {phase === 'SPINNING'
                  ? 'SPINNING'
                  : phase === 'CELEBRATING'
                  ? 'WINNER DECIDED'
                  : formatTime(timeRemainingMs)}
              </span>
            </div>
          </div>

          <div className="relative my-4 flex items-center justify-center">
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center pointer-events-none">
              <div className="w-0 h-0 border-l-[14px] border-l-transparent border-r-[14px] border-r-transparent border-t-[22px] border-t-[#EC4899]" />
            </div>
            <canvas ref={canvasRef} width={380} height={380} className="max-w-full" />
          </div>

          {phase === 'CELEBRATING' && winner && (
            <div className="mt-4 w-full rounded-xl border border-[#FACC15]/35 bg-[#17160F] p-4 text-center space-y-1.5">
              <div className="flex items-center justify-center gap-2 text-[#FACC15] font-bold text-xs">
                <Trophy size={15} />
                <span>Round Winner — Bragging Rights</span>
              </div>
              <div className="text-xl font-extrabold text-white">{winner.name}</div>
              <p className="text-xs text-slate-400 font-mono tabular-nums">
                Won with an equal {equalSharePct}% slice · Next 3-min round starting shortly
              </p>
            </div>
          )}

          <div className="mt-4 w-full grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-4 text-center">
            <div className="rounded-xl border border-white/[0.06] bg-[#121820] p-3">
              <span className="text-[11px] text-slate-400 block">Your Entry</span>
              <span className="text-base font-bold font-mono text-white tabular-nums">
                {userPlayer ? '1 ⚽' : '0 ⚽'}
              </span>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-[#121820] p-3">
              <span className="text-[11px] text-slate-400 block">Your Slice</span>
              <span className="text-base font-bold font-mono text-[#4ADE80] tabular-nums">
                {userSharePct}%
              </span>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-[#121820] p-3">
              <span className="text-[11px] text-slate-400 block">Players</span>
              <span className="text-base font-bold font-mono text-white tabular-nums">
                {totalBallsInPot}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E1318] p-5 shadow-xl space-y-4">
            <div className="border-b border-white/[0.06] pb-3 space-y-1">
              <h2 className="text-base font-bold text-white">Join Current Round</h2>
              <p className="text-xs text-slate-400">
                Every contender receives an equal 1-ball slice. No real-money stakes — winners take bragging rights.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setEntryMode('ranked')}
                className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  entryMode === 'ranked'
                    ? 'border-[#22C55E] bg-[#101C15] text-white'
                    : 'border-white/[0.08] bg-[#121820] text-slate-400 hover:text-white'
                }`}
              >
                Ranked (1 ⚽)
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('practice')}
                className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  entryMode === 'practice'
                    ? 'border-white/60 bg-white text-black'
                    : 'border-white/[0.08] bg-[#121820] text-slate-400 hover:text-white'
                }`}
              >
                Practice (Free)
              </button>
            </div>

            <div className="flex items-center justify-between text-xs font-mono text-slate-300 tabular-nums">
              <span>Equal share on entry</span>
              <span className="font-bold text-[#4ADE80]">
                {userPlayer
                  ? `${equalSharePct}% locked`
                  : `${(100 / Math.max(1, totalBallsInPot + 1)).toFixed(1)}%`}
              </span>
            </div>

            <button
              type="button"
              disabled={consumingBall || Boolean(userPlayer) || phase !== 'BETTING' || timeRemainingMs < 5000}
              onClick={() => void handleEnterRound()}
              className={`min-h-[44px] w-full rounded-xl py-3 text-xs font-bold transition-colors flex items-center justify-center gap-2 ${
                consumingBall || Boolean(userPlayer) || phase !== 'BETTING' || timeRemainingMs < 5000
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : entryMode === 'ranked' && authenticated && dailyBalls < 1
                  ? 'border border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : entryMode === 'practice'
                  ? 'bg-white text-black hover:bg-slate-200'
                  : 'bg-[#22C55E] hover:bg-[#16A34A] text-black'
              }`}
            >
              {entryMode === 'practice' ? <Play size={14} className="fill-current" /> : <Zap size={14} />}
              <span>
                {userPlayer
                  ? 'Slice Locked In'
                  : consumingBall
                  ? 'Entering...'
                  : phase !== 'BETTING'
                  ? 'Entries Locked (Spinning)'
                  : entryMode === 'practice'
                  ? 'Join Practice Round (Free)'
                  : !authenticated
                  ? 'Sign in to Enter (1 ⚽)'
                  : dailyBalls >= 1
                  ? 'Enter (1 ⚽)'
                  : 'Need ⚽'}
              </span>
            </button>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0E1318] p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Users size={15} className="text-[#4ADE80]" />
                <span>Round #{currentRoundId} ({players.length})</span>
              </h3>
              <span className="font-mono text-[11px] text-slate-400">Equal Odds</span>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {playerShares.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between rounded-xl border p-2.5 ${
                    p.isUser
                      ? 'border-[#22C55E]/40 bg-[#121B16]'
                      : 'border-white/[0.06] bg-[#121820]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="grid h-8 w-8 place-items-center rounded-lg font-mono text-xs font-bold text-black shrink-0"
                      style={{ background: p.color }}
                    >
                      {p.name.charAt(0)}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-white">{p.name}</p>
                      <p className="font-mono text-[11px] text-slate-400">1 ⚽ entry</p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold text-white tabular-nums">
                    {p.sharePct.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0E1318] p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-white/[0.06] pb-2.5">
              <Trophy size={15} className="text-[#FACC15]" />
              <span>Recent Round Winners</span>
            </h3>
            <div className="space-y-2">
              {history.map((h) => (
                <div key={h.roundId} className="flex items-center justify-between text-xs py-1.5 border-b border-white/[0.04] last:border-b-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-200">{h.winnerName}</span>
                    <span className="font-mono text-[11px] text-slate-500">#{h.roundId}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400 tabular-nums">
                    <span>{h.playerCount} players</span>
                    <span>·</span>
                    <span className="text-[#4ADE80]">{h.winnerShare}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <BallGateModal
        isOpen={showBallGate}
        onClose={() => setShowBallGate(false)}
        gameTitle="Wheel of Fortune"
        onPractice={() => {
          setEntryMode('practice');
          setPlayers((prev) =>
            prev.some((p) => p.isUser)
              ? prev
              : [{ id: 'user-me', name: 'You (Practice)', color: '#22C55E', balls: 1, isUser: true }, ...prev],
          );
        }}
      />
    </div>
  );
}
