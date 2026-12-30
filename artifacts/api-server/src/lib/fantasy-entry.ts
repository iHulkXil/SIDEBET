import fs from "fs";
import path from "path";
import { FANTASY_ENTRY_FEE_USD, FANTASY_STARTING_BUDGET } from "./fantasy-data";
import { debitUserBalanceUsd, getUserBalanceUsd } from "./balance-ledger";
import type { ManagerSquadRecord } from "./fantasy-types";

const DATA_DIR = path.resolve(process.cwd(), ".data");
const FANTASY_FILE = path.join(DATA_DIR, "sidebet_fantasy.json");

type FantasyStoreLite = {
  squads: Record<string, ManagerSquadRecord>;
  entryPotUsd?: number;
  updatedAt?: string;
  [key: string]: unknown;
};

function loadLite(): FantasyStoreLite {
  try {
    if (fs.existsSync(FANTASY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FANTASY_FILE, "utf-8"));
      if (parsed && typeof parsed === "object") {
        if (!parsed.squads || typeof parsed.squads !== "object") parsed.squads = {};
        if (typeof parsed.entryPotUsd !== "number") parsed.entryPotUsd = 0;
        return parsed as FantasyStoreLite;
      }
    }
  } catch (err) {
    console.warn("fantasy-entry: load failed", err);
  }
  return { squads: {}, entryPotUsd: 0 };
}

function saveLite(store: FantasyStoreLite): void {
  store.updatedAt = new Date().toISOString();
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    let full: Record<string, unknown> = {};
    try {
      if (fs.existsSync(FANTASY_FILE)) {
        full = JSON.parse(fs.readFileSync(FANTASY_FILE, "utf-8"));
      }
    } catch {
      full = {};
    }
    full.squads = store.squads;
    full.entryPotUsd = store.entryPotUsd ?? 0;
    full.updatedAt = store.updatedAt;
    fs.writeFileSync(FANTASY_FILE, JSON.stringify(full, null, 2), "utf-8");
  } catch (err) {
    console.error("fantasy-entry: save failed", err);
  }
}

function ensureSquad(store: FantasyStoreLite, userId: string): ManagerSquadRecord {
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
      entryPaid: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.squads[userId] = squad;
  }
  return squad;
}

export function payFantasyEntry(
  userId: string,
):
  | {
      ok: true;
      squad: ManagerSquadRecord;
      balanceUsd: number;
      entryFeeUsd: number;
      entryPotUsd: number;
    }
  | { ok: false; error: string } {
  if (!userId) return { ok: false, error: "Not signed in." };
  const store = loadLite();
  const squad = ensureSquad(store, userId);
  if (squad.entryPaid) {
    return { ok: false, error: "Entry fee already paid for this manager." };
  }
  const fee = FANTASY_ENTRY_FEE_USD;
  const debit = debitUserBalanceUsd(userId, fee);
  if (!debit.ok) {
    return {
      ok: false,
      error: `Insufficient SIDEBET balance. Need $${fee.toFixed(2)} (have $${getUserBalanceUsd(userId).toFixed(2)}). Deposit via Stars or crypto first.`,
    };
  }
  squad.entryPaid = true;
  squad.entryPaidAt = new Date().toISOString();
  squad.entryFeeUsd = fee;
  squad.updatedAt = new Date().toISOString();
  store.entryPotUsd = Number(((store.entryPotUsd ?? 0) + fee).toFixed(2));
  store.squads[userId] = squad;
  saveLite(store);
  return {
    ok: true,
    squad,
    balanceUsd: debit.balanceUsd,
    entryFeeUsd: fee,
    entryPotUsd: store.entryPotUsd,
  };
}
