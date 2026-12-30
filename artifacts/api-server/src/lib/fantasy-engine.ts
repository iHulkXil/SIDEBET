import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  CLUB_BY_ID,
  EUROPEAN_CLUBS,
  EUROPEAN_LEAGUES,
  EUROPEAN_PLAYERS,
  FANTASY_STARTING_BUDGET,
  LEAGUE_BY_ID,
  MAX_PER_CLUB,
  MAX_SQUAD_SIZE,
  PLAYER_SEED_BY_ID,
  POSITION_LIMITS,
  SCORING_RULES,
  VALID_FORMATIONS,
} from "./fantasy-data";
import type {
  FantasyFixture,
  FantasyPlayerMarketState,
  FantasyPlayerSeed,
  FormationKey,
  GameweekHistoryEntry,
  GameweekResultRecord,
  LeaderboardEntry,
  ManagerSquadRecord,
  MarketOrder,
  PlayerMatchStatLine,
  PlayerPosition,
  PlayerPublicView,
} from "./fantasy-types";

const DATA_DIR = path.resolve(process.cwd(), ".data");
const FANTASY_FILE = path.join(DATA_DIR, "sidebet_fantasy.json");

const PRICE_FLOOR_FACTOR = 0.55;
const PRICE_CEIL_FACTOR = 2.25;
const PRICE_ELASTICITY = 0.85; // Controls how strongly supply/demand moves price

interface FantasyStore {
  version: number;
  currentGameweek: number;
  fixtures: FantasyFixture[];
  market: Record<string, FantasyPlayerMarketState>;
  squads: Record<string, ManagerSquadRecord>;
  orders: MarketOrder[];
  gwResults: GameweekResultRecord[];
  updatedAt: string;
}

function roundMoney(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Number(Math.max(0, v).toFixed(2));
}

function roundPrice(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Number(v.toFixed(1));
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Pure Supply & Demand pricing formula.
 * Positive netDemand raises price; negative netDemand lowers price.
 */
export function computeMarketPrice(
  basePrice: number,
  netDemand: number,
  supplyPool: number,
): number {
  const denom = Math.max(8, supplyPool);
  const multiplier = 1 + PRICE_ELASTICITY * (netDemand / denom);
  const raw = basePrice * clamp(multiplier, PRICE_FLOOR_FACTOR, PRICE_CEIL_FACTOR);
  return roundPrice(raw);
}

/**
 * Compute traditional Fantasy Football points + line-by-line breakdown
 * matching classic FPL / UEFA Fantasy scoring rules.
 */
export function calculateTraditionalFantasyPoints(
  position: PlayerPosition,
  stats: {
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
    bonusPoints: number;
  },
): { points: number; breakdown: Array<{ label: string; value: string; pts: number }> } {
  const breakdown: Array<{ label: string; value: string; pts: number }> = [];
  let total = 0;

  const add = (label: string, value: string, pts: number) => {
    if (pts === 0 && value !== "0'") return;
    breakdown.push({ label, value, pts });
    total += pts;
  };

  if (stats.minutes >= 60) {
    add("Minutes played", `${stats.minutes}'`, 2);
  } else if (stats.minutes > 0) {
    add("Minutes played", `${stats.minutes}'`, 1);
  }

  if (stats.goals > 0) {
    const perGoal =
      position === "GK" ? 10 : position === "DEF" ? 6 : position === "MID" ? 5 : 4;
    add("Goals scored", String(stats.goals), stats.goals * perGoal);
  }

  if (stats.assists > 0) {
    add("Assists", String(stats.assists), stats.assists * 3);
  }

  if (stats.cleanSheet && stats.minutes >= 60) {
    const csPts = position === "GK" || position === "DEF" ? 4 : position === "MID" ? 1 : 0;
    if (csPts > 0) add("Clean sheet", "Yes", csPts);
  }

  if (position === "GK" && stats.saves >= 3) {
    const savePts = Math.floor(stats.saves / 3);
    add("Saves", String(stats.saves), savePts);
  }

  if (position === "GK" && stats.penaltiesSaved > 0) {
    add("Penalties saved", String(stats.penaltiesSaved), stats.penaltiesSaved * 5);
  }

  if (stats.penaltiesMissed > 0) {
    add("Penalties missed", String(stats.penaltiesMissed), stats.penaltiesMissed * -2);
  }

  if ((position === "GK" || position === "DEF") && stats.goalsConceded >= 2 && stats.minutes > 0) {
    const gcPts = -Math.floor(stats.goalsConceded / 2);
    add("Goals conceded", String(stats.goalsConceded), gcPts);
  }

  if (stats.yellowCards > 0) {
    add("Yellow card", String(stats.yellowCards), stats.yellowCards * -1);
  }

  if (stats.redCards > 0) {
    add("Red card", String(stats.redCards), stats.redCards * -3);
  }

  if (stats.ownGoals > 0) {
    add("Own goal", String(stats.ownGoals), stats.ownGoals * -2);
  }

  if (stats.bonusPoints > 0) {
    add("Bonus points", `+${stats.bonusPoints}`, stats.bonusPoints);
  }

  return { points: total, breakdown };
}

function getUpcomingFridayAnchor(gameweekOffsetWeeks = 0): Date {
  const now = new Date();
  const d = new Date(now.getTime());
  const day = d.getUTCDay(); // 0=Sun..5=Fri..6=Sat
  const daysUntilFri = (5 - day + 7) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + daysUntilFri + gameweekOffsetWeeks * 7);
  d.setUTCHours(19, 30, 0, 0);
  return d;
}

function ratingToFdr(oppAttack: number, oppDefense: number): 1 | 2 | 3 | 4 | 5 {
  const avg = (oppAttack + oppDefense) / 2;
  if (avg >= 89) return 5;
  if (avg >= 85) return 4;
  if (avg >= 82) return 3;
  if (avg >= 79) return 2;
  return 1;
}

function generateFixturesForGameweek(gameweek: number): FantasyFixture[] {
  const clubIds = EUROPEAN_CLUBS.map((c) => c.id);
  // Deterministic weekly rotation so fixtures vary nicely across gameweeks
  const offset = (gameweek - 1) % (clubIds.length / 2);
  const rotated = [...clubIds];
  const fixed = rotated.shift()!;
  for (let i = 0; i < offset; i++) {
    const last = rotated.pop()!;
    rotated.unshift(last);
  }
  rotated.unshift(fixed);

  const friday = getUpcomingFridayAnchor(0);
  const fixtures: FantasyFixture[] = [];

  for (let i = 0; i < rotated.length / 2; i++) {
    const aId = rotated[i];
    const bId = rotated[rotated.length - 1 - i];
    const flip = (gameweek + i) % 2 === 1;
    const homeId = flip ? bId : aId;
    const awayId = flip ? aId : bId;
    const homeClub = CLUB_BY_ID.get(homeId)!;
    const awayClub = CLUB_BY_ID.get(awayId)!;

    // Spread kickoffs across Fri evening, Sat afternoon/evening, Sun afternoon/evening
    const kickoff = new Date(friday.getTime());
    if (i === 0) {
      // Friday evening marquee match
    } else if (i <= 5) {
      kickoff.setUTCDate(kickoff.getUTCDate() + 1);
      kickoff.setUTCHours(12 + (i % 4) * 2, i % 2 === 0 ? 30 : 0, 0, 0);
    } else if (i <= 10) {
      kickoff.setUTCDate(kickoff.getUTCDate() + 2);
      kickoff.setUTCHours(13 + (i % 4) * 2, i % 2 === 0 ? 0 : 30, 0, 0);
    } else {
      kickoff.setUTCDate(kickoff.getUTCDate() + 3);
      kickoff.setUTCHours(20, 0, 0, 0);
    }

    const sameLeague = homeClub.leagueId === awayClub.leagueId;
    const leagueId = sameLeague ? homeClub.leagueId : "europe-elite";
    const leagueName = sameLeague
      ? (LEAGUE_BY_ID.get(homeClub.leagueId)?.name ?? "European Fixture")
      : "UEFA Showcase";

    fixtures.push({
      id: `gw${gameweek}_${homeId}_${awayId}`,
      gameweek,
      leagueId,
      leagueName,
      homeClubId: homeId,
      awayClubId: awayId,
      kickoffIso: kickoff.toISOString(),
      homeFdr: ratingToFdr(awayClub.attackRating, awayClub.defenseRating),
      awayFdr: clamp(
        ratingToFdr(homeClub.attackRating, homeClub.defenseRating) + 1,
        1,
        5,
      ) as 1 | 2 | 3 | 4 | 5,
      status: "upcoming",
    });
  }

  return fixtures.sort(
    (a, b) => new Date(a.kickoffIso).getTime() - new Date(b.kickoffIso).getTime(),
  );
}

function buildInitialMarket(): Record<string, FantasyPlayerMarketState> {
  const now = Date.now();
  const market: Record<string, FantasyPlayerMarketState> = {};

  for (const p of EUROPEAN_PLAYERS) {
    // Seed gentle organic historical price ticks reflecting opening pre-week market discovery
    const hash = crypto.createHash("sha256").update(p.id).digest();
    const initDrift = ((hash[0] - 128) / 128) * 1.4; // -1.4..+1.4
    const supplyPool = p.basePrice >= 10 ? 32 : p.basePrice >= 7 ? 24 : 18;
    const netDemand = Number(initDrift.toFixed(2));
    const currentPrice = computeMarketPrice(p.basePrice, netDemand, supplyPool);
    const prevPrice = roundPrice(p.basePrice * (1 + ((hash[1] - 128) / 128) * 0.03));
    const changePct =
      prevPrice > 0 ? Number((((currentPrice - prevPrice) / prevPrice) * 100).toFixed(1)) : 0;

    const p1 = roundPrice(p.basePrice * (1 + ((hash[2] - 128) / 128) * 0.045));
    const p2 = roundPrice(p.basePrice * (1 + ((hash[3] - 128) / 128) * 0.035));
    const p3 = prevPrice;

    market[p.id] = {
      playerId: p.id,
      currentPrice,
      prevPrice,
      changePct,
      netDemand,
      buyVolume: Math.max(0, Math.round((hash[4] % 12) + (netDemand > 0 ? netDemand * 2 : 0))),
      sellVolume: Math.max(0, Math.round((hash[5] % 10) + (netDemand < 0 ? Math.abs(netDemand) * 2 : 0))),
      supplyPool,
      ownershipCount: 0,
      totalPoints: 0,
      lastGwPoints: 0,
      form: p.initialForm,
      priceHistory: [
        { t: new Date(now - 3 * 86_400_000).toISOString(), price: p1, volume: 0, side: "init" },
        { t: new Date(now - 2 * 86_400_000).toISOString(), price: p2, volume: 0, side: "init" },
        { t: new Date(now - 1 * 86_400_000).toISOString(), price: p3, volume: 0, side: "init" },
        { t: new Date(now).toISOString(), price: currentPrice, volume: 0, side: "init" },
      ],
    };
  }

  return market;
}

function createFreshStore(): FantasyStore {
  return {
    version: 1,
    currentGameweek: 1,
    fixtures: generateFixturesForGameweek(1),
    market: buildInitialMarket(),
    squads: {},
    orders: [],
    gwResults: [],
    updatedAt: new Date().toISOString(),
  };
}

let cachedStore: FantasyStore | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore(): FantasyStore {
  if (cachedStore) return cachedStore;
  try {
    if (fs.existsSync(FANTASY_FILE)) {
      const raw = fs.readFileSync(FANTASY_FILE, "utf-8");
      const parsed = JSON.parse(raw) as FantasyStore;
      if (parsed && typeof parsed === "object" && parsed.market && Array.isArray(parsed.fixtures)) {
        // Ensure any newly added players are seeded in market state
        const init = buildInitialMarket();
        for (const p of EUROPEAN_PLAYERS) {
          if (!parsed.market[p.id]) {
            parsed.market[p.id] = init[p.id];
          }
        }
        parsed.orders = Array.isArray(parsed.orders) ? parsed.orders : [];
        parsed.gwResults = Array.isArray(parsed.gwResults) ? parsed.gwResults : [];
        parsed.squads = parsed.squads && typeof parsed.squads === "object" ? parsed.squads : {};
        cachedStore = parsed;
        return parsed;
      }
    }
  } catch (err) {
    console.warn("Failed to load sidebet_fantasy.json, initializing fresh store:", err);
  }
  const fresh = createFreshStore();
  cachedStore = fresh;
  saveStore(fresh);
  return fresh;
}

function saveStore(store: FantasyStore): void {
  store.updatedAt = new Date().toISOString();
  cachedStore = store;
  try {
    ensureDataDir();
    fs.writeFileSync(FANTASY_FILE, JSON.stringify(store, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to persist sidebet_fantasy.json:", err);
  }
}

function ensureManagerSquad(store: FantasyStore, userId: string): ManagerSquadRecord {
  let squad = store.squads[userId];
  if (!squad) {
    const shortTag = userId.replace(/^did:privy:/i, "").slice(-4).toUpperCase() || "FC";
    squad = {
      userId,
      clubName: `Euro XI ${shortTag}`,
      budget: FANTASY_STARTING_BUDGET,
      escrowBudget: 0,
      squadIds: [],
      startingIds: [],
      benchIds: [],
      formation: "4-3-3",
      captainId: "",
      viceCaptainId: "",
      totalPoints: 0,
      lastGwPoints: 0,
      gwHistory: [],
      trades: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.squads[userId] = squad;
    saveStore(store);
  }
  return squad;
}

function recountOwnership(store: FantasyStore): void {
  const counts = new Map<string, number>();
  for (const sq of Object.values(store.squads)) {
    for (const pid of sq.squadIds) {
      counts.set(pid, (counts.get(pid) ?? 0) + 1);
    }
  }
  for (const p of EUROPEAN_PLAYERS) {
    const ms = store.market[p.id];
    if (ms) ms.ownershipCount = counts.get(p.id) ?? 0;
  }
}

function findNextFixtureForClub(
  fixtures: FantasyFixture[],
  clubId: string,
): PlayerPublicView["nextFixture"] {
  const fx = fixtures.find((f) => f.homeClubId === clubId || f.awayClubId === clubId);
  if (!fx) return null;
  const isHome = fx.homeClubId === clubId;
  const oppId = isHome ? fx.awayClubId : fx.homeClubId;
  const opp = CLUB_BY_ID.get(oppId);
  if (!opp) return null;
  return {
    fixtureId: fx.id,
    opponentId: opp.id,
    opponentShort: opp.shortName,
    opponentName: opp.name,
    isHome,
    kickoffIso: fx.kickoffIso,
    fdr: isHome ? fx.homeFdr : fx.awayFdr,
  };
}

function toPublicPlayer(
  store: FantasyStore,
  seed: FantasyPlayerSeed,
  totalManagers: number,
): PlayerPublicView {
  const club = CLUB_BY_ID.get(seed.clubId)!;
  const league = LEAGUE_BY_ID.get(seed.leagueId)!;
  const ms = store.market[seed.id];
  const openOrders = store.orders.filter(
    (o) => o.playerId === seed.id && o.status === "open",
  );
  const asks = openOrders.filter((o) => o.side === "ask").sort((a, b) => a.price - b.price);
  const bids = openOrders.filter((o) => o.side === "bid").sort((a, b) => b.price - a.price);

  const nextBuyPrice = computeMarketPrice(
    seed.basePrice,
    ms.netDemand + 1,
    ms.supplyPool,
  );
  const priceImpactBuyPct =
    ms.currentPrice > 0
      ? Number((((nextBuyPrice - ms.currentPrice) / ms.currentPrice) * 100).toFixed(2))
      : 0;

  return {
    ...seed,
    clubName: club.name,
    clubShort: club.shortName,
    leagueName: league.name,
    primaryColor: club.primaryColor,
    secondaryColor: club.secondaryColor,
    accentColor: club.accentColor,
    currentPrice: ms.currentPrice,
    prevPrice: ms.prevPrice,
    changePct: ms.changePct,
    priceImpactBuyPct,
    netDemand: Number(ms.netDemand.toFixed(2)),
    buyVolume: ms.buyVolume,
    sellVolume: ms.sellVolume,
    supplyPool: ms.supplyPool,
    ownershipCount: ms.ownershipCount,
    ownershipPct:
      totalManagers > 0 ? Number(((ms.ownershipCount / totalManagers) * 100).toFixed(1)) : 0,
    totalPoints: ms.totalPoints,
    lastGwPoints: ms.lastGwPoints,
    form: Number(ms.form.toFixed(1)),
    priceHistory: ms.priceHistory.slice(-24),
    nextFixture: findNextFixtureForClub(store.fixtures, seed.clubId),
    openAskCount: asks.length,
    openBidCount: bids.length,
    lowestAskPrice: asks[0]?.price ?? null,
    highestBidPrice: bids[0]?.price ?? null,
  };
}

function applyMarketTick(
  store: FantasyStore,
  playerId: string,
  demandDelta: number,
  side: "buy" | "sell" | "gw",
): { priceBefore: number; priceAfter: number } {
  const seed = PLAYER_SEED_BY_ID.get(playerId)!;
  const ms = store.market[playerId];
  const priceBefore = ms.currentPrice;

  ms.netDemand = Number(clamp(ms.netDemand + demandDelta, -ms.supplyPool * 0.7, ms.supplyPool * 1.5).toFixed(2));
  if (side === "buy") ms.buyVolume += 1;
  if (side === "sell") ms.sellVolume += 1;

  const priceAfter = computeMarketPrice(seed.basePrice, ms.netDemand, ms.supplyPool);
  ms.currentPrice = priceAfter;
  const reference = ms.prevPrice > 0 ? ms.prevPrice : seed.basePrice;
  ms.changePct = Number((((priceAfter - reference) / reference) * 100).toFixed(1));
  ms.priceHistory.push({
    t: new Date().toISOString(),
    price: priceAfter,
    volume: 1,
    side,
  });
  if (ms.priceHistory.length > 36) {
    ms.priceHistory = ms.priceHistory.slice(-36);
  }
  return { priceBefore, priceAfter };
}

function autoAssignLineup(squad: ManagerSquadRecord): void {
  const byPos = (pos: PlayerPosition) =>
    squad.squadIds
      .filter((id) => PLAYER_SEED_BY_ID.get(id)?.position === pos)
      .sort((a, b) => (PLAYER_SEED_BY_ID.get(b)?.initialForm ?? 0) - (PLAYER_SEED_BY_ID.get(a)?.initialForm ?? 0));

  const gks = byPos("GK");
  const defs = byPos("DEF");
  const mids = byPos("MID");
  const fwds = byPos("FWD");

  const validOrder: FormationKey[] = ["4-3-3", "4-4-2", "3-4-3", "3-5-2", "4-5-1", "5-3-2", "5-4-1"];
  let chosenFormation: FormationKey = squad.formation;
  let found = false;

  const candidates = [chosenFormation, ...validOrder.filter((f) => f !== chosenFormation)];
  for (const fm of candidates) {
    const req = VALID_FORMATIONS[fm];
    if (
      gks.length >= req.gk &&
      defs.length >= req.def &&
      mids.length >= req.mid &&
      fwds.length >= req.fwd
    ) {
      chosenFormation = fm;
      found = true;
      break;
    }
  }

  if (found) {
    const req = VALID_FORMATIONS[chosenFormation];
    squad.formation = chosenFormation;
    squad.startingIds = [
      ...gks.slice(0, req.gk),
      ...defs.slice(0, req.def),
      ...mids.slice(0, req.mid),
      ...fwds.slice(0, req.fwd),
    ];
    const startSet = new Set(squad.startingIds);
    squad.benchIds = squad.squadIds.filter((id) => !startSet.has(id));
  } else {
    // Partial squad fallback: put available players in startingIds up to 11
    squad.startingIds = squad.squadIds.slice(0, 11);
    squad.benchIds = squad.squadIds.slice(11);
  }

  if (!squad.startingIds.includes(squad.captainId)) {
    const best = [...squad.startingIds].sort(
      (a, b) => (PLAYER_SEED_BY_ID.get(b)?.basePrice ?? 0) - (PLAYER_SEED_BY_ID.get(a)?.basePrice ?? 0),
    );
    squad.captainId = best[0] ?? "";
  }
  if (!squad.startingIds.includes(squad.viceCaptainId) || squad.viceCaptainId === squad.captainId) {
    const best = [...squad.startingIds]
      .filter((id) => id !== squad.captainId)
      .sort(
        (a, b) => (PLAYER_SEED_BY_ID.get(b)?.basePrice ?? 0) - (PLAYER_SEED_BY_ID.get(a)?.basePrice ?? 0),
      );
    squad.viceCaptainId = best[0] ?? "";
  }
}

function validateSquadAddition(
  squad: ManagerSquadRecord,
  playerId: string,
  excludePlayerId?: string,
): { ok: true } | { ok: false; error: string } {
  const seed = PLAYER_SEED_BY_ID.get(playerId);
  if (!seed) return { ok: false, error: "Player not found." };

  const currentIds = squad.squadIds.filter((id) => id !== excludePlayerId);
  if (currentIds.includes(playerId)) {
    return { ok: false, error: `${seed.displayName} is already in your squad.` };
  }
  if (currentIds.length >= MAX_SQUAD_SIZE) {
    return { ok: false, error: `Squad is full (${MAX_SQUAD_SIZE}/${MAX_SQUAD_SIZE}). Sell a player first.` };
  }

  const posCount = currentIds.filter((id) => PLAYER_SEED_BY_ID.get(id)?.position === seed.position).length;
  const maxPos = POSITION_LIMITS[seed.position];
  if (posCount >= maxPos) {
    return { ok: false, error: `Position limit reached (${posCount}/${maxPos} ${seed.position}).` };
  }

  const clubCount = currentIds.filter((id) => PLAYER_SEED_BY_ID.get(id)?.clubId === seed.clubId).length;
  if (clubCount >= MAX_PER_CLUB) {
    const clubName = CLUB_BY_ID.get(seed.clubId)?.name ?? seed.clubId;
    return { ok: false, error: `Max ${MAX_PER_CLUB} players allowed from ${clubName}.` };
  }

  return { ok: true };
}

function buildLeaderboard(store: FantasyStore, currentUserId?: string): LeaderboardEntry[] {
  const entries = Object.values(store.squads).map((sq) => {
    const squadValue = roundMoney(
      sq.squadIds.reduce((sum, pid) => sum + (store.market[pid]?.currentPrice ?? 0), 0),
    );
    return {
      userId: sq.userId,
      clubName: sq.clubName,
      lastGwPoints: sq.lastGwPoints,
      totalPoints: sq.totalPoints,
      squadValue,
      bank: roundMoney(sq.budget),
      squadCount: sq.squadIds.length,
      isCurrentUser: Boolean(currentUserId && sq.userId === currentUserId),
    };
  });

  entries.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.lastGwPoints !== a.lastGwPoints) return b.lastGwPoints - a.lastGwPoints;
    return b.squadValue - a.squadValue;
  });

  return entries.map((e, idx) => ({ ...e, rank: idx + 1 }));
}

export function getFantasyOverview(userId?: string) {
  const store = loadStore();
  recountOwnership(store);
  const totalManagers = Object.keys(store.squads).length;

  const squad = userId ? ensureManagerSquad(store, userId) : null;
  const players = EUROPEAN_PLAYERS.map((seed) => toPublicPlayer(store, seed, totalManagers));
  const openOrders = store.orders
    .filter((o) => o.status === "open")
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 120);

  return {
    currentGameweek: store.currentGameweek,
    nextDeadlineIso: store.fixtures[0]?.kickoffIso ?? getUpcomingFridayAnchor(0).toISOString(),
    startingBudget: FANTASY_STARTING_BUDGET,
    maxSquadSize: MAX_SQUAD_SIZE,
    maxPerClub: MAX_PER_CLUB,
    positionLimits: POSITION_LIMITS,
    formations: Object.keys(VALID_FORMATIONS) as FormationKey[],
    scoringRules: SCORING_RULES,
    leagues: EUROPEAN_LEAGUES,
    clubs: EUROPEAN_CLUBS,
    fixtures: store.fixtures,
    players,
    openOrders,
    lastGwResult: store.gwResults[0] ?? null,
    gwHistoryResults: store.gwResults.slice(0, 6),
    leaderboard: buildLeaderboard(store, userId).slice(0, 50),
    squad,
  };
}

export function getFantasyPlayerDetail(playerId: string) {
  const store = loadStore();
  recountOwnership(store);
  const seed = PLAYER_SEED_BY_ID.get(playerId);
  if (!seed) return null;

  const totalManagers = Object.keys(store.squads).length;
  const player = toPublicPlayer(store, seed, totalManagers);
  const orders = store.orders
    .filter((o) => o.playerId === playerId && o.status === "open")
    .sort((a, b) => (a.side === "ask" ? a.price - b.price : b.price - a.price));

  const recentStats = store.gwResults
    .slice(0, 5)
    .map((gw) => ({
      gameweek: gw.gameweek,
      stat: gw.playerStats[playerId] ?? null,
    }))
    .filter((x) => x.stat !== null);

  return {
    player,
    bids: orders.filter((o) => o.side === "bid").sort((a, b) => b.price - a.price),
    asks: orders.filter((o) => o.side === "ask").sort((a, b) => a.price - b.price),
    recentStats,
  };
}

export function getOrCreateManagerSquad(userId: string): ManagerSquadRecord {
  const store = loadStore();
  return ensureManagerSquad(store, userId);
}

export function renameManagerClub(
  userId: string,
  clubNameRaw: string,
): { ok: true; squad: ManagerSquadRecord } | { ok: false; error: string } {
  const cleaned = clubNameRaw.trim().replace(/\s+/g, " ").slice(0, 32);
  if (cleaned.length < 2) {
    return { ok: false, error: "Club name must be at least 2 characters." };
  }
  const store = loadStore();
  const squad = ensureManagerSquad(store, userId);
  squad.clubName = cleaned;
  squad.updatedAt = new Date().toISOString();
  saveStore(store);
  return { ok: true, squad };
}

/**
 * Draft a valid, balanced 15-player European squad within remaining budget.
 */
export function autoFillManagerSquad(
  userId: string,
): { ok: true; squad: ManagerSquadRecord; addedCount: number } | { ok: false; error: string } {
  const store = loadStore();
  const squad = ensureManagerSquad(store, userId);

  if (squad.squadIds.length >= MAX_SQUAD_SIZE) {
    autoAssignLineup(squad);
    saveStore(store);
    return { ok: true, squad, addedCount: 0 };
  }

  let added = 0;
  const positionsOrder: PlayerPosition[] = ["GK", "DEF", "MID", "FWD"];

  const minCostByPos: Record<PlayerPosition, number> = {
    GK: 5.0,
    DEF: 5.1,
    MID: 6.2,
    FWD: 5.8,
  };

  for (const pos of positionsOrder) {
    const target = POSITION_LIMITS[pos];
    while (
      squad.squadIds.filter((id) => PLAYER_SEED_BY_ID.get(id)?.position === pos).length < target
    ) {
      let reserve = 0;
      for (const otherPos of positionsOrder) {
        const have = squad.squadIds.filter(
          (id) => PLAYER_SEED_BY_ID.get(id)?.position === otherPos,
        ).length;
        const need = Math.max(0, POSITION_LIMITS[otherPos] - have - (otherPos === pos ? 1 : 0));
        reserve += need * minCostByPos[otherPos];
      }
      const maxAffordable = Math.max(4.5, squad.budget - reserve);

      const candidates = EUROPEAN_PLAYERS.filter((p) => {
        if (p.position !== pos) return false;
        const check = validateSquadAddition(squad, p.id);
        if (!check.ok) return false;
        const price = store.market[p.id]?.currentPrice ?? p.basePrice;
        return price <= squad.budget + 0.001;
      }).sort((a, b) => {
        const pa = store.market[a.id]?.currentPrice ?? a.basePrice;
        const pb = store.market[b.id]?.currentPrice ?? b.basePrice;
        const aFits = pa <= maxAffordable ? 1 : 0;
        const bFits = pb <= maxAffordable ? 1 : 0;
        if (aFits !== bFits) return bFits - aFits;
        // Favor good value (form/price ratio) with slight randomization
        const va = a.initialForm / Math.max(1, pa);
        const vb = b.initialForm / Math.max(1, pb);
        return vb - va;
      });

      const pick = candidates[0];
      if (!pick) break;

      const price = store.market[pick.id].currentPrice;
      const tick = applyMarketTick(store, pick.id, 1, "buy");
      squad.budget = roundMoney(squad.budget - price);
      squad.squadIds.push(pick.id);
      squad.trades.unshift({
        id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        playerId: pick.id,
        playerName: pick.displayName,
        side: "buy",
        channel: "market",
        price,
        priceBefore: tick.priceBefore,
        priceAfter: tick.priceAfter,
        gameweek: store.currentGameweek,
        createdAt: new Date().toISOString(),
      });
      added++;
    }
  }

  squad.trades = squad.trades.slice(0, 60);
  autoAssignLineup(squad);
  recountOwnership(store);
  squad.updatedAt = new Date().toISOString();
  saveStore(store);

  return { ok: true, squad, addedCount: added };
}

export function buyPlayerFromMarket(
  userId: string,
  playerId: string,
):
  | { ok: true; squad: ManagerSquadRecord; player: PlayerPublicView; pricePaid: number; priceAfter: number }
  | { ok: false; error: string } {
  const store = loadStore();
  const squad = ensureManagerSquad(store, userId);

  const check = validateSquadAddition(squad, playerId);
  if (!check.ok) return check;

  const seed = PLAYER_SEED_BY_ID.get(playerId)!;
  const ms = store.market[playerId];
  const pricePaid = ms.currentPrice;

  if (squad.budget + 0.001 < pricePaid) {
    return {
      ok: false,
      error: `Insufficient budget. Need $${pricePaid.toFixed(1)}M, available $${squad.budget.toFixed(1)}M.`,
    };
  }

  const tick = applyMarketTick(store, playerId, 1, "buy");
  squad.budget = roundMoney(squad.budget - pricePaid);
  squad.squadIds.push(playerId);
  squad.trades.unshift({
    id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    playerId,
    playerName: seed.displayName,
    side: "buy",
    channel: "market",
    price: pricePaid,
    priceBefore: tick.priceBefore,
    priceAfter: tick.priceAfter,
    gameweek: store.currentGameweek,
    createdAt: new Date().toISOString(),
  });
  squad.trades = squad.trades.slice(0, 60);

  autoAssignLineup(squad);
  recountOwnership(store);
  squad.updatedAt = new Date().toISOString();
  saveStore(store);

  return {
    ok: true,
    squad,
    player: toPublicPlayer(store, seed, Object.keys(store.squads).length),
    pricePaid,
    priceAfter: tick.priceAfter,
  };
}

export function sellPlayerToMarket(
  userId: string,
  playerId: string,
):
  | { ok: true; squad: ManagerSquadRecord; player: PlayerPublicView; priceReceived: number; priceAfter: number }
  | { ok: false; error: string } {
  const store = loadStore();
  const squad = ensureManagerSquad(store, userId);

  if (!squad.squadIds.includes(playerId)) {
    return { ok: false, error: "You do not own this player." };
  }

  // Prevent selling a player locked in an open manager ASK order
  const lockedAsk = store.orders.find(
    (o) => o.userId === userId && o.playerId === playerId && o.side === "ask" && o.status === "open",
  );
  if (lockedAsk) {
    return {
      ok: false,
      error: "Cancel your open listing for this player before selling to the market.",
    };
  }

  const seed = PLAYER_SEED_BY_ID.get(playerId)!;
  const priceReceived = store.market[playerId].currentPrice;
  const tick = applyMarketTick(store, playerId, -1, "sell");

  squad.squadIds = squad.squadIds.filter((id) => id !== playerId);
  squad.startingIds = squad.startingIds.filter((id) => id !== playerId);
  squad.benchIds = squad.benchIds.filter((id) => id !== playerId);
  squad.budget = roundMoney(squad.budget + priceReceived);
  squad.trades.unshift({
    id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    playerId,
    playerName: seed.displayName,
    side: "sell",
    channel: "market",
    price: priceReceived,
    priceBefore: tick.priceBefore,
    priceAfter: tick.priceAfter,
    gameweek: store.currentGameweek,
    createdAt: new Date().toISOString(),
  });
  squad.trades = squad.trades.slice(0, 60);

  autoAssignLineup(squad);
  recountOwnership(store);
  squad.updatedAt = new Date().toISOString();
  saveStore(store);

  return {
    ok: true,
    squad,
    player: toPublicPlayer(store, seed, Object.keys(store.squads).length),
    priceReceived,
    priceAfter: tick.priceAfter,
  };
}

export function updateManagerLineup(
  userId: string,
  input: {
    formation: FormationKey;
    startingIds: string[];
    benchIds: string[];
    captainId: string;
    viceCaptainId: string;
  },
): { ok: true; squad: ManagerSquadRecord } | { ok: false; error: string } {
  const store = loadStore();
  const squad = ensureManagerSquad(store, userId);

  const req = VALID_FORMATIONS[input.formation];
  if (!req) {
    return { ok: false, error: "Invalid formation selected." };
  }

  const owned = new Set(squad.squadIds);
  const startUnique = Array.from(new Set(input.startingIds));
  const benchUnique = Array.from(new Set(input.benchIds)).filter((id) => !startUnique.includes(id));

  if (startUnique.some((id) => !owned.has(id)) || benchUnique.some((id) => !owned.has(id))) {
    return { ok: false, error: "Lineup contains players not in your squad." };
  }

  if (squad.squadIds.length === MAX_SQUAD_SIZE) {
    if (startUnique.length !== 11) {
      return { ok: false, error: "Starting XI must contain exactly 11 players." };
    }
    const counts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
    for (const id of startUnique) {
      const pos = PLAYER_SEED_BY_ID.get(id)?.position;
      if (pos) counts[pos]++;
    }
    if (
      counts.GK !== req.gk ||
      counts.DEF !== req.def ||
      counts.MID !== req.mid ||
      counts.FWD !== req.fwd
    ) {
      return {
        ok: false,
        error: `Starting XI does not match ${input.formation} (${req.def} DEF, ${req.mid} MID, ${req.fwd} FWD, 1 GK).`,
      };
    }
  } else if (startUnique.length > 11) {
    return { ok: false, error: "Maximum 11 starters allowed." };
  }

  if (startUnique.length + benchUnique.length !== squad.squadIds.length) {
    // Append any omitted owned player to bench cleanly
    const placed = new Set([...startUnique, ...benchUnique]);
    for (const id of squad.squadIds) {
      if (!placed.has(id)) benchUnique.push(id);
    }
  }

  if (input.captainId && !startUnique.includes(input.captainId)) {
    return { ok: false, error: "Captain must be in the Starting XI." };
  }
  if (input.viceCaptainId && !startUnique.includes(input.viceCaptainId)) {
    return { ok: false, error: "Vice-Captain must be in the Starting XI." };
  }
  if (input.captainId && input.viceCaptainId && input.captainId === input.viceCaptainId) {
    return { ok: false, error: "Captain and Vice-Captain must be different players." };
  }

  squad.formation = input.formation;
  squad.startingIds = startUnique;
  squad.benchIds = benchUnique;
  squad.captainId = input.captainId || startUnique[0] || "";
  squad.viceCaptainId =
    input.viceCaptainId || startUnique.find((id) => id !== squad.captainId) || "";
  squad.updatedAt = new Date().toISOString();
  saveStore(store);

  return { ok: true, squad };
}

/**
 * Free Manager-to-Manager Marketplace Limit Order (BID or ASK).
 */
export function createMarketOrder(
  userId: string,
  input: { playerId: string; side: "bid" | "ask"; price: number },
): { ok: true; order: MarketOrder; squad: ManagerSquadRecord } | { ok: false; error: string } {
  const store = loadStore();
  const squad = ensureManagerSquad(store, userId);
  const seed = PLAYER_SEED_BY_ID.get(input.playerId);
  if (!seed) return { ok: false, error: "Player not found." };

  const cleanPrice = roundPrice(Number(input.price));
  const minP = roundPrice(seed.basePrice * PRICE_FLOOR_FACTOR);
  const maxP = roundPrice(seed.basePrice * PRICE_CEIL_FACTOR);

  if (!Number.isFinite(cleanPrice) || cleanPrice < minP || cleanPrice > maxP) {
    return {
      ok: false,
      error: `Order price for ${seed.displayName} must be between $${minP.toFixed(1)}M and $${maxP.toFixed(1)}M.`,
    };
  }

  if (input.side === "ask") {
    if (!squad.squadIds.includes(input.playerId)) {
      return { ok: false, error: "You must own this player to post an Ask listing." };
    }
    const existingAsk = store.orders.find(
      (o) =>
        o.userId === userId &&
        o.playerId === input.playerId &&
        o.side === "ask" &&
        o.status === "open",
    );
    if (existingAsk) {
      return { ok: false, error: "You already have an open listing for this player." };
    }
  } else {
    const check = validateSquadAddition(squad, input.playerId);
    if (!check.ok) return check;
    if (squad.budget + 0.001 < cleanPrice) {
      return {
        ok: false,
        error: `Insufficient available budget to escrow $${cleanPrice.toFixed(1)}M bid.`,
      };
    }
    squad.budget = roundMoney(squad.budget - cleanPrice);
    squad.escrowBudget = roundMoney(squad.escrowBudget + cleanPrice);
  }

  const order: MarketOrder = {
    id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    playerId: input.playerId,
    userId,
    clubName: squad.clubName,
    side: input.side,
    price: cleanPrice,
    status: "open",
    createdAt: new Date().toISOString(),
  };

  store.orders.unshift(order);
  // Nudge demand subtly based on order book intent (small fractional pressure)
  applyMarketTick(store, input.playerId, input.side === "bid" ? 0.2 : -0.2, input.side === "bid" ? "buy" : "sell");
  saveStore(store);

  return { ok: true, order, squad };
}

export function cancelMarketOrder(
  userId: string,
  orderId: string,
): { ok: true; squad: ManagerSquadRecord } | { ok: false; error: string } {
  const store = loadStore();
  const order = store.orders.find((o) => o.id === orderId);
  if (!order || order.status !== "open") {
    return { ok: false, error: "Open order not found." };
  }
  if (order.userId !== userId) {
    return { ok: false, error: "You can only cancel your own orders." };
  }

  const squad = ensureManagerSquad(store, userId);
  order.status = "cancelled";
  if (order.side === "bid") {
    squad.escrowBudget = roundMoney(Math.max(0, squad.escrowBudget - order.price));
    squad.budget = roundMoney(squad.budget + order.price);
  }
  saveStore(store);
  return { ok: true, squad };
}

export function fillMarketOrder(
  takerUserId: string,
  orderId: string,
): { ok: true; squad: ManagerSquadRecord; order: MarketOrder } | { ok: false; error: string } {
  const store = loadStore();
  const order = store.orders.find((o) => o.id === orderId);
  if (!order || order.status !== "open") {
    return { ok: false, error: "Order is no longer open." };
  }
  if (order.userId === takerUserId) {
    return { ok: false, error: "You cannot fill your own order." };
  }

  const seed = PLAYER_SEED_BY_ID.get(order.playerId);
  if (!seed) return { ok: false, error: "Player not found." };

  const taker = ensureManagerSquad(store, takerUserId);
  const maker = ensureManagerSquad(store, order.userId);

  if (order.side === "ask") {
    // Maker is selling, taker is buying at order.price
    if (!maker.squadIds.includes(order.playerId)) {
      order.status = "cancelled";
      saveStore(store);
      return { ok: false, error: "Seller no longer holds this player." };
    }
    const check = validateSquadAddition(taker, order.playerId);
    if (!check.ok) return check;
    if (taker.budget + 0.001 < order.price) {
      return {
        ok: false,
        error: `Insufficient budget. Need $${order.price.toFixed(1)}M, available $${taker.budget.toFixed(1)}M.`,
      };
    }

    maker.squadIds = maker.squadIds.filter((id) => id !== order.playerId);
    maker.budget = roundMoney(maker.budget + order.price);
    taker.budget = roundMoney(taker.budget - order.price);
    taker.squadIds.push(order.playerId);

    const tick = applyMarketTick(store, order.playerId, 0.8, "buy");
    taker.trades.unshift({
      id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: order.playerId,
      playerName: seed.displayName,
      side: "buy",
      channel: "p2p",
      price: order.price,
      priceBefore: tick.priceBefore,
      priceAfter: tick.priceAfter,
      gameweek: store.currentGameweek,
      createdAt: new Date().toISOString(),
    });
    maker.trades.unshift({
      id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: order.playerId,
      playerName: seed.displayName,
      side: "sell",
      channel: "p2p",
      price: order.price,
      priceBefore: tick.priceBefore,
      priceAfter: tick.priceAfter,
      gameweek: store.currentGameweek,
      createdAt: new Date().toISOString(),
    });
  } else {
    // Maker is buying (escrowed), taker is selling at order.price
    if (!taker.squadIds.includes(order.playerId)) {
      return { ok: false, error: "You do not own this player to sell into the bid." };
    }
    const check = validateSquadAddition(maker, order.playerId);
    if (!check.ok) {
      return { ok: false, error: "Buyer's squad can no longer accept this player." };
    }
    taker.squadIds = taker.squadIds.filter((id) => id !== order.playerId);
    taker.budget = roundMoney(taker.budget + order.price);
    maker.escrowBudget = roundMoney(Math.max(0, maker.escrowBudget - order.price));
    maker.squadIds.push(order.playerId);

    const tick = applyMarketTick(store, order.playerId, -0.5, "sell");
    taker.trades.unshift({
      id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: order.playerId,
      playerName: seed.displayName,
      side: "sell",
      channel: "p2p",
      price: order.price,
      priceBefore: tick.priceBefore,
      priceAfter: tick.priceAfter,
      gameweek: store.currentGameweek,
      createdAt: new Date().toISOString(),
    });
    maker.trades.unshift({
      id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: order.playerId,
      playerName: seed.displayName,
      side: "buy",
      channel: "p2p",
      price: order.price,
      priceBefore: tick.priceBefore,
      priceAfter: tick.priceAfter,
      gameweek: store.currentGameweek,
      createdAt: new Date().toISOString(),
    });
  }

  order.status = "filled";
  order.filledByUserId = takerUserId;
  order.filledAt = new Date().toISOString();

  autoAssignLineup(maker);
  autoAssignLineup(taker);
  recountOwnership(store);
  saveStore(store);

  return { ok: true, squad: taker, order };
}

function seededRandom(seedStr: string): () => number {
  let h = crypto.createHash("sha256").update(seedStr).digest().readUInt32BE(0) || 1;
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };
}

function samplePoisson(lambda: number, rand: () => number): number {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rand();
  } while (p > L && k < 7);
  return k - 1;
}

/**
 * Simulate all European fixtures for the current Gameweek, calculate exact
 * traditional fantasy scores for every player, update all manager squads,
 * nudge post-GW supply/demand prices, and advance to the next week ahead.
 */
export function simulateCurrentGameweek(): {
  result: GameweekResultRecord;
  nextGameweek: number;
} {
  const store = loadStore();
  const gw = store.currentGameweek;
  const rand = seededRandom(`gw:${gw}:${Date.now()}:${Math.random()}`);
  const playerStats: Record<string, PlayerMatchStatLine> = {};
  const finishedFixtures: FantasyFixture[] = [];

  for (const fx of store.fixtures) {
    const home = CLUB_BY_ID.get(fx.homeClubId)!;
    const away = CLUB_BY_ID.get(fx.awayClubId)!;

    // Expected goals driven by club attack vs opponent defense + modest home advantage
    const homeLambda = clamp(1.38 + (home.attackRating - away.defenseRating) * 0.055, 0.35, 3.4);
    const awayLambda = clamp(1.08 + (away.attackRating - home.defenseRating) * 0.055, 0.3, 3.0);

    const homeGoals = samplePoisson(homeLambda, rand);
    const awayGoals = samplePoisson(awayLambda, rand);

    finishedFixtures.push({
      ...fx,
      status: "finished",
      homeGoals,
      awayGoals,
    });

    const fixtureStatLines: PlayerMatchStatLine[] = [];

    const simulateSide = (clubId: string, oppShort: string, isHome: boolean, scored: number, conceded: number) => {
      const clubPlayers = EUROPEAN_PLAYERS.filter((p) => p.clubId === clubId);
      const gk = clubPlayers.find((p) => p.position === "GK");
      const outfield = clubPlayers.filter((p) => p.position !== "GK");

      // Allocate goals & assists weighted by attackSkill
      const goalCounts = new Map<string, number>();
      const assistCounts = new Map<string, number>();

      const pickWeighted = (pool: FantasyPlayerSeed[], boostPen = false): FantasyPlayerSeed => {
        const weights = pool.map((p) => {
          const base = Math.max(5, p.attackSkill - (p.position === "DEF" ? 20 : 0));
          return boostPen && p.penaltyTaker ? base * 1.45 : base;
        });
        const totalW = weights.reduce((a, b) => a + b, 0);
        let r = rand() * totalW;
        for (let i = 0; i < pool.length; i++) {
          r -= weights[i];
          if (r <= 0) return pool[i];
        }
        return pool[pool.length - 1];
      };

      for (let g = 0; g < scored; g++) {
        if (outfield.length === 0) break;
        const scorer = pickWeighted(outfield, true);
        goalCounts.set(scorer.id, (goalCounts.get(scorer.id) ?? 0) + 1);
        if (rand() < 0.78 && outfield.length > 1) {
          const assisterPool = outfield.filter((p) => p.id !== scorer.id);
          const assister = pickWeighted(assisterPool, false);
          assistCounts.set(assister.id, (assistCounts.get(assister.id) ?? 0) + 1);
        }
      }

      const penSavedId = gk && rand() < 0.08 ? gk.id : null;
      const penMissTarget =
        rand() < 0.06
          ? outfield.find((p) => p.penaltyTaker) ?? outfield[0] ?? null
          : null;

      for (const p of clubPlayers) {
        const plays = rand() < p.starterChance;
        const minutes = plays
          ? rand() < 0.84
            ? 90
            : Math.max(55, Math.floor(60 + rand() * 28))
          : rand() < 0.35
          ? Math.max(10, Math.floor(rand() * 40))
          : 0;

        const goals = minutes > 0 ? (goalCounts.get(p.id) ?? 0) : 0;
        const assists = minutes > 0 ? (assistCounts.get(p.id) ?? 0) : 0;
        const cleanSheet = minutes >= 60 && conceded === 0;
        const saves =
          p.position === "GK" && minutes >= 60
            ? clamp(Math.round(conceded * 1.1 + rand() * 4.5), 0, 9)
            : 0;
        const penaltiesSaved = penSavedId === p.id && minutes > 0 ? 1 : 0;
        const penaltiesMissed =
          penMissTarget?.id === p.id && minutes > 0 && penaltiesSaved === 0 ? 1 : 0;
        const yellowCards = minutes > 0 && rand() < (p.position === "DEF" ? 0.22 : 0.14) ? 1 : 0;
        const redCards = minutes > 0 && rand() < 0.015 ? 1 : 0;
        const ownGoals =
          minutes > 0 && (p.position === "DEF" || p.position === "GK") && conceded > 0 && rand() < 0.02
            ? 1
            : 0;

        // Compute realistic Bonus Points System (BPS) score
        const bps =
          minutes * 0.08 +
          goals * (p.position === "FWD" ? 24 : p.position === "MID" ? 20 : 18) +
          assists * 12 +
          (cleanSheet ? (p.position === "GK" || p.position === "DEF" ? 14 : 4) : 0) +
          saves * 2.5 +
          penaltiesSaved * 18 -
          penaltiesMissed * 12 -
          yellowCards * 4 -
          redCards * 14 -
          ownGoals * 10 +
          rand() * 10;

        const line: PlayerMatchStatLine = {
          playerId: p.id,
          fixtureId: fx.id,
          clubId,
          opponentShort: oppShort,
          isHome,
          minutes,
          goals,
          assists,
          cleanSheet,
          saves,
          penaltiesSaved,
          penaltiesMissed,
          goalsConceded: minutes > 0 ? conceded : 0,
          yellowCards,
          redCards,
          ownGoals,
          bps: Math.round(Math.max(0, bps)),
          bonusPoints: 0,
          points: 0,
          breakdown: [],
        };
        fixtureStatLines.push(line);
      }
    };

    simulateSide(home.id, away.shortName, true, homeGoals, awayGoals);
    simulateSide(away.id, home.shortName, false, awayGoals, homeGoals);

    // Assign classic BPS bonus points: +3, +2, +1 to top 3 performers in fixture
    fixtureStatLines.sort((a, b) => b.bps - a.bps);
    const bonusLadder = [3, 2, 1];
    for (let i = 0; i < Math.min(3, fixtureStatLines.length); i++) {
      if (fixtureStatLines[i].minutes > 0) {
        fixtureStatLines[i].bonusPoints = bonusLadder[i];
      }
    }

    for (const line of fixtureStatLines) {
      const seed = PLAYER_SEED_BY_ID.get(line.playerId)!;
      const scored = calculateTraditionalFantasyPoints(seed.position, line);
      line.points = scored.points;
      line.breakdown = scored.breakdown;
      playerStats[line.playerId] = line;
    }
  }

  // Update player market stats, form, and post-GW demand/supply price shifts
  for (const p of EUROPEAN_PLAYERS) {
    const ms = store.market[p.id];
    const stat = playerStats[p.id];
    if (!ms || !stat) continue;

    ms.prevPrice = ms.currentPrice;
    ms.lastGwPoints = stat.points;
    ms.totalPoints += stat.points;
    ms.form = Number((ms.form * 0.55 + stat.points * 0.45).toFixed(1));

    // Performance drives real post-week market demand/supply shift
    const perfSignal = clamp((stat.points - 4.5) * 0.42, -1.8, 3.2);
    applyMarketTick(store, p.id, perfSignal, "gw");
  }

  // Score every manager squad with Auto-Subs + Captain ×2 (fallback to Vice-Captain)
  for (const squad of Object.values(store.squads)) {
    const startIds = [...squad.startingIds];
    const autoSubs: Array<{ outId: string; inId: string }> = [];

    for (let i = 0; i < startIds.length; i++) {
      const sid = startIds[i];
      const st = playerStats[sid];
      if (st && st.minutes === 0) {
        const outPos = PLAYER_SEED_BY_ID.get(sid)?.position;
        const subIdx = squad.benchIds.findIndex((bid) => {
          const bst = playerStats[bid];
          if (!bst || bst.minutes === 0) return false;
          const bPos = PLAYER_SEED_BY_ID.get(bid)?.position;
          return outPos === "GK" ? bPos === "GK" : bPos !== "GK";
        });
        if (subIdx >= 0) {
          const inId = squad.benchIds[subIdx];
          if (!autoSubs.some((s) => s.inId === inId)) {
            startIds[i] = inId;
            autoSubs.push({ outId: sid, inId });
          }
        }
      }
    }

    const capStat = playerStats[squad.captainId];
    const captainEffectiveId =
      capStat && capStat.minutes > 0
        ? squad.captainId
        : squad.viceCaptainId || squad.captainId;

    let gwTotal = 0;
    const playerPoints: Record<string, number> = {};
    for (const pid of startIds) {
      const pts = playerStats[pid]?.points ?? 0;
      const eff = pid === captainEffectiveId ? pts * 2 : pts;
      playerPoints[pid] = eff;
      gwTotal += eff;
    }

    const activeStartSet = new Set(startIds);
    const benchPoints = squad.squadIds
      .filter((id) => !activeStartSet.has(id))
      .reduce((sum, id) => sum + (playerStats[id]?.points ?? 0), 0);

    const entry: GameweekHistoryEntry = {
      gameweek: gw,
      points: gwTotal,
      captainId: squad.captainId,
      captainEffectiveId,
      benchPoints,
      autoSubs,
      playerPoints,
      timestamp: new Date().toISOString(),
    };

    squad.lastGwPoints = gwTotal;
    squad.totalPoints += gwTotal;
    squad.gwHistory.unshift(entry);
    squad.gwHistory = squad.gwHistory.slice(0, 20);
    squad.updatedAt = new Date().toISOString();
  }

  const topPerformers = Object.values(playerStats)
    .sort((a, b) => b.points - a.points)
    .slice(0, 6)
    .map((st) => {
      const seed = PLAYER_SEED_BY_ID.get(st.playerId)!;
      const club = CLUB_BY_ID.get(seed.clubId)!;
      const bits: string[] = [];
      if (st.goals > 0) bits.push(`${st.goals}G`);
      if (st.assists > 0) bits.push(`${st.assists}A`);
      if (st.cleanSheet) bits.push("CS");
      if (st.saves >= 3) bits.push(`${st.saves}SV`);
      if (st.bonusPoints > 0) bits.push(`+${st.bonusPoints}B`);
      return {
        playerId: seed.id,
        name: seed.name,
        clubShort: club.shortName,
        position: seed.position,
        points: st.points,
        summary: bits.join(" · ") || `${st.minutes}'`,
      };
    });

  const result: GameweekResultRecord = {
    gameweek: gw,
    simulatedAt: new Date().toISOString(),
    fixtures: finishedFixtures,
    playerStats,
    topPerformers,
  };

  store.gwResults.unshift(result);
  store.gwResults = store.gwResults.slice(0, 12);
  store.currentGameweek = gw + 1;
  store.fixtures = generateFixturesForGameweek(store.currentGameweek);
  saveStore(store);

  return { result, nextGameweek: store.currentGameweek };
}
