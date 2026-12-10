import crypto from "crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { AuthConfigError, AuthError, authenticateRequest } from "../lib/privy-auth";
import {
  grantWelcomeBonusIfNeeded,
  WELCOME_BONUS_USD,
} from "../lib/balance-ledger";
import {
  type IdDocumentType,
  type KycRecord,
  loadKycStore,
  saveKycStore,
  defaultRecord,
  normalizeRecord,
  computeBonusStatus,
  maskIdNumber,
  calculateAge,
} from "../lib/kyc-store";

const router: IRouter = Router();
const kycStore: Record<string, KycRecord> = loadKycStore();

function handleAuthError(res: Response, error: unknown) {
  if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
  if (error instanceof AuthError) return res.status(401).json({ error: error.message });
  return res.status(500).json({ error: "KYC service error" });
}

router.get("/kyc", async (req: Request, res: Response) => {
  try {
    const identity = await authenticateRequest(req);
    const record = normalizeRecord(kycStore[identity.privyUserId] ?? defaultRecord(identity.privyUserId));
    return res.json(record);
  } catch (error) {
    return handleAuthError(res, error);
  }
});

router.get("/kyc/otp-status", (_req: Request, res: Response) => {
  return res.json({ whatsappLive: false, smsLive: false, whatsappMode: "sandbox" });
});

router.post("/kyc/submit", async (req: Request, res: Response) => {
  try {
    const identity = await authenticateRequest(req);
    const { fullName, dob, country, address, idType, idNumber } = req.body ?? {};

    if (typeof fullName !== "string" || fullName.trim().length < 2) {
      return res.status(400).json({ error: "Full legal name is required." });
    }
    if (typeof dob !== "string") {
      return res.status(400).json({ error: "Date of birth is required (YYYY-MM-DD)." });
    }
    const age = calculateAge(dob.trim());
    if (age === null || age < 18 || age > 120) {
      return res.status(400).json({
        error: "You must be at least 18 years old with a valid date of birth to register.",
      });
    }
    if (typeof country !== "string" || country.trim().length < 2) {
      return res.status(400).json({ error: "Country of residence is required." });
    }
    if (typeof address !== "string" || address.trim().length < 3) {
      return res.status(400).json({ error: "Residential address or city is required." });
    }

    const validIdTypes: IdDocumentType[] = ["national_id", "passport", "drivers_license"];
    const hasOptionalId =
      validIdTypes.includes(idType) && typeof idNumber === "string" && idNumber.trim().length >= 4;

    const existing = kycStore[identity.privyUserId] ?? defaultRecord(identity.privyUserId);
    const nowIso = new Date().toISOString();

    const updated = normalizeRecord({
      ...existing,
      privyUserId: identity.privyUserId,
      fullName: fullName.trim(),
      dob: dob.trim(),
      country: country.trim(),
      address: address.trim(),
      ...(hasOptionalId
        ? {
            idType,
            idNumberMasked: maskIdNumber(idNumber),
            kycLevel2Completed: true,
            kycLevel2SubmittedAt: existing.kycLevel2SubmittedAt ?? nowIso,
          }
        : {}),
      kycCompleted: true,
      kycSubmittedAt: existing.kycSubmittedAt ?? nowIso,
      updatedAt: nowIso,
    });

    const wasIncomplete = !existing.kycCompleted;
    kycStore[identity.privyUserId] = updated;
    saveKycStore(kycStore);

    let welcomeBonusUsd = 0;
    let balanceUsd: number | undefined;
    if (wasIncomplete) {
      const bonus = grantWelcomeBonusIfNeeded(identity.privyUserId);
      welcomeBonusUsd = bonus.creditedUsd;
      balanceUsd = bonus.balanceUsd;
    }

    return res.json({
      ...updated,
      welcomeBonusUsd,
      welcomeBonusConfiguredUsd: WELCOME_BONUS_USD,
      ...(typeof balanceUsd === "number" ? { balanceUsd } : {}),
    });
  } catch (error) {
    return handleAuthError(res, error);
  }
});

router.post("/kyc/level2", async (req: Request, res: Response) => {
  try {
    const identity = await authenticateRequest(req);
    const { idType, idNumber } = req.body ?? {};
    const existing = kycStore[identity.privyUserId] ?? defaultRecord(identity.privyUserId);
    if (!existing.kycCompleted) {
      return res.status(400).json({ error: "Please complete Level 1 profile verification first." });
    }
    const validIdTypes: IdDocumentType[] = ["national_id", "passport", "drivers_license"];
    if (!validIdTypes.includes(idType)) {
      return res.status(400).json({ error: "Please choose a valid ID document type." });
    }
    if (typeof idNumber !== "string" || idNumber.trim().length < 4) {
      return res.status(400).json({ error: "ID document number must be at least 4 characters." });
    }
    const nowIso = new Date().toISOString();
    const updated = normalizeRecord({
      ...existing,
      privyUserId: identity.privyUserId,
      idType,
      idNumberMasked: maskIdNumber(idNumber),
      kycLevel2Completed: true,
      kycLevel2SubmittedAt: existing.kycLevel2SubmittedAt ?? nowIso,
      updatedAt: nowIso,
    });
    kycStore[identity.privyUserId] = updated;
    saveKycStore(kycStore);
    return res.json(updated);
  } catch (error) {
    return handleAuthError(res, error);
  }
});

router.post("/kyc/send-otp", async (_req: Request, res: Response) => {
  return res.status(503).json({
    error: "Phone OTP temporarily unavailable. Level-1 KYC does not require phone.",
  });
});

router.post("/kyc/verify-otp", async (_req: Request, res: Response) => {
  return res.status(503).json({ error: "Phone OTP temporarily unavailable." });
});

router.post("/kyc/record-game", async (req: Request, res: Response) => {
  try {
    const identity = await authenticateRequest(req);
    const gameName =
      typeof req.body?.game === "string" && req.body.game.trim().length > 0
        ? req.body.game.trim()
        : "Sidebet Game";
    const existing = kycStore[identity.privyUserId] ?? defaultRecord(identity.privyUserId);
    const prevStatus = computeBonusStatus(existing);
    const nowIso = new Date().toISOString();
    const updated = normalizeRecord({
      ...existing,
      privyUserId: identity.privyUserId,
      gamesPlayedCount: (existing.gamesPlayedCount || 0) + 1,
      lastGamePlayed: gameName,
      updatedAt: nowIso,
    });
    kycStore[identity.privyUserId] = updated;
    saveKycStore(kycStore);
    const justUnlocked =
      prevStatus !== "unlocked" &&
      prevStatus !== "claimed" &&
      updated.airtelBonusStatus === "unlocked";
    return res.json({ record: updated, justUnlocked });
  } catch (error) {
    return handleAuthError(res, error);
  }
});

router.post("/kyc/claim-bonus", async (req: Request, res: Response) => {
  try {
    const identity = await authenticateRequest(req);
    const existing = kycStore[identity.privyUserId] ?? defaultRecord(identity.privyUserId);
    const status = computeBonusStatus(existing);
    if (status === "claimed") return res.json(normalizeRecord(existing));
    if (status !== "unlocked") {
      return res.status(400).json({
        error: "Verify an Airtel phone number and play any game first to unlock the 200MB Airtel data bonus.",
      });
    }
    const voucher = `AIRTEL-200MB-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const updated = normalizeRecord({
      ...existing,
      airtelBonusStatus: "claimed",
      airtelBonusClaimedAt: new Date().toISOString(),
      airtelVoucherCode: voucher,
      updatedAt: new Date().toISOString(),
    });
    kycStore[identity.privyUserId] = updated;
    saveKycStore(kycStore);
    return res.json(updated);
  } catch (error) {
    return handleAuthError(res, error);
  }
});

export default router;
