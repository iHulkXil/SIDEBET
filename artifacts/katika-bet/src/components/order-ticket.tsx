import { Link } from 'wouter';
import { Loader2, Star, Wallet, X } from 'lucide-react';
import type { Market } from '@/lib/markets-api';
import { calcOdds } from '@/lib/markets-api';
import { SOL_USD_RATE } from '@/lib/balance';
import { QUICK_STAKE_CHIPS } from '@/components/markets-helpers';
import { isTelegramWebApp } from '@/lib/telegram';

export function OrderTicket({
  pendingBet,
  betAmountInput,
  setBetAmountInput,
  parsedBetAmount,
  balance,
  placing,
  onCancel,
  onConfirm,
}: {
  pendingBet: { market: Market; side: 'YES' | 'NO' };
  betAmountInput: string;
  setBetAmountInput: (v: string) => void;
  parsedBetAmount: number;
  balance: number;
  placing: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const oddsObj = calcOdds(pendingBet.market.yesShares, pendingBet.market.noShares);
  const activeOdds = pendingBet.side === 'YES' ? parseFloat(oddsObj.yes) : parseFloat(oddsObj.no);
  const stakeUsd = parsedBetAmount * SOL_USD_RATE;
  const payoutSol = parsedBetAmount * activeOdds;
  const payoutUsd = payoutSol * SOL_USD_RATE;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-3">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0D1217] p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-mono text-[#4ade80] uppercase">Order ticket · {pendingBet.side}</p>
            <h3 className="text-sm font-bold text-white leading-snug">{pendingBet.market.title}</h3>
          </div>
          <button type="button" onClick={onCancel} className="text-slate-400">
            <X size={18} />
          </button>
        </div>
        <div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
            <span>Stake Amount (SOL)</span>
            <span>
              Balance: <strong className="text-white">${balance.toFixed(2)}</strong>
            </span>
          </div>
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={betAmountInput}
            onChange={(e) => setBetAmountInput(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#080C0F] px-3 py-2.5 text-sm text-white"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK_STAKE_CHIPS.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setBetAmountInput(String(v))}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                  Math.abs(parsedBetAmount - v) < 0.0001
                    ? 'border-[#4ade80] bg-[#22c55e]/20 text-[#4ade80]'
                    : 'border-white/10 bg-[#121820] text-slate-300'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-1 text-xs font-mono text-slate-400">
            <div className="flex justify-between">
              <span>Cost</span>
              <span className="text-slate-200">
                {parsedBetAmount.toFixed(2)} SOL · ≈ ${stakeUsd.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Payout ({activeOdds.toFixed(2)}×)</span>
              <span className="text-[#4ade80] font-bold">
                {payoutSol.toFixed(2)} SOL · ≈ ${payoutUsd.toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        {stakeUsd > balance + 0.001 && (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 space-y-2">
            <p className="text-[11px] text-amber-100">
              Insufficient balance. Need ≈${stakeUsd.toFixed(2)} · you have ${balance.toFixed(2)}.
            </p>
            <div className="flex flex-wrap gap-2">
              {isTelegramWebApp() && (
                <Link
                  href="/wallet"
                  onClick={onCancel}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-semibold text-amber-200"
                >
                  <Star size={12} className="fill-amber-400 text-amber-400" />
                  Top up with Stars
                </Link>
              )}
              <Link
                href="/wallet"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-slate-200"
              >
                <Wallet size={12} />
                Deposit SOL
              </Link>
            </div>
          </div>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={placing}
            className="flex-1 rounded-xl border border-white/10 py-2.5 text-xs font-semibold text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={placing || parsedBetAmount <= 0 || stakeUsd > balance + 0.001}
            className="flex-1 rounded-xl bg-[#22c55e] hover:bg-[#16a34a] py-2.5 text-xs font-bold text-black disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {placing ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Placing...
              </>
            ) : (
              `Stake ${parsedBetAmount > 0 ? parsedBetAmount : 0} SOL`
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
