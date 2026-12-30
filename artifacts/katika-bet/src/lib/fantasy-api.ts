export type PlayerPosition = 'GK' | 'DEF' | 'MID' | 'FWD';

export type EuropeanLeagueId =
  | 'premier-league'
  | 'la-liga'
  | 'bundesliga'
  | 'serie-a'
  | 'ligue-1'
  | 'europe-elite';

export type FormationKey =
  | '4-3-3'
  | '4-4-2'
  | '3-4-3'
  | '3-5-2'
  | '5-3-2'
  | '5-4-1'
  | '4-5-1';

export const FORMATION_SLOTS: Record<FormationKey, { def: number; mid: number; fwd: number }> = {
  '4-3-3': { def: 4, mid: 3, fwd: 3 },
  '4-4-2': { def: 4, mid: 4, fwd: 2 },
  '3-4-3': { def: 3, mid: 4, fwd: 3 },
  '3-5-2': { def: 3, mid: 5, fwd: 2 },
  '5-3-2': { def: 5, mid: 3, fwd: 2 },
  '5-4-1': { def: 5, mid: 4, fwd: 1 },
  '4-5-1': { def: 4, mid: 5, fwd: 1 },
};

export interface EuropeanLeague {
  id: EuropeanLeagueId;
  name: string;
  country: string;
  code: string;
}

export interface EuropeanClub {
  id: string;
  name: string;
  shortName: string;
  leagueId: EuropeanLeagueId;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  attackRating: number;
  defenseRating: number;
}

export interface PricePoint {
  t: string;
  price: number;
  volume: number;
  side: 'buy' | 'sell' | 'gw' | 'init';
}

export interface PlayerPublicView {
  id: string;
  name: string;
  displayName: string;
  clubId: string;
  clubName: string;
  clubShort: string;
  leagueId: EuropeanLeagueId;
  leagueName: string;
  position: PlayerPosition;
  basePrice: number;
  currentPrice: number;
  prevPrice: number;
  changePct: number;
  priceImpactBuyPct: number;
  netDemand: number;
  buyVolume: number;
  sellVolume: number;
  supplyPool: number;
  ownershipCount: number;
  ownershipPct: number;
  totalPoints: number;
  lastGwPoints: number;
  form: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  starterChance: number;
  penaltyTaker?: boolean;
  priceHistory: PricePoint[];
  nextFixture: {
    fixtureId: string;
    opponentId: string;
    opponentShort: string;
    opponentName: string;
    isHome: boolean;
    kickoffIso: string;
    fdr: 1 | 2 | 3 | 4 | 5;
  } | null;
  openAskCount: number;
  openBidCount: number;
  lowestAskPrice: number | null;
  highestBidPrice: number | null;
}

export interface FantasyFixture {
  id: string;
  gameweek: number;
  leagueId: EuropeanLeagueId;
  leagueName: string;
  homeClubId: string;
  awayClubId: string;
  kickoffIso: string;
  homeFdr: 1 | 2 | 3 | 4 | 5;
  awayFdr: 1 | 2 | 3 | 4 | 5;
  status: 'upcoming' | 'finished';
  homeGoals?: number;
  awayGoals?: number;
}

export interface PlayerMatchStatLine {
  playerId: string;
  fixtureId: string;
  clubId: string;
  opponentShort: string;
  isHome: boolean;
  minutes: number;
  goals: number;
  assists: number;
  cleanSheet: boolean;
  saves: number;
  penaltiesSaved: number;
  penaltiesMissed: number;
  goalsConceded: number;
  yellowCards: number;
  redCards: number;
  ownGoals: number;
  bps: number;
  bonusPoints: number;
  points: number;
  breakdown: Array<{ label: string; value: string; pts: number }>;
}

export interface MarketOrder {
  id: string;
  playerId: string;
  userId: string;
  clubName: string;
  side: 'bid' | 'ask';
  price: number;
  status: 'open' | 'filled' | 'cancelled';
  createdAt: string;
  filledByUserId?: string;
  filledAt?: string;
}

export interface TradeRecord {
  id: string;
  playerId: string;
  playerName: string;
  side: 'buy' | 'sell';
  channel: 'market' | 'p2p';
  price: number;
  priceBefore: number;
  priceAfter: number;
  gameweek: number;
  createdAt: string;
}

export interface GameweekHistoryEntry {
  gameweek: number;
  points: number;
  captainId: string;
  captainEffectiveId: string;
  benchPoints: number;
  autoSubs: Array<{ outId: string; inId: string }>;
  playerPoints: Record<string, number>;
  timestamp: string;
}

export interface ManagerSquadRecord {
  userId: string;
  clubName: string;
  budget: number;
  escrowBudget: number;
  squadIds: string[];
  startingIds: string[];
  benchIds: string[];
  formation: FormationKey;
  captainId: string;
  viceCaptainId: string;
  totalPoints: number;
  lastGwPoints: number;
  gwHistory: GameweekHistoryEntry[];
  trades: TradeRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface GameweekResultRecord {
  gameweek: number;
  simulatedAt: string;
  fixtures: FantasyFixture[];
  playerStats: Record<string, PlayerMatchStatLine>;
  topPerformers: Array<{
    playerId: string;
    name: string;
    clubShort: string;
    position: PlayerPosition;
    points: number;
    summary: string;
  }>;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  clubName: string;
  lastGwPoints: number;
  totalPoints: number;
  squadValue: number;
  bank: number;
  squadCount: number;
  isCurrentUser: boolean;
}

export interface ScoringRuleItem {
  action: string;
  gk: string;
  def: string;
  mid: string;
  fwd: string;
}

export interface FantasyOverview {
  currentGameweek: number;
  nextDeadlineIso: string;
  startingBudget: number;
  maxSquadSize: number;
  maxPerClub: number;
  positionLimits: Record<PlayerPosition, number>;
  formations: FormationKey[];
  scoringRules: ScoringRuleItem[];
  leagues: EuropeanLeague[];
  clubs: EuropeanClub[];
  fixtures: FantasyFixture[];
  players: PlayerPublicView[];
  openOrders: MarketOrder[];
  lastGwResult: GameweekResultRecord | null;
  gwHistoryResults: GameweekResultRecord[];
  leaderboard: LeaderboardEntry[];
  squad: ManagerSquadRecord | null;
  entryFee?: number;
  entry?: { fee: number; currency: string; label: string; description: string };
}

export interface PlayerDetailResponse {
  player: PlayerPublicView;
  bids: MarketOrder[];
  asks: MarketOrder[];
  recentStats: Array<{ gameweek: number; stat: PlayerMatchStatLine }>;
}

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api').replace(/\/$/, '');

async function request<T>(path: string, opts: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    ...opts,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export const fantasyApi = {
  getOverview: (token?: string | null) =>
    request<FantasyOverview>('/fantasy/overview', { method: 'GET' }, token),

  getPlayerDetail: (playerId: string) =>
    request<PlayerDetailResponse>(`/fantasy/players/${encodeURIComponent(playerId)}`, { method: 'GET' }),

  renameClub: (clubName: string, token: string) =>
    request<{ ok: boolean; squad: ManagerSquadRecord }>(
      '/fantasy/club',
      { method: 'POST', body: JSON.stringify({ clubName }) },
      token,
    ),

  autoFillSquad: (token: string) =>
    request<{ ok: boolean; squad: ManagerSquadRecord; addedCount: number; overview: FantasyOverview }>(
      '/fantasy/auto-fill',
      { method: 'POST' },
      token,
    ),

  buyPlayer: (playerId: string, token: string) =>
    request<{
      ok: boolean;
      squad: ManagerSquadRecord;
      player: PlayerPublicView;
      pricePaid: number;
      priceAfter: number;
      overview: FantasyOverview;
    }>('/fantasy/buy', { method: 'POST', body: JSON.stringify({ playerId }) }, token),

  sellPlayer: (playerId: string, token: string) =>
    request<{
      ok: boolean;
      squad: ManagerSquadRecord;
      player: PlayerPublicView;
      priceReceived: number;
      priceAfter: number;
      overview: FantasyOverview;
    }>('/fantasy/sell', { method: 'POST', body: JSON.stringify({ playerId }) }, token),

  saveLineup: (
    payload: {
      formation: FormationKey;
      startingIds: string[];
      benchIds: string[];
      captainId: string;
      viceCaptainId: string;
    },
    token: string,
  ) =>
    request<{ ok: boolean; squad: ManagerSquadRecord }>(
      '/fantasy/lineup',
      { method: 'PUT', body: JSON.stringify(payload) },
      token,
    ),

  postOrder: (playerId: string, side: 'bid' | 'ask', price: number, token: string) =>
    request<{ ok: boolean; order: MarketOrder; squad: ManagerSquadRecord; overview: FantasyOverview }>(
      '/fantasy/orders',
      { method: 'POST', body: JSON.stringify({ playerId, side, price }) },
      token,
    ),

  fillOrder: (orderId: string, token: string) =>
    request<{ ok: boolean; order: MarketOrder; squad: ManagerSquadRecord; overview: FantasyOverview }>(
      `/fantasy/orders/${encodeURIComponent(orderId)}/fill`,
      { method: 'POST' },
      token,
    ),

  cancelOrder: (orderId: string, token: string) =>
    request<{ ok: boolean; squad: ManagerSquadRecord; overview: FantasyOverview }>(
      `/fantasy/orders/${encodeURIComponent(orderId)}`,
      { method: 'DELETE' },
      token,
    ),

  simulateGameweek: (opts: { token?: string | null; adminPasscode?: string; adminToken?: string }) => {
    const headers: Record<string, string> = {};
    if (opts.adminPasscode) headers['x-admin-passcode'] = opts.adminPasscode;
    if (opts.adminToken) headers['x-admin-token'] = opts.adminToken;
    return request<{ ok: boolean; result: GameweekResultRecord; nextGameweek: number; overview: FantasyOverview }>(
      '/fantasy/simulate-gw',
      { method: 'POST', headers },
      opts.token ?? null,
    );
  },
};

export function formatM(val: number): string {
  return `$${val.toFixed(1)}M`;
}

export function formatKickoffShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBC';
  const day = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${day} · ${time}`;
}

export function formatDeadlineCountdown(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return 'Matchday open';
  const totalHrs = Math.floor(diff / 3_600_000);
  const days = Math.floor(totalHrs / 24);
  const hrs = totalHrs % 24;
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  if (days > 0) return `${days}d ${hrs}h`;
  return `${hrs}h ${mins}m`;
}
