import { Router, type IRouter } from "express";
import {
  AuthConfigError,
  AuthError,
  authenticateRequest,
} from "../lib/privy-auth";
import {
  ensureSportsbookAutoSettlerStarted,
  getSportsbookEventById,
  getSportsbookEvents,
  getUserSportsbookTickets,
  placeSportsbookBets,
  type MarketKey,
  type SportCategory,
} from "../lib/sportsbook-engine";

const router: IRouter = Router();

ensureSportsbookAutoSettlerStarted();

const VALID_SPORTS = new Set<string>([
  "all",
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
]);
const VALID_STATUSES = new Set<string>(["all", "live", "upcoming", "finished"]);
const VALID_MARKETS = new Set<string>([
  "h2h",
  "totals",
  "spreads",
  "double_chance",
  "btts",
  "draw_no_bet",
  "odd_even",
]);

router.get("/sportsbook/events", async (req, res) => {
  try {
    const sportRaw = typeof req.query.sport === "string" ? req.query.sport.toLowerCase() : "football";
    const statusRaw = typeof req.query.status === "string" ? req.query.status.toLowerCase() : "all";
    const query = typeof req.query.q === "string" ? req.query.q.slice(0, 80) : "";
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";

    const sport = (VALID_SPORTS.has(sportRaw) ? sportRaw : "football") as SportCategory | "all";
    const status = (VALID_STATUSES.has(statusRaw) ? statusRaw : "all") as
      | "all"
      | "live"
      | "upcoming"
      | "finished";

    const data = await getSportsbookEvents({
      sport,
      status,
      query,
      forceRefresh,
    });

    return res.json(data);
  } catch (err) {
    console.error("Failed to fetch sportsbook events:", err);
    return res.status(500).json({ error: "Could not load sportsbook fixtures" });
  }
});

router.get("/sportsbook/events/:id", async (req, res) => {
  try {
    const event = await getSportsbookEventById(req.params.id);
    if (!event) {
      return res.status(404).json({ error: "Fixture not found" });
    }
    return res.json({ event });
  } catch (err) {
    console.error("Failed to load sportsbook event:", err);
    return res.status(500).json({ error: "Could not load fixture details" });
  }
});

router.post("/sportsbook/bets", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const body = req.body ?? {};
    const mode = body.mode === "multi" ? "multi" : "single";
    const rawSelections = Array.isArray(body.selections) ? body.selections : [];

    const selections = rawSelections
      .filter((s: any) => s && typeof s.eventId === "string" && typeof s.outcomeId === "string")
      .map((s: any) => ({
        eventId: s.eventId.trim(),
        marketKey: (VALID_MARKETS.has(String(s.marketKey)) ? String(s.marketKey) : "h2h") as MarketKey,
        outcomeId: s.outcomeId.trim(),
      }));

    const stakes: Record<string, number> = {};
    if (body.stakes && typeof body.stakes === "object") {
      for (const [k, v] of Object.entries(body.stakes)) {
        const num = Number(v);
        if (Number.isFinite(num)) {
          stakes[k] = num;
        }
      }
    }

    const result = await placeSportsbookBets({
      userId: identity.privyUserId,
      mode,
      selections,
      stakes,
      multiStakeUsd: Number(body.multiStakeUsd ?? 0),
    });

    if (!result.ok) {
      const statusCode = result.code === "INSUFFICIENT_BALANCE" ? 402 : 400;
      return res.status(statusCode).json({
        error: result.error,
        code: result.code,
        shortfallUsd: result.shortfallUsd,
        summary: result.summary,
      });
    }

    return res.json({
      ok: true,
      tickets: result.tickets,
      summary: result.summary,
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    console.error("Sportsbook bet placement failed:", error);
    return res.status(500).json({ error: "Could not place sportsbook bet" });
  }
});

router.get("/sportsbook/tickets", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
    const data = await getUserSportsbookTickets(identity.privyUserId, forceRefresh);
    return res.json(data);
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    console.error("Failed to fetch sportsbook tickets:", error);
    return res.status(500).json({ error: "Could not load sportsbook tickets" });
  }
});

router.post("/sportsbook/settle-due", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const data = await getUserSportsbookTickets(identity.privyUserId, true);
    return res.json(data);
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    console.error("Sportsbook settle-due failed:", error);
    return res.status(500).json({ error: "Could not settle due tickets" });
  }
});

export default router;
