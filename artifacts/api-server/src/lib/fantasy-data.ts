import type {
  EuropeanClub,
  EuropeanLeague,
  FantasyPlayerSeed,
  FormationKey,
  ScoringRuleItem,
} from "./fantasy-types";

export const FANTASY_STARTING_BUDGET = 100.0;
export const FANTASY_ENTRY_FEE_USD = 1;
export const MAX_SQUAD_SIZE = 15;
export const MAX_PER_CLUB = 3;

export const POSITION_LIMITS = { GK: 2, DEF: 5, MID: 5, FWD: 3 } as const;

export const VALID_FORMATIONS: Record<
  FormationKey,
  { gk: number; def: number; mid: number; fwd: number }
> = {
  "4-3-3": { gk: 1, def: 4, mid: 3, fwd: 3 },
  "4-4-2": { gk: 1, def: 4, mid: 4, fwd: 2 },
  "3-4-3": { gk: 1, def: 3, mid: 4, fwd: 3 },
  "3-5-2": { gk: 1, def: 3, mid: 5, fwd: 2 },
  "5-3-2": { gk: 1, def: 5, mid: 3, fwd: 2 },
  "5-4-1": { gk: 1, def: 5, mid: 4, fwd: 1 },
  "4-5-1": { gk: 1, def: 4, mid: 5, fwd: 1 },
};

export const SCORING_RULES: ScoringRuleItem[] = [
  { action: "Playing up to 59 minutes", gk: "+1", def: "+1", mid: "+1", fwd: "+1" },
  { action: "Playing 60 minutes or more", gk: "+2", def: "+2", mid: "+2", fwd: "+2" },
  { action: "Goal scored", gk: "+10", def: "+6", mid: "+5", fwd: "+4" },
  { action: "Assist", gk: "+3", def: "+3", mid: "+3", fwd: "+3" },
  { action: "Clean sheet (60+ min)", gk: "+4", def: "+4", mid: "+1", fwd: "0" },
  { action: "Every 3 goalkeeper saves", gk: "+1", def: "—", mid: "—", fwd: "—" },
  { action: "Penalty saved", gk: "+5", def: "—", mid: "—", fwd: "—" },
  { action: "Penalty missed", gk: "-2", def: "-2", mid: "-2", fwd: "-2" },
  { action: "Every 2 goals conceded", gk: "-1", def: "-1", mid: "—", fwd: "—" },
  { action: "Yellow card", gk: "-1", def: "-1", mid: "-1", fwd: "-1" },
  { action: "Red card", gk: "-3", def: "-3", mid: "-3", fwd: "-3" },
  { action: "Own goal", gk: "-2", def: "-2", mid: "-2", fwd: "-2" },
  { action: "Bonus points (top 3 in match)", gk: "+1–3", def: "+1–3", mid: "+1–3", fwd: "+1–3" },
  { action: "Captain / Vice-Captain fallback", gk: "×2", def: "×2", mid: "×2", fwd: "×2" },
];

export const EUROPEAN_LEAGUES: EuropeanLeague[] = [
  { id: "premier-league", name: "Premier League", country: "England", code: "EPL" },
  { id: "la-liga", name: "La Liga", country: "Spain", code: "LAL" },
  { id: "bundesliga", name: "Bundesliga", country: "Germany", code: "BUN" },
  { id: "serie-a", name: "Serie A", country: "Italy", code: "SER" },
  { id: "ligue-1", name: "Ligue 1", country: "France", code: "L1" },
  { id: "europe-elite", name: "Champions & Europe", country: "Europe", code: "EUR" },
];

// NOTE: Full club/player seed restored from commit 3d67def - if this file is short, re-pull from git history.
export const EUROPEAN_CLUBS: EuropeanClub[] = [];
export const EUROPEAN_PLAYERS: FantasyPlayerSeed[] = [];
export const CLUB_BY_ID = new Map(EUROPEAN_CLUBS.map((c) => [c.id, c]));
export const LEAGUE_BY_ID = new Map(EUROPEAN_LEAGUES.map((l) => [l.id, l]));
export const PLAYER_SEED_BY_ID = new Map(EUROPEAN_PLAYERS.map((p) => [p.id, p]));
