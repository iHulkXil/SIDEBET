import fs from "fs";
import path from "path";
import {
  creditUserBalanceUsd,
  debitUserBalanceUsd,
  getUserLedgerSummary,
  roundUsd,
  type LedgerSummary,
} from "./balance-ledger";

import {
  clampDecimalOdds,
  type EventStatus,
  type LegStatus,
  type MarketKey,
  type OddsProviderName,
  type SportCategory,
  type SportsEvent,
  type SportsMarket,
  type SportsOutcome,
  type TicketStatus,
} from "./sportsbook-types";
import {
  getVirtualEventById,
  getVirtualSportEvents,
  isVirtualEventId,
} from "./virtual-sports";

export {
  clampDecimalOdds,
  type EventStatus,
  type LegStatus,
  type MarketKey,
  type OddsProviderName,
  type SportCategory,
  type SportsEvent,
  type SportsMarket,
  type SportsOutcome,
  type TicketStatus,
};

export interface SportsTicketLeg {
  legId: string;
  eventId: string;
  sport: SportCategory;
  leagueTitle: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  marketKey: MarketKey;
  marketLabel: string;
  outcomeId: string;
  selectionName: string;
  selectionLabel: string;
  point?: number;
  odds: number;
  status: LegStatus;
  scoreSnapshot?: {
    home: number;
    away: number;
  };
  eventStatusDetail?: string;
}

export interface SportsTicket {
  id: string;
  userId: string;
  mode: "single" | "multi";
  stakeUsd: number;
  totalOdds: number;
  potentialPayoutUsd: number;
  payoutUsd: number;
  status: TicketStatus;
  legs: SportsTicketLeg[];
  createdAt: string;
  settledAt?: string;
  settledBy?: "auto_scores_engine";
}

interface LeagueMapping {
  sport: SportCategory;
  oddsApiKey: string;
  espnSport: string;
  espnLeague: string;
  leagueId: string;
  leagueTitle: string;
  supportsDraw: boolean;
  defaultTotalLine: number;
  defaultSpreadLine: number;
}

const LEAGUE_MAPPINGS: LeagueMapping[] = [
  {
    sport: "football",
    oddsApiKey: "soccer_epl",
    espnSport: "soccer",
    espnLeague: "eng.1",
    leagueId: "eng.1",
    leagueTitle: "Premier League",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_uefa_champs_league",
    espnSport: "soccer",
    espnLeague: "uefa.champions",
    leagueId: "uefa.champions",
    leagueTitle: "UEFA Champions League",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_spain_la_liga",
    espnSport: "soccer",
    espnLeague: "esp.1",
    leagueId: "esp.1",
    leagueTitle: "La Liga",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_italy_serie_a",
    espnSport: "soccer",
    espnLeague: "ita.1",
    leagueId: "ita.1",
    leagueTitle: "Serie A",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_germany_bundesliga",
    espnSport: "soccer",
    espnLeague: "ger.1",
    leagueId: "ger.1",
    leagueTitle: "Bundesliga",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_france_ligue_one",
    espnSport: "soccer",
    espnLeague: "fra.1",
    leagueId: "fra.1",
    leagueTitle: "Ligue 1",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_uefa_europa_league",
    espnSport: "soccer",
    espnLeague: "uefa.europa",
    leagueId: "uefa.europa",
    leagueTitle: "UEFA Europa League",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_efl_champ",
    espnSport: "soccer",
    espnLeague: "eng.2",
    leagueId: "eng.2",
    leagueTitle: "EFL Championship",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_netherlands_eredivisie",
    espnSport: "soccer",
    espnLeague: "ned.1",
    leagueId: "ned.1",
    leagueTitle: "Eredivisie",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_portugal_primeira_liga",
    espnSport: "soccer",
    espnLeague: "por.1",
    leagueId: "por.1",
    leagueTitle: "Liga Portugal",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_usa_mls",
    espnSport: "soccer",
    espnLeague: "usa.1",
    leagueId: "usa.1",
    leagueTitle: "MLS",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_saudi_pro_league",
    espnSport: "soccer",
    espnLeague: "ksa.1",
    leagueId: "ksa.1",
    leagueTitle: "Saudi Pro League",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_turkey_super_league",
    espnSport: "soccer",
    espnLeague: "tur.1",
    leagueId: "tur.1",
    leagueTitle: "Süper Lig",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "football",
    oddsApiKey: "soccer_africa_cup_of_nations",
    espnSport: "soccer",
    espnLeague: "caf.nations",
    leagueId: "caf.nations",
    leagueTitle: "AFCON",
    supportsDraw: true,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -0.5,
  },
  {
    sport: "basketball",
    oddsApiKey: "basketball_nba",
    espnSport: "basketball",
    espnLeague: "nba",
    leagueId: "nba",
    leagueTitle: "NBA",
    supportsDraw: false,
    defaultTotalLine: 224.5,
    defaultSpreadLine: -4.5,
  },
  {
    sport: "basketball",
    oddsApiKey: "basketball_ncaab",
    espnSport: "basketball",
    espnLeague: "mens-college-basketball",
    leagueId: "ncaab",
    leagueTitle: "NCAAB",
    supportsDraw: false,
    defaultTotalLine: 142.5,
    defaultSpreadLine: -4.5,
  },
  {
    sport: "basketball",
    oddsApiKey: "basketball_wnba",
    espnSport: "basketball",
    espnLeague: "wnba",
    leagueId: "wnba",
    leagueTitle: "WNBA",
    supportsDraw: false,
    defaultTotalLine: 162.5,
    defaultSpreadLine: -3.5,
  },
  {
    sport: "tennis",
    oddsApiKey: "tennis_atp",
    espnSport: "tennis",
    espnLeague: "atp",
    leagueId: "atp",
    leagueTitle: "ATP Tour",
    supportsDraw: false,
    defaultTotalLine: 22.5,
    defaultSpreadLine: -2.5,
  },
  {
    sport: "tennis",
    oddsApiKey: "tennis_wta",
    espnSport: "tennis",
    espnLeague: "wta",
    leagueId: "wta",
    leagueTitle: "WTA Tour",
    supportsDraw: false,
    defaultTotalLine: 21.5,
    defaultSpreadLine: -2.5,
  },
  {
    sport: "mma",
    oddsApiKey: "mma_mixed_martial_arts",
    espnSport: "mma",
    espnLeague: "ufc",
    leagueId: "ufc",
    leagueTitle: "UFC",
    supportsDraw: false,
    defaultTotalLine: 2.5,
    defaultSpreadLine: -3.5,
  },
  {
    sport: "nfl",
    oddsApiKey: "americanfootball_nfl",
    espnSport: "football",
    espnLeague: "nfl",
    leagueId: "nfl",
    leagueTitle: "NFL",
    supportsDraw: false,
    defaultTotalLine: 45.5,
    defaultSpreadLine: -3.5,
  },
  {
    sport: "cfb",
    oddsApiKey: "americanfootball_ncaaf",
    espnSport: "football",
    espnLeague: "college-football",
    leagueId: "ncaaf",
    leagueTitle: "College Football (NCAAF)",
    supportsDraw: false,
    defaultTotalLine: 51.5,
    defaultSpreadLine: -6.5,
  },
  {
    sport: "baseball",
    oddsApiKey: "baseball_mlb",
    espnSport: "baseball",
    espnLeague: "mlb",
    leagueId: "mlb",
    leagueTitle: "MLB",
    supportsDraw: false,
    defaultTotalLine: 8.5,
    defaultSpreadLine: -1.5,
  },
  {
    sport: "hockey",
    oddsApiKey: "icehockey_nhl",
    espnSport: "hockey",
    espnLeague: "nhl",
    leagueId: "nhl",
    leagueTitle: "NHL",
    supportsDraw: false,
    defaultTotalLine: 6.5,
    defaultSpreadLine: -1.5,
  },
  {
    sport: "rugby",
    oddsApiKey: "rugbyunion_international",
    espnSport: "rugby",
    espnLeague: "267979",
    leagueId: "rugby.intl",
    leagueTitle: "Rugby Union",
    supportsDraw: false,
    defaultTotalLine: 44.5,
    defaultSpreadLine: -5.5,
  },
];

const ALL_SPORTS: SportCategory[] = [
  "football",
  "eafc27",
  "basketball",
  "nba2k",
  "tennis",
  "mma",
  "nfl",
  "cfb",
  "baseball",
  "hockey",
  "rugby",
];

const DATA_DIR = path.resolve(process.cwd(), ".data");
const EVENTS_ARCHIVE_FILE = path.join(DATA_DIR, "sidebet_sportsbook_events.json");
const TICKETS_FILE = path.join(DATA_DIR, "sidebet_sportsbook_tickets.json");

const ODDS_CACHE_TTL_MS = 60_000;
const SCORES_CACHE_TTL_MS = 30_000;
const ACTIVE_SPORTS_TTL_MS = 15 * 60_000;

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const sportEventsCache = new Map<SportCategory, CacheEntry<SportsEvent[]>>();
const inFlightSportFetches = new Map<SportCategory, Promise<SportsEvent[]>>();
let activeOddsApiTennisKeysCache: CacheEntry<string[]> | null = null;
let autoSettlerStarted = false;
let settleInFlight: Promise<number> | null = null;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadArchivedEvents(): Record<string, SportsEvent> {
  try {
    if (fs.existsSync(EVENTS_ARCHIVE_FILE)) {
      const raw = fs.readFileSync(EVENTS_ARCHIVE_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed as Record<string, SportsEvent>;
      }
    }
  } catch (err) {
    console.warn("Failed to read sidebet_sportsbook_events.json:", err);
  }
  return {};
}

function saveArchivedEvents(map: Record<string, SportsEvent>): void {
  try {
    ensureDataDir();
    // Keep at most the most recent 800 events to keep JSON compact
    const entries = Object.entries(map);
    const trimmed =
      entries.length > 800
        ? Object.fromEntries(
            entries
              .sort((a, b) => (b[1].updatedAt || "").localeCompare(a[1].updatedAt || ""))
              .slice(0, 800),
          )
        : map;
    fs.writeFileSync(EVENTS_ARCHIVE_FILE, JSON.stringify(trimmed, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to write sidebet_sportsbook_events.json:", err);
  }
}

function upsertArchivedEvents(events: SportsEvent[]): void {
  if (!events.length) return;
  const archive = loadArchivedEvents();
  for (const ev of events) {
    const prev = archive[ev.id];
    // Preserve previous score or finished status if an upstream feed drops score temporarily
    archive[ev.id] = {
      ...prev,
      ...ev,
      score: ev.score ?? prev?.score,
      winnerSide: ev.winnerSide ?? prev?.winnerSide,
      markets: ev.markets.length > 0 ? ev.markets : (prev?.markets ?? []),
    };
  }
  saveArchivedEvents(archive);
}

function loadTickets(): SportsTicket[] {
  try {
    if (fs.existsSync(TICKETS_FILE)) {
      const raw = fs.readFileSync(TICKETS_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed as SportsTicket[];
      }
    }
  } catch (err) {
    console.warn("Failed to read sidebet_sportsbook_tickets.json:", err);
  }
  return [];
}

function saveTickets(tickets: SportsTicket[]): void {
  try {
    ensureDataDir();
    fs.writeFileSync(TICKETS_FILE, JSON.stringify(tickets.slice(0, 5000), null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to write sidebet_sportsbook_tickets.json:", err);
  }
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededFloat(seedStr: string, salt: number): number {
  const h = hashSeed(`${seedStr}:${salt}`);
  return (h % 10000) / 10000;
}

function americanToDecimal(american: unknown): number | null {
  const num = typeof american === "string" ? Number(american.replace("+", "")) : Number(american);
  if (!Number.isFinite(num) || num === 0) return null;
  if (num > 0) return clampDecimalOdds(1 + num / 100);
  return clampDecimalOdds(1 + 100 / Math.abs(num));
}

function formatShortTeamName(name: string, abbr?: string): string {
  if (abbr && abbr.trim().length >= 2 && abbr.trim().length <= 5) {
    return abbr.trim().toUpperCase();
  }
  const clean = name.replace(/[^a-zA-Z0-9\s]/g, " ").trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0].slice(0, 2) + words[1].slice(0, 2)).toUpperCase();
  }
  return clean.slice(0, 3).toUpperCase() || "TBD";
}

function formatPointDisplay(point: number): string {
  return point > 0 ? `+${point}` : `${point}`;
}

function getTotalsLabel(sport: SportCategory): string {
  if (sport === "football" || sport === "eafc27" || sport === "hockey") return "Total Goals (O/U)";
  if (sport === "baseball") return "Total Runs (O/U)";
  if (sport === "basketball" || sport === "nba2k") return "Total Points (O/U)";
  return "Total Points / Games";
}

function getSpreadsLabel(sport: SportCategory): string {
  if (sport === "football" || sport === "eafc27") return "Asian Handicap";
  if (sport === "baseball") return "Run Line";
  if (sport === "hockey") return "Puck Line";
  return "Point Spread";
}

function appendDerivedMarkets(
  baseMarkets: SportsMarket[],
  seedId: string,
  homeTeam: string,
  awayTeam: string,
  homeShort: string,
  awayShort: string,
  mapping: LeagueMapping,
): SportsMarket[] {
  const existingKeys = new Set(baseMarkets.map((m) => m.key));
  const out = [...baseMarkets];
  const h2h = baseMarkets.find((m) => m.key === "h2h");
  const homeOut = h2h?.outcomes.find((o) => o.id === "h2h:home");
  const drawOut = h2h?.outcomes.find((o) => o.id === "h2h:draw");
  const awayOut = h2h?.outcomes.find((o) => o.id === "h2h:away");

  const pHRaw = homeOut ? 1 / homeOut.price : 0.42;
  const pDRaw = drawOut ? 1 / drawOut.price : 0;
  const pARaw = awayOut ? 1 / awayOut.price : 0.32;
  const pSum = Math.max(0.01, pHRaw + pDRaw + pARaw);
  const pH = pHRaw / pSum;
  const pD = pDRaw / pSum;
  const pA = pARaw / pSum;
  const overround = 1.055;

  if (mapping.supportsDraw && !existingKeys.has("double_chance")) {
    out.push({
      key: "double_chance",
      label: "Double Chance",
      outcomes: [
        {
          id: "dc:1x",
          name: `${homeTeam} or Draw`,
          label: "1X",
          price: clampDecimalOdds(1 / (Math.min(0.96, pH + pD) * overround)),
        },
        {
          id: "dc:12",
          name: `${homeTeam} or ${awayTeam}`,
          label: "12",
          price: clampDecimalOdds(1 / (Math.min(0.96, pH + pA) * overround)),
        },
        {
          id: "dc:x2",
          name: `Draw or ${awayTeam}`,
          label: "X2",
          price: clampDecimalOdds(1 / (Math.min(0.96, pD + pA) * overround)),
        },
      ],
    });
  }

  if (
    (mapping.sport === "football" || mapping.sport === "hockey") &&
    !existingKeys.has("btts")
  ) {
    const bttsSwing = (seededFloat(seedId, 11) - 0.5) * 0.24;
    const pYes = mapping.sport === "hockey" ? 0.68 + bttsSwing * 0.4 : 0.52 + bttsSwing;
    const clampedYes = Math.min(0.84, Math.max(0.28, pYes));
    out.push({
      key: "btts",
      label: "Both Teams to Score",
      outcomes: [
        {
          id: "btts:yes",
          name: "Both Score (Yes)",
          label: "GG",
          price: clampDecimalOdds(1 / (clampedYes * overround)),
        },
        {
          id: "btts:no",
          name: "Both Score (No)",
          label: "NG",
          price: clampDecimalOdds(1 / ((1 - clampedYes) * overround)),
        },
      ],
    });
  }

  if (mapping.supportsDraw && !existingKeys.has("draw_no_bet")) {
    const dnbSum = Math.max(0.05, pH + pA);
    out.push({
      key: "draw_no_bet",
      label: "Draw No Bet",
      outcomes: [
        {
          id: "dnb:home",
          name: `${homeTeam} (DNB)`,
          label: homeShort,
          price: clampDecimalOdds(1 / ((pH / dnbSum) * 1.05)),
        },
        {
          id: "dnb:away",
          name: `${awayTeam} (DNB)`,
          label: awayShort,
          price: clampDecimalOdds(1 / ((pA / dnbSum) * 1.05)),
        },
      ],
    });
  }

  if (!existingKeys.has("odd_even")) {
    const oeSwing = (seededFloat(seedId, 17) - 0.5) * 0.1;
    out.push({
      key: "odd_even",
      label: "Total Odd / Even",
      outcomes: [
        {
          id: "oe:odd",
          name: "Odd Total",
          label: "Odd",
          price: clampDecimalOdds(1.91 + oeSwing),
        },
        {
          id: "oe:even",
          name: "Even Total",
          label: "Even",
          price: clampDecimalOdds(1.89 - oeSwing),
        },
      ],
    });
  }

  return out;
}

function buildSyntheticMarkets(
  seedId: string,
  homeTeam: string,
  awayTeam: string,
  homeShort: string,
  awayShort: string,
  mapping: LeagueMapping,
  oddsHint?: {
    homeMoneyline?: number | null;
    awayMoneyline?: number | null;
    drawMoneyline?: number | null;
    overUnder?: number | null;
    spread?: number | null;
    homeFavorite?: boolean;
  },
): SportsMarket[] {
  const r = seededFloat(seedId, 1);
  // Realistic balanced probabilities with 5% bookmaker margin
  const pHomeBase = 0.28 + r * 0.44;
  const pDrawBase = mapping.supportsDraw ? 0.24 + seededFloat(seedId, 2) * 0.08 : 0;
  const pAwayBase = Math.max(0.14, 1 - pHomeBase - pDrawBase);
  const sum = pHomeBase + pDrawBase + pAwayBase;
  const overround = 1.055;

  const fallbackHome = clampDecimalOdds(1 / ((pHomeBase / sum) * overround));
  const fallbackAway = clampDecimalOdds(1 / ((pAwayBase / sum) * overround));
  const fallbackDraw = mapping.supportsDraw
    ? clampDecimalOdds(1 / ((pDrawBase / sum) * overround))
    : null;

  const homePrice = oddsHint?.homeMoneyline ?? fallbackHome;
  const awayPrice = oddsHint?.awayMoneyline ?? fallbackAway;
  const drawPrice = mapping.supportsDraw ? (oddsHint?.drawMoneyline ?? fallbackDraw ?? 3.3) : null;

  const h2hOutcomes: SportsOutcome[] = [
    { id: "h2h:home", name: homeTeam, label: "1", price: homePrice },
  ];
  if (mapping.supportsDraw && drawPrice !== null) {
    h2hOutcomes.push({ id: "h2h:draw", name: "Draw", label: "X", price: drawPrice });
  }
  h2hOutcomes.push({ id: "h2h:away", name: awayTeam, label: "2", price: awayPrice });

  const totalLine =
    oddsHint?.overUnder && Number.isFinite(oddsHint.overUnder) && oddsHint.overUnder > 0
      ? Number(oddsHint.overUnder.toFixed(1))
      : mapping.defaultTotalLine;

  const overSwing = (seededFloat(seedId, 3) - 0.5) * 0.22;
  const overPrice = clampDecimalOdds(1.88 + overSwing);
  const underPrice = clampDecimalOdds(1.92 - overSwing);

  const rawSpread =
    oddsHint?.spread && Number.isFinite(oddsHint.spread) && oddsHint.spread !== 0
      ? Number(oddsHint.spread.toFixed(1))
      : homePrice <= awayPrice
      ? mapping.defaultSpreadLine
      : Math.abs(mapping.defaultSpreadLine);

  const homeSpread = oddsHint?.spread
    ? oddsHint.homeFavorite === false
      ? Math.abs(rawSpread)
      : -Math.abs(rawSpread)
    : rawSpread;
  const awaySpread = Number((-homeSpread).toFixed(1));
  const spreadSwing = (seededFloat(seedId, 4) - 0.5) * 0.16;

  const base: SportsMarket[] = [
    {
      key: "h2h",
      label: mapping.supportsDraw ? "1X2 Full Time" : "Match Winner",
      outcomes: h2hOutcomes,
    },
    {
      key: "totals",
      label: getTotalsLabel(mapping.sport),
      outcomes: [
        {
          id: `totals:over:${totalLine}`,
          name: "Over",
          label: `O ${totalLine}`,
          price: overPrice,
          point: totalLine,
        },
        {
          id: `totals:under:${totalLine}`,
          name: "Under",
          label: `U ${totalLine}`,
          price: underPrice,
          point: totalLine,
        },
      ],
    },
    {
      key: "spreads",
      label: getSpreadsLabel(mapping.sport),
      outcomes: [
        {
          id: `spreads:home:${homeSpread}`,
          name: homeTeam,
          label: `${homeShort} ${formatPointDisplay(homeSpread)}`,
          price: clampDecimalOdds(1.9 + spreadSwing),
          point: homeSpread,
        },
        {
          id: `spreads:away:${awaySpread}`,
          name: awayTeam,
          label: `${awayShort} ${formatPointDisplay(awaySpread)}`,
          price: clampDecimalOdds(1.9 - spreadSwing),
          point: awaySpread,
        },
      ],
    },
  ];

  return appendDerivedMarkets(base, seedId, homeTeam, awayTeam, homeShort, awayShort, mapping);
}

function dateYyyymmdd(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseEspnCompetition(
  comp: any,
  mapping: LeagueMapping,
  fallbackId: string,
  fallbackDate: string,
  leagueLabelOverride?: string,
): SportsEvent | null {
  const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
  if (competitors.length < 2) return null;

  const homeComp =
    competitors.find((c: any) => c?.homeAway === "home") ?? competitors[0];
  const awayComp =
    competitors.find((c: any) => c?.homeAway === "away") ?? competitors[1];

  const homeTeam = (
    homeComp?.team?.displayName ||
    homeComp?.team?.shortDisplayName ||
    homeComp?.athlete?.displayName ||
    homeComp?.athlete?.shortName ||
    homeComp?.roster?.displayName ||
    ""
  ).trim();
  const awayTeam = (
    awayComp?.team?.displayName ||
    awayComp?.team?.shortDisplayName ||
    awayComp?.athlete?.displayName ||
    awayComp?.athlete?.shortName ||
    awayComp?.roster?.displayName ||
    ""
  ).trim();

  if (
    !homeTeam ||
    !awayTeam ||
    homeTeam.toUpperCase() === "TBD" ||
    awayTeam.toUpperCase() === "TBD"
  ) {
    return null;
  }

  const homeShort = formatShortTeamName(homeTeam, homeComp?.team?.abbreviation);
  const awayShort = formatShortTeamName(awayTeam, awayComp?.team?.abbreviation);

  const state = comp?.status?.type?.state;
  const completed = Boolean(comp?.status?.type?.completed);
  const statusName = String(comp?.status?.type?.name || "");
  let status: EventStatus = "upcoming";
  if (statusName.includes("POSTPONED") || statusName.includes("CANCELED")) {
    status = "postponed";
  } else if (completed || state === "post") {
    status = "finished";
  } else if (state === "in") {
    status = "live";
  }

  const commenceTime = comp?.date || fallbackDate || new Date().toISOString();
  const shortDetail = String(comp?.status?.type?.shortDetail || "").trim();
  const displayClock = String(comp?.status?.displayClock || "").trim();
  let statusDetail = shortDetail || displayClock || "";
  if (status === "upcoming" && !statusDetail) {
    statusDetail = new Date(commenceTime).toISOString().slice(11, 16) + " UTC";
  } else if (status === "finished" && !statusDetail) {
    statusDetail = "Final";
  } else if (status === "live" && !statusDetail) {
    statusDetail = "LIVE";
  }

  const homeScoreRaw = Number(homeComp?.score);
  const awayScoreRaw = Number(awayComp?.score);
  const hasNumericScores =
    Number.isFinite(homeScoreRaw) &&
    Number.isFinite(awayScoreRaw) &&
    (status === "live" || status === "finished");

  let score: { home: number; away: number } | undefined = hasNumericScores
    ? { home: homeScoreRaw, away: awayScoreRaw }
    : undefined;

  let winnerSide: "home" | "away" | "draw" | undefined;
  if (status === "finished") {
    if (homeComp?.winner === true) winnerSide = "home";
    else if (awayComp?.winner === true) winnerSide = "away";
    else if (score) {
      if (score.home > score.away) winnerSide = "home";
      else if (score.away > score.home) winnerSide = "away";
      else winnerSide = "draw";
    }

    // For Tennis / MMA where ESPN sometimes omits numeric score on winner objects
    if (!score && winnerSide) {
      score =
        winnerSide === "home"
          ? { home: 1, away: 0 }
          : winnerSide === "away"
          ? { home: 0, away: 1 }
          : { home: 0, away: 0 };
    }
  }

  const espnOdds = Array.isArray(comp?.odds) && comp.odds.length > 0 ? comp.odds[0] : null;
  const homeMl = americanToDecimal(espnOdds?.homeTeamOdds?.moneyLine);
  const awayMl = americanToDecimal(espnOdds?.awayTeamOdds?.moneyLine);
  const drawMl = americanToDecimal(espnOdds?.drawOdds?.moneyLine);
  const overUnder = Number.isFinite(Number(espnOdds?.overUnder))
    ? Number(espnOdds.overUnder)
    : null;
  const spread = Number.isFinite(Number(espnOdds?.spread)) ? Number(espnOdds.spread) : null;
  const homeFavorite =
    typeof espnOdds?.homeTeamOdds?.favorite === "boolean"
      ? espnOdds.homeTeamOdds.favorite
      : undefined;

  const eventId = `espn_${mapping.leagueId}_${String(comp?.id || fallbackId)}`;
  const markets = buildSyntheticMarkets(
    eventId,
    homeTeam,
    awayTeam,
    homeShort,
    awayShort,
    mapping,
    {
      homeMoneyline: homeMl,
      awayMoneyline: awayMl,
      drawMoneyline: drawMl,
      overUnder,
      spread,
      homeFavorite,
    },
  );

  return {
    id: eventId,
    provider: "espn_public_live",
    sport: mapping.sport,
    sportKey: mapping.oddsApiKey,
    leagueId: mapping.leagueId,
    leagueTitle: leagueLabelOverride || mapping.leagueTitle,
    homeTeam,
    awayTeam,
    homeShort,
    awayShort,
    commenceTime,
    status,
    statusDetail,
    score,
    winnerSide,
    markets,
    updatedAt: new Date().toISOString(),
  };
}

async function fetchEspnLeagueEvents(mapping: LeagueMapping): Promise<SportsEvent[]> {
  const baseUrl = `https://site.api.espn.com/apis/site/v2/sports/${mapping.espnSport}/${mapping.espnLeague}/scoreboard`;

  // ESPN rejects hyphenated date ranges on some scoreboards; query default + single-day offsets
  const urls: string[] = [baseUrl];
  if (mapping.sport === "football") {
    for (const offset of [0, 1, 2, 4, 5, 6]) {
      urls.push(`${baseUrl}?dates=${dateYyyymmdd(offset)}`);
    }
  } else if (mapping.sport === "basketball" || mapping.sport === "baseball" || mapping.sport === "hockey") {
    for (const offset of [0, 1, 2]) {
      urls.push(`${baseUrl}?dates=${dateYyyymmdd(offset)}`);
    }
  }

  const payloads = await Promise.all(urls.map((u) => fetchJsonWithTimeout<any>(u, 8000)));
  const resultsById = new Map<string, SportsEvent>();

  for (const data of payloads) {
    if (!data || !Array.isArray(data.events)) continue;

    for (const ev of data.events) {
      const tournamentName =
        typeof ev?.name === "string" && mapping.sport === "tennis"
          ? ev.name
          : undefined;

      if (Array.isArray(ev?.groupings) && ev.groupings.length > 0) {
        for (const group of ev.groupings) {
          const comps = Array.isArray(group?.competitions) ? group.competitions : [];
          for (const comp of comps) {
            const parsed = parseEspnCompetition(
              comp,
              mapping,
              String(ev?.id || comp?.id || Math.random()),
              ev?.date,
              tournamentName ? `${mapping.leagueTitle} · ${tournamentName}` : undefined,
            );
            if (parsed) resultsById.set(parsed.id, parsed);
          }
        }
      } else if (Array.isArray(ev?.competitions)) {
        for (const comp of ev.competitions) {
          const parsed = parseEspnCompetition(
            comp,
            mapping,
            String(ev?.id || comp?.id || Math.random()),
            ev?.date,
          );
          if (parsed) resultsById.set(parsed.id, parsed);
        }
      }
    }
  }

  // Cap per league cleanly so the UI stays fast
  return Array.from(resultsById.values()).slice(0, 28);
}

async function resolveOddsApiSportKeys(sport: SportCategory): Promise<LeagueMapping[]> {
  const baseMappings = LEAGUE_MAPPINGS.filter((m) => m.sport === sport);
  if (sport !== "tennis") return baseMappings;

  const apiKey = process.env.THE_ODDS_API_KEY?.trim();
  if (!apiKey) return baseMappings;

  let activeKeys: string[] | null =
    activeOddsApiTennisKeysCache && activeOddsApiTennisKeysCache.expiresAt > Date.now()
      ? activeOddsApiTennisKeysCache.data
      : null;

  if (!activeKeys) {
    const sportsList = await fetchJsonWithTimeout<any[]>(
      `https://api.the-odds-api.com/v4/sports/?apiKey=${encodeURIComponent(apiKey)}`,
      6000,
    );
    if (Array.isArray(sportsList)) {
      activeKeys = sportsList
        .filter(
          (s) =>
            s?.active &&
            typeof s?.key === "string" &&
            (s.key.startsWith("tennis_atp_") || s.key.startsWith("tennis_wta_")),
        )
        .map((s) => String(s.key))
        .slice(0, 2);
      activeOddsApiTennisKeysCache = {
        expiresAt: Date.now() + ACTIVE_SPORTS_TTL_MS,
        data: activeKeys,
      };
    }
  }

  if (!activeKeys || activeKeys.length === 0) return baseMappings;

  return activeKeys.map((key) => ({
    sport: "tennis",
    oddsApiKey: key,
    espnSport: "tennis",
    espnLeague: key.includes("wta") ? "wta" : "atp",
    leagueId: key,
    leagueTitle: key.includes("wta") ? "WTA Tour" : "ATP Tour",
    supportsDraw: false,
    defaultTotalLine: 22.5,
    defaultSpreadLine: -2.5,
  }));
}

function normalizeOddsApiMarkets(
  rawEvent: any,
  mapping: LeagueMapping,
  homeShort: string,
  awayShort: string,
): SportsMarket[] {
  const bookmakers = Array.isArray(rawEvent?.bookmakers) ? rawEvent.bookmakers : [];
  if (bookmakers.length === 0) {
    return buildSyntheticMarkets(
      `oddsapi_${rawEvent?.id}`,
      rawEvent.home_team,
      rawEvent.away_team,
      homeShort,
      awayShort,
      mapping,
    );
  }

  // Pick the first bookmaker with the fullest markets
  const sortedBooks = [...bookmakers].sort(
    (a, b) => (b?.markets?.length ?? 0) - (a?.markets?.length ?? 0),
  );
  const marketMap = new Map<MarketKey, SportsMarket>();

  for (const book of sortedBooks) {
    const rawMarkets = Array.isArray(book?.markets) ? book.markets : [];
    for (const rm of rawMarkets) {
      const mKey = rm?.key as MarketKey;
      if (mKey !== "h2h" && mKey !== "totals" && mKey !== "spreads") continue;
      if (marketMap.has(mKey)) continue;

      const rawOutcomes = Array.isArray(rm?.outcomes) ? rm.outcomes : [];
      if (rawOutcomes.length < 2) continue;

      if (mKey === "h2h") {
        const homeOut = rawOutcomes.find((o: any) => o.name === rawEvent.home_team);
        const awayOut = rawOutcomes.find((o: any) => o.name === rawEvent.away_team);
        const drawOut = rawOutcomes.find((o: any) => String(o.name).toLowerCase() === "draw");
        if (!homeOut || !awayOut) continue;

        const outcomes: SportsOutcome[] = [
          {
            id: "h2h:home",
            name: rawEvent.home_team,
            label: "1",
            price: clampDecimalOdds(Number(homeOut.price)),
          },
        ];
        if (mapping.supportsDraw && drawOut) {
          outcomes.push({
            id: "h2h:draw",
            name: "Draw",
            label: "X",
            price: clampDecimalOdds(Number(drawOut.price)),
          });
        }
        outcomes.push({
          id: "h2h:away",
          name: rawEvent.away_team,
          label: "2",
          price: clampDecimalOdds(Number(awayOut.price)),
        });

        marketMap.set("h2h", {
          key: "h2h",
          label: mapping.supportsDraw ? "1X2 Full Time" : "Match Winner",
          outcomes,
        });
      } else if (mKey === "totals") {
        const overOut = rawOutcomes.find((o: any) => String(o.name).toLowerCase() === "over");
        const underOut = rawOutcomes.find((o: any) => String(o.name).toLowerCase() === "under");
        if (!overOut || !underOut) continue;
        const pt = Number(overOut.point ?? mapping.defaultTotalLine);

        marketMap.set("totals", {
          key: "totals",
          label: getTotalsLabel(mapping.sport),
          outcomes: [
            {
              id: `totals:over:${pt}`,
              name: "Over",
              label: `O ${pt}`,
              price: clampDecimalOdds(Number(overOut.price)),
              point: pt,
            },
            {
              id: `totals:under:${pt}`,
              name: "Under",
              label: `U ${pt}`,
              price: clampDecimalOdds(Number(underOut.price)),
              point: pt,
            },
          ],
        });
      } else if (mKey === "spreads") {
        const homeOut = rawOutcomes.find((o: any) => o.name === rawEvent.home_team);
        const awayOut = rawOutcomes.find((o: any) => o.name === rawEvent.away_team);
        if (!homeOut || !awayOut) continue;
        const homePt = Number(homeOut.point ?? mapping.defaultSpreadLine);
        const awayPt = Number(awayOut.point ?? -homePt);

        marketMap.set("spreads", {
          key: "spreads",
          label: getSpreadsLabel(mapping.sport),
          outcomes: [
            {
              id: `spreads:home:${homePt}`,
              name: rawEvent.home_team,
              label: `${homeShort} ${formatPointDisplay(homePt)}`,
              price: clampDecimalOdds(Number(homeOut.price)),
              point: homePt,
            },
            {
              id: `spreads:away:${awayPt}`,
              name: rawEvent.away_team,
              label: `${awayShort} ${formatPointDisplay(awayPt)}`,
              price: clampDecimalOdds(Number(awayOut.price)),
              point: awayPt,
            },
          ],
        });
      }
    }
  }

  if (!marketMap.has("h2h")) {
    return buildSyntheticMarkets(
      `oddsapi_${rawEvent?.id}`,
      rawEvent.home_team,
      rawEvent.away_team,
      homeShort,
      awayShort,
      mapping,
    );
  }

  return appendDerivedMarkets(
    Array.from(marketMap.values()),
    `oddsapi_${rawEvent?.id}`,
    rawEvent.home_team,
    rawEvent.away_team,
    homeShort,
    awayShort,
    mapping,
  );
}

async function fetchOddsApiLeagueEvents(mapping: LeagueMapping): Promise<SportsEvent[]> {
  const apiKey = process.env.THE_ODDS_API_KEY?.trim();
  if (!apiKey) return [];

  const oddsUrl = `https://api.the-odds-api.com/v4/sports/${encodeURIComponent(
    mapping.oddsApiKey,
  )}/odds/?apiKey=${encodeURIComponent(apiKey)}&regions=uk,eu,us&markets=h2h,totals,spreads&oddsFormat=decimal`;

  const scoresUrl = `https://api.the-odds-api.com/v4/sports/${encodeURIComponent(
    mapping.oddsApiKey,
  )}/scores/?apiKey=${encodeURIComponent(apiKey)}&daysFrom=3`;

  const [oddsData, scoresData] = await Promise.all([
    fetchJsonWithTimeout<any[]>(oddsUrl, 8000),
    fetchJsonWithTimeout<any[]>(scoresUrl, 8000),
  ]);

  const scoresById = new Map<string, any>();
  if (Array.isArray(scoresData)) {
    for (const s of scoresData) {
      if (s?.id) scoresById.set(String(s.id), s);
    }
  }

  const mergedById = new Map<string, SportsEvent>();

  const processRow = (raw: any, scoreItem?: any) => {
    const id = `oddsapi_${raw.id}`;
    const homeTeam = String(raw.home_team || "").trim();
    const awayTeam = String(raw.away_team || "").trim();
    if (!homeTeam || !awayTeam) return;

    const homeShort = formatShortTeamName(homeTeam);
    const awayShort = formatShortTeamName(awayTeam);
    const commenceTime = String(raw.commence_time || new Date().toISOString());
    const commenceMs = new Date(commenceTime).getTime();

    const sItem = scoreItem || scoresById.get(String(raw.id));
    let score: { home: number; away: number } | undefined;
    if (Array.isArray(sItem?.scores)) {
      const hObj = sItem.scores.find((x: any) => x?.name === homeTeam);
      const aObj = sItem.scores.find((x: any) => x?.name === awayTeam);
      const hNum = Number(hObj?.score);
      const aNum = Number(aObj?.score);
      if (Number.isFinite(hNum) && Number.isFinite(aNum)) {
        score = { home: hNum, away: aNum };
      }
    }

    let status: EventStatus = "upcoming";
    let statusDetail = new Date(commenceTime).toISOString().slice(11, 16) + " UTC";
    let winnerSide: "home" | "away" | "draw" | undefined;

    if (sItem?.completed === true) {
      status = "finished";
      statusDetail = "Final";
      if (score) {
        winnerSide =
          score.home > score.away ? "home" : score.away > score.home ? "away" : "draw";
      }
    } else if (Number.isFinite(commenceMs) && commenceMs <= Date.now()) {
      status = "live";
      statusDetail = "LIVE";
    }

    const markets = normalizeOddsApiMarkets(raw, mapping, homeShort, awayShort);

    mergedById.set(id, {
      id,
      provider: "the_odds_api",
      sport: mapping.sport,
      sportKey: mapping.oddsApiKey,
      leagueId: mapping.leagueId,
      leagueTitle: raw.sport_title || mapping.leagueTitle,
      homeTeam,
      awayTeam,
      homeShort,
      awayShort,
      commenceTime,
      status,
      statusDetail,
      score,
      winnerSide,
      markets,
      updatedAt: new Date().toISOString(),
    });
  };

  if (Array.isArray(oddsData)) {
    for (const raw of oddsData) {
      processRow(raw);
    }
  }

  // Also keep recently completed events from /scores so auto-settlement can grade them
  if (Array.isArray(scoresData)) {
    for (const sc of scoresData) {
      const id = `oddsapi_${sc.id}`;
      if (!mergedById.has(id) && sc?.completed === true) {
        processRow(sc, sc);
      }
    }
  }

  return Array.from(mergedById.values()).slice(0, 30);
}

function normalizeTeamKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function mergeOddsApiWithEspn(
  oddsApiEvents: SportsEvent[],
  espnEvents: SportsEvent[],
): SportsEvent[] {
  if (oddsApiEvents.length === 0) return espnEvents;
  if (espnEvents.length === 0) return oddsApiEvents;

  const espnByTeams = new Map<string, SportsEvent>();
  for (const ev of espnEvents) {
    const key = `${normalizeTeamKey(ev.homeTeam)}|${normalizeTeamKey(ev.awayTeam)}`;
    espnByTeams.set(key, ev);
  }

  const enrichedOddsApi = oddsApiEvents.map((ev) => {
    const key = `${normalizeTeamKey(ev.homeTeam)}|${normalizeTeamKey(ev.awayTeam)}`;
    const match = espnByTeams.get(key);
    if (!match) return ev;

    // Enrich with ESPN live clock/scores if Odds API scores lag
    return {
      ...ev,
      status: match.status === "finished" || match.status === "live" ? match.status : ev.status,
      statusDetail: match.status === "live" ? match.statusDetail : ev.statusDetail,
      score: match.score ?? ev.score,
      winnerSide: match.winnerSide ?? ev.winnerSide,
    };
  });

  // Also include ESPN events for leagues/bouts not already in Odds API list
  const seenKeys = new Set(
    enrichedOddsApi.map((e) => `${normalizeTeamKey(e.homeTeam)}|${normalizeTeamKey(e.awayTeam)}`),
  );
  const extraEspn = espnEvents.filter(
    (e) => !seenKeys.has(`${normalizeTeamKey(e.homeTeam)}|${normalizeTeamKey(e.awayTeam)}`),
  );

  return [...enrichedOddsApi, ...extraEspn];
}

export async function fetchSportEvents(
  sport: SportCategory,
  forceRefresh = false,
): Promise<SportsEvent[]> {
  // Always compute virtual eSports live so clocks & in-play odds tick accurately
  if (sport === "eafc27" || sport === "nba2k") {
    const virtualEvents = getVirtualSportEvents(sport);
    sportEventsCache.set(sport, {
      expiresAt: Date.now() + 5_000,
      data: virtualEvents,
    });
    return virtualEvents;
  }

  const cached = sportEventsCache.get(sport);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const existingFlight = inFlightSportFetches.get(sport);
  if (existingFlight) {
    return existingFlight;
  }

  const task = (async () => {
    try {
      const espnMappings = LEAGUE_MAPPINGS.filter((m) => m.sport === sport);
      const oddsApiMappings = await resolveOddsApiSportKeys(sport);
      const hasOddsApiKey = Boolean(process.env.THE_ODDS_API_KEY?.trim());

      const [espnGroups, oddsApiGroups] = await Promise.all([
        Promise.all(espnMappings.map((m) => fetchEspnLeagueEvents(m))),
        hasOddsApiKey
          ? Promise.all(oddsApiMappings.map((m) => fetchOddsApiLeagueEvents(m)))
          : Promise.resolve([] as SportsEvent[][]),
      ]);

      const espnFlat = espnGroups.flat();
      const oddsApiFlat = oddsApiGroups.flat();
      const combined = mergeOddsApiWithEspn(oddsApiFlat, espnFlat);

      combined.sort((a, b) => {
        const rank = (s: EventStatus) =>
          s === "live" ? 0 : s === "upcoming" ? 1 : s === "finished" ? 2 : 3;
        const diff = rank(a.status) - rank(b.status);
        if (diff !== 0) return diff;
        return a.commenceTime.localeCompare(b.commenceTime);
      });

      const ttl = combined.some((e) => e.status === "live")
        ? SCORES_CACHE_TTL_MS
        : ODDS_CACHE_TTL_MS;

      sportEventsCache.set(sport, {
        expiresAt: Date.now() + ttl,
        data: combined,
      });

      upsertArchivedEvents(combined);
      return combined;
    } finally {
      inFlightSportFetches.delete(sport);
    }
  })();

  inFlightSportFetches.set(sport, task);
  return task;
}

export async function getSportsbookEvents(options: {
  sport?: SportCategory | "all";
  status?: "all" | "live" | "upcoming" | "finished";
  query?: string;
  forceRefresh?: boolean;
}): Promise<{
  events: SportsEvent[];
  providerMode: "the_odds_api_with_espn_live" | "espn_public_live";
  counts: Record<SportCategory, number>;
}> {
  const targetSports =
    options.sport && options.sport !== "all" ? [options.sport] : ALL_SPORTS;

  const groups = await Promise.all(
    targetSports.map((s) => fetchSportEvents(s, Boolean(options.forceRefresh))),
  );
  let events = groups.flat();

  if (options.status && options.status !== "all") {
    events = events.filter((e) => e.status === options.status);
  } else {
    // Default sportsbook view highlights live + upcoming matches
    const active = events.filter((e) => e.status === "live" || e.status === "upcoming");
    if (active.length > 0) {
      events = active;
    }
  }

  if (options.query && options.query.trim().length > 0) {
    const q = options.query.trim().toLowerCase();
    events = events.filter(
      (e) =>
        e.homeTeam.toLowerCase().includes(q) ||
        e.awayTeam.toLowerCase().includes(q) ||
        e.leagueTitle.toLowerCase().includes(q),
    );
  }

  const counts: Record<SportCategory, number> = {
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
  };
  for (const s of ALL_SPORTS) {
    if (s === "eafc27" || s === "nba2k") {
      const list = getVirtualSportEvents(s);
      counts[s] = list.filter((e) => e.status === "live" || e.status === "upcoming").length;
      continue;
    }
    const cached = sportEventsCache.get(s)?.data;
    if (cached) {
      counts[s] = cached.filter((e) => e.status === "live" || e.status === "upcoming").length;
    } else {
      // Warm remaining sports in background so tab switching & counts populate quickly
      void fetchSportEvents(s, false);
    }
  }

  return {
    events,
    providerMode: process.env.THE_ODDS_API_KEY?.trim()
      ? "the_odds_api_with_espn_live"
      : "espn_public_live",
    counts,
  };
}

export async function getSportsbookEventById(eventId: string): Promise<SportsEvent | null> {
  if (isVirtualEventId(eventId)) {
    return getVirtualEventById(eventId);
  }

  const archive = loadArchivedEvents();
  const cached = archive[eventId];
  if (cached) {
    // Try refreshing its sport once if it's still live/upcoming
    if (cached.status === "live" || cached.status === "upcoming") {
      const fresh = await fetchSportEvents(cached.sport);
      const updated = fresh.find((e) => e.id === eventId);
      if (updated) return updated;
    }
    return cached;
  }

  const allGroups = await Promise.all(ALL_SPORTS.map((s) => fetchSportEvents(s)));
  const found = allGroups.flat().find((e) => e.id === eventId);
  return found ?? null;
}

export interface PlaceSportsbookBetInput {
  userId: string;
  mode: "single" | "multi";
  selections: Array<{
    eventId: string;
    marketKey: MarketKey;
    outcomeId: string;
  }>;
  stakes?: Record<string, number>;
  multiStakeUsd?: number;
}

export interface PlaceSportsbookBetResult {
  ok: boolean;
  tickets?: SportsTicket[];
  summary: LedgerSummary;
  error?: string;
  code?: "INSUFFICIENT_BALANCE" | "VALIDATION_ERROR";
  shortfallUsd?: number;
}

export async function placeSportsbookBets(
  input: PlaceSportsbookBetInput,
): Promise<PlaceSportsbookBetResult> {
  const selections = Array.isArray(input.selections) ? input.selections : [];
  if (selections.length === 0) {
    return {
      ok: false,
      summary: getUserLedgerSummary(input.userId),
      error: "Add at least one selection to your betslip.",
      code: "VALIDATION_ERROR",
    };
  }
  if (selections.length > 15) {
    return {
      ok: false,
      summary: getUserLedgerSummary(input.userId),
      error: "Maximum 15 selections allowed per betslip.",
      code: "VALIDATION_ERROR",
    };
  }

  if (input.mode === "multi" && selections.length < 2) {
    return {
      ok: false,
      summary: getUserLedgerSummary(input.userId),
      error: "Multi accumulator requires at least 2 selections.",
      code: "VALIDATION_ERROR",
    };
  }

  if (input.mode === "multi") {
    const seenEvents = new Set<string>();
    for (const sel of selections) {
      if (seenEvents.has(sel.eventId)) {
        return {
          ok: false,
          summary: getUserLedgerSummary(input.userId),
          error: "Multi accumulator cannot combine multiple markets from the same match.",
          code: "VALIDATION_ERROR",
        };
      }
      seenEvents.add(sel.eventId);
    }
  }

  // Server-authoritative verification of events, market statuses, and current decimal odds
  const verifiedLegs: SportsTicketLeg[] = [];
  for (const sel of selections) {
    const event = await getSportsbookEventById(String(sel.eventId));
    if (!event) {
      return {
        ok: false,
        summary: getUserLedgerSummary(input.userId),
        error: "One of your selected fixtures could not be found.",
        code: "VALIDATION_ERROR",
      };
    }
    if (event.status === "finished" || event.status === "postponed") {
      return {
        ok: false,
        summary: getUserLedgerSummary(input.userId),
        error: `${event.homeTeam} vs ${event.awayTeam} has already settled or closed.`,
        code: "VALIDATION_ERROR",
      };
    }

    const market = event.markets.find((m) => m.key === sel.marketKey);
    const outcome = market?.outcomes.find((o) => o.id === sel.outcomeId);
    if (!market || !outcome) {
      return {
        ok: false,
        summary: getUserLedgerSummary(input.userId),
        error: `Selected market is no longer available for ${event.homeTeam} vs ${event.awayTeam}.`,
        code: "VALIDATION_ERROR",
      };
    }

    verifiedLegs.push({
      legId: `${event.id}:${market.key}:${outcome.id}`,
      eventId: event.id,
      sport: event.sport,
      leagueTitle: event.leagueTitle,
      homeTeam: event.homeTeam,
      awayTeam: event.awayTeam,
      commenceTime: event.commenceTime,
      marketKey: market.key,
      marketLabel: market.label,
      outcomeId: outcome.id,
      selectionName: outcome.name,
      selectionLabel: outcome.label,
      point: outcome.point,
      odds: outcome.price,
      status: "open",
      scoreSnapshot: event.score,
      eventStatusDetail: event.statusDetail,
    });
  }

  let totalStakeUsd = 0;
  const ticketsToCreate: SportsTicket[] = [];
  const nowIso = new Date().toISOString();

  if (input.mode === "multi") {
    const stake = roundUsd(Number(input.multiStakeUsd ?? 0));
    if (stake < 0.5 || stake > 5000) {
      return {
        ok: false,
        summary: getUserLedgerSummary(input.userId),
        error: "Stake must be between $0.50 and $5,000.00.",
        code: "VALIDATION_ERROR",
      };
    }
    totalStakeUsd = stake;
    const rawOdds = verifiedLegs.reduce((acc, l) => acc * l.odds, 1);
    const totalOdds = Number(Math.min(5000, rawOdds).toFixed(2));
    ticketsToCreate.push({
      id: `sbt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: input.userId,
      mode: "multi",
      stakeUsd: stake,
      totalOdds,
      potentialPayoutUsd: roundUsd(stake * totalOdds),
      payoutUsd: 0,
      status: "open",
      legs: verifiedLegs,
      createdAt: nowIso,
    });
  } else {
    for (const leg of verifiedLegs) {
      const stakeKeyA = leg.legId;
      const stakeKeyB = `${leg.eventId}:${leg.outcomeId}`;
      const rawStake =
        input.stakes?.[stakeKeyA] ??
        input.stakes?.[stakeKeyB] ??
        input.stakes?.[leg.eventId] ??
        0;
      const stake = roundUsd(Number(rawStake));
      if (stake < 0.5 || stake > 5000) {
        return {
          ok: false,
          summary: getUserLedgerSummary(input.userId),
          error: `Single stake for ${leg.homeTeam} vs ${leg.awayTeam} must be between $0.50 and $5,000.00.`,
          code: "VALIDATION_ERROR",
        };
      }
      totalStakeUsd = roundUsd(totalStakeUsd + stake);
      ticketsToCreate.push({
        id: `sbt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: input.userId,
        mode: "single",
        stakeUsd: stake,
        totalOdds: leg.odds,
        potentialPayoutUsd: roundUsd(stake * leg.odds),
        payoutUsd: 0,
        status: "open",
        legs: [leg],
        createdAt: nowIso,
      });
    }
  }

  const debit = debitUserBalanceUsd(input.userId, totalStakeUsd);
  if (!debit.ok) {
    return {
      ok: false,
      summary: getUserLedgerSummary(input.userId),
      error: `Insufficient balance. Need $${totalStakeUsd.toFixed(2)}, available $${debit.balanceUsd.toFixed(2)}.`,
      code: "INSUFFICIENT_BALANCE",
      shortfallUsd: roundUsd(Math.max(0.5, totalStakeUsd - debit.balanceUsd)),
    };
  }

  const existing = loadTickets();
  saveTickets([...ticketsToCreate, ...existing]);

  return {
    ok: true,
    tickets: ticketsToCreate,
    summary: getUserLedgerSummary(input.userId),
  };
}

export function gradeLegAgainstEvent(
  leg: SportsTicketLeg,
  event: SportsEvent,
): { status: LegStatus; scoreSnapshot?: { home: number; away: number }; detail: string } {
  if (event.status === "postponed") {
    return { status: "void", scoreSnapshot: event.score, detail: "Postponed · Void" };
  }
  if (event.status !== "finished") {
    return {
      status: "open",
      scoreSnapshot: event.score,
      detail: event.statusDetail,
    };
  }

  const score = event.score;
  const winnerSide =
    event.winnerSide ??
    (score
      ? score.home > score.away
        ? "home"
        : score.away > score.home
        ? "away"
        : "draw"
      : undefined);

  if (leg.marketKey === "h2h") {
    if (!winnerSide) {
      return { status: "open", scoreSnapshot: score, detail: event.statusDetail };
    }
    const sel = leg.outcomeId;
    if (sel === "h2h:home") {
      return {
        status: winnerSide === "home" ? "won" : "lost",
        scoreSnapshot: score,
        detail: event.statusDetail,
      };
    }
    if (sel === "h2h:away") {
      return {
        status: winnerSide === "away" ? "won" : "lost",
        scoreSnapshot: score,
        detail: event.statusDetail,
      };
    }
    if (sel === "h2h:draw") {
      return {
        status: winnerSide === "draw" ? "won" : "lost",
        scoreSnapshot: score,
        detail: event.statusDetail,
      };
    }
  }

  if (leg.marketKey === "double_chance") {
    if (!winnerSide) {
      return { status: "open", scoreSnapshot: score, detail: event.statusDetail };
    }
    const sel = leg.outcomeId;
    if (sel === "dc:1x") {
      return {
        status: winnerSide === "home" || winnerSide === "draw" ? "won" : "lost",
        scoreSnapshot: score,
        detail: event.statusDetail,
      };
    }
    if (sel === "dc:12") {
      return {
        status: winnerSide === "home" || winnerSide === "away" ? "won" : "lost",
        scoreSnapshot: score,
        detail: event.statusDetail,
      };
    }
    if (sel === "dc:x2") {
      return {
        status: winnerSide === "away" || winnerSide === "draw" ? "won" : "lost",
        scoreSnapshot: score,
        detail: event.statusDetail,
      };
    }
  }

  if (leg.marketKey === "draw_no_bet") {
    if (!winnerSide) {
      return { status: "open", scoreSnapshot: score, detail: event.statusDetail };
    }
    if (winnerSide === "draw") {
      return { status: "void", scoreSnapshot: score, detail: `${event.statusDetail} · DNB Refund` };
    }
    const pickedHome = leg.outcomeId === "dnb:home";
    const won = pickedHome ? winnerSide === "home" : winnerSide === "away";
    return { status: won ? "won" : "lost", scoreSnapshot: score, detail: event.statusDetail };
  }

  if (!score) {
    // If a sport like MMA/Tennis ended with winner only and no numeric total/spread score, void totals/spreads/derived markets cleanly
    return { status: "void", detail: `${event.statusDetail} · Void` };
  }

  if (leg.marketKey === "btts") {
    const bothScored = score.home > 0 && score.away > 0;
    const pickedYes = leg.outcomeId === "btts:yes";
    const won = pickedYes ? bothScored : !bothScored;
    return {
      status: won ? "won" : "lost",
      scoreSnapshot: score,
      detail: event.statusDetail,
    };
  }

  if (leg.marketKey === "odd_even") {
    const total = score.home + score.away;
    const isOdd = Math.abs(Math.round(total)) % 2 === 1;
    const pickedOdd = leg.outcomeId === "oe:odd";
    return {
      status: pickedOdd === isOdd ? "won" : "lost",
      scoreSnapshot: score,
      detail: event.statusDetail,
    };
  }

  if (leg.marketKey === "totals") {
    const line = Number(leg.point ?? 2.5);
    const total = score.home + score.away;
    if (Math.abs(total - line) < 0.001) {
      return { status: "void", scoreSnapshot: score, detail: event.statusDetail };
    }
    const isOver = leg.outcomeId.includes(":over:") || leg.selectionName === "Over";
    const won = isOver ? total > line : total < line;
    return {
      status: won ? "won" : "lost",
      scoreSnapshot: score,
      detail: event.statusDetail,
    };
  }

  if (leg.marketKey === "spreads") {
    const handicap = Number(leg.point ?? 0);
    const isHome = leg.outcomeId.includes(":home:");
    const adjusted = isHome ? score.home + handicap - score.away : score.away + handicap - score.home;
    if (Math.abs(adjusted) < 0.001) {
      return { status: "void", scoreSnapshot: score, detail: event.statusDetail };
    }
    return {
      status: adjusted > 0 ? "won" : "lost",
      scoreSnapshot: score,
      detail: event.statusDetail,
    };
  }

  return { status: "open", scoreSnapshot: score, detail: event.statusDetail };
}

export async function runAutoSettlementPass(forceRefresh = false): Promise<number> {
  if (settleInFlight) {
    return settleInFlight;
  }

  settleInFlight = (async () => {
    try {
      const tickets = loadTickets();
      const openTickets = tickets.filter((t) => t.status === "open");
      if (openTickets.length === 0) return 0;

      // Refresh sports that actually have open legs
      const sportsNeeded = new Set<SportCategory>();
      for (const ticket of openTickets) {
        for (const leg of ticket.legs) {
          sportsNeeded.add(leg.sport);
        }
      }

      const fetchedLists = await Promise.all(
        Array.from(sportsNeeded).map((s) => fetchSportEvents(s, forceRefresh)),
      );
      const freshById = new Map<string, SportsEvent>();
      for (const ev of fetchedLists.flat()) {
        freshById.set(ev.id, ev);
      }

      const archive = loadArchivedEvents();
      let settledCount = 0;
      let changed = false;
      const creditsToApply: Array<{ userId: string; amountUsd: number }> = [];

      const updatedTickets = tickets.map((ticket) => {
        if (ticket.status !== "open") return ticket;

        const nextLegs = ticket.legs.map((leg) => {
          if (leg.status !== "open") return leg;
          const ev = isVirtualEventId(leg.eventId)
            ? getVirtualEventById(leg.eventId)
            : (freshById.get(leg.eventId) ?? archive[leg.eventId]);
          if (!ev) return leg;

          const graded = gradeLegAgainstEvent(leg, ev);
          if (
            graded.status !== leg.status ||
            graded.detail !== leg.eventStatusDetail ||
            JSON.stringify(graded.scoreSnapshot) !== JSON.stringify(leg.scoreSnapshot)
          ) {
            changed = true;
          }
          return {
            ...leg,
            status: graded.status,
            scoreSnapshot: graded.scoreSnapshot ?? leg.scoreSnapshot,
            eventStatusDetail: graded.detail || leg.eventStatusDetail,
          };
        });

        const hasLostLeg = nextLegs.some((l) => l.status === "lost");
        const allResolved = nextLegs.every((l) => l.status !== "open");

        if (hasLostLeg) {
          settledCount += 1;
          changed = true;
          return {
            ...ticket,
            legs: nextLegs,
            status: "lost" as TicketStatus,
            payoutUsd: 0,
            settledAt: new Date().toISOString(),
            settledBy: "auto_scores_engine" as const,
          };
        }

        if (allResolved) {
          const nonVoidLegs = nextLegs.filter((l) => l.status === "won");
          let finalStatus: TicketStatus = "won";
          let payoutUsd = 0;

          if (nonVoidLegs.length === 0) {
            finalStatus = "void";
            payoutUsd = ticket.stakeUsd;
          } else {
            const effectiveOdds = nonVoidLegs.reduce((acc, l) => acc * l.odds, 1);
            payoutUsd = roundUsd(ticket.stakeUsd * Math.min(5000, effectiveOdds));
          }

          settledCount += 1;
          changed = true;
          if (payoutUsd > 0) {
            creditsToApply.push({ userId: ticket.userId, amountUsd: payoutUsd });
          }

          return {
            ...ticket,
            legs: nextLegs,
            status: finalStatus,
            payoutUsd,
            settledAt: new Date().toISOString(),
            settledBy: "auto_scores_engine" as const,
          };
        }

        return { ...ticket, legs: nextLegs };
      });

      if (changed) {
        // Persist ticket statuses first to enforce strict idempotency
        saveTickets(updatedTickets);
        for (const credit of creditsToApply) {
          creditUserBalanceUsd(credit.userId, credit.amountUsd);
        }
      }

      return settledCount;
    } catch (err) {
      console.error("Sportsbook auto-settlement error:", err);
      return 0;
    } finally {
      settleInFlight = null;
    }
  })();

  return settleInFlight;
}

export async function getUserSportsbookTickets(
  userId: string,
  forceRefresh = false,
): Promise<{
  tickets: SportsTicket[];
  summary: LedgerSummary;
  newlySettled: number;
}> {
  const newlySettled = await runAutoSettlementPass(forceRefresh);
  const tickets = loadTickets()
    .filter((t) => t.userId === userId)
    .slice(0, 60);

  return {
    tickets,
    summary: getUserLedgerSummary(userId),
    newlySettled,
  };
}

export function ensureSportsbookAutoSettlerStarted(): void {
  if (autoSettlerStarted) return;
  autoSettlerStarted = true;
  const timer = setInterval(() => {
    void runAutoSettlementPass(false);
  }, 60_000);
  if (typeof timer.unref === "function") {
    timer.unref();
  }
}
