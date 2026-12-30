import { Link } from 'wouter';
import { Clock } from 'lucide-react';
import { useBallEconomy } from '@/hooks/use-ball-economy';
import { useSidebetAuth } from '@/lib/auth';

interface BallStatusHudProps {
  compact?: boolean;
}

export function BallStatusHud({ compact = false }: BallStatusHudProps) {
  const { authenticated, balls, maxDaily, countdownLabel, canClaim, claiming, claimBall } = useBallEconomy();
  const { openAuthModal } = useSidebetAuth();

  if (!authenticated) {
    if (compact) {
      return (
        <button
          type="button"
          onClick={openAuthModal}
          className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0D1217] px-3 py-1.5 text-xs text-slate-300 hover:border-[#22C55E]/40 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <span aria-hidden="true">⚽</span>
          <span className="font-semibold">1 daily ball</span>
          <span className="text-slate-500">·</span>
          <span className="text-[#4ADE80]">Sign in</span>
        </button>
      );
    }

    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0D1217] px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5 text-slate-300">
          <span className="text-lg" aria-hidden="true">⚽</span>
          <div>
            <p className="font-semibold text-white">1 free daily ball for ranked PvP</p>
            <p className="font-mono text-[11px] text-slate-400 tabular-nums">
              00:00–23:59:59 UTC · resets in {countdownLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openAuthModal}
          className="min-h-[40px] rounded-xl bg-[#22C55E] px-4 py-2 text-xs font-bold text-black hover:bg-[#16A34A] transition-colors whitespace-nowrap shrink-0"
        >
          Sign in to claim
        </button>
      </div>
    );
  }

  const hasBall = balls >= 1;

  if (compact) {
    return (
      <Link
        href="/pvp"
        title={`Daily PvP Ball (${balls}/${maxDaily}) · Bursts at 23:59:59 UTC`}
        className={`hidden sm:inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
          hasBall
            ? 'border-[#22C55E]/30 bg-[#0F1713] text-white hover:border-[#22C55E]/60'
            : 'border-amber-400/25 bg-[#17130A] text-amber-200 hover:border-amber-400/50'
        }`}
      >
        <span aria-hidden="true">⚽</span>
        <span className="font-mono font-bold tabular-nums">{balls}</span>
        <span className="text-slate-500">·</span>
        <span className="font-mono text-[11px] text-slate-300 tabular-nums">{countdownLabel}</span>
      </Link>
    );
  }

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
        hasBall
          ? 'border-[#22C55E]/25 bg-[#0C1510]'
          : 'border-amber-400/25 bg-[#15110A]'
      }`}
    >
      <div className="flex items-center gap-3">
        <span className="text-xl" aria-hidden="true">⚽</span>
        <div className="space-y-0.5">
          <p className="font-semibold text-white">
            <span className="font-mono tabular-nums">{balls}/{maxDaily}</span>{' '}
            {hasBall ? 'Daily ball ready' : 'Daily ball used'}
          </p>
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
            <Clock size={11} className={hasBall ? 'text-[#4ADE80]' : 'text-amber-300'} />
            <span>
              {hasBall ? `Bursts in ${countdownLabel} UTC` : `Next ball in ${countdownLabel} UTC`}
            </span>
          </p>
        </div>
      </div>

      {canClaim ? (
        <button
          type="button"
          disabled={claiming}
          onClick={() => void claimBall()}
          className="min-h-[40px] rounded-xl bg-[#22C55E] px-4 py-2 text-xs font-bold text-black hover:bg-[#16A34A] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          {claiming ? 'Claiming...' : 'Claim 1 Ball'}
        </button>
      ) : (
        <span className={`font-mono text-[11px] font-semibold whitespace-nowrap shrink-0 ${hasBall ? 'text-[#4ADE80]' : 'text-amber-300'}`}>
          {hasBall ? 'Free-to-play ranked ready' : 'Practice remains free'}
        </span>
      )}
    </div>
  );
}
