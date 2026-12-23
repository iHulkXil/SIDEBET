import { useEffect } from 'react';
import {
  CheckCircle2,
  ChevronUp,
  Clock,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { usePrivy } from '@privy-io/react-auth';
import { useSportsbook, type SportsTicket } from '@/lib/sportsbook';
import { useUserWalletBalance } from '@/lib/balance';
import { useDepositSheet } from '@/lib/deposit-sheet';
import { useSidebetAuth } from '@/lib/auth';

const QUICK_STAKES = [1, 2, 5, 10, 25];

function TicketCard({ ticket }: { ticket: SportsTicket }) {
  const isWon = ticket.status === 'won';
  const isLost = ticket.status === 'lost';
  const isVoid = ticket.status === 'void';

  return (
    <div
      className={`rounded-2xl border p-3 space-y-2.5 transition-colors ${
        isWon
          ? 'border-[#22c55e]/50 bg-[#0F1B14]'
          : isLost
          ? 'border-white/[0.06] bg-[#0B1014]'
          : 'border-white/[0.08] bg-[#10161C]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex items-center gap-2 text-slate-300">
          <span className="font-bold uppercase tracking-wide text-white">
            {ticket.mode === 'multi' ? `Multi (${ticket.legs.length})` : 'Single'}
          </span>
          <span className="text-slate-600">·</span>
          <span className="tabular-nums text-[#4ade80] font-semibold">
            {ticket.totalOdds.toFixed(2)}×
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap shrink-0 ${
            isWon
              ? 'bg-[#22c55e] text-black'
              : isLost
              ? 'bg-rose-500/15 text-rose-300'
              : isVoid
              ? 'bg-amber-500/15 text-amber-300'
              : 'bg-[#18222B] text-[#4ade80]'
          }`}
        >
          {isWon ? (
            <>
              <CheckCircle2 size={10} /> Won
            </>
          ) : isLost ? (
            <>
              <XCircle size={10} /> Lost
            </>
          ) : isVoid ? (
            'Void · Refund'
          ) : (
            <>
              <Clock size={10} /> Open
            </>
          )}
        </span>
      </div>

      <div className="space-y-1.5">
        {ticket.legs.map((leg) => (
          <div
            key={leg.legId}
            className="flex items-start justify-between gap-2 rounded-xl bg-[#070B0E]/70 px-2.5 py-2 text-xs"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold text-white">
                {leg.selectionName}{' '}
                <span className="font-mono text-[#4ade80]">({leg.selectionLabel})</span>
              </div>
              <div className="truncate text-[11px] text-slate-400">
                {leg.homeTeam} vs {leg.awayTeam}
              </div>
              {leg.scoreSnapshot && (
                <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                  Score {leg.scoreSnapshot.home} - {leg.scoreSnapshot.away}
                  {leg.eventStatusDetail ? ` · ${leg.eventStatusDetail}` : ''}
                </div>
              )}
            </div>
            <div className="text-right font-mono shrink-0">
              <div className="text-[11px] font-bold text-slate-200 tabular-nums">
                {leg.odds.toFixed(2)}
              </div>
              <div
                className={`text-[10px] uppercase ${
                  leg.status === 'won'
                    ? 'text-[#4ade80]'
                    : leg.status === 'lost'
                    ? 'text-rose-400'
                    : leg.status === 'void'
                    ? 'text-amber-300'
                    : 'text-slate-500'
                }`}
              >
                {leg.status}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 text-[11px] font-mono tabular-nums">
        <span className="text-slate-400">
          Stake <strong className="text-white">${ticket.stakeUsd.toFixed(2)}</strong>
        </span>
        <span className={isWon ? 'font-bold text-[#4ade80]' : 'text-slate-300'}>
          {isWon
            ? `Paid +$${ticket.payoutUsd.toFixed(2)}`
            : isVoid
            ? `Refunded $${ticket.payoutUsd.toFixed(2)}`
            : isLost
            ? 'Settled $0.00'
            : `Est. $${ticket.potentialPayoutUsd.toFixed(2)}`}
        </span>
      </div>
    </div>
  );
}

function BetslipBody({ onClose }: { onClose?: () => void }) {
  const { authenticated } = usePrivy();
  const { openAuthModal } = useSidebetAuth();
  const { balance } = useUserWalletBalance();
  const { openDepositSheet } = useDepositSheet();
  const {
    mode,
    setMode,
    selections,
    singleStakes,
    setSingleStake,
    applyStakeToAllSingles,
    multiStake,
    setMultiStake,
    removeLeg,
    clearSlip,
    totalOdds,
    totalStakeUsd,
    potentialPayoutUsd,
    placing,
    placeBets,
    tickets,
    ticketsLoading,
    refreshTickets,
    activeSlipTab,
    setActiveSlipTab,
  } = useSportsbook();

  const shortfall = authenticated ? Math.max(0, Number((totalStakeUsd - balance).toFixed(2))) : 0;
  const openTicketsCount = tickets.filter((t) => t.status === 'open').length;

  return (
    <div className="flex flex-col rounded-3xl border border-white/[0.08] bg-[#0D1217] shadow-2xl overflow-hidden">
      {/* Betslip Top Header */}
      <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#10161C] px-4 py-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveSlipTab('slip')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeSlipTab === 'slip'
                ? 'bg-[#22c55e] text-black'
                : 'text-slate-300 hover:bg-[#18222B]'
            }`}
          >
            Betslip ({selections.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSlipTab('tickets');
              if (authenticated) void refreshTickets(false);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeSlipTab === 'tickets'
                ? 'bg-[#22c55e] text-black'
                : 'text-slate-300 hover:bg-[#18222B]'
            }`}
          >
            My Tickets {openTicketsCount > 0 ? `(${openTicketsCount})` : ''}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {activeSlipTab === 'slip' && selections.length > 0 && (
            <button
              type="button"
              onClick={clearSlip}
              title="Clear betslip"
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-rose-400 transition-colors"
            >
              <Trash2 size={14} />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close betslip"
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white transition-colors lg:hidden"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {activeSlipTab === 'tickets' ? (
        <div className="max-h-[70vh] lg:max-h-[580px] overflow-y-auto p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-[#4ade80] font-medium">
              <ShieldCheck size={13} /> Auto-settles from official live scores
            </span>
            {authenticated && (
              <button
                type="button"
                onClick={() => void refreshTickets(true)}
                disabled={ticketsLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#121820] px-2.5 py-1 text-[11px] font-semibold text-white hover:border-[#22c55e]/50 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw size={11} className={ticketsLoading ? 'animate-spin' : ''} />
                Check Results
              </button>
            )}
          </div>

          {!authenticated ? (
            <div className="rounded-2xl border border-white/[0.06] bg-[#080C0F] p-5 text-center space-y-3">
              <p className="text-xs text-slate-400">
                Sign in to track live sportsbook tickets and instant auto-settlement payouts.
              </p>
              <button
                type="button"
                onClick={openAuthModal}
                className="w-full rounded-xl bg-[#22c55e] hover:bg-[#16a34a] py-2.5 text-xs font-extrabold text-black transition-colors"
              >
                Sign In to View Tickets
              </button>
            </div>
          ) : tickets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-[#080C0F]/60 p-6 text-center space-y-1.5">
              <Receipt size={20} className="mx-auto text-slate-500" />
              <p className="text-xs font-semibold text-slate-300">No sportsbook tickets yet</p>
              <p className="text-[11px] text-slate-500">
                Tap odds on any match to build a Single or Multi Accumulator slip.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {tickets.map((t) => (
                <TicketCard key={t.id} ticket={t} />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col">
          {/* SportyBet-style Single | Multi Mode Switcher */}
          <div className="grid grid-cols-2 border-b border-white/[0.06] bg-[#0B1014] p-1.5 gap-1">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={`rounded-xl py-2 text-xs font-bold transition-all whitespace-nowrap ${
                mode === 'single'
                  ? 'bg-[#16202A] text-[#4ade80] border border-[#22c55e]/35'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Single
            </button>
            <button
              type="button"
              onClick={() => setMode('multi')}
              className={`rounded-xl py-2 text-xs font-bold transition-all whitespace-nowrap ${
                mode === 'multi'
                  ? 'bg-[#16202A] text-[#4ade80] border border-[#22c55e]/35'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Multi Accumulator
            </button>
          </div>

          {selections.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <div className="mx-auto grid h-10 w-10 place-items-center rounded-2xl bg-[#121820] border border-white/[0.08] text-[#4ade80]">
                <Receipt size={18} />
              </div>
              <p className="text-xs font-bold text-white">Your betslip is empty</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Click any decimal odds button on Football, EA FC 27, NBA, NBA 2K, MLB, NHL, Tennis, UFC, or NFL fixtures to add selections.
              </p>
            </div>
          ) : (
            <>
              {/* Selections List */}
              <div className="max-h-[38vh] lg:max-h-[340px] overflow-y-auto divide-y divide-white/[0.06] px-3.5">
                {selections.map((leg) => (
                  <div key={leg.legId} className="py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-white">
                            {leg.selectionName}
                          </span>
                          <span className="rounded bg-[#22c55e]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#4ade80] shrink-0">
                            {leg.selectionLabel}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-slate-400">
                          {leg.marketLabel} · {leg.homeTeam} vs {leg.awayTeam}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-xs font-extrabold text-[#4ade80] tabular-nums">
                          {leg.odds.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeLeg(leg.legId)}
                          aria-label="Remove selection"
                          className="grid h-6 w-6 place-items-center rounded-md text-slate-500 hover:bg-white/[0.06] hover:text-white transition-colors"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>

                    {mode === 'single' && (
                      <div className="flex items-center justify-between gap-2">
                        <div className="relative w-28">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400">
                            $
                          </span>
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            inputMode="decimal"
                            value={singleStakes[leg.legId] ?? ''}
                            onChange={(e) => setSingleStake(leg.legId, e.target.value)}
                            placeholder="5.00"
                            className="w-full rounded-xl border border-white/10 bg-[#080C0F] py-1.5 pl-6 pr-2 font-mono text-xs font-bold text-white tabular-nums focus:border-[#22c55e] focus:outline-none"
                          />
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          Win{' '}
                          <strong className="text-[#4ade80]">
                            $
                            {(
                              (Number(singleStakes[leg.legId] ?? 0) || 0) * leg.odds
                            ).toFixed(2)}
                          </strong>
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Stake Controls & Summary */}
              <div className="border-t border-white/[0.08] bg-[#10161C] p-3.5 space-y-3">
                {mode === 'single' && selections.length > 1 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      Set All Singles
                    </span>
                    <div className="flex items-center gap-1">
                      {QUICK_STAKES.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => applyStakeToAllSingles(String(amt))}
                          className="rounded-lg border border-white/10 bg-[#080C0F] px-2 py-1 font-mono text-[10px] font-bold text-slate-300 hover:border-[#22c55e]/50 hover:text-white transition-colors"
                        >
                          ${amt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {mode === 'multi' && (
                  <div className="space-y-2">
                    {selections.length < 2 && (
                      <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                        Add at least 1 more fixture to activate Multi Accumulator odds.
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-300">Accumulator Stake</span>
                      <div className="relative w-32">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400">
                          $
                        </span>
                        <input
                          type="number"
                          min="0.5"
                          step="0.5"
                          inputMode="decimal"
                          value={multiStake}
                          onChange={(e) => setMultiStake(e.target.value)}
                          placeholder="5.00"
                          className="w-full rounded-xl border border-white/15 bg-[#080C0F] py-2 pl-7 pr-3 font-mono text-xs font-bold text-white tabular-nums focus:border-[#22c55e] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {QUICK_STAKES.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setMultiStake(String(amt))}
                          className={`rounded-lg border py-1.5 font-mono text-[11px] font-bold transition-colors ${
                            multiStake === String(amt)
                              ? 'border-[#22c55e] bg-[#22c55e]/15 text-[#4ade80]'
                              : 'border-white/10 bg-[#080C0F] text-slate-300 hover:border-white/20'
                          }`}
                        >
                          ${amt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Totals */}
                <div className="space-y-1 rounded-2xl bg-[#080C0F] border border-white/[0.06] p-3 text-xs font-mono tabular-nums">
                  {mode === 'multi' && (
                    <div className="flex items-center justify-between text-slate-400">
                      <span>Combined Odds ({selections.length} legs)</span>
                      <span className="font-bold text-[#4ade80]">{totalOdds.toFixed(2)}×</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Total Stake</span>
                    <span className="font-bold text-white">${totalStakeUsd.toFixed(2)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-white/[0.06]">
                    <span className="font-sans font-semibold text-slate-200">Potential Payout</span>
                    <span className="text-sm font-extrabold text-[#4ade80]">
                      ${potentialPayoutUsd.toFixed(2)}
                    </span>
                  </div>
                </div>

                {/* Action Button */}
                {!authenticated ? (
                  <button
                    type="button"
                    onClick={openAuthModal}
                    className="w-full min-h-[44px] rounded-xl bg-[#22c55e] hover:bg-[#16a34a] py-3 text-xs font-extrabold text-black transition-all active:scale-[0.99]"
                  >
                    Sign In to Place Bet
                  </button>
                ) : shortfall > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      openDepositSheet({
                        initialTab: 'deposit',
                        suggestedUsd: Math.max(5, Math.ceil(shortfall)),
                        reason: `Add at least $${shortfall.toFixed(2)} to place this $${totalStakeUsd.toFixed(2)} betslip.`,
                      })
                    }
                    className="w-full min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-[#22c55e] hover:bg-[#16a34a] py-3 text-xs font-extrabold text-black transition-all"
                  >
                    <Plus size={14} />
                    <span>Top Up +${shortfall.toFixed(2)} to Place Bet</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={placing || totalStakeUsd < 0.5 || (mode === 'multi' && selections.length < 2)}
                    onClick={() => void placeBets()}
                    className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#22c55e] hover:bg-[#16a34a] disabled:opacity-50 disabled:cursor-not-allowed py-3 text-xs font-extrabold text-black shadow-lg shadow-[#22c55e]/20 transition-all active:scale-[0.99]"
                  >
                    {placing ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Verifying Odds &amp; Placing...</span>
                      </>
                    ) : (
                      <span>
                        Place {mode === 'multi' ? 'Accumulator' : `${selections.length} Single${selections.length > 1 ? 's' : ''}`} · ${totalStakeUsd.toFixed(2)}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function SportsbookBetslip() {
  const {
    selections,
    mode,
    totalOdds,
    potentialPayoutUsd,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    tickets,
  } = useSportsbook();

  // Close mobile drawer when switching away or pressing Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setMobileDrawerOpen]);

  const openCount = tickets.filter((t) => t.status === 'open').length;

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:block w-[340px] xl:w-[360px] shrink-0">
        <div className="sticky top-20">
          <BetslipBody />
        </div>
      </aside>

      {/* Mobile Compact Floating Betslip Pill (above bottom nav, zero overlap) */}
      {(selections.length > 0 || openCount > 0) && !mobileDrawerOpen && (
        <div className="fixed bottom-[82px] left-4 right-4 z-30 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="w-full flex items-center justify-between gap-3 rounded-2xl border border-[#22c55e]/45 bg-[#0D1217]/95 px-4 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.65)] backdrop-blur-xl"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="grid h-7 w-7 place-items-center rounded-xl bg-[#22c55e] font-mono text-xs font-extrabold text-black shrink-0 tabular-nums">
                {selections.length > 0 ? selections.length : openCount}
              </span>
              <div className="text-left min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {selections.length > 0
                    ? mode === 'multi'
                      ? `Multi Slip · ${totalOdds.toFixed(2)}×`
                      : `${selections.length} Single Pick${selections.length > 1 ? 's' : ''}`
                    : `${openCount} Active Ticket${openCount > 1 ? 's' : ''}`}
                </div>
                <div className="text-[10px] font-mono text-[#4ade80] tabular-nums">
                  {selections.length > 0
                    ? `Est. Payout $${potentialPayoutUsd.toFixed(2)}`
                    : 'Tap to inspect live auto-settlement'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-[#22c55e] px-3 py-1.5 text-[11px] font-extrabold text-black whitespace-nowrap shrink-0">
              <span>{selections.length > 0 ? 'Bet Slip' : 'Tickets'}</span>
              <ChevronUp size={13} />
            </div>
          </button>
        </div>
      )}

      {/* Mobile Slide-Up Betslip Modal */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/75 backdrop-blur-sm lg:hidden">
          <div
            className="absolute inset-0"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative z-10 w-full max-h-[88vh] p-3 pb-4">
            <BetslipBody onClose={() => setMobileDrawerOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}
