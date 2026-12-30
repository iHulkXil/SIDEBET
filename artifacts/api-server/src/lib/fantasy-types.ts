export type PlayerPosition = "GK" | "DEF" | "MID" | "FWD";

export type EuropeanLeagueId =
  | "premier-league"
  | "la-liga"
  | "bundesliga"
  | "serie-a"
  | "ligue-1"
  | "europe-elite";

export type FormationKey =
  | "4-3-3"
  | "4-4-2"
  | "3-4-3"
  | "3-5-2"
  | "5-3-2"
  | "5-4-1"
  | "4-5-1";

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

export interface FantasyPlayerSeed {
  id: string;
  name: string;
  displayName: string;
  clubId: string;
  leagueId: EuropeanLeagueId;
  position: PlayerPosition;
  basePrice: number; // In Fantasy $M (e.g. 12.5)
  attackSkill: number; // 0-100 used by server GW simulator
  defenseSkill: number; // 0-100 used by server GW simulator
  starterChance: number; // 0-1 probability of starting
  penaltyTaker?: boolean;
  initialForm: number; // Expected pts baseline
}

export interface PricePoint {
  t: string;
  price: number;
  volume: number;
  side: "buy" | "sell" | "gw" | "init";
}

export interface FantasyPlayerMarketState {
  playerId: string;
  currentPrice: number;
  prevPrice: number;
  changePct: number;
  netDemand: number; // positive = net buys, negative = net sells
  buyVolume: number;
  sellVolume: number;
  supplyPool: number; // elasticity denominator
  ownershipCount: number;
  totalPoints: number;
  lastGwPoints: number;
  form: number;
  priceHistory: PricePoint[];
}

export interface PlayerPublicView extends FantasyPlayerSeed {
  clubName: string;
  clubShort: string;
  leagueName: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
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
  status: "upcoming" | "finished";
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
  side: "bid" | "ask";
  price: number;
  status: "open" | "filled" | "cancelled";
  createdAt: string;
  filledByUserId?: string;
  filledAt?: string;
}

export interface TradeRecord {
  id: string;
  playerId: string;
  playerName: string;
  side: "buy" | "sell";
  channel: "market" | "p2p";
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
  budget: number; // available $M (not in escrow)
  escrowBudget: number; // reserved in open BUY bids
  squadIds: string[]; // up to 15 player IDs
  startingIds: string[]; // 11 player IDs
  benchIds: string[]; // up to 4 player IDs (ordered)
  formation: FormationKey;
  captainId: string;
  viceCaptainId: string;
  totalPoints: number;
  lastGwPoints: number;
  gwHistory: GameweekHistoryEntry[];
  trades: TradeRecord[];
  /** True after optional $1 USD entry from SIDEBET balance. */
  entryPaid?: boolean;
  entryPaidAt?: string;
  entryFeeUsd?: number;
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
  entryPaid?: boolean;
  isCurrentUser: boolean;
}

export interface ScoringRuleItem {
  action: string;
  gk: string;
  def: string;
  mid: string;
  fwd: string;
}
