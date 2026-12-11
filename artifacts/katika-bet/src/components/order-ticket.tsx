import { Gift, Loader2, Star, Wallet, X } from 'lucide-react';
import type { Market } from '@/lib/markets-api';
import { calcOdds } from '@/lib/markets-api';
import { SOL_USD_RATE, useUserWalletBalance } from '@/lib/balance';
import { QUICK_STAKE_CHIPS, QUICK_USD_CHIPS } from '@/components/markets-helpers';
import { isTelegramWebApp } from '@/lib/telegram';
import { useDepositSheet } from '@/lib/deposit-sheet';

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
  const { openDepositSheet } = useDepositSheet();
  const { bonusEligible } = useUserWalletBalance();

  const oddsObj = calcOdds(pendingBet.market.yesShares, pendingBet.market.noShares);
  const activeOdds = pendingBet.side === 'YES' ? parseFloat(oddsObj.yes) : parseFloat(oddsObj.no);
  const stakeUsd = parsedBetAmount * SOL_USD_RATE;
  const payoutSol = parsedBetAmount * activeOdds;
  const payoutUsd = payoutSol * SOL_USD_RATE;
  const shortfallUsd = Math.max(1, Number((stakeUsd - balance).toFixed(2)));
  const inTelegram = isTelegramWebApp();

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-3">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0D1217] p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-mono text-[#4ade80] uppercase">Order ticket · {pendingBet.side}</p>
            <h3 className="text-sm font-bold text-white leading-snug">{pendingBet.market.title}</h3>
          </div>
          <button type="button" onClick={onCancel} className="text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
            <span>Stake Amount (SOL)</span>
            <span className="font-mono tabular-nums">
              Bal: <strong className="text-white">${balance.toFixed(2)}</strong>
            </span>
          </div>

          <input
            type="number"
            min="0.005"
            step="0.01"
            value={betAmountInput}
            onChange={(e) => setBetAmountInput(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#080C0F] px-3 py-2.5 font-mono text-sm text-white focus:border-[#22c55e] focus:outline-none tabular-nums"
          />

          {/* Quick USD Chips */}
          <div className="mt-2.5 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono text-slate-500 mr-0.5">USD:</span>
              {QUICK_USD_CHIPS.map((usd) => {
                const solEq = Number((usd / SOL_USD_RATE).toFixed(4));
                const active = Math.abs(stakeUsd - usd) < 0.15;
                return (
                  <button
                    key={usd}
                    type="button"
                    onClick={() => setBetAmountInput(String(solEq))}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono font-semibold tabular-nums transition-colors ${
                      active
                        ? 'border-[#4ade80] bg-[#22c55e]/20 text-[#4ade80]'
                        : 'border-white/10 bg-[#121820] text-slate-300 hover:text-white'
                    }`}
                  >
                    ${usd}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono text-slate-500 mr-0.5">SOL:</span>
              {QUICK_STAKE_CHIPS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setBetAmountInput(String(v))}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono font-semibold tabular-nums transition-colors ${
                    Math.abs(parsedBetAmount - v) < 0.0001
                      ? 'border-[#4ade80] bg-[#22c55e]/20 text-[#4ade80]'
                      : 'border-white/10 bg-[#121820] text-slate-300 hover:text-white'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 space-y-1 text-xs font-mono text-slate-400 tabular-nums">
            <div className="flex justify-between">
              <span>Cost</span>
              <span className="text-slate-200">
                {parsedBetAmount.toFixed(3)} SOL · ≈ ${stakeUsd.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Payout ({activeOdds.toFixed(2)}×)</span>
              <span className="text-[#4ade80] font-bold">
                {payoutSol.toFixed(3)} SOL · ≈ ${payoutUsd.toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        {stakeUsd > balance + 0.001 && (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-amber-100">
                Need <strong className="font-mono text-white">≈${stakeUsd.toFixed(2)}</strong> · available{' '}
                <strong className="font-mono text-white">${balance.toFixed(2)}</strong>
              </p>
              {bonusEligible && (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-[#4ade80] shrink-0">
                  <Gift size={11} /> +50% bonus
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {inTelegram && (
                <button
                  type="button"
                  onClick={() =>
                    openDepositSheet({
                      initialTab: 'deposit',
                      preferredMethod: 'stars',
                      suggestedUsd: shortfallUsd,
                      reason: `Top up to stake $${stakeUsd.toFixed(2)} on ${pendingBet.side}`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/20 hover:bg-amber-500/30 px-3 py-2 text-[11px] font-bold text-amber-200 whitespace-nowrap shrink-0"
                >
                  <Star size={12} className="fill-amber-400 text-amber-400" />
                  <span>1-Tap Stars (+${shortfallUsd.toFixed(2)})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  openDepositSheet({
                    initialTab: 'deposit',
                    preferredMethod: inTelegram ? 'stars' : 'card',
                    suggestedUsd: shortfallUsd,
                    reason: `Top up to stake $${stakeUsd.toFixed(2)} on ${pendingBet.side}`,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#22c55e] hover:bg-[#16a34a] px-3.5 py-2 text-[11px] font-extrabold text-black whitespace-nowrap shrink-0"
              >
                <Wallet size={12} />
                <span>Instant Deposit (+${shortfallUsd.toFixed(2)})</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={placing}
            className="flex-1 rounded-xl border border-white/10 py-2.5 text-xs font-semibold text-slate-300 hover:text-white"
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
                <span>Placing...</span>
              </>
            ) : (
              <span>
                Stake ${stakeUsd.toFixed(2)} ({parsedBetAmount > 0 ? parsedBetAmount : 0} SOL)
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
