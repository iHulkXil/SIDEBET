import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Loader2,
  Receipt,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trophy,
  X,
} from 'lucide-react';
import {
  useSportsbook,
  type MarketKey,
  type SportCategory,
  type SportsEvent,
} from '@/lib/sportsbook';
import { SportsbookBetslip } from '@/components/sportsbook-betslip';

const API_BASE = import.meta.env.VITE_API_BASE || '';

const SPORT_TABS: Array<{ id: SportCategory; label: string; isVirtual?: boolean }> = [
  { id: 'football', label: 'Football' },
  { id: 'eafc27', label: 'EA FC 27', isVirtual: true },
  { id: 'basketball', label: 'Basketball' },
  { id: 'nba2k', label: 'NBA 2K', isVirtual: true },
  { id: 'tennis', label: 'Tennis' },
  { id: 'mma', label: 'MMA / UFC' },
  { id: 'nfl', label: 'NFL' },
  { id: 'cfb', label: 'NCAAF' },
  { id: 'baseball', label: 'MLB' },
  { id: 'hockey', label: 'NHL' },
  { id: 'rugby', label: 'Rugby' },
];

const STATUS_FILTERS: Array<{ id: 'all' | 'live' | 'upcoming'; label: string }> = [
  { id: 'all', label: 'All Fixtures' },
  { id: 'live', label: 'Live Now' },
  { id: 'upcoming', label: 'Upcoming' },
];

function getMarketColumnsForSport(sport: SportCategory): Array<{ key: MarketKey; label: string }> {
  if (sport === 'football' || sport === 'eafc27') {
    return [
      { key: 'h2h', label: '1X2' },
      { key: 'double_chance', label: 'Double Chance' },
      { key: 'btts', label: 'BTTS' },
      { key: 'totals', label: 'O / U' },
      { key: 'spreads', label: 'Handicap' },
      { key: 'draw_no_bet', label: 'DNB' },
      { key: 'odd_even', label: 'Odd / Even' },
    ];
  }
  if (sport === 'hockey') {
    return [
      { key: 'h2h', label: 'Winner' },
      { key: 'totals', label: 'O / U' },
      { key: 'spreads', label: 'Puck Line' },
      { key: 'btts', label: 'BTTS' },
      { key: 'odd_even', label: 'Odd / Even' },
    ];
  }
  if (sport === 'baseball') {
    return [
      { key: 'h2h', label: 'Winner' },
      { key: 'totals', label: 'O / U' },
      { key: 'spreads', label: 'Run Line' },
      { key: 'odd_even', label: 'Odd / Even' },
    ];
  }
  return [
    { key: 'h2h', label: 'Winner' },
    { key: 'totals', label: 'O / U' },
    { key: 'spreads', label: 'Spread' },
    { key: 'odd_even', label: 'Odd / Even' },
  ];
}

function formatKickoff(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Scheduled';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `Today · ${time}`;
  const day = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${day} · ${time}`;
}

function AllMarketsModal({
  event,
  onClose,
}: {
  event: SportsEvent;
  onClose: () => void;
}) {
  const { isSelected, toggleSelection } = useSportsbook();

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-white/[0.1] bg-[#0D1217] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] bg-[#10161C] px-5 py-4">
          <div className="min-w-0">
            <div className="text-[11px] font-mono text-[#4ade80]">
              {event.leagueTitle} ·{' '}
              {event.status === 'live' ? `LIVE ${event.statusDetail}` : formatKickoff(event.commenceTime)}
            </div>
            <h3 className="mt-1 text-base font-extrabold text-white leading-snug">
              {event.homeTeam} vs {event.awayTeam}
            </h3>
            {event.score && (
              <div className="mt-1 font-mono text-xs font-bold text-slate-300 tabular-nums">
                Score: {event.score.home} - {event.score.away}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fixture markets"
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-[#121820] text-slate-400 hover:text-white transition-colors shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5 space-y-4">
          {event.markets.map((market) => (
            <div key={market.key} className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                {market.label}
              </div>
              <div
                className={`grid gap-2 ${
                  market.outcomes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                {market.outcomes.map((outcome) => {
                  const active = isSelected(event.id, market.key, outcome.id);
                  return (
                    <button
                      key={outcome.id}
                      type="button"
                      onClick={() => toggleSelection(event, market, outcome)}
                      className={`min-h-[48px] flex flex-col items-center justify-center rounded-xl border px-3 py-2 transition-all ${
                        active
                          ? 'border-[#22c55e] bg-[#22c55e] text-black shadow-[0_0_16px_rgba(34,197,94,0.28)]'
                          : 'border-white/[0.08] bg-[#121820] text-white hover:border-[#22c55e]/50 hover:bg-[#18222B]'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-semibold truncate max-w-full ${
                          active ? 'text-black/80' : 'text-slate-400'
                        }`}
                      >
                        {outcome.label}
                      </span>
                      <span className="font-mono text-sm font-extrabold tabular-nums">
                        {outcome.price.toFixed(2)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SportsbookPage() {
  const {
    isSelected,
    toggleSelection,
    setActiveSlipTab,
    setMobileDrawerOpen,
    tickets,
  } = useSportsbook();

  const [sport, setSport] = useState<SportCategory>('football');
  const [statusFilter, setStatusFilter] = useState<'all' | 'live' | 'upcoming'>('all');
  const [activeMarket, setActiveMarket] = useState<MarketKey>('h2h');
  const [searchQuery, setSearchQuery] = useState('');
  const [events, setEvents] = useState<SportsEvent[]>([]);
  const [counts, setCounts] = useState<Record<SportCategory, number>>({
    football: 0,
    eafc27: 0,
    basketball: 0,
    nba2k: 0,
    tennis: 0,
    mma: 0,
    nfl: 0,
    cfb: 0,
    baseball: 0,
    hockey: 0,
    rugby: 0,
  });
  const marketColumns = useMemo(() => getMarketColumnsForSport(sport), [sport]);
  const isVirtualSport = sport === 'eafc27' || sport === 'nba2k';

  useEffect(() => {
    if (!marketColumns.some((c) => c.key === activeMarket)) {
      setActiveMarket('h2h');
    }
  }, [marketColumns, activeMarket]);
  const [providerMode, setProviderMode] = useState<string>('espn_public_live');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [collapsedLeagues, setCollapsedLeagues] = useState<Record<string, boolean>>({});
  const [inspectEvent, setInspectEvent] = useState<SportsEvent | null>(null);

  const loadEvents = useCallback(
    async (forceRefresh = false, silent = false) => {
      if (!silent) {
        if (forceRefresh) setRefreshing(true);
        else setLoading(true);
      }
      try {
        const params = new URLSearchParams({
          sport,
          status: statusFilter,
        });
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        if (forceRefresh) params.set('refresh', '1');

        const res = await fetch(`${API_BASE}/api/sportsbook/events?${params.toString()}`);
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data?.events)) {
          setEvents(data.events);
        }
        if (data?.counts) {
          setCounts(data.counts);
        }
        if (data?.providerMode) {
          setProviderMode(data.providerMode);
        }
      } catch (err) {
        console.warn('Failed to load sportsbook events:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [sport, statusFilter, searchQuery],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadEvents(false, false);
    }, searchQuery ? 220 : 0);
    return () => clearTimeout(timer);
  }, [loadEvents, searchQuery]);

  // Silent live scoreboard refresh (10s for fast EA FC 27 / NBA 2K, 30s for real sports)
  useEffect(() => {
    const intervalMs = isVirtualSport ? 10_000 : 30_000;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadEvents(false, true);
      }
    }, intervalMs);
    return () => clearInterval(interval);
  }, [loadEvents, isVirtualSport]);

  const groupedByLeague = useMemo(() => {
    const map = new Map<string, SportsEvent[]>();
    for (const ev of events) {
      const key = ev.leagueTitle;
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([leagueTitle, fixtures]) => ({
      leagueTitle,
      fixtures,
      hasThreeWay: fixtures.some((f) => {
        const m = f.markets.find((mk) => mk.key === activeMarket);
        return (m?.outcomes.length ?? 0) === 3;
      }),
    }));
  }, [events, activeMarket]);

  const liveCount = useMemo(
    () => events.filter((e) => e.status === 'live').length,
    [events],
  );
  const openTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'open').length,
    [tickets],
  );

  const toggleLeague = (title: string) => {
    setCollapsedLeagues((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-5 lg:px-8">
      {/* Top Sportsbook Header Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#121820] border border-[#22c55e]/35 text-[#22c55e]">
              <Trophy size={18} />
            </div>
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Sportsbook
              </h1>
              <p className="text-xs text-slate-400">
                Live odds across Football, EA FC 27, Basketball, NBA 2K, Tennis, UFC, NFL, MLB &amp; NHL · Auto-settled
                {providerMode === 'the_odds_api_with_espn_live' ? ' · Bookmaker Feed' : ' · Live Feed'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {liveCount > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'live' ? 'all' : 'live')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === 'live'
                  ? 'border-[#22c55e] bg-[#22c55e] text-black'
                  : 'border-[#22c55e]/35 bg-[#0F1B14] text-[#4ade80] hover:bg-[#15251C]'
              }`}
            >
              <Flame size={13} />
              <span>{liveCount} Live Now</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setActiveSlipTab('tickets');
              setMobileDrawerOpen(true);
            }}
            className="lg:hidden inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#121820] px-3 py-2 text-xs font-bold text-white hover:border-[#22c55e]/40 whitespace-nowrap shrink-0"
          >
            <Receipt size={13} className="text-[#4ade80]" />
            <span>Tickets{openTicketsCount > 0 ? ` (${openTicketsCount})` : ''}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadEvents(true, false)}
            disabled={refreshing}
            title="Refresh live odds & scores"
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-[#121820] text-slate-300 hover:border-[#22c55e]/45 hover:text-white transition-colors"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin text-[#4ade80]' : ''} />
          </button>
        </div>
      </div>

      {/* SportyBet-Style Main Layout: Odds Board + Docked Betslip */}
      <div className="flex flex-col lg:flex-row items-start gap-6">
        <div className="min-w-0 flex-1 w-full space-y-4">
          {/* Sport Tabs Strip (Football First) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {SPORT_TABS.map((tab) => {
              const active = sport === tab.id;
              const count = counts[tab.id] ?? 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSport(tab.id)}
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#22c55e] bg-[#22c55e] text-black shadow-[0_0_18px_rgba(34,197,94,0.28)]'
                      : 'border-white/[0.08] bg-[#0D1217] text-slate-300 hover:bg-[#121820] hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.isVirtual && (
                    <span
                      className={`text-[9px] font-mono font-bold uppercase tracking-wide ${
                        active ? 'text-black/70' : 'text-amber-300/90'
                      }`}
                    >
                      SIM
                    </span>
                  )}
                  {count > 0 && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums ${
                        active ? 'bg-black/20 text-black' : 'bg-[#121820] text-[#4ade80]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Filter + Market Column Controls */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 rounded-2xl border border-white/[0.06] bg-[#0D1217] p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_FILTERS.map((sf) => (
                <button
                  key={sf.id}
                  type="button"
                  onClick={() => setStatusFilter(sf.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === sf.id
                      ? 'bg-[#18222B] text-[#4ade80] border border-[#22c55e]/35'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sf.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 sm:w-48">
                <Search
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search match or league"
                  className="w-full rounded-xl border border-white/[0.08] bg-[#070B0E] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-[#22c55e]/60 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1 rounded-xl bg-[#070B0E] p-1 border border-white/[0.06] overflow-x-auto no-scrollbar">
                <SlidersHorizontal size={12} className="ml-1.5 mr-1 text-slate-500 shrink-0" />
                {marketColumns.map((mc) => (
                  <button
                    key={mc.key}
                    type="button"
                    onClick={() => setActiveMarket(mc.key)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                      activeMarket === mc.key
                        ? 'bg-[#22c55e] text-black'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {mc.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Fixtures Odds Matrix */}
          {loading ? (
            <div className="rounded-3xl border border-white/[0.08] bg-[#0D1217] py-16 text-center space-y-2">
              <Loader2 size={22} className="mx-auto animate-spin text-[#4ade80]" />
              <p className="text-xs font-medium text-slate-400">
                Loading live fixtures and decimal odds...
              </p>
            </div>
          ) : groupedByLeague.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/10 bg-[#0D1217]/60 py-14 px-4 text-center space-y-3">
              <p className="text-sm font-bold text-white">No matching fixtures right now</p>
              <p className="text-xs text-slate-400">
                Try switching to All Fixtures, clearing your search, or checking EA FC 27, NBA 2K, MLB, NHL, or Football.
              </p>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setSearchQuery('');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#22c55e] hover:bg-[#16a34a] px-4 py-2 text-xs font-extrabold text-black transition-colors"
              >
                Show All Fixtures
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {groupedByLeague.map((group) => {
                const isCollapsed = Boolean(collapsedLeagues[group.leagueTitle]);
                const columnHeaders =
                  activeMarket === 'h2h'
                    ? group.hasThreeWay
                      ? ['1', 'X', '2']
                      : ['1', '2']
                    : activeMarket === 'double_chance'
                    ? ['1X', '12', 'X2']
                    : activeMarket === 'btts'
                    ? ['GG', 'NG']
                    : activeMarket === 'odd_even'
                    ? ['Odd', 'Even']
                    : activeMarket === 'totals'
                    ? ['Over', 'Under']
                    : ['Home', 'Away'];

                return (
                  <section
                    key={group.leagueTitle}
                    className="rounded-2xl border border-white/[0.08] bg-[#0D1217] overflow-hidden"
                  >
                    {/* League Accordion Header */}
                    <button
                      type="button"
                      onClick={() => toggleLeague(group.leagueTitle)}
                      className="w-full flex items-center justify-between gap-4 bg-[#11171E] px-4 py-2.5 text-left hover:bg-[#151D25] transition-colors border-b border-white/[0.06]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isCollapsed ? (
                          <ChevronRight size={15} className="text-slate-400 shrink-0" />
                        ) : (
                          <ChevronDown size={15} className="text-[#4ade80] shrink-0" />
                        )}
                        <span className="truncate text-xs font-extrabold uppercase tracking-wide text-white">
                          {group.leagueTitle}
                        </span>
                        {group.fixtures[0]?.provider === 'virtual_esports' && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-300 shrink-0">
                            Virtual eSports
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {group.fixtures.length}
                        </span>
                      </div>

                      {!isCollapsed && (
                        <div className="hidden md:flex items-center gap-2 shrink-0 pr-12">
                          {columnHeaders.map((col) => (
                            <span
                              key={col}
                              className="w-[74px] text-center font-mono text-[10px] font-bold uppercase text-slate-400"
                            >
                              {col}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>

                    {/* Fixture Rows */}
                    {!isCollapsed && (
                      <div className="divide-y divide-white/[0.05]">
                        {group.fixtures.map((ev) => {
                          const market =
                            ev.markets.find((m) => m.key === activeMarket) ?? ev.markets[0];
                          const outcomes = market?.outcomes ?? [];
                          const isLive = ev.status === 'live';

                          return (
                            <div
                              key={ev.id}
                              className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-3 hover:bg-[#111820]/70 transition-colors"
                            >
                              {/* Left: Time / Live Score + Matchup */}
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex items-center gap-2 text-[11px] font-mono">
                                  {isLive ? (
                                    <span className="inline-flex items-center gap-1 rounded bg-[#22c55e]/15 px-1.5 py-0.5 font-bold text-[#4ade80] tabular-nums">
                                      LIVE · {ev.statusDetail || 'IN PLAY'}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-slate-400 tabular-nums">
                                      <Clock size={11} /> {formatKickoff(ev.commenceTime)}
                                    </span>
                                  )}
                                  {ev.markets.length > 1 && (
                                    <span className="text-slate-500">
                                      · {ev.markets.length} markets
                                    </span>
                                  )}
                                </div>

                                <div className="space-y-0.5">
                                  <div className="flex items-center justify-between gap-3 pr-2">
                                    <span className="truncate text-sm font-bold text-white">
                                      {ev.homeTeam}
                                    </span>
                                    {ev.score && (
                                      <span
                                        className={`font-mono text-sm font-extrabold tabular-nums ${
                                          isLive ? 'text-[#4ade80]' : 'text-slate-200'
                                        }`}
                                      >
                                        {ev.score.home}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center justify-between gap-3 pr-2">
                                    <span className="truncate text-sm font-bold text-slate-200">
                                      {ev.awayTeam}
                                    </span>
                                    {ev.score && (
                                      <span
                                        className={`font-mono text-sm font-extrabold tabular-nums ${
                                          isLive ? 'text-[#4ade80]' : 'text-slate-200'
                                        }`}
                                      >
                                        {ev.score.away}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Right: SportyBet Odds Cells + All Markets Trigger */}
                              <div className="flex items-center gap-2 shrink-0">
                                <div
                                  className={`grid flex-1 md:flex-none gap-1.5 ${
                                    outcomes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                                  }`}
                                >
                                  {outcomes.map((outcome) => {
                                    const active = market
                                      ? isSelected(ev.id, market.key, outcome.id)
                                      : false;
                                    return (
                                      <button
                                        key={outcome.id}
                                        type="button"
                                        onClick={() => {
                                          if (market) toggleSelection(ev, market, outcome);
                                        }}
                                        className={`min-h-[44px] md:w-[74px] flex flex-col items-center justify-center rounded-xl border px-2 py-1.5 transition-all active:scale-95 ${
                                          active
                                            ? 'border-[#22c55e] bg-[#22c55e] text-black shadow-[0_0_14px_rgba(34,197,94,0.3)]'
                                            : 'border-white/[0.08] bg-[#121820] text-white hover:border-[#22c55e]/55 hover:bg-[#18222B]'
                                        }`}
                                      >
                                        <span
                                          className={`text-[10px] font-semibold leading-tight truncate max-w-full ${
                                            active ? 'text-black/80' : 'text-slate-400'
                                          }`}
                                        >
                                          {outcome.label}
                                        </span>
                                        <span className="font-mono text-xs font-extrabold tabular-nums leading-tight mt-0.5">
                                          {outcome.price.toFixed(2)}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setInspectEvent(ev)}
                                  title="All markets"
                                  className="min-h-[44px] w-10 grid place-items-center rounded-xl border border-white/[0.08] bg-[#080C0F] font-mono text-[11px] font-bold text-slate-400 hover:border-[#22c55e]/45 hover:text-[#4ade80] transition-colors shrink-0"
                                >
                                  +{Math.max(1, ev.markets.length)}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Betslip Column (Desktop) + Mobile Bottom Sheet */}
        <SportsbookBetslip />
      </div>

      {inspectEvent && (
        <AllMarketsModal event={inspectEvent} onClose={() => setInspectEvent(null)} />
      )}
    </div>
  );
}
