import type {
  EuropeanClub,
  EuropeanLeague,
  FantasyPlayerSeed,
  FormationKey,
  ScoringRuleItem,
} from "./fantasy-types";

export const FANTASY_STARTING_BUDGET = 100.0; // $100.0M virtual manager budget
export const MAX_SQUAD_SIZE = 15;
export const MAX_PER_CLUB = 3;

export const POSITION_LIMITS = {
  GK: 2,
  DEF: 5,
  MID: 5,
  FWD: 3,
} as const;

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
  // Premier League (8)
  { id: "ars", name: "Arsenal", shortName: "ARS", leagueId: "premier-league", primaryColor: "#EF0107", secondaryColor: "#FFFFFF", accentColor: "#063672", attackRating: 88, defenseRating: 90 },
  { id: "liv", name: "Liverpool", shortName: "LIV", leagueId: "premier-league", primaryColor: "#C8102E", secondaryColor: "#FFFFFF", accentColor: "#00B2A9", attackRating: 90, defenseRating: 87 },
  { id: "mci", name: "Man City", shortName: "MCI", leagueId: "premier-league", primaryColor: "#6CABDD", secondaryColor: "#FFFFFF", accentColor: "#1C2C5B", attackRating: 91, defenseRating: 86 },
  { id: "che", name: "Chelsea", shortName: "CHE", leagueId: "premier-league", primaryColor: "#034694", secondaryColor: "#FFFFFF", accentColor: "#DBA111", attackRating: 84, defenseRating: 80 },
  { id: "tot", name: "Tottenham", shortName: "TOT", leagueId: "premier-league", primaryColor: "#F8FAFC", secondaryColor: "#132257", accentColor: "#132257", attackRating: 83, defenseRating: 78 },
  { id: "avl", name: "Aston Villa", shortName: "AVL", leagueId: "premier-league", primaryColor: "#670E36", secondaryColor: "#95BFE5", accentColor: "#FEE505", attackRating: 81, defenseRating: 80 },
  { id: "new", name: "Newcastle", shortName: "NEW", leagueId: "premier-league", primaryColor: "#111827", secondaryColor: "#FFFFFF", accentColor: "#41B6E6", attackRating: 82, defenseRating: 81 },
  { id: "mun", name: "Man United", shortName: "MUN", leagueId: "premier-league", primaryColor: "#DA291C", secondaryColor: "#FFFFFF", accentColor: "#FBE122", attackRating: 79, defenseRating: 76 },

  // La Liga (4)
  { id: "rma", name: "Real Madrid", shortName: "RMA", leagueId: "la-liga", primaryColor: "#F8FAFC", secondaryColor: "#FEBE10", accentColor: "#00529F", attackRating: 94, defenseRating: 87 },
  { id: "bar", name: "Barcelona", shortName: "BAR", leagueId: "la-liga", primaryColor: "#A50044", secondaryColor: "#004D98", accentColor: "#EDBB00", attackRating: 92, defenseRating: 85 },
  { id: "atm", name: "Atlético Madrid", shortName: "ATM", leagueId: "la-liga", primaryColor: "#CB3524", secondaryColor: "#FFFFFF", accentColor: "#272E61", attackRating: 83, defenseRating: 88 },
  { id: "ath", name: "Athletic Club", shortName: "ATH", leagueId: "la-liga", primaryColor: "#EE2523", secondaryColor: "#FFFFFF", accentColor: "#111827", attackRating: 78, defenseRating: 82 },

  // Bundesliga (4)
  { id: "bay", name: "Bayern Munich", shortName: "BAY", leagueId: "bundesliga", primaryColor: "#DC052D", secondaryColor: "#FFFFFF", accentColor: "#0066B2", attackRating: 92, defenseRating: 84 },
  { id: "lev", name: "Bayer Leverkusen", shortName: "LEV", leagueId: "bundesliga", primaryColor: "#E32221", secondaryColor: "#111827", accentColor: "#F8FAFC", attackRating: 86, defenseRating: 85 },
  { id: "bvb", name: "Borussia Dortmund", shortName: "BVB", leagueId: "bundesliga", primaryColor: "#FDE100", secondaryColor: "#111827", accentColor: "#111827", attackRating: 84, defenseRating: 79 },
  { id: "rbl", name: "RB Leipzig", shortName: "RBL", leagueId: "bundesliga", primaryColor: "#FFFFFF", secondaryColor: "#DD0741", accentColor: "#001F47", attackRating: 82, defenseRating: 81 },

  // Serie A (4)
  { id: "int", name: "Inter Milan", shortName: "INT", leagueId: "serie-a", primaryColor: "#010E80", secondaryColor: "#111827", accentColor: "#F5C400", attackRating: 87, defenseRating: 89 },
  { id: "acm", name: "AC Milan", shortName: "ACM", leagueId: "serie-a", primaryColor: "#FB090B", secondaryColor: "#111827", accentColor: "#FFFFFF", attackRating: 82, defenseRating: 81 },
  { id: "juv", name: "Juventus", shortName: "JUV", leagueId: "serie-a", primaryColor: "#111827", secondaryColor: "#F8FAFC", accentColor: "#9CA3AF", attackRating: 81, defenseRating: 87 },
  { id: "nap", name: "Napoli", shortName: "NAP", leagueId: "serie-a", primaryColor: "#12A0D7", secondaryColor: "#FFFFFF", accentColor: "#003C82", attackRating: 83, defenseRating: 84 },

  // Ligue 1 (2)
  { id: "psg", name: "Paris SG", shortName: "PSG", leagueId: "ligue-1", primaryColor: "#004170", secondaryColor: "#DA291C", accentColor: "#FFFFFF", attackRating: 89, defenseRating: 84 },
  { id: "mon", name: "AS Monaco", shortName: "MON", leagueId: "ligue-1", primaryColor: "#E51A2E", secondaryColor: "#FFFFFF", accentColor: "#C9A227", attackRating: 80, defenseRating: 78 },

  // Champions & Europe (2)
  { id: "scp", name: "Sporting CP", shortName: "SCP", leagueId: "europe-elite", primaryColor: "#008B48", secondaryColor: "#FFFFFF", accentColor: "#111827", attackRating: 85, defenseRating: 82 },
  { id: "ata", name: "Atalanta", shortName: "ATA", leagueId: "europe-elite", primaryColor: "#1E71B8", secondaryColor: "#111827", accentColor: "#FFFFFF", attackRating: 84, defenseRating: 80 },
];

export const CLUB_BY_ID = new Map(EUROPEAN_CLUBS.map((c) => [c.id, c]));
export const LEAGUE_BY_ID = new Map(EUROPEAN_LEAGUES.map((l) => [l.id, l]));

export const EUROPEAN_PLAYERS: FantasyPlayerSeed[] = [
  // ================= GOALKEEPERS (12) =================
  { id: "raya", name: "David Raya", displayName: "Raya", clubId: "ars", leagueId: "premier-league", position: "GK", basePrice: 5.8, attackSkill: 18, defenseSkill: 91, starterChance: 0.96, initialForm: 5.4 },
  { id: "alisson", name: "Alisson Becker", displayName: "Alisson", clubId: "liv", leagueId: "premier-league", position: "GK", basePrice: 5.7, attackSkill: 15, defenseSkill: 92, starterChance: 0.92, initialForm: 5.1 },
  { id: "courtois", name: "Thibaut Courtois", displayName: "Courtois", clubId: "rma", leagueId: "la-liga", position: "GK", basePrice: 6.0, attackSkill: 12, defenseSkill: 94, starterChance: 0.94, initialForm: 5.6 },
  { id: "oblak", name: "Jan Oblak", displayName: "Oblak", clubId: "atm", leagueId: "la-liga", position: "GK", basePrice: 5.5, attackSkill: 10, defenseSkill: 90, starterChance: 0.95, initialForm: 4.9 },
  { id: "sommer", name: "Yann Sommer", displayName: "Sommer", clubId: "int", leagueId: "serie-a", position: "GK", basePrice: 5.4, attackSkill: 12, defenseSkill: 88, starterChance: 0.94, initialForm: 5.0 },
  { id: "maignan", name: "Mike Maignan", displayName: "Maignan", clubId: "acm", leagueId: "serie-a", position: "GK", basePrice: 5.2, attackSkill: 16, defenseSkill: 87, starterChance: 0.93, initialForm: 4.6 },
  { id: "donnarumma", name: "Gianluigi Donnarumma", displayName: "Donnarumma", clubId: "psg", leagueId: "ligue-1", position: "GK", basePrice: 5.3, attackSkill: 10, defenseSkill: 87, starterChance: 0.92, initialForm: 4.7 },
  { id: "ederson", name: "Ederson", displayName: "Ederson", clubId: "mci", leagueId: "premier-league", position: "GK", basePrice: 5.4, attackSkill: 22, defenseSkill: 85, starterChance: 0.9, initialForm: 4.5 },
  { id: "neuer", name: "Manuel Neuer", displayName: "Neuer", clubId: "bay", leagueId: "bundesliga", position: "GK", basePrice: 5.1, attackSkill: 16, defenseSkill: 86, starterChance: 0.9, initialForm: 4.4 },
  { id: "digregorio", name: "Michele Di Gregorio", displayName: "Di Gregorio", clubId: "juv", leagueId: "serie-a", position: "GK", basePrice: 4.8, attackSkill: 10, defenseSkill: 86, starterChance: 0.92, initialForm: 4.8 },
  { id: "simon", name: "Unai Simón", displayName: "Unai Simón", clubId: "ath", leagueId: "la-liga", position: "GK", basePrice: 4.6, attackSkill: 10, defenseSkill: 84, starterChance: 0.9, initialForm: 4.2 },
  { id: "martinez", name: "Emiliano Martínez", displayName: "Martínez", clubId: "avl", leagueId: "premier-league", position: "GK", basePrice: 4.9, attackSkill: 12, defenseSkill: 85, starterChance: 0.95, initialForm: 4.4 },

  // ================= DEFENDERS (22) =================
  { id: "saliba", name: "William Saliba", displayName: "Saliba", clubId: "ars", leagueId: "premier-league", position: "DEF", basePrice: 6.2, attackSkill: 36, defenseSkill: 92, starterChance: 0.96, initialForm: 5.6 },
  { id: "gabriel", name: "Gabriel Magalhães", displayName: "Gabriel", clubId: "ars", leagueId: "premier-league", position: "DEF", basePrice: 6.4, attackSkill: 48, defenseSkill: 91, starterChance: 0.96, initialForm: 6.0 },
  { id: "trent", name: "Trent Alexander-Arnold", displayName: "Alexander-Arnold", clubId: "liv", leagueId: "premier-league", position: "DEF", basePrice: 7.2, attackSkill: 74, defenseSkill: 80, starterChance: 0.92, initialForm: 6.5 },
  { id: "vandijk", name: "Virgil van Dijk", displayName: "Van Dijk", clubId: "liv", leagueId: "premier-league", position: "DEF", basePrice: 6.5, attackSkill: 46, defenseSkill: 92, starterChance: 0.96, initialForm: 5.8 },
  { id: "gvardiol", name: "Joško Gvardiol", displayName: "Gvardiol", clubId: "mci", leagueId: "premier-league", position: "DEF", basePrice: 6.3, attackSkill: 56, defenseSkill: 86, starterChance: 0.93, initialForm: 5.4 },
  { id: "grimaldo", name: "Alejandro Grimaldo", displayName: "Grimaldo", clubId: "lev", leagueId: "bundesliga", position: "DEF", basePrice: 6.8, attackSkill: 76, defenseSkill: 80, starterChance: 0.95, initialForm: 6.6 },
  { id: "frimpong", name: "Jeremie Frimpong", displayName: "Frimpong", clubId: "lev", leagueId: "bundesliga", position: "DEF", basePrice: 6.4, attackSkill: 73, defenseSkill: 76, starterChance: 0.92, initialForm: 5.9 },
  { id: "hakimi", name: "Achraf Hakimi", displayName: "Hakimi", clubId: "psg", leagueId: "ligue-1", position: "DEF", basePrice: 6.6, attackSkill: 74, defenseSkill: 82, starterChance: 0.94, initialForm: 6.1 },
  { id: "kounde", name: "Jules Koundé", displayName: "Koundé", clubId: "bar", leagueId: "la-liga", position: "DEF", basePrice: 6.0, attackSkill: 55, defenseSkill: 87, starterChance: 0.94, initialForm: 5.3 },
  { id: "cubarsi", name: "Pau Cubarsí", displayName: "Cubarsí", clubId: "bar", leagueId: "la-liga", position: "DEF", basePrice: 4.9, attackSkill: 34, defenseSkill: 85, starterChance: 0.9, initialForm: 4.5 },
  { id: "rudiger", name: "Antonio Rüdiger", displayName: "Rüdiger", clubId: "rma", leagueId: "la-liga", position: "DEF", basePrice: 6.1, attackSkill: 42, defenseSkill: 89, starterChance: 0.94, initialForm: 5.2 },
  { id: "dimarco", name: "Federico Dimarco", displayName: "Dimarco", clubId: "int", leagueId: "serie-a", position: "DEF", basePrice: 6.7, attackSkill: 75, defenseSkill: 84, starterChance: 0.93, initialForm: 6.4 },
  { id: "bastoni", name: "Alessandro Bastoni", displayName: "Bastoni", clubId: "int", leagueId: "serie-a", position: "DEF", basePrice: 5.9, attackSkill: 48, defenseSkill: 90, starterChance: 0.94, initialForm: 5.5 },
  { id: "theohernandez", name: "Theo Hernández", displayName: "Hernández", clubId: "acm", leagueId: "serie-a", position: "DEF", basePrice: 6.1, attackSkill: 69, defenseSkill: 79, starterChance: 0.92, initialForm: 5.3 },
  { id: "davies", name: "Alphonso Davies", displayName: "Davies", clubId: "bay", leagueId: "bundesliga", position: "DEF", basePrice: 5.8, attackSkill: 64, defenseSkill: 81, starterChance: 0.91, initialForm: 5.0 },
  { id: "pedroporro", name: "Pedro Porro", displayName: "Pedro Porro", clubId: "tot", leagueId: "premier-league", position: "DEF", basePrice: 5.5, attackSkill: 66, defenseSkill: 75, starterChance: 0.93, initialForm: 4.8 },
  { id: "cucurella", name: "Marc Cucurella", displayName: "Cucurella", clubId: "che", leagueId: "premier-league", position: "DEF", basePrice: 5.2, attackSkill: 50, defenseSkill: 80, starterChance: 0.91, initialForm: 4.4 },
  { id: "buongiorno", name: "Alessandro Buongiorno", displayName: "Buongiorno", clubId: "nap", leagueId: "serie-a", position: "DEF", basePrice: 4.9, attackSkill: 32, defenseSkill: 86, starterChance: 0.92, initialForm: 4.7 },
  { id: "bremer", name: "Gleison Bremer", displayName: "Bremer", clubId: "juv", leagueId: "serie-a", position: "DEF", basePrice: 5.4, attackSkill: 36, defenseSkill: 88, starterChance: 0.9, initialForm: 5.0 },
  { id: "schlotterbeck", name: "Nico Schlotterbeck", displayName: "Schlotterbeck", clubId: "bvb", leagueId: "bundesliga", position: "DEF", basePrice: 4.8, attackSkill: 38, defenseSkill: 82, starterChance: 0.91, initialForm: 4.3 },
  { id: "hall", name: "Lewis Hall", displayName: "Hall", clubId: "new", leagueId: "premier-league", position: "DEF", basePrice: 4.6, attackSkill: 54, defenseSkill: 78, starterChance: 0.89, initialForm: 4.3 },
  { id: "inacio", name: "Gonçalo Inácio", displayName: "Inácio", clubId: "scp", leagueId: "europe-elite", position: "DEF", basePrice: 4.7, attackSkill: 38, defenseSkill: 84, starterChance: 0.91, initialForm: 4.6 },

  // ================= MIDFIELDERS (24) =================
  { id: "salah", name: "Mohamed Salah", displayName: "Salah", clubId: "liv", leagueId: "premier-league", position: "MID", basePrice: 12.8, attackSkill: 96, defenseSkill: 42, starterChance: 0.97, penaltyTaker: true, initialForm: 8.8 },
  { id: "palmer", name: "Cole Palmer", displayName: "Palmer", clubId: "che", leagueId: "premier-league", position: "MID", basePrice: 10.9, attackSkill: 91, defenseSkill: 38, starterChance: 0.96, penaltyTaker: true, initialForm: 7.9 },
  { id: "saka", name: "Bukayo Saka", displayName: "Saka", clubId: "ars", leagueId: "premier-league", position: "MID", basePrice: 10.4, attackSkill: 89, defenseSkill: 55, starterChance: 0.95, penaltyTaker: true, initialForm: 7.5 },
  { id: "vinicius", name: "Vinícius Júnior", displayName: "Vinícius Jr", clubId: "rma", leagueId: "la-liga", position: "MID", basePrice: 11.8, attackSkill: 94, defenseSkill: 36, starterChance: 0.95, initialForm: 8.2 },
  { id: "bellingham", name: "Jude Bellingham", displayName: "Bellingham", clubId: "rma", leagueId: "la-liga", position: "MID", basePrice: 10.5, attackSkill: 88, defenseSkill: 68, starterChance: 0.95, initialForm: 7.4 },
  { id: "yamal", name: "Lamine Yamal", displayName: "Yamal", clubId: "bar", leagueId: "la-liga", position: "MID", basePrice: 9.8, attackSkill: 90, defenseSkill: 42, starterChance: 0.94, initialForm: 7.6 },
  { id: "raphinha", name: "Raphinha", displayName: "Raphinha", clubId: "bar", leagueId: "la-liga", position: "MID", basePrice: 9.6, attackSkill: 90, defenseSkill: 50, starterChance: 0.94, penaltyTaker: true, initialForm: 7.7 },
  { id: "musiala", name: "Jamal Musiala", displayName: "Musiala", clubId: "bay", leagueId: "bundesliga", position: "MID", basePrice: 9.4, attackSkill: 89, defenseSkill: 48, starterChance: 0.93, initialForm: 7.2 },
  { id: "wirtz", name: "Florian Wirtz", displayName: "Wirtz", clubId: "lev", leagueId: "bundesliga", position: "MID", basePrice: 9.2, attackSkill: 90, defenseSkill: 48, starterChance: 0.94, penaltyTaker: true, initialForm: 7.4 },
  { id: "foden", name: "Phil Foden", displayName: "Foden", clubId: "mci", leagueId: "premier-league", position: "MID", basePrice: 9.1, attackSkill: 87, defenseSkill: 45, starterChance: 0.9, initialForm: 6.7 },
  { id: "bruno", name: "Bruno Fernandes", displayName: "Fernandes", clubId: "mun", leagueId: "premier-league", position: "MID", basePrice: 8.6, attackSkill: 85, defenseSkill: 58, starterChance: 0.96, penaltyTaker: true, initialForm: 6.6 },
  { id: "odegaard", name: "Martin Ødegaard", displayName: "Ødegaard", clubId: "ars", leagueId: "premier-league", position: "MID", basePrice: 8.4, attackSkill: 82, defenseSkill: 56, starterChance: 0.93, initialForm: 6.3 },
  { id: "son", name: "Heung-Min Son", displayName: "Son", clubId: "tot", leagueId: "premier-league", position: "MID", basePrice: 9.3, attackSkill: 88, defenseSkill: 38, starterChance: 0.92, penaltyTaker: true, initialForm: 6.8 },
  { id: "dembele", name: "Ousmane Dembélé", displayName: "Dembélé", clubId: "psg", leagueId: "ligue-1", position: "MID", basePrice: 8.9, attackSkill: 88, defenseSkill: 38, starterChance: 0.91, initialForm: 6.9 },
  { id: "barella", name: "Nicolò Barella", displayName: "Barella", clubId: "int", leagueId: "serie-a", position: "MID", basePrice: 7.4, attackSkill: 73, defenseSkill: 76, starterChance: 0.94, initialForm: 5.7 },
  { id: "pulisic", name: "Christian Pulisic", displayName: "Pulisic", clubId: "acm", leagueId: "serie-a", position: "MID", basePrice: 7.8, attackSkill: 83, defenseSkill: 48, starterChance: 0.93, penaltyTaker: true, initialForm: 6.5 },
  { id: "kvara", name: "Khvicha Kvaratskhelia", displayName: "Kvaratskhelia", clubId: "psg", leagueId: "ligue-1", position: "MID", basePrice: 8.5, attackSkill: 86, defenseSkill: 44, starterChance: 0.9, initialForm: 6.4 },
  { id: "lookman", name: "Ademola Lookman", displayName: "Lookman", clubId: "ata", leagueId: "europe-elite", position: "MID", basePrice: 8.0, attackSkill: 87, defenseSkill: 40, starterChance: 0.91, penaltyTaker: true, initialForm: 6.8 },
  { id: "rogers", name: "Morgan Rogers", displayName: "Rogers", clubId: "avl", leagueId: "premier-league", position: "MID", basePrice: 5.6, attackSkill: 72, defenseSkill: 50, starterChance: 0.92, initialForm: 5.2 },
  { id: "gordon", name: "Anthony Gordon", displayName: "Gordon", clubId: "new", leagueId: "premier-league", position: "MID", basePrice: 7.3, attackSkill: 80, defenseSkill: 52, starterChance: 0.92, initialForm: 5.8 },
  { id: "xavi", name: "Xavi Simons", displayName: "Simons", clubId: "rbl", leagueId: "bundesliga", position: "MID", basePrice: 7.5, attackSkill: 82, defenseSkill: 48, starterChance: 0.92, initialForm: 6.0 },
  { id: "nico", name: "Nico Williams", displayName: "N. Williams", clubId: "ath", leagueId: "la-liga", position: "MID", basePrice: 7.2, attackSkill: 80, defenseSkill: 46, starterChance: 0.91, initialForm: 5.6 },
  { id: "mctominay", name: "Scott McTominay", displayName: "McTominay", clubId: "nap", leagueId: "serie-a", position: "MID", basePrice: 6.2, attackSkill: 74, defenseSkill: 66, starterChance: 0.91, initialForm: 5.3 },
  { id: "brandt", name: "Julian Brandt", displayName: "Brandt", clubId: "bvb", leagueId: "bundesliga", position: "MID", basePrice: 6.6, attackSkill: 76, defenseSkill: 48, starterChance: 0.89, initialForm: 5.2 },

  // ================= FORWARDS (14) =================
  { id: "haaland", name: "Erling Haaland", displayName: "Haaland", clubId: "mci", leagueId: "premier-league", position: "FWD", basePrice: 14.2, attackSkill: 97, defenseSkill: 25, starterChance: 0.96, penaltyTaker: true, initialForm: 8.9 },
  { id: "mbappe", name: "Kylian Mbappé", displayName: "Mbappé", clubId: "rma", leagueId: "la-liga", position: "FWD", basePrice: 13.5, attackSkill: 96, defenseSkill: 24, starterChance: 0.96, penaltyTaker: true, initialForm: 8.6 },
  { id: "kane", name: "Harry Kane", displayName: "Kane", clubId: "bay", leagueId: "bundesliga", position: "FWD", basePrice: 11.9, attackSkill: 95, defenseSkill: 36, starterChance: 0.96, penaltyTaker: true, initialForm: 8.5 },
  { id: "lewandowski", name: "Robert Lewandowski", displayName: "Lewandowski", clubId: "bar", leagueId: "la-liga", position: "FWD", basePrice: 10.6, attackSkill: 92, defenseSkill: 28, starterChance: 0.94, penaltyTaker: true, initialForm: 7.8 },
  { id: "isak", name: "Alexander Isak", displayName: "Isak", clubId: "new", leagueId: "premier-league", position: "FWD", basePrice: 9.1, attackSkill: 89, defenseSkill: 30, starterChance: 0.93, penaltyTaker: true, initialForm: 7.2 },
  { id: "gyokeres", name: "Viktor Gyökeres", displayName: "Gyökeres", clubId: "scp", leagueId: "europe-elite", position: "FWD", basePrice: 9.4, attackSkill: 92, defenseSkill: 32, starterChance: 0.95, penaltyTaker: true, initialForm: 8.0 },
  { id: "lautaro", name: "Lautaro Martínez", displayName: "Lautaro", clubId: "int", leagueId: "serie-a", position: "FWD", basePrice: 9.5, attackSkill: 89, defenseSkill: 36, starterChance: 0.93, penaltyTaker: true, initialForm: 7.0 },
  { id: "watkins", name: "Ollie Watkins", displayName: "Watkins", clubId: "avl", leagueId: "premier-league", position: "FWD", basePrice: 8.8, attackSkill: 86, defenseSkill: 34, starterChance: 0.94, initialForm: 6.7 },
  { id: "griezmann", name: "Antoine Griezmann", displayName: "Griezmann", clubId: "atm", leagueId: "la-liga", position: "FWD", basePrice: 8.7, attackSkill: 84, defenseSkill: 56, starterChance: 0.92, penaltyTaker: true, initialForm: 6.6 },
  { id: "vlahovic", name: "Dušan Vlahović", displayName: "Vlahović", clubId: "juv", leagueId: "serie-a", position: "FWD", basePrice: 7.9, attackSkill: 82, defenseSkill: 28, starterChance: 0.9, penaltyTaker: true, initialForm: 6.0 },
  { id: "retegui", name: "Mateo Retegui", displayName: "Retegui", clubId: "ata", leagueId: "europe-elite", position: "FWD", basePrice: 7.4, attackSkill: 83, defenseSkill: 28, starterChance: 0.91, initialForm: 6.2 },
  { id: "openda", name: "Loïs Openda", displayName: "Openda", clubId: "rbl", leagueId: "bundesliga", position: "FWD", basePrice: 7.6, attackSkill: 82, defenseSkill: 30, starterChance: 0.92, initialForm: 6.1 },
  { id: "guirassy", name: "Serhou Guirassy", displayName: "Guirassy", clubId: "bvb", leagueId: "bundesliga", position: "FWD", basePrice: 7.8, attackSkill: 84, defenseSkill: 28, starterChance: 0.9, penaltyTaker: true, initialForm: 6.3 },
  { id: "lukaku", name: "Romelu Lukaku", displayName: "Lukaku", clubId: "nap", leagueId: "serie-a", position: "FWD", basePrice: 7.5, attackSkill: 81, defenseSkill: 28, starterChance: 0.92, penaltyTaker: true, initialForm: 5.9 },
  { id: "balogun", name: "Folarin Balogun", displayName: "Balogun", clubId: "mon", leagueId: "ligue-1", position: "FWD", basePrice: 5.6, attackSkill: 74, defenseSkill: 26, starterChance: 0.85, initialForm: 4.8 },
  { id: "hojlund", name: "Rasmus Højlund", displayName: "Højlund", clubId: "mun", leagueId: "premier-league", position: "FWD", basePrice: 5.8, attackSkill: 75, defenseSkill: 28, starterChance: 0.84, initialForm: 4.6 },
  { id: "delap", name: "Liam Delap", displayName: "Delap", clubId: "che", leagueId: "premier-league", position: "FWD", basePrice: 5.2, attackSkill: 72, defenseSkill: 26, starterChance: 0.8, initialForm: 4.5 },
  { id: "embolo", name: "Breel Embolo", displayName: "Embolo", clubId: "mon", leagueId: "ligue-1", position: "FWD", basePrice: 5.0, attackSkill: 71, defenseSkill: 28, starterChance: 0.82, initialForm: 4.3 },
];

export const PLAYER_SEED_BY_ID = new Map(EUROPEAN_PLAYERS.map((p) => [p.id, p]));
