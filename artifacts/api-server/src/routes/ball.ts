import fs from "fs";
import path from "path";
import { Router, type IRouter } from "express";
import { authenticateRequest } from "../lib/privy-auth";

/**
 * Free-to-play ⚽ economy
 * - Every UTC day at 00:00 each user is granted 1 ball
 * - Ball expires (bursts) at 23:59:59 UTC same day
 * - PvP games cost 1 ball to enter
 */
const router: IRouter = Router();

export const BALLS_PER_DAY = 1;
export const BALL_COST_PER_GAME = 1;

interface BallRecord {
  balls: number;
  dayKey: string;
  grantedAt: string;
  expiresAt: string;
  gamesPlayedToday: number;
}

const DATA_DIR = path.resolve(process.cwd(), ".data");
const BALL_FILE = path.join(DATA_DIR, "sidebet_balls.json");

type BallStore = Record<string, BallRecord>;

function getTodayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function endOfUtcDayIso(dayKey: string): string {
  return `${dayKey}T23:59:59.999Z`;
}

function loadStore(): BallStore {
  try {
    if (fs.existsSync(BALL_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(BALL_FILE, "utf-8"));
      if (parsed && typeof parsed === "object") return parsed as BallStore;
    }
  } catch (err) {
    console.warn("ball store load failed", err);
  }
  return {};
}

function saveStore(store: BallStore): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(BALL_FILE, JSON.stringify(store, null, 2), "utf-8");
  } catch (err) {
    console.error("ball store save failed", err);
  }
}

function syncUserBall(userId: string): BallRecord {
  const store = loadStore();
  const today = getTodayUtc();
  const now = Date.now();
  let record = store[userId];

  if (!record || record.dayKey !== today) {
    record = {
      balls: BALLS_PER_DAY,
      dayKey: today,
      grantedAt: new Date().toISOString(),
      expiresAt: endOfUtcDayIso(today),
      gamesPlayedToday: 0,
    };
    store[userId] = record;
    saveStore(store);
    return record;
  }

  if (now > new Date(record.expiresAt).getTime()) {
    record.balls = 0;
    store[userId] = record;
    saveStore(store);
  }

  return record;
}

function publicStatus(record: BallRecord) {
  const now = Date.now();
  const expiresMs = new Date(record.expiresAt).getTime();
  const msLeft = Math.max(0, expiresMs - now);
  const active = record.balls > 0 && msLeft > 0;
  return {
    emoji: "⚽",
    symbol: "BALL",
    balls: active ? record.balls : 0,
    dayKey: record.dayKey,
    grantedAt: record.grantedAt,
    expiresAt: record.expiresAt,
    msUntilBurst: msLeft,
    gamesPlayedToday: record.gamesPlayedToday,
    ballsPerDay: BALLS_PER_DAY,
    costPerGame: BALL_COST_PER_GAME,
    freeToPlay: true,
    message: active
      ? `You have ${record.balls} ⚽ today. Bursts at 23:59 UTC.`
      : "No active ⚽. Next ball drops at 00:00 UTC.",
  };
}

async function resolveUserId(req: {
  headers: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
}): Promise<string | null> {
  try {
    const identity = await authenticateRequest(req as never);
    return identity.privyUserId;
  } catch {
    const q = req.query?.userId ?? req.body?.userId;
    if (q) return String(q);
    return null;
  }
}

router.get("/ball/status", async (req, res) => {
  const userId = (await resolveUserId(req)) ?? "guest_user";
  const record = syncUserBall(userId);
  return res.json({ success: true, userId, ...publicStatus(record) });
});

router.post("/ball/claim", async (req, res) => {
  const userId = await resolveUserId(req);
  if (!userId) return res.status(401).json({ error: "Sign in to claim your daily ⚽." });
  const record = syncUserBall(userId);
  return res.json({
    success: true,
    claimed: record.balls > 0,
    ...publicStatus(record),
  });
});

router.post("/ball/consume", async (req, res) => {
  const userId = await resolveUserId(req);
  if (!userId) return res.status(401).json({ error: "Sign in to play with ⚽." });

  const game = String(req.body?.game || "pvp").slice(0, 64);
  const store = loadStore();
  const record = syncUserBall(userId);
  const status = publicStatus(record);

  if (status.balls < BALL_COST_PER_GAME) {
    return res.status(402).json({
      error: "No active ⚽. You get 1 ball each day at 00:00 UTC; it bursts at 23:59 UTC.",
      ...status,
      needed: BALL_COST_PER_GAME,
    });
  }

  record.balls = Math.max(0, record.balls - BALL_COST_PER_GAME);
  record.gamesPlayedToday += 1;
  store[userId] = record;
  saveStore(store);

  return res.json({
    success: true,
    game,
    message: `1 ⚽ used to start ${game}.`,
    ...publicStatus(record),
  });
});

export default router;
