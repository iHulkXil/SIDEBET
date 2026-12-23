export type SportCategory =
  | "football"
  | "eafc27"
  | "basketball"
  | "nba2k"
  | "tennis"
  | "mma"
  | "nfl"
  | "cfb"
  | "baseball"
  | "hockey"
  | "rugby";

export type MarketKey =
  | "h2h"
  | "totals"
  | "spreads"
  | "double_chance"
  | "btts"
  | "draw_no_bet"
  | "odd_even";

export type EventStatus = "live" | "upcoming" | "finished" | "postponed";
export type LegStatus = "open" | "won" | "lost" | "void";
export type TicketStatus = "open" | "won" | "lost" | "void";
export type OddsProviderName = "the_odds_api" | "espn_public_live" | "virtual_esports";

export interface SportsOutcome {
  id: string;
  name: string;
  label: string;
  price: number;
  point?: number;
}

export interface SportsMarket {
  key: MarketKey;
  label: string;
  outcomes: SportsOutcome[];
}

export interface SportsEvent {
  id: string;
  provider: OddsProviderName;
  sport: SportCategory;
  sportKey: string;
  leagueId: string;
  leagueTitle: string;
  homeTeam: string;
  awayTeam: string;
  homeShort: string;
  awayShort: string;
  commenceTime: string;
  status: EventStatus;
  statusDetail: string;
  score?: {
    home: number;
    away: number;
  };
  winnerSide?: "home" | "away" | "draw";
  markets: SportsMarket[];
  updatedAt: string;
}

export function clampDecimalOdds(val: number): number {
  if (!Number.isFinite(val) || val <= 1.01) return 1.05;
  return Number(Math.min(50, Math.max(1.05, val)).toFixed(2));
}
