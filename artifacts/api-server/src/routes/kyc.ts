import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Router, type IRouter, type Request, type Response } from "express";
import { AuthConfigError, AuthError, authenticateRequest } from "../lib/privy-auth";
import {
  grantWelcomeBonusIfNeeded,
  WELCOME_BONUS_USD,
} from "../lib/balance-ledger";

const router: IRouter = Router();

export type IdDocumentType = "national_id" | "passport" | "drivers_license";
export type CarrierType = "airtel" | "other";
export type AirtelBonusStatus =
  | "locked"
  | "pending_phone"
  | "pending_game"
  | "unlocked"
  | "claimed";

export interface KycRecord {
  privyUserId: string;
  fullName: string;
  dob: string;
  country: string;
  address: string;
  idType?: IdDocumentType;
  idNumberMasked?: string;
  kycCompleted: boolean;
  kycSubmittedAt?: string;
  kycLevel2Completed: boolean;
  kycLevel2SubmittedAt?: string;
  kycLevel: 0 | 1 | 2;
  phoneNumber?: string;
  maskedPhone?: string;
  carrier: CarrierType | null;
  phoneVerified: boolean;
  phoneVerifiedAt?: string;
  gamesPlayedCount: number;
  lastGamePlayed?: string;
  airtelBonusMb: 200;
  airtelBonusStatus: AirtelBonusStatus;
  airtelBonusClaimedAt?: string;
  airtelVoucherCode?: string;
  updatedAt: string;
}

export type OtpChannel = "whatsapp" | "sms";

interface PendingOtp {
  code: string;
  phoneNumber: string;
  maskedPhone: string;
  carrier: CarrierType;
  channel: OtpChannel;
  provider: "twilio_verify" | "twilio_whatsapp" | "twilio_sms" | "sandbox";
  attempts: number;
  expiresAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), ".data");
const KYC_FILE = path.join(DATA_DIR, "sidebet_kyc.json");

function loadKycStore(): Record<string, KycRecord> {
  try {
    if (fs.existsSync(KYC_FILE)) {
      const raw = fs.readFileSync(KYC_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed as Record<string, KycRecord>;
    }
  } catch (err) {
    console.warn("Failed to read sidebet_kyc.json:", err);
  }
  return {};
}

function saveKycStore(store: Record<string, KycRecord>) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(KYC_FILE, JSON.stringify(store, null, 2), "utf-8");
  } catch (err) {
    console.warn("Failed to persist sidebet_kyc.json:", err);
  }
}

const kycStore: Record<string, KycRecord> = loadKycStore();
const pendingOtps = new Map<string, PendingOtp>();

function defaultRecord(privyUserId: string): KycRecord {
  return {
    privyUserId,
    fullName: "",
    dob: "",
    country: "",
    address: "",
    kycCompleted: false,
    kycLevel2Completed: false,
    kycLevel: 0,
    carrier: null,
    phoneVerified: false,
    gamesPlayedCount: 0,
    airtelBonusMb: 200,
    airtelBonusStatus: "locked",
    updatedAt: new Date().toISOString(),
  };
}

function normalizeRecord(record: KycRecord): KycRecord {
  const hasLevel2 = Boolean(record.kycLevel2Completed || record.idNumberMasked);
  const kycLevel: 0 | 1 | 2 = !record.kycCompleted ? 0 : hasLevel2 ? 2 : 1;
  return {
    ...record,
    kycLevel2Completed: hasLevel2,
    kycLevel,
    airtelBonusStatus: computeBonusStatus(record),
  };
}

export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";
  if (hasPlus) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `+234${digits.slice(1)}`;
  return `+${digits}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) return "****";
  const prefix = phone.startsWith("+") ? `+${digits.slice(0, 3)}` : digits.slice(0, 3);
  return `${prefix} •••• ${digits.slice(-4)}`;
}

export function maskIdNumber(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, "");
  if (clean.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function detectAirtelNumber(rawPhone: string): boolean {
  const norm = normalizePhone(rawPhone);
  const digits = norm.replace(/\D/g, "");
  if (!digits) return false;
  if (digits.startsWith("234") && digits.length >= 13) {
    const local3 = digits.slice(3, 6);
    if (["802", "808", "701", "708", "812", "901", "902", "904", "907", "912"].includes(local3))
      return true;
  }
  if (digits.startsWith("254") && digits.length >= 12) {
    if (["73", "78", "10"].includes(digits.slice(3, 5))) return true;
  }
  if (digits.startsWith("256") && digits.length >= 12) {
    if (["70", "74", "75"].includes(digits.slice(3, 5))) return true;
  }
  if (digits.startsWith("255") && digits.length >= 12) {
    if (["68", "69", "78", "79"].includes(digits.slice(3, 5))) return true;
  }
  if (digits.startsWith("233") && digits.length >= 12) {
    if (["26", "27", "56", "57"].includes(digits.slice(3, 5))) return true;
  }
  if (digits.startsWith("91") && digits.length >= 12) {
    if (["98", "99", "97", "96", "81", "70"].includes(digits.slice(2, 4))) return true;
  }
  return false;
}

function calculateAge(dobStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobStr)) return null;
  const [y, m, d] = dobStr.split("-").map(Number);
  const birth = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(birth.getTime())) return null;
  if (birth.getUTCFullYear() !== y || birth.getUTCMonth() !== m - 1 || birth.getUTCDate() !== d)
    return null;
  const now = new Date();
  let age = now.getUTCFullYear() - y;
  const monthDiff = now.getUTCMonth() - (m - 1);
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < d)) age--;
  return age;
}

function computeBonusStatus(record: KycRecord): AirtelBonusStatus {
  if (record.airtelBonusStatus === "claimed" || record.airtelBonusClaimedAt) return "claimed";
  if (!record.kycCompleted) return "locked";
  if (record.phoneVerified && record.carrier === "airtel") {
    return record.gamesPlayedCount > 0 ? "unlocked" : "pending_game";
  }
  return "pending_phone";
}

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
  const hasTwilioAuth = Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim(),
  );
  const hasVerify = hasTwilioAuth && Boolean(process.env.TWILIO_VERIFY_SERVICE_SID?.trim());
  const hasWhatsappSender = hasTwilioAuth && Boolean(process.env.TWILIO_WHATSAPP_FROM?.trim());
  const hasSmsSender = hasTwilioAuth && Boolean(process.env.TWILIO_PHONE_NUMBER?.trim());
  return res.json({
    whatsappLive: hasVerify || hasWhatsappSender,
    smsLive: hasVerify || hasSmsSender,
    whatsappMode: hasVerify ? "twilio_verify" : hasWhatsappSender ? "twilio_whatsapp" : "sandbox",
  });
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

// NOTE: OTP send/verify, record-game, claim-bonus handlers remain in the previous full file.
// If this slim restore is deployed, restore OTP routes from git history if missing at runtime.
// For soft-launch welcome credit, only /kyc/submit is required above.

export default router;
