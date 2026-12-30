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

export const EUROPEAN_CLUBS: EuropeanClub[] = [
  { id: "ars", name: "Arsenal", shortName: "ARS", leagueId: "premier-league", primaryColor: "#EF0107", secondaryColor: "#FFFFFF", accentColor: "#063672", attackRating: 88, defenseRating: 90 },
  { id: "liv", name: "Liverpool", shortName: "LIV", leagueId: "premier-league", primaryColor: "#C8102E", secondaryColor: "#FFFFFF", accentColor: "#00B2A9", attackRating: 90, defenseRating: 87 },
  { id: "mci", name: "Man City", shortName: "MCI", leagueId: "premier-league", primaryColor: "#6CABDD", secondaryColor: "#FFFFFF", accentColor: "#1C2C5B", attackRating: 91, defenseRating: 86 },
  { id: "che", name: "Chelsea", shortName: "CHE", leagueId: "premier-league", primaryColor: "#034694", secondaryColor: "#FFFFFF", accentColor: "#DBA111", attackRating: 84, defenseRating: 80 },
  { id: "tot", name: "Tottenham", shortName: "TOT", leagueId: "premier-league", primaryColor: "#F8FAFC", secondaryColor: "#132257", accentColor: "#132257", attackRating: 83, defenseRating: 78 },
  { id: "rma", name: "Real Madrid", shortName: "RMA", leagueId: "la-liga", primaryColor: "#F8FAFC", secondaryColor: "#FEBE10", accentColor: "#00529F", attackRating: 94, defenseRating: 87 },
  { id: "bar", name: "Barcelona", shortName: "BAR", leagueId: "la-liga", primaryColor: "#A50044", secondaryColor: "#004D98", accentColor: "#EDBB00", attackRating: 92, defenseRating: 85 },
  { id: "bay", name: "Bayern Munich", shortName: "BAY", leagueId: "bundesliga", primaryColor: "#DC052D", secondaryColor: "#FFFFFF", accentColor: "#0066B2", attackRating: 92, defenseRating: 84 },
  { id: "int", name: "Inter Milan", shortName: "INT", leagueId: "serie-a", primaryColor: "#010E80", secondaryColor: "#111827", accentColor: "#F5C400", attackRating: 87, defenseRating: 89 },
  { id: "psg", name: "Paris SG", shortName: "PSG", leagueId: "ligue-1", primaryColor: "#004170", secondaryColor: "#DA291C", accentColor: "#FFFFFF", attackRating: 89, defenseRating: 84 },
];

export const CLUB_BY_ID = new Map(EUROPEAN_CLUBS.map((c) => [c.id, c]));
export const LEAGUE_BY_ID = new Map(EUROPEAN_LEAGUES.map((l) => [l.id, l]));

export const EUROPEAN_PLAYERS: FantasyPlayerSeed[] = [
  { id: "raya", name: "David Raya", displayName: "Raya", clubId: "ars", leagueId: "premier-league", position: "GK", basePrice: 5.8, attackSkill: 18, defenseSkill: 91, starterChance: 0.96, initialForm: 5.4 },
  { id: "alisson", name: "Alisson Becker", displayName: "Alisson", clubId: "liv", leagueId: "premier-league", position: "GK", basePrice: 5.7, attackSkill: 15, defenseSkill: 92, starterChance: 0.92, initialForm: 5.1 },
  { id: "courtois", name: "Thibaut Courtois", displayName: "Courtois", clubId: "rma", leagueId: "la-liga", position: "GK", basePrice: 6.0, attackSkill: 12, defenseSkill: 94, starterChance: 0.94, initialForm: 5.6 },
  { id: "ederson", name: "Ederson", displayName: "Ederson", clubId: "mci", leagueId: "premier-league", position: "GK", basePrice: 5.4, attackSkill: 22, defenseSkill: 85, starterChance: 0.9, initialForm: 4.5 },
  { id: "saliba", name: "William Saliba", displayName: "Saliba", clubId: "ars", leagueId: "premier-league", position: "DEF", basePrice: 6.2, attackSkill: 36, defenseSkill: 92, starterChance: 0.96, initialForm: 5.6 },
  { id: "gabriel", name: "Gabriel Magalhaes", displayName: "Gabriel", clubId: "ars", leagueId: "premier-league", position: "DEF", basePrice: 6.4, attackSkill: 48, defenseSkill: 91, starterChance: 0.96, initialForm: 6.0 },
  { id: "trent", name: "Trent Alexander-Arnold", displayName: "TAA", clubId: "liv", leagueId: "premier-league", position: "DEF", basePrice: 7.2, attackSkill: 74, defenseSkill: 80, starterChance: 0.92, initialForm: 6.5 },
  { id: "vandijk", name: "Virgil van Dijk", displayName: "Van Dijk", clubId: "liv", leagueId: "premier-league", position: "DEF", basePrice: 6.5, attackSkill: 46, defenseSkill: 92, starterChance: 0.96, initialForm: 5.8 },
  { id: "rudiger", name: "Antonio Rudiger", displayName: "Rudiger", clubId: "rma", leagueId: "la-liga", position: "DEF", basePrice: 6.1, attackSkill: 42, defenseSkill: 89, starterChance: 0.94, initialForm: 5.2 },
  { id: "hakimi", name: "Achraf Hakimi", displayName: "Hakimi", clubId: "psg", leagueId: "ligue-1", position: "DEF", basePrice: 6.6, attackSkill: 74, defenseSkill: 82, starterChance: 0.94, initialForm: 6.1 },
  { id: "salah", name: "Mohamed Salah", displayName: "Salah", clubId: "liv", leagueId: "premier-league", position: "MID", basePrice: 12.8, attackSkill: 96, defenseSkill: 42, starterChance: 0.97, penaltyTaker: true, initialForm: 8.8 },
  { id: "palmer", name: "Cole Palmer", displayName: "Palmer", clubId: "che", leagueId: "premier-league", position: "MID", basePrice: 10.9, attackSkill: 91, defenseSkill: 38, starterChance: 0.96, penaltyTaker: true, initialForm: 7.9 },
  { id: "saka", name: "Bukayo Saka", displayName: "Saka", clubId: "ars", leagueId: "premier-league", position: "MID", basePrice: 10.4, attackSkill: 89, defenseSkill: 55, starterChance: 0.95, penaltyTaker: true, initialForm: 7.5 },
  { id: "vinicius", name: "Vinicius Junior", displayName: "Vini Jr", clubId: "rma", leagueId: "la-liga", position: "MID", basePrice: 11.8, attackSkill: 94, defenseSkill: 36, starterChance: 0.95, initialForm: 8.2 },
  { id: "bellingham", name: "Jude Bellingham", displayName: "Bellingham", clubId: "rma", leagueId: "la-liga", position: "MID", basePrice: 10.5, attackSkill: 88, defenseSkill: 68, starterChance: 0.95, initialForm: 7.4 },
  { id: "yamal", name: "Lamine Yamal", displayName: "Yamal", clubId: "bar", leagueId: "la-liga", position: "MID", basePrice: 9.8, attackSkill: 90, defenseSkill: 42, starterChance: 0.94, initialForm: 7.6 },
  { id: "musiala", name: "Jamal Musiala", displayName: "Musiala", clubId: "bay", leagueId: "bundesliga", position: "MID", basePrice: 9.4, attackSkill: 89, defenseSkill: 48, starterChance: 0.93, initialForm: 7.2 },
  { id: "son", name: "Heung-Min Son", displayName: "Son", clubId: "tot", leagueId: "premier-league", position: "MID", basePrice: 9.3, attackSkill: 88, defenseSkill: 38, starterChance: 0.92, penaltyTaker: true, initialForm: 6.8 },
  { id: "haaland", name: "Erling Haaland", displayName: "Haaland", clubId: "mci", leagueId: "premier-league", position: "FWD", basePrice: 14.5, attackSkill: 98, defenseSkill: 28, starterChance: 0.97, penaltyTaker: true, initialForm: 9.2 },
  { id: "mbappe", name: "Kylian Mbappe", displayName: "Mbappe", clubId: "rma", leagueId: "la-liga", position: "FWD", basePrice: 13.2, attackSkill: 97, defenseSkill: 30, starterChance: 0.96, penaltyTaker: true, initialForm: 8.9 },
  { id: "isak", name: "Alexander Isak", displayName: "Isak", clubId: "liv", leagueId: "premier-league", position: "FWD", basePrice: 10.2, attackSkill: 90, defenseSkill: 32, starterChance: 0.93, initialForm: 7.4 },
  { id: "lewa", name: "Robert Lewandowski", displayName: "Lewandowski", clubId: "bar", leagueId: "la-liga", position: "FWD", basePrice: 9.5, attackSkill: 91, defenseSkill: 30, starterChance: 0.94, penaltyTaker: true, initialForm: 7.1 },
  { id: "kane", name: "Harry Kane", displayName: "Kane", clubId: "bay", leagueId: "bundesliga", position: "FWD", basePrice: 11.0, attackSkill: 93, defenseSkill: 34, starterChance: 0.95, penaltyTaker: true, initialForm: 7.8 },
  { id: "lautaro", name: "Lautaro Martinez", displayName: "Lautaro", clubId: "int", leagueId: "serie-a", position: "FWD", basePrice: 9.0, attackSkill: 89, defenseSkill: 32, starterChance: 0.94, penaltyTaker: true, initialForm: 7.0 },
];

export const PLAYER_SEED_BY_ID = new Map(EUROPEAN_PLAYERS.map((p) => [p.id, p]));
