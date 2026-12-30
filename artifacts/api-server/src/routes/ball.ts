import fs from "fs";
import path from "path";
import { Router, type IRouter } from "express";
import {
  AuthConfigError,
  AuthError,
  authenticateRequest,
  extractAccessToken,
  verifyAccessToken,
} from "../lib/privy-auth";

const router: IRouter = Router();

export const DAILY_BALL_GRANT = 1;
const ALLOWED_GAMES = new Set(["pool", "wheel", "penalty"]);
const MAX_MATCH_KEYS_PER_USER = 32;

const DATA_DIR = path.resolve(process.cwd(), ".data");
const BALLS_FILE = path.join(DATA_DIR, "sidebet_balls.json");

interface BallUserRecord {
  utcDate: string; // YYYY-MM-DD
  claimed: boolean;
  ballsRemaining: number; // 0 or 1
  grantedAt: string | null;
  expiresAt: string; // YYYY-MM-DDT23:59:59.999Z
  consumedAt: string | null;
  consumedGame: string | null;
  consumedMatchKeys: string[];
}

interface BallStoreFile {
  version: number;
  users: Record<string, BallUserRecord>;
  updatedAt: string;
}

function getUtcDayBounds(now = new Date()): {
  utcDate: string;
  startsAt: string;
  expiresAt: string;
  secondsUntilBurst: number;
} {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  const utcDate = `${year}-${month}-${day}`;
  const startsAt = `${utcDate}T00:00:00.000Z`;
  const expiresAt = `${utcDate}T23:59:59.999Z`;
  const expMs = new Date(expiresAt).getTime();
  const secondsUntilBurst = Math.max(0, Math.floor((expMs - now.getTime()) / 1000));
  return { utcDate, startsAt, expiresAt, secondsUntilBurst };
}

let cachedStore: BallStoreFile | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore(): BallStoreFile {
  if (cachedStore) return cachedStore;
  try {
    if (fs.existsSync(BALLS_FILE)) {
      const raw = fs.readFileSync(BALLS_FILE, "utf-8");
      const parsed = JSON.parse(raw) as BallStoreFile;
      if (parsed && typeof parsed === "object" && parsed.users && typeof parsed.users === "object") {
        cachedStore = parsed;
        return parsed;
      }
    }
  } catch (err) {
    console.warn("Failed to load sidebet_balls.json, initializing fresh store:", err);
  }
  const fresh: BallStoreFile = {
    version: 1,
    users: {},
    updatedAt: new Date().toISOString(),
  };
  cachedStore = fresh;
  saveStore(fresh);
  return fresh;
}

function saveStore(store: BallStoreFile): void {
  store.updatedAt = new Date().toISOString();
  cachedStore = store;
  try {
    ensureDataDir();
    fs.writeFileSync(BALLS_FILE, JSON.stringify(store, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to persist sidebet_balls.json:", err);
  }
}

/**
 * Ensures the user's record reflects the current UTC calendar day.
 * When a new UTC day starts, yesterday's ball has burst/expired at 23:59:59 UTC
 * and the user automatically receives a fresh daily allowance of 1 ball.
 */
function syncRecordForToday(store: BallStoreFile, userId: string): {
  record: BallUserRecord;
  changed: boolean;
  bounds: ReturnType<typeof getUtcDayBounds>;
} {
  const bounds = getUtcDayBounds();
  const existing = store.users[userId];

  if (!existing || existing.utcDate !== bounds.utcDate) {
    const fresh: BallUserRecord = {
      utcDate: bounds.utcDate,
      claimed: true,
      ballsRemaining: DAILY_BALL_GRANT,
      grantedAt: new Date().toISOString(),
      expiresAt: bounds.expiresAt,
      consumedAt: null,
      consumedGame: null,
      consumedMatchKeys: [],
    };
    store.users[userId] = fresh;
    return { record: fresh, changed: true, bounds };
  }

  return { record: existing, changed: false, bounds };
}

function serializeStatus(record: BallUserRecord, bounds: ReturnType<typeof getUtcDayBounds>) {
  return {
    authenticated: true,
    balls: record.ballsRemaining,
    ballsRemaining: record.ballsRemaining,
    maxDaily: DAILY_BALL_GRANT,
    claimed: record.claimed,
    canClaim: !record.claimed,
    canPlayRanked: record.ballsRemaining >= 1,
    utcDate: bounds.utcDate,
    startsAt: bounds.startsAt,
    expiresAt: bounds.expiresAt,
    secondsUntilBurst: bounds.secondsUntilBurst,
    grantedAt: record.grantedAt,
    consumedAt: record.consumedAt,
    consumedGame: record.consumedGame,
    cycleLabel: "00:00–23:59:59 UTC",
  };
}

async function getOptionalUserId(req: Parameters<typeof authenticateRequest>[0]): Promise<string | null> {
  const token = extractAccessToken(req);
  if (!token) return null;
  try {
    const identity = await verifyAccessToken(token);
    return identity.privyUserId;
  } catch {
    return null;
  }
}

router.get("/ball/status", async (req, res) => {
  try {
    const bounds = getUtcDayBounds();
    const userId = await getOptionalUserId(req);

    if (!userId) {
      return res.json({
        authenticated: false,
        balls: 0,
        ballsRemaining: 0,
        maxDaily: DAILY_BALL_GRANT,
        claimed: false,
        canClaim: false,
        canPlayRanked: false,
        utcDate: bounds.utcDate,
        startsAt: bounds.startsAt,
        expiresAt: bounds.expiresAt,
        secondsUntilBurst: bounds.secondsUntilBurst,
        grantedAt: null,
        consumedAt: null,
        consumedGame: null,
        cycleLabel: "00:00–23:59:59 UTC",
      });
    }

    const store = loadStore();
    const { record, changed } = syncRecordForToday(store, userId);
    if (changed) saveStore(store);

    return res.json(serializeStatus(record, bounds));
  } catch (err) {
    console.error("Failed to fetch ball status:", err);
    return res.status(500).json({ error: "Could not load daily ball status." });
  }
});

router.post("/ball/claim", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const store = loadStore();
    const { record, changed, bounds } = syncRecordForToday(store, identity.privyUserId);

    if (!record.claimed) {
      record.claimed = true;
      record.ballsRemaining = DAILY_BALL_GRANT;
      record.grantedAt = new Date().toISOString();
      record.expiresAt = bounds.expiresAt;
      saveStore(store);
      return res.json({
        success: true,
        alreadyClaimed: false,
        message: "Daily ball claimed! Use it before 23:59:59 UTC.",
        ...serializeStatus(record, bounds),
      });
    }

    if (changed) saveStore(store);
    return res.json({
      success: true,
      alreadyClaimed: true,
      message:
        record.ballsRemaining > 0
          ? "Today's daily ball is already active and ready to play."
          : "Today's daily ball has already been used. Next ball arrives at 00:00 UTC.",
      ...serializeStatus(record, bounds),
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    console.error("Failed to claim daily ball:", error);
    return res.status(500).json({ error: "Could not claim daily ball." });
  }
});

router.post("/ball/consume", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const rawGame = typeof req.body?.game === "string" ? req.body.game.trim().toLowerCase() : "";
    const game = ALLOWED_GAMES.has(rawGame) ? rawGame : null;

    if (!game) {
      return res.status(400).json({
        error: "Invalid game. Expected 'pool', 'wheel', or 'penalty'.",
      });
    }

    const rawKey = typeof req.body?.matchKey === "string" ? req.body.matchKey.trim() : "";
    const matchKey = rawKey.length > 0 ? rawKey.slice(0, 96) : null;

    const store = loadStore();
    const { record, changed, bounds } = syncRecordForToday(store, identity.privyUserId);

    // Idempotent retry protection by matchKey
    if (matchKey && record.consumedMatchKeys.includes(matchKey)) {
      if (changed) saveStore(store);
      return res.json({
        success: true,
        deduplicated: true,
        game,
        matchKey,
        ...serializeStatus(record, bounds),
      });
    }

    if (record.ballsRemaining < 1) {
      if (changed) saveStore(store);
      return res.status(402).json({
        error: "No daily ball remaining. Every player gets 1 free ball per day (00:00–23:59:59 UTC). Try Practice mode or return at 00:00 UTC.",
        code: "BALL_DEPLETED",
        needed: 1,
        ...serializeStatus(record, bounds),
      });
    }

    record.ballsRemaining = 0;
    record.consumedAt = new Date().toISOString();
    record.consumedGame = game;
    if (matchKey) {
      record.consumedMatchKeys = [matchKey, ...record.consumedMatchKeys].slice(0, MAX_MATCH_KEYS_PER_USER);
    }
    saveStore(store);

    return res.json({
      success: true,
      deduplicated: false,
      game,
      matchKey,
      message: `1 daily ball used to enter ranked ${game}.`,
      ...serializeStatus(record, bounds),
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    console.error("Failed to consume daily ball:", error);
    return res.status(500).json({ error: "Could not consume daily ball." });
  }
});

export default router;
