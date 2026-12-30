import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Loader2,
  X,
} from 'lucide-react';
import {
  fantasyApi,
  formatKickoffShort,
  formatM,
  type ManagerSquadRecord,
  type MarketOrder,
  type PlayerDetailResponse,
  type PlayerPublicView,
} from '@/lib/fantasy-api';
import { ClubJersey, DemandSupplyBar, FdrText, PriceSparkline } from './fantasy-shared';

interface PlayerDrawerProps {
  player: PlayerPublicView;
  squad: ManagerSquadRecord | null;
  authenticated: boolean;
  onClose: () => void;
  onRequireAuth: () => void;
  onBuyMarket: (playerId: string) => Promise<void>;
  onSellMarket: (playerId: string) => Promise<void>;
  onPostOrder: (playerId: string, side: 'bid' | 'ask', price: number) => Promise<void>;
  onFillOrder: (orderId: string) => Promise<void>;
  onCancelOrder: (orderId: string) => Promise<void>;
}

export function PlayerDrawer({
  player,
  squad,
  authenticated,
  onClose,
  onRequireAuth,
  onBuyMarket,
  onSellMarket,
  onPostOrder,
  onFillOrder,
  onCancelOrder,
}: PlayerDrawerProps) {
  const [tradeTab, setTradeTab] = useState<'instant' | 'orders'>('instant');
  const [detail, setDetail] = useState<PlayerDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [orderSide, setOrderSide] = useState<'bid' | 'ask'>('bid');
  const [orderPrice, setOrderPrice] = useState<string>(player.currentPrice.toFixed(1));

  const isOwned = Boolean(squad?.squadIds.includes(player.id));

  const refreshDetail = async () => {
    setLoading(true);
    try {
      const res = await fantasyApi.getPlayerDetail(player.id);
      setDetail(res);
    } catch {
      // Keep prop snapshot visible
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setOrderSide(isOwned ? 'ask' : 'bid');
    setOrderPrice(player.currentPrice.toFixed(1));
    void refreshDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.id, player.currentPrice, isOwned]);

  const live = detail?.player ?? player;
  const isUp = live.changePct >= 0;

  const handleAction = async (fn: () => Promise<void>) => {
    if (!authenticated) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    try {
      await fn();
      await refreshDetail();
    } finally {
      setSubmitting(false);
    }
  };

  const renderOrderRow = (ord: MarketOrder) => {
    const isMine = squad && ord.userId === squad.userId;
    return (
      <div
        key={ord.id}
        className="flex items-center justify-between gap-3 border-b border-white/[0.06] py-2 text-xs last:border-b-0"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={ord.side === 'bid' ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'}>
              {ord.side === 'bid' ? 'BID' : 'ASK'}
            </span>
            <span className="truncate text-slate-300">{ord.clubName}</span>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-white">
            {formatM(ord.price)}
          </span>
        </div>

        {isMine ? (
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleAction(() => onCancelOrder(ord.id))}
            className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 disabled:opacity-50"
          >
            Cancel
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting || (ord.side === 'bid' && !isOwned)}
            onClick={() => handleAction(() => onFillOrder(ord.id))}
            className="rounded-lg bg-[#22C55E] px-2.5 py-1 text-[11px] font-bold text-black hover:bg-[#16A34A] disabled:opacity-40 whitespace-nowrap"
          >
            {ord.side === 'ask' ? 'Buy Now' : 'Sell to Bid'}
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-black/70 backdrop-blur-sm sm:items-stretch"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full flex-col overflow-y-auto border-l border-white/10 bg-[#0B1015] p-5 shadow-2xl sm:max-h-none sm:max-w-md sm:p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <ClubJersey
              primary={live.primaryColor}
              secondary={live.secondaryColor}
              accent={live.accentColor}
              isGoalkeeper={live.position === 'GK'}
              size={48}
            />
            <div>
              <h2 className="text-lg font-bold text-white leading-tight">{live.name}</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {live.leagueName} · {live.clubName} · {live.position}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player drawer"
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        {/* Price Hero */}
        <div className="mt-5 flex items-end justify-between border-b border-white/[0.08] pb-4">
          <div>
            <span className="text-xs text-slate-400">Market Price</span>
            <div className="mt-0.5 flex items-baseline gap-2.5 font-mono tabular-nums">
              <span className="text-2xl font-bold text-white">{formatM(live.currentPrice)}</span>
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
                  isUp ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {isUp ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                {isUp ? '+' : ''}
                {live.changePct.toFixed(1)}%
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-400">
              Base {formatM(live.basePrice)} · Owned {live.ownershipPct}%
            </p>
          </div>
          <div className="text-right">
            <span className="text-xs text-slate-400 block">Total Points</span>
            <span className="font-mono text-xl font-bold tabular-nums text-white">{live.totalPoints}</span>
            <span className="block font-mono text-[11px] tabular-nums text-slate-400">
              Form {live.form.toFixed(1)}
            </span>
          </div>
        </div>

        {/* Price History Sparkline & Demand/Supply Bar */}
        <div className="mt-4 space-y-3 border-b border-white/[0.08] pb-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">Supply & Demand Price Curve</span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {live.priceHistory.length} ticks
            </span>
          </div>
          <div className="rounded-xl bg-[#10171E] p-3">
            <PriceSparkline points={live.priceHistory} width={340} height={68} showArea />
          </div>
          <DemandSupplyBar buyVolume={live.buyVolume} sellVolume={live.sellVolume} />
        </div>

        {/* Upcoming Fixture */}
        {live.nextFixture && (
          <div className="mt-4 flex items-center justify-between border-b border-white/[0.08] pb-4 text-xs">
            <div>
              <span className="text-slate-400 block">Next Fixture</span>
              <span className="mt-0.5 font-semibold text-white block">
                {live.nextFixture.isHome ? 'vs' : '@'} {live.nextFixture.opponentName}
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {formatKickoffShort(live.nextFixture.kickoffIso)}
              </span>
            </div>
            <FdrText fdr={live.nextFixture.fdr} />
          </div>
        )}

        {/* Trade Tabs */}
        <div className="mt-4">
          <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#10171E] p-1">
            <button
              type="button"
              onClick={() => setTradeTab('instant')}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                tradeTab === 'instant' ? 'bg-[#22C55E] text-black' : 'text-slate-400 hover:text-white'
              }`}
            >
              Instant Market
            </button>
            <button
              type="button"
              onClick={() => setTradeTab('orders')}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                tradeTab === 'orders' ? 'bg-[#22C55E] text-black' : 'text-slate-400 hover:text-white'
              }`}
            >
              Order Book ({(detail?.bids.length ?? live.openBidCount) + (detail?.asks.length ?? live.openAskCount)})
            </button>
          </div>

          {tradeTab === 'instant' ? (
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between font-mono text-xs tabular-nums text-slate-400">
                <span>Available Budget</span>
                <span className="text-white">{squad ? formatM(squad.budget) : '$100.0M'}</span>
              </div>
              <div className="flex items-center justify-between font-mono text-xs tabular-nums text-slate-400">
                <span>Est. Price Impact</span>
                <span className={isOwned ? 'text-rose-400' : 'text-emerald-400'}>
                  {isOwned ? '-' : '+'}
                  {Math.abs(live.priceImpactBuyPct).toFixed(2)}% on next trade
                </span>
              </div>

              {isOwned ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction(() => onSellMarket(live.id))}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-500 py-3 text-xs font-bold text-white hover:bg-rose-600 transition-colors disabled:opacity-60"
                >
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  <span>Sell for {formatM(live.currentPrice)}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction(() => onBuyMarket(live.id))}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#22C55E] py-3 text-xs font-bold text-black hover:bg-[#16A34A] transition-colors disabled:opacity-60"
                >
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  <span>Buy for {formatM(live.currentPrice)}</span>
                </button>
              )}

              <p className="text-[11px] leading-relaxed text-slate-400">
                Every market buy increases demand and lifts the live price for all managers; every sell increases supply and lowers it.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {/* Post Limit Order Form */}
              <div className="rounded-xl border border-white/[0.08] bg-[#10171E] p-3.5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Post Limit Order</span>
                  <div className="flex items-center gap-1 rounded-lg bg-[#0B1015] p-0.5">
                    <button
                      type="button"
                      onClick={() => setOrderSide('bid')}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                        orderSide === 'bid' ? 'bg-emerald-500/20 text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      Bid
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderSide('ask')}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                        orderSide === 'ask' ? 'bg-rose-500/20 text-rose-400' : 'text-slate-400'
                      }`}
                    >
                      Ask
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    value={orderPrice}
                    onChange={(e) => setOrderPrice(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0B1015] px-3 py-2 font-mono text-xs tabular-nums text-white focus:border-[#22C55E] focus:outline-none"
                    placeholder="Price in $M"
                  />
                  <button
                    type="button"
                    disabled={submitting || (orderSide === 'ask' && !isOwned)}
                    onClick={() =>
                      handleAction(() => onPostOrder(live.id, orderSide, Number(orderPrice)))
                    }
                    className="rounded-lg bg-[#22C55E] px-4 py-2 text-xs font-bold text-black hover:bg-[#16A34A] disabled:opacity-40 whitespace-nowrap"
                  >
                    Post {orderSide === 'bid' ? 'Bid' : 'Ask'}
                  </button>
                </div>
                {orderSide === 'ask' && !isOwned && (
                  <p className="text-[11px] text-amber-300">
                    Own this player first to list an Ask price.
                  </p>
                )}
              </div>

              {/* Open Orders List */}
              {loading ? (
                <div className="py-4 text-center text-xs text-slate-400">Loading order book...</div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <h4 className="mb-1 text-[11px] font-semibold text-slate-400">
                      Open Asks (Sellers)
                    </h4>
                    {(detail?.asks ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500">No manager asks posted yet.</p>
                    ) : (
                      (detail?.asks ?? []).map(renderOrderRow)
                    )}
                  </div>
                  <div>
                    <h4 className="mb-1 text-[11px] font-semibold text-slate-400">
                      Open Bids (Buyers)
                    </h4>
                    {(detail?.bids ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500">No manager bids posted yet.</p>
                    ) : (
                      (detail?.bids ?? []).map(renderOrderRow)
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Recent Gameweek Traditional Scoring Breakdown */}
        {(detail?.recentStats ?? []).length > 0 && (
          <div className="mt-6 border-t border-white/[0.08] pt-4">
            <h3 className="text-xs font-semibold text-white">Gameweek Scoring Breakdown</h3>
            <div className="mt-2.5 space-y-3">
              {detail!.recentStats.map(({ gameweek, stat }) => (
                <div key={gameweek} className="rounded-xl border border-white/[0.07] bg-[#10171E] p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">
                      GW {gameweek} · {stat.isHome ? 'vs' : '@'} {stat.opponentShort}
                    </span>
                    <span className="font-mono font-bold tabular-nums text-emerald-400">
                      {stat.points} pts
                    </span>
                  </div>
                  <div className="mt-2 space-y-1">
                    {stat.breakdown.map((row, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between font-mono text-[11px] tabular-nums"
                      >
                        <span className="text-slate-400">
                          {row.label} ({row.value})
                        </span>
                        <span className={row.pts >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {row.pts >= 0 ? '+' : ''}
                          {row.pts}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
