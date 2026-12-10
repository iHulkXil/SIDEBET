import fs from "fs";
import path from "path";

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

const DATA_DIR = path.resolve(process.cwd(), ".data");
const KYC_FILE = path.join(DATA_DIR, "sidebet_kyc.json");

export function loadKycStore(): Record<string, KycRecord> {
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

export function saveKycStore(store: Record<string, KycRecord>) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(KYC_FILE, JSON.stringify(store, null, 2), "utf-8");
  } catch (err) {
    console.warn("Failed to persist sidebet_kyc.json:", err);
  }
}

export function defaultRecord(privyUserId: string): KycRecord {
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

export function computeBonusStatus(record: KycRecord): AirtelBonusStatus {
  if (record.airtelBonusStatus === "claimed" || record.airtelBonusClaimedAt) return "claimed";
  if (!record.kycCompleted) return "locked";
  if (record.phoneVerified && record.carrier === "airtel") {
    return record.gamesPlayedCount > 0 ? "unlocked" : "pending_game";
  }
  return "pending_phone";
}

export function normalizeRecord(record: KycRecord): KycRecord {
  const hasLevel2 = Boolean(record.kycLevel2Completed || record.idNumberMasked);
  const kycLevel: 0 | 1 | 2 = !record.kycCompleted ? 0 : hasLevel2 ? 2 : 1;
  return {
    ...record,
    kycLevel2Completed: hasLevel2,
    kycLevel,
    airtelBonusStatus: computeBonusStatus(record),
  };
}

export function maskIdNumber(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, "");
  if (clean.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function calculateAge(dobStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobStr)) return null;
  const [y, m, d] = dobStr.split("-").map(Number);
  const birth = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - y;
  const monthDiff = now.getUTCMonth() - (m - 1);
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < d)) age--;
  return age;
}
