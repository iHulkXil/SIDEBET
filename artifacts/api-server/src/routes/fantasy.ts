import { Router, type IRouter } from "express";
import {
  AuthConfigError,
  AuthError,
  authenticateRequest,
  extractAccessToken,
  verifyAccessToken,
} from "../lib/privy-auth";
import { verifyAdminRequest } from "../lib/admin-auth";
import {
  autoFillManagerSquad,
  buyPlayerFromMarket,
  cancelMarketOrder,
  createMarketOrder,
  fillMarketOrder,
  getFantasyOverview,
  getFantasyPlayerDetail,
  getOrCreateManagerSquad,
  payFantasyEntry,
  renameManagerClub,
  sellPlayerToMarket,
  simulateCurrentGameweek,
  updateManagerLineup,
} from "../lib/fantasy-engine";
import { VALID_FORMATIONS } from "../lib/fantasy-data";
import type { FormationKey } from "../lib/fantasy-types";

const router: IRouter = Router();

async function getOptionalUserId(req: Parameters<typeof authenticateRequest>[0]): Promise<string | undefined> {
  const token = extractAccessToken(req);
  if (!token) return undefined;
  try {
    const id = await verifyAccessToken(token);
    return id.privyUserId;
  } catch {
    return undefined;
  }
}

function handleAuthError(error: unknown, res: Parameters<Parameters<IRouter["get"]>[1]>[1], fallbackMsg: string) {
  if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
  if (error instanceof AuthError) return res.status(401).json({ error: error.message });
  console.error(fallbackMsg, error);
  return res.status(500).json({ error: fallbackMsg });
}

router.get("/fantasy/overview", async (req, res) => {
  try {
    const userId = await getOptionalUserId(req);
    const data = getFantasyOverview(userId);
    return res.json(data);
  } catch (err) {
    console.error("Failed to load fantasy overview:", err);
    return res.status(500).json({ error: "Could not load fantasy game data." });
  }
});

router.get("/fantasy/players/:id", async (req, res) => {
  try {
    const playerId = String(req.params.id ?? "").trim();
    const detail = getFantasyPlayerDetail(playerId);
    if (!detail) return res.status(404).json({ error: "Player not found." });
    return res.json(detail);
  } catch (err) {
    console.error("Failed to load fantasy player detail:", err);
    return res.status(500).json({ error: "Could not load player details." });
  }
});

router.get("/fantasy/me", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const squad = getOrCreateManagerSquad(identity.privyUserId);
    return res.json({ squad });
  } catch (error) {
    return handleAuthError(error, res, "Could not load manager squad.");
  }
});

router.post("/fantasy/club", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const clubName = typeof req.body?.clubName === "string" ? req.body.clubName : "";
    const result = renameManagerClub(identity.privyUserId, clubName);
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.json(result);
  } catch (error) {
    return handleAuthError(error, res, "Could not rename club.");
  }
});

/** Optional $1 USD entry from SIDEBET balance into the fantasy prize pot. */
router.post("/fantasy/enter", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const result = payFantasyEntry(identity.privyUserId);
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.json({ ...result, overview: getFantasyOverview(identity.privyUserId) });
  } catch (error) {
    return handleAuthError(error, res, "Could not process fantasy entry fee.");
  }
});

router.post("/fantasy/auto-fill", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const result = autoFillManagerSquad(identity.privyUserId);
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.json({ ...result, overview: getFantasyOverview(identity.privyUserId) });
  } catch (error) {
    return handleAuthError(error, res, "Could not auto-fill squad.");
  }
});

router.post("/fantasy/buy", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const playerId = typeof req.body?.playerId === "string" ? req.body.playerId.trim() : "";
    if (!playerId) return res.status(400).json({ error: "Missing playerId." });

    const result = buyPlayerFromMarket(identity.privyUserId, playerId);
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.json({ ...result, overview: getFantasyOverview(identity.privyUserId) });
  } catch (error) {
    return handleAuthError(error, res, "Could not buy player.");
  }
});

router.post("/fantasy/sell", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const playerId = typeof req.body?.playerId === "string" ? req.body.playerId.trim() : "";
    if (!playerId) return res.status(400).json({ error: "Missing playerId." });

    const result = sellPlayerToMarket(identity.privyUserId, playerId);
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.json({ ...result, overview: getFantasyOverview(identity.privyUserId) });
  } catch (error) {
    return handleAuthError(error, res, "Could not sell player.");
  }
});

router.put("/fantasy/lineup", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const body = req.body ?? {};
    const formationRaw = typeof body.formation === "string" ? body.formation : "";
    if (!(formationRaw in VALID_FORMATIONS)) {
      return res.status(400).json({ error: "Invalid formation." });
    }
    const startingIds = Array.isArray(body.startingIds)
      ? body.startingIds.filter((x: unknown): x is string => typeof x === "string")
      : [];
    const benchIds = Array.isArray(body.benchIds)
      ? body.benchIds.filter((x: unknown): x is string => typeof x === "string")
      : [];
    const captainId = typeof body.captainId === "string" ? body.captainId : "";
    const viceCaptainId = typeof body.viceCaptainId === "string" ? body.viceCaptainId : "";

    const result = updateManagerLineup(identity.privyUserId, {
      formation: formationRaw as FormationKey,
      startingIds,
      benchIds,
      captainId,
      viceCaptainId,
    });
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.json(result);
  } catch (error) {
    return handleAuthError(error, res, "Could not save lineup.");
  }
});

router.post("/fantasy/orders", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const body = req.body ?? {};
    const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";
    const side = body.side === "ask" ? "ask" : body.side === "bid" ? "bid" : null;
    const price = Number(body.price);

    if (!playerId || !side || !Number.isFinite(price)) {
      return res.status(400).json({ error: "Provide valid playerId, side (bid/ask), and price." });
    }

    const result = createMarketOrder(identity.privyUserId, { playerId, side, price });
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.json({ ...result, overview: getFantasyOverview(identity.privyUserId) });
  } catch (error) {
    return handleAuthError(error, res, "Could not post market order.");
  }
});

router.post("/fantasy/orders/:id/fill", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const orderId = String(req.params.id ?? "").trim();
    const result = fillMarketOrder(identity.privyUserId, orderId);
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.json({ ...result, overview: getFantasyOverview(identity.privyUserId) });
  } catch (error) {
    return handleAuthError(error, res, "Could not fill market order.");
  }
});

router.delete("/fantasy/orders/:id", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const orderId = String(req.params.id ?? "").trim();
    const result = cancelMarketOrder(identity.privyUserId, orderId);
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.json({ ...result, overview: getFantasyOverview(identity.privyUserId) });
  } catch (error) {
    return handleAuthError(error, res, "Could not cancel order.");
  }
});

/**
 * Admin-only gameweek simulation.
 * Requires x-admin-token (session) or x-admin-passcode header — not regular user auth.
 */
router.post("/fantasy/simulate-gw", async (req, res) => {
  try {
    if (!verifyAdminRequest(req)) {
      return res.status(403).json({
        error: "Admin only. Provide x-admin-token or x-admin-passcode to simulate a gameweek.",
      });
    }
    const userId = await getOptionalUserId(req);
    const sim = simulateCurrentGameweek();
    return res.json({
      ok: true,
      result: sim.result,
      nextGameweek: sim.nextGameweek,
      overview: getFantasyOverview(userId),
    });
  } catch (error) {
    console.error("Could not simulate gameweek:", error);
    return res.status(500).json({ error: "Could not simulate gameweek." });
  }
});

export default router;
