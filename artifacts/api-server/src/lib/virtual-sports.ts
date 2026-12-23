import crypto from "crypto";
import fs from "fs";
import path from "path";
import {
  clampDecimalOdds,
  type EventStatus,
  type MarketKey,
  type SportsEvent,
  type SportsMarket,
  type SportsOutcome,
} from "./sportsbook-types";

export type VirtualSportId = "eafc27" | "nba2k";

interface VirtualTeam {
  name: string;
  short: string;
  rating: number; // 0.65 - 1.00 relative strength
}

interface VirtualLeagueConfig {
  sport: VirtualSportId;
  leagueId: string;
  leagueTitle: string;
  slotDurationSec: number; // Total cycle per slot (pre-match + play + post-match display)
  matchDurationSec: number; // Active playing window
  preMatchLeadSec: number; // Upcoming display offset
  matchesPerSlot: number;
  teams: VirtualTeam[];
  gamers: string[];
}

const DATA_DIR = path.resolve(process.cwd(), ".data");
const VIRTUAL_SEED_FILE = path.join(DATA_DIR, "sidebet_virtual_seed.txt");

let cachedSecretSeed: string | null = null;

function getServerVirtualSeed(): string {
  if (cachedSecretSeed) return cachedSecretSeed;
  const envSeed = process.env.SPORTSBOOK_VIRTUAL_SEED?.trim();
  if (envSeed && envSeed.length >= 16) {
    cachedSecretSeed = envSeed;
    return cachedSecretSeed;
  }
  try {
    if (fs.existsSync(VIRTUAL_SEED_FILE)) {
      const stored = fs.readFileSync(VIRTUAL_SEED_FILE, "utf-8").trim();
      if (stored.length >= 16) {
        cachedSecretSeed = stored;
        return cachedSecretSeed;
      }
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(VIRTUAL_SEED_FILE, generated, "utf-8");
    cachedSecretSeed = generated;
    return cachedSecretSeed;
  } catch {
    cachedSecretSeed = crypto.randomBytes(32).toString("hex");
    return cachedSecretSeed;
  }
}

function hmacUnit(label: string): number {
  const digest = crypto
    .createHmac("sha256", getServerVirtualSeed())
    .update(label)
    .digest();
  const num = digest.readUInt32BE(0);
  return num / 0x100000000;
}

function hmacInt(label: string, maxExclusive: number): number {
  return Math.floor(hmacUnit(label) * maxExclusive);
}

function poissonSample(lambda: number, seedPrefix: string): number {
  const l = Math.exp(-Math.max(0.05, lambda));
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= Math.max(1e-7, hmacUnit(`${seedPrefix}:p:${k}`));
  } while (p > l && k < 12);
  return k - 1;
}

function formatPointDisplay(point: number): string {
  return point > 0 ? `+${point}` : `${point}`;
}

const VIRTUAL_LEAGUES: VirtualLeagueConfig[] = [
  {
    sport: "eafc27",
    leagueId: "champions",
    leagueTitle: "EA FC 27 · Champions Clash",
    slotDurationSec: 480, // 8-minute rolling slots
    matchDurationSec: 360, // 6 minutes of live play (90 virtual mins)
    preMatchLeadSec: 0,
    matchesPerSlot: 3,
    teams: [
      { name: "Real Madrid", short: "RMA", rating: 0.96 },
      { name: "Manchester City", short: "MCI", rating: 0.95 },
      { name: "Arsenal", short: "ARS", rating: 0.92 },
      { name: "FC Barcelona", short: "BAR", rating: 0.93 },
      { name: "Bayern Munich", short: "BAY", rating: 0.92 },
      { name: "Paris SG", short: "PSG", rating: 0.91 },
      { name: "Liverpool", short: "LIV", rating: 0.94 },
      { name: "Inter Milan", short: "INT", rating: 0.89 },
      { name: "Atlético Madrid", short: "ATM", rating: 0.87 },
      { name: "Bayer Leverkusen", short: "B04", rating: 0.88 },
      { name: "Borussia Dortmund", short: "BVB", rating: 0.86 },
      { name: "Juventus", short: "JUV", rating: 0.85 },
    ],
    gamers: [
      "ViperFC",
      "Kairo27",
      "NovaSkill",
      "BlitzPro",
      "ZekoFC",
      "RexoPlay",
      "TikiTaka",
      "Mamba27",
      "DriblX",
      "PulseFC",
      "SolaPro",
      "Clutch99",
    ],
  },
  {
    sport: "eafc27",
    leagueId: "premier",
    leagueTitle: "EA FC 27 · Cyber Premier League",
    slotDurationSec: 600,
    matchDurationSec: 420,
    preMatchLeadSec: 120,
    matchesPerSlot: 2,
    teams: [
      { name: "Manchester Utd", short: "MUN", rating: 0.85 },
      { name: "Chelsea", short: "CHE", rating: 0.87 },
      { name: "Tottenham", short: "TOT", rating: 0.86 },
      { name: "Newcastle Utd", short: "NEW", rating: 0.85 },
      { name: "Aston Villa", short: "AVL", rating: 0.84 },
      { name: "AC Milan", short: "ACM", rating: 0.86 },
      { name: "Napoli", short: "NAP", rating: 0.85 },
      { name: "AS Roma", short: "ROM", rating: 0.81 },
    ],
    gamers: [
      "ApexGK",
      "Koda27",
      "StrikerZ",
      "FinesseX",
      "NeoFoot",
      "AceShot",
      "BoroPro",
      "Veloce",
    ],
  },
  {
    sport: "eafc27",
    leagueId: "nations",
    leagueTitle: "EA FC 27 · Nations Cup",
    slotDurationSec: 720,
    matchDurationSec: 480,
    preMatchLeadSec: 240,
    matchesPerSlot: 2,
    teams: [
      { name: "France", short: "FRA", rating: 0.96 },
      { name: "Argentina", short: "ARG", rating: 0.95 },
      { name: "Spain", short: "ESP", rating: 0.94 },
      { name: "England", short: "ENG", rating: 0.92 },
      { name: "Brazil", short: "BRA", rating: 0.92 },
      { name: "Portugal", short: "POR", rating: 0.91 },
      { name: "Germany", short: "GER", rating: 0.90 },
      { name: "Netherlands", short: "NED", rating: 0.89 },
      { name: "Nigeria", short: "NGA", rating: 0.84 },
      { name: "Morocco", short: "MAR", rating: 0.85 },
    ],
    gamers: [
      "Samba27",
      "EagleFC",
      "AtlasPro",
      "GaloX",
      "LusoFC",
      "Oranje",
      "Tango9",
      "Furia27",
      "LesBleus",
      "KaiserX",
    ],
  },
  {
    sport: "nba2k",
    leagueId: "arena",
    leagueTitle: "NBA 2K · Cyber Arena",
    slotDurationSec: 540, // 9-minute rolling slots
    matchDurationSec: 400, // ~6.6 min live 4-quarter action
    preMatchLeadSec: 0,
    matchesPerSlot: 3,
    teams: [
      { name: "LA Lakers", short: "LAL", rating: 0.92 },
      { name: "Boston Celtics", short: "BOS", rating: 0.96 },
      { name: "Denver Nuggets", short: "DEN", rating: 0.94 },
      { name: "Milwaukee Bucks", short: "MIL", rating: 0.90 },
      { name: "Golden State Warriors", short: "GSW", rating: 0.89 },
      { name: "Phoenix Suns", short: "PHX", rating: 0.89 },
      { name: "OKC Thunder", short: "OKC", rating: 0.93 },
      { name: "New York Knicks", short: "NYK", rating: 0.90 },
      { name: "Dallas Mavericks", short: "DAL", rating: 0.91 },
      { name: "Minnesota Timberwolves", short: "MIN", rating: 0.89 },
      { name: "Miami Heat", short: "MIA", rating: 0.86 },
      { name: "Philadelphia 76ers", short: "PHI", rating: 0.88 },
    ],
    gamers: [
      "GreenLight",
      "DunkLord",
      "Ankle2K",
      "Splash99",
      "IsoKing",
      "Mamba2K",
      "SkyHook",
      "SwishPro",
      "LockDown",
      "RimRun",
      "FadeX",
      "HoopsOG",
    ],
  },
  {
    sport: "nba2k",
    leagueId: "proam",
    leagueTitle: "NBA 2K · Pro-Am Masters",
    slotDurationSec: 660,
    matchDurationSec: 450,
    preMatchLeadSec: 150,
    matchesPerSlot: 2,
    teams: [
      { name: "Cleveland Cavaliers", short: "CLE", rating: 0.89 },
      { name: "Memphis Grizzlies", short: "MEM", rating: 0.87 },
      { name: "LA Clippers", short: "LAC", rating: 0.86 },
      { name: "Houston Rockets", short: "HOU", rating: 0.85 },
      { name: "Indiana Pacers", short: "IND", rating: 0.86 },
      { name: "Sacramento Kings", short: "SAC", rating: 0.84 },
      { name: "Orlando Magic", short: "ORL", rating: 0.84 },
      { name: "San Antonio Spurs", short: "SAS", rating: 0.83 },
    ],
    gamers: [
      "Buzzer2K",
      "TripleD",
      "StepBack",
      "Corner3",
      "AlleyOop",
      "PaintGod",
      "Clutch2K",
      "FastBrk",
    ],
  },
];

function computeSoccerMarkets(
  seedId: string,
  homeTeam: string,
  awayTeam: string,
  homeShort: string,
  awayShort: string,
  pHomeBase: number,
  pDrawBase: number,
  pAwayBase: number,
  expectedTotalGoals: number,
  liveState?: { score: { home: number; away: number }; progress: number },
): SportsMarket[] {
  const overround = 1.06;

  let pHome = pHomeBase;
  let pDraw = pDrawBase;
  let pAway = pAwayBase;

  if (liveState) {
    const remaining = Math.max(0.03, 1 - liveState.progress);
    const diff = liveState.score.home - liveState.score.away;
    const leadWeight = (diff * 1.15) / Math.sqrt(remaining + 0.12);
    const rawH = Math.exp(Math.max(-5, Math.min(5, leadWeight * 0.72))) * pHomeBase;
    const rawA = Math.exp(Math.max(-5, Math.min(5, -leadWeight * 0.72))) * pAwayBase;
    const drawDecay = diff === 0 ? 1 + (1 - remaining) * 0.65 : Math.exp(-Math.abs(diff) * (1.25 / Math.sqrt(remaining + 0.2)));
    const rawD = pDrawBase * drawDecay;
    const total = rawH + rawD + rawA;
    pHome = Math.min(0.95, Math.max(0.02, rawH / total));
    pDraw = Math.min(0.85, Math.max(0.02, rawD / total));
    pAway = Math.min(0.95, Math.max(0.02, rawA / total));
  }

  const sum = pHome + pDraw + pAway;
  const nH = pHome / sum;
  const nD = pDraw / sum;
  const nA = pAway / sum;

  const hPrice = clampDecimalOdds(1 / (nH * overround));
  const dPrice = clampDecimalOdds(1 / (nD * overround));
  const aPrice = clampDecimalOdds(1 / (nA * overround));

  const dc1X = clampDecimalOdds(1 / (Math.min(0.97, nH + nD) * overround));
  const dc12 = clampDecimalOdds(1 / (Math.min(0.97, nH + nA) * overround));
  const dcX2 = clampDecimalOdds(1 / (Math.min(0.97, nD + nA) * overround));

  const dnbSum = Math.max(0.05, nH + nA);
  const dnbHome = clampDecimalOdds(1 / ((nH / dnbSum) * 1.05));
  const dnbAway = clampDecimalOdds(1 / ((nA / dnbSum) * 1.05));

  const currentTotal = liveState ? liveState.score.home + liveState.score.away : 0;
  const remainingGoals = liveState
    ? expectedTotalGoals * Math.max(0.06, 1 - liveState.progress)
    : expectedTotalGoals;
  const targetLineBase = currentTotal + remainingGoals;
  // Choose crisp .5 line closest to expectation (minimum 2.5 pre-match)
  const totalLine = Math.max(
    liveState ? currentTotal + 0.5 : 2.5,
    Math.floor(targetLineBase) + 0.5,
  );
  const goalDiffFromLine = targetLineBase - totalLine;
  const pOver = Math.min(0.88, Math.max(0.12, 0.5 + goalDiffFromLine * 0.28));
  const pUnder = 1 - pOver;

  const homeSpread = nH >= nA ? -0.5 : 0.5;
  const awaySpread = Number((-homeSpread).toFixed(1));
  const spreadHomeProb = homeSpread < 0 ? nH : Math.min(0.92, nH + nD);
  const spreadAwayProb = 1 - spreadHomeProb;

  const markets: SportsMarket[] = [
    {
      key: "h2h",
      label: "1X2 Full Time",
      outcomes: [
        { id: "h2h:home", name: homeTeam, label: "1", price: hPrice },
        { id: "h2h:draw", name: "Draw", label: "X", price: dPrice },
        { id: "h2h:away", name: awayTeam, label: "2", price: aPrice },
      ],
    },
    {
      key: "totals",
      label: "Total Goals (O/U)",
      outcomes: [
        {
          id: `totals:over:${totalLine}`,
          name: "Over",
          label: `O ${totalLine}`,
          price: clampDecimalOdds(1 / (pOver * overround)),
          point: totalLine,
        },
        {
          id: `totals:under:${totalLine}`,
          name: "Under",
          label: `U ${totalLine}`,
          price: clampDecimalOdds(1 / (pUnder * overround)),
          point: totalLine,
        },
      ],
    },
    {
      key: "spreads",
      label: "Asian Handicap",
      outcomes: [
        {
          id: `spreads:home:${homeSpread}`,
          name: homeTeam,
          label: `${homeShort} ${formatPointDisplay(homeSpread)}`,
          price: clampDecimalOdds(1 / (Math.max(0.08, spreadHomeProb) * overround)),
          point: homeSpread,
        },
        {
          id: `spreads:away:${awaySpread}`,
          name: awayTeam,
          label: `${awayShort} ${formatPointDisplay(awaySpread)}`,
          price: clampDecimalOdds(1 / (Math.max(0.08, spreadAwayProb) * overround)),
          point: awaySpread,
        },
      ],
    },
    {
      key: "double_chance",
      label: "Double Chance",
      outcomes: [
        { id: "dc:1x", name: `${homeTeam} or Draw`, label: "1X", price: dc1X },
        { id: "dc:12", name: `${homeTeam} or ${awayTeam}`, label: "12", price: dc12 },
        { id: "dc:x2", name: `Draw or ${awayTeam}`, label: "X2", price: dcX2 },
      ],
    },
  ];

  // Omit BTTS market in live play if both teams have already scored (market settled)
  const bothScored = liveState ? liveState.score.home > 0 && liveState.score.away > 0 : false;
  if (!bothScored) {
    const remFrac = liveState ? Math.max(0.1, 1 - liveState.progress) : 1;
    const pHomeZero = liveState && liveState.score.home > 0 ? 0 : Math.exp(-expectedTotalGoals * 0.52 * remFrac);
    const pAwayZero = liveState && liveState.score.away > 0 ? 0 : Math.exp(-expectedTotalGoals * 0.48 * remFrac);
    const pBttsYes = Math.min(0.88, Math.max(0.12, (1 - pHomeZero) * (1 - pAwayZero)));
    const pBttsNo = 1 - pBttsYes;
    markets.push({
      key: "btts",
      label: "Both Teams to Score",
      outcomes: [
        { id: "btts:yes", name: "Both Score (Yes)", label: "GG", price: clampDecimalOdds(1 / (pBttsYes * overround)) },
        { id: "btts:no", name: "Both Score (No)", label: "NG", price: clampDecimalOdds(1 / (pBttsNo * overround)) },
      ],
    });
  }

  markets.push(
    {
      key: "draw_no_bet",
      label: "Draw No Bet",
      outcomes: [
        { id: "dnb:home", name: `${homeTeam} (DNB)`, label: homeShort, price: dnbHome },
        { id: "dnb:away", name: `${awayTeam} (DNB)`, label: awayShort, price: dnbAway },
      ],
    },
    {
      key: "odd_even",
      label: "Total Goals Odd/Even",
      outcomes: [
        { id: "oe:odd", name: "Odd Goals", label: "Odd", price: clampDecimalOdds(1.91 + (hmacUnit(`${seedId}:oe`) - 0.5) * 0.08) },
        { id: "oe:even", name: "Even Goals", label: "Even", price: clampDecimalOdds(1.89 - (hmacUnit(`${seedId}:oe`) - 0.5) * 0.08) },
      ],
    },
  );

  return markets;
}

function computeBasketballMarkets(
  seedId: string,
  homeTeam: string,
  awayTeam: string,
  homeShort: string,
  awayShort: string,
  pHomeBase: number,
  expectedTotalPts: number,
  expectedMargin: number,
  liveState?: { score: { home: number; away: number }; progress: number },
): SportsMarket[] {
  const overround = 1.055;
  let pHome = pHomeBase;

  if (liveState) {
    const remaining = Math.max(0.03, 1 - liveState.progress);
    const diff = liveState.score.home - liveState.score.away;
    const expectedFinalDiff = diff + expectedMargin * remaining;
    const stdRemaining = Math.max(2.2, 13.5 * Math.sqrt(remaining));
    const z = expectedFinalDiff / stdRemaining;
    pHome = Math.min(0.96, Math.max(0.04, 1 / (1 + Math.exp(-z * 1.55))));
  }
  const pAway = 1 - pHome;

  const hPrice = clampDecimalOdds(1 / (pHome * overround));
  const aPrice = clampDecimalOdds(1 / (pAway * overround));

  const currentTotal = liveState ? liveState.score.home + liveState.score.away : 0;
  const remainingPts = liveState
    ? expectedTotalPts * Math.max(0.04, 1 - liveState.progress)
    : expectedTotalPts;
  const liveProjTotal = currentTotal + remainingPts;
  const totalLine = Math.floor(liveProjTotal) + 0.5;
  const oSwing = (hmacUnit(`${seedId}:ou`) - 0.5) * 0.14;

  const currentMargin = liveState ? liveState.score.home - liveState.score.away : 0;
  const projMargin = currentMargin + (liveState ? expectedMargin * Math.max(0.04, 1 - liveState.progress) : expectedMargin);
  const homeSpread = -Math.round(projMargin * 2) / 2;
  const normHomeSpread = homeSpread === 0 ? -1.5 : Number((Math.floor(homeSpread) + 0.5).toFixed(1));
  const awaySpread = Number((-normHomeSpread).toFixed(1));
  const sSwing = (hmacUnit(`${seedId}:sp`) - 0.5) * 0.12;

  return [
    {
      key: "h2h",
      label: "Match Winner",
      outcomes: [
        { id: "h2h:home", name: homeTeam, label: "1", price: hPrice },
        { id: "h2h:away", name: awayTeam, label: "2", price: aPrice },
      ],
    },
    {
      key: "totals",
      label: "Total Points (O/U)",
      outcomes: [
        {
          id: `totals:over:${totalLine}`,
          name: "Over",
          label: `O ${totalLine}`,
          price: clampDecimalOdds(1.9 + oSwing),
          point: totalLine,
        },
        {
          id: `totals:under:${totalLine}`,
          name: "Under",
          label: `U ${totalLine}`,
          price: clampDecimalOdds(1.9 - oSwing),
          point: totalLine,
        },
      ],
    },
    {
      key: "spreads",
      label: "Point Spread",
      outcomes: [
        {
          id: `spreads:home:${normHomeSpread}`,
          name: homeTeam,
          label: `${homeShort} ${formatPointDisplay(normHomeSpread)}`,
          price: clampDecimalOdds(1.9 + sSwing),
          point: normHomeSpread,
        },
        {
          id: `spreads:away:${awaySpread}`,
          name: awayTeam,
          label: `${awayShort} ${formatPointDisplay(awaySpread)}`,
          price: clampDecimalOdds(1.9 - sSwing),
          point: awaySpread,
        },
      ],
    },
    {
      key: "odd_even",
      label: "Total Points Odd/Even",
      outcomes: [
        { id: "oe:odd", name: "Odd Points", label: "Odd", price: clampDecimalOdds(1.9 + (hmacUnit(`${seedId}:oe`) - 0.5) * 0.08) },
        { id: "oe:even", name: "Even Points", label: "Even", price: clampDecimalOdds(1.9 - (hmacUnit(`${seedId}:oe`) - 0.5) * 0.08) },
      ],
    },
  ];
}

function buildVirtualEvent(
  league: VirtualLeagueConfig,
  slot: number,
  matchIdx: number,
  nowMs: number,
): SportsEvent {
  const seedKey = `v:${league.sport}:${league.leagueId}:${slot}:${matchIdx}`;
  const eventId = `virtual_${league.sport}_${league.leagueId}_${slot}_${matchIdx}`;

  // Deterministic distinct team pairing inside the slot
  const teamCount = league.teams.length;
  const offset = hmacInt(`${seedKey}:pair`, teamCount);
  const homeIdx = (offset + matchIdx * 2) % teamCount;
  let awayIdx = (offset + matchIdx * 2 + 1 + hmacInt(`${seedKey}:away`, Math.max(1, teamCount - 2))) % teamCount;
  if (awayIdx === homeIdx) {
    awayIdx = (homeIdx + 1) % teamCount;
  }

  const homeObj = league.teams[homeIdx];
  const awayObj = league.teams[awayIdx];
  const homeGamer = league.gamers[hmacInt(`${seedKey}:hg`, league.gamers.length)];
  const awayGamer = league.gamers[
    (hmacInt(`${seedKey}:ag`, league.gamers.length - 1) + league.gamers.indexOf(homeGamer) + 1) %
      league.gamers.length
  ];

  const homeTeam = `${homeObj.name} (${homeGamer})`;
  const awayTeam = `${awayObj.name} (${awayGamer})`;

  // Slot kickoff timing
  const startSec = slot * league.slotDurationSec + league.preMatchLeadSec + matchIdx * 45;
  const endSec = startSec + league.matchDurationSec;
  const nowSec = nowMs / 1000;

  let status: EventStatus = "upcoming";
  let progress = 0;
  let statusDetail = "";

  if (nowSec < startSec) {
    status = "upcoming";
    progress = 0;
    statusDetail = new Date(startSec * 1000).toISOString().slice(11, 16) + " UTC";
  } else if (nowSec < endSec) {
    status = "live";
    progress = Math.min(0.99, Math.max(0.01, (nowSec - startSec) / league.matchDurationSec));
    if (league.sport === "eafc27") {
      const minute = Math.min(90, Math.max(1, Math.floor(progress * 90)));
      statusDetail = minute >= 44 && minute <= 46 ? "HT" : `${minute}'`;
    } else {
      const qProgress = progress * 4;
      const quarter = Math.min(4, Math.floor(qProgress) + 1);
      const fracLeft = 1 - (qProgress - Math.floor(qProgress));
      const totalQSec = Math.max(0, Math.round(fracLeft * 180));
      const mm = String(Math.floor(totalQSec / 60)).padStart(1, "0");
      const ss = String(totalQSec % 60).padStart(2, "0");
      statusDetail = quarter === 2 && totalQSec < 6 ? "HT" : `Q${quarter} ${mm}:${ss}`;
    }
  } else {
    status = "finished";
    progress = 1;
    statusDetail = league.sport === "eafc27" ? "FT" : "Final";
  }

  const ratingDiff = homeObj.rating - awayObj.rating;

  if (league.sport === "eafc27") {
    // High-energy EA FC 27 goal rates (~3.2 - 3.9 goals per game)
    const expHome = Math.max(0.8, 1.75 + ratingDiff * 3.1 + (hmacUnit(`${seedKey}:eh`) - 0.5) * 0.45);
    const expAway = Math.max(0.65, 1.55 - ratingDiff * 3.1 + (hmacUnit(`${seedKey}:ea`) - 0.5) * 0.45);
    const expTotal = expHome + expAway;

    const finalHome = poissonSample(expHome, `${seedKey}:fh`);
    const finalAway = poissonSample(expAway, `${seedKey}:fa`);

    // Deterministic goal timestamps inside [0.04, 0.96]
    let currentHome = 0;
    let currentAway = 0;
    if (status === "finished") {
      currentHome = finalHome;
      currentAway = finalAway;
    } else if (status === "live") {
      for (let g = 0; g < finalHome; g += 1) {
        const t = 0.04 + hmacUnit(`${seedKey}:hg:${g}`) * 0.92;
        if (t <= progress) currentHome += 1;
      }
      for (let g = 0; g < finalAway; g += 1) {
        const t = 0.04 + hmacUnit(`${seedKey}:ag:${g}`) * 0.92;
        if (t <= progress) currentAway += 1;
      }
    }

    const score =
      status === "live" || status === "finished"
        ? { home: currentHome, away: currentAway }
        : undefined;
    const winnerSide =
      status === "finished"
        ? finalHome > finalAway
          ? "home"
          : finalAway > finalHome
          ? "away"
          : "draw"
        : undefined;

    const pH = Math.min(0.68, Math.max(0.18, 0.4 + ratingDiff * 1.65));
    const pD = 0.25 - Math.min(0.08, Math.abs(ratingDiff) * 0.4);
    const pA = Math.max(0.16, 1 - pH - pD);

    const markets = computeSoccerMarkets(
      eventId,
      homeTeam,
      awayTeam,
      homeObj.short,
      awayObj.short,
      pH,
      pD,
      pA,
      expTotal,
      status === "live" && score ? { score, progress } : undefined,
    );

    return {
      id: eventId,
      provider: "virtual_esports",
      sport: "eafc27",
      sportKey: "esoccer_eafc27",
      leagueId: league.leagueId,
      leagueTitle: league.leagueTitle,
      homeTeam,
      awayTeam,
      homeShort: homeObj.short,
      awayShort: awayObj.short,
      commenceTime: new Date(startSec * 1000).toISOString(),
      status,
      statusDetail,
      score,
      winnerSide,
      markets,
      updatedAt: new Date(nowMs).toISOString(),
    };
  }

  // NBA 2K realistic scoring (~104 - 116 per team, ~218 total)
  const expectedMargin = ratingDiff * 38 + (hmacUnit(`${seedKey}:em`) - 0.5) * 4.5;
  const expectedTotalPts = 212 + (hmacUnit(`${seedKey}:et`) - 0.5) * 26;
  const finalHomeBase = expectedTotalPts / 2 + expectedMargin / 2 + (hmacUnit(`${seedKey}:fh1`) - 0.5) * 18;
  const finalAwayBase = expectedTotalPts / 2 - expectedMargin / 2 + (hmacUnit(`${seedKey}:fa1`) - 0.5) * 18;
  let finalHome = Math.max(76, Math.round(finalHomeBase));
  let finalAway = Math.max(74, Math.round(finalAwayBase));
  // No ties in NBA 2K (simulate overtime point swing)
  if (finalHome === finalAway) {
    if (hmacUnit(`${seedKey}:ot`) >= 0.5) finalHome += 3;
    else finalAway += 3;
  }

  let currentHome = 0;
  let currentAway = 0;
  if (status === "finished") {
    currentHome = finalHome;
    currentAway = finalAway;
  } else if (status === "live") {
    // Smooth deterministic quarter-by-quarter scoring wobble
    const wobbleH = Math.sin(progress * Math.PI * 5 + hmacUnit(`${seedKey}:wh`) * 6) * 0.04;
    const wobbleA = Math.sin(progress * Math.PI * 5 + hmacUnit(`${seedKey}:wa`) * 6) * 0.04;
    const pH = Math.min(1, Math.max(0.02, progress + wobbleH * (1 - progress)));
    const pA = Math.min(1, Math.max(0.02, progress + wobbleA * (1 - progress)));
    currentHome = Math.min(finalHome, Math.max(0, Math.round(finalHome * pH)));
    currentAway = Math.min(finalAway, Math.max(0, Math.round(finalAway * pA)));
  }

  const score =
    status === "live" || status === "finished"
      ? { home: currentHome, away: currentAway }
      : undefined;
  const winnerSide =
    status === "finished"
      ? finalHome > finalAway
        ? "home"
        : "away"
      : undefined;

  const pHomeBase = Math.min(0.84, Math.max(0.16, 1 / (1 + Math.exp(-expectedMargin * 0.13))));

  const markets = computeBasketballMarkets(
    eventId,
    homeTeam,
    awayTeam,
    homeObj.short,
    awayObj.short,
    pHomeBase,
    expectedTotalPts,
    expectedMargin,
    status === "live" && score ? { score, progress } : undefined,
  );

  return {
    id: eventId,
    provider: "virtual_esports",
    sport: "nba2k",
    sportKey: "ebasketball_nba2k",
    leagueId: league.leagueId,
    leagueTitle: league.leagueTitle,
    homeTeam,
    awayTeam,
    homeShort: homeObj.short,
    awayShort: awayObj.short,
    commenceTime: new Date(startSec * 1000).toISOString(),
    status,
    statusDetail,
    score,
    winnerSide,
    markets,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export function getVirtualSportEvents(sport: VirtualSportId, nowMs = Date.now()): SportsEvent[] {
  const leagues = VIRTUAL_LEAGUES.filter((l) => l.sport === sport);
  const events: SportsEvent[] = [];
  const nowSec = nowMs / 1000;

  for (const league of leagues) {
    const baseSlot = Math.floor((nowSec - league.preMatchLeadSec) / league.slotDurationSec);
    // Include 1 prior slot (just finished / still live), current slot, and 2 upcoming slots
    for (let s = baseSlot - 1; s <= baseSlot + 2; s += 1) {
      for (let m = 0; m < league.matchesPerSlot; m += 1) {
        events.push(buildVirtualEvent(league, s, m, nowMs));
      }
    }
  }

  events.sort((a, b) => {
    const rank = (s: EventStatus) =>
      s === "live" ? 0 : s === "upcoming" ? 1 : s === "finished" ? 2 : 3;
    const diff = rank(a.status) - rank(b.status);
    if (diff !== 0) return diff;
    return a.commenceTime.localeCompare(b.commenceTime);
  });

  return events;
}

export function getVirtualEventById(eventId: string, nowMs = Date.now()): SportsEvent | null {
  const match = /^virtual_(eafc27|nba2k)_([a-z0-9]+)_(\d+)_(\d+)$/.exec(eventId);
  if (!match) return null;
  const [, sport, leagueId, slotStr, matchIdxStr] = match;
  const league = VIRTUAL_LEAGUES.find((l) => l.sport === sport && l.leagueId === leagueId);
  if (!league) return null;
  const slot = Number(slotStr);
  const matchIdx = Number(matchIdxStr);
  if (!Number.isSafeInteger(slot) || !Number.isSafeInteger(matchIdx) || matchIdx < 0 || matchIdx >= league.matchesPerSlot) {
    return null;
  }
  return buildVirtualEvent(league, slot, matchIdx, nowMs);
}

export function isVirtualEventId(eventId: string): boolean {
  return eventId.startsWith("virtual_eafc27_") || eventId.startsWith("virtual_nba2k_");
}

export type { MarketKey, SportsMarket, SportsOutcome };
